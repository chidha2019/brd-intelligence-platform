/* ============================================================================
   ENTERPRISE SEMANTIC CONTEXT HUB
   ============================================================================
   Purpose
     Production-oriented PostgreSQL foundation for a governed semantic hub that
     synchronizes Collibra and Databricks metadata through Bronze, Silver, and
     Gold certification layers.

   Platform
     PostgreSQL 15+
     Required extensions: pgcrypto, pg_trgm, vector (pgvector)
     Default embedding dimensions: 1024 (appropriate for BGE-M3)

   Installation
     psql -v ON_ERROR_STOP=1 -d semantic_context_hub \
          -f enterprise_semantic_context_hub.sql

   Security
     * Run installation using a deployment/database-owner role.
     * Grant application access to a separate, non-owner database role.
     * Set semantic.tenant_id and semantic.actor_id per transaction.
     * Never put API keys, OAuth secrets, PATs, passwords, or private keys in
       connection_configuration, raw payloads, source control, or audit records.
     * Store only references to external secret managers.

   Layer ownership
     semantic_control  Tenant, identity, synchronization, approvals, and audit.
     semantic_bronze   Immutable source payloads and source event history.
     semantic_silver   Normalization, candidate resolution, quality, and models.
     semantic_gold     Certified mappings, versioned snapshots, and serving views.

   Important
     Semantic Bronze/Silver/Gold refers to metadata certification maturity. It
     does not replace Databricks Bronze/Silver/Gold business-data layers.
   ========================================================================== */

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS vector;

CREATE SCHEMA IF NOT EXISTS semantic_control;
CREATE SCHEMA IF NOT EXISTS semantic_bronze;
CREATE SCHEMA IF NOT EXISTS semantic_silver;
CREATE SCHEMA IF NOT EXISTS semantic_gold;

COMMENT ON SCHEMA semantic_control IS 'Tenant security, source synchronization, governance approvals, audit, and transactional outbox.';
COMMENT ON SCHEMA semantic_bronze IS 'Immutable, source-native enterprise metadata ingestion and source event evidence.';
COMMENT ON SCHEMA semantic_silver IS 'Canonicalized metadata, ontology validation, candidate matching, lineage, DQ, and draft modeling.';
COMMENT ON SCHEMA semantic_gold IS 'Certified semantic assets, approved mappings, immutable release members, and published snapshots.';

/* ============================================================================
   01. ENUMERATIONS
   ========================================================================== */

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'semantic_control' AND t.typname = 'source_system_type') THEN
        CREATE TYPE semantic_control.source_system_type AS ENUM (
            'COLLIBRA', 'DATABRICKS', 'OPENLINEAGE', 'MANUAL', 'DATA_CONTRACT', 'EXTERNAL_CATALOG'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'semantic_control' AND t.typname = 'asset_type') THEN
        CREATE TYPE semantic_control.asset_type AS ENUM (
            'COMMUNITY', 'BUSINESS_DOMAIN', 'BUSINESS_TERM', 'DATA_PRODUCT',
            'SYSTEM', 'CATALOG', 'SCHEMA', 'TABLE', 'VIEW', 'MATERIALIZED_VIEW',
            'COLUMN', 'PIPELINE', 'JOB', 'OWNER', 'STEWARD', 'POLICY',
            'CLASSIFICATION', 'DATA_QUALITY_RULE', 'DATA_MODEL', 'MODEL_ENTITY',
            'MODEL_ATTRIBUTE', 'REPORT', 'EXTERNAL_DATASET', 'OTHER'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'semantic_control' AND t.typname = 'relationship_type') THEN
        CREATE TYPE semantic_control.relationship_type AS ENUM (
            'BELONGS_TO_DOMAIN', 'CONTAINS', 'HAS_COLUMN', 'HAS_ATTRIBUTE',
            'HAS_BUSINESS_TERM', 'MAPS_TO_TECHNICAL_ASSET', 'OWNED_BY',
            'STEWARDED_BY', 'GOVERNED_BY_POLICY', 'CLASSIFIED_AS',
            'HAS_DATA_QUALITY_RULE', 'DERIVED_FROM', 'PRODUCED_BY_PIPELINE',
            'CONSUMED_BY_PIPELINE', 'PART_OF_DATA_PRODUCT', 'FOREIGN_KEY_TO',
            'PRIMARY_IDENTIFIER_FOR', 'SYNONYM_OF', 'UPSTREAM_OF',
            'DOWNSTREAM_OF', 'MODEL_RELATIONSHIP', 'OTHER'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'semantic_control' AND t.typname = 'lifecycle_status') THEN
        CREATE TYPE semantic_control.lifecycle_status AS ENUM (
            'INGESTED', 'NORMALIZED', 'VALIDATED', 'CANDIDATE_IDENTIFIED',
            'REVIEW_REQUIRED', 'APPROVED', 'AUTO_CERTIFIED', 'CERTIFIED',
            'PUBLISHED', 'CONFLICTED', 'QUARANTINED', 'REJECTED',
            'SUPERSEDED', 'REVOKED', 'DELETED'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'semantic_control' AND t.typname = 'verification_status') THEN
        CREATE TYPE semantic_control.verification_status AS ENUM (
            'UNVERIFIED', 'VERIFIED', 'CANDIDATE', 'AMBIGUOUS', 'MISSING',
            'CONFLICTED', 'STALE', 'REVIEW_REQUIRED', 'REJECTED'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'semantic_control' AND t.typname = 'sync_status') THEN
        CREATE TYPE semantic_control.sync_status AS ENUM (
            'PENDING', 'RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED', 'CANCELLED'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'semantic_control' AND t.typname = 'approval_status') THEN
        CREATE TYPE semantic_control.approval_status AS ENUM (
            'DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'REVOKED'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'semantic_control' AND t.typname = 'review_status') THEN
        CREATE TYPE semantic_control.review_status AS ENUM (
            'OPEN', 'ASSIGNED', 'IN_REVIEW', 'APPROVED', 'REJECTED',
            'ESCALATED', 'CANCELLED'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'semantic_control' AND t.typname = 'severity_level') THEN
        CREATE TYPE semantic_control.severity_level AS ENUM (
            'INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'semantic_control' AND t.typname = 'evidence_type') THEN
        CREATE TYPE semantic_control.evidence_type AS ENUM (
            'COLLIBRA_APPROVED_RELATION', 'COLLIBRA_BUSINESS_TERM',
            'DATABRICKS_CATALOG_ASSET', 'DATABRICKS_COLUMN_METADATA',
            'OBSERVED_RUNTIME_LINEAGE', 'DECLARED_STTM_MAPPING',
            'PARSED_SQL_LINEAGE', 'APPROVED_STEWARD_MAPPING',
            'APPROVED_DATA_CONTRACT', 'POLICY_EVALUATION',
            'ONTOLOGY_VALIDATION', 'MANUAL_REVIEW', 'OTHER'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'semantic_control' AND t.typname = 'lineage_evidence_type') THEN
        CREATE TYPE semantic_control.lineage_evidence_type AS ENUM (
            'OBSERVED', 'DECLARED', 'PARSED', 'INFERRED', 'APPROVED'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'semantic_control' AND t.typname = 'quality_dimension') THEN
        CREATE TYPE semantic_control.quality_dimension AS ENUM (
            'COMPLETENESS', 'UNIQUENESS', 'VALIDITY', 'CONSISTENCY',
            'ACCURACY', 'TIMELINESS', 'FRESHNESS', 'REFERENTIAL_INTEGRITY',
            'DISTRIBUTION', 'VOLUME', 'OTHER'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'semantic_control' AND t.typname = 'snapshot_status') THEN
        CREATE TYPE semantic_control.snapshot_status AS ENUM (
            'DRAFT', 'PUBLISHED', 'SUPERSEDED', 'REVOKED'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'semantic_control' AND t.typname = 'outbox_status') THEN
        CREATE TYPE semantic_control.outbox_status AS ENUM (
            'PENDING', 'PROCESSING', 'PUBLISHED', 'FAILED', 'DEAD_LETTER'
        );
    END IF;
END
$$;

/* ============================================================================
   02. COMMON HELPERS
   ========================================================================== */

CREATE OR REPLACE FUNCTION semantic_control.current_tenant_id()
RETURNS UUID
LANGUAGE SQL
STABLE
AS $$
    SELECT NULLIF(current_setting('semantic.tenant_id', TRUE), '')::UUID;
$$;

CREATE OR REPLACE FUNCTION semantic_control.current_actor_id()
RETURNS TEXT
LANGUAGE SQL
STABLE
AS $$
    SELECT COALESCE(
        NULLIF(current_setting('semantic.actor_id', TRUE), ''),
        current_user::TEXT
    );
$$;

CREATE OR REPLACE FUNCTION semantic_control.is_platform_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
    IF to_regrole('semantic_platform_admin') IS NULL THEN
        RETURN FALSE;
    END IF;

    RETURN pg_has_role(current_user, 'semantic_platform_admin', 'MEMBER');
END;
$$;

CREATE OR REPLACE FUNCTION semantic_control.set_request_context(
    p_tenant_id UUID,
    p_actor_id TEXT
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
    IF p_tenant_id IS NULL THEN
        RAISE EXCEPTION 'A tenant identifier is required';
    END IF;

    IF NULLIF(btrim(p_actor_id), '') IS NULL THEN
        RAISE EXCEPTION 'An actor identifier is required';
    END IF;

    PERFORM set_config('semantic.tenant_id', p_tenant_id::TEXT, TRUE);
    PERFORM set_config('semantic.actor_id', p_actor_id, TRUE);
END;
$$;

CREATE OR REPLACE FUNCTION semantic_control.touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := clock_timestamp();
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION semantic_control.reject_modification()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Table %.% is append-only; % is prohibited',
        TG_TABLE_SCHEMA,
        TG_TABLE_NAME,
        TG_OP;
END;
$$;

CREATE OR REPLACE FUNCTION semantic_control.sha256_jsonb(p_payload JSONB)
RETURNS TEXT
LANGUAGE SQL
IMMUTABLE
STRICT
AS $$
    SELECT encode(digest(convert_to(p_payload::TEXT, 'UTF8'), 'sha256'), 'hex');
$$;

CREATE OR REPLACE FUNCTION semantic_silver.normalize_name(p_name TEXT)
RETURNS TEXT
LANGUAGE SQL
IMMUTABLE
STRICT
AS $$
    SELECT trim(BOTH '_' FROM regexp_replace(lower(btrim(p_name)), '[^a-z0-9]+', '_', 'g'));
$$;

CREATE OR REPLACE FUNCTION semantic_control.contains_secret_keys(p_document JSONB)
RETURNS BOOLEAN
LANGUAGE SQL
IMMUTABLE
AS $$
    WITH RECURSIVE document_nodes(value) AS (
        SELECT COALESCE(p_document, '{}'::JSONB)

        UNION ALL

        SELECT child.value
        FROM document_nodes node
        CROSS JOIN LATERAL (
            SELECT object_child.value
            FROM jsonb_each(
                CASE
                    WHEN jsonb_typeof(node.value) = 'object' THEN node.value
                    ELSE '{}'::JSONB
                END
            ) object_child

            UNION ALL

            SELECT array_child.value
            FROM jsonb_array_elements(
                CASE
                    WHEN jsonb_typeof(node.value) = 'array' THEN node.value
                    ELSE '[]'::JSONB
                END
            ) array_child
        ) child
    )
    SELECT EXISTS (
        SELECT 1
        FROM document_nodes node
        CROSS JOIN LATERAL jsonb_object_keys(
            CASE
                WHEN jsonb_typeof(node.value) = 'object' THEN node.value
                ELSE '{}'::JSONB
            END
        ) object_key(key_name)
        WHERE lower(object_key.key_name) ~
            '(^|[_-])(password|passwd|client[_-]?secret|access[_-]?token|refresh[_-]?token|api[_-]?key|private[_-]?key|bearer[_-]?token|personal[_-]?access[_-]?token)($|[_-])'
    );
$$;

/* ============================================================================
   03. TENANCY, IDENTITY, SOURCE CONNECTIONS, AND OPERATIONS
   ========================================================================== */

CREATE TABLE IF NOT EXISTS semantic_control.tenant (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_key VARCHAR(100) NOT NULL UNIQUE,
    display_name VARCHAR(255) NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    configuration JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CHECK (tenant_key ~ '^[A-Za-z0-9][A-Za-z0-9_.-]*$'),
    CHECK (jsonb_typeof(configuration) = 'object')
);

CREATE TABLE IF NOT EXISTS semantic_control.environment (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    environment_key VARCHAR(50) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    is_production BOOLEAN NOT NULL DEFAULT FALSE,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, environment_key),
    CHECK (environment_key ~ '^[A-Za-z0-9][A-Za-z0-9_.-]*$')
);

CREATE TABLE IF NOT EXISTS semantic_control.principal (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    external_subject VARCHAR(255) NOT NULL,
    principal_type VARCHAR(30) NOT NULL,
    display_name VARCHAR(255) NOT NULL,
    email VARCHAR(320),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    attributes JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, external_subject),
    CHECK (principal_type IN ('USER', 'SERVICE_ACCOUNT', 'GROUP')),
    CHECK (jsonb_typeof(attributes) = 'object')
);

CREATE TABLE IF NOT EXISTS semantic_control.role_assignment (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    principal_id UUID NOT NULL,
    environment_id UUID,
    role_key VARCHAR(100) NOT NULL,
    domain_scope VARCHAR(255),
    granted_by VARCHAR(255) NOT NULL,
    valid_from TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    valid_to TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, principal_id)
        REFERENCES semantic_control.principal(tenant_id, id),
    FOREIGN KEY (tenant_id, environment_id)
        REFERENCES semantic_control.environment(tenant_id, id),
    CHECK (valid_to IS NULL OR valid_to > valid_from),
    CHECK (role_key IN (
        'PLATFORM_ADMIN', 'SOURCE_ADMIN', 'DATA_STEWARD', 'DATA_OWNER',
        'DATA_ARCHITECT', 'SECURITY_REVIEWER', 'DQ_ANALYST',
        'LINEAGE_ANALYST', 'SEMANTIC_READER', 'SEMANTIC_PUBLISHER',
        'WORKFLOW_SERVICE'
    ))
);

CREATE TABLE IF NOT EXISTS semantic_control.source_connection (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    environment_id UUID NOT NULL,
    source_system semantic_control.source_system_type NOT NULL,
    connection_key VARCHAR(150) NOT NULL,
    display_name VARCHAR(255) NOT NULL,
    endpoint_url TEXT,
    credential_secret_ref TEXT NOT NULL,
    connection_configuration JSONB NOT NULL DEFAULT '{}'::JSONB,
    freshness_sla_seconds INTEGER NOT NULL DEFAULT 1800,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    last_successful_sync_at TIMESTAMPTZ,
    last_failed_sync_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, environment_id, connection_key),
    FOREIGN KEY (tenant_id, environment_id)
        REFERENCES semantic_control.environment(tenant_id, id),
    CHECK (freshness_sla_seconds BETWEEN 30 AND 2592000),
    CHECK (jsonb_typeof(connection_configuration) = 'object'),
    CHECK (NOT semantic_control.contains_secret_keys(connection_configuration)),
    CHECK (NULLIF(btrim(credential_secret_ref), '') IS NOT NULL)
);

