"""Optional local BGE-M3 embeddings; vector similarity can rank but never certify assets."""

from __future__ import annotations

import hashlib
import logging
from uuid import UUID

import httpx

from app.core.config import Settings
from app.core.context import Principal
from app.core.database import Database
from app.core.errors import NotFoundError, PolicyViolationError, SourceConnectionError

logger = logging.getLogger(__name__)


class SemanticEmbeddingService:
    def __init__(self, database: Database, settings: Settings) -> None:
        self.database = database
        self.settings = settings

    async def embed_asset(self, principal: Principal, asset_id: UUID) -> dict:
        if self.settings.embedding_provider != "ollama":
            raise PolicyViolationError(
                "Semantic embeddings are disabled; set EMBEDDING_PROVIDER=ollama to enable BGE-M3"
            )
        async with self.database.transaction(principal) as connection:
            asset = await connection.fetchrow(
                """
                SELECT id, canonical_name, description, domain_key, qualified_name,
                       asset_type, data_type
                FROM semantic_silver.canonical_asset
                WHERE tenant_id = $1 AND id = $2 AND NOT is_deleted
                """,
                principal.tenant_id,
                asset_id,
            )
        if asset is None:
            raise NotFoundError(f"Canonical asset {asset_id} does not exist")
        source_text = "\n".join(
            f"{label}: {value}"
            for label, value in (
                ("Name", asset["canonical_name"]),
                ("Definition", asset["description"]),
                ("Domain", asset["domain_key"]),
                ("Qualified asset", asset["qualified_name"]),
                ("Asset type", asset["asset_type"]),
                ("Physical datatype", asset["data_type"]),
            )
            if value
        )
        vector = await self._ollama_embedding(source_text)
        source_hash = hashlib.sha256(source_text.encode("utf-8")).hexdigest()
        vector_literal = "[" + ",".join(format(value, ".10g") for value in vector) + "]"
        async with self.database.transaction(principal) as connection:
            embedding_id = await connection.fetchval(
                """
                INSERT INTO semantic_silver.asset_embedding (
                    tenant_id, asset_id, embedding_model, embedding_model_version,
                    embedding, source_text_hash
                ) VALUES ($1, $2, $3, $4, $5::vector, $6)
                ON CONFLICT (tenant_id, asset_id, embedding_model, embedding_model_version)
                DO UPDATE SET embedding = EXCLUDED.embedding,
                              source_text_hash = EXCLUDED.source_text_hash,
                              created_at = clock_timestamp()
                RETURNING id
                """,
                principal.tenant_id,
                asset_id,
                self.settings.embedding_model,
                self.settings.embedding_model_version,
                vector_literal,
                source_hash,
            )
        logger.info("Semantic vector indexed asset=%s model=%s", asset_id, self.settings.embedding_model)
        return {
            "asset_id": str(asset_id),
            "embedding_id": str(embedding_id),
            "model": self.settings.embedding_model,
            "dimensions": len(vector),
            "source_text_hash": source_hash,
        }

    async def reindex_domain(self, principal: Principal, environment_id: UUID, domain_key: str) -> dict:
        async with self.database.transaction(principal) as connection:
            asset_ids = await connection.fetch(
                """
                SELECT id FROM semantic_silver.canonical_asset
                WHERE tenant_id = $1 AND environment_id = $2 AND domain_key = $3
                  AND NOT is_deleted
                ORDER BY asset_type, canonical_name
                """,
                principal.tenant_id,
                environment_id,
                domain_key,
            )
        indexed = 0
        for row in asset_ids:
            await self.embed_asset(principal, row["id"])
            indexed += 1
        return {"domain_key": domain_key, "indexed_assets": indexed, "model": self.settings.embedding_model}

    async def _ollama_embedding(self, text: str) -> list[float]:
        url = self.settings.embedding_base_url.rstrip("/") + "/api/embed"
        try:
            async with httpx.AsyncClient(timeout=60.0) as client:
                response = await client.post(
                    url, json={"model": self.settings.embedding_model, "input": text}
                )
                response.raise_for_status()
                body = response.json()
        except httpx.HTTPError as exc:
            raise SourceConnectionError(
                "Local embedding provider is unavailable; verify Ollama and the BGE-M3 model"
            ) from exc
        embeddings = body.get("embeddings", [])
        if not embeddings or not isinstance(embeddings[0], list):
            raise SourceConnectionError("Embedding provider returned an invalid vector response")
        vector = embeddings[0]
        if len(vector) != self.settings.embedding_dimensions:
            raise PolicyViolationError(
                "Embedding dimensions do not match the PostgreSQL pgvector schema",
                details={"expected": self.settings.embedding_dimensions, "received": len(vector)},
            )
        return [float(value) for value in vector]

