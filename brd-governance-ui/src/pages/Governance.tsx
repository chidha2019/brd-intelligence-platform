import { useMemo, useState } from 'react'
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock3,
  Database,
  Filter,
  LoaderCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserRoundCheck,
  X,
} from 'lucide-react'
import type { Approval, CanonicalizationResult, Screen, ValidationFinding } from '../types'
import { Badge, Button, Donut, EmptyState, MetricCard, PageHeader, Panel, Progress, statusTone } from '../components/UI'

export function Validation({
  canonical,
  findings,
  validating,
  generatingSttm = false,
  workflowStatus = '',
  hasPersistedSttm = false,
  onValidate,
  onGenerateSttm,
  navigate,
}: {
  canonical: CanonicalizationResult
  findings: ValidationFinding[]
  validating: boolean
  generatingSttm?: boolean
  workflowStatus?: string
  hasPersistedSttm?: boolean
  onValidate: () => void
  onGenerateSttm?: () => void
  navigate: (screen: Screen) => void
}) {
  const [filter, setFilter] = useState<'ALL' | 'COLLIBRA' | 'DATABRICKS' | 'ATTENTION'>('ALL')
  const [query, setQuery] = useState('')
  const collibra = findings.filter((finding) => finding.platform === 'Collibra')
  const databricks = findings.filter((finding) => finding.platform === 'Databricks')
  const collibraPassed = collibra.filter((finding) => finding.status === 'VALIDATED').length
  const databricksPassed = databricks.filter((finding) => finding.status === 'VALIDATED').length
  const validationDone = workflowStatus.includes('VALIDATION') || workflowStatus.includes('STTM') || workflowStatus.includes('APPROVED')
  const canGenerateSttm = Boolean(onGenerateSttm) && (validationDone || findings.some((finding) => finding.status !== 'REVIEW' || finding.confidence > 0))
  const visible = useMemo(() => findings.filter((finding) => {
    if (filter === 'COLLIBRA' && finding.platform !== 'Collibra') return false
    if (filter === 'DATABRICKS' && finding.platform !== 'Databricks') return false
    if (filter === 'ATTENTION' && finding.status === 'VALIDATED') return false
    return !query || `${finding.asset} ${finding.matchedAssetName || ''} ${finding.category}`.toLowerCase().includes(query.toLowerCase())
  }), [filter, findings, query])
  const catalog = canonical.artifact.sourceDatasets[0]?.catalog || '—'
  const schema = canonical.artifact.sourceDatasets[0]?.schema || '—'
  const datasetCount = Math.max(databricks.length, canonical.artifact.sourceDatasets.length)
  const verifiedCount = databricksPassed
  const emptyDescription = filter === 'DATABRICKS'
    ? 'No Databricks physical-table findings were returned. Re-run live validation after confirming source datasets exist in the canonical BRD.'
    : findings.length === 0
      ? 'No validation results yet. Click Run live validation to query Collibra and Databricks.'
      : 'No rows match the current filter or search.'

  return (
    <div className="page-stack"><PageHeader eyebrow="GOVERNANCE / VALIDATION" title="Governed asset validation" description="Verify business assets in Collibra and physical datasets in Databricks using the sealed BRD documentId." action={<><Button variant="secondary" onClick={() => navigate('gaps')}><ShieldAlert size={16} /> Review gaps</Button>{canGenerateSttm && onGenerateSttm ? <Button variant="secondary" onClick={onGenerateSttm} disabled={generatingSttm}>{generatingSttm ? <LoaderCircle size={16} className="spin" /> : <Sparkles size={16} />}{generatingSttm ? (hasPersistedSttm ? 'Regenerating STTM…' : 'Generating STTM…') : (hasPersistedSttm ? 'Regenerate STTM' : 'Generate STTM')}</Button> : null}<Button onClick={onValidate} disabled={validating || !canonical.artifact.artifact.documentId}>{validating ? <LoaderCircle size={16} className="spin" /> : <RefreshCw size={16} />}{validating ? 'Validating assets…' : 'Run live validation'}</Button></>} />

      {workflowStatus ? <Panel className="validation-platform-card"><div className="platform-card-top"><strong>Workflow status</strong><Badge tone="info">{workflowStatus}</Badge></div><div className="platform-card-body"><span>Document ID</span><code>{canonical.artifact.artifact.documentId || '—'}</code></div></Panel> : null}

      <div className="validation-platforms"><Panel className="validation-platform-card"><div className="platform-card-top"><div className="platform-brand"><div className="platform-logo collibra-logo"><ShieldCheck size={23} /></div><div><strong>Collibra</strong><span>Business governance catalog</span></div></div><Badge tone="success">CONNECTED</Badge></div><div className="platform-card-body"><Donut value={Math.round((collibraPassed / Math.max(collibra.length, 1)) * 100)} label="Governed" /><div className="platform-counts"><div><span>Assets validated</span><strong>{collibraPassed} / {collibra.length}</strong></div><div><span>Glossary candidates</span><strong>{canonical.artifact.businessTermCandidates.length}</strong></div><div><span>Quality controls</span><strong>{canonical.artifact.dataQualityRules.length}</strong></div></div></div></Panel>

      <Panel className="validation-platform-card"><div className="platform-card-top"><div className="platform-brand"><div className="platform-logo databricks-logo"><Database size={23} /></div><div><strong>Databricks</strong><span>Unity Catalog metadata</span></div></div><Badge tone={databricks.length > 0 ? 'success' : 'warning'}>{databricks.length > 0 ? 'CONNECTED' : 'NO FINDINGS'}</Badge></div><div className="platform-card-body"><Donut value={Math.round((verifiedCount / Math.max(datasetCount, 1)) * 100)} label="Verified" color="#748dff" /><div className="platform-counts"><div><span>Physical datasets</span><strong>{verifiedCount} / {datasetCount}</strong></div><div><span>Catalog</span><strong>{catalog}</strong></div><div><span>Schema</span><strong>{schema}</strong></div></div></div></Panel></div>

      <Panel title="Validation findings" subtitle="Every result is backed by a platform-specific tool execution" action={<span className="result-count">{visible.length} results</span>}><div className="finding-toolbar"><div className="filter-pills">{([['ALL', 'All assets'], ['COLLIBRA', 'Collibra'], ['DATABRICKS', 'Databricks'], ['ATTENTION', 'Needs attention']] as const).map(([value, label]) => <button type="button" key={value} className={filter === value ? 'active' : ''} onClick={() => setFilter(value)}>{label}</button>)}</div><div className="table-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search assets" /></div></div><div className="data-table-scroll"><table className="data-table"><thead><tr><th>ASSET / DATASET</th><th>MATCHED ASSET NAME</th><th>MATCHED ASSET TYPE</th><th>PLATFORM</th><th>CONFIDENCE</th><th>STATUS</th></tr></thead><tbody>{visible.map((finding) => <tr key={finding.id}><td><strong>{finding.asset}</strong><span className="table-detail">{finding.detail}</span></td><td>{finding.matchedAssetName || '—'}</td><td>{finding.category}</td><td><span className={`platform-tag ${finding.platform.toLowerCase()}`}>{finding.platform}</span></td><td><div className="confidence-meter"><Progress value={Math.round(finding.confidence * 100)} tone={finding.confidence >= 0.9 ? 'success' : 'warning'} /><strong>{Math.round(finding.confidence * 100)}%</strong></div></td><td><Badge tone={statusTone(finding.status)}>{finding.status}</Badge></td></tr>)}</tbody></table>{visible.length === 0 && <EmptyState title="No matching validation results" description={emptyDescription} />}</div></Panel>
    </div>
  )
}