COMMENT ON COLUMN semantic_control.source_connection.credential_secret_ref IS
    'Reference to Vault, AWS Secrets Manager, Azure Key Vault, or another external secret manager; never store a credential value.';

CREATE TABLE IF NOT EXISTS semantic_control.source_scope (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    source_connection_id UUID NOT NULL,
    scope_type VARCHAR(30) NOT NULL,
    scope_value VARCHAR(512) NOT NULL,
    include_scope BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, source_connection_id, scope_type, scope_value),
    FOREIGN KEY (tenant_id, source_connection_id)
        REFERENCES semantic_control.source_connection(tenant_id, id),
    CHECK (scope_type IN ('DOMAIN', 'COMMUNITY', 'CATALOG', 'SCHEMA', 'TABLE', 'PIPELINE', 'ASSET_TYPE'))
);

CREATE TABLE IF NOT EXISTS semantic_control.sync_job (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    source_connection_id UUID NOT NULL,
    sync_mode VARCHAR(20) NOT NULL,
    status semantic_control.sync_status NOT NULL DEFAULT 'PENDING',
    requested_by VARCHAR(255) NOT NULL,
    temporal_workflow_id VARCHAR(255),
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    records_discovered BIGINT NOT NULL DEFAULT 0,
    records_created BIGINT NOT NULL DEFAULT 0,
    records_updated BIGINT NOT NULL DEFAULT 0,
    records_deleted BIGINT NOT NULL DEFAULT 0,
    records_failed BIGINT NOT NULL DEFAULT 0,
    cursor_before JSONB,
    cursor_after JSONB,
    error_summary TEXT,
    execution_metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, source_connection_id)
        REFERENCES semantic_control.source_connection(tenant_id, id),
    CHECK (sync_mode IN ('FULL', 'INCREMENTAL', 'RECONCILIATION', 'ON_DEMAND')),
    CHECK (records_discovered >= 0 AND records_created >= 0 AND records_updated >= 0),
    CHECK (records_deleted >= 0 AND records_failed >= 0),
    CHECK (completed_at IS NULL OR started_at IS NULL OR completed_at >= started_at)
);

CREATE TABLE IF NOT EXISTS semantic_control.source_watermark (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    source_connection_id UUID NOT NULL,
    object_type VARCHAR(100) NOT NULL,
    scope_key VARCHAR(512) NOT NULL DEFAULT '*',
    watermark_value JSONB NOT NULL,
    last_sync_job_id UUID,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, source_connection_id, object_type, scope_key),
    FOREIGN KEY (tenant_id, source_connection_id)
        REFERENCES semantic_control.source_connection(tenant_id, id),
    FOREIGN KEY (tenant_id, last_sync_job_id)
        REFERENCES semantic_control.sync_job(tenant_id, id)
);

CREATE TABLE IF NOT EXISTS semantic_control.promotion_policy (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    environment_id UUID NOT NULL,
    domain_key VARCHAR(255) NOT NULL,
    policy_key VARCHAR(150) NOT NULL,
    policy_version INTEGER NOT NULL DEFAULT 1,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    allow_auto_certification BOOLEAN NOT NULL DEFAULT FALSE,
    require_authoritative_mapping BOOLEAN NOT NULL DEFAULT TRUE,
    require_collibra_evidence BOOLEAN NOT NULL DEFAULT TRUE,
    require_databricks_evidence BOOLEAN NOT NULL DEFAULT TRUE,
    require_owner BOOLEAN NOT NULL DEFAULT TRUE,
    require_classification BOOLEAN NOT NULL DEFAULT FALSE,
    require_four_eyes BOOLEAN NOT NULL DEFAULT TRUE,
    minimum_approvals INTEGER NOT NULL DEFAULT 1,
    maximum_source_age_seconds INTEGER NOT NULL DEFAULT 1800,
    configuration JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_by VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, environment_id, domain_key, policy_key, policy_version),
    FOREIGN KEY (tenant_id, environment_id)
        REFERENCES semantic_control.environment(tenant_id, id),
    CHECK (minimum_approvals BETWEEN 1 AND 10),
    CHECK (maximum_source_age_seconds BETWEEN 30 AND 2592000)
);

CREATE TABLE IF NOT EXISTS semantic_control.approval_request (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    environment_id UUID NOT NULL,
    workflow_id UUID,
    request_type VARCHAR(100) NOT NULL,
    target_type VARCHAR(100) NOT NULL,
    target_id UUID NOT NULL,
    domain_key VARCHAR(255) NOT NULL,
    status semantic_control.approval_status NOT NULL DEFAULT 'PENDING',
    requested_by VARCHAR(255) NOT NULL,
    required_approvals INTEGER NOT NULL DEFAULT 1,
    external_approval_reference VARCHAR(255),
    approval_context JSONB NOT NULL DEFAULT '{}'::JSONB,
    expires_at TIMESTAMPTZ,
    decided_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, environment_id)
        REFERENCES semantic_control.environment(tenant_id, id),
    CHECK (required_approvals BETWEEN 1 AND 10),
    CHECK (request_type IN (
        'SEMANTIC_MAPPING', 'BUSINESS_TERM', 'DATA_QUALITY_RULE',
        'LINEAGE_RELATIONSHIP', 'DATA_MODEL', 'SNAPSHOT_PUBLICATION',
        'CLASSIFICATION_CHANGE', 'POLICY_EXCEPTION'
    ))
);

CREATE TABLE IF NOT EXISTS semantic_control.approval_decision (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    approval_request_id UUID NOT NULL,
    decided_by VARCHAR(255) NOT NULL,
    decision VARCHAR(20) NOT NULL,
    decision_comment TEXT,
    external_evidence_reference VARCHAR(255),
    decision_metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    decided_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, approval_request_id, decided_by),
    FOREIGN KEY (tenant_id, approval_request_id)
        REFERENCES semantic_control.approval_request(tenant_id, id),
    CHECK (decision IN ('APPROVED', 'REJECTED'))
);

CREATE TABLE IF NOT EXISTS semantic_control.review_task (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    environment_id UUID NOT NULL,
    domain_key VARCHAR(255) NOT NULL,
    target_type VARCHAR(100) NOT NULL,
    target_id UUID NOT NULL,
    status semantic_control.review_status NOT NULL DEFAULT 'OPEN',
    severity semantic_control.severity_level NOT NULL DEFAULT 'MEDIUM',
    title VARCHAR(512) NOT NULL,
    description TEXT,
    assigned_to VARCHAR(255),
    created_by VARCHAR(255) NOT NULL,
    due_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    resolution JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, environment_id)
        REFERENCES semantic_control.environment(tenant_id, id)
);

CREATE TABLE IF NOT EXISTS semantic_control.audit_event (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    environment_id UUID,
    event_type VARCHAR(150) NOT NULL,
    entity_type VARCHAR(100) NOT NULL,
    entity_id UUID,
    actor_id VARCHAR(255) NOT NULL,
    workflow_id UUID,
    correlation_id UUID,
    previous_state JSONB,
    new_state JSONB,
    evidence JSONB NOT NULL DEFAULT '[]'::JSONB,
    event_metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, environment_id)
        REFERENCES semantic_control.environment(tenant_id, id),
    CHECK (jsonb_typeof(evidence) = 'array')
);

CREATE TABLE IF NOT EXISTS semantic_control.outbox_event (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    aggregate_type VARCHAR(100) NOT NULL,
    aggregate_id UUID NOT NULL,
    event_type VARCHAR(150) NOT NULL,
    event_key VARCHAR(512) NOT NULL,
    payload JSONB NOT NULL,
    status semantic_control.outbox_status NOT NULL DEFAULT 'PENDING',
    attempts INTEGER NOT NULL DEFAULT 0,
    available_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    locked_at TIMESTAMPTZ,
    locked_by VARCHAR(255),
    published_at TIMESTAMPTZ,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    CHECK (attempts >= 0),
    CHECK (jsonb_typeof(payload) = 'object')
);

/* ============================================================================
   04. BRONZE: IMMUTABLE, SOURCE-NATIVE METADATA
   ========================================================================== */

CREATE TABLE IF NOT EXISTS semantic_bronze.raw_asset (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    environment_id UUID NOT NULL,
    source_connection_id UUID NOT NULL,
    sync_job_id UUID NOT NULL,
    source_system semantic_control.source_system_type NOT NULL,
    source_object_id VARCHAR(512) NOT NULL,
    source_object_type VARCHAR(150) NOT NULL,
    source_version VARCHAR(255),
    operation_type VARCHAR(20) NOT NULL DEFAULT 'UPSERT',
    payload JSONB NOT NULL,
    payload_hash VARCHAR(64) NOT NULL,
    source_updated_at TIMESTAMPTZ,
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, environment_id)
        REFERENCES semantic_control.environment(tenant_id, id),
    FOREIGN KEY (tenant_id, source_connection_id)
        REFERENCES semantic_control.source_connection(tenant_id, id),
    FOREIGN KEY (tenant_id, sync_job_id)
        REFERENCES semantic_control.sync_job(tenant_id, id),
    CHECK (operation_type IN ('UPSERT', 'DELETE', 'TOMBSTONE')),
    CHECK (jsonb_typeof(payload) = 'object'),
    CHECK (NOT semantic_control.contains_secret_keys(payload)),
    CHECK (payload_hash ~ '^[a-f0-9]{64}$'),
    CHECK (payload_hash = semantic_control.sha256_jsonb(payload))
);

CREATE TABLE IF NOT EXISTS semantic_bronze.raw_relationship (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    environment_id UUID NOT NULL,
    source_connection_id UUID NOT NULL,
    sync_job_id UUID NOT NULL,
    source_relationship_id VARCHAR(512),
    source_relationship_type VARCHAR(255) NOT NULL,
    source_object_id VARCHAR(512) NOT NULL,
    target_object_id VARCHAR(512) NOT NULL,
    payload JSONB NOT NULL,
    payload_hash VARCHAR(64) NOT NULL,
    source_updated_at TIMESTAMPTZ,
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, environment_id)
        REFERENCES semantic_control.environment(tenant_id, id),
    FOREIGN KEY (tenant_id, source_connection_id)
        REFERENCES semantic_control.source_connection(tenant_id, id),
    FOREIGN KEY (tenant_id, sync_job_id)
        REFERENCES semantic_control.sync_job(tenant_id, id),
    CHECK (NOT semantic_control.contains_secret_keys(payload)),
    CHECK (payload_hash ~ '^[a-f0-9]{64}$'),
    CHECK (payload_hash = semantic_control.sha256_jsonb(payload))
);

CREATE TABLE IF NOT EXISTS semantic_bronze.raw_lineage_event (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    environment_id UUID NOT NULL,
    source_connection_id UUID NOT NULL,
    sync_job_id UUID NOT NULL,
    source_event_id VARCHAR(512),
    lineage_level VARCHAR(20) NOT NULL,
    source_qualified_name TEXT,
    source_column_name VARCHAR(255),
    target_qualified_name TEXT,
    target_column_name VARCHAR(255),
    payload JSONB NOT NULL,
    payload_hash VARCHAR(64) NOT NULL,
    source_event_at TIMESTAMPTZ,
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, environment_id)
        REFERENCES semantic_control.environment(tenant_id, id),
    FOREIGN KEY (tenant_id, source_connection_id)
        REFERENCES semantic_control.source_connection(tenant_id, id),
    FOREIGN KEY (tenant_id, sync_job_id)
        REFERENCES semantic_control.sync_job(tenant_id, id),
    CHECK (lineage_level IN ('SYSTEM', 'DATASET', 'TABLE', 'COLUMN', 'JOB', 'PIPELINE')),
    CHECK (NOT semantic_control.contains_secret_keys(payload)),
    CHECK (payload_hash ~ '^[a-f0-9]{64}$'),
    CHECK (payload_hash = semantic_control.sha256_jsonb(payload))
);

CREATE TABLE IF NOT EXISTS semantic_bronze.raw_runtime_event (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    environment_id UUID NOT NULL,
    source_connection_id UUID NOT NULL,
    sync_job_id UUID NOT NULL,
    runtime_event_type VARCHAR(100) NOT NULL,
    source_event_id VARCHAR(512),
    pipeline_identifier VARCHAR(512),
    dataset_qualified_name TEXT,
    payload JSONB NOT NULL,
    payload_hash VARCHAR(64) NOT NULL,
    source_event_at TIMESTAMPTZ,
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, environment_id)
        REFERENCES semantic_control.environment(tenant_id, id),
    FOREIGN KEY (tenant_id, source_connection_id)
        REFERENCES semantic_control.source_connection(tenant_id, id),
    FOREIGN KEY (tenant_id, sync_job_id)
        REFERENCES semantic_control.sync_job(tenant_id, id),
    CHECK (NOT semantic_control.contains_secret_keys(payload)),
    CHECK (payload_hash ~ '^[a-f0-9]{64}$'),
    CHECK (payload_hash = semantic_control.sha256_jsonb(payload))
);

CREATE TABLE IF NOT EXISTS semantic_bronze.ingestion_error (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    source_connection_id UUID NOT NULL,
    sync_job_id UUID NOT NULL,
    source_object_id VARCHAR(512),
    source_object_type VARCHAR(150),
    error_code VARCHAR(100) NOT NULL,
    error_message TEXT NOT NULL,
    error_context JSONB NOT NULL DEFAULT '{}'::JSONB,
    retryable BOOLEAN NOT NULL DEFAULT FALSE,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, source_connection_id)
        REFERENCES semantic_control.source_connection(tenant_id, id),
    FOREIGN KEY (tenant_id, sync_job_id)
        REFERENCES semantic_control.sync_job(tenant_id, id),
    CHECK (NOT semantic_control.contains_secret_keys(error_context))
);

/* ============================================================================
   05. SILVER: NORMALIZED ASSETS, GRAPH, EVIDENCE, AND RESOLUTION
   ========================================================================== */

