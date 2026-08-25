# Enterprise Semantic Context Hub

Production-oriented semantic governance application for creating an evidence-backed,
tenant-isolated context layer across **Collibra**, **Databricks Unity Catalog**, and
BRD-driven enterprise data-engineering workflows.

The application does not allow an LLM similarity score to become enterprise truth.
Business metadata and technical metadata are independently collected, normalized,
reviewed, approved, versioned, and published as immutable semantic releases.

## Architecture

```mermaid
flowchart TD
    UI["React governance console"] --> API["FastAPI semantic control plane"]
    BRD["Spring Boot BRD orchestration"] --> API
    API --> AUTH["JWT / JWKS authorization"]
    API --> QUEUE["Celery durable task queue"]
    QUEUE --> WORKER["Python ingestion workers"]
    WORKER --> COL["Collibra REST 2.0"]
    WORKER --> UC["Databricks Unity Catalog"]
    WORKER --> BRONZE["Bronze immutable evidence"]
    BRONZE --> SILVER["Silver canonical semantics"]
    SILVER --> REVIEW["Stewardship and maker-checker"]
    REVIEW --> GOLD["Gold certified snapshots"]
    GOLD --> MODEL["Data modeling and BRD validation"]
    API --> AUDIT["PostgreSQL audit and Prometheus"]
```

### Components

| Component | Technology | Responsibility |
| --- | --- | --- |
| Governance console | React 19, TypeScript, Vite, TanStack Query | Fifteen operational screens and approval workflows |
| Semantic API | Python 3.11+, FastAPI, Pydantic v2 | Authenticated orchestration and semantic serving |
| Metadata database | PostgreSQL 15+, pgvector, pgcrypto, pg_trgm | Bronze, Silver, Gold, approvals, audit, and tenant RLS |
| Durable execution | Celery 5 + Redis | Persistent source synchronization jobs |
| Collibra connector | httpx + Collibra REST 2.0 | Approved business assets and source relationships |
| Databricks connector | httpx + Unity Catalog REST | Physical catalogs, schemas, tables, views, and columns |
| Authentication | RS256/ES256 JWT + JWKS | Tenant claims, issuer/audience validation, and RBAC |
| Ontology validation | RDFLib + pySHACL | Deterministic business-term and technical-asset governance rules |
| Optional semantic vectors | Ollama BGE-M3 + pgvector HNSW | 1,024-dimensional candidate ranking; never independent certification |
| Observability | Prometheus + structured JSON logs | API timings, source synchronization, certifications |
| Static UI serving | Unprivileged Nginx | Hardened React delivery and same-origin API proxy |

## Repository layout

```text
enterprise-semantic-context-hub/
├── backend/
│   ├── app/
│   │   ├── api/routes/           # Source, asset, approval, snapshot, and reporting APIs
│   │   ├── connectors/           # Collibra, Unity Catalog, and external secret resolution
│   │   ├── core/                 # JWT security, RLS transactions, config, logging, metrics
│   │   ├── domain/               # Canonical normalization, deterministic scoring, integrity
│   │   ├── repositories/         # Parameterized tenant-aware PostgreSQL repositories
│   │   ├── services/             # Synchronization, semantic resolution, and Gold-only modeling
│   │   └── workers/              # Durable Celery execution
│   └── tests/                    # Executable semantic integrity and matching unit tests
├── frontend/
│   └── src/
│       ├── components/           # Enterprise shell and reusable governance components
│       ├── lib/                  # Typed API client, query hooks, and formatting helpers
│       └── pages/                # Fifteen connected enterprise governance screens
├── database/
│   ├── 001_schema.sql            # Full production-oriented 45-table semantic hub schema
│   ├── 002_bootstrap.sql         # Local tenant, environment, governance principals, policy
│   └── 003_runtime_role.sh       # Separate non-owner RLS-enforced application database role
├── infra/prometheus.yml
├── docker-compose.yml
├── .env.example
└── Makefile
```

## Quick start with Docker

Prerequisites: Docker Engine and Docker Compose.

1. Extract the ZIP and enter the repository directory.

2. Create your local configuration.

   macOS or Linux:

   ```bash
   cp .env.example .env
   ```

   Windows PowerShell:

   ```powershell
   Copy-Item .env.example .env
   ```

