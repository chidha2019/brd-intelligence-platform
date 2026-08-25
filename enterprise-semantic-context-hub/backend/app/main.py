"""Production-oriented FastAPI application for governed semantic context management."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

import asyncpg
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest

from app import __version__
from app.api.routes import assets, governance, health, operations, sources
from app.core.config import get_settings
from app.core.context import request_id_context
from app.core.database import Database
from app.core.errors import SemanticHubError
from app.core.logging import configure_logging
from app.core.middleware import GovernanceRequestMiddleware

settings = get_settings()
configure_logging(settings.log_level)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(application: FastAPI):
    database = Database(settings)
    await database.connect()
    application.state.database = database
    logger.info("Enterprise Semantic Context Hub started environment=%s", settings.app_env)
    yield
    await database.disconnect()


app = FastAPI(
    title=settings.app_name,
    version=__version__,
    description=(
        "Evidence-backed enterprise semantic governance platform integrating Collibra, "
        "Databricks Unity Catalog, maker-checker approvals, and certified Gold context."
    ),
    lifespan=lifespan,
    docs_url="/docs" if settings.app_env != "production" else None,
    redoc_url="/redoc" if settings.app_env != "production" else None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Tenant-ID", "X-Actor-ID", "X-Roles", "X-Request-ID"],
)
app.add_middleware(GovernanceRequestMiddleware)

for router in (health.router, sources.router, assets.router, governance.router, operations.router):
    app.include_router(router, prefix=settings.api_prefix)


@app.exception_handler(SemanticHubError)
async def semantic_hub_error_handler(request: Request, exc: SemanticHubError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "error": exc.code,
            "message": exc.message,
            "details": exc.details,
            "requestId": request_id_context.get(),
        },
    )


@app.exception_handler(asyncpg.UniqueViolationError)
async def duplicate_resource_handler(request: Request, exc: asyncpg.UniqueViolationError) -> JSONResponse:
    return JSONResponse(
        status_code=409,
        content={
            "error": "DUPLICATE_RESOURCE",
            "message": "A resource with the same enterprise identity already exists",
            "requestId": request_id_context.get(),
        },
    )


@app.exception_handler(asyncpg.RaiseError)
async def database_policy_handler(request: Request, exc: asyncpg.RaiseError) -> JSONResponse:
    return JSONResponse(
        status_code=409,
        content={
            "error": "GOVERNANCE_POLICY_VIOLATION",
            "message": str(exc),
            "requestId": request_id_context.get(),
        },
    )


@app.get("/metrics", include_in_schema=False)
async def prometheus_metrics() -> Response:
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)