CREATE TABLE IF NOT EXISTS semantic_silver.canonical_asset (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    environment_id UUID NOT NULL,
    source_connection_id UUID NOT NULL,
    latest_bronze_asset_id UUID,
    source_system semantic_control.source_system_type NOT NULL,
    source_object_id VARCHAR(512) NOT NULL,
    source_object_type VARCHAR(150) NOT NULL,
    asset_type semantic_control.asset_type NOT NULL,
    canonical_name VARCHAR(512) NOT NULL,
    normalized_name VARCHAR(512) NOT NULL,
    qualified_name TEXT,
    description TEXT,
    domain_key VARCHAR(255),
    parent_asset_id UUID,
    catalog_name VARCHAR(255),
    schema_name VARCHAR(255),
    table_name VARCHAR(255),
    column_name VARCHAR(255),
    data_type VARCHAR(150),
    is_nullable BOOLEAN,
    source_approval_status VARCHAR(100),
    lifecycle_status semantic_control.lifecycle_status NOT NULL DEFAULT 'NORMALIZED',
    verification_status semantic_control.verification_status NOT NULL DEFAULT 'UNVERIFIED',
    is_critical_data_element BOOLEAN NOT NULL DEFAULT FALSE,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    source_updated_at TIMESTAMPTZ,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    attributes JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, source_connection_id, source_object_id, source_object_type),
    FOREIGN KEY (tenant_id, environment_id)
        REFERENCES semantic_control.environment(tenant_id, id),
    FOREIGN KEY (tenant_id, source_connection_id)
        REFERENCES semantic_control.source_connection(tenant_id, id),
    FOREIGN KEY (tenant_id, latest_bronze_asset_id)
        REFERENCES semantic_bronze.raw_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, parent_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    CHECK (jsonb_typeof(attributes) = 'object'),
    CHECK (parent_asset_id IS NULL OR parent_asset_id <> id)
);

CREATE TABLE IF NOT EXISTS semantic_silver.asset_version (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    asset_id UUID NOT NULL,
    bronze_asset_id UUID NOT NULL,
    version_number BIGINT NOT NULL,
    canonical_payload JSONB NOT NULL,
    payload_hash VARCHAR(64) NOT NULL,
    valid_from TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    valid_to TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, asset_id, version_number),
    FOREIGN KEY (tenant_id, asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, bronze_asset_id)
        REFERENCES semantic_bronze.raw_asset(tenant_id, id),
    CHECK (version_number > 0),
    CHECK (valid_to IS NULL OR valid_to > valid_from),
    CHECK (payload_hash ~ '^[a-f0-9]{64}$'),
    CHECK (payload_hash = semantic_control.sha256_jsonb(canonical_payload))
);

CREATE TABLE IF NOT EXISTS semantic_silver.asset_alias (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    asset_id UUID NOT NULL,
    alias VARCHAR(512) NOT NULL,
    normalized_alias VARCHAR(512) NOT NULL,
    alias_type VARCHAR(30) NOT NULL,
    source_system semantic_control.source_system_type NOT NULL,
    approved BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, asset_id, normalized_alias, alias_type),
    FOREIGN KEY (tenant_id, asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    CHECK (alias_type IN ('PREFERRED', 'APPROVED_SYNONYM', 'ABBREVIATION', 'LEGACY', 'INFERRED'))
);

CREATE TABLE IF NOT EXISTS semantic_silver.asset_responsibility (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    asset_id UUID NOT NULL,
    principal_id UUID,
    external_principal_identifier VARCHAR(255),
    responsibility_type VARCHAR(30) NOT NULL,
    source_system semantic_control.source_system_type NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, principal_id)
        REFERENCES semantic_control.principal(tenant_id, id),
    CHECK (responsibility_type IN ('OWNER', 'STEWARD', 'CUSTODIAN', 'APPROVER')),
    CHECK (principal_id IS NOT NULL OR external_principal_identifier IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS semantic_silver.asset_classification (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    asset_id UUID NOT NULL,
    classification_key VARCHAR(100) NOT NULL,
    classification_value VARCHAR(255) NOT NULL,
    source_system semantic_control.source_system_type NOT NULL,
    authoritative BOOLEAN NOT NULL DEFAULT FALSE,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, asset_id, classification_key, classification_value, source_system),
    FOREIGN KEY (tenant_id, asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id)
);

CREATE TABLE IF NOT EXISTS semantic_silver.canonical_relationship (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    environment_id UUID NOT NULL,
    source_asset_id UUID NOT NULL,
    target_asset_id UUID NOT NULL,
    relationship_type semantic_control.relationship_type NOT NULL,
    source_system semantic_control.source_system_type NOT NULL,
    source_relationship_id VARCHAR(512),
    source_bronze_relationship_id UUID,
    verification_status semantic_control.verification_status NOT NULL DEFAULT 'UNVERIFIED',
    confidence_score NUMERIC(7, 6),
    authoritative BOOLEAN NOT NULL DEFAULT FALSE,
    attributes JSONB NOT NULL DEFAULT '{}'::JSONB,
    valid_from TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    valid_to TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, environment_id)
        REFERENCES semantic_control.environment(tenant_id, id),
    FOREIGN KEY (tenant_id, source_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, target_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, source_bronze_relationship_id)
        REFERENCES semantic_bronze.raw_relationship(tenant_id, id),
    CHECK (source_asset_id <> target_asset_id),
    CHECK (confidence_score IS NULL OR confidence_score BETWEEN 0 AND 1),
    CHECK (valid_to IS NULL OR valid_to > valid_from)
);

CREATE TABLE IF NOT EXISTS semantic_silver.asset_embedding (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    asset_id UUID NOT NULL,
    embedding_model VARCHAR(255) NOT NULL,
    embedding_model_version VARCHAR(100) NOT NULL DEFAULT 'default',
    embedding vector(1024) NOT NULL,
    source_text_hash VARCHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, asset_id, embedding_model, embedding_model_version),
    FOREIGN KEY (tenant_id, asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    CHECK (source_text_hash ~ '^[a-f0-9]{64}$')
);

COMMENT ON COLUMN semantic_silver.asset_embedding.embedding IS
    '1024-dimensional vectors. Change the column dimension and index if a different embedding model is selected.';

CREATE TABLE IF NOT EXISTS semantic_silver.match_candidate (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    environment_id UUID NOT NULL,
    business_asset_id UUID NOT NULL,
    technical_asset_id UUID NOT NULL,
    domain_key VARCHAR(255) NOT NULL,
    mapping_role VARCHAR(100) NOT NULL DEFAULT 'PRIMARY_MAPPING',
    lexical_score NUMERIC(7, 6),
    semantic_score NUMERIC(7, 6),
    reranker_score NUMERIC(7, 6),
    aggregate_score NUMERIC(7, 6),
    authoritative_mapping_exists BOOLEAN NOT NULL DEFAULT FALSE,
    domain_matches BOOLEAN NOT NULL DEFAULT FALSE,
    data_type_compatible BOOLEAN NOT NULL DEFAULT FALSE,
    classification_compatible BOOLEAN NOT NULL DEFAULT FALSE,
    metadata_is_current BOOLEAN NOT NULL DEFAULT FALSE,
    competing_candidate_exists BOOLEAN NOT NULL DEFAULT FALSE,
    matching_signals JSONB NOT NULL DEFAULT '[]'::JSONB,
    evidence JSONB NOT NULL DEFAULT '[]'::JSONB,
    verification_status semantic_control.verification_status NOT NULL DEFAULT 'CANDIDATE',
    lifecycle_status semantic_control.lifecycle_status NOT NULL DEFAULT 'CANDIDATE_IDENTIFIED',
    review_task_id UUID,
    approval_request_id UUID,
    resolution_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, business_asset_id, technical_asset_id, mapping_role),
    FOREIGN KEY (tenant_id, environment_id)
        REFERENCES semantic_control.environment(tenant_id, id),
    FOREIGN KEY (tenant_id, business_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, technical_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, review_task_id)
        REFERENCES semantic_control.review_task(tenant_id, id),
    FOREIGN KEY (tenant_id, approval_request_id)
        REFERENCES semantic_control.approval_request(tenant_id, id),
    CHECK (business_asset_id <> technical_asset_id),
    CHECK (lexical_score IS NULL OR lexical_score BETWEEN 0 AND 1),
    CHECK (semantic_score IS NULL OR semantic_score BETWEEN 0 AND 1),
    CHECK (reranker_score IS NULL OR reranker_score BETWEEN 0 AND 1),
    CHECK (aggregate_score IS NULL OR aggregate_score BETWEEN 0 AND 1),
    CHECK (jsonb_typeof(matching_signals) = 'array'),
    CHECK (jsonb_typeof(evidence) = 'array')
);

CREATE TABLE IF NOT EXISTS semantic_silver.match_evidence (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    candidate_id UUID NOT NULL,
    evidence_type semantic_control.evidence_type NOT NULL,
    source_system semantic_control.source_system_type NOT NULL,
    source_object_id VARCHAR(512) NOT NULL,
    bronze_asset_id UUID,
    bronze_relationship_id UUID,
    evidence_payload JSONB NOT NULL DEFAULT '{}'::JSONB,
    authoritative BOOLEAN NOT NULL DEFAULT FALSE,
    observed_at TIMESTAMPTZ NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, candidate_id)
        REFERENCES semantic_silver.match_candidate(tenant_id, id),
    FOREIGN KEY (tenant_id, bronze_asset_id)
        REFERENCES semantic_bronze.raw_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, bronze_relationship_id)
        REFERENCES semantic_bronze.raw_relationship(tenant_id, id)
);

CREATE TABLE IF NOT EXISTS semantic_silver.validation_finding (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    environment_id UUID NOT NULL,
    asset_id UUID,
    relationship_id UUID,
    candidate_id UUID,
    finding_code VARCHAR(150) NOT NULL,
    finding_category VARCHAR(100) NOT NULL,
    severity semantic_control.severity_level NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    message TEXT NOT NULL,
    details JSONB NOT NULL DEFAULT '{}'::JSONB,
    source_evidence JSONB NOT NULL DEFAULT '[]'::JSONB,
    detected_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    resolved_at TIMESTAMPTZ,
    resolved_by VARCHAR(255),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, environment_id)
        REFERENCES semantic_control.environment(tenant_id, id),
    FOREIGN KEY (tenant_id, asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, relationship_id)
        REFERENCES semantic_silver.canonical_relationship(tenant_id, id),
    FOREIGN KEY (tenant_id, candidate_id)
        REFERENCES semantic_silver.match_candidate(tenant_id, id),
    CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'RESOLVED', 'WAIVED')),
    CHECK (asset_id IS NOT NULL OR relationship_id IS NOT NULL OR candidate_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS semantic_silver.semantic_conflict (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    environment_id UUID NOT NULL,
    asset_id UUID,
    candidate_id UUID,
    conflict_type VARCHAR(100) NOT NULL,
    severity semantic_control.severity_level NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    source_value JSONB NOT NULL,
    target_value JSONB NOT NULL,
    resolution JSONB,
    review_task_id UUID,
    detected_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    resolved_at TIMESTAMPTZ,
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, environment_id)
        REFERENCES semantic_control.environment(tenant_id, id),
    FOREIGN KEY (tenant_id, asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, candidate_id)
        REFERENCES semantic_silver.match_candidate(tenant_id, id),
    FOREIGN KEY (tenant_id, review_task_id)
        REFERENCES semantic_control.review_task(tenant_id, id),
    CHECK (status IN ('OPEN', 'IN_REVIEW', 'RESOLVED', 'WAIVED')),
    CHECK (asset_id IS NOT NULL OR candidate_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS semantic_silver.data_quality_rule (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    environment_id UUID NOT NULL,
    business_asset_id UUID,
    technical_asset_id UUID,
    source_asset_id UUID,
    domain_key VARCHAR(255) NOT NULL,
    rule_key VARCHAR(150) NOT NULL,
    rule_name VARCHAR(512) NOT NULL,
    dimension semantic_control.quality_dimension NOT NULL,
    expression_language VARCHAR(30) NOT NULL,
    rule_expression TEXT NOT NULL,
    severity semantic_control.severity_level NOT NULL,
    violation_action VARCHAR(30) NOT NULL,
    verification_status semantic_control.verification_status NOT NULL DEFAULT 'UNVERIFIED',
    lifecycle_status semantic_control.lifecycle_status NOT NULL DEFAULT 'NORMALIZED',
    evidence JSONB NOT NULL DEFAULT '[]'::JSONB,
    attributes JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, environment_id, domain_key, rule_key),
    FOREIGN KEY (tenant_id, environment_id)
        REFERENCES semantic_control.environment(tenant_id, id),
    FOREIGN KEY (tenant_id, business_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, technical_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, source_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    CHECK (expression_language IN ('SQL', 'SPARK_SQL', 'PYTHON', 'SHACL', 'JSON_SCHEMA', 'OTHER')),
    CHECK (violation_action IN ('WARN', 'DROP', 'FAIL', 'QUARANTINE', 'ALERT')),
    CHECK (business_asset_id IS NOT NULL OR technical_asset_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS semantic_silver.lineage_edge (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    environment_id UUID NOT NULL,
    upstream_asset_id UUID NOT NULL,
    downstream_asset_id UUID NOT NULL,
    pipeline_asset_id UUID,
    raw_lineage_event_id UUID,
    evidence_type semantic_control.lineage_evidence_type NOT NULL,
    transformation_expression TEXT,
    transformation_dialect VARCHAR(50),
    verification_status semantic_control.verification_status NOT NULL DEFAULT 'UNVERIFIED',
    evidence JSONB NOT NULL DEFAULT '[]'::JSONB,
    first_observed_at TIMESTAMPTZ,
    last_observed_at TIMESTAMPTZ,
    attributes JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, upstream_asset_id, downstream_asset_id, evidence_type),
    FOREIGN KEY (tenant_id, environment_id)
        REFERENCES semantic_control.environment(tenant_id, id),
    FOREIGN KEY (tenant_id, upstream_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, downstream_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, pipeline_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, raw_lineage_event_id)
        REFERENCES semantic_bronze.raw_lineage_event(tenant_id, id),
    CHECK (upstream_asset_id <> downstream_asset_id),
    CHECK (last_observed_at IS NULL OR first_observed_at IS NULL OR last_observed_at >= first_observed_at)
);

CREATE TABLE IF NOT EXISTS semantic_silver.observability_metric (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    environment_id UUID NOT NULL,
    asset_id UUID NOT NULL,
    source_runtime_event_id UUID,
    metric_type VARCHAR(100) NOT NULL,
    metric_value NUMERIC(24, 8),
    metric_unit VARCHAR(50),
    expected_minimum NUMERIC(24, 8),
    expected_maximum NUMERIC(24, 8),
    metric_status VARCHAR(20) NOT NULL DEFAULT 'HEALTHY',
    dimensions JSONB NOT NULL DEFAULT '{}'::JSONB,
    measured_at TIMESTAMPTZ NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, environment_id)
        REFERENCES semantic_control.environment(tenant_id, id),
    FOREIGN KEY (tenant_id, asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, source_runtime_event_id)
        REFERENCES semantic_bronze.raw_runtime_event(tenant_id, id),
    CHECK (metric_status IN ('HEALTHY', 'WARNING', 'BREACHED', 'UNKNOWN'))
);

/* ============================================================================
   06. SILVER: CONCEPTUAL, LOGICAL, AND PHYSICAL DATA MODEL PROPOSALS
   ========================================================================== */

CREATE TABLE IF NOT EXISTS semantic_silver.model_proposal (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    environment_id UUID NOT NULL,
    workflow_id UUID,
    domain_key VARCHAR(255) NOT NULL,
    model_key VARCHAR(255) NOT NULL,
    model_version INTEGER NOT NULL DEFAULT 1,
    model_type VARCHAR(30) NOT NULL,
    lifecycle_status semantic_control.lifecycle_status NOT NULL DEFAULT 'NORMALIZED',
    verification_status semantic_control.verification_status NOT NULL DEFAULT 'UNVERIFIED',
    ontology_version VARCHAR(100) NOT NULL,
    source_snapshot_reference VARCHAR(255),
    proposed_by VARCHAR(255) NOT NULL,
    proposal_payload JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, environment_id, domain_key, model_key, model_version),
    FOREIGN KEY (tenant_id, environment_id)
        REFERENCES semantic_control.environment(tenant_id, id),
    CHECK (model_type IN ('CONCEPTUAL', 'LOGICAL', 'PHYSICAL')),
    CHECK (model_version > 0)
);

CREATE TABLE IF NOT EXISTS semantic_silver.model_entity (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    model_proposal_id UUID NOT NULL,
    business_asset_id UUID,
    technical_asset_id UUID,
    entity_name VARCHAR(255) NOT NULL,
    physical_table_name VARCHAR(512),
    description TEXT,
    verification_status semantic_control.verification_status NOT NULL DEFAULT 'UNVERIFIED',
    attributes JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, model_proposal_id, entity_name),
    FOREIGN KEY (tenant_id, model_proposal_id)
        REFERENCES semantic_silver.model_proposal(tenant_id, id),
    FOREIGN KEY (tenant_id, business_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, technical_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id)
);

