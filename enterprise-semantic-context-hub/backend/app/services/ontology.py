"""RDF/SHACL governance validation persisted as deterministic source-backed findings."""

from __future__ import annotations

import logging
from pathlib import Path
from uuid import UUID

from pyshacl import validate
from rdflib import RDF, Graph, Literal, Namespace, URIRef
from rdflib.namespace import SH, XSD

from app.core.context import Principal
from app.core.database import Database
from app.core.errors import NotFoundError

logger = logging.getLogger(__name__)
SEM = Namespace("https://enterprise.example.invalid/ontology/semantic-hub#")
SHAPES_PATH = Path(__file__).resolve().parent.parent / "ontology" / "shapes.ttl"


class OntologyValidationService:
    def __init__(self, database: Database) -> None:
        self.database = database

    async def validate_asset(self, principal: Principal, asset_id: UUID) -> dict:
        async with self.database.transaction(principal) as connection:
            asset = await connection.fetchrow(
                """
                SELECT * FROM semantic_silver.canonical_asset
                WHERE tenant_id = $1 AND id = $2 AND NOT is_deleted
                """,
                principal.tenant_id,
                asset_id,
            )
            if asset is None:
                raise NotFoundError(f"Canonical asset {asset_id} does not exist")
            graph = self._asset_graph(asset)
            conforms, report_graph, _ = validate(
                data_graph=graph,
                shacl_graph=str(SHAPES_PATH),
                data_graph_format="turtle",
                shacl_graph_format="turtle",
                inference="rdfs",
                abort_on_first=False,
                allow_infos=False,
                allow_warnings=False,
            )
            findings = []
            for result in report_graph.subjects(RDF.type, SH.ValidationResult):
                message = str(report_graph.value(result, SH.resultMessage) or "SHACL constraint failed")
                path = report_graph.value(result, SH.resultPath)
                findings.append({"message": message, "property": str(path) if path else None})
            await connection.execute(
                """
                UPDATE semantic_silver.validation_finding
                SET status = 'RESOLVED', resolved_at = clock_timestamp(), resolved_by = $3
                WHERE tenant_id = $1 AND asset_id = $2
                  AND finding_category = 'ONTOLOGY_SHACL'
                  AND status IN ('OPEN', 'ACKNOWLEDGED')
                """,
                principal.tenant_id,
                asset_id,
                principal.actor_id,
            )
            for finding in findings:
                await connection.execute(
                    """
                    INSERT INTO semantic_silver.validation_finding (
                        tenant_id, environment_id, asset_id, finding_code,
                        finding_category, severity, message, details
                    ) VALUES (
                        $1, $2, $3, 'SHACL_CONSTRAINT_VIOLATION',
                        'ONTOLOGY_SHACL', 'HIGH', $4, $5::jsonb
                    )
                    """,
                    principal.tenant_id,
                    asset["environment_id"],
                    asset_id,
                    finding["message"],
                    finding,
                )
            await connection.execute(
                """
                UPDATE semantic_silver.canonical_asset
                SET verification_status = CASE WHEN $3 THEN 'VERIFIED' ELSE 'REVIEW_REQUIRED' END
                        ::semantic_control.verification_status,
                    lifecycle_status = CASE WHEN $3 THEN 'VALIDATED' ELSE 'REVIEW_REQUIRED' END
                        ::semantic_control.lifecycle_status
                WHERE tenant_id = $1 AND id = $2
                """,
                principal.tenant_id,
                asset_id,
                conforms,
            )
        logger.info("SHACL governance validation completed asset=%s conforms=%s", asset_id, conforms)
        return {"asset_id": str(asset_id), "conforms": conforms, "findings": findings}

    def _asset_graph(self, asset) -> Graph:
        graph = Graph()
        graph.bind("sem", SEM)
        subject = URIRef(f"urn:enterprise:semantic-asset:{asset['id']}")
        asset_type = asset["asset_type"]
        if asset_type == "BUSINESS_TERM":
            graph.add((subject, RDF.type, SEM.BusinessTerm))
        elif asset_type == "COLUMN":
            graph.add((subject, RDF.type, SEM.TechnicalColumn))
        elif asset_type in {"TABLE", "VIEW", "MATERIALIZED_VIEW"}:
            graph.add((subject, RDF.type, SEM.TechnicalDataset))
        else:
            graph.add((subject, RDF.type, SEM.GovernedAsset))
        for property_name, value in (
            ("canonicalName", asset["canonical_name"]),
            ("governanceDomain", asset["domain_key"]),
            ("qualifiedName", asset["qualified_name"]),
            ("dataType", asset["data_type"]),
            (
                "sourceApprovalStatus",
                str(asset["source_approval_status"]).upper() if asset["source_approval_status"] else None,
            ),
        ):
            if value:
                graph.add((subject, SEM[property_name], Literal(str(value), datatype=XSD.string)))
        return graph

