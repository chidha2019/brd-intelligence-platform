"""Request-scoped identity and trace values."""

from __future__ import annotations

from contextvars import ContextVar
from dataclasses import dataclass
from uuid import UUID

request_id_context: ContextVar[str] = ContextVar("request_id", default="-")
tenant_id_context: ContextVar[str] = ContextVar("tenant_id", default="-")
actor_id_context: ContextVar[str] = ContextVar("actor_id", default="-")


@dataclass(frozen=True, slots=True)
class Principal:
    tenant_id: UUID
    actor_id: str
    roles: frozenset[str]
    subject: str
    token_id: str | None = None

    def has_any_role(self, *roles: str) -> bool:
        return "PLATFORM_ADMIN" in self.roles or bool(self.roles.intersection(roles))

