"""Correlation identifiers, security headers, request timing, and structured audit logs."""

from __future__ import annotations

import logging
from time import perf_counter
from uuid import uuid4

from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.context import actor_id_context, request_id_context, tenant_id_context
from app.core.metrics import HTTP_DURATION, HTTP_REQUESTS

logger = logging.getLogger(__name__)


class GovernanceRequestMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        request_id = request.headers.get("X-Request-ID") or str(uuid4())
        token = request_id_context.set(request_id)
        tenant_token = tenant_id_context.set("-")
        actor_token = actor_id_context.set("-")
        started = perf_counter()
        try:
            response = await call_next(request)
            duration = perf_counter() - started
            route = request.scope.get("route")
            route_name = getattr(route, "path", request.url.path)
            HTTP_REQUESTS.labels(request.method, route_name, str(response.status_code)).inc()
            HTTP_DURATION.labels(request.method, route_name).observe(duration)
            response.headers["X-Request-ID"] = request_id
            response.headers["X-Content-Type-Options"] = "nosniff"
            response.headers["Referrer-Policy"] = "no-referrer"
            response.headers["Cache-Control"] = "no-store"
            logger.info(
                "HTTP %s %s completed with status=%s duration_ms=%.2f",
                request.method,
                request.url.path,
                response.status_code,
                duration * 1000,
            )
            return response
        finally:
            request_id_context.reset(token)
            tenant_id_context.reset(tenant_token)
            actor_id_context.reset(actor_token)

