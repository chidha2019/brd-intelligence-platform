"""Bounded source pagination, retries, and normalized integration errors."""

from __future__ import annotations

import asyncio
import logging
from abc import ABC, abstractmethod
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from typing import Any

import httpx

from app.core.errors import SourceConnectionError

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class SourceDescriptor:
    id: str
    environment_id: str
    source_system: str
    endpoint_url: str
    credential_secret_ref: str
    connection_configuration: dict[str, Any] = field(default_factory=dict)


class MetadataConnector(ABC):
    source_system: str

    def __init__(
        self,
        descriptor: SourceDescriptor,
        credential: str,
        *,
        timeout_seconds: float = 30.0,
        page_size: int = 100,
        max_pages: int = 1000,
    ) -> None:
        self.descriptor = descriptor
        self.credential = credential
        self.page_size = page_size
        self.max_pages = max_pages
        self.client = httpx.AsyncClient(
            base_url=descriptor.endpoint_url.rstrip("/"),
            timeout=httpx.Timeout(timeout_seconds, connect=min(timeout_seconds, 10.0)),
            limits=httpx.Limits(max_connections=10, max_keepalive_connections=5),
            follow_redirects=False,
        )

    @abstractmethod
    async def iter_assets(self) -> AsyncIterator[dict[str, Any]]:
        raise NotImplementedError

    async def iter_relationships(self) -> AsyncIterator[dict[str, Any]]:
        for relationship in ():
            yield relationship

    async def iter_lineage_events(self) -> AsyncIterator[dict[str, Any]]:
        for event in ():
            yield event

    @abstractmethod
    def authorization_headers(self) -> dict[str, str]:
        raise NotImplementedError

    async def get(self, path: str, *, params: dict[str, Any] | None = None) -> dict[str, Any]:
        for attempt in range(3):
            try:
                response = await self.client.get(
                    path, params=params, headers=self.authorization_headers()
                )
                if response.status_code in {429, 502, 503, 504} and attempt < 2:
                    await asyncio.sleep(0.5 * (2**attempt))
                    continue
                response.raise_for_status()
                payload = response.json()
                if not isinstance(payload, dict):
                    raise SourceConnectionError("Authoritative source returned a non-object JSON response")
                return payload
            except httpx.HTTPStatusError as exc:
                raise SourceConnectionError(
                    f"{self.source_system} returned HTTP {exc.response.status_code}",
                    details={"source": self.source_system, "status": exc.response.status_code},
                ) from exc
            except httpx.HTTPError as exc:
                if attempt == 2:
                    raise SourceConnectionError(
                        f"{self.source_system} could not be reached",
                        details={"source": self.source_system},
                    ) from exc
                await asyncio.sleep(0.5 * (2**attempt))
        raise SourceConnectionError(f"{self.source_system} retry budget exhausted")

    async def close(self) -> None:
        await self.client.aclose()