export function Gaps({ findings, navigate }: { findings: ValidationFinding[]; navigate: (screen: Screen) => void }) {
  const gaps = findings.filter((finding) => finding.status !== 'VALIDATED')
  const missing = gaps.filter((finding) => finding.status === 'MISSING')
  const review = gaps.filter((finding) => finding.status === 'REVIEW' || finding.status === 'UNAPPROVED')

  return (
    <div className="page-stack"><PageHeader eyebrow="GOVERNANCE / GAP INTELLIGENCE" title="Governance gap intelligence" description="Identify missing definitions, unapproved controls, and stewardship decisions before engineering begins." action={<Button onClick={() => navigate('approvals')}><UserRoundCheck size={16} /> Open steward approvals</Button>} />

      <div className="metrics-grid"><MetricCard label="Total findings" value={gaps.length} change="-37%" icon={<ShieldAlert size={19} />} tone="warning" footnote="Across all governance categories" /><MetricCard label="Missing definitions" value={missing.length} change="3 concepts" icon={<Filter size={19} />} tone="danger" footnote="No governed asset located" /><MetricCard label="Steward decisions" value={review.length} change="2 pending" icon={<UserRoundCheck size={19} />} tone="purple" footnote="Potential or draft matches" /><MetricCard label="Technical blockers" value="0" change="100%" icon={<Database size={19} />} tone="success" footnote="All Databricks tables confirmed" /></div>

      <div className="gap-layout"><Panel title="Prioritized remediation queue" subtitle="Sorted by governance impact and publishing risk"><div className="gap-list">{gaps.map((gap, index) => <article className="gap-card" key={gap.id}><div className={`gap-priority ${index < 2 ? 'critical' : 'moderate'}`}><span>{index < 2 ? 'P1' : 'P2'}</span></div><div className="gap-content"><div><strong>{gap.asset}</strong><Badge tone={statusTone(gap.status)}>{gap.status}</Badge></div><p>{gap.detail}</p><div className="gap-meta"><span>{gap.category}</span><span>Owner: {gap.owner || 'Data Steward'}</span><span>Platform: {gap.platform}</span></div></div><Button variant="ghost" onClick={() => navigate('approvals')}>Assign <ArrowRight size={15} /></Button></article>)}</div></Panel>

      <div className="insights-column"><Panel title="Recommended next steps" subtitle="Deterministic actions based on the current evidence"><div className="recommendation-list"><div><span>01</span><p>Register missing business terms in the approved Collibra glossary domain.</p></div><div><span>02</span><p>Route draft data-quality controls to the designated governance steward.</p></div><div><span>03</span><p>Preserve unresolved mappings until an authorized approval is recorded.</p></div><div><span>04</span><p>Re-run validation after remediation; do not automatically advance stages.</p></div></div></Panel><Panel title="Impact analysis"><div className="impact-box"><Badge tone="warning">MODERATE RELEASE RISK</Badge><h3>Gold publication should remain gated</h3><p>Technical ingestion may proceed only when your orchestrator authorizes the current stage.</p><Progress value={78} tone="warning" label="Release readiness" /></div></Panel></div></div>
    </div>
  )
}

