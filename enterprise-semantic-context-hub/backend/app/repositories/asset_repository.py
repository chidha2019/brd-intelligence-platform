"""Immutable Bronze ingestion and tenant-safe canonical Silver metadata persistence."""

from __future__ import annotations

from typing import Any
from uuid import UUID

import asyncpg

from app.core.context import Principal
from app.core.database import record_to_dict, records_to_list
from app.core.errors import NotFoundError
from app.domain.normalization import CanonicalAsset


class AssetRepository:
    def __init__(self, connection: asyncpg.Connection, principal: Principal) -> None:
        self.connection = connection
        self.principal = principal

    async def insert_bronze_asset(
        self,
        *,
        environment_id: UUID,
        source_connection_id: UUID,
        sync_job_id: UUID,
        source_system: str,
        source_object_id: str,
        source_object_type: str,
        payload: dict[str, Any],
    ) -> UUID:
        return await self.connection.fetchval(
            """
            INSERT INTO semantic_bronze.raw_asset (
                tenant_id, environment_id, source_connection_id, sync_job_id,
                source_system, source_object_id, source_object_type, payload, payload_hash
            ) VALUES (
                $1, $2, $3, $4, $5::semantic_control.source_system_type,
                $6, $7, $8::jsonb, semantic_control.sha256_jsonb($8::jsonb)
            )
            RETURNING id
            """,
            self.principal.tenant_id,
            environment_id,
            source_connection_id,
            sync_job_id,
            source_system,
            source_object_id,
            source_object_type,
            payload,
        )

    async def insert_bronze_relationship(
        self,
        *,
        environment_id: UUID,
        source_connection_id: UUID,
        sync_job_id: UUID,
        payload: dict[str, Any],
    ) -> UUID:
        relation_type = payload.get("type") or {}
        source = payload.get("source") or {}
        target = payload.get("target") or {}
        return await self.connection.fetchval(
            """
            INSERT INTO semantic_bronze.raw_relationship (
                tenant_id, environment_id, source_connection_id, sync_job_id,
                source_relationship_id, source_relationship_type, source_object_id,
                target_object_id, payload, payload_hash
            ) VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8,
                $9::jsonb, semantic_control.sha256_jsonb($9::jsonb)
            )
            RETURNING id
            """,
            self.principal.tenant_id,
            environment_id,
            source_connection_id,
            sync_job_id,
            str(payload.get("id", "")) or None,
            str(relation_type.get("role") or relation_type.get("name") or "OTHER"),
            str(source.get("id") or payload.get("sourceId") or "UNKNOWN"),
            str(target.get("id") or payload.get("targetId") or "UNKNOWN"),
            payload,
        )

    async def ingest_lineage_event(
        self,
        *,
        environment_id: UUID,
        source_connection_id: UUID,
        sync_job_id: UUID,
        payload: dict[str, Any],
    ) -> bool:
        bronze_lineage_id = await self.connection.fetchval(
            """
            INSERT INTO semantic_bronze.raw_lineage_event (
                tenant_id, environment_id, source_connection_id, sync_job_id,
                source_event_id, lineage_level, source_qualified_name,
                target_qualified_name, payload, payload_hash, source_event_at
            ) VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8,
                $9::jsonb, semantic_control.sha256_jsonb($9::jsonb), clock_timestamp()
            ) RETURNING id
            """,
            self.principal.tenant_id,
            environment_id,
            source_connection_id,
            sync_job_id,
            payload.get("source_event_id"),
            payload.get("lineage_level", "TABLE"),
            payload.get("source_qualified_name"),
            payload.get("target_qualified_name"),
            payload,
        )
        upstream = await self.connection.fetchval(
            """
            SELECT id FROM semantic_silver.canonical_asset
            WHERE tenant_id = $1 AND environment_id = $2
              AND qualified_name = $3 AND NOT is_deleted
            LIMIT 1
            """,
            self.principal.tenant_id,
            environment_id,
            payload.get("source_qualified_name"),
        )
        downstream = await self.connection.fetchval(
            """
            SELECT id FROM semantic_silver.canonical_asset
            WHERE tenant_id = $1 AND environment_id = $2
              AND qualified_name = $3 AND NOT is_deleted
            LIMIT 1
            """,
            self.principal.tenant_id,
            environment_id,
            payload.get("target_qualified_name"),
        )
        if upstream is None or downstream is None or upstream == downstream:
            return False
        await self.connection.execute(
            """
            INSERT INTO semantic_silver.lineage_edge (
                tenant_id, environment_id, upstream_asset_id, downstream_asset_id,
                raw_lineage_event_id, evidence_type, verification_status, evidence,
                first_observed_at, last_observed_at
            ) VALUES (
                $1, $2, $3, $4, $5, 'OBSERVED', 'VERIFIED', $6::jsonb,
                clock_timestamp(), clock_timestamp()
            )
            ON CONFLICT (tenant_id, upstream_asset_id, downstream_asset_id, evidence_type)
            DO UPDATE SET raw_lineage_event_id = EXCLUDED.raw_lineage_event_id,
                          evidence = EXCLUDED.evidence,
                          verification_status = 'VERIFIED',
                          last_observed_at = clock_timestamp()
            """,
            self.principal.tenant_id,
            environment_id,
            upstream,
            downstream,
            bronze_lineage_id,
            [{"bronzeLineageEventId": str(bronze_lineage_id), "source": "DATABRICKS", "observed": True}],
        )
        return True

    async def upsert_canonical_asset(
        self,
        *,
        environment_id: UUID,
        source_connection_id: UUID,
        bronze_asset_id: UUID,
        asset: CanonicalAsset,
    ) -> tuple[dict, bool]:
        existing = await self.connection.fetchval(
            """
            SELECT id FROM semantic_silver.canonical_asset
            WHERE tenant_id = $1 AND source_connection_id = $2
              AND source_object_id = $3 AND source_object_type = $4
            """,
            self.principal.tenant_id,
            source_connection_id,
            asset.source_object_id,
            asset.source_object_type,
        )
        row = await self.connection.fetchrow(
            """
            INSERT INTO semantic_silver.canonical_asset (
                tenant_id, environment_id, source_connection_id, latest_bronze_asset_id,
                source_system, source_object_id, source_object_type, asset_type,
                canonical_name, normalized_name, qualified_name, description, domain_key,
                catalog_name, schema_name, table_name, column_name, data_type, is_nullable,
                source_approval_status, is_critical_data_element, attributes, last_seen_at
            ) VALUES (
                $1, $2, $3, $4, $5::semantic_control.source_system_type, $6, $7,
                $8::semantic_control.asset_type, $9, $10, $11, $12, $13, $14, $15,
                $16, $17, $18, $19, $20, $21, $22::jsonb, clock_timestamp()
            )
            ON CONFLICT (tenant_id, source_connection_id, source_object_id, source_object_type)
            DO UPDATE SET
                latest_bronze_asset_id = EXCLUDED.latest_bronze_asset_id,
                asset_type = EXCLUDED.asset_type,
                canonical_name = EXCLUDED.canonical_name,
                normalized_name = EXCLUDED.normalized_name,
                qualified_name = EXCLUDED.qualified_name,
                description = EXCLUDED.description,
                domain_key = EXCLUDED.domain_key,
                catalog_name = EXCLUDED.catalog_name,
                schema_name = EXCLUDED.schema_name,
                table_name = EXCLUDED.table_name,
                column_name = EXCLUDED.column_name,
                data_type = EXCLUDED.data_type,
                is_nullable = EXCLUDED.is_nullable,
                source_approval_status = EXCLUDED.source_approval_status,
                is_critical_data_element = EXCLUDED.is_critical_data_element,
                attributes = EXCLUDED.attributes,
                is_deleted = FALSE,
                last_seen_at = clock_timestamp()
            RETURNING *
            """,
            self.principal.tenant_id,
            environment_id,
            source_connection_id,
            bronze_asset_id,
            asset.source_system,
            asset.source_object_id,
            asset.source_object_type,
            asset.asset_type,
            asset.canonical_name,
            asset.normalized_name,
            asset.qualified_name,
            asset.description,
            asset.domain_key,
            asset.catalog_name,
            asset.schema_name,
            asset.table_name,
            asset.column_name,
            asset.data_type,
            asset.is_nullable,
            asset.source_approval_status,
            asset.is_critical_data_element,
            asset.attributes,
        )
        record = record_to_dict(row)
        await self._version_asset(UUID(record["id"]), bronze_asset_id, asset.to_dict())
        await self._upsert_owner(UUID(record["id"]), asset)
        return record, existing is None

    async def _version_asset(
        self, asset_id: UUID, bronze_asset_id: UUID, canonical_payload: dict[str, Any]
    ) -> None:
        current_hash = await self.connection.fetchval(
            """
            SELECT payload_hash FROM semantic_silver.asset_version
            WHERE tenant_id = $1 AND asset_id = $2 AND valid_to IS NULL
            """,
            self.principal.tenant_id,
            asset_id,
        )
        next_hash = await self.connection.fetchval(
            "SELECT semantic_control.sha256_jsonb($1::jsonb)", canonical_payload
        )
        if current_hash == next_hash:
            return
        await self.connection.execute(
            """
            UPDATE semantic_silver.asset_version
            SET valid_to = clock_timestamp()
            WHERE tenant_id = $1 AND asset_id = $2 AND valid_to IS NULL
            """,
            self.principal.tenant_id,
            asset_id,
        )
        await self.connection.execute(
            """
            INSERT INTO semantic_silver.asset_version (
                tenant_id, asset_id, bronze_asset_id, version_number, canonical_payload, payload_hash
            ) VALUES (
                $1, $2, $3,
                COALESCE((SELECT max(version_number) + 1 FROM semantic_silver.asset_version
                          WHERE tenant_id = $1 AND asset_id = $2), 1),
                $4::jsonb, semantic_control.sha256_jsonb($4::jsonb)
            )
            """,
            self.principal.tenant_id,
            asset_id,
            bronze_asset_id,
            canonical_payload,
        )

    async def _upsert_owner(self, asset_id: UUID, asset: CanonicalAsset) -> None:
        owner = asset.attributes.get("owner")
        if not owner:
            return
        existing = await self.connection.fetchval(
            """
            SELECT id FROM semantic_silver.asset_responsibility
            WHERE tenant_id = $1 AND asset_id = $2 AND responsibility_type = 'OWNER'
              AND external_principal_identifier = $3 AND active
            """,
            self.principal.tenant_id,
            asset_id,
            str(owner),
        )
        if not existing:
            await self.connection.execute(
                """
                INSERT INTO semantic_silver.asset_responsibility (
                    tenant_id, asset_id, external_principal_identifier,
                    responsibility_type, source_system
                ) VALUES ($1, $2, $3, 'OWNER', $4::semantic_control.source_system_type)
                """,
                self.principal.tenant_id,
                asset_id,
                str(owner),
                asset.source_system,
            )

    async def record_ingestion_error(
        self,
        *,
        source_connection_id: UUID,
        sync_job_id: UUID,
        source_object_id: str | None,
        error_code: str,
        error_message: str,
    ) -> None:
        await self.connection.execute(
            """
            INSERT INTO semantic_bronze.ingestion_error (
                tenant_id, source_connection_id, sync_job_id, source_object_id,
                error_code, error_message
            ) VALUES ($1, $2, $3, $4, $5, $6)
            """,
            self.principal.tenant_id,
            source_connection_id,
            sync_job_id,
            source_object_id,
            error_code,
            error_message[:2000],
        )

    async def search_assets(
        self,
        *,
        query: str | None,
        source_system: str | None,
        asset_type: str | None,
        domain_key: str | None,
        limit: int,
        offset: int,
    ) -> dict:
        args = [self.principal.tenant_id, query, source_system, asset_type, domain_key]
        where = """
            tenant_id = $1 AND NOT is_deleted
            AND ($2::text IS NULL OR canonical_name ILIKE '%' || $2 || '%'
                 OR qualified_name ILIKE '%' || $2 || '%')
            AND ($3::text IS NULL OR source_system::text = $3)
            AND ($4::text IS NULL OR asset_type::text = $4)
            AND ($5::text IS NULL OR domain_key = $5)
        """
        total = await self.connection.fetchval(
            f"SELECT count(*) FROM semantic_silver.canonical_asset WHERE {where}", *args
        )
        rows = await self.connection.fetch(
            f"""
            SELECT * FROM semantic_silver.canonical_asset
            WHERE {where}
            ORDER BY canonical_name, source_system
            LIMIT $6 OFFSET $7
            """,
            *args,
            limit,
            offset,
        )
        return {"items": records_to_list(rows), "total": total, "limit": limit, "offset": offset}

    async def get_asset(self, asset_id: UUID) -> dict:
        row = await self.connection.fetchrow(
            "SELECT * FROM semantic_silver.canonical_asset WHERE tenant_id = $1 AND id = $2",
            self.principal.tenant_id,
            asset_id,
        )
        if row is None:
            raise NotFoundError(f"Canonical asset {asset_id} does not exist")
        result = record_to_dict(row)
        versions = await self.connection.fetch(
            """
            SELECT id, version_number, payload_hash, valid_from, valid_to
            FROM semantic_silver.asset_version
            WHERE tenant_id = $1 AND asset_id = $2 ORDER BY version_number DESC LIMIT 20
            """,
            self.principal.tenant_id,
            asset_id,
        )
        responsibilities = await self.connection.fetch(
            """
            SELECT * FROM semantic_silver.asset_responsibility
            WHERE tenant_id = $1 AND asset_id = $2 AND active
            """,
            self.principal.tenant_id,
            asset_id,
        )
        result["versions"] = records_to_list(versions)
        result["responsibilities"] = records_to_list(responsibilities)
        return result

    async def list_bronze_events(
        self, source_id: UUID | None, limit: int, offset: int
    ) -> dict:
        total = await self.connection.fetchval(
            """
            SELECT count(*) FROM semantic_bronze.raw_asset
            WHERE tenant_id = $1 AND ($2::uuid IS NULL OR source_connection_id = $2)
            """,
            self.principal.tenant_id,
            source_id,
        )
        rows = await self.connection.fetch(
            """
            SELECT id, environment_id, source_connection_id, sync_job_id,
                   source_system, source_object_id, source_object_type,
                   operation_type, payload_hash, source_updated_at, ingested_at
            FROM semantic_bronze.raw_asset
            WHERE tenant_id = $1 AND ($2::uuid IS NULL OR source_connection_id = $2)
            ORDER BY ingested_at DESC LIMIT $3 OFFSET $4
            """,
            self.principal.tenant_id,
            source_id,
            limit,
            offset,
        )
        return {"items": records_to_list(rows), "total": total, "limit": limit, "offset": offset}
