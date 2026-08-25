"""Source registration and synchronization lifecycle persistence."""

from __future__ import annotations

from uuid import UUID

import asyncpg

from app.api.schemas import SourceCreate, SourceUpdate
from app.core.context import Principal
from app.core.database import record_to_dict, records_to_list
from app.core.errors import NotFoundError


class SourceRepository:
    def __init__(self, connection: asyncpg.Connection, principal: Principal) -> None:
        self.connection = connection
        self.principal = principal

    async def list_sources(self) -> list[dict]:
        rows = await self.connection.fetch(
            """
            SELECT source.*, health.freshness_status, health.latest_sync_status,
                   health.latest_sync_completed_at
            FROM semantic_control.source_connection source
            LEFT JOIN semantic_control.v_source_sync_health health
              ON health.tenant_id = source.tenant_id
             AND health.source_connection_id = source.id
            WHERE source.tenant_id = $1
            ORDER BY source.source_system, source.display_name
            """,
            self.principal.tenant_id,
        )
        return records_to_list(rows)

    async def get_source(self, source_id: UUID) -> dict:
        row = await self.connection.fetchrow(
            "SELECT * FROM semantic_control.source_connection WHERE tenant_id = $1 AND id = $2",
            self.principal.tenant_id,
            source_id,
        )
        if row is None:
            raise NotFoundError(f"Source connection {source_id} does not exist")
        return record_to_dict(row)

    async def create_source(self, payload: SourceCreate) -> dict:
        row = await self.connection.fetchrow(
            """
            INSERT INTO semantic_control.source_connection (
                tenant_id, environment_id, source_system, connection_key, display_name,
                endpoint_url, credential_secret_ref, connection_configuration,
                freshness_sla_seconds
            ) VALUES ($1, $2, $3::semantic_control.source_system_type, $4, $5, $6, $7, $8, $9)
            RETURNING *
            """,
            self.principal.tenant_id,
            payload.environment_id,
            payload.source_system,
            payload.connection_key,
            payload.display_name,
            payload.endpoint_url,
            payload.credential_secret_ref,
            payload.connection_configuration,
            payload.freshness_sla_seconds,
        )
        return record_to_dict(row)

    async def update_source(self, source_id: UUID, payload: SourceUpdate) -> dict:
        current = await self.get_source(source_id)
        changes = payload.model_dump(exclude_unset=True)
        row = await self.connection.fetchrow(
            """
            UPDATE semantic_control.source_connection
            SET display_name = $3, freshness_sla_seconds = $4,
                active = $5, connection_configuration = $6
            WHERE tenant_id = $1 AND id = $2
            RETURNING *
            """,
            self.principal.tenant_id,
            source_id,
            changes.get("display_name", current["display_name"]),
            changes.get("freshness_sla_seconds", current["freshness_sla_seconds"]),
            changes.get("active", current["active"]),
            changes.get("connection_configuration", current["connection_configuration"]),
        )
        return record_to_dict(row)

    async def start_sync(self, source_id: UUID, sync_mode: str) -> UUID:
        return await self.connection.fetchval(
            "SELECT semantic_control.start_sync_job($1, $2, $3, $4)",
            self.principal.tenant_id,
            source_id,
            sync_mode,
            self.principal.actor_id,
        )

    async def finish_sync(
        self,
        job_id: UUID,
        status: str,
        *,
        discovered: int,
        created: int,
        updated: int,
        deleted: int,
        failed: int,
        error_summary: str | None = None,
    ) -> None:
        await self.connection.execute(
            """
            SELECT semantic_control.complete_sync_job(
                $1, $2, $3::semantic_control.sync_status, $4,
                $5, $6, $7, $8, $9, $10
            )
            """,
            self.principal.tenant_id,
            job_id,
            status,
            self.principal.actor_id,
            discovered,
            created,
            updated,
            deleted,
            failed,
            error_summary,
        )

    async def list_jobs(self, source_id: UUID | None, limit: int) -> list[dict]:
        rows = await self.connection.fetch(
            """
            SELECT job.*, source.source_system, source.display_name AS source_name
            FROM semantic_control.sync_job job
            JOIN semantic_control.source_connection source
              ON source.tenant_id = job.tenant_id AND source.id = job.source_connection_id
            WHERE job.tenant_id = $1 AND ($2::uuid IS NULL OR job.source_connection_id = $2)
            ORDER BY job.created_at DESC
            LIMIT $3
            """,
            self.principal.tenant_id,
            source_id,
            limit,
        )
        return records_to_list(rows)

