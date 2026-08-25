"""Request dependencies for tenant-bound transactions and service access."""

from __future__ import annotations

from collections.abc import AsyncIterator

import asyncpg
from fastapi import Depends, Request

from app.core.context import Principal
from app.core.database import Database
from app.core.security import get_principal


def get_database(request: Request) -> Database:
    return request.app.state.database


async def get_connection(
    database: Database = Depends(get_database),
    principal: Principal = Depends(get_principal),
) -> AsyncIterator[asyncpg.Connection]:
    async with database.transaction(principal) as connection:
        yield connection


async def write_audit(
    connection: asyncpg.Connection,
    principal: Principal,
    *,
    event_type: str,
    entity_type: str,
    entity_id,
    environment_id=None,
    new_state: dict | None = None,
) -> None:
    await connection.execute(
        "SELECT semantic_control.record_audit_event($1, $2, $3, $4, $5, $6, NULL, $7)",
        principal.tenant_id,
        environment_id,
        event_type,
        entity_type,
        entity_id,
        principal.actor_id,
        new_state,
    )

