"""Source-specific normalization into the enterprise canonical asset vocabulary."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any

from app.domain.matching import normalize_name

COLLIBRA_TYPE_MAP = {
    "business term": "BUSINESS_TERM",
    "business asset": "BUSINESS_TERM",
    "data element": "BUSINESS_TERM",
    "critical data element": "BUSINESS_TERM",
    "data product": "DATA_PRODUCT",
    "data domain": "BUSINESS_DOMAIN",
    "domain": "BUSINESS_DOMAIN",
    "community": "COMMUNITY",
    "policy": "POLICY",
    "data quality rule": "DATA_QUALITY_RULE",
    "table": "TABLE",
    "column": "COLUMN",
}


@dataclass(slots=True)
class CanonicalAsset:
    source_system: str
    source_object_id: str
    source_object_type: str
    asset_type: str
    canonical_name: str
    normalized_name: str
    qualified_name: str | None
    description: str | None
    domain_key: str | None
    catalog_name: str | None = None
    schema_name: str | None = None
    table_name: str | None = None
    column_name: str | None = None
    data_type: str | None = None
    is_nullable: bool | None = None
    source_approval_status: str | None = None
    is_critical_data_element: bool = False
    attributes: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _nested_name(value: Any) -> str | None:
    if isinstance(value, dict):
        return value.get("name") or value.get("displayName")
    return str(value) if value else None


def normalize_collibra_asset(payload: dict[str, Any], default_domain: str | None) -> CanonicalAsset:
    asset_type_name = _nested_name(payload.get("type")) or payload.get("typeName") or "other"
    domain = _nested_name(payload.get("domain")) or default_domain
    status = _nested_name(payload.get("status"))
    name = payload.get("displayName") or payload.get("name") or payload.get("id")
    if not name or not payload.get("id"):
        raise ValueError("Collibra assets require both id and name/displayName")
    mapped_type = COLLIBRA_TYPE_MAP.get(asset_type_name.lower(), "OTHER")
    attributes = payload.get("attributes") or {}
    return CanonicalAsset(
        source_system="COLLIBRA",
        source_object_id=str(payload["id"]),
        source_object_type=asset_type_name,
        asset_type=mapped_type,
        canonical_name=str(name),
        normalized_name=normalize_name(str(name)),
        qualified_name=payload.get("fullName") or str(name),
        description=payload.get("description") or payload.get("definition"),
        domain_key=domain,
        source_approval_status=status,
        is_critical_data_element="critical" in asset_type_name.lower(),
        attributes=attributes if isinstance(attributes, dict) else {"sourceAttributes": attributes},
    )


def normalize_databricks_asset(payload: dict[str, Any], default_domain: str | None) -> CanonicalAsset:
    asset_type = str(payload.get("_semantic_asset_type") or "TABLE").upper()
    name = payload.get("name") or payload.get("full_name")
    identifier = payload.get("table_id") or payload.get("id") or payload.get("full_name")
    if asset_type == "COLUMN":
        table_name = payload.get("_table_full_name")
        identifier = f"{table_name}.{payload.get('name')}"
    if not name or not identifier:
        raise ValueError("Databricks assets require a name and stable identifier")
    full_name = payload.get("full_name") or identifier
    if asset_type == "COLUMN":
        full_name = identifier
    table_type = str(payload.get("table_type", "")).upper()
    if asset_type == "TABLE" and table_type in {"VIEW", "MATERIALIZED_VIEW"}:
        asset_type = table_type
    properties = payload.get("properties") or {}
    domain = properties.get("governance.domain") or payload.get("_semantic_domain") or default_domain
    return CanonicalAsset(
        source_system="DATABRICKS",
        source_object_id=str(identifier),
        source_object_type=asset_type,
        asset_type=asset_type,
        canonical_name=str(name),
        normalized_name=normalize_name(str(name)),
        qualified_name=str(full_name),
        description=payload.get("comment"),
        domain_key=domain,
        catalog_name=payload.get("catalog_name") or payload.get("_catalog_name"),
        schema_name=payload.get("schema_name") or payload.get("_schema_name"),
        table_name=payload.get("_table_name") or (str(name) if asset_type != "COLUMN" else None),
        column_name=str(name) if asset_type == "COLUMN" else None,
        data_type=payload.get("type_text") or payload.get("type_name") or payload.get("data_type"),
        is_nullable=payload.get("nullable"),
        source_approval_status="APPROVED",
        attributes={
            "tableType": payload.get("table_type"),
            "dataSourceFormat": payload.get("data_source_format"),
            "owner": payload.get("owner"),
            "position": payload.get("position"),
        },
    )

