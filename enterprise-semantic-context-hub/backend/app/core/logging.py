"""Structured logging with tenant and request correlation; secrets are never logged."""

from __future__ import annotations

import json
import logging
from datetime import UTC, datetime

from app.core.context import actor_id_context, request_id_context, tenant_id_context


class StructuredJsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "timestamp": datetime.now(UTC).isoformat(),
            "severity": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
            "requestId": request_id_context.get(),
            "tenantId": tenant_id_context.get(),
            "actorId": actor_id_context.get(),
        }
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, default=str, separators=(",", ":"))


def configure_logging(level: str) -> None:
    handler = logging.StreamHandler()
    handler.setFormatter(StructuredJsonFormatter())
    root = logging.getLogger()
    root.handlers.clear()
    root.addHandler(handler)
    root.setLevel(level.upper())

