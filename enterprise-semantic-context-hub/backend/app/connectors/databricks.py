"""Unity Catalog REST integration for catalogs, schemas, tables, views, and columns."""

from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Any

from app.connectors.base import MetadataConnector
from app.core.errors import SourceConnectionError


class DatabricksConnector(MetadataConnector):
    source_system = "DATABRICKS"

    def __init__(self, *args, **kwargs) -> None:
        super().__init__(*args, **kwargs)
        self.discovered_tables: list[str] = []

    def authorization_headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.credential}", "Accept": "application/json"}

    async def _paginate(
        self, path: str, collection: str, *, params: dict[str, Any] | None = None
    ) -> AsyncIterator[dict[str, Any]]:
        request_params: dict[str, Any] = {"max_results": self.page_size, **(params or {})}
        for _ in range(self.max_pages):
            payload = await self.get(path, params=request_params)
            items = payload.get(collection, [])
            if not isinstance(items, list):
                raise SourceConnectionError(f"Databricks response does not contain {collection}")
            for item in items:
                if isinstance(item, dict):
                    yield item
            token = payload.get("next_page_token")
            if not token:
                break
            request_params["page_token"] = token
        else:
            raise SourceConnectionError("Databricks pagination exceeded the configured page limit")

    async def _catalog_names(self) -> AsyncIterator[str]:
        configured = self.descriptor.connection_configuration.get("catalogs", [])
        if configured:
            for catalog in configured:
                yield str(catalog)
            return
        async for catalog in self._paginate("/api/2.1/unity-catalog/catalogs", "catalogs"):
            if catalog.get("name"):
                yield str(catalog["name"])

    async def iter_assets(self) -> AsyncIterator[dict[str, Any]]:
        config = self.descriptor.connection_configuration
        included_schemas = {str(name) for name in config.get("schemas", [])}
        include_columns = config.get("include_columns", True)
        async for catalog_name in self._catalog_names():
            async for schema in self._paginate(
                "/api/2.1/unity-catalog/schemas", "schemas", params={"catalog_name": catalog_name}
            ):
                schema_name = schema.get("name")
                if not schema_name or (included_schemas and schema_name not in included_schemas):
                    continue
                async for table in self._paginate(
                    "/api/2.1/unity-catalog/tables",
                    "tables",
                    params={"catalog_name": catalog_name, "schema_name": schema_name},
                ):
                    table["_semantic_asset_type"] = "TABLE"
                    table.setdefault("catalog_name", catalog_name)
                    table.setdefault("schema_name", schema_name)
                    if table.get("full_name"):
                        self.discovered_tables.append(str(table["full_name"]))
                    yield table
                    if not include_columns:
                        continue
                    columns = table.get("columns")
                    if columns is None and table.get("full_name"):
                        detail = await self.get(
                            f"/api/2.1/unity-catalog/tables/{table['full_name']}"
                        )
                        columns = detail.get("columns", [])
                    for column in columns or []:
                        if not isinstance(column, dict):
                            continue
                        yield {
                            **column,
                            "_semantic_asset_type": "COLUMN",
                            "_table_full_name": table.get("full_name"),
                            "_table_name": table.get("name"),
                            "_catalog_name": catalog_name,
                            "_schema_name": schema_name,
                            "_semantic_domain": config.get("default_domain"),
                        }

    async def iter_lineage_events(self) -> AsyncIterator[dict[str, Any]]:
        if not self.descriptor.connection_configuration.get("include_lineage", False):
            return
        for table_name in self.discovered_tables:
            payload = await self.get(
                "/api/2.0/lineage-tracking/table-lineage",
                params={"table_name": table_name, "include_entity_lineage": "true"},
            )
            for relationship in payload.get("upstreams", []):
                if not isinstance(relationship, dict):
                    continue
                table_info = relationship.get("tableInfo") or relationship.get("table_info") or {}
                upstream = (
                    table_info.get("name")
                    or table_info.get("full_name")
                    or relationship.get("table_name")
                )
                if not upstream:
                    continue
                yield {
                    "source_qualified_name": str(upstream),
                    "target_qualified_name": table_name,
                    "lineage_level": "TABLE",
                    "source_event_id": f"{upstream}->{table_name}",
                    "source_payload": relationship,
                }