3. Edit `.env` and provide two different strong local values:

   ```dotenv
   POSTGRES_PASSWORD=your-local-database-owner-password
   SEMANTIC_APP_PASSWORD=your-separate-local-application-password
   ```

   The migration owner creates extensions and schemas. The FastAPI service and
   Celery worker connect as the separate non-owner `semantic_application` role,
   ensuring PostgreSQL row-level tenant policies are actually enforced.

4. Start the full stack:

   ```bash
   docker compose up --build
   ```

5. Open the application:

   - Governance UI: `http://localhost:5173`
   - Python API documentation: `http://localhost:8098/docs`
   - API readiness: `http://localhost:8098/api/v1/health/ready`
   - Prometheus-compatible metrics: `http://localhost:8098/metrics`

6. Optional Prometheus server:

   ```bash
   docker compose --profile observability up --build
   ```

   Prometheus is available at `http://localhost:9090`.

## Local development without Docker

Docker is convenient but not required. You need PostgreSQL 15+ with `pgcrypto`,
`pg_trgm`, and `pgvector`, Python 3.11+, and Node.js 20+. Redis is required only
when `SYNC_EXECUTOR=celery`.

### Install the PostgreSQL schema

```bash
createdb semantic_context_hub
psql -v ON_ERROR_STOP=1 -d semantic_context_hub -f database/001_schema.sql
psql -v ON_ERROR_STOP=1 -d semantic_context_hub -f database/002_bootstrap.sql
```

For local development, create a separate non-owner PostgreSQL application role
equivalent to the grants in `database/003_runtime_role.sh`. Never point the API
at the migration-owner or database-superuser role in production.

### Start the Python service

```bash
cd backend
python -m venv .venv
```

macOS or Linux:

```bash
source .venv/bin/activate
pip install -e '.[dev]'
export DATABASE_URL='postgresql://semantic_application:<application-password>@localhost:5432/semantic_context_hub'
export AUTH_MODE=dev
export SYNC_EXECUTOR=background
uvicorn app.main:app --reload --port 8098
```

Windows PowerShell:

```powershell
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
$env:DATABASE_URL="postgresql://semantic_application:<application-password>@localhost:5432/semantic_context_hub"
$env:AUTH_MODE="dev"
$env:SYNC_EXECUTOR="background"
uvicorn app.main:app --reload --port 8098
```

### Start the React console

Open another terminal:

```bash
cd frontend
npm install
npm run dev
```

The Vite server proxies `/api` to `http://localhost:8098`.

### Start a durable worker separately

```bash
export SYNC_EXECUTOR=celery
export CELERY_BROKER_URL='redis://localhost:6379/0'
export CELERY_RESULT_BACKEND='redis://localhost:6379/1'
celery --app app.workers.celery_app:celery_app worker \
  --loglevel=INFO --queues=semantic_sync --concurrency=2
```

## Connect Collibra and Databricks securely

Provide credentials only through runtime environment variables, mounted secret
files, or an external Vault instance. Do not commit source credentials, store
them in `.env.example`, or paste them into connection configuration JSON.

PowerShell example:

```powershell
$env:COLLIBRA_API_TOKEN="<retrieve-from-enterprise-secret-manager>"
$env:DATABRICKS_TOKEN="<retrieve-from-enterprise-secret-manager>"
docker compose up --build
```

In **Source connections**, register:

| Field | Collibra example | Databricks example |
| --- | --- | --- |
| System | `COLLIBRA` | `DATABRICKS` |
| Connection key | `collibra-enterprise` | `databricks-customer360` |
| Endpoint URL | `https://your-company.collibra.com` | `https://your-workspace.cloud.databricks.com` |
| Credential reference | `env://COLLIBRA_API_TOKEN` | `env://DATABRICKS_TOKEN` |
| Domain | `Customer 360` | `Customer 360` |
| Catalog scope | Not applicable | `customer360_demo` |

Collibra basic authentication is also available by setting connection
configuration `authentication: basic` and placing `username:password` in the
externally managed referenced secret. The application never stores that value.

Supported secret-reference formats:

