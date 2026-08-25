"""JWKS-backed JWT authentication with an explicitly development-only header mode."""

from __future__ import annotations

import logging
from functools import lru_cache
from uuid import UUID

import jwt
from fastapi import Depends, Header, HTTPException, Request, status
from jwt import PyJWKClient

from app.core.config import Settings, get_settings
from app.core.context import Principal, actor_id_context, tenant_id_context

logger = logging.getLogger(__name__)

DEFAULT_DEV_ROLES = frozenset(
    {
        "PLATFORM_ADMIN",
        "SOURCE_ADMIN",
        "DATA_STEWARD",
        "DATA_OWNER",
        "DATA_ARCHITECT",
        "DQ_ANALYST",
        "LINEAGE_ANALYST",
        "SEMANTIC_READER",
        "SEMANTIC_PUBLISHER",
        "WORKFLOW_SERVICE",
    }
)


@lru_cache(maxsize=4)
def _jwks_client(uri: str) -> PyJWKClient:
    return PyJWKClient(uri, cache_keys=True, lifespan=300)


def _extract_roles(claims: dict, claim_name: str) -> frozenset[str]:
    value = claims.get(claim_name, claims.get("authorities", []))
    if isinstance(value, str):
        value = value.split()
    if not isinstance(value, list):
        return frozenset()
    return frozenset(str(role).removeprefix("ROLE_") for role in value)


async def get_principal(
    request: Request,
    authorization: str | None = Header(default=None),
    x_tenant_id: str | None = Header(default=None),
    x_actor_id: str | None = Header(default=None),
    x_roles: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
) -> Principal:
    if settings.auth_mode == "dev":
        if settings.app_env not in {"development", "test"}:
            raise HTTPException(status_code=500, detail="Development authentication is disabled")
        try:
            tenant_id = UUID(x_tenant_id) if x_tenant_id else settings.dev_tenant_id
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid X-Tenant-ID") from exc
        roles = (
            frozenset(role.strip() for role in x_roles.split(",") if role.strip())
            if x_roles
            else DEFAULT_DEV_ROLES
        )
        principal = Principal(
            tenant_id=tenant_id,
            actor_id=x_actor_id or settings.dev_actor_id,
            roles=roles,
            subject=x_actor_id or settings.dev_actor_id,
        )
    else:
        if not authorization or not authorization.startswith("Bearer "):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="A Bearer access token is required",
                headers={"WWW-Authenticate": "Bearer"},
            )
        token = authorization.removeprefix("Bearer ").strip()
        try:
            signing_key = _jwks_client(settings.jwt_jwks_uri).get_signing_key_from_jwt(token)
            claims = jwt.decode(
                token,
                signing_key.key,
                algorithms=settings.accepted_jwt_algorithms,
                issuer=settings.jwt_issuer,
                audience=settings.jwt_audience,
                options={"require": ["exp", "iat", "sub", settings.jwt_tenant_claim]},
            )
            tenant_id = UUID(str(claims[settings.jwt_tenant_claim]))
            principal = Principal(
                tenant_id=tenant_id,
                actor_id=str(claims.get("preferred_username") or claims["sub"]),
                subject=str(claims["sub"]),
                roles=_extract_roles(claims, settings.jwt_roles_claim),
                token_id=str(claims["jti"]) if claims.get("jti") else None,
            )
        except (jwt.PyJWTError, ValueError, KeyError) as exc:
            logger.warning("Rejected JWT for %s: %s", request.url.path, type(exc).__name__)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Access token could not be verified",
                headers={"WWW-Authenticate": "Bearer"},
            ) from exc
    tenant_id_context.set(str(principal.tenant_id))
    actor_id_context.set(principal.actor_id)
    request.state.principal = principal
    return principal


def require_roles(*allowed_roles: str):
    async def authorize(principal: Principal = Depends(get_principal)) -> Principal:
        if not principal.has_any_role(*allowed_roles):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"message": "Insufficient governance permissions", "requiredRoles": allowed_roles},
            )
        return principal

    return authorize