CREATE TABLE IF NOT EXISTS semantic_silver.model_attribute (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    model_entity_id UUID NOT NULL,
    business_asset_id UUID,
    technical_asset_id UUID,
    attribute_name VARCHAR(255) NOT NULL,
    physical_column_name VARCHAR(255),
    logical_data_type VARCHAR(100),
    physical_data_type VARCHAR(100),
    nullable BOOLEAN,
    primary_key BOOLEAN NOT NULL DEFAULT FALSE,
    foreign_key BOOLEAN NOT NULL DEFAULT FALSE,
    critical_data_element BOOLEAN NOT NULL DEFAULT FALSE,
    classification VARCHAR(100),
    verification_status semantic_control.verification_status NOT NULL DEFAULT 'UNVERIFIED',
    ordinal_position INTEGER,
    attributes JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, model_entity_id, attribute_name),
    FOREIGN KEY (tenant_id, model_entity_id)
        REFERENCES semantic_silver.model_entity(tenant_id, id),
    FOREIGN KEY (tenant_id, business_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, technical_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    CHECK (ordinal_position IS NULL OR ordinal_position > 0),
    CHECK (NOT primary_key OR nullable IS DISTINCT FROM TRUE)
);

CREATE TABLE IF NOT EXISTS semantic_silver.model_relationship (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    model_proposal_id UUID NOT NULL,
    source_entity_id UUID NOT NULL,
    target_entity_id UUID NOT NULL,
    relationship_name VARCHAR(255) NOT NULL,
    cardinality VARCHAR(30) NOT NULL,
    source_attribute_id UUID,
    target_attribute_id UUID,
    verification_status semantic_control.verification_status NOT NULL DEFAULT 'UNVERIFIED',
    evidence JSONB NOT NULL DEFAULT '[]'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, model_proposal_id, relationship_name),
    FOREIGN KEY (tenant_id, model_proposal_id)
        REFERENCES semantic_silver.model_proposal(tenant_id, id),
    FOREIGN KEY (tenant_id, source_entity_id)
        REFERENCES semantic_silver.model_entity(tenant_id, id),
    FOREIGN KEY (tenant_id, target_entity_id)
        REFERENCES semantic_silver.model_entity(tenant_id, id),
    FOREIGN KEY (tenant_id, source_attribute_id)
        REFERENCES semantic_silver.model_attribute(tenant_id, id),
    FOREIGN KEY (tenant_id, target_attribute_id)
        REFERENCES semantic_silver.model_attribute(tenant_id, id),
    CHECK (cardinality IN ('ONE_TO_ONE', 'ONE_TO_MANY', 'MANY_TO_ONE', 'MANY_TO_MANY'))
);

/* ============================================================================
   07. GOLD: CERTIFIED, VERSIONED, EVIDENCE-BACKED ENTERPRISE CONTEXT
   ========================================================================== */

CREATE TABLE IF NOT EXISTS semantic_gold.context_snapshot (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    environment_id UUID NOT NULL,
    domain_key VARCHAR(255) NOT NULL,
    snapshot_key VARCHAR(255) NOT NULL,
    snapshot_version BIGINT NOT NULL,
    status semantic_control.snapshot_status NOT NULL DEFAULT 'DRAFT',
    ontology_version VARCHAR(100) NOT NULL,
    policy_version VARCHAR(100) NOT NULL,
    knowledge_graph_uri TEXT,
    source_watermarks JSONB NOT NULL DEFAULT '{}'::JSONB,
    content_manifest JSONB NOT NULL DEFAULT '{}'::JSONB,
    content_hash VARCHAR(64),
    approval_request_id UUID,
    created_by VARCHAR(255) NOT NULL,
    published_by VARCHAR(255),
    published_at TIMESTAMPTZ,
    superseded_by_snapshot_id UUID,
    revoked_by VARCHAR(255),
    revoked_at TIMESTAMPTZ,
    revocation_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, environment_id, domain_key, snapshot_key),
    UNIQUE (tenant_id, environment_id, domain_key, snapshot_version),
    FOREIGN KEY (tenant_id, environment_id)
        REFERENCES semantic_control.environment(tenant_id, id),
    FOREIGN KEY (tenant_id, approval_request_id)
        REFERENCES semantic_control.approval_request(tenant_id, id),
    FOREIGN KEY (tenant_id, superseded_by_snapshot_id)
        REFERENCES semantic_gold.context_snapshot(tenant_id, id),
    CHECK (snapshot_version > 0),
    CHECK (content_hash IS NULL OR content_hash ~ '^[a-f0-9]{64}$'),
    CHECK (status <> 'PUBLISHED' OR (published_at IS NOT NULL AND published_by IS NOT NULL)),
    CHECK (status <> 'REVOKED' OR (revoked_at IS NOT NULL AND revoked_by IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS semantic_gold.certified_asset (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    snapshot_id UUID NOT NULL,
    silver_asset_id UUID NOT NULL,
    asset_type semantic_control.asset_type NOT NULL,
    canonical_name VARCHAR(512) NOT NULL,
    qualified_name TEXT,
    domain_key VARCHAR(255) NOT NULL,
    source_system semantic_control.source_system_type NOT NULL,
    source_object_id VARCHAR(512) NOT NULL,
    certification_method VARCHAR(30) NOT NULL,
    approval_request_id UUID,
    certified_payload JSONB NOT NULL,
    evidence JSONB NOT NULL,
    certified_by VARCHAR(255) NOT NULL,
    certified_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, snapshot_id, silver_asset_id),
    FOREIGN KEY (tenant_id, snapshot_id)
        REFERENCES semantic_gold.context_snapshot(tenant_id, id),
    FOREIGN KEY (tenant_id, silver_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, approval_request_id)
        REFERENCES semantic_control.approval_request(tenant_id, id),
    CHECK (certification_method IN ('AUTHORITATIVE_SOURCE', 'AUTO_POLICY', 'STEWARD_APPROVAL', 'OWNER_APPROVAL')),
    CHECK (jsonb_typeof(evidence) = 'array'),
    CHECK (jsonb_array_length(evidence) > 0)
);

CREATE TABLE IF NOT EXISTS semantic_gold.certified_mapping (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    snapshot_id UUID NOT NULL,
    silver_candidate_id UUID,
    business_asset_id UUID NOT NULL,
    technical_asset_id UUID NOT NULL,
    mapping_role VARCHAR(100) NOT NULL DEFAULT 'PRIMARY_MAPPING',
    certification_method VARCHAR(30) NOT NULL,
    approval_request_id UUID,
    evidence JSONB NOT NULL,
    source_watermarks JSONB NOT NULL DEFAULT '{}'::JSONB,
    certified_by VARCHAR(255) NOT NULL,
    certified_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, snapshot_id, business_asset_id, technical_asset_id, mapping_role),
    FOREIGN KEY (tenant_id, snapshot_id)
        REFERENCES semantic_gold.context_snapshot(tenant_id, id),
    FOREIGN KEY (tenant_id, silver_candidate_id)
        REFERENCES semantic_silver.match_candidate(tenant_id, id),
    FOREIGN KEY (tenant_id, business_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, technical_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, approval_request_id)
        REFERENCES semantic_control.approval_request(tenant_id, id),
    CHECK (business_asset_id <> technical_asset_id),
    CHECK (certification_method IN ('AUTHORITATIVE_SOURCE', 'AUTO_POLICY', 'STEWARD_APPROVAL', 'OWNER_APPROVAL')),
    CHECK (jsonb_typeof(evidence) = 'array'),
    CHECK (jsonb_array_length(evidence) >= 2),
    CHECK (certification_method IN ('AUTHORITATIVE_SOURCE', 'AUTO_POLICY') OR approval_request_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS semantic_gold.certified_quality_rule (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    snapshot_id UUID NOT NULL,
    silver_rule_id UUID NOT NULL,
    business_asset_id UUID,
    technical_asset_id UUID,
    rule_key VARCHAR(150) NOT NULL,
    rule_name VARCHAR(512) NOT NULL,
    dimension semantic_control.quality_dimension NOT NULL,
    expression_language VARCHAR(30) NOT NULL,
    rule_expression TEXT NOT NULL,
    severity semantic_control.severity_level NOT NULL,
    violation_action VARCHAR(30) NOT NULL,
    approval_request_id UUID,
    evidence JSONB NOT NULL,
    certified_by VARCHAR(255) NOT NULL,
    certified_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, snapshot_id, rule_key),
    FOREIGN KEY (tenant_id, snapshot_id)
        REFERENCES semantic_gold.context_snapshot(tenant_id, id),
    FOREIGN KEY (tenant_id, silver_rule_id)
        REFERENCES semantic_silver.data_quality_rule(tenant_id, id),
    FOREIGN KEY (tenant_id, business_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, technical_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, approval_request_id)
        REFERENCES semantic_control.approval_request(tenant_id, id),
    CHECK (jsonb_typeof(evidence) = 'array'),
    CHECK (jsonb_array_length(evidence) > 0)
);

CREATE TABLE IF NOT EXISTS semantic_gold.certified_lineage (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    snapshot_id UUID NOT NULL,
    silver_lineage_edge_id UUID NOT NULL,
    upstream_asset_id UUID NOT NULL,
    downstream_asset_id UUID NOT NULL,
    pipeline_asset_id UUID,
    evidence_type semantic_control.lineage_evidence_type NOT NULL,
    transformation_expression TEXT,
    approval_request_id UUID,
    evidence JSONB NOT NULL,
    certified_by VARCHAR(255) NOT NULL,
    certified_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, snapshot_id, silver_lineage_edge_id),
    FOREIGN KEY (tenant_id, snapshot_id)
        REFERENCES semantic_gold.context_snapshot(tenant_id, id),
    FOREIGN KEY (tenant_id, silver_lineage_edge_id)
        REFERENCES semantic_silver.lineage_edge(tenant_id, id),
    FOREIGN KEY (tenant_id, upstream_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, downstream_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, pipeline_asset_id)
        REFERENCES semantic_silver.canonical_asset(tenant_id, id),
    FOREIGN KEY (tenant_id, approval_request_id)
        REFERENCES semantic_control.approval_request(tenant_id, id),
    CHECK (upstream_asset_id <> downstream_asset_id),
    CHECK (evidence_type <> 'INFERRED' OR approval_request_id IS NOT NULL),
    CHECK (jsonb_typeof(evidence) = 'array'),
    CHECK (jsonb_array_length(evidence) > 0)
);

CREATE TABLE IF NOT EXISTS semantic_gold.certified_data_model (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    snapshot_id UUID NOT NULL,
    silver_model_proposal_id UUID NOT NULL,
    model_key VARCHAR(255) NOT NULL,
    model_version INTEGER NOT NULL,
    model_type VARCHAR(30) NOT NULL,
    approval_request_id UUID NOT NULL,
    certified_payload JSONB NOT NULL,
    evidence JSONB NOT NULL,
    certified_by VARCHAR(255) NOT NULL,
    certified_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, snapshot_id, model_key, model_version),
    FOREIGN KEY (tenant_id, snapshot_id)
        REFERENCES semantic_gold.context_snapshot(tenant_id, id),
    FOREIGN KEY (tenant_id, silver_model_proposal_id)
        REFERENCES semantic_silver.model_proposal(tenant_id, id),
    FOREIGN KEY (tenant_id, approval_request_id)
        REFERENCES semantic_control.approval_request(tenant_id, id),
    CHECK (model_type IN ('CONCEPTUAL', 'LOGICAL', 'PHYSICAL')),
    CHECK (model_version > 0),
    CHECK (jsonb_typeof(evidence) = 'array'),
    CHECK (jsonb_array_length(evidence) > 0)
);

CREATE TABLE IF NOT EXISTS semantic_gold.snapshot_dependency (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    snapshot_id UUID NOT NULL,
    dependent_artifact_type VARCHAR(100) NOT NULL,
    dependent_artifact_id VARCHAR(255) NOT NULL,
    workflow_id UUID,
    registered_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, snapshot_id, dependent_artifact_type, dependent_artifact_id),
    FOREIGN KEY (tenant_id, snapshot_id)
        REFERENCES semantic_gold.context_snapshot(tenant_id, id)
);

CREATE TABLE IF NOT EXISTS semantic_gold.invalidation_event (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES semantic_control.tenant(id),
    snapshot_id UUID NOT NULL,
    target_type VARCHAR(100) NOT NULL,
    target_id UUID NOT NULL,
    reason_code VARCHAR(100) NOT NULL,
    severity semantic_control.severity_level NOT NULL,
    details JSONB NOT NULL DEFAULT '{}'::JSONB,
    invalidated_by VARCHAR(255) NOT NULL,
    invalidated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    resolved_at TIMESTAMPTZ,
    resolved_by VARCHAR(255),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, snapshot_id)
        REFERENCES semantic_gold.context_snapshot(tenant_id, id),
    CHECK (target_type IN ('CERTIFIED_ASSET', 'CERTIFIED_MAPPING', 'QUALITY_RULE', 'LINEAGE', 'DATA_MODEL', 'SNAPSHOT'))
);

/* ============================================================================
   08. INDEXES AND QUERY ACCELERATION
   ========================================================================== */

CREATE UNIQUE INDEX IF NOT EXISTS ux_source_connection_active_key
    ON semantic_control.source_connection (tenant_id, environment_id, connection_key)
    WHERE active;

CREATE INDEX IF NOT EXISTS ix_role_assignment_principal_scope
    ON semantic_control.role_assignment (tenant_id, principal_id, role_key, domain_scope);

