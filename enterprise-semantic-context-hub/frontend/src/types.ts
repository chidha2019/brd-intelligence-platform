export type Severity = 'INFO' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type SourceSystem = 'COLLIBRA' | 'DATABRICKS' | 'OPENLINEAGE' | 'EXTERNAL_CATALOG';
export type SnapshotStatus = 'DRAFT' | 'PUBLISHED' | 'SUPERSEDED' | 'REVOKED';
export type ApprovalStatus = 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';

export interface Paginated<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface ListResponse<T> {
  items: T[];
}

export interface DashboardMetrics {
  connected_sources: number;
  bronze_records: number;
  canonical_assets: number;
  semantic_candidates: number;
  pending_reviews: number;
  pending_approvals: number;
  published_snapshots: number;
  certified_mappings: number;
  critical_findings: number;
  quality_rules: number;
  lineage_edges: number;
  model_proposals: number;
}

export interface DomainCoverage {
  tenant_id: string;
  environment_id: string;
  domain_key: string | null;
  business_terms: number;
  datasets: number;
  technical_columns: number;
  verified_assets: number;
  review_required_assets: number;
  problem_assets: number;
  critical_data_elements: number;
}

export interface SourceConnection {
  id: string;
  environment_id: string;
  source_system: SourceSystem;
  connection_key: string;
  display_name: string;
  endpoint_url: string;
  credential_secret_ref: string;
  connection_configuration: Record<string, unknown>;
  freshness_sla_seconds: number;
  freshness_status?: string;
  latest_sync_status?: string;
  active: boolean;
  last_successful_sync_at: string | null;
  last_failed_sync_at: string | null;
  created_at: string;
}

export interface SyncJob {
  id: string;
  source_connection_id: string;
  source_system: SourceSystem;
  source_name: string;
  sync_mode: string;
  status: string;
  requested_by: string;
  records_discovered: number;
  records_created: number;
  records_updated: number;
  records_failed: number;
  started_at: string | null;
  completed_at: string | null;
  error_summary: string | null;
}

export interface CanonicalAsset {
  id: string;
  environment_id: string;
  source_system: SourceSystem;
  source_object_id: string;
  asset_type: string;
  canonical_name: string;
  normalized_name: string;
  qualified_name: string | null;
  description: string | null;
  domain_key: string | null;
  catalog_name: string | null;
  schema_name: string | null;
  table_name: string | null;
  column_name: string | null;
  data_type: string | null;
  source_approval_status: string | null;
  lifecycle_status: string;
  verification_status: string;
  is_critical_data_element: boolean;
  last_seen_at: string;
}

export interface SemanticCandidate {
  id: string;
  environment_id: string;
  business_asset_id: string;
  technical_asset_id: string;
  domain_key: string;
  business_term: string;
  business_definition: string | null;
  technical_qualified_name: string;
  technical_data_type: string | null;
  mapping_role: string;
  lexical_score: number | null;
  semantic_score: number | null;
  aggregate_score: number | null;
  authoritative_mapping_exists: boolean;
  domain_matches: boolean;
  data_type_compatible: boolean;
  classification_compatible: boolean;
  metadata_is_current: boolean;
  competing_candidate_exists: boolean;
  eligible_for_auto_certification: boolean;
  verification_status: string;
  lifecycle_status: string;
  created_at: string;
  source_evidence?: Evidence[];
}

export interface Evidence {
  id: string;
  evidence_type: string;
  source_system: SourceSystem;
  source_object_id: string;
  authoritative: boolean;
  evidence_payload: Record<string, unknown>;
  observed_at: string;
}

export interface ApprovalRequest {
  id: string;
  environment_id: string;
  request_type: string;
  target_type: string;
  target_id: string;
  domain_key: string;
  status: ApprovalStatus;
  requested_by: string;
  required_approvals: number;
  approvals_received: number;
  created_at: string;
  decided_at: string | null;
}

export interface ReviewTask {
  id: string;
  domain_key: string;
  target_type: string;
  target_id: string;
  status: string;
  severity: Severity;
  title: string;
  description: string | null;
  assigned_to: string | null;
  created_by: string;
  created_at: string;
}

