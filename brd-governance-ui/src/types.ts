export type Screen =
  | 'overview'
  | 'intake'
  | 'canonical'
  | 'validation'
  | 'gaps'
  | 'sttm'
  | 'approvals'
  | 'pipeline'
  | 'lineage'
  | 'audit'
  | 'settings'

export type AppMode = 'demo' | 'live'
export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'purple'

export interface BusinessAttribute {
  attributeId?: string
  name: string
  entityName?: string
  dataType?: string
  criticality?: string
  classification?: string
}

export interface BusinessEntity {
  entityId?: string
  name: string
  description?: string
  attributes: BusinessAttribute[]
}

export interface SourceSystem {
  systemId?: string
  name: string
  description?: string
}

export interface SourceDataset {
  datasetId?: string
  catalog?: string
  schema?: string
  table?: string
  qualifiedName: string
  sourceSystem?: string
  businessMeaning?: string
}

export interface BusinessTerm {
  candidateId?: string
  name: string
  conceptType?: string
  relatedEntity?: string
  glossaryStatus?: string
}

export interface GovernanceRule {
  ruleId?: string
  title: string
  description?: string
  relatedEntity?: string
  relatedAttribute?: string
  ruleType?: string
  severity?: string
}

export interface CanonicalArtifact {
  artifact: {
    documentId: string
    workflowId: string
    artifactType?: string
    schemaVersion?: string
    artifactVersion: string
    status: string
    createdAt?: string
  }
  document?: {
    title?: string
    project?: string
    businessUnit?: string
    version?: string
    filename?: string
    businessOwner?: string
  }
  sections?: Array<{ sectionId: string; title: string }>
  businessObjectives?: Array<{ objectiveId?: string; description: string }>
  businessEntities: BusinessEntity[]
  businessTermCandidates: BusinessTerm[]
  sourceSystems: SourceSystem[]
  sourceDatasets: SourceDataset[]
  businessRequirements?: Array<{ requirementId?: string; title: string; description?: string }>
  businessRules: GovernanceRule[]
  dataQualityRules: GovernanceRule[]
  validation?: { valid: boolean; errors?: string[]; warnings?: string[] }
  [key: string]: unknown
}

export interface CanonicalizationResult {
  status: string
  seal: string
  durationMillis: number
  artifact: CanonicalArtifact
  reused?: boolean
}

export interface ValidationFinding {
  id: string
  asset: string
  matchedAssetName?: string
  category: string
  platform: 'Collibra' | 'Databricks'
  status: 'VALIDATED' | 'MISSING' | 'REVIEW' | 'UNAPPROVED'
  confidence: number
  detail: string
  owner?: string
}

export interface Approval {
  id: string
  artifact: string
  stage: string
  requestedBy: string
  assignedTo: string
  age: string
  risk: 'Low' | 'Medium' | 'High'
  status: 'Pending' | 'Approved' | 'Rejected'
}

export interface MappingRow {
  id: string
  source: string
  target: string
  transformation: string
  rule: string
  status: 'Resolved' | 'Review'
}

export interface Activity {
  id: string
  action: string
  description: string
  actor: string
  time: string
  tone: Tone
}

export interface AppSettings {
  mode: AppMode
  brdApiBase: string
  collibraApiBase: string
  orchestratorApiBase: string
}

export interface BrdWorkflowSummary {
  documentId: string
  workflowId: string
  fileName: string
  documentTitle: string
  status: string
  hasCanonical: boolean
  hasValidation: boolean
  hasSttm: boolean
  hasLineage?: boolean
  approvedBy?: string
  approvedAt?: string
  createdAt?: string
  updatedAt?: string
}

export type LineageLayer = 'business' | 'glossary' | 'physical' | 'transform' | 'quality' | 'product'
export type LineageGrain = 'concept' | 'table' | 'column'

export interface LineageNode {
  id: string
  layer: LineageLayer
  grain: LineageGrain | string
  label: string
  qualifiedName: string
  status: string
  owner: string
  evidence: Record<string, unknown>
}

export interface LineageEdge {
  id: string
  from: string
  to: string
  kind: string
  mappingId?: string | null
  confidence?: number | null
  grain: LineageGrain | string
  source: string
}

export interface LineageSummary {
  nodeCount: number
  edgeCount: number
  columnEdges: number
  tableEdges: number
  missingNodes: number
  brokenEdges: number
}

export interface LineageNarrative {
  nodeId: string
  title: string
  detail: string
}

export interface LineagePath {
  nodeIds: string[]
  score: number
  label: string
}

export interface LineageGraph {
  documentId: string
  workflowId: string
  status: string
  generatedAt: string
  unityCatalogOverlay: boolean
  nodes: LineageNode[]
  edges: LineageEdge[]
  summary: LineageSummary
  narratives: LineageNarrative[]
  rankedPaths: LineagePath[]
}

export interface PipelineGridColumn {
  field: string
  headerName: string
  type: string
}

export interface PipelineGridResponse {
  qualifiedTable: string
  totalRows: number
  columns: PipelineGridColumn[]
  rows: Record<string, unknown>[]
}

export interface PipelineDeployment {
  status: string
  pipelineId: string
  updateId: string
  targetTable?: string
  generatedPySpark?: string
  sourceScript?: string
}

export interface PipelineDryRunStatus {
  pipelineId: string
  updateId: string
  state: string
  isValid: boolean
  errorMessage?: string
  diagnostics?: string[]
}

export interface PipelineRunState {
  pipelineId: string
  updateId: string
  targetTable: string
  state: string
  deployedAt?: string
}
