"""Async PostgreSQL lifecycle with mandatory transaction-local tenant identity."""

from __future__ import annotations

import json
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

import asyncpg

from app.core.config import Settings
from app.core.context import Principal

logger = logging.getLogger(__name__)


async def _initialize_connection(connection: asyncpg.Connection) -> None:
    await connection.set_type_codec(
        "jsonb", encoder=json.dumps, decoder=json.loads, schema="pg_catalog"
    )
    await connection.set_type_codec(
        "json", encoder=json.dumps, decoder=json.loads, schema="pg_catalog"
    )


class Database:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.pool: asyncpg.Pool | None = None

    async def connect(self) -> None:
        self.pool = await asyncpg.create_pool(
            dsn=self.settings.database_url.get_secret_value(),
            min_size=self.settings.database_pool_min_size,
            max_size=self.settings.database_pool_max_size,
            command_timeout=self.settings.database_command_timeout_seconds,
            init=_initialize_connection,
        )
        logger.info("PostgreSQL connection pool initialized")

    async def disconnect(self) -> None:
        if self.pool is not None:
            await self.pool.close()
            self.pool = None
            logger.info("PostgreSQL connection pool closed")

    async def ping(self) -> bool:
        if self.pool is None:
            return False
        async with self.pool.acquire() as connection:
            return await connection.fetchval("SELECT 1") == 1

    @asynccontextmanager
    async def transaction(self, principal: Principal) -> AsyncIterator[asyncpg.Connection]:
        if self.pool is None:
            raise RuntimeError("PostgreSQL connection pool is unavailable")
        async with self.pool.acquire() as connection, connection.transaction():
            await connection.execute(
                "SELECT semantic_control.set_request_context($1::uuid, $2::text)",
                principal.tenant_id,
                principal.actor_id,
            )
            yield connection


def serialize_value(value: Any) -> Any:
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, dict):
        return {key: serialize_value(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [serialize_value(item) for item in value]
    return value


def record_to_dict(record: asyncpg.Record | dict | None) -> dict | None:
    if record is None:
        return None
    return {key: serialize_value(value) for key, value in dict(record).items()}


def records_to_list(records: list[asyncpg.Record]) -> list[dict]:
    return [record_to_dict(record) for record in records if record is not None]

