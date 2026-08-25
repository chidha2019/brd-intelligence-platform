/*
 * Local bootstrap identities only. Replace with tenant provisioning integrated
 * with the enterprise identity provider before deploying to shared environments.
 * This script executes as the migration owner, never as the application role.
 */

BEGIN;

INSERT INTO semantic_control.tenant (id, tenant_key, display_name, active, configuration)
VALUES (
    '11111111-1111-4111-8111-111111111111',
    'enterprise-governance',
    'Enterprise Data Governance',
    TRUE,
    '{"deploymentProfile":"development","semanticHubEnabled":true}'::JSONB
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO semantic_control.environment (
    id, tenant_id, environment_key, display_name, is_production, active
)
VALUES (
    '22222222-2222-4222-8222-222222222222',
    '11111111-1111-4111-8111-111111111111',
    'development',
    'Enterprise Development',
    FALSE,
    TRUE
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO semantic_control.principal (
    id, tenant_id, external_subject, principal_type, display_name, email, active
)
VALUES
    (
        '33333333-3333-4333-8333-333333333333',
        '11111111-1111-4111-8111-111111111111',
        'local-governance-admin',
        'USER',
        'Local Governance Administrator',
        'governance-admin@example.invalid',
        TRUE
    ),
    (
        '44444444-4444-4444-8444-444444444444',
        '11111111-1111-4111-8111-111111111111',
        'local-governance-checker',
        'USER',
        'Independent Governance Checker',
        'governance-checker@example.invalid',
        TRUE
    )
ON CONFLICT (id) DO NOTHING;

INSERT INTO semantic_control.promotion_policy (
    id, tenant_id, environment_id, domain_key, policy_key, policy_version,
    active, allow_auto_certification, require_authoritative_mapping,
    require_collibra_evidence, require_databricks_evidence,
    require_owner, require_classification, require_four_eyes,
    minimum_approvals, maximum_source_age_seconds, created_by
)
VALUES (
    '55555555-5555-4555-8555-555555555555',
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222',
    'Customer 360',
    'customer360-strict-source-evidence',
    1,
    TRUE,
    FALSE,
    TRUE,
    TRUE,
    TRUE,
    TRUE,
    FALSE,
    TRUE,
    1,
    1800,
    'bootstrap-migration'
)
ON CONFLICT (id) DO NOTHING;

COMMIT;