CREATE INDEX IF NOT EXISTS ix_sync_job_source_status_started
    ON semantic_control.sync_job (tenant_id, source_connection_id, status, started_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS ux_sync_job_one_running_per_source
    ON semantic_control.sync_job (tenant_id, source_connection_id)
    WHERE status = 'RUNNING';

CREATE INDEX IF NOT EXISTS ix_review_task_work_queue
    ON semantic_control.review_task (tenant_id, environment_id, domain_key, severity, created_at)
    WHERE status IN ('OPEN', 'ASSIGNED', 'IN_REVIEW', 'ESCALATED');

CREATE INDEX IF NOT EXISTS ix_approval_request_pending
    ON semantic_control.approval_request (tenant_id, environment_id, domain_key, created_at)
    WHERE status = 'PENDING';

CREATE INDEX IF NOT EXISTS ix_audit_event_entity_history
    ON semantic_control.audit_event (tenant_id, entity_type, entity_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS ix_audit_event_occurred_brin
    ON semantic_control.audit_event USING BRIN (occurred_at);

CREATE INDEX IF NOT EXISTS ix_outbox_pending_dispatch
    ON semantic_control.outbox_event (available_at, created_at)
    WHERE status IN ('PENDING', 'FAILED');

CREATE INDEX IF NOT EXISTS ix_bronze_raw_asset_source_history
    ON semantic_bronze.raw_asset (
        tenant_id, source_connection_id, source_object_id, ingested_at DESC
    );

CREATE INDEX IF NOT EXISTS ix_bronze_raw_asset_job
    ON semantic_bronze.raw_asset (tenant_id, sync_job_id, source_object_type);

CREATE INDEX IF NOT EXISTS ix_bronze_raw_asset_ingested_brin
    ON semantic_bronze.raw_asset USING BRIN (ingested_at);

CREATE INDEX IF NOT EXISTS ix_bronze_raw_relationship_source_target
    ON semantic_bronze.raw_relationship (
        tenant_id, source_connection_id, source_object_id, target_object_id
    );

CREATE INDEX IF NOT EXISTS ix_bronze_lineage_event_source_time
    ON semantic_bronze.raw_lineage_event (
        tenant_id, source_connection_id, source_event_at DESC
    );

CREATE INDEX IF NOT EXISTS ix_bronze_runtime_event_pipeline_time
    ON semantic_bronze.raw_runtime_event (
        tenant_id, pipeline_identifier, source_event_at DESC
    );

CREATE INDEX IF NOT EXISTS ix_silver_asset_domain_type_name
    ON semantic_silver.canonical_asset (
        tenant_id, environment_id, domain_key, asset_type, normalized_name
    )
    WHERE NOT is_deleted;

CREATE INDEX IF NOT EXISTS ix_silver_asset_qualified_name
    ON semantic_silver.canonical_asset (tenant_id, environment_id, qualified_name)
    WHERE qualified_name IS NOT NULL AND NOT is_deleted;

CREATE INDEX IF NOT EXISTS ix_silver_asset_normalized_name_trgm
    ON semantic_silver.canonical_asset USING GIN (normalized_name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS ix_silver_asset_attributes_gin
    ON semantic_silver.canonical_asset USING GIN (attributes jsonb_path_ops);

CREATE INDEX IF NOT EXISTS ix_silver_asset_alias_lookup
    ON semantic_silver.asset_alias (tenant_id, normalized_alias, approved);

CREATE UNIQUE INDEX IF NOT EXISTS ux_silver_asset_version_one_current
    ON semantic_silver.asset_version (tenant_id, asset_id)
    WHERE valid_to IS NULL;

CREATE INDEX IF NOT EXISTS ix_silver_relationship_source_type
    ON semantic_silver.canonical_relationship (
        tenant_id, source_asset_id, relationship_type
    )
    WHERE valid_to IS NULL;

CREATE INDEX IF NOT EXISTS ix_silver_relationship_target_type
    ON semantic_silver.canonical_relationship (
        tenant_id, target_asset_id, relationship_type
    )
    WHERE valid_to IS NULL;

CREATE INDEX IF NOT EXISTS ix_silver_embedding_hnsw_cosine
    ON semantic_silver.asset_embedding
    USING hnsw (embedding vector_cosine_ops);

CREATE INDEX IF NOT EXISTS ix_silver_candidate_review_queue
    ON semantic_silver.match_candidate (
        tenant_id, environment_id, domain_key, verification_status, aggregate_score DESC
    );

CREATE INDEX IF NOT EXISTS ix_silver_candidate_business_asset
    ON semantic_silver.match_candidate (tenant_id, business_asset_id, mapping_role);

CREATE INDEX IF NOT EXISTS ix_silver_evidence_candidate_source
    ON semantic_silver.match_evidence (tenant_id, candidate_id, source_system, authoritative);

CREATE INDEX IF NOT EXISTS ix_silver_open_findings
    ON semantic_silver.validation_finding (
        tenant_id, environment_id, severity, detected_at DESC
    )
    WHERE status IN ('OPEN', 'ACKNOWLEDGED');

CREATE INDEX IF NOT EXISTS ix_silver_open_conflicts
    ON semantic_silver.semantic_conflict (
        tenant_id, environment_id, severity, detected_at DESC
    )
    WHERE status IN ('OPEN', 'IN_REVIEW');

CREATE INDEX IF NOT EXISTS ix_silver_dq_rule_technical_asset
    ON semantic_silver.data_quality_rule (tenant_id, technical_asset_id, dimension);

CREATE INDEX IF NOT EXISTS ix_silver_lineage_upstream
    ON semantic_silver.lineage_edge (tenant_id, upstream_asset_id, evidence_type);

CREATE INDEX IF NOT EXISTS ix_silver_lineage_downstream
    ON semantic_silver.lineage_edge (tenant_id, downstream_asset_id, evidence_type);

CREATE INDEX IF NOT EXISTS ix_silver_metric_asset_time
    ON semantic_silver.observability_metric (
        tenant_id, asset_id, metric_type, measured_at DESC
    );

CREATE INDEX IF NOT EXISTS ix_silver_metric_measured_brin
    ON semantic_silver.observability_metric USING BRIN (measured_at);

CREATE UNIQUE INDEX IF NOT EXISTS ux_gold_one_published_snapshot
    ON semantic_gold.context_snapshot (tenant_id, environment_id, domain_key)
    WHERE status = 'PUBLISHED';

CREATE INDEX IF NOT EXISTS ix_gold_snapshot_domain_version
    ON semantic_gold.context_snapshot (
        tenant_id, environment_id, domain_key, snapshot_version DESC
    );

CREATE INDEX IF NOT EXISTS ix_gold_mapping_business_lookup
    ON semantic_gold.certified_mapping (tenant_id, snapshot_id, business_asset_id);

CREATE INDEX IF NOT EXISTS ix_gold_mapping_technical_lookup
    ON semantic_gold.certified_mapping (tenant_id, snapshot_id, technical_asset_id);

CREATE INDEX IF NOT EXISTS ix_gold_quality_technical_lookup
    ON semantic_gold.certified_quality_rule (tenant_id, snapshot_id, technical_asset_id);

CREATE INDEX IF NOT EXISTS ix_gold_lineage_upstream_lookup
    ON semantic_gold.certified_lineage (tenant_id, snapshot_id, upstream_asset_id);

CREATE INDEX IF NOT EXISTS ix_gold_lineage_downstream_lookup
    ON semantic_gold.certified_lineage (tenant_id, snapshot_id, downstream_asset_id);

CREATE INDEX IF NOT EXISTS ix_gold_unresolved_invalidations
    ON semantic_gold.invalidation_event (tenant_id, snapshot_id, target_type, target_id)
    WHERE resolved_at IS NULL;

/* ============================================================================
   09. AUDIT, OUTBOX, SYNCHRONIZATION, AND APPROVAL FUNCTIONS
   ========================================================================== */

CREATE OR REPLACE FUNCTION semantic_control.record_audit_event(
    p_tenant_id UUID,
    p_environment_id UUID,
    p_event_type TEXT,
    p_entity_type TEXT,
    p_entity_id UUID,
    p_actor_id TEXT,
    p_previous_state JSONB DEFAULT NULL,
    p_new_state JSONB DEFAULT NULL,
    p_evidence JSONB DEFAULT '[]'::JSONB
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_audit_id UUID;
BEGIN
    INSERT INTO semantic_control.audit_event (
        tenant_id,
        environment_id,
        event_type,
        entity_type,
        entity_id,
        actor_id,
        previous_state,
        new_state,
        evidence
    )
    VALUES (
        p_tenant_id,
        p_environment_id,
        p_event_type,
        p_entity_type,
        p_entity_id,
        COALESCE(NULLIF(btrim(p_actor_id), ''), semantic_control.current_actor_id()),
        p_previous_state,
        p_new_state,
        COALESCE(p_evidence, '[]'::JSONB)
    )
    RETURNING id INTO v_audit_id;

    RETURN v_audit_id;
END;
$$;

CREATE OR REPLACE FUNCTION semantic_control.enqueue_outbox_event(
    p_tenant_id UUID,
    p_aggregate_type TEXT,
    p_aggregate_id UUID,
    p_event_type TEXT,
    p_payload JSONB
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_event_id UUID;
BEGIN
    INSERT INTO semantic_control.outbox_event (
        tenant_id,
        aggregate_type,
        aggregate_id,
        event_type,
        event_key,
        payload
    )
    VALUES (
        p_tenant_id,
        p_aggregate_type,
        p_aggregate_id,
        p_event_type,
        p_aggregate_type || ':' || p_aggregate_id::TEXT,
        p_payload
    )
    RETURNING id INTO v_event_id;

    RETURN v_event_id;
END;
$$;

CREATE OR REPLACE FUNCTION semantic_control.start_sync_job(
    p_tenant_id UUID,
    p_source_connection_id UUID,
    p_sync_mode TEXT,
    p_requested_by TEXT,
    p_temporal_workflow_id TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_job_id UUID;
    v_environment_id UUID;
BEGIN
    SELECT environment_id
    INTO v_environment_id
    FROM semantic_control.source_connection
    WHERE tenant_id = p_tenant_id
      AND id = p_source_connection_id
      AND active;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active source connection % not found for tenant %',
            p_source_connection_id,
            p_tenant_id;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM semantic_control.sync_job
        WHERE tenant_id = p_tenant_id
          AND source_connection_id = p_source_connection_id
          AND status = 'RUNNING'
    ) THEN
        RAISE EXCEPTION 'A synchronization is already running for source %',
            p_source_connection_id;
    END IF;

    INSERT INTO semantic_control.sync_job (
        tenant_id,
        source_connection_id,
        sync_mode,
        status,
        requested_by,
        temporal_workflow_id,
        started_at
    )
    VALUES (
        p_tenant_id,
        p_source_connection_id,
        p_sync_mode,
        'RUNNING',
        p_requested_by,
        p_temporal_workflow_id,
        clock_timestamp()
    )
    RETURNING id INTO v_job_id;

    PERFORM semantic_control.record_audit_event(
        p_tenant_id,
        v_environment_id,
        'SOURCE_SYNC_STARTED',
        'SYNC_JOB',
        v_job_id,
        p_requested_by,
        NULL,
        jsonb_build_object('sourceConnectionId', p_source_connection_id, 'syncMode', p_sync_mode)
    );

    RETURN v_job_id;
END;
$$;

CREATE OR REPLACE FUNCTION semantic_control.complete_sync_job(
    p_tenant_id UUID,
    p_job_id UUID,
    p_status semantic_control.sync_status,
    p_actor_id TEXT,
    p_records_discovered BIGINT DEFAULT 0,
    p_records_created BIGINT DEFAULT 0,
    p_records_updated BIGINT DEFAULT 0,
    p_records_deleted BIGINT DEFAULT 0,
    p_records_failed BIGINT DEFAULT 0,
    p_error_summary TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
    v_source_connection_id UUID;
    v_environment_id UUID;
BEGIN
    IF p_status NOT IN ('SUCCEEDED', 'PARTIAL', 'FAILED', 'CANCELLED') THEN
        RAISE EXCEPTION 'Invalid terminal synchronization status: %', p_status;
    END IF;

    UPDATE semantic_control.sync_job
    SET status = p_status,
        records_discovered = p_records_discovered,
        records_created = p_records_created,
        records_updated = p_records_updated,
        records_deleted = p_records_deleted,
        records_failed = p_records_failed,
        error_summary = p_error_summary,
        completed_at = clock_timestamp()
    WHERE tenant_id = p_tenant_id
      AND id = p_job_id
      AND status = 'RUNNING'
    RETURNING source_connection_id INTO v_source_connection_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Running synchronization job % not found', p_job_id;
    END IF;

    UPDATE semantic_control.source_connection
    SET last_successful_sync_at = CASE
            WHEN p_status = 'SUCCEEDED' THEN clock_timestamp()
            ELSE last_successful_sync_at
        END,
        last_failed_sync_at = CASE
            WHEN p_status IN ('FAILED', 'PARTIAL') THEN clock_timestamp()
            ELSE last_failed_sync_at
        END
    WHERE tenant_id = p_tenant_id
      AND id = v_source_connection_id
    RETURNING environment_id INTO v_environment_id;

    PERFORM semantic_control.record_audit_event(
        p_tenant_id,
        v_environment_id,
        'SOURCE_SYNC_COMPLETED',
        'SYNC_JOB',
        p_job_id,
        p_actor_id,
        NULL,
        jsonb_build_object(
            'status', p_status,
            'recordsDiscovered', p_records_discovered,
            'recordsCreated', p_records_created,
            'recordsUpdated', p_records_updated,
            'recordsDeleted', p_records_deleted,
            'recordsFailed', p_records_failed
        )
    );

    PERFORM semantic_control.enqueue_outbox_event(
        p_tenant_id,
        'SYNC_JOB',
        p_job_id,
        'SOURCE_SYNC_COMPLETED',
        jsonb_build_object(
            'jobId', p_job_id,
            'sourceConnectionId', v_source_connection_id,
            'status', p_status
        )
    );
END;
$$;

CREATE OR REPLACE FUNCTION semantic_control.apply_approval_decision(
    p_tenant_id UUID,
    p_approval_request_id UUID,
    p_decided_by TEXT,
    p_decision TEXT,
    p_comment TEXT DEFAULT NULL,
    p_external_evidence_reference TEXT DEFAULT NULL
)
RETURNS semantic_control.approval_status
LANGUAGE plpgsql
AS $$
DECLARE
    v_request semantic_control.approval_request%ROWTYPE;
    v_approved_count INTEGER;
    v_result semantic_control.approval_status;
BEGIN
    SELECT *
    INTO v_request
    FROM semantic_control.approval_request
    WHERE tenant_id = p_tenant_id
      AND id = p_approval_request_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Approval request % not found', p_approval_request_id;
    END IF;

    IF v_request.status <> 'PENDING' THEN
        RAISE EXCEPTION 'Approval request % is not pending', p_approval_request_id;
    END IF;

    IF v_request.expires_at IS NOT NULL AND v_request.expires_at <= clock_timestamp() THEN
        UPDATE semantic_control.approval_request
        SET status = 'EXPIRED',
            decided_at = clock_timestamp()
        WHERE tenant_id = p_tenant_id AND id = p_approval_request_id;

        PERFORM semantic_control.record_audit_event(
            p_tenant_id,
            v_request.environment_id,
            'APPROVAL_REQUEST_EXPIRED',
            'APPROVAL_REQUEST',
            p_approval_request_id,
            p_decided_by,
            jsonb_build_object('status', v_request.status),
            jsonb_build_object('status', 'EXPIRED')
        );

        RETURN 'EXPIRED';
    END IF;

    IF p_decided_by = v_request.requested_by THEN
        RAISE EXCEPTION 'Maker-checker violation: requester cannot approve the same request';
    END IF;

    INSERT INTO semantic_control.approval_decision (
        tenant_id,
        approval_request_id,
        decided_by,
        decision,
        decision_comment,
        external_evidence_reference
    )
    VALUES (
        p_tenant_id,
        p_approval_request_id,
        p_decided_by,
        p_decision,
        p_comment,
        p_external_evidence_reference
    );

    IF p_decision = 'REJECTED' THEN
        v_result := 'REJECTED';

        UPDATE semantic_control.approval_request
        SET status = v_result,
            decided_at = clock_timestamp()
        WHERE tenant_id = p_tenant_id AND id = p_approval_request_id;
    ELSE
        SELECT count(*)
        INTO v_approved_count
        FROM semantic_control.approval_decision
        WHERE tenant_id = p_tenant_id
          AND approval_request_id = p_approval_request_id
          AND decision = 'APPROVED';

        IF v_approved_count >= v_request.required_approvals THEN
            v_result := 'APPROVED';

            UPDATE semantic_control.approval_request
            SET status = v_result,
                decided_at = clock_timestamp()
            WHERE tenant_id = p_tenant_id AND id = p_approval_request_id;
        ELSE
            v_result := 'PENDING';
        END IF;
    END IF;

    PERFORM semantic_control.record_audit_event(
        p_tenant_id,
        v_request.environment_id,
        'APPROVAL_DECISION_RECORDED',
        'APPROVAL_REQUEST',
        p_approval_request_id,
        p_decided_by,
        jsonb_build_object('status', v_request.status),
        jsonb_build_object('decision', p_decision, 'status', v_result)
    );

    RETURN v_result;
END;
$$;

/* ============================================================================
   10. CERTIFICATION AND PROMOTION SAFETY
   ========================================================================== */

CREATE OR REPLACE FUNCTION semantic_control.source_is_current(
    p_tenant_id UUID,
    p_source_connection_id UUID
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM semantic_control.source_connection source_connection
        WHERE source_connection.tenant_id = p_tenant_id
          AND source_connection.id = p_source_connection_id
          AND source_connection.active
          AND source_connection.last_successful_sync_at IS NOT NULL
          AND (
                source_connection.last_failed_sync_at IS NULL
             OR source_connection.last_successful_sync_at > source_connection.last_failed_sync_at
          )
          AND source_connection.last_successful_sync_at >=
                statement_timestamp() - make_interval(secs => source_connection.freshness_sla_seconds)
    );
$$;

CREATE OR REPLACE FUNCTION semantic_control.candidate_has_blocking_findings(
    p_tenant_id UUID,
    p_candidate_id UUID
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM semantic_silver.match_candidate candidate
        JOIN semantic_silver.validation_finding finding
          ON finding.tenant_id = candidate.tenant_id
         AND (
                finding.candidate_id = candidate.id
             OR finding.asset_id = candidate.business_asset_id
             OR finding.asset_id = candidate.technical_asset_id
         )
        WHERE candidate.tenant_id = p_tenant_id
          AND candidate.id = p_candidate_id
          AND finding.status IN ('OPEN', 'ACKNOWLEDGED')
          AND finding.severity IN ('HIGH', 'CRITICAL')
    )
    OR EXISTS (
        SELECT 1
        FROM semantic_silver.semantic_conflict conflict
        WHERE conflict.tenant_id = p_tenant_id
          AND conflict.candidate_id = p_candidate_id
          AND conflict.status IN ('OPEN', 'IN_REVIEW')
    );
$$;

CREATE OR REPLACE FUNCTION semantic_control.candidate_has_required_evidence(
    p_tenant_id UUID,
    p_candidate_id UUID
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM semantic_silver.match_evidence evidence
        WHERE evidence.tenant_id = p_tenant_id
          AND evidence.candidate_id = p_candidate_id
          AND evidence.source_system = 'COLLIBRA'
          AND evidence.authoritative
    )
    AND EXISTS (
        SELECT 1
        FROM semantic_silver.match_evidence evidence
        WHERE evidence.tenant_id = p_tenant_id
          AND evidence.candidate_id = p_candidate_id
          AND evidence.source_system = 'DATABRICKS'
          AND evidence.authoritative
    );
$$;

CREATE OR REPLACE FUNCTION semantic_control.can_auto_certify(
    p_tenant_id UUID,
    p_candidate_id UUID
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM semantic_silver.match_candidate candidate
        JOIN semantic_silver.canonical_asset business_asset
          ON business_asset.tenant_id = candidate.tenant_id
         AND business_asset.id = candidate.business_asset_id
        JOIN semantic_silver.canonical_asset technical_asset
          ON technical_asset.tenant_id = candidate.tenant_id
         AND technical_asset.id = candidate.technical_asset_id
        JOIN semantic_control.source_connection business_source
          ON business_source.tenant_id = business_asset.tenant_id
         AND business_source.id = business_asset.source_connection_id
        JOIN semantic_control.source_connection technical_source
          ON technical_source.tenant_id = technical_asset.tenant_id
         AND technical_source.id = technical_asset.source_connection_id
        JOIN semantic_control.promotion_policy policy
          ON policy.tenant_id = candidate.tenant_id
         AND policy.environment_id = candidate.environment_id
         AND policy.domain_key = candidate.domain_key
         AND policy.active
         AND policy.allow_auto_certification
        WHERE candidate.tenant_id = p_tenant_id
          AND candidate.id = p_candidate_id
          AND candidate.authoritative_mapping_exists
          AND candidate.domain_matches
          AND candidate.data_type_compatible
          AND candidate.classification_compatible
          AND candidate.metadata_is_current
          AND NOT candidate.competing_candidate_exists
          AND NOT business_asset.is_deleted
          AND NOT technical_asset.is_deleted
          AND business_asset.source_system = 'COLLIBRA'
          AND technical_asset.source_system = 'DATABRICKS'
          AND upper(COALESCE(business_asset.source_approval_status, '')) = 'APPROVED'
          AND business_source.last_successful_sync_at >=
                statement_timestamp() - make_interval(secs => policy.maximum_source_age_seconds)
          AND technical_source.last_successful_sync_at >=
                statement_timestamp() - make_interval(secs => policy.maximum_source_age_seconds)
          AND (
                NOT policy.require_owner
             OR EXISTS (
                    SELECT 1
                    FROM semantic_silver.asset_responsibility responsibility
                    WHERE responsibility.tenant_id = business_asset.tenant_id
                      AND responsibility.asset_id = business_asset.id
                      AND responsibility.responsibility_type = 'OWNER'
                      AND responsibility.active
             )
          )
          AND (
                NOT policy.require_classification
             OR EXISTS (
                    SELECT 1
                    FROM semantic_silver.asset_classification classification
                    WHERE classification.tenant_id = candidate.tenant_id
                      AND classification.asset_id IN (
                            candidate.business_asset_id,
                            candidate.technical_asset_id
                      )
                      AND classification.active
                      AND classification.authoritative
             )
          )
          AND semantic_control.source_is_current(
                candidate.tenant_id,
                business_asset.source_connection_id
          )
          AND semantic_control.source_is_current(
                candidate.tenant_id,
                technical_asset.source_connection_id
          )
          AND semantic_control.candidate_has_required_evidence(
                candidate.tenant_id,
                candidate.id
          )
          AND NOT semantic_control.candidate_has_blocking_findings(
                candidate.tenant_id,
                candidate.id
          )
    );
$$;

CREATE OR REPLACE FUNCTION semantic_gold.promote_mapping(
    p_tenant_id UUID,
    p_snapshot_id UUID,
    p_candidate_id UUID,
    p_actor_id TEXT,
    p_approval_request_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_snapshot semantic_gold.context_snapshot%ROWTYPE;
    v_candidate semantic_silver.match_candidate%ROWTYPE;
    v_approval semantic_control.approval_request%ROWTYPE;
    v_mapping_id UUID;
    v_certification_method VARCHAR(30);
    v_evidence JSONB;
    v_business_source_id UUID;
    v_technical_source_id UUID;
BEGIN
    SELECT *
    INTO v_snapshot
    FROM semantic_gold.context_snapshot
    WHERE tenant_id = p_tenant_id
      AND id = p_snapshot_id
    FOR UPDATE;

    IF NOT FOUND OR v_snapshot.status <> 'DRAFT' THEN
        RAISE EXCEPTION 'Gold mappings can only be added to a draft snapshot';
    END IF;

    SELECT *
    INTO v_candidate
    FROM semantic_silver.match_candidate
    WHERE tenant_id = p_tenant_id
      AND id = p_candidate_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Semantic mapping candidate % not found', p_candidate_id;
    END IF;

    IF v_candidate.environment_id <> v_snapshot.environment_id
       OR v_candidate.domain_key <> v_snapshot.domain_key THEN
        RAISE EXCEPTION 'Candidate domain or environment does not match the target snapshot';
    END IF;

    IF NOT v_candidate.domain_matches
       OR NOT v_candidate.data_type_compatible
       OR NOT v_candidate.classification_compatible THEN
        RAISE EXCEPTION 'Candidate % violates mandatory domain, datatype, or classification compatibility',
            p_candidate_id;
    END IF;

    IF semantic_control.candidate_has_blocking_findings(p_tenant_id, p_candidate_id) THEN
        RAISE EXCEPTION 'Candidate % has unresolved blocking findings or conflicts', p_candidate_id;
    END IF;

    IF NOT semantic_control.candidate_has_required_evidence(p_tenant_id, p_candidate_id) THEN
        RAISE EXCEPTION 'Candidate % requires authoritative Collibra and Databricks evidence', p_candidate_id;
    END IF;

    SELECT source_connection_id
    INTO v_business_source_id
    FROM semantic_silver.canonical_asset
    WHERE tenant_id = p_tenant_id AND id = v_candidate.business_asset_id AND NOT is_deleted;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Candidate business asset is missing or deleted';
    END IF;

    SELECT source_connection_id
    INTO v_technical_source_id
    FROM semantic_silver.canonical_asset
    WHERE tenant_id = p_tenant_id AND id = v_candidate.technical_asset_id AND NOT is_deleted;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Candidate technical asset is missing or deleted';
    END IF;

    IF NOT semantic_control.source_is_current(p_tenant_id, v_business_source_id)
       OR NOT semantic_control.source_is_current(p_tenant_id, v_technical_source_id) THEN
        RAISE EXCEPTION 'Candidate cannot be promoted because source metadata is stale';
    END IF;

    IF semantic_control.can_auto_certify(p_tenant_id, p_candidate_id) THEN
        v_certification_method := 'AUTO_POLICY';
    ELSE
        IF p_approval_request_id IS NULL THEN
            RAISE EXCEPTION 'Manual certification requires an approved governance request';
        END IF;

        SELECT *
        INTO v_approval
        FROM semantic_control.approval_request
        WHERE tenant_id = p_tenant_id
          AND id = p_approval_request_id
          AND status = 'APPROVED';

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Approved governance request % not found', p_approval_request_id;
        END IF;

        IF v_approval.target_id <> p_candidate_id
           OR v_approval.target_type <> 'MATCH_CANDIDATE'
           OR v_approval.request_type <> 'SEMANTIC_MAPPING' THEN
            RAISE EXCEPTION 'Approval evidence is not valid for candidate %', p_candidate_id;
        END IF;

        v_certification_method := 'STEWARD_APPROVAL';
    END IF;

    SELECT jsonb_agg(
        jsonb_build_object(
            'evidenceId', evidence.id,
            'sourceSystem', evidence.source_system,
            'sourceObjectId', evidence.source_object_id,
            'evidenceType', evidence.evidence_type,
            'authoritative', evidence.authoritative,
            'observedAt', evidence.observed_at
        )
        ORDER BY evidence.recorded_at
    )
    INTO v_evidence
    FROM semantic_silver.match_evidence evidence
    WHERE evidence.tenant_id = p_tenant_id
      AND evidence.candidate_id = p_candidate_id;

    INSERT INTO semantic_gold.certified_mapping (
        tenant_id,
        snapshot_id,
        silver_candidate_id,
        business_asset_id,
        technical_asset_id,
        mapping_role,
        certification_method,
        approval_request_id,
        evidence,
        source_watermarks,
        certified_by
    )
    VALUES (
        p_tenant_id,
        p_snapshot_id,
        p_candidate_id,
        v_candidate.business_asset_id,
        v_candidate.technical_asset_id,
        v_candidate.mapping_role,
        v_certification_method,
        p_approval_request_id,
        v_evidence,
        v_snapshot.source_watermarks,
        p_actor_id
    )
    RETURNING id INTO v_mapping_id;

    UPDATE semantic_silver.match_candidate
    SET lifecycle_status = 'CERTIFIED',
        verification_status = 'VERIFIED',
        approval_request_id = COALESCE(p_approval_request_id, approval_request_id)
    WHERE tenant_id = p_tenant_id AND id = p_candidate_id;

    PERFORM semantic_control.record_audit_event(
        p_tenant_id,
        v_snapshot.environment_id,
        'SEMANTIC_MAPPING_CERTIFIED',
        'CERTIFIED_MAPPING',
        v_mapping_id,
        p_actor_id,
        NULL,
        jsonb_build_object(
            'snapshotId', p_snapshot_id,
            'candidateId', p_candidate_id,
            'certificationMethod', v_certification_method
        ),
        v_evidence
    );

    PERFORM semantic_control.enqueue_outbox_event(
        p_tenant_id,
        'CERTIFIED_MAPPING',
        v_mapping_id,
        'SEMANTIC_MAPPING_CERTIFIED',
        jsonb_build_object(
            'mappingId', v_mapping_id,
            'snapshotId', p_snapshot_id,
            'candidateId', p_candidate_id,
            'domain', v_snapshot.domain_key
        )
    );

    RETURN v_mapping_id;
END;
$$;

CREATE OR REPLACE FUNCTION semantic_gold.publish_snapshot(
    p_tenant_id UUID,
    p_snapshot_id UUID,
    p_actor_id TEXT,
    p_approval_request_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_snapshot semantic_gold.context_snapshot%ROWTYPE;
    v_previous_snapshot_id UUID;
    v_mapping_count BIGINT;
    v_asset_count BIGINT;
    v_rule_count BIGINT;
    v_lineage_count BIGINT;
    v_model_count BIGINT;
    v_manifest JSONB;
BEGIN
    SELECT *
    INTO v_snapshot
    FROM semantic_gold.context_snapshot
    WHERE tenant_id = p_tenant_id
      AND id = p_snapshot_id
    FOR UPDATE;

    IF NOT FOUND OR v_snapshot.status <> 'DRAFT' THEN
        RAISE EXCEPTION 'Only a draft semantic snapshot can be published';
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtext(p_tenant_id::TEXT || ':' || v_snapshot.environment_id::TEXT || ':' || v_snapshot.domain_key)
    );

    IF NOT EXISTS (
        SELECT 1
        FROM semantic_control.approval_request approval
        WHERE approval.tenant_id = p_tenant_id
          AND approval.id = p_approval_request_id
          AND approval.status = 'APPROVED'
          AND approval.request_type = 'SNAPSHOT_PUBLICATION'
          AND approval.target_type = 'CONTEXT_SNAPSHOT'
          AND approval.target_id = p_snapshot_id
    ) THEN
        RAISE EXCEPTION 'Publishing snapshot % requires a matching approved publication request', p_snapshot_id;
    END IF;

    SELECT count(*) INTO v_mapping_count
    FROM semantic_gold.certified_mapping
    WHERE tenant_id = p_tenant_id AND snapshot_id = p_snapshot_id;

    SELECT count(*) INTO v_asset_count
    FROM semantic_gold.certified_asset
    WHERE tenant_id = p_tenant_id AND snapshot_id = p_snapshot_id;

    SELECT count(*) INTO v_rule_count
    FROM semantic_gold.certified_quality_rule
    WHERE tenant_id = p_tenant_id AND snapshot_id = p_snapshot_id;

    SELECT count(*) INTO v_lineage_count
    FROM semantic_gold.certified_lineage
    WHERE tenant_id = p_tenant_id AND snapshot_id = p_snapshot_id;

    SELECT count(*) INTO v_model_count
    FROM semantic_gold.certified_data_model
    WHERE tenant_id = p_tenant_id AND snapshot_id = p_snapshot_id;

    IF v_mapping_count + v_asset_count + v_rule_count + v_lineage_count + v_model_count = 0 THEN
        RAISE EXCEPTION 'An empty semantic snapshot cannot be published';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM semantic_gold.certified_mapping mapping
        JOIN semantic_silver.canonical_asset business_asset
          ON business_asset.tenant_id = mapping.tenant_id
         AND business_asset.id = mapping.business_asset_id
        JOIN semantic_silver.canonical_asset technical_asset
          ON technical_asset.tenant_id = mapping.tenant_id
         AND technical_asset.id = mapping.technical_asset_id
        WHERE mapping.tenant_id = p_tenant_id
          AND mapping.snapshot_id = p_snapshot_id
          AND (
                business_asset.is_deleted
             OR technical_asset.is_deleted
             OR NOT semantic_control.source_is_current(p_tenant_id, business_asset.source_connection_id)
             OR NOT semantic_control.source_is_current(p_tenant_id, technical_asset.source_connection_id)
          )
    ) THEN
        RAISE EXCEPTION 'Snapshot % contains deleted or stale authoritative assets', p_snapshot_id;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM semantic_gold.invalidation_event invalidation
        WHERE invalidation.tenant_id = p_tenant_id
          AND invalidation.snapshot_id = p_snapshot_id
          AND invalidation.resolved_at IS NULL
          AND invalidation.severity IN ('HIGH', 'CRITICAL')
    ) THEN
        RAISE EXCEPTION 'Snapshot % contains unresolved blocking invalidations', p_snapshot_id;
    END IF;

    v_manifest := jsonb_build_object(
        'certifiedAssets', v_asset_count,
        'certifiedMappings', v_mapping_count,
        'certifiedQualityRules', v_rule_count,
        'certifiedLineageEdges', v_lineage_count,
        'certifiedDataModels', v_model_count,
        'ontologyVersion', v_snapshot.ontology_version,
        'policyVersion', v_snapshot.policy_version
    );

    SELECT id
    INTO v_previous_snapshot_id
    FROM semantic_gold.context_snapshot
    WHERE tenant_id = p_tenant_id
      AND environment_id = v_snapshot.environment_id
      AND domain_key = v_snapshot.domain_key
      AND status = 'PUBLISHED'
    FOR UPDATE;

    IF v_previous_snapshot_id IS NOT NULL THEN
        UPDATE semantic_gold.context_snapshot
        SET status = 'SUPERSEDED',
            superseded_by_snapshot_id = p_snapshot_id
        WHERE tenant_id = p_tenant_id
          AND id = v_previous_snapshot_id;
    END IF;

    UPDATE semantic_gold.context_snapshot
    SET status = 'PUBLISHED',
        approval_request_id = p_approval_request_id,
        content_manifest = v_manifest,
        content_hash = semantic_control.sha256_jsonb(v_manifest),
        published_by = p_actor_id,
        published_at = clock_timestamp()
    WHERE tenant_id = p_tenant_id
      AND id = p_snapshot_id;

    PERFORM semantic_control.record_audit_event(
        p_tenant_id,
        v_snapshot.environment_id,
        'SEMANTIC_SNAPSHOT_PUBLISHED',
        'CONTEXT_SNAPSHOT',
        p_snapshot_id,
        p_actor_id,
        jsonb_build_object('status', 'DRAFT'),
        jsonb_build_object(
            'status', 'PUBLISHED',
            'previousSnapshotId', v_previous_snapshot_id,
            'manifest', v_manifest
        )
    );

    PERFORM semantic_control.enqueue_outbox_event(
        p_tenant_id,
        'CONTEXT_SNAPSHOT',
        p_snapshot_id,
        'SEMANTIC_SNAPSHOT_PUBLISHED',
        jsonb_build_object(
            'snapshotId', p_snapshot_id,
            'snapshotKey', v_snapshot.snapshot_key,
            'domain', v_snapshot.domain_key,
            'manifest', v_manifest
        )
    );

    RETURN p_snapshot_id;
END;
$$;

CREATE OR REPLACE FUNCTION semantic_gold.invalidate_mapping(
    p_tenant_id UUID,
    p_mapping_id UUID,
    p_reason_code TEXT,
    p_severity semantic_control.severity_level,
    p_actor_id TEXT,
    p_details JSONB DEFAULT '{}'::JSONB
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_mapping semantic_gold.certified_mapping%ROWTYPE;
    v_snapshot semantic_gold.context_snapshot%ROWTYPE;
    v_invalidation_id UUID;
BEGIN
    SELECT *
    INTO v_mapping
    FROM semantic_gold.certified_mapping
    WHERE tenant_id = p_tenant_id AND id = p_mapping_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Certified mapping % not found', p_mapping_id;
    END IF;

    SELECT *
    INTO v_snapshot
    FROM semantic_gold.context_snapshot
    WHERE tenant_id = p_tenant_id AND id = v_mapping.snapshot_id;

    INSERT INTO semantic_gold.invalidation_event (
        tenant_id,
        snapshot_id,
        target_type,
        target_id,
        reason_code,
        severity,
        details,
        invalidated_by
    )
    VALUES (
        p_tenant_id,
        v_mapping.snapshot_id,
        'CERTIFIED_MAPPING',
        p_mapping_id,
        p_reason_code,
        p_severity,
        COALESCE(p_details, '{}'::JSONB),
        p_actor_id
    )
    RETURNING id INTO v_invalidation_id;

    PERFORM semantic_control.record_audit_event(
        p_tenant_id,
        v_snapshot.environment_id,
        'CERTIFIED_MAPPING_INVALIDATED',
        'CERTIFIED_MAPPING',
        p_mapping_id,
        p_actor_id,
        NULL,
        jsonb_build_object(
            'invalidationId', v_invalidation_id,
            'reasonCode', p_reason_code,
            'severity', p_severity
        )
    );

    PERFORM semantic_control.enqueue_outbox_event(
        p_tenant_id,
        'CERTIFIED_MAPPING',
        p_mapping_id,
        'CERTIFIED_MAPPING_INVALIDATED',
        jsonb_build_object(
            'mappingId', p_mapping_id,
            'snapshotId', v_mapping.snapshot_id,
            'reasonCode', p_reason_code,
            'severity', p_severity
        )
    );

    RETURN v_invalidation_id;
END;
$$;

/* ============================================================================
   11. IMMUTABILITY AND TRANSITION TRIGGERS
   ========================================================================== */

CREATE OR REPLACE FUNCTION semantic_gold.ensure_snapshot_is_draft()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_tenant_id UUID;
    v_snapshot_id UUID;
    v_status semantic_control.snapshot_status;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_tenant_id := OLD.tenant_id;
        v_snapshot_id := OLD.snapshot_id;
    ELSE
        v_tenant_id := NEW.tenant_id;
        v_snapshot_id := NEW.snapshot_id;
    END IF;

    SELECT status
    INTO v_status
    FROM semantic_gold.context_snapshot
    WHERE tenant_id = v_tenant_id
      AND id = v_snapshot_id;

    IF v_status IS NULL THEN
        RAISE EXCEPTION 'Context snapshot % does not exist', v_snapshot_id;
    END IF;

    IF v_status <> 'DRAFT' THEN
        RAISE EXCEPTION 'Published semantic snapshot % is immutable; % is prohibited',
            v_snapshot_id,
            TG_OP;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION semantic_gold.validate_snapshot_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_old_core JSONB;
    v_new_core JSONB;
BEGIN
    IF OLD.status = NEW.status THEN
        IF OLD.status <> 'DRAFT' THEN
            RAISE EXCEPTION 'Published, superseded, and revoked snapshots cannot be edited';
        END IF;

        RETURN NEW;
    END IF;

    IF NOT (
        (OLD.status = 'DRAFT' AND NEW.status IN ('PUBLISHED', 'REVOKED'))
        OR (OLD.status = 'PUBLISHED' AND NEW.status IN ('SUPERSEDED', 'REVOKED'))
    ) THEN
        RAISE EXCEPTION 'Invalid semantic snapshot transition: % -> %', OLD.status, NEW.status;
    END IF;

    IF OLD.status = 'PUBLISHED' THEN
        v_old_core := to_jsonb(OLD)
            - 'status'
            - 'updated_at'
            - 'superseded_by_snapshot_id'
            - 'revoked_at'
            - 'revoked_by'
            - 'revocation_reason';

        v_new_core := to_jsonb(NEW)
            - 'status'
            - 'updated_at'
            - 'superseded_by_snapshot_id'
            - 'revoked_at'
            - 'revoked_by'
            - 'revocation_reason';

        IF v_old_core <> v_new_core THEN
            RAISE EXCEPTION 'Published semantic snapshot contents are immutable';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DO $$
DECLARE
    v_table_name TEXT;
BEGIN
    FOREACH v_table_name IN ARRAY ARRAY[
        'tenant', 'environment', 'principal', 'source_connection', 'sync_job',
        'source_watermark', 'promotion_policy', 'approval_request', 'review_task',
        'outbox_event'
    ]
    LOOP
        EXECUTE format(
            'DROP TRIGGER IF EXISTS trg_touch_updated_at ON semantic_control.%I',
            v_table_name
        );

        EXECUTE format(
            'CREATE TRIGGER trg_touch_updated_at BEFORE UPDATE ON semantic_control.%I FOR EACH ROW EXECUTE FUNCTION semantic_control.touch_updated_at()',
            v_table_name
        );
    END LOOP;

    FOREACH v_table_name IN ARRAY ARRAY[
        'canonical_asset', 'canonical_relationship', 'match_candidate',
        'data_quality_rule', 'lineage_edge', 'model_proposal'
    ]
    LOOP
        EXECUTE format(
            'DROP TRIGGER IF EXISTS trg_touch_updated_at ON semantic_silver.%I',
            v_table_name
        );

        EXECUTE format(
            'CREATE TRIGGER trg_touch_updated_at BEFORE UPDATE ON semantic_silver.%I FOR EACH ROW EXECUTE FUNCTION semantic_control.touch_updated_at()',
            v_table_name
        );
    END LOOP;

    FOREACH v_table_name IN ARRAY ARRAY[
        'raw_asset', 'raw_relationship', 'raw_lineage_event', 'raw_runtime_event',
        'ingestion_error'
    ]
    LOOP
        EXECUTE format(
            'DROP TRIGGER IF EXISTS trg_bronze_immutable ON semantic_bronze.%I',
            v_table_name
        );

        EXECUTE format(
            'CREATE TRIGGER trg_bronze_immutable BEFORE UPDATE OR DELETE ON semantic_bronze.%I FOR EACH ROW EXECUTE FUNCTION semantic_control.reject_modification()',
            v_table_name
        );
    END LOOP;

    FOREACH v_table_name IN ARRAY ARRAY[
        'certified_asset', 'certified_mapping', 'certified_quality_rule',
        'certified_lineage', 'certified_data_model'
    ]
    LOOP
        EXECUTE format(
            'DROP TRIGGER IF EXISTS trg_gold_snapshot_must_be_draft ON semantic_gold.%I',
            v_table_name
        );

        EXECUTE format(
            'CREATE TRIGGER trg_gold_snapshot_must_be_draft BEFORE INSERT OR UPDATE OR DELETE ON semantic_gold.%I FOR EACH ROW EXECUTE FUNCTION semantic_gold.ensure_snapshot_is_draft()',
            v_table_name
        );
    END LOOP;
END
$$;

DROP TRIGGER IF EXISTS trg_audit_event_immutable ON semantic_control.audit_event;
CREATE TRIGGER trg_audit_event_immutable
    BEFORE UPDATE OR DELETE ON semantic_control.audit_event
    FOR EACH ROW
    EXECUTE FUNCTION semantic_control.reject_modification();

DROP TRIGGER IF EXISTS trg_approval_decision_immutable ON semantic_control.approval_decision;
CREATE TRIGGER trg_approval_decision_immutable
    BEFORE UPDATE OR DELETE ON semantic_control.approval_decision
    FOR EACH ROW
    EXECUTE FUNCTION semantic_control.reject_modification();

DROP TRIGGER IF EXISTS trg_touch_updated_at ON semantic_gold.context_snapshot;
CREATE TRIGGER trg_touch_updated_at
    BEFORE UPDATE ON semantic_gold.context_snapshot
    FOR EACH ROW
    EXECUTE FUNCTION semantic_control.touch_updated_at();

DROP TRIGGER IF EXISTS trg_validate_snapshot_transition ON semantic_gold.context_snapshot;
CREATE TRIGGER trg_validate_snapshot_transition
    BEFORE UPDATE ON semantic_gold.context_snapshot
    FOR EACH ROW
    EXECUTE FUNCTION semantic_gold.validate_snapshot_transition();

/* ============================================================================
   12. OPERATIONS AND CERTIFIED CONTEXT VIEWS
   ========================================================================== */

CREATE OR REPLACE VIEW semantic_control.v_source_sync_health
WITH (security_invoker = true) AS
SELECT
    connection.tenant_id,
    connection.environment_id,
    connection.id AS source_connection_id,
    connection.source_system,
    connection.connection_key,
    connection.display_name,
    connection.active,
    connection.freshness_sla_seconds,
    connection.last_successful_sync_at,
    connection.last_failed_sync_at,
    CASE
        WHEN NOT connection.active THEN 'DISABLED'
        WHEN connection.last_successful_sync_at IS NULL THEN 'NEVER_SYNCHRONIZED'
        WHEN semantic_control.source_is_current(connection.tenant_id, connection.id) THEN 'CURRENT'
        ELSE 'STALE'
    END AS freshness_status,
    latest_job.id AS latest_sync_job_id,
    latest_job.status AS latest_sync_status,
    latest_job.completed_at AS latest_sync_completed_at
FROM semantic_control.source_connection connection
LEFT JOIN LATERAL (
    SELECT job.id, job.status, job.completed_at
    FROM semantic_control.sync_job job
    WHERE job.tenant_id = connection.tenant_id
      AND job.source_connection_id = connection.id
    ORDER BY job.created_at DESC
    LIMIT 1
) latest_job ON TRUE;

CREATE OR REPLACE VIEW semantic_silver.v_pending_review
WITH (security_invoker = true) AS
SELECT
    candidate.tenant_id,
    candidate.environment_id,
    candidate.id AS candidate_id,
    candidate.domain_key,
    business_asset.canonical_name AS business_term,
    business_asset.description AS business_definition,
    technical_asset.qualified_name AS technical_qualified_name,
    technical_asset.data_type,
    candidate.mapping_role,
    candidate.aggregate_score,
    candidate.authoritative_mapping_exists,
    candidate.domain_matches,
    candidate.data_type_compatible,
    candidate.classification_compatible,
    candidate.metadata_is_current,
    candidate.competing_candidate_exists,
    candidate.verification_status,
    candidate.lifecycle_status,
    candidate.review_task_id,
    candidate.created_at
FROM semantic_silver.match_candidate candidate
JOIN semantic_silver.canonical_asset business_asset
  ON business_asset.tenant_id = candidate.tenant_id
 AND business_asset.id = candidate.business_asset_id
JOIN semantic_silver.canonical_asset technical_asset
  ON technical_asset.tenant_id = candidate.tenant_id
 AND technical_asset.id = candidate.technical_asset_id
WHERE candidate.lifecycle_status IN ('CANDIDATE_IDENTIFIED', 'REVIEW_REQUIRED', 'CONFLICTED')
   OR candidate.verification_status IN ('CANDIDATE', 'AMBIGUOUS', 'REVIEW_REQUIRED', 'CONFLICTED');

CREATE OR REPLACE VIEW semantic_gold.v_current_snapshot
WITH (security_invoker = true) AS
SELECT
    snapshot.tenant_id,
    snapshot.environment_id,
    snapshot.id AS snapshot_id,
    snapshot.domain_key,
    snapshot.snapshot_key,
    snapshot.snapshot_version,
    snapshot.ontology_version,
    snapshot.policy_version,
    snapshot.knowledge_graph_uri,
    snapshot.source_watermarks,
    snapshot.content_manifest,
    snapshot.content_hash,
    snapshot.published_at,
    snapshot.published_by
FROM semantic_gold.context_snapshot snapshot
WHERE snapshot.status = 'PUBLISHED';

CREATE OR REPLACE VIEW semantic_gold.v_certified_context
WITH (security_invoker = true) AS
SELECT
    snapshot.tenant_id,
    snapshot.environment_id,
    snapshot.id AS snapshot_id,
    snapshot.snapshot_key,
    snapshot.snapshot_version,
    snapshot.domain_key,
    mapping.id AS certified_mapping_id,
    mapping.mapping_role,
    mapping.certification_method,
    mapping.certified_by,
    mapping.certified_at,
    business_asset.id AS business_asset_id,
    business_asset.canonical_name AS business_term,
    business_asset.description AS business_definition,
    business_asset.source_object_id AS collibra_asset_id,
    business_asset.is_critical_data_element,
    technical_asset.id AS technical_asset_id,
    technical_asset.qualified_name AS technical_qualified_name,
    technical_asset.catalog_name,
    technical_asset.schema_name,
    technical_asset.table_name,
    technical_asset.column_name,
    technical_asset.data_type,
    technical_asset.is_nullable,
    mapping.evidence,
    quality_rule_summary.quality_rules,
    lineage_summary.upstream_assets,
    responsibility_summary.responsibilities
FROM semantic_gold.context_snapshot snapshot
JOIN semantic_gold.certified_mapping mapping
  ON mapping.tenant_id = snapshot.tenant_id
 AND mapping.snapshot_id = snapshot.id
JOIN semantic_silver.canonical_asset business_asset
  ON business_asset.tenant_id = mapping.tenant_id
 AND business_asset.id = mapping.business_asset_id
JOIN semantic_silver.canonical_asset technical_asset
  ON technical_asset.tenant_id = mapping.tenant_id
 AND technical_asset.id = mapping.technical_asset_id
LEFT JOIN LATERAL (
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'ruleKey', rule.rule_key,
                'ruleName', rule.rule_name,
                'dimension', rule.dimension,
                'expression', rule.rule_expression,
                'severity', rule.severity,
                'violationAction', rule.violation_action
            )
            ORDER BY rule.rule_key
        ),
        '[]'::JSONB
    ) AS quality_rules
    FROM semantic_gold.certified_quality_rule rule
    WHERE rule.tenant_id = mapping.tenant_id
      AND rule.snapshot_id = snapshot.id
      AND (
            rule.technical_asset_id = mapping.technical_asset_id
         OR rule.business_asset_id = mapping.business_asset_id
      )
) quality_rule_summary ON TRUE
LEFT JOIN LATERAL (
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'assetId', upstream_asset.id,
                'qualifiedName', upstream_asset.qualified_name,
                'evidenceType', lineage.evidence_type,
                'transformation', lineage.transformation_expression
            )
            ORDER BY upstream_asset.qualified_name
        ),
        '[]'::JSONB
    ) AS upstream_assets
    FROM semantic_gold.certified_lineage lineage
    JOIN semantic_silver.canonical_asset upstream_asset
      ON upstream_asset.tenant_id = lineage.tenant_id
     AND upstream_asset.id = lineage.upstream_asset_id
    WHERE lineage.tenant_id = mapping.tenant_id
      AND lineage.snapshot_id = snapshot.id
      AND lineage.downstream_asset_id = mapping.technical_asset_id
) lineage_summary ON TRUE
LEFT JOIN LATERAL (
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'responsibilityType', responsibility.responsibility_type,
                'principal', COALESCE(principal.display_name, responsibility.external_principal_identifier)
            )
            ORDER BY responsibility.responsibility_type
        ),
        '[]'::JSONB
    ) AS responsibilities
    FROM semantic_silver.asset_responsibility responsibility
    LEFT JOIN semantic_control.principal principal
      ON principal.tenant_id = responsibility.tenant_id
     AND principal.id = responsibility.principal_id
    WHERE responsibility.tenant_id = business_asset.tenant_id
      AND responsibility.asset_id = business_asset.id
      AND responsibility.active
) responsibility_summary ON TRUE
WHERE snapshot.status = 'PUBLISHED'
  AND NOT business_asset.is_deleted
  AND NOT technical_asset.is_deleted
  AND NOT EXISTS (
        SELECT 1
        FROM semantic_gold.invalidation_event invalidation
        WHERE invalidation.tenant_id = mapping.tenant_id
          AND invalidation.snapshot_id = snapshot.id
          AND invalidation.target_type = 'CERTIFIED_MAPPING'
          AND invalidation.target_id = mapping.id
          AND invalidation.resolved_at IS NULL
  );

