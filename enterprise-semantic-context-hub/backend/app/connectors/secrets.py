"""Resolve credential references without returning or recording credential values in API responses."""

from __future__ import annotations

import os
from pathlib import Path
from urllib.parse import urlparse

import httpx

from app.core.errors import SecretResolutionError


class SecretResolver:
    def __init__(self, *, timeout_seconds: float = 10.0) -> None:
        self.timeout_seconds = timeout_seconds

    async def resolve(self, reference: str) -> str:
        if reference.startswith("env://"):
            name = reference.removeprefix("env://")
            value = os.environ.get(name)
            if not value:
                raise SecretResolutionError(f"Credential environment variable {name} is not configured")
            return value
        if reference.startswith("file://"):
            path = Path(urlparse(reference).path)
            try:
                value = path.read_text(encoding="utf-8").strip()
            except OSError as exc:
                raise SecretResolutionError("Mounted credential reference cannot be read") from exc
            if not value:
                raise SecretResolutionError("Mounted credential reference is empty")
            return value
        if reference.startswith("vault://"):
            return await self._resolve_vault(reference)
        raise SecretResolutionError("Unsupported secret reference; expected env://, file://, or vault://")

    async def _resolve_vault(self, reference: str) -> str:
        vault_address = os.environ.get("VAULT_ADDR", "").rstrip("/")
        vault_token = os.environ.get("VAULT_TOKEN", "")
        if not vault_address or not vault_token:
            raise SecretResolutionError("VAULT_ADDR and VAULT_TOKEN must be configured for vault references")
        location = reference.removeprefix("vault://")
        path, separator, field = location.partition("#")
        if not path or not separator or not field:
            raise SecretResolutionError("Vault references must follow vault://mount/path#field")
        async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
            try:
                response = await client.get(
                    f"{vault_address}/v1/{path}", headers={"X-Vault-Token": vault_token}
                )
                response.raise_for_status()
            except httpx.HTTPError as exc:
                raise SecretResolutionError("External secret manager rejected the credential request") from exc
        data = response.json().get("data", {})
        payload = data.get("data", data)
        value = payload.get(field)
        if not isinstance(value, str) or not value:
            raise SecretResolutionError("Requested external credential field is missing")
        return value

