"""Bronze evidence explorer, canonical assets, semantic matching, and candidate discovery."""

from __future__ import annotations

from uuid import UUID

import asyncpg
from fastapi import APIRouter, Depends, Query

from app.api.dependencies import get_connection, get_database
from app.api.schemas import CandidateDiscoveryRequest, DomainReindexRequest
from app.core.config import Settings, get_settings
from app.core.context import Principal
from app.core.database import Database
from app.core.security import require_roles
from app.repositories.asset_repository import AssetRepository
from app.repositories.governance_repository import GovernanceRepository
from app.services.embeddings import SemanticEmbeddingService
from app.services.ontology import OntologyValidationService
from app.services.resolution import SemanticResolutionService

router = APIRouter(tags=["Semantic Assets and Resolution"])


@router.get("/bronze/events")
async def list_bronze_events(
    source_id: UUID | None = None,
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    principal: Principal = Depends(require_roles("SOURCE_ADMIN", "DATA_STEWARD", "SEMANTIC_READER")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return await AssetRepository(connection, principal).list_bronze_events(source_id, limit, offset)


@router.get("/assets")
async def search_assets(
    q: str | None = Query(default=None, max_length=255),
    source_system: str | None = None,
    asset_type: str | None = None,
    domain_key: str | None = None,
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    principal: Principal = Depends(require_roles("DATA_STEWARD", "SEMANTIC_READER", "DATA_ARCHITECT")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return await AssetRepository(connection, principal).search_assets(
        query=q,
        source_system=source_system,
        asset_type=asset_type,
        domain_key=domain_key,
        limit=limit,
        offset=offset,
    )


@router.get("/assets/{asset_id}")
async def get_asset(
    asset_id: UUID,
    principal: Principal = Depends(require_roles("DATA_STEWARD", "SEMANTIC_READER", "DATA_ARCHITECT")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return await AssetRepository(connection, principal).get_asset(asset_id)


@router.post("/assets/embeddings/reindex")
async def reindex_semantic_domain(
    payload: DomainReindexRequest,
    principal: Principal = Depends(require_roles("DATA_ARCHITECT", "WORKFLOW_SERVICE")),
    database: Database = Depends(get_database),
    settings: Settings = Depends(get_settings),
) -> dict:
    return await SemanticEmbeddingService(database, settings).reindex_domain(
        principal, payload.environment_id, payload.domain_key
    )


@router.post("/assets/{asset_id}/embedding")
async def create_asset_embedding(
    asset_id: UUID,
    principal: Principal = Depends(require_roles("DATA_ARCHITECT", "WORKFLOW_SERVICE")),
    database: Database = Depends(get_database),
    settings: Settings = Depends(get_settings),
) -> dict:
    return await SemanticEmbeddingService(database, settings).embed_asset(principal, asset_id)


@router.post("/assets/{asset_id}/validate")
async def validate_asset_ontology(
    asset_id: UUID,
    principal: Principal = Depends(require_roles("DATA_STEWARD", "DATA_ARCHITECT", "WORKFLOW_SERVICE")),
    database: Database = Depends(get_database),
) -> dict:
    return await OntologyValidationService(database).validate_asset(principal, asset_id)


@router.get("/candidates")
async def list_candidates(
    domain_key: str | None = None,
    verification_status: str | None = None,
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    principal: Principal = Depends(require_roles("DATA_STEWARD", "DATA_ARCHITECT", "SEMANTIC_READER")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return await GovernanceRepository(connection, principal).list_candidates(
        domain_key=domain_key,
        verification_status=verification_status,
        limit=limit,
        offset=offset,
    )


@router.post("/candidates/discover")
async def discover_candidates(
    payload: CandidateDiscoveryRequest,
    principal: Principal = Depends(require_roles("DATA_STEWARD", "DATA_ARCHITECT", "WORKFLOW_SERVICE")),
    database: Database = Depends(get_database),
) -> dict:
    return await SemanticResolutionService(database).discover_candidates(
        principal,
        environment_id=payload.environment_id,
        domain_key=payload.domain_key,
        minimum_score=payload.minimum_score,
    )


@router.get("/candidates/{candidate_id}")
async def get_candidate(
    candidate_id: UUID,
    principal: Principal = Depends(require_roles("DATA_STEWARD", "DATA_ARCHITECT", "SEMANTIC_READER")),
    connection: asyncpg.Connection = Depends(get_connection),
) -> dict:
    return await GovernanceRepository(connection, principal).get_candidate(candidate_id)