CREATE OR REPLACE VIEW semantic_silver.v_domain_coverage
WITH (security_invoker = true) AS
SELECT
    asset.tenant_id,
    asset.environment_id,
    asset.domain_key,
    count(*) FILTER (WHERE asset.asset_type = 'BUSINESS_TERM') AS business_terms,
    count(*) FILTER (WHERE asset.asset_type IN ('TABLE', 'VIEW', 'MATERIALIZED_VIEW')) AS datasets,
    count(*) FILTER (WHERE asset.asset_type = 'COLUMN') AS technical_columns,
    count(*) FILTER (WHERE asset.verification_status = 'VERIFIED') AS verified_assets,
    count(*) FILTER (WHERE asset.verification_status IN ('AMBIGUOUS', 'REVIEW_REQUIRED')) AS review_required_assets,
    count(*) FILTER (WHERE asset.verification_status IN ('MISSING', 'CONFLICTED', 'STALE')) AS problem_assets,
    count(*) FILTER (WHERE asset.is_critical_data_element) AS critical_data_elements
FROM semantic_silver.canonical_asset asset
WHERE NOT asset.is_deleted
GROUP BY asset.tenant_id, asset.environment_id, asset.domain_key;

CREATE OR REPLACE VIEW semantic_gold.v_snapshot_dependency_impact
WITH (security_invoker = true) AS
SELECT
    invalidation.tenant_id,
    invalidation.snapshot_id,
    snapshot.domain_key,
    snapshot.snapshot_key,
    invalidation.id AS invalidation_id,
    invalidation.target_type,
    invalidation.target_id,
    invalidation.reason_code,
    invalidation.severity,
    dependency.dependent_artifact_type,
    dependency.dependent_artifact_id,
    dependency.workflow_id,
    invalidation.invalidated_at
