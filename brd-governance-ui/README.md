# Aegis Governance Command Center

A polished React 19 + TypeScript governance application designed specifically for the existing Customer 360 Spring Boot, Collibra, and Databricks proof of concept.

## Start in three commands

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.

### Demo sign-in

```text
Email:    admin@datagovernance.ai
Password: Demo@123
```

The sign-in screen is intentionally a **static demonstration experience**, not production authentication. Connect your existing enterprise identity provider or centralized Spring Security/JWT service before production deployment.

## Included screens

1. **Enterprise login** — premium dark login with static demonstration credentials.
2. **Command center** — live-style metrics, quality posture, workflow stage rail, platform status, and audit activity.
3. **BRD intake** — drag-and-drop document upload with SHA-256/sealed-artifact context.
4. **Canonical studio** — business entities, attributes, source systems, source datasets, governance controls, and JSON export.
5. **Governed validation** — separately routed Collibra governance assets and Databricks physical datasets.
6. **Gap intelligence** — missing definitions, steward decisions, review prioritization, and recommendations.
7. **Human approvals** — approval/rejection actions while retaining explicit Spring Boot stage ownership.
8. **Source-to-target mapping** — governed transformations, quality controls, and CSV export.
9. **Pipeline canvas** — interactive source → bronze → silver/DQ → gold architecture.
10. **Data lineage** — business concept → physical source → transformation → quality rule → gold product.
11. **Audit trail** — actor, workflow, artifact version, and decision evidence.
12. **Connections** — demo/live mode, API base paths, development proxy configuration, and health checks.

## Demo versus live backend

The top-right environment control toggles **DEMO MODE** and **LIVE BACKEND**.

- **Demo:** every screen works immediately without starting Spring Boot or configuring Collibra credentials.
- **Live:** BRD upload and Collibra validation call the existing application contracts.

After uploading a new BRD in live mode, both business and physical assets initially appear as awaiting validation. The UI does not claim a Databricks table is verified until you connect your actual metadata-validation stage; demo verification results are never reused for a newly uploaded live artifact.

You can also change the mode and service URLs from **Connections** in the sidebar. Settings persist in browser local storage.

## Existing backend integrations

### BRD canonicalization service: port 8088

```http
POST /api/v1/brd/documents/canonicalize
Content-Type: multipart/form-data

file=<uploaded DOCX/PDF>
workflowId=<optional UUID>
```

Other supported contracts:

```http
POST /api/v1/brd/documents/sections/preview
GET  /api/v1/brd/documents/{documentId}/canonical
```

The UI preserves the existing wrapper:

```json
{
  "status": "SEALED",
  "seal": "sha256...",
  "durationMillis": 1837,
  "artifact": {
    "artifact": {
      "documentId": "...",
      "workflowId": "...",
      "artifactVersion": "CANONICAL-1.0",
      "status": "SEALED"
    }
  }
}
```

### Collibra governance validation: port 8093

```http
POST /api/v1/collibra/semantic-validations
GET  /api/v1/collibra/semantic-validations
GET  /api/v1/collibra/semantic-validations/{validationId}
GET  /api/v1/collibra/catalog/snapshot
GET  /api/v1/collibra/catalog/search?category=GLOSSARY&q=Customer
```

The live validation request includes the existing structured guardrails:

```json
{
  "workflowStage": "SEMANTIC_VALIDATION",
  "documentId": "...",
  "workflowId": "...",
  "artifactVersion": "CANONICAL-1.0",
  "artifactSeal": "...",
  "executionRules": {
    "readOnly": true,
    "createPhysicalAssets": false,
    "createBusinessTerms": false,
    "approveArtifacts": false,
    "advanceWorkflowStage": false
  },
  "canonicalBrd": {},
  "refreshSnapshot": false
}
```

### Workflow orchestration: port 7777

Approval and stage URLs are clearly isolated in `src/api.ts` because those routes may differ in your current orchestrator implementation:

```http
POST /api/v1/workflows/{workflowId}/stages/{stage}
POST /api/v1/approvals/{approvalId}/decision
```

Adjust those two adapters if your existing controllers use different mappings. No secrets are held in the frontend: Collibra OAuth credentials, Databricks tokens, and model API keys remain server-side.

## Configure local proxy targets

Copy `.env.example` to `.env.local` and update only the services you use:

```properties
VITE_DEFAULT_MODE=demo
VITE_UI_PORT=5173

VITE_BRD_PROXY_TARGET=http://localhost:8088
VITE_COLLIBRA_PROXY_TARGET=http://localhost:8093
VITE_ORCHESTRATOR_PROXY_TARGET=http://localhost:7777
```

The Vite development proxy forwards:

```text
/api/brd-service/*           → http://localhost:8088/*
/api/collibra-service/*      → http://localhost:8093/*
/api/orchestrator-service/*  → http://localhost:7777/*
```

Restart `npm run dev` after changing proxy targets. If production hosting bypasses the Vite proxy, configure your reverse proxy or Spring CORS policy accordingly.

## Production build

```bash
npm run typecheck
npm run build
npm run preview
```

The deployment-ready static application is produced in `dist/`.

## Design and implementation notes

- React 19 functional components and hooks.
- TypeScript with strict type-checking.
- Vite development/build tooling and multi-service reverse proxies.
- Lucide React icon components.
- Custom SVG charts, interactive pipeline canvas, animated lineage connectors, reusable panels, badges, metrics, tabs, tables, and approval controls.
- No unnecessary component-framework dependency; straightforward styling and a small install footprint.
- Static authentication is for demonstration only.
- Workflow transitions and mutating operations remain owned by the Spring Boot orchestrator.
- Collibra validation and Databricks physical metadata are represented separately.
