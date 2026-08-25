"""Typed application errors converted into safe HTTP problem responses."""

from __future__ import annotations


class SemanticHubError(Exception):
    status_code = 400
    code = "SEMANTIC_HUB_ERROR"

    def __init__(self, message: str, *, details: dict | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.details = details or {}


class NotFoundError(SemanticHubError):
    status_code = 404
    code = "RESOURCE_NOT_FOUND"


class ConflictError(SemanticHubError):
    status_code = 409
    code = "GOVERNANCE_CONFLICT"


class SourceConnectionError(SemanticHubError):
    status_code = 502
    code = "AUTHORITATIVE_SOURCE_ERROR"


class SecretResolutionError(SemanticHubError):
    status_code = 500
    code = "SECRET_RESOLUTION_FAILED"


class PolicyViolationError(SemanticHubError):
    status_code = 422
    code = "CERTIFICATION_POLICY_VIOLATION"