export function Approvals({ approvals, onDecision }: { approvals: Approval[]; onDecision: (id: string, decision: 'Approved' | 'Rejected') => void }) {
  const pending = approvals.filter((approval) => approval.status === 'Pending').length

  return (
    <div className="page-stack"><PageHeader eyebrow="GOVERNANCE / HUMAN APPROVALS" title="Human decision center" description="Keep workflow transitions, approval evidence, and publishing authority under Spring Boot control." action={<Badge tone="warning">{pending} DECISIONS PENDING</Badge>} />

      <div className="approval-principles"><div><ShieldCheck size={21} /><strong>Explicit approvals</strong><span>No agent can self-approve</span></div><div><FingerprintMark /><strong>Immutable evidence</strong><span>Actor, artifact, version, and time</span></div><div><GitGuard /><strong>Stage-controlled</strong><span>Orchestrator owns transitions</span></div></div>

      <Panel title="Approval queue" subtitle="Artifacts requiring review by an authorized steward or architecture owner"><div className="approval-list">{approvals.map((approval) => <article className="approval-card" key={approval.id}><div className="approval-main"><div className={`approval-icon ${approval.status === 'Approved' ? 'approved' : 'pending'}`}>{approval.status === 'Approved' ? <CheckCircle2 size={21} /> : <Clock3 size={21} />}</div><div><div className="approval-title"><strong>{approval.artifact}</strong><Badge tone={statusTone(approval.status)}>{approval.status.toUpperCase()}</Badge><Badge tone={approval.risk === 'High' ? 'danger' : approval.risk === 'Medium' ? 'warning' : 'info'}>{approval.risk.toUpperCase()} RISK</Badge></div><span>{approval.stage} · Requested by {approval.requestedBy} · {approval.age}</span></div></div><div className="approval-owner"><span>ASSIGNED TO</span><strong>{approval.assignedTo}</strong></div>{approval.status === 'Pending' ? <div className="approval-actions"><Button variant="secondary" onClick={() => onDecision(approval.id, 'Rejected')}><X size={15} /> Reject</Button><Button onClick={() => onDecision(approval.id, 'Approved')}><Check size={15} /> Approve</Button></div> : <Badge tone={statusTone(approval.status)}>{approval.status.toUpperCase()}</Badge>}</article>)}</div></Panel>

      <Panel className="approval-evidence"><div><Sparkles size={18} /><div><strong>Approval evidence is structured and tamper-aware</strong><span>Free-text approval statements are never treated as authorization. Workflow advancement remains explicitly controlled.</span></div></div><code>approvalContext.artifactVersion + reviewerId + decisionAt</code></Panel>
    </div>
  )
}

function FingerprintMark() { return <ShieldCheck size={21} /> }
function GitGuard() { return <Database size={21} /> }
