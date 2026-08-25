"""Enterprise dashboard, certified context, lineage, models, quality, audit, and metrics APIs."""

from __future__ import annotations

import asyncio
import json
from uuid import UUID

import asyncpg
from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import StreamingResponse

from app.api.dependencies import get_connection, get_database, write_audit
from app.api.schemas import ModelProposalCreate, ObservabilityMetricCreate, QualityRuleCreate
from app.core.context import Principal
from app.core.database import Database
from app.core.security import require_roles
from app.repositories.reporting_repository import ReportingRepository
from app.services.modeling import DataModelGenerationService

router = APIRouter(tags=["Operations and Certified Context"])


@router.get("/dashboard")
async def get_dashboard(
    principal: Principal = Depends(require_roles("SEMANTIC_READER", "DATA_STEWARD", "DATA_ARCHITECT")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return await ReportingRepository(connection, principal).dashboard()


@router.get("/environments")
async def list_environments(
    principal: Principal = Depends(require_roles("SEMANTIC_READER", "SOURCE_ADMIN", "DATA_STEWARD")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return {"items": await ReportingRepository(connection, principal).environments()}


@router.get("/domains")
async def list_domains(
    principal: Principal = Depends(require_roles("SEMANTIC_READER", "DATA_STEWARD", "DATA_ARCHITECT")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return {"items": await ReportingRepository(connection, principal).domain_coverage()}


@router.get("/context")
async def search_certified_context(
    q: str | None = Query(default=None, max_length=255),
    domain_key: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    principal: Principal = Depends(require_roles("SEMANTIC_READER", "DATA_ARCHITECT", "WORKFLOW_SERVICE")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return {"items": await ReportingRepository(connection, principal).certified_context(q, domain_key, limit)}


@router.get("/lineage")
async def get_lineage_graph(
    asset_id: UUID | None = None,
    domain_key: str | None = None,
    limit: int = Query(default=150, ge=1, le=1000),
    principal: Principal = Depends(require_roles("LINEAGE_ANALYST", "DATA_ARCHITECT", "SEMANTIC_READER")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return await ReportingRepository(connection, principal).lineage_graph(asset_id, domain_key, limit)


@router.get("/quality/rules")
async def list_quality_rules(
    domain_key: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    principal: Principal = Depends(require_roles("DQ_ANALYST", "DATA_STEWARD", "SEMANTIC_READER")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return {"items": await ReportingRepository(connection, principal).quality_rules(domain_key, limit)}


@router.post("/quality/rules", status_code=201)
async def create_quality_rule(
    payload: QualityRuleCreate,
    principal: Principal = Depends(require_roles("DQ_ANALYST", "DATA_STEWARD")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    rule = await ReportingRepository(connection, principal).create_quality_rule(payload)
    await write_audit(
        connection,
        principal,
        event_type="DATA_QUALITY_RULE_CREATED",
        entity_type="DATA_QUALITY_RULE",
        entity_id=UUID(rule["id"]),
        environment_id=payload.environment_id,
        new_state={"ruleKey": payload.rule_key, "dimension": payload.dimension},
    )
    return rule


@router.get("/models")
async def list_data_models(
    domain_key: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    principal: Principal = Depends(require_roles("DATA_ARCHITECT", "DATA_STEWARD", "SEMANTIC_READER")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return {"items": await ReportingRepository(connection, principal).list_models(domain_key, limit)}


@router.post("/models", status_code=201)
async def create_data_model(
    payload: ModelProposalCreate,
    principal: Principal = Depends(require_roles("DATA_ARCHITECT")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    model = await ReportingRepository(connection, principal).create_model(payload)
    await write_audit(
        connection,
        principal,
        event_type="DATA_MODEL_PROPOSAL_CREATED",
        entity_type="DATA_MODEL",
        entity_id=UUID(model["id"]),
        environment_id=payload.environment_id,
        new_state={"modelKey": payload.model_key, "modelType": payload.model_type},
    )
    return model


@router.get("/models/{model_id}")
async def get_data_model(
    model_id: UUID,
    principal: Principal = Depends(require_roles("DATA_ARCHITECT", "DATA_STEWARD", "SEMANTIC_READER")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return await ReportingRepository(connection, principal).get_model(model_id)


@router.post("/models/{model_id}/generate")
async def generate_data_model(
    model_id: UUID,
    principal: Principal = Depends(require_roles("DATA_ARCHITECT", "WORKFLOW_SERVICE")),
    database: Database = Depends(get_database),
) -> dict:
    return await DataModelGenerationService(database).generate_from_published_context(principal, model_id)


@router.get("/observability/metrics")
async def list_observability_metrics(
    asset_id: UUID | None = None,
    limit: int = Query(default=100, ge=1, le=1000),
    principal: Principal = Depends(require_roles("DQ_ANALYST", "DATA_STEWARD", "SEMANTIC_READER")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return {"items": await ReportingRepository(connection, principal).observability_metrics(asset_id, limit)}


@router.post("/observability/metrics", status_code=201)
async def record_observability_metric(
    payload: ObservabilityMetricCreate,
    principal: Principal = Depends(require_roles("DQ_ANALYST", "WORKFLOW_SERVICE")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return await ReportingRepository(connection, principal).record_metric(payload)


@router.get("/audit")
async def list_audit_events(
    entity_type: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    principal: Principal = Depends(require_roles("DATA_STEWARD", "DATA_OWNER", "SECURITY_REVIEWER")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return await ReportingRepository(connection, principal).audit_events(entity_type, limit, offset)


@router.get("/events")
async def stream_governance_events(
    request: Request,
    principal: Principal = Depends(require_roles("SEMANTIC_READER", "DATA_STEWARD", "WORKFLOW_SERVICE")),
    database: Database = Depends(get_database),
) -> StreamingResponse:
    async def generate():
        last_seen = None
        while not await request.is_disconnected():
            async with database.transaction(principal) as connection:
                rows = await connection.fetch(
                    """
                    SELECT id, event_type, entity_type, actor_id, occurred_at
                    FROM semantic_control.audit_event
                    WHERE tenant_id = $1 AND ($2::timestamptz IS NULL OR occurred_at > $2)
                    ORDER BY occurred_at DESC LIMIT 20
                    """,
                    principal.tenant_id,
                    last_seen,
                )
            for row in reversed(rows):
                last_seen = row["occurred_at"]
                payload = {
                    "id": str(row["id"]),
                    "eventType": row["event_type"],
                    "entityType": row["entity_type"],
                    "actorId": row["actor_id"],
                    "occurredAt": row["occurred_at"].isoformat(),
                }
                yield f"event: governance\ndata: {json.dumps(payload)}\n\n"
            if not rows:
                yield ": heartbeat\n\n"
            await asyncio.sleep(5)

    return StreamingResponse(generate(), media_type="text/event-stream")