export interface Snapshot {
  id: string;
  environment_id: string;
  domain_key: string;
  snapshot_key: string;
  snapshot_version: number;
  status: SnapshotStatus;
  ontology_version: string;
  policy_version: string;
  source_watermarks: Record<string, string>;
  content_manifest: Record<string, number | string>;
  content_hash: string | null;
  mapping_count: number;
  created_by: string;
  published_by: string | null;
  published_at: string | null;
  created_at: string;
  mappings?: CertifiedMapping[];
}

export interface CertifiedMapping {
  id: string;
  snapshot_id: string;
  business_asset_id: string;
  technical_asset_id: string;
  business_term: string;
  technical_qualified_name: string;
  certification_method: string;
  evidence: Evidence[];
  certified_by: string;
  certified_at: string;
}

export interface CertifiedContext {
  snapshot_id: string;
  snapshot_key: string;
  snapshot_version: number;
  domain_key: string;
  certified_mapping_id: string;
  business_asset_id: string;
  business_term: string;
  business_definition: string | null;
  collibra_asset_id: string;
  is_critical_data_element: boolean;
  technical_asset_id: string;
  technical_qualified_name: string;
  catalog_name: string | null;
  schema_name: string | null;
  table_name: string | null;
  column_name: string | null;
  data_type: string | null;
  certification_method: string;
  quality_rules: Record<string, unknown>[];
  upstream_assets: Record<string, unknown>[];
  responsibilities: Record<string, unknown>[];
  evidence: Evidence[];
}

export interface QualityRule {
  id: string;
  domain_key: string;
  rule_key: string;
  rule_name: string;
  dimension: string;
  expression_language: string;
  rule_expression: string;
  severity: Severity;
  violation_action: string;
  verification_status: string;
  business_term: string | null;
  technical_qualified_name: string | null;
  created_at: string;
}

export interface DataModel {
  id: string;
  environment_id: string;
  domain_key: string;
  model_key: string;
  model_version: number;
  model_type: string;
  lifecycle_status: string;
  verification_status: string;
  ontology_version: string;
  source_snapshot_reference: string | null;
  proposed_by: string;
  entity_count: number;
  created_at: string;
  entities?: ModelEntity[];
}

export interface ModelEntity {
  id: string;
  entity_name: string;
  physical_table_name: string | null;
  verification_status: string;
  model_attributes: ModelAttribute[];
}

export interface ModelAttribute {
  id: string;
  attribute_name: string;
  physical_column_name: string | null;
  physical_data_type: string | null;
  nullable: boolean | null;
  primary_key: boolean;
  critical_data_element: boolean;
  verification_status: string;
}

export interface ObservabilityMetric {
  id: string;
  asset_id: string;
  canonical_name: string;
  qualified_name: string;
  metric_type: string;
  metric_value: number | null;
  metric_unit: string | null;
  expected_minimum: number | null;
  expected_maximum: number | null;
  metric_status: string;
  measured_at: string;
}

export interface AuditEvent {
  id: string;
  event_type: string;
  entity_type: string;
  entity_id: string | null;
  actor_id: string;
  previous_state?: Record<string, unknown> | null;
  new_state?: Record<string, unknown> | null;
  occurred_at: string;
}

export interface DashboardResponse {
  metrics: DashboardMetrics;
  domains: DomainCoverage[];
  source_health: SourceConnection[];
  recent_activity: AuditEvent[];
}

export interface BronzeEvent {
  id: string;
  source_system: SourceSystem;
  source_object_id: string;
  source_object_type: string;
  operation_type: string;
  payload_hash: string;
  ingested_at: string;
}

export interface LineageNode {
  id: string;
  name: string;
  qualified_name: string;
  asset_type: string;
}

export interface LineageEdge {
  id: string;
  upstream_asset_id: string;
  downstream_asset_id: string;
  evidence_type: string;
  verification_status: string;
  upstream_name: string;
  downstream_name: string;
  transformation_expression: string | null;
}

export interface LineageGraph {
  nodes: LineageNode[];
  edges: LineageEdge[];
}

