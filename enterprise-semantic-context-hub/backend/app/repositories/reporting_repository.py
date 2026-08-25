"""Read models and operational write paths for enterprise governance screens."""

from __future__ import annotations

from uuid import UUID

import asyncpg

from app.api.schemas import ModelProposalCreate, ObservabilityMetricCreate, QualityRuleCreate
from app.core.context import Principal
from app.core.database import record_to_dict, records_to_list
from app.core.errors import NotFoundError


class ReportingRepository:
    def __init__(self, connection: asyncpg.Connection, principal: Principal) -> None:
        self.connection = connection
        self.principal = principal

    async def dashboard(self) -> dict:
        row = await self.connection.fetchrow(
            """
            SELECT
                (SELECT count(*) FROM semantic_control.source_connection
                 WHERE tenant_id = $1 AND active) AS connected_sources,
                (SELECT count(*) FROM semantic_bronze.raw_asset WHERE tenant_id = $1)
                    AS bronze_records,
                (SELECT count(*) FROM semantic_silver.canonical_asset
                 WHERE tenant_id = $1 AND NOT is_deleted) AS canonical_assets,
                (SELECT count(*) FROM semantic_silver.match_candidate
                 WHERE tenant_id = $1) AS semantic_candidates,
                (SELECT count(*) FROM semantic_control.review_task
                 WHERE tenant_id = $1 AND status IN ('OPEN', 'ASSIGNED', 'IN_REVIEW', 'ESCALATED'))
                    AS pending_reviews,
                (SELECT count(*) FROM semantic_control.approval_request
                 WHERE tenant_id = $1 AND status = 'PENDING') AS pending_approvals,
                (SELECT count(*) FROM semantic_gold.context_snapshot
                 WHERE tenant_id = $1 AND status = 'PUBLISHED') AS published_snapshots,
                (SELECT count(*) FROM semantic_gold.v_certified_context WHERE tenant_id = $1)
                    AS certified_mappings,
                (SELECT count(*) FROM semantic_silver.validation_finding
                 WHERE tenant_id = $1 AND status IN ('OPEN', 'ACKNOWLEDGED')
                   AND severity IN ('HIGH', 'CRITICAL')) AS critical_findings,
                (SELECT count(*) FROM semantic_silver.data_quality_rule WHERE tenant_id = $1)
                    AS quality_rules,
                (SELECT count(*) FROM semantic_silver.lineage_edge WHERE tenant_id = $1)
                    AS lineage_edges,
                (SELECT count(*) FROM semantic_silver.model_proposal WHERE tenant_id = $1)
                    AS model_proposals
            """,
            self.principal.tenant_id,
        )
        domains = await self.connection.fetch(
            """
            SELECT * FROM semantic_silver.v_domain_coverage
            WHERE tenant_id = $1 ORDER BY domain_key NULLS LAST
            """,
            self.principal.tenant_id,
        )
        health = await self.connection.fetch(
            """
            SELECT * FROM semantic_control.v_source_sync_health
            WHERE tenant_id = $1 ORDER BY source_system, display_name
            """,
            self.principal.tenant_id,
        )
        latest_audit = await self.connection.fetch(
            """
            SELECT id, event_type, entity_type, entity_id, actor_id, occurred_at
            FROM semantic_control.audit_event WHERE tenant_id = $1
            ORDER BY occurred_at DESC LIMIT 12
            """,
            self.principal.tenant_id,
        )
        return {
            "metrics": record_to_dict(row),
            "domains": records_to_list(domains),
            "source_health": records_to_list(health),
            "recent_activity": records_to_list(latest_audit),
        }

    async def certified_context(self, query: str | None, domain_key: str | None, limit: int) -> list[dict]:
        rows = await self.connection.fetch(
            """
            SELECT * FROM semantic_gold.v_certified_context
            WHERE tenant_id = $1
              AND ($2::text IS NULL OR business_term ILIKE '%' || $2 || '%'
                   OR technical_qualified_name ILIKE '%' || $2 || '%')
              AND ($3::text IS NULL OR domain_key = $3)
            ORDER BY business_term LIMIT $4
            """,
            self.principal.tenant_id,
            query,
            domain_key,
            limit,
        )
        return records_to_list(rows)

    async def lineage_graph(self, asset_id: UUID | None, domain_key: str | None, limit: int) -> dict:
        rows = await self.connection.fetch(
            """
            SELECT edge.*, upstream.canonical_name AS upstream_name,
                   upstream.qualified_name AS upstream_qualified_name,
                   upstream.asset_type::text AS upstream_type,
                   downstream.canonical_name AS downstream_name,
                   downstream.qualified_name AS downstream_qualified_name,
                   downstream.asset_type::text AS downstream_type
            FROM semantic_silver.lineage_edge edge
            JOIN semantic_silver.canonical_asset upstream
              ON upstream.tenant_id = edge.tenant_id AND upstream.id = edge.upstream_asset_id
            JOIN semantic_silver.canonical_asset downstream
              ON downstream.tenant_id = edge.tenant_id AND downstream.id = edge.downstream_asset_id
            WHERE edge.tenant_id = $1
              AND ($2::uuid IS NULL OR edge.upstream_asset_id = $2 OR edge.downstream_asset_id = $2)
              AND ($3::text IS NULL OR upstream.domain_key = $3 OR downstream.domain_key = $3)
            ORDER BY edge.last_observed_at DESC NULLS LAST LIMIT $4
            """,
            self.principal.tenant_id,
            asset_id,
            domain_key,
            limit,
        )
        edges = records_to_list(rows)
        nodes: dict[str, dict] = {}
        for edge in edges:
            for direction in ("upstream", "downstream"):
                identifier = edge[f"{direction}_asset_id"]
                nodes[identifier] = {
                    "id": identifier,
                    "name": edge[f"{direction}_name"],
                    "qualified_name": edge[f"{direction}_qualified_name"],
                    "asset_type": edge[f"{direction}_type"],
                }
        return {"nodes": list(nodes.values()), "edges": edges}

    async def quality_rules(self, domain_key: str | None, limit: int) -> list[dict]:
        rows = await self.connection.fetch(
            """
            SELECT rule.*, business.canonical_name AS business_term,
                   technical.qualified_name AS technical_qualified_name
            FROM semantic_silver.data_quality_rule rule
            LEFT JOIN semantic_silver.canonical_asset business
              ON business.tenant_id = rule.tenant_id AND business.id = rule.business_asset_id
            LEFT JOIN semantic_silver.canonical_asset technical
              ON technical.tenant_id = rule.tenant_id AND technical.id = rule.technical_asset_id
            WHERE rule.tenant_id = $1 AND ($2::text IS NULL OR rule.domain_key = $2)
            ORDER BY rule.created_at DESC LIMIT $3
            """,
            self.principal.tenant_id,
            domain_key,
            limit,
        )
        return records_to_list(rows)

    async def create_quality_rule(self, payload: QualityRuleCreate) -> dict:
        row = await self.connection.fetchrow(
            """
            INSERT INTO semantic_silver.data_quality_rule (
                tenant_id, environment_id, business_asset_id, technical_asset_id,
                domain_key, rule_key, rule_name, dimension, expression_language,
                rule_expression, severity, violation_action
            ) VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8::semantic_control.quality_dimension,
                $9, $10, $11::semantic_control.severity_level, $12
            ) RETURNING *
            """,
            self.principal.tenant_id,
            payload.environment_id,
            payload.business_asset_id,
            payload.technical_asset_id,
            payload.domain_key,
            payload.rule_key,
            payload.rule_name,
            payload.dimension,
            payload.expression_language,
            payload.rule_expression,
            payload.severity,
            payload.violation_action,
        )
        return record_to_dict(row)

    async def list_models(self, domain_key: str | None, limit: int) -> list[dict]:
        rows = await self.connection.fetch(
            """
            SELECT model.*,
                   (SELECT count(*) FROM semantic_silver.model_entity entity
                    WHERE entity.tenant_id = model.tenant_id
                      AND entity.model_proposal_id = model.id) AS entity_count
            FROM semantic_silver.model_proposal model
            WHERE model.tenant_id = $1 AND ($2::text IS NULL OR model.domain_key = $2)
            ORDER BY model.created_at DESC LIMIT $3
            """,
            self.principal.tenant_id,
            domain_key,
            limit,
        )
        return records_to_list(rows)

    async def create_model(self, payload: ModelProposalCreate) -> dict:
        row = await self.connection.fetchrow(
            """
            INSERT INTO semantic_silver.model_proposal (
                tenant_id, environment_id, domain_key, model_key, model_version,
                model_type, ontology_version, source_snapshot_reference,
                proposed_by, proposal_payload
            ) VALUES (
                $1, $2, $3, $4,
                COALESCE((SELECT max(model_version) + 1 FROM semantic_silver.model_proposal
                          WHERE tenant_id = $1 AND environment_id = $2
                            AND domain_key = $3 AND model_key = $4), 1),
                $5, $6, $7, $8, $9
            ) RETURNING *
            """,
            self.principal.tenant_id,
            payload.environment_id,
            payload.domain_key,
            payload.model_key,
            payload.model_type,
            payload.ontology_version,
            payload.source_snapshot_reference,
            self.principal.actor_id,
            payload.proposal_payload,
        )
        return record_to_dict(row)

    async def get_model(self, model_id: UUID) -> dict:
        row = await self.connection.fetchrow(
            "SELECT * FROM semantic_silver.model_proposal WHERE tenant_id = $1 AND id = $2",
            self.principal.tenant_id,
            model_id,
        )
        if row is None:
            raise NotFoundError(f"Model proposal {model_id} does not exist")
        model = record_to_dict(row)
        entities = await self.connection.fetch(
            """
            SELECT entity.*,
                   COALESCE((SELECT jsonb_agg(to_jsonb(attribute) ORDER BY attribute.ordinal_position)
                             FROM semantic_silver.model_attribute attribute
                             WHERE attribute.tenant_id = entity.tenant_id
                               AND attribute.model_entity_id = entity.id), '[]'::jsonb) AS model_attributes
            FROM semantic_silver.model_entity entity
            WHERE entity.tenant_id = $1 AND entity.model_proposal_id = $2
            ORDER BY entity.entity_name
            """,
            self.principal.tenant_id,
            model_id,
        )
        relationships = await self.connection.fetch(
            """
            SELECT * FROM semantic_silver.model_relationship
            WHERE tenant_id = $1 AND model_proposal_id = $2
            """,
            self.principal.tenant_id,
            model_id,
        )
        model["entities"] = records_to_list(entities)
        model["relationships"] = records_to_list(relationships)
        return model

    async def observability_metrics(self, asset_id: UUID | None, limit: int) -> list[dict]:
        rows = await self.connection.fetch(
            """
            SELECT metric.*, asset.canonical_name, asset.qualified_name
            FROM semantic_silver.observability_metric metric
            JOIN semantic_silver.canonical_asset asset
              ON asset.tenant_id = metric.tenant_id AND asset.id = metric.asset_id
            WHERE metric.tenant_id = $1 AND ($2::uuid IS NULL OR metric.asset_id = $2)
            ORDER BY metric.measured_at DESC LIMIT $3
            """,
            self.principal.tenant_id,
            asset_id,
            limit,
        )
        return records_to_list(rows)

    async def record_metric(self, payload: ObservabilityMetricCreate) -> dict:
        row = await self.connection.fetchrow(
            """
            INSERT INTO semantic_silver.observability_metric (
                tenant_id, environment_id, asset_id, metric_type, metric_value,
                metric_unit, expected_minimum, expected_maximum, metric_status,
                dimensions, measured_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, clock_timestamp())
            RETURNING *
            """,
            self.principal.tenant_id,
            payload.environment_id,
            payload.asset_id,
            payload.metric_type,
            payload.metric_value,
            payload.metric_unit,
            payload.expected_minimum,
            payload.expected_maximum,
            payload.metric_status,
            payload.dimensions,
        )
        return record_to_dict(row)

    async def audit_events(self, entity_type: str | None, limit: int, offset: int) -> dict:
        total = await self.connection.fetchval(
            """
            SELECT count(*) FROM semantic_control.audit_event
            WHERE tenant_id = $1 AND ($2::text IS NULL OR entity_type = $2)
            """,
            self.principal.tenant_id,
            entity_type,
        )
        rows = await self.connection.fetch(
            """
            SELECT * FROM semantic_control.audit_event
            WHERE tenant_id = $1 AND ($2::text IS NULL OR entity_type = $2)
            ORDER BY occurred_at DESC LIMIT $3 OFFSET $4
            """,
            self.principal.tenant_id,
            entity_type,
            limit,
            offset,
        )
        return {"items": records_to_list(rows), "total": total, "limit": limit, "offset": offset}

    async def domain_coverage(self) -> list[dict]:
        rows = await self.connection.fetch(
            """
            SELECT * FROM semantic_silver.v_domain_coverage
            WHERE tenant_id = $1 ORDER BY domain_key NULLS LAST
            """,
            self.principal.tenant_id,
        )
        return records_to_list(rows)

    async def environments(self) -> list[dict]:
        rows = await self.connection.fetch(
            """
            SELECT * FROM semantic_control.environment
            WHERE tenant_id = $1 AND active ORDER BY environment_key
            """,
            self.principal.tenant_id,
        )
        return records_to_list(rows)

