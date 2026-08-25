"""Prometheus instrumentation for requests, ingestion, approvals, and certification."""

from prometheus_client import Counter, Histogram

HTTP_REQUESTS = Counter(
    "semantic_hub_http_requests_total",
    "HTTP requests processed by the semantic hub",
    ["method", "route", "status"],
)
HTTP_DURATION = Histogram(
    "semantic_hub_http_request_duration_seconds",
    "HTTP request duration",
    ["method", "route"],
)
SOURCE_SYNC_JOBS = Counter(
    "semantic_hub_source_sync_jobs_total",
    "Source synchronization jobs by source type and terminal status",
    ["source", "status"],
)
ASSETS_INGESTED = Counter(
    "semantic_hub_assets_ingested_total",
    "Authoritative metadata assets written to Bronze and Silver",
    ["source", "asset_type"],
)
CANDIDATES_DISCOVERED = Counter(
    "semantic_hub_candidates_discovered_total",
    "Potential business-to-technical semantic mappings",
    ["domain"],
)
SNAPSHOTS_PUBLISHED = Counter(
    "semantic_hub_snapshots_published_total",
    "Approved certified semantic snapshots published",
    ["domain"],
)