```text
env://COLLIBRA_API_TOKEN
file:///run/secrets/databricks_token
vault://secret/data/governance/databricks#token
```

## End-to-end governed workflow

1. Register Collibra and Databricks with the same governed business domain.
2. Start source synchronization from the **Source connections** screen.
   Databricks connections can optionally collect observed table lineage when the
   configured service principal has Unity Catalog lineage API permissions.
3. Celery persists each synchronization request and executes it in an isolated worker.
4. Source-native assets enter append-only **Bronze** tables with SHA-256 integrity.
5. Assets are normalized into versioned **Silver** canonical metadata.
6. Open **Semantic resolution**, select the domain, and discover candidates.
7. Review each candidate's Collibra evidence, Databricks evidence, freshness,
   domain compatibility, datatype compatibility, and competing mappings.
8. Create a mapping approval request as the maker.
9. In **Platform settings**, switch to `local-governance-checker` for local
   development; in production this identity comes from a different signed JWT.
10. Approve the request in **Approvals**. PostgreSQL rejects self-approval.
11. Switch back to the release operator, create a draft **Gold snapshot**, and
    promote the independently approved semantic mapping.
12. Request an additional snapshot-publication approval and have an independent
    checker approve it.
13. Publish the snapshot. The database enforces immutability, freshness,
    evidence requirements, release uniqueness, and audit emission.
14. Read the certified contract through **Context explorer** or `GET /api/v1/context`.
15. Create a conceptual, logical, or physical model and generate entities only
    from the published Gold contract.

## API endpoint map

| Capability | Endpoint |
| --- | --- |
| Liveness and readiness | `GET /api/v1/health/live`, `GET /api/v1/health/ready` |
| Governance dashboard | `GET /api/v1/dashboard` |
| Source registration | `GET/POST /api/v1/sources` |
| Source mutation | `GET/PATCH /api/v1/sources/{source_id}` |
| Start synchronization | `POST /api/v1/sources/{source_id}/synchronize` |
| Synchronization history | `GET /api/v1/sources/jobs` |
| Bronze evidence | `GET /api/v1/bronze/events` |
| Canonical asset catalog | `GET /api/v1/assets`, `GET /api/v1/assets/{asset_id}` |
| RDF/SHACL validation | `POST /api/v1/assets/{asset_id}/validate` |
| Generate semantic embedding | `POST /api/v1/assets/{asset_id}/embedding` |
| Reindex governed domain | `POST /api/v1/assets/embeddings/reindex` |
| Semantic candidates | `GET /api/v1/candidates`, `GET /api/v1/candidates/{id}` |
| Discover mappings | `POST /api/v1/candidates/discover` |
| Review tasks | `GET/POST /api/v1/reviews`, `PATCH /api/v1/reviews/{id}` |
| Approval requests | `GET/POST /api/v1/approvals` |
| Independent decisions | `POST /api/v1/approvals/{id}/decision` |
| Gold snapshots | `GET/POST /api/v1/snapshots`, `GET /api/v1/snapshots/{id}` |
| Promote approved mapping | `POST /api/v1/snapshots/{id}/mappings` |
| Publish Gold release | `POST /api/v1/snapshots/{id}/publish` |
| Invalidate mapping | `POST /api/v1/certified-mappings/{id}/invalidate` |
| Certified context | `GET /api/v1/context` |
| Lineage graph | `GET /api/v1/lineage` |
| Data-quality rules | `GET/POST /api/v1/quality/rules` |
| Model proposals | `GET/POST /api/v1/models`, `GET /api/v1/models/{id}` |
| Generate certified model | `POST /api/v1/models/{id}/generate` |
| Runtime observability | `GET/POST /api/v1/observability/metrics` |
| Governance audit | `GET /api/v1/audit` |
| Event stream | `GET /api/v1/events` |
| Prometheus metrics | `GET /metrics` |

## Spring Boot BRD orchestrator integration

Your existing Spring Boot service continues to own BRD document persistence,
workflow state, stage transitions, human approvals, and artifact versioning.
The semantic hub acts as an independently governed context system.

Recommended interaction:

