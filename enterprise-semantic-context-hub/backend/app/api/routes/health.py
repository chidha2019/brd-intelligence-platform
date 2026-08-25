"""Unauthenticated liveness plus database-aware readiness checks."""

from fastapi import APIRouter, Depends, HTTPException

from app import __version__
from app.api.dependencies import get_database
from app.core.database import Database

router = APIRouter(prefix="/health", tags=["Health"])


@router.get("/live")
async def liveness() -> dict:
    return {"status": "UP", "service": "enterprise-semantic-context-hub", "version": __version__}


@router.get("/ready")
async def readiness(database: Database = Depends(get_database)) -> dict:
    try:
        healthy = await database.ping()
    except Exception as exc:
        raise HTTPException(status_code=503, detail="PostgreSQL is not ready") from exc
    if not healthy:
        raise HTTPException(status_code=503, detail="PostgreSQL is not ready")
    return {"status": "UP", "checks": {"postgresql": "UP"}}

