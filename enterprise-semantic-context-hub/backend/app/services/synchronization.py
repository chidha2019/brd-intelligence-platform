"""Bounded source ingestion that records immutable Bronze evidence and canonical Silver assets."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from uuid import UUID

from app.connectors.base import MetadataConnector, SourceDescriptor
from app.connectors.collibra import CollibraConnector
from app.connectors.databricks import DatabricksConnector
from app.connectors.secrets import SecretResolver
from app.core.config import Settings
from app.core.context import Principal
from app.core.database import Database
from app.core.errors import SourceConnectionError
from app.core.metrics import ASSETS_INGESTED, SOURCE_SYNC_JOBS
from app.domain.integrity import assert_no_sensitive_keys
from app.domain.normalization import normalize_collibra_asset, normalize_databricks_asset
from app.repositories.asset_repository import AssetRepository
from app.repositories.source_repository import SourceRepository

logger = logging.getLogger(__name__)


@dataclass(slots=True)
class SynchronizationCounts:
    discovered: int = 0
    created: int = 0
    updated: int = 0
    deleted: int = 0
    failed: int = 0
    relationships: int = 0
    lineage_edges: int = 0


class SynchronizationService:
    def __init__(self, database: Database, settings: Settings) -> None:
        self.database = database
        self.settings = settings
        self.secrets = SecretResolver(timeout_seconds=settings.source_request_timeout_seconds)

    async def create_job(self, principal: Principal, source_id: UUID, sync_mode: str) -> dict:
        async with self.database.transaction(principal) as connection:
            repository = SourceRepository(connection, principal)
            source = await repository.get_source(source_id)
            job_id = await repository.start_sync(source_id, sync_mode)
        return {"job_id": str(job_id), "source": source, "status": "RUNNING"}

    async def execute_job(self, principal: Principal, source_id: UUID, job_id: UUID) -> dict:
        counts = SynchronizationCounts()
        source_system = "UNKNOWN"
        connector: MetadataConnector | None = None
        try:
            async with self.database.transaction(principal) as connection:
                source = await SourceRepository(connection, principal).get_source(source_id)
            source_system = source["source_system"]
            descriptor = SourceDescriptor(
                id=source["id"],
                environment_id=source["environment_id"],
                source_system=source_system,
                endpoint_url=source["endpoint_url"],
                credential_secret_ref=source["credential_secret_ref"],
                connection_configuration=source["connection_configuration"],
            )
            credential = await self.secrets.resolve(descriptor.credential_secret_ref)
            connector = self._connector_for(descriptor, credential)
            default_domain = descriptor.connection_configuration.get("default_domain")
            async for raw_asset in connector.iter_assets():
                counts.discovered += 1
                try:
                    assert_no_sensitive_keys(raw_asset, label="authoritative source payload")
                    canonical = (
                        normalize_collibra_asset(raw_asset, default_domain)
                        if source_system == "COLLIBRA"
                        else normalize_databricks_asset(raw_asset, default_domain)
                    )
                    async with self.database.transaction(principal) as connection:
                        assets = AssetRepository(connection, principal)
                        bronze_id = await assets.insert_bronze_asset(
                            environment_id=UUID(descriptor.environment_id),
                            source_connection_id=source_id,
                            sync_job_id=job_id,
                            source_system=source_system,
                            source_object_id=canonical.source_object_id,
                            source_object_type=canonical.source_object_type,
                            payload=raw_asset,
                        )
                        _, created = await assets.upsert_canonical_asset(
                            environment_id=UUID(descriptor.environment_id),
                            source_connection_id=source_id,
                            bronze_asset_id=bronze_id,
                            asset=canonical,
                        )
                    counts.created += int(created)
                    counts.updated += int(not created)
                    ASSETS_INGESTED.labels(source_system, canonical.asset_type).inc()
                except Exception as exc:
                    counts.failed += 1
                    source_object_id = str(raw_asset.get("id") or raw_asset.get("name") or "")
                    logger.warning(
                        "Metadata object normalization failed source=%s object=%s reason=%s",
                        source_system,
                        source_object_id,
                        type(exc).__name__,
                    )
                    async with self.database.transaction(principal) as connection:
                        await AssetRepository(connection, principal).record_ingestion_error(
                            source_connection_id=source_id,
                            sync_job_id=job_id,
                            source_object_id=source_object_id or None,
                            error_code="ASSET_NORMALIZATION_FAILED",
                            error_message=str(exc),
                        )

            if source_system == "COLLIBRA":
                async for relationship in connector.iter_relationships():
                    assert_no_sensitive_keys(relationship, label="authoritative relationship payload")
                    async with self.database.transaction(principal) as connection:
                        await AssetRepository(connection, principal).insert_bronze_relationship(
                            environment_id=UUID(descriptor.environment_id),
                            source_connection_id=source_id,
                            sync_job_id=job_id,
                            payload=relationship,
                        )
                    counts.relationships += 1

            if source_system == "DATABRICKS":
                async for event in connector.iter_lineage_events():
                    assert_no_sensitive_keys(event, label="authoritative lineage event")
                    async with self.database.transaction(principal) as connection:
                        linked = await AssetRepository(connection, principal).ingest_lineage_event(
                            environment_id=UUID(descriptor.environment_id),
                            source_connection_id=source_id,
                            sync_job_id=job_id,
                            payload=event,
                        )
                    counts.lineage_edges += int(linked)

            terminal_status = "PARTIAL" if counts.failed else "SUCCEEDED"
            await self._complete(principal, source_id, job_id, source_system, terminal_status, counts)
            return {
                "job_id": str(job_id),
                "status": terminal_status,
                "counts": counts.__dict__ if hasattr(counts, "__dict__") else {
                    "discovered": counts.discovered,
                    "created": counts.created,
                    "updated": counts.updated,
                    "failed": counts.failed,
                    "relationships": counts.relationships,
                    "lineage_edges": counts.lineage_edges,
                },
            }
        except Exception as exc:
            logger.exception("Authoritative source synchronization failed source=%s", source_system)
            await self._complete(
                principal,
                source_id,
                job_id,
                source_system,
                "FAILED",
                counts,
                error_summary=f"{type(exc).__name__}: {str(exc)[:500]}",
            )
            raise
        finally:
            if connector is not None:
                await connector.close()

    async def _complete(
        self,
        principal: Principal,
        source_id: UUID,
        job_id: UUID,
        source_system: str,
        status: str,
        counts: SynchronizationCounts,
        error_summary: str | None = None,
    ) -> None:
        async with self.database.transaction(principal) as connection:
            await SourceRepository(connection, principal).finish_sync(
                job_id,
                status,
                discovered=counts.discovered,
                created=counts.created,
                updated=counts.updated,
                deleted=counts.deleted,
                failed=counts.failed,
                error_summary=error_summary,
            )
        SOURCE_SYNC_JOBS.labels(source_system, status).inc()

    def _connector_for(self, descriptor: SourceDescriptor, credential: str) -> MetadataConnector:
        connector_types = {"COLLIBRA": CollibraConnector, "DATABRICKS": DatabricksConnector}
        connector_type = connector_types.get(descriptor.source_system)
        if connector_type is None:
            raise SourceConnectionError(
                f"Source synchronization is not implemented for {descriptor.source_system}"
            )
        return connector_type(
            descriptor,
            credential,
            timeout_seconds=self.settings.source_request_timeout_seconds,
            page_size=self.settings.source_page_size,
            max_pages=self.settings.source_max_pages,
        )
