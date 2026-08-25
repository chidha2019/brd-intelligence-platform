"""Explainable cross-source matching with mandatory authoritative evidence records."""

from __future__ import annotations

import logging
from uuid import UUID

from app.core.context import Principal
from app.core.database import Database
from app.core.metrics import CANDIDATES_DISCOVERED
from app.domain.matching import calculate_match

logger = logging.getLogger(__name__)


class SemanticResolutionService:
    def __init__(self, database: Database) -> None:
        self.database = database

    async def discover_candidates(
        self,
        principal: Principal,
        *,
        environment_id: UUID,
        domain_key: str,
        minimum_score: float,
    ) -> dict:
        async with self.database.transaction(principal) as connection:
            business_assets = await connection.fetch(
                """
                SELECT * FROM semantic_silver.canonical_asset
                WHERE tenant_id = $1 AND environment_id = $2 AND domain_key = $3
                  AND source_system = 'COLLIBRA' AND asset_type = 'BUSINESS_TERM'
                  AND NOT is_deleted
                ORDER BY canonical_name
                """,
                principal.tenant_id,
                environment_id,
                domain_key,
            )
            technical_assets = await connection.fetch(
                """
                SELECT * FROM semantic_silver.canonical_asset
                WHERE tenant_id = $1 AND environment_id = $2
                  AND source_system = 'DATABRICKS' AND asset_type IN ('COLUMN', 'TABLE', 'VIEW')
                  AND NOT is_deleted AND (domain_key = $3 OR domain_key IS NULL)
                ORDER BY canonical_name
                """,
                principal.tenant_id,
                environment_id,
                domain_key,
            )
            discovered = 0
            for business in business_assets:
                for technical in technical_assets:
                    authoritative_mapping = await connection.fetchval(
                        """
                        SELECT EXISTS (
                            SELECT 1 FROM semantic_bronze.raw_relationship relation
                            WHERE relation.tenant_id = $1
                              AND relation.source_object_id = $2
                              AND relation.target_object_id = $3
                        )
                        """,
                        principal.tenant_id,
                        business["source_object_id"],
                        technical["source_object_id"],
                    )
                    signals = calculate_match(
                        business_name=business["canonical_name"],
                        technical_name=technical["column_name"] or technical["canonical_name"],
                        business_domain=business["domain_key"],
                        technical_domain=technical["domain_key"],
                        business_type=business["data_type"],
                        technical_type=technical["data_type"],
                        authoritative_mapping=bool(authoritative_mapping),
                    )
                    vector_similarity = await connection.fetchval(
                        """
                        SELECT greatest(0.0, least(1.0, 1.0 - (
                            business_embedding.embedding <=> technical_embedding.embedding
                        )))
                        FROM semantic_silver.asset_embedding business_embedding
                        JOIN semantic_silver.asset_embedding technical_embedding
                          ON technical_embedding.tenant_id = business_embedding.tenant_id
                         AND technical_embedding.embedding_model = business_embedding.embedding_model
                         AND technical_embedding.embedding_model_version =
                             business_embedding.embedding_model_version
                        WHERE business_embedding.tenant_id = $1
                          AND business_embedding.asset_id = $2
                          AND technical_embedding.asset_id = $3
                        LIMIT 1
                        """,
                        principal.tenant_id,
                        business["id"],
                        technical["id"],
                    )
                    semantic_score = max(
                        signals.semantic_score,
                        float(vector_similarity) if vector_similarity is not None else 0.0,
                    )
                    aggregate_score = min(
                        1.0,
                        signals.aggregate_score
                        + max(0.0, semantic_score - signals.semantic_score) * 0.35,
                    )
                    if aggregate_score < minimum_score:
                        continue
                    candidate_id = await connection.fetchval(
                        """
                        INSERT INTO semantic_silver.match_candidate (
                            tenant_id, environment_id, business_asset_id, technical_asset_id,
                            domain_key, lexical_score, semantic_score, aggregate_score,
                            authoritative_mapping_exists, domain_matches, data_type_compatible,
                            classification_compatible, metadata_is_current, matching_signals,
                            verification_status, lifecycle_status
                        ) VALUES (
                            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
                            semantic_control.source_is_current($1, $13)
                                AND semantic_control.source_is_current($1, $14),
                            $15::jsonb,
                            CASE WHEN $9 THEN 'VERIFIED' ELSE 'REVIEW_REQUIRED' END
                                ::semantic_control.verification_status,
                            CASE WHEN $9 THEN 'VALIDATED' ELSE 'REVIEW_REQUIRED' END
                                ::semantic_control.lifecycle_status
                        )
                        ON CONFLICT (tenant_id, business_asset_id, technical_asset_id, mapping_role)
                        DO UPDATE SET
                            lexical_score = EXCLUDED.lexical_score,
                            semantic_score = EXCLUDED.semantic_score,
                            aggregate_score = EXCLUDED.aggregate_score,
                            authoritative_mapping_exists = EXCLUDED.authoritative_mapping_exists,
                            domain_matches = EXCLUDED.domain_matches,
                            data_type_compatible = EXCLUDED.data_type_compatible,
                            classification_compatible = EXCLUDED.classification_compatible,
                            metadata_is_current = EXCLUDED.metadata_is_current,
                            matching_signals = EXCLUDED.matching_signals
                        RETURNING id
                        """,
                        principal.tenant_id,
                        environment_id,
                        business["id"],
                        technical["id"],
                        domain_key,
                        signals.lexical_score,
                        round(semantic_score, 6),
                        round(aggregate_score, 6),
                        signals.authoritative_mapping_exists,
                        signals.domain_matches,
                        signals.data_type_compatible,
                        signals.classification_compatible,
                        business["source_connection_id"],
                        technical["source_connection_id"],
                        [
                            {
                                **signals.to_dict(),
                                "vector_similarity": (
                                    round(float(vector_similarity), 6)
                                    if vector_similarity is not None
                                    else None
                                ),
                                "vector_ranks_only": True,
                            }
                        ],
                    )
                    await self._ensure_evidence(connection, principal, candidate_id, business, technical)
                    discovered += 1
            await connection.execute(
                """
                UPDATE semantic_silver.match_candidate candidate
                SET competing_candidate_exists = competing.total > 1
                FROM (
                    SELECT business_asset_id, count(*) AS total
                    FROM semantic_silver.match_candidate
                    WHERE tenant_id = $1 AND environment_id = $2 AND domain_key = $3
                    GROUP BY business_asset_id
                ) competing
                WHERE candidate.tenant_id = $1
                  AND candidate.business_asset_id = competing.business_asset_id
                """,
                principal.tenant_id,
                environment_id,
                domain_key,
            )
        CANDIDATES_DISCOVERED.labels(domain_key).inc(discovered)
        logger.info(
            "Semantic discovery completed domain=%s business_terms=%s technical_assets=%s candidates=%s",
            domain_key,
            len(business_assets),
            len(technical_assets),
            discovered,
        )
        return {
            "domain_key": domain_key,
            "business_terms_evaluated": len(business_assets),
            "technical_assets_evaluated": len(technical_assets),
            "candidates_discovered": discovered,
            "minimum_score": minimum_score,
        }

    async def _ensure_evidence(self, connection, principal, candidate_id, business, technical) -> None:
        for asset, evidence_type in (
            (business, "COLLIBRA_BUSINESS_TERM"),
            (
                technical,
                "DATABRICKS_COLUMN_METADATA"
                if technical["asset_type"] == "COLUMN"
                else "DATABRICKS_CATALOG_ASSET",
            ),
        ):
            exists = await connection.fetchval(
                """
                SELECT EXISTS (
                    SELECT 1 FROM semantic_silver.match_evidence
                    WHERE tenant_id = $1 AND candidate_id = $2
                      AND source_system = $3::semantic_control.source_system_type
                      AND source_object_id = $4
                )
                """,
                principal.tenant_id,
                candidate_id,
                asset["source_system"],
                asset["source_object_id"],
            )
            if exists:
                continue
            await connection.execute(
                """
                INSERT INTO semantic_silver.match_evidence (
                    tenant_id, candidate_id, evidence_type, source_system,
                    source_object_id, bronze_asset_id, evidence_payload,
                    authoritative, observed_at
                ) VALUES (
                    $1, $2, $3::semantic_control.evidence_type,
                    $4::semantic_control.source_system_type, $5, $6, $7::jsonb,
                    TRUE, COALESCE($8, clock_timestamp())
                )
                """,
                principal.tenant_id,
                candidate_id,
                evidence_type,
                asset["source_system"],
                asset["source_object_id"],
                asset["latest_bronze_asset_id"],
                {
                    "assetName": asset["canonical_name"],
                    "qualifiedName": asset["qualified_name"],
                    "approvalStatus": asset["source_approval_status"],
                },
                asset["last_seen_at"],
            )
