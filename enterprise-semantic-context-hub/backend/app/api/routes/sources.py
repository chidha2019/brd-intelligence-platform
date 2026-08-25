"""Authoritative source registration, bounded synchronization, and sync observability."""

from __future__ import annotations

import logging
from uuid import UUID

import asyncpg
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query

from app.api.dependencies import get_connection, get_database, write_audit
from app.api.schemas import SourceCreate, SourceUpdate, SynchronizationRequest
from app.core.config import Settings, get_settings
from app.core.context import Principal
from app.core.database import Database
from app.core.security import require_roles
from app.repositories.source_repository import SourceRepository
from app.services.synchronization import SynchronizationService

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/sources", tags=["Authoritative Sources"])


async def _execute_background_sync(service, principal, source_id, job_id) -> None:
    try:
        await service.execute_job(principal, source_id, job_id)
    except Exception:
        logger.exception("Background source synchronization terminated unsuccessfully")


@router.get("")
async def list_sources(
    principal: Principal = Depends(require_roles("SOURCE_ADMIN", "SEMANTIC_READER")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return {"items": await SourceRepository(connection, principal).list_sources()}


@router.get("/jobs")
async def list_synchronization_jobs(
    source_id: UUID | None = None,
    limit: int = Query(default=50, ge=1, le=500),
    principal: Principal = Depends(require_roles("SOURCE_ADMIN", "SEMANTIC_READER")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return {"items": await SourceRepository(connection, principal).list_jobs(source_id, limit)}


@router.post("", status_code=201)
async def create_source(
    payload: SourceCreate,
    principal: Principal = Depends(require_roles("SOURCE_ADMIN")),
    connection: asyncpg.Connection = Depends(get_connection),
    settings: Settings = Depends(get_settings),
) -> dict:
    if settings.app_env in {"production", "staging"} and not payload.endpoint_url.startswith("https://"):
        raise HTTPException(status_code=422, detail="Production source endpoints must use HTTPS")
    source = await SourceRepository(connection, principal).create_source(payload)
    await write_audit(
        connection,
        principal,
        event_type="SOURCE_CONNECTION_REGISTERED",
        entity_type="SOURCE_CONNECTION",
        entity_id=UUID(source["id"]),
        environment_id=payload.environment_id,
        new_state={"sourceSystem": payload.source_system, "connectionKey": payload.connection_key},
    )
    return source


@router.get("/{source_id}")
async def get_source(
    source_id: UUID,
    principal: Principal = Depends(require_roles("SOURCE_ADMIN", "SEMANTIC_READER")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return await SourceRepository(connection, principal).get_source(source_id)


@router.patch("/{source_id}")
async def update_source(
    source_id: UUID,
    payload: SourceUpdate,
    principal: Principal = Depends(require_roles("SOURCE_ADMIN")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    source = await SourceRepository(connection, principal).update_source(source_id, payload)
    await write_audit(
        connection,
        principal,
        event_type="SOURCE_CONNECTION_UPDATED",
        entity_type="SOURCE_CONNECTION",
        entity_id=source_id,
        environment_id=UUID(source["environment_id"]),
        new_state={"active": source["active"]},
    )
    return source


@router.post("/{source_id}/synchronize", status_code=202)
async def synchronize_source(
    source_id: UUID,
    payload: SynchronizationRequest,
    background_tasks: BackgroundTasks,
    principal: Principal = Depends(require_roles("SOURCE_ADMIN", "WORKFLOW_SERVICE")),
    database: Database = Depends(get_database),
    settings: Settings = Depends(get_settings),
) -> dict:
    service = SynchronizationService(database, settings)
    job = await service.create_job(principal, source_id, payload.sync_mode)
    job_id = UUID(job["job_id"])
    if payload.run_in_background:
        if settings.sync_executor == "celery":
            from app.workers.tasks import execute_source_synchronization

            try:
                execute_source_synchronization.delay(
                    {
                        "tenant_id": str(principal.tenant_id),
                        "actor_id": principal.actor_id,
                        "subject": principal.subject,
                        "roles": sorted(principal.roles),
                    },
                    str(source_id),
                    str(job_id),
                )
            except Exception as exc:
                logger.exception("Durable synchronization queue could not accept job=%s", job_id)
                async with database.transaction(principal) as connection:
                    await SourceRepository(connection, principal).finish_sync(
                        job_id,
                        "FAILED",
                        discovered=0,
                        created=0,
                        updated=0,
                        deleted=0,
                        failed=0,
                        error_summary="Durable synchronization queue is unavailable",
                    )
                raise HTTPException(
                    status_code=503, detail="Durable synchronization queue is unavailable"
                ) from exc
        else:
            background_tasks.add_task(_execute_background_sync, service, principal, source_id, job_id)
        return {"job_id": job["job_id"], "source_id": str(source_id), "status": "RUNNING"}
    return await service.execute_job(principal, source_id, job_id)
