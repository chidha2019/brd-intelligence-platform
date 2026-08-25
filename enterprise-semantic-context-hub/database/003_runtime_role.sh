#!/usr/bin/env sh
set -eu

: "${POSTGRES_USER:?Database migration owner is required}"
: "${POSTGRES_DB:?Target database name is required}"
: "${SEMANTIC_APP_PASSWORD:?Separate non-owner application password is required}"

psql \
  -v ON_ERROR_STOP=1 \
  -v semantic_app_password="$SEMANTIC_APP_PASSWORD" \
  --username "$POSTGRES_USER" \
  --dbname "$POSTGRES_DB" <<'SQL'
SELECT format('CREATE ROLE semantic_application LOGIN PASSWORD %L', :'semantic_app_password')
WHERE NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = 'semantic_application'
) \gexec

SELECT format('ALTER ROLE semantic_application PASSWORD %L', :'semantic_app_password') \gexec

SELECT format('GRANT CONNECT ON DATABASE %I TO semantic_application', current_database()) \gexec

GRANT USAGE ON SCHEMA
    semantic_control,
    semantic_bronze,
    semantic_silver,
    semantic_gold
TO semantic_application;

GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA
    semantic_control,
    semantic_silver,
    semantic_gold
TO semantic_application;

GRANT SELECT, INSERT ON ALL TABLES IN SCHEMA
    semantic_bronze
TO semantic_application;

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA
    semantic_control,
    semantic_silver,
    semantic_gold
TO semantic_application;

REVOKE DELETE ON ALL TABLES IN SCHEMA
    semantic_bronze,
    semantic_gold
FROM semantic_application;

ALTER DEFAULT PRIVILEGES IN SCHEMA semantic_control, semantic_silver, semantic_gold
    GRANT SELECT, INSERT, UPDATE ON TABLES TO semantic_application;

ALTER DEFAULT PRIVILEGES IN SCHEMA semantic_bronze
    GRANT SELECT, INSERT ON TABLES TO semantic_application;
SQL
