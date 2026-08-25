"""Validated environment configuration; insecure modes cannot start in production."""

from __future__ import annotations

from functools import lru_cache
from typing import Literal
from uuid import UUID

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore", case_sensitive=False
    )

    app_name: str = "Enterprise Semantic Context Hub"
    app_env: Literal["development", "test", "staging", "production"] = "development"
    api_prefix: str = "/api/v1"
    database_url: SecretStr = Field(
        default=SecretStr("postgresql://semantic_hub:replace-me@localhost:5432/semantic_context_hub")
    )
    database_pool_min_size: int = Field(default=2, ge=1, le=50)
    database_pool_max_size: int = Field(default=12, ge=2, le=100)
    database_command_timeout_seconds: int = Field(default=30, ge=1, le=300)
    auth_mode: Literal["dev", "jwt"] = "dev"
    sync_executor: Literal["background", "celery"] = "background"
    celery_broker_url: SecretStr = Field(default=SecretStr("redis://localhost:6379/0"))
    celery_result_backend: SecretStr = Field(default=SecretStr("redis://localhost:6379/1"))
    jwt_issuer: str = ""
    jwt_audience: str = "enterprise-semantic-hub"
    jwt_jwks_uri: str = ""
    jwt_algorithms: str = "RS256,ES256"
    jwt_tenant_claim: str = "tenant_id"
    jwt_roles_claim: str = "roles"
    allowed_origins: str = "http://localhost:5173"
    dev_tenant_id: UUID = UUID("11111111-1111-4111-8111-111111111111")
    dev_environment_id: UUID = UUID("22222222-2222-4222-8222-222222222222")
    dev_actor_id: str = "local-governance-admin"
    log_level: str = "INFO"
    source_request_timeout_seconds: float = Field(default=30.0, ge=1, le=300)
    source_page_size: int = Field(default=100, ge=1, le=1000)
    source_max_pages: int = Field(default=1000, ge=1, le=100000)
    minimum_candidate_score: float = Field(default=0.34, ge=0, le=1)
    sse_heartbeat_seconds: int = Field(default=15, ge=5, le=120)
    embedding_provider: Literal["disabled", "ollama"] = "disabled"
    embedding_base_url: str = "http://localhost:11434"
    embedding_model: str = "bge-m3"
    embedding_model_version: str = "default"
    embedding_dimensions: int = Field(default=1024, ge=1, le=2000)

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]

    @property
    def accepted_jwt_algorithms(self) -> list[str]:
        return [algorithm.strip() for algorithm in self.jwt_algorithms.split(",") if algorithm.strip()]

    @model_validator(mode="after")
    def validate_security(self) -> "Settings":
        if self.app_env in {"staging", "production"} and self.auth_mode != "jwt":
            raise ValueError("Staging and production require AUTH_MODE=jwt")
        if self.app_env == "production" and self.sync_executor != "celery":
            raise ValueError("Production requires SYNC_EXECUTOR=celery for durable orchestration")
        if self.auth_mode == "jwt" and (not self.jwt_issuer or not self.jwt_jwks_uri):
            raise ValueError("JWT_ISSUER and JWT_JWKS_URI are required when AUTH_MODE=jwt")
        if self.app_env == "production" and any(origin == "*" for origin in self.cors_origins):
            raise ValueError("Wildcard CORS origins are prohibited in production")
        if self.database_pool_min_size > self.database_pool_max_size:
            raise ValueError("Database minimum pool size cannot exceed maximum pool size")
        return self


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
