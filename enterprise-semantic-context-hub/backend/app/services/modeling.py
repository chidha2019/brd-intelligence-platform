"""Generate conceptual, logical, and physical models only from published Gold context."""

from __future__ import annotations

from collections import defaultdict
from uuid import UUID

from app.core.context import Principal
from app.core.database import Database
from app.core.errors import NotFoundError, PolicyViolationError


class DataModelGenerationService:
    def __init__(self, database: Database) -> None:
        self.database = database

    async def generate_from_published_context(self, principal: Principal, model_id: UUID) -> dict:
        async with self.database.transaction(principal) as connection:
            model = await connection.fetchrow(
                """
                SELECT * FROM semantic_silver.model_proposal
                WHERE tenant_id = $1 AND id = $2 FOR UPDATE
                """,
                principal.tenant_id,
                model_id,
            )
            if model is None:
                raise NotFoundError(f"Model proposal {model_id} does not exist")
            context = await connection.fetch(
                """
                SELECT * FROM semantic_gold.v_certified_context
                WHERE tenant_id = $1 AND environment_id = $2 AND domain_key = $3
                  AND ($4::text IS NULL OR snapshot_key = $4)
                ORDER BY table_name NULLS LAST, business_term
                """,
                principal.tenant_id,
                model["environment_id"],
                model["domain_key"],
                model["source_snapshot_reference"],
            )
            if not context:
                raise PolicyViolationError(
                    "Model generation requires a published Gold snapshot with certified mappings"
                )
            grouped = defaultdict(list)
            for mapping in context:
                grouped[mapping["table_name"] or mapping["technical_qualified_name"]].append(mapping)
            entity_count = 0
            attribute_count = 0
            for entity_name, mappings in grouped.items():
                entity_id = await connection.fetchval(
                    """
                    INSERT INTO semantic_silver.model_entity (
                        tenant_id, model_proposal_id, business_asset_id, technical_asset_id,
                        entity_name, physical_table_name, verification_status, attributes
                    ) VALUES ($1, $2, $3, $4, $5, $6, 'VERIFIED', $7::jsonb)
                    ON CONFLICT (tenant_id, model_proposal_id, entity_name)
                    DO UPDATE SET physical_table_name = EXCLUDED.physical_table_name,
                                  verification_status = 'VERIFIED', attributes = EXCLUDED.attributes
                    RETURNING id
                    """,
                    principal.tenant_id,
                    model_id,
                    mappings[0]["business_asset_id"],
                    mappings[0]["technical_asset_id"],
                    entity_name,
                    mappings[0]["technical_qualified_name"].rsplit(".", 1)[0]
                    if mappings[0]["column_name"]
                    else mappings[0]["technical_qualified_name"],
                    {"snapshotId": str(mappings[0]["snapshot_id"]), "evidenceBacked": True},
                )
                entity_count += 1
                for ordinal, mapping in enumerate(mappings, start=1):
                    await connection.execute(
                        """
                        INSERT INTO semantic_silver.model_attribute (
                            tenant_id, model_entity_id, business_asset_id, technical_asset_id,
                            attribute_name, physical_column_name, logical_data_type,
                            physical_data_type, nullable, critical_data_element,
                            verification_status, ordinal_position, attributes
                        ) VALUES (
                            $1, $2, $3, $4, $5, $6, $7, $7, $8, $9,
                            'VERIFIED', $10, $11::jsonb
                        )
                        ON CONFLICT (tenant_id, model_entity_id, attribute_name)
                        DO UPDATE SET physical_column_name = EXCLUDED.physical_column_name,
                                      physical_data_type = EXCLUDED.physical_data_type,
                                      verification_status = 'VERIFIED'
                        """,
                        principal.tenant_id,
                        entity_id,
                        mapping["business_asset_id"],
                        mapping["technical_asset_id"],
                        mapping["business_term"],
                        mapping["column_name"],
                        mapping["data_type"],
                        mapping["is_nullable"],
                        mapping["is_critical_data_element"],
                        ordinal,
                        {"mappingId": str(mapping["certified_mapping_id"])},
                    )
                    attribute_count += 1
            await connection.execute(
                """
                UPDATE semantic_silver.model_proposal
                SET verification_status = 'VERIFIED', lifecycle_status = 'VALIDATED',
                    proposal_payload = proposal_payload || $3::jsonb
                WHERE tenant_id = $1 AND id = $2
                """,
                principal.tenant_id,
                model_id,
                {
                    "generatedFromCertifiedGold": True,
                    "entityCount": entity_count,
                    "attributeCount": attribute_count,
                },
            )
            await connection.execute(
                """
                SELECT semantic_control.record_audit_event(
                    $1, $2, 'CERTIFIED_DATA_MODEL_GENERATED', 'DATA_MODEL', $3, $4,
                    NULL, $5::jsonb
                )
                """,
                principal.tenant_id,
                model["environment_id"],
                model_id,
                principal.actor_id,
                {"entityCount": entity_count, "attributeCount": attribute_count},
            )
        return {
            "model_id": str(model_id),
            "entity_count": entity_count,
            "attribute_count": attribute_count,
            "verification_status": "VERIFIED",
        }

