"""Collibra REST 2.0 integration for governed business assets and relations."""

from __future__ import annotations

import base64
from collections.abc import AsyncIterator
from typing import Any

from app.connectors.base import MetadataConnector
from app.core.errors import SourceConnectionError


class CollibraConnector(MetadataConnector):
    source_system = "COLLIBRA"

    def authorization_headers(self) -> dict[str, str]:
        auth_mode = self.descriptor.connection_configuration.get("authentication", "bearer")
        if auth_mode == "basic":
            encoded = base64.b64encode(self.credential.encode("utf-8")).decode("ascii")
            authorization = f"Basic {encoded}"
        else:
            authorization = f"Bearer {self.credential}"
        return {"Authorization": authorization, "Accept": "application/json"}

    async def iter_assets(self) -> AsyncIterator[dict[str, Any]]:
        config = self.descriptor.connection_configuration
        domains = config.get("domain_ids") or [None]
        for domain_id in domains:
            offset = 0
            for _ in range(self.max_pages):
                params: dict[str, Any] = {
                    "limit": self.page_size,
                    "offset": offset,
                    "excludeMeta": "false",
                }
                if domain_id:
                    params["domainId"] = str(domain_id)
                response = await self.get("/rest/2.0/assets", params=params)
                assets = response.get("results", [])
                if not isinstance(assets, list):
                    raise SourceConnectionError("Collibra assets response does not contain results")
                for asset in assets:
                    if isinstance(asset, dict):
                        yield asset
                total = response.get("total")
                offset += len(assets)
                if not assets or len(assets) < self.page_size or (
                    isinstance(total, int) and offset >= total
                ):
                    break
            else:
                raise SourceConnectionError("Collibra pagination exceeded the configured page limit")

    async def iter_relationships(self) -> AsyncIterator[dict[str, Any]]:
        config = self.descriptor.connection_configuration
        if not config.get("include_relationships", True):
            return
        offset = 0
        for _ in range(self.max_pages):
            response = await self.get(
                "/rest/2.0/relations", params={"limit": self.page_size, "offset": offset}
            )
            relations = response.get("results", [])
            if not isinstance(relations, list):
                raise SourceConnectionError("Collibra relations response does not contain results")
            for relation in relations:
                if isinstance(relation, dict):
                    yield relation
            total = response.get("total")
            offset += len(relations)
            if not relations or len(relations) < self.page_size or (
                isinstance(total, int) and offset >= total
            ):
                break