1. Spring Boot extracts the canonical BRD JSON using the NuExtract service.
2. BRD validation calls `GET /api/v1/context?q=<business-term>&domain_key=<domain>`.
3. The response supplies approved Collibra semantics, exact Databricks physical
   assets, certified quality rules, ownership, lineage, and snapshot identity.
4. Spring Boot preserves `snapshot_id`, `snapshot_version`, and
   `certified_mapping_id` on generated STTM and model artifacts.
5. If no certified context exists, Spring Boot creates or links a governance
   review rather than fabricating a mapping.
6. Data-model generation can call `POST /api/v1/models/{id}/generate` after the
   relevant Gold snapshot is approved and published.

Example service-to-service request:

```http
GET /api/v1/context?q=Customer%20Identifier&domain_key=Customer%20360 HTTP/1.1
Authorization: Bearer <enterprise-signed-service-jwt>
X-Request-ID: <workflow-correlation-id>
```

## Optional local BGE-M3 semantic vectors

The hub supports a local Ollama embedding model for candidate discovery. Vector
similarity influences ranking only; it never bypasses source evidence, domain
compatibility, SHACL validation, maker-checker approval, or Gold publication.

```bash
ollama pull bge-m3
```

Enable the optional local provider:

```dotenv
EMBEDDING_PROVIDER=ollama
EMBEDDING_BASE_URL=http://host.docker.internal:11434
EMBEDDING_MODEL=bge-m3
```

Open **Canonical catalog**, select an asset, then use **Index semantic vector**.
Use **Validate SHACL ontology** to evaluate authoritative business-term and
technical-column constraints. Violations are persisted as blocking Silver
findings instead of being silently accepted.

## Production authentication

Set the following environment variables in staging and production:

```dotenv
APP_ENV=production
AUTH_MODE=jwt
SYNC_EXECUTOR=celery
JWT_ISSUER=https://identity.example.invalid/realms/enterprise
JWT_AUDIENCE=enterprise-semantic-hub
JWT_JWKS_URI=https://identity.example.invalid/realms/enterprise/protocol/openid-connect/certs
JWT_TENANT_CLAIM=tenant_id
JWT_ROLES_CLAIM=roles
```

The Python service refuses to start in staging or production with development
header authentication. Production also requires the durable Celery executor.
JWT claims must include `sub`, `iat`, `exp`, a valid tenant UUID, and authorized
roles. Accepted signature algorithms default to RS256 and ES256.

Supported governance roles include `SOURCE_ADMIN`, `DATA_STEWARD`, `DATA_OWNER`,
`DATA_ARCHITECT`, `SECURITY_REVIEWER`, `DQ_ANALYST`, `LINEAGE_ANALYST`,
`SEMANTIC_READER`, `SEMANTIC_PUBLISHER`, and `WORKFLOW_SERVICE`.

## Production hardening checklist

- Use a managed PostgreSQL instance with encrypted backups, recovery testing,
  database TLS, and a strictly separate migration-owner role.
- Use managed Redis with TLS, authentication, persistence, restricted network
  access, and worker monitoring.
- Obtain Collibra and Databricks credentials from a supported enterprise secret
  manager; never store raw credentials in source control or connection JSON.
- Replace bootstrap development tenants and principals with provisioned
  enterprise tenants synchronized to the identity platform.
- Configure a real issuer/JWKS endpoint, approved CORS origins, and
  environment-specific governance roles.
- Run API and worker containers under separate service accounts and define
  CPU/memory requests, readiness probes, and horizontal scaling policies.
- Send JSON logs and Prometheus metrics to your OpenTelemetry Collector,
  OpenObserve, Grafana, or existing security/observability stack.
- Add contract and integration tests against representative Collibra tenants,
  Databricks workspaces, PostgreSQL, and enterprise JWT issuers before go-live.
- Treat automatic certification as opt-in; require owner, classification, and
  authoritative relation evidence according to your governance policies.
- Maintain a documented retention, archival, and partitioning policy for
  immutable Bronze evidence and governance audit records.

## Tests

```bash
cd backend
python -m unittest discover -s tests -v
python -m compileall -q app tests
```

Tests cover canonical JSON integrity, nested credential detection, source
normalization, deterministic semantic scoring, datatype compatibility, and
domain safety. No real Collibra or Databricks credentials are required.
