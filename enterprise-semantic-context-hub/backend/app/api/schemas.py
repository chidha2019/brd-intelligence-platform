"""Validated inbound API contracts; authoritative identity is never taken from request bodies."""

from __future__ import annotations

from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.domain.integrity import assert_no_sensitive_keys


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class SourceCreate(StrictModel):
    environment_id: UUID
    source_system: Literal["COLLIBRA", "DATABRICKS", "OPENLINEAGE", "EXTERNAL_CATALOG"]
    connection_key: str = Field(min_length=2, max_length=150, pattern=r"^[A-Za-z0-9_.-]+$")
    display_name: str = Field(min_length=2, max_length=255)
    endpoint_url: str = Field(min_length=8, max_length=2048)
    credential_secret_ref: str = Field(min_length=6, max_length=2048)
    connection_configuration: dict[str, Any] = Field(default_factory=dict)
    freshness_sla_seconds: int = Field(default=1800, ge=30, le=2592000)

    @field_validator("endpoint_url")
    @classmethod
    def require_http_endpoint(cls, value: str) -> str:
        if not value.startswith(("https://", "http://")):
            raise ValueError("Source endpoints must use HTTP or HTTPS")
        return value.rstrip("/")

    @field_validator("credential_secret_ref")
    @classmethod
    def require_secret_reference(cls, value: str) -> str:
        if not value.startswith(("env://", "file://", "vault://")):
            raise ValueError("Use env://VARIABLE, file:///path, or vault://mount/path#field")
        return value

    @field_validator("connection_configuration")
    @classmethod
    def reject_inline_credentials(cls, value: dict[str, Any]) -> dict[str, Any]:
        assert_no_sensitive_keys(value, label="source connection configuration")
        return value


class SourceUpdate(StrictModel):
    display_name: str | None = Field(default=None, min_length=2, max_length=255)
    freshness_sla_seconds: int | None = Field(default=None, ge=30, le=2592000)
    active: bool | None = None
    connection_configuration: dict[str, Any] | None = None

    @field_validator("connection_configuration")
    @classmethod
    def reject_inline_credentials(cls, value: dict[str, Any] | None) -> dict[str, Any] | None:
        if value is not None:
            assert_no_sensitive_keys(value, label="source connection configuration")
        return value


class SynchronizationRequest(StrictModel):
    sync_mode: Literal["FULL", "INCREMENTAL", "RECONCILIATION", "ON_DEMAND"] = "INCREMENTAL"
    run_in_background: bool = True


class ApprovalCreate(StrictModel):
    environment_id: UUID
    request_type: Literal[
        "SEMANTIC_MAPPING", "BUSINESS_TERM", "DATA_QUALITY_RULE", "LINEAGE_RELATIONSHIP",
        "DATA_MODEL", "SNAPSHOT_PUBLICATION", "CLASSIFICATION_CHANGE", "POLICY_EXCEPTION",
    ]
    target_type: str = Field(min_length=2, max_length=100)
    target_id: UUID
    domain_key: str = Field(min_length=1, max_length=255)
    required_approvals: int = Field(default=1, ge=1, le=10)
    approval_context: dict[str, Any] = Field(default_factory=dict)


class ApprovalDecision(StrictModel):
    decision: Literal["APPROVED", "REJECTED"]
    comment: str | None = Field(default=None, max_length=4000)
    external_evidence_reference: str | None = Field(default=None, max_length=255)


class SnapshotCreate(StrictModel):
    environment_id: UUID
    domain_key: str = Field(min_length=1, max_length=255)
    snapshot_key: str = Field(min_length=2, max_length=255)
    ontology_version: str = Field(default="1.0.0", min_length=1, max_length=100)
    policy_version: str = Field(default="1.0.0", min_length=1, max_length=100)


class MappingPromotion(StrictModel):
    candidate_id: UUID
    approval_request_id: UUID | None = None


class SnapshotPublication(StrictModel):
    approval_request_id: UUID


class InvalidationCreate(StrictModel):
    reason_code: str = Field(min_length=2, max_length=100)
    severity: Literal["INFO", "LOW", "MEDIUM", "HIGH", "CRITICAL"]
    details: dict[str, Any] = Field(default_factory=dict)


class CandidateDiscoveryRequest(StrictModel):
    environment_id: UUID
    domain_key: str = Field(min_length=1, max_length=255)
    minimum_score: float = Field(default=0.34, ge=0.0, le=1.0)


class DomainReindexRequest(StrictModel):
    environment_id: UUID
    domain_key: str = Field(min_length=1, max_length=255)


class ReviewTaskCreate(StrictModel):
    environment_id: UUID
    domain_key: str = Field(min_length=1, max_length=255)
    target_type: str = Field(min_length=2, max_length=100)
    target_id: UUID
    severity: Literal["INFO", "LOW", "MEDIUM", "HIGH", "CRITICAL"] = "MEDIUM"
    title: str = Field(min_length=3, max_length=512)
    description: str | None = None
    assigned_to: str | None = Field(default=None, max_length=255)


class ReviewTaskUpdate(StrictModel):
    status: Literal["OPEN", "ASSIGNED", "IN_REVIEW", "APPROVED", "REJECTED", "ESCALATED", "CANCELLED"]
    assigned_to: str | None = None
    resolution: dict[str, Any] | None = None


class QualityRuleCreate(StrictModel):
    environment_id: UUID
    domain_key: str
    business_asset_id: UUID | None = None
    technical_asset_id: UUID | None = None
    rule_key: str = Field(min_length=2, max_length=150)
    rule_name: str = Field(min_length=3, max_length=512)
    dimension: Literal[
        "COMPLETENESS", "UNIQUENESS", "VALIDITY", "CONSISTENCY", "ACCURACY", "TIMELINESS",
        "FRESHNESS", "REFERENTIAL_INTEGRITY", "DISTRIBUTION", "VOLUME", "OTHER",
    ]
    expression_language: Literal["SQL", "SPARK_SQL", "PYTHON", "SHACL", "JSON_SCHEMA", "OTHER"]
    rule_expression: str = Field(min_length=2)
    severity: Literal["INFO", "LOW", "MEDIUM", "HIGH", "CRITICAL"]
    violation_action: Literal["WARN", "DROP", "FAIL", "QUARANTINE", "ALERT"]

    @model_validator(mode="after")
    def require_asset(self) -> "QualityRuleCreate":
        if self.business_asset_id is None and self.technical_asset_id is None:
            raise ValueError("A quality rule requires a business or technical asset")
        return self


class ModelProposalCreate(StrictModel):
    environment_id: UUID
    domain_key: str
    model_key: str = Field(min_length=2, max_length=255)
    model_type: Literal["CONCEPTUAL", "LOGICAL", "PHYSICAL"]
    ontology_version: str = "1.0.0"
    source_snapshot_reference: str | None = None
    proposal_payload: dict[str, Any] = Field(default_factory=dict)


class ObservabilityMetricCreate(StrictModel):
    environment_id: UUID
    asset_id: UUID
    metric_type: str = Field(min_length=2, max_length=100)
    metric_value: float | None = None
    metric_unit: str | None = None
    expected_minimum: float | None = None
    expected_maximum: float | None = None
    metric_status: Literal["HEALTHY", "WARNING", "BREACHED", "UNKNOWN"] = "HEALTHY"
    dimensions: dict[str, Any] = Field(default_factory=dict)
