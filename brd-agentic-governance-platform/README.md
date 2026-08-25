# Customer 360 Deterministic BRD Canonicalization Agent

An enterprise-oriented **Java 21 / Spring Boot 3** service that converts a structured BRD into a versioned, evidence-backed canonical JSON artifact. No Python, NuExtract, Ollama, LLM, Docker, or pre-created physical target assets are required.

## Architectural boundary

```text
Word / PDF / text BRD
  -> format-aware document reader
  -> section parser preserving paragraph, heading, and Word table order
  -> deterministic, per-section extractors
  -> canonical artifact assembler
  -> evidence / identifier / completeness validation
  -> SEALED or QUARANTINED artifact
  -> read-only Collibra semantic validation handoff
  -> read-only Databricks source metadata validation handoff
  -> your existing gap analysis / approval / STTM workflow
```

Spring Boot remains responsible for workflow state, authorization, HITL approvals, artifact versioning, persistence, audit, and stage transitions. This package does **not** automatically advance a workflow, create Collibra assets, generate physical targets, or execute pipelines.

## Included extraction

- Document title, identifier, version, owner, date, platform scope, and SHA-256 source fingerprint.
- Ordered document sections, source provenance, exact evidence quotes, and paragraph/table row locators.
- Business objectives and in-scope/out-of-scope items.
- Seven source systems and eleven observed Databricks source datasets in the supplied BRD.
- Logical business entities and explicitly documented business attributes.
- Functional requirements (`FR-*`), business rules (`BR-*`), data-quality rules (`DQ-*`), security requirements (`SEC-*`), nonfunctional requirements (`NFR-*`), and acceptance criteria (`AC-*`).
- Unvalidated Collibra business-term search candidates.
- Governance requirements, open steward decisions, and approval responsibilities.
- Versioned JSON Schema, validation report, artifact SHA-256 seal, and read-only next-stage payloads.

Reports and success metrics are intentionally excluded. An attribute is **not** designated a CDE without explicit evidence. Missing physical column names, datatypes, classifications, severity, source precedence, and glossary approval remain absent/null; they are never invented.

## Requirements

- Java 21.
- Maven 3.9+.
- Initial Maven dependency download access.

## Run

```bash
mvn clean test
mvn spring-boot:run
```

The API runs at `http://localhost:8088`. Health:

```text
GET /actuator/health
```

## Canonicalize the included Word BRD

macOS / Linux:

```bash
curl -X POST 'http://localhost:8088/api/v1/brd/documents/canonicalize' \
  -F 'file=@samples/Customer360_Business_Requirements_Document.docx' \
  -F 'workflowId=11111111-1111-1111-1111-111111111111'
```

Windows PowerShell:

```powershell
curl.exe -X POST "http://localhost:8088/api/v1/brd/documents/canonicalize" `
  -F "file=@samples/Customer360_Business_Requirements_Document.docx" `
  -F "workflowId=11111111-1111-1111-1111-111111111111"
```

The response contains:

```json
{
  "status": "SEALED",
  "seal": "sha256-of-deterministically-serialized-canonical-json",
  "durationMillis": 12,
  "artifact": {
    "artifact": {
      "documentId": "generated-uuid",
      "workflowId": "11111111-1111-1111-1111-111111111111",
      "artifactType": "BRD_CANONICAL_SPECIFICATION",
      "schemaVersion": "1.0.0",
      "artifactVersion": "CANONICAL-1.0",
      "status": "SEALED"
    },
    "sourceSystems": [],
    "sourceDatasets": [],
    "businessEntities": [],
    "businessRequirements": [],
    "businessRules": [],
    "dataQualityRules": []
  }
}
```

The abbreviated arrays above demonstrate the response shape; the actual sample response includes extracted content.

## Preview document sections without canonicalization

```bash
curl -X POST 'http://localhost:8088/api/v1/brd/documents/sections/preview' \
  -F 'file=@samples/Customer360_Business_Requirements_Document.docx'
```

## Retrieve the canonical artifact

```bash
curl http://localhost:8088/api/v1/brd/documents/DOCUMENT_ID/canonical
```

## Collibra semantic validation handoff

```bash
curl http://localhost:8088/api/v1/brd/documents/DOCUMENT_ID/semantic-validation-request
```

Returns business-term candidates, source systems, business rules, data-quality rules, governance requirements, artifact identity/seal, and explicit read-only execution controls.

## Databricks source metadata validation handoff

```bash
curl http://localhost:8088/api/v1/brd/documents/DOCUMENT_ID/metadata-validation-request
```

Returns only observed source datasets and logical business entities. It does not assert source columns that do not appear in the BRD, and it never creates target tables.

## JSON Schema

```bash
curl http://localhost:8088/api/v1/brd/schema
```

The same contract is included in `schema/canonical-brd.schema.json`.

## Bruno collection

In Bruno, choose **Open Collection**, select the included `bruno/` folder, and select the **Local** environment. Run requests in numeric order. Request 04 stores the returned `documentId` in the environment for requests 05–07. If your Bruno version does not resolve the preconfigured relative upload path, select the included Word document manually in the request's multipart file field.

## Expected results for the supplied Customer 360 BRD

| Extracted content | Expected count |
| --- | ---: |
| Top-level BRD sections | 17, plus document information |
| Source systems | 7 |
| Observed Databricks source datasets | 11 |
| Logical business entities | 8 |
| Functional requirements | 8 |
| Business rules | 10 |
| Data-quality rules | 12 |
| Security requirements | 4 |
| Nonfunctional requirements | 6 |
| Acceptance criteria | 9 |
| Open decisions | 7 |
| Approval roles | 5 |

## Accuracy and security boundaries

- Word DOCX is the highest-fidelity input because Apache POI preserves headings, list markers, and table cells. PDF and text are best-effort: unstructured PDF tables do not preserve DOCX-equivalent cell fidelity.
- Every extracted item has a source section, original quote, document locator, and extraction method. Evidence must be found in the original document before sealing.
- Required collections and duplicate requirement/rule IDs are validated. Failures are persisted as `QUARANTINED` and are blocked from semantic/metadata handoff.
- Upload size, document character count, section count, table row count, file signatures, UTF-8 decoding, and supported extensions are bounded or validated.
- JSON sealing uses deterministic property ordering and SHA-256.
- The included persistence adapter is intentionally in-memory. Integrate your existing PostgreSQL/JPA repository, Spring Security/JWT authorization, audit sink, and workflow-stage controls before production deployment.
- No model prompt, inference service, model weights, token, Docker image, or external runtime is involved.

## Project layout

```text
src/main/java/com/de/governance/brd/
  api/          upload, section preview, schema, artifact/handoff APIs
  audit/        structured extraction audit
  canonical/    canonical model, assembler, evidence validator
  config/       validated application configuration
  error/        stable application error codes
  extractor/    dedicated deterministic section/table/rule extractors
  model/        parsed document, section, and block models
  parser/       DOCX, PDF, and UTF-8 text readers + section parser
  persistence/  replaceable repository boundary and demo adapter
  service/      orchestration, SHA-256 sealing, read-only handoffs
schema/         canonical JSON Schema
samples/        real Customer 360 Word BRD, canonical JSON, Bruno collection
src/test/       real-document integration and component tests
```
