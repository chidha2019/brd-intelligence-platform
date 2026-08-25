"""Approval, stewardship, snapshot, certification, and semantic candidate repositories."""

from __future__ import annotations

from uuid import UUID

import asyncpg

from app.api.schemas import ApprovalCreate, ApprovalDecision, ReviewTaskCreate, ReviewTaskUpdate, SnapshotCreate
from app.core.context import Principal
from app.core.database import record_to_dict, records_to_list
from app.core.errors import NotFoundError


class GovernanceRepository:
    def __init__(self, connection: asyncpg.Connection, principal: Principal) -> None:
        self.connection = connection
        self.principal = principal

    async def list_candidates(
        self, *, domain_key: str | None, verification_status: str | None, limit: int, offset: int
    ) -> dict:
        predicate = """
            candidate.tenant_id = $1
            AND ($2::text IS NULL OR candidate.domain_key = $2)
            AND ($3::text IS NULL OR candidate.verification_status::text = $3)
        """
        args = [self.principal.tenant_id, domain_key, verification_status]
        total = await self.connection.fetchval(
            f"SELECT count(*) FROM semantic_silver.match_candidate candidate WHERE {predicate}", *args
        )
        rows = await self.connection.fetch(
            f"""
            SELECT candidate.*,
                   business.canonical_name AS business_term,
                   business.description AS business_definition,
                   technical.qualified_name AS technical_qualified_name,
                   technical.data_type AS technical_data_type,
                   semantic_control.can_auto_certify(candidate.tenant_id, candidate.id)
                       AS eligible_for_auto_certification
            FROM semantic_silver.match_candidate candidate
            JOIN semantic_silver.canonical_asset business
              ON business.tenant_id = candidate.tenant_id AND business.id = candidate.business_asset_id
            JOIN semantic_silver.canonical_asset technical
              ON technical.tenant_id = candidate.tenant_id AND technical.id = candidate.technical_asset_id
            WHERE {predicate}
            ORDER BY candidate.aggregate_score DESC NULLS LAST, candidate.created_at DESC
            LIMIT $4 OFFSET $5
            """,
            *args,
            limit,
            offset,
        )
        return {"items": records_to_list(rows), "total": total, "limit": limit, "offset": offset}

    async def get_candidate(self, candidate_id: UUID) -> dict:
        row = await self.connection.fetchrow(
            """
            SELECT candidate.*, business.canonical_name AS business_term,
                   business.description AS business_definition,
                   technical.qualified_name AS technical_qualified_name,
                   technical.data_type AS technical_data_type,
                   semantic_control.can_auto_certify(candidate.tenant_id, candidate.id)
                       AS eligible_for_auto_certification
            FROM semantic_silver.match_candidate candidate
            JOIN semantic_silver.canonical_asset business
              ON business.tenant_id = candidate.tenant_id AND business.id = candidate.business_asset_id
            JOIN semantic_silver.canonical_asset technical
              ON technical.tenant_id = candidate.tenant_id AND technical.id = candidate.technical_asset_id
            WHERE candidate.tenant_id = $1 AND candidate.id = $2
            """,
            self.principal.tenant_id,
            candidate_id,
        )
        if row is None:
            raise NotFoundError(f"Semantic candidate {candidate_id} does not exist")
        result = record_to_dict(row)
        evidence = await self.connection.fetch(
            """
            SELECT * FROM semantic_silver.match_evidence
            WHERE tenant_id = $1 AND candidate_id = $2 ORDER BY observed_at DESC
            """,
            self.principal.tenant_id,
            candidate_id,
        )
        findings = await self.connection.fetch(
            """
            SELECT * FROM semantic_silver.validation_finding
            WHERE tenant_id = $1 AND candidate_id = $2 ORDER BY detected_at DESC
            """,
            self.principal.tenant_id,
            candidate_id,
        )
        result["source_evidence"] = records_to_list(evidence)
        result["validation_findings"] = records_to_list(findings)
        return result

    async def list_approvals(self, status: str | None, limit: int) -> list[dict]:
        rows = await self.connection.fetch(
            """
            SELECT approval.*,
                   (SELECT count(*) FROM semantic_control.approval_decision decision
                    WHERE decision.tenant_id = approval.tenant_id
                      AND decision.approval_request_id = approval.id
                      AND decision.decision = 'APPROVED') AS approvals_received
            FROM semantic_control.approval_request approval
            WHERE approval.tenant_id = $1 AND ($2::text IS NULL OR approval.status::text = $2)
            ORDER BY CASE WHEN approval.status = 'PENDING' THEN 0 ELSE 1 END,
                     approval.created_at DESC
            LIMIT $3
            """,
            self.principal.tenant_id,
            status,
            limit,
        )
        return records_to_list(rows)

    async def create_approval(self, payload: ApprovalCreate) -> dict:
        row = await self.connection.fetchrow(
            """
            INSERT INTO semantic_control.approval_request (
                tenant_id, environment_id, request_type, target_type, target_id,
                domain_key, requested_by, required_approvals, approval_context
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
            RETURNING *
            """,
            self.principal.tenant_id,
            payload.environment_id,
            payload.request_type,
            payload.target_type,
            payload.target_id,
            payload.domain_key,
            self.principal.actor_id,
            payload.required_approvals,
            payload.approval_context,
        )
        return record_to_dict(row)

    async def decide_approval(self, approval_id: UUID, payload: ApprovalDecision) -> dict:
        status = await self.connection.fetchval(
            "SELECT semantic_control.apply_approval_decision($1, $2, $3, $4, $5, $6)",
            self.principal.tenant_id,
            approval_id,
            self.principal.actor_id,
            payload.decision,
            payload.comment,
            payload.external_evidence_reference,
        )
        return {"approval_id": str(approval_id), "status": status}

    async def list_review_tasks(self, status: str | None, limit: int) -> list[dict]:
        rows = await self.connection.fetch(
            """
            SELECT * FROM semantic_control.review_task
            WHERE tenant_id = $1 AND ($2::text IS NULL OR status::text = $2)
            ORDER BY CASE severity WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1 ELSE 2 END,
                     created_at DESC
            LIMIT $3
            """,
            self.principal.tenant_id,
            status,
            limit,
        )
        return records_to_list(rows)

    async def create_review_task(self, payload: ReviewTaskCreate) -> dict:
        row = await self.connection.fetchrow(
            """
            INSERT INTO semantic_control.review_task (
                tenant_id, environment_id, domain_key, target_type, target_id,
                severity, title, description, assigned_to, created_by
            ) VALUES ($1, $2, $3, $4, $5, $6::semantic_control.severity_level, $7, $8, $9, $10)
            RETURNING *
            """,
            self.principal.tenant_id,
            payload.environment_id,
            payload.domain_key,
            payload.target_type,
            payload.target_id,
            payload.severity,
            payload.title,
            payload.description,
            payload.assigned_to,
            self.principal.actor_id,
        )
        return record_to_dict(row)

    async def update_review_task(self, task_id: UUID, payload: ReviewTaskUpdate) -> dict:
        row = await self.connection.fetchrow(
            """
            UPDATE semantic_control.review_task
            SET status = $3::semantic_control.review_status,
                assigned_to = COALESCE($4, assigned_to),
                resolution = COALESCE($5, resolution),
                completed_at = CASE WHEN $3 IN ('APPROVED', 'REJECTED', 'CANCELLED')
                                    THEN clock_timestamp() ELSE completed_at END
            WHERE tenant_id = $1 AND id = $2
            RETURNING *
            """,
            self.principal.tenant_id,
            task_id,
            payload.status,
            payload.assigned_to,
            payload.resolution,
        )
        if row is None:
            raise NotFoundError(f"Review task {task_id} does not exist")
        return record_to_dict(row)

    async def list_snapshots(self, domain_key: str | None, limit: int) -> list[dict]:
        rows = await self.connection.fetch(
            """
            SELECT snapshot.*,
                   (SELECT count(*) FROM semantic_gold.certified_mapping mapping
                    WHERE mapping.tenant_id = snapshot.tenant_id
                      AND mapping.snapshot_id = snapshot.id) AS mapping_count
            FROM semantic_gold.context_snapshot snapshot
            WHERE snapshot.tenant_id = $1 AND ($2::text IS NULL OR snapshot.domain_key = $2)
            ORDER BY snapshot.created_at DESC LIMIT $3
            """,
            self.principal.tenant_id,
            domain_key,
            limit,
        )
        return records_to_list(rows)

    async def create_snapshot(self, payload: SnapshotCreate) -> dict:
        row = await self.connection.fetchrow(
            """
            INSERT INTO semantic_gold.context_snapshot (
                tenant_id, environment_id, domain_key, snapshot_key, snapshot_version,
                ontology_version, policy_version, source_watermarks, created_by
            ) VALUES (
                $1, $2, $3, $4,
                COALESCE((SELECT max(snapshot_version) + 1 FROM semantic_gold.context_snapshot
                          WHERE tenant_id = $1 AND environment_id = $2 AND domain_key = $3), 1),
                $5, $6,
                COALESCE((SELECT jsonb_object_agg(source.connection_key, source.last_successful_sync_at)
                          FROM semantic_control.source_connection source
                          WHERE source.tenant_id = $1 AND source.environment_id = $2
                            AND source.active), '{}'::jsonb),
                $7
            ) RETURNING *
            """,
            self.principal.tenant_id,
            payload.environment_id,
            payload.domain_key,
            payload.snapshot_key,
            payload.ontology_version,
            payload.policy_version,
            self.principal.actor_id,
        )
        return record_to_dict(row)

    async def get_snapshot(self, snapshot_id: UUID) -> dict:
        row = await self.connection.fetchrow(
            "SELECT * FROM semantic_gold.context_snapshot WHERE tenant_id = $1 AND id = $2",
            self.principal.tenant_id,
            snapshot_id,
        )
        if row is None:
            raise NotFoundError(f"Semantic snapshot {snapshot_id} does not exist")
        snapshot = record_to_dict(row)
        mappings = await self.connection.fetch(
            """
            SELECT mapping.*, business.canonical_name AS business_term,
                   technical.qualified_name AS technical_qualified_name
            FROM semantic_gold.certified_mapping mapping
            JOIN semantic_silver.canonical_asset business
              ON business.tenant_id = mapping.tenant_id AND business.id = mapping.business_asset_id
            JOIN semantic_silver.canonical_asset technical
              ON technical.tenant_id = mapping.tenant_id AND technical.id = mapping.technical_asset_id
            WHERE mapping.tenant_id = $1 AND mapping.snapshot_id = $2
            ORDER BY business.canonical_name
            """,
            self.principal.tenant_id,
            snapshot_id,
        )
        snapshot["mappings"] = records_to_list(mappings)
        return snapshot

    async def promote_mapping(
        self, snapshot_id: UUID, candidate_id: UUID, approval_request_id: UUID | None
    ) -> dict:
        mapping_id = await self.connection.fetchval(
            "SELECT semantic_gold.promote_mapping($1, $2, $3, $4, $5)",
            self.principal.tenant_id,
            snapshot_id,
            candidate_id,
            self.principal.actor_id,
            approval_request_id,
        )
        return {"snapshot_id": str(snapshot_id), "mapping_id": str(mapping_id)}

    async def publish_snapshot(self, snapshot_id: UUID, approval_request_id: UUID) -> dict:
        published_id = await self.connection.fetchval(
            "SELECT semantic_gold.publish_snapshot($1, $2, $3, $4)",
            self.principal.tenant_id,
            snapshot_id,
            self.principal.actor_id,
            approval_request_id,
        )
        return {"snapshot_id": str(published_id), "status": "PUBLISHED"}

    async def invalidate_mapping(
        self, mapping_id: UUID, reason_code: str, severity: str, details: dict
    ) -> dict:
        invalidation_id = await self.connection.fetchval(
            "SELECT semantic_gold.invalidate_mapping($1, $2, $3, $4::semantic_control.severity_level, $5, $6)",
            self.principal.tenant_id,
            mapping_id,
            reason_code,
            severity,
            self.principal.actor_id,
            details,
        )
        return {"mapping_id": str(mapping_id), "invalidation_id": str(invalidation_id)}

