"""Worker tasks reconstruct verified service identity and create isolated PostgreSQL pools."""

from __future__ import annotations

import asyncio
import logging
from uuid import UUID

from app.core.config import get_settings
from app.core.context import Principal
from app.core.database import Database
from app.services.synchronization import SynchronizationService
from app.workers.celery_app import celery_app

logger = logging.getLogger(__name__)


@celery_app.task(name="semantic_hub.execute_source_synchronization", bind=True)
def execute_source_synchronization(self, identity: dict, source_id: str, job_id: str) -> dict:
    return asyncio.run(_execute(identity, source_id, job_id))


async def _execute(identity: dict, source_id: str, job_id: str) -> dict:
    settings = get_settings()
    principal = Principal(
        tenant_id=UUID(identity["tenant_id"]),
        actor_id=str(identity["actor_id"]),
        subject=str(identity["subject"]),
        roles=frozenset(identity["roles"]),
    )
    database = Database(settings)
    await database.connect()
    try:
        logger.info("Durable source synchronization task started job=%s", job_id)
        return await SynchronizationService(database, settings).execute_job(
            principal, UUID(source_id), UUID(job_id)
        )
    finally:
        await database.disconnect()