FROM semantic_gold.invalidation_event invalidation
JOIN semantic_gold.context_snapshot snapshot
  ON snapshot.tenant_id = invalidation.tenant_id
 AND snapshot.id = invalidation.snapshot_id
LEFT JOIN semantic_gold.snapshot_dependency dependency
  ON dependency.tenant_id = snapshot.tenant_id
 AND dependency.snapshot_id = snapshot.id
WHERE invalidation.resolved_at IS NULL;

/* ============================================================================
   13. TENANT ROW-LEVEL SECURITY
   ========================================================================== */

CREATE OR REPLACE FUNCTION semantic_control.enable_tenant_row_security(
    p_schema_name TEXT,
    p_table_name TEXT
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
    v_qualified_name TEXT;
BEGIN
    v_qualified_name := format('%I.%I', p_schema_name, p_table_name);

    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', v_qualified_name);

    EXECUTE format(
        'DROP POLICY IF EXISTS semantic_tenant_isolation ON %s',
        v_qualified_name
    );

    EXECUTE format(
        'CREATE POLICY semantic_tenant_isolation ON %s '
        || 'USING (tenant_id = semantic_control.current_tenant_id() OR semantic_control.is_platform_admin()) '
        || 'WITH CHECK (tenant_id = semantic_control.current_tenant_id() OR semantic_control.is_platform_admin())',
        v_qualified_name
    );
END;
$$;

DO $$
DECLARE
    v_table RECORD;
BEGIN
    FOR v_table IN
        SELECT table_schema, table_name
        FROM information_schema.columns
        WHERE table_schema IN (
            'semantic_control',
            'semantic_bronze',
            'semantic_silver',
            'semantic_gold'
        )
          AND column_name = 'tenant_id'
          AND table_name NOT LIKE 'v_%'
        ORDER BY table_schema, table_name
    LOOP
        PERFORM semantic_control.enable_tenant_row_security(
            v_table.table_schema,
            v_table.table_name
        );
    END LOOP;
END
$$;

ALTER TABLE semantic_control.tenant ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS semantic_tenant_registry_isolation
    ON semantic_control.tenant;

CREATE POLICY semantic_tenant_registry_isolation
    ON semantic_control.tenant
    USING (
        id = semantic_control.current_tenant_id()
        OR semantic_control.is_platform_admin()
    )
    WITH CHECK (
        id = semantic_control.current_tenant_id()
        OR semantic_control.is_platform_admin()
    );

/* ============================================================================
   14. DOCUMENTATION AND EXAMPLE OPERATIONAL QUERIES
   ========================================================================== */

COMMENT ON FUNCTION semantic_control.set_request_context(UUID, TEXT) IS
    'Sets transaction-local tenant and actor identity. Invoke from a trusted application transaction before querying tenant-protected tables.';

COMMENT ON FUNCTION semantic_control.can_auto_certify(UUID, UUID) IS
    'Returns true only when an active domain policy, fresh authoritative sources, approved business metadata, and source-backed evidence all permit automatic certification.';

COMMENT ON FUNCTION semantic_gold.promote_mapping(UUID, UUID, UUID, TEXT, UUID) IS
    'Promotes an evidence-backed Silver mapping into a DRAFT Gold snapshot, enforcing source freshness, conflict checks, and approval requirements.';

COMMENT ON FUNCTION semantic_gold.publish_snapshot(UUID, UUID, TEXT, UUID) IS
    'Publishes a non-empty, approved Gold snapshot and supersedes the previous published release for the same tenant, environment, and domain.';

COMMENT ON VIEW semantic_gold.v_certified_context IS
    'Read-side semantic contract for BRD validation, modeling, data-quality, and lineage consumers. Invalidated mappings are excluded.';

/*
   Example application transaction:

       BEGIN;
       SELECT semantic_control.set_request_context(
           '11111111-1111-1111-1111-111111111111',
           'workflow-service'
       );

       SELECT *
       FROM semantic_gold.v_certified_context
       WHERE domain_key = 'Customer 360'
         AND business_term = 'Customer Identifier';
       COMMIT;

   Example source-health query:

       SELECT source_system, connection_key, freshness_status,
              last_successful_sync_at
       FROM semantic_control.v_source_sync_health;

   Example review queue:

       SELECT business_term, technical_qualified_name, aggregate_score,
              verification_status
       FROM semantic_silver.v_pending_review
       WHERE domain_key = 'Customer 360'
       ORDER BY aggregate_score DESC NULLS LAST;

   Example certified mapping promotion:

       SELECT semantic_gold.promote_mapping(
           '<tenant-uuid>'::UUID,
           '<draft-snapshot-uuid>'::UUID,
           '<silver-candidate-uuid>'::UUID,
           'data-steward@example.com',
           '<approved-request-uuid>'::UUID
       );

   Example Gold snapshot publication:

       SELECT semantic_gold.publish_snapshot(
           '<tenant-uuid>'::UUID,
           '<draft-snapshot-uuid>'::UUID,
           'governance-publisher@example.com',
           '<approved-publication-request-uuid>'::UUID
       );

   Recommended production roles, created by a database administrator:

       CREATE ROLE semantic_platform_admin NOLOGIN;
       CREATE ROLE semantic_application LOGIN;

       GRANT USAGE ON SCHEMA semantic_control, semantic_bronze,
           semantic_silver, semantic_gold TO semantic_application;

       GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA
           semantic_control, semantic_silver TO semantic_application;

       GRANT SELECT, INSERT ON ALL TABLES IN SCHEMA
           semantic_bronze TO semantic_application;

       GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA
           semantic_gold TO semantic_application;

       REVOKE DELETE ON ALL TABLES IN SCHEMA semantic_bronze,
           semantic_gold FROM semantic_application;

       GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA semantic_control,
           semantic_gold TO semantic_application;

   Important: never grant the database-owner role, BYPASSRLS, or unrestricted
   SQL access to an end user. Tenant context must be derived from a verified
   application identity, not from browser-provided input.
*/

COMMIT;
