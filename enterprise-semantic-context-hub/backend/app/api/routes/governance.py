"""Maker-checker approvals, stewardship tasks, Gold promotion, and snapshot publication."""

from __future__ import annotations

from uuid import UUID

import asyncpg
from fastapi import APIRouter, Depends, Query

from app.api.dependencies import get_connection, write_audit
from app.api.schemas import (
    ApprovalCreate,
    ApprovalDecision,
    InvalidationCreate,
    MappingPromotion,
    ReviewTaskCreate,
    ReviewTaskUpdate,
    SnapshotCreate,
    SnapshotPublication,
)
from app.core.context import Principal
from app.core.metrics import SNAPSHOTS_PUBLISHED
from app.core.security import require_roles
from app.repositories.governance_repository import GovernanceRepository

router = APIRouter(tags=["Governance and Certification"])


@router.get("/approvals")
async def list_approvals(
    status: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    principal: Principal = Depends(require_roles("DATA_STEWARD", "DATA_OWNER", "SEMANTIC_PUBLISHER")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return {"items": await GovernanceRepository(connection, principal).list_approvals(status, limit)}


@router.post("/approvals", status_code=201)
async def create_approval(
    payload: ApprovalCreate,
    principal: Principal = Depends(require_roles("DATA_STEWARD", "DATA_ARCHITECT", "WORKFLOW_SERVICE")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    approval = await GovernanceRepository(connection, principal).create_approval(payload)
    await write_audit(
        connection,
        principal,
        event_type="APPROVAL_REQUEST_CREATED",
        entity_type="APPROVAL_REQUEST",
        entity_id=UUID(approval["id"]),
        environment_id=payload.environment_id,
        new_state={"requestType": payload.request_type, "targetType": payload.target_type},
    )
    return approval


@router.post("/approvals/{approval_id}/decision")
async def decide_approval(
    approval_id: UUID,
    payload: ApprovalDecision,
    principal: Principal = Depends(require_roles("DATA_OWNER", "DATA_STEWARD", "SECURITY_REVIEWER")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return await GovernanceRepository(connection, principal).decide_approval(approval_id, payload)


@router.get("/reviews")
async def list_reviews(
    status: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    principal: Principal = Depends(require_roles("DATA_STEWARD", "DATA_OWNER", "DATA_ARCHITECT")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return {"items": await GovernanceRepository(connection, principal).list_review_tasks(status, limit)}


@router.post("/reviews", status_code=201)
async def create_review(
    payload: ReviewTaskCreate,
    principal: Principal = Depends(require_roles("DATA_STEWARD", "DATA_ARCHITECT", "WORKFLOW_SERVICE")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return await GovernanceRepository(connection, principal).create_review_task(payload)


@router.patch("/reviews/{task_id}")
async def update_review(
    task_id: UUID,
    payload: ReviewTaskUpdate,
    principal: Principal = Depends(require_roles("DATA_STEWARD", "DATA_OWNER")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return await GovernanceRepository(connection, principal).update_review_task(task_id, payload)


@router.get("/snapshots")
async def list_snapshots(
    domain_key: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    principal: Principal = Depends(require_roles("DATA_STEWARD", "SEMANTIC_PUBLISHER", "SEMANTIC_READER")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return {"items": await GovernanceRepository(connection, principal).list_snapshots(domain_key, limit)}


@router.post("/snapshots", status_code=201)
async def create_snapshot(
    payload: SnapshotCreate,
    principal: Principal = Depends(require_roles("DATA_STEWARD", "SEMANTIC_PUBLISHER")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    snapshot = await GovernanceRepository(connection, principal).create_snapshot(payload)
    await write_audit(
        connection,
        principal,
        event_type="SEMANTIC_SNAPSHOT_CREATED",
        entity_type="CONTEXT_SNAPSHOT",
        entity_id=UUID(snapshot["id"]),
        environment_id=payload.environment_id,
        new_state={"domain": payload.domain_key, "snapshotKey": payload.snapshot_key},
    )
    return snapshot


@router.get("/snapshots/{snapshot_id}")
async def get_snapshot(
    snapshot_id: UUID,
    principal: Principal = Depends(require_roles("DATA_STEWARD", "SEMANTIC_PUBLISHER", "SEMANTIC_READER")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return await GovernanceRepository(connection, principal).get_snapshot(snapshot_id)


@router.post("/snapshots/{snapshot_id}/mappings", status_code=201)
async def promote_mapping(
    snapshot_id: UUID,
    payload: MappingPromotion,
    principal: Principal = Depends(require_roles("DATA_STEWARD", "SEMANTIC_PUBLISHER")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return await GovernanceRepository(connection, principal).promote_mapping(
        snapshot_id, payload.candidate_id, payload.approval_request_id
    )


@router.post("/snapshots/{snapshot_id}/publish")
async def publish_snapshot(
    snapshot_id: UUID,
    payload: SnapshotPublication,
    principal: Principal = Depends(require_roles("SEMANTIC_PUBLISHER")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    repository = GovernanceRepository(connection, principal)
    snapshot = await repository.get_snapshot(snapshot_id)
    result = await repository.publish_snapshot(snapshot_id, payload.approval_request_id)
    SNAPSHOTS_PUBLISHED.labels(snapshot["domain_key"]).inc()
    return result


@router.post("/certified-mappings/{mapping_id}/invalidate")
async def invalidate_mapping(
    mapping_id: UUID,
    payload: InvalidationCreate,
    principal: Principal = Depends(require_roles("DATA_STEWARD", "DATA_OWNER", "SEMANTIC_PUBLISHER")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return await GovernanceRepository(connection, principal).invalidate_mapping(
        mapping_id, payload.reason_code, payload.severity, payload.details
    )

