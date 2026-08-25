import { useMemo, useState } from 'react'
import {
  Activity,
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock3,
  Database,
  FileCheck2,
  FileText,
  GitBranch,
  Layers3,
  LoaderCircle,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  Upload,
} from 'lucide-react'
import { chartSeries, liveWorkflowStages, workflowStages } from '../mock'
import type { Activity as ActivityItem, AppMode, BrdWorkflowSummary, CanonicalizationResult, Screen, ValidationFinding } from '../types'
import { Badge, Button, Donut, EmptyState, MetricCard, Panel, Progress } from '../components/UI'

function CoverageChart() {
  const max = 80
  const x = (index: number) => 44 + index * 73
  const y = (value: number) => 220 - (value / max) * 178
  const makePath = (field: 'governed' | 'technical') =>
    chartSeries.map((entry, index) => `${index === 0 ? 'M' : 'L'}${x(index)},${y(entry[field])}`).join(' ')

  return (
    <div className="chart-wrap">
      <svg className="coverage-chart" viewBox="0 0 540 252" preserveAspectRatio="none" role="img" aria-label="Governed and technical asset coverage over the last seven days">
        <defs><linearGradient id="coverageGradient" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#42d5bf" stopOpacity=".22" /><stop offset="100%" stopColor="#42d5bf" stopOpacity="0" /></linearGradient></defs>
        {[20, 40, 60, 80].map((tick) => <g key={tick}><line x1="40" x2="500" y1={y(tick)} y2={y(tick)} stroke="#243044" strokeDasharray="4 6" /><text x="10" y={y(tick) + 4} fill="#74849d" fontSize="11">{tick}</text></g>)}
        <path d={`${makePath('governed')} L${x(6)},220 L${x(0)},220 Z`} fill="url(#coverageGradient)" />
        <path d={makePath('technical')} fill="none" stroke="#7087ff" strokeWidth="3" strokeLinecap="round" />
        <path d={makePath('governed')} fill="none" stroke="#42d5bf" strokeWidth="3" strokeLinecap="round" />
        {chartSeries.map((entry, index) => <g key={entry.day}><circle cx={x(index)} cy={y(entry.governed)} r="4" fill="#111923" stroke="#42d5bf" strokeWidth="2" /><circle cx={x(index)} cy={y(entry.technical)} r="4" fill="#111923" stroke="#7087ff" strokeWidth="2" /><text x={x(index)} y="245" textAnchor="middle" fill="#74849d" fontSize="11">{entry.day}</text></g>)}
      </svg>
      <div className="chart-legend"><span><i className="legend-teal" /> Governed assets</span><span><i className="legend-indigo" /> Technical assets</span></div>
    </div>
  )
}

const platformIcons = [Database, ShieldCheck, Bot, GitBranch]

function timeGreeting() {
  const hour = new Date().getHours()
  if (hour >= 5 && hour < 12) return 'Good morning'
  if (hour >= 12 && hour < 17) return 'Good afternoon'
  return 'Good evening'
}

function statusTone(status: string): 'success' | 'info' | 'warning' | 'danger' | 'neutral' {
  if (status.includes('STTM_GENERATED') || status.includes('APPROVED')) return 'success'
  if (status.includes('FAILED') || status.includes('QUARANTINED')) return 'danger'
  if (status.includes('RUNNING')) return 'warning'
  if (status.includes('VALIDATION') || status.includes('CANONICAL')) return 'info'
  return 'neutral'
}

function stageProgress(status: string) {
  if (status.includes('STTM_GENERATED')) return 100
  if (status.includes('STTM')) return 85
  if (status.includes('APPROVED')) return 70
  if (status.includes('VALIDATION_COMPLETED')) return 55
  if (status.includes('VALIDATION')) return 40
  if (status.includes('CANONICAL') || status.includes('QUARANTINED')) return 25
  return 10
}

function nextActionLabel(status: string) {
  if (status.includes('STTM')) return 'Open STTM'
  if (status.includes('VALIDATION') || status.includes('APPROVED')) return 'Open validation'
  return 'Open canonical'
}

function formatWhen(value?: string) {
  if (!value) return '—'
  try {
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
  } catch {
    return value
  }
}

const demoBrds: BrdWorkflowSummary[] = [
  {
    documentId: 'demo-customer360',
    workflowId: 'demo-wf-1',
    fileName: 'Customer360_Business_Requirements_Document.docx',
    documentTitle: 'Customer 360 Data Integration',
    status: 'STTM_GENERATED',
    hasCanonical: true,
    hasValidation: true,
    hasSttm: true,
    hasLineage: true,
    approvedBy: 'Marcus Chen',
    updatedAt: new Date().toISOString(),
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
  },
  {
    documentId: 'demo-payments',
    workflowId: 'demo-wf-2',
    fileName: 'Payments_Ledger_BRD.docx',
    documentTitle: 'Payments Ledger Modernization',
    status: 'VALIDATION_COMPLETED',
    hasCanonical: true,
    hasValidation: true,
    hasSttm: false,
    updatedAt: new Date(Date.now() - 3600000 * 5).toISOString(),
    createdAt: new Date(Date.now() - 86400000).toISOString(),
  },
]

export function Overview({
  mode,
  user,
  canonical,
  findings,
  activity,
  selectedDocumentId,
  brds,
  loadingBrds,
  selectingBrd,
  onRefreshBrds,
  onSelectBrd,
  navigate,
}: {
  mode: AppMode
  user: string
  canonical: CanonicalizationResult
  findings: ValidationFinding[]
  activity: ActivityItem[]
  selectedDocumentId?: string
  brds: BrdWorkflowSummary[]
  loadingBrds: boolean
  selectingBrd: boolean
  onRefreshBrds: () => void
  onSelectBrd: (documentId: string) => void
  navigate: (screen: Screen) => void
}) {
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'CANONICAL' | 'VALIDATION' | 'STTM'>('ALL')
  const validated = findings.filter((finding) => finding.status === 'VALIDATED').length
  const gaps = findings.filter((finding) => finding.status !== 'VALIDATED').length
  const attributes = canonical.artifact.businessEntities.reduce((count, entity) => count + entity.attributes.length, 0)
  const hasSealedArtifact = canonical.status === 'SEALED' && Boolean(canonical.seal)
  const isDemo = mode === 'demo'
  const stages = isDemo ? workflowStages : liveWorkflowStages
  const trustScore = isDemo ? 92 : findings.length === 0 ? 0 : Math.round((validated / Math.max(findings.length, 1)) * 100)
  const catalog = isDemo ? demoBrds : brds
  const greeting = user?.trim() ? user.split(/\s+/)[0] : 'there'

  const visibleBrds = useMemo(() => catalog.filter((item) => {
    const status = String(item.status || '')
    if (statusFilter === 'CANONICAL' && !status.includes('CANONICAL') && !status.includes('QUARANTINED')) return false
    if (statusFilter === 'VALIDATION' && !status.includes('VALIDATION') && !status.includes('APPROVED')) return false
    if (statusFilter === 'STTM' && !status.includes('STTM')) return false
    const haystack = `${item.documentTitle} ${item.fileName} ${item.status}`.toLowerCase()
    return !query || haystack.includes(query.toLowerCase())
  }), [catalog, query, statusFilter])

  const sealedCount = catalog.filter((item) => item.hasCanonical).length
  const validatedCount = catalog.filter((item) => item.hasValidation).length
  const sttmCount = catalog.filter((item) => item.hasSttm).length

  return (
    <div className="page-stack overview-page">
      <section className="hero-banner">
        <div className="hero-copy">
          <div className="hero-eyebrow"><Sparkles size={15} /> GOVERNANCE COMMAND CENTER</div>
          <h1>{timeGreeting()}, {greeting} <span>✦</span></h1>
          <p>
            {isDemo
              ? <>Your Customer 360 program is <strong>92% governance-ready</strong>. Select a BRD below to resume the demo flow.</>
              : catalog.length > 0
                ? <>You have <strong>{catalog.length} stored BRDs</strong>. Select one to resume canonical, validation, or STTM.</>
                : <>Your backend on <strong>port 8088</strong> is connected. Upload a BRD to start a live governance workflow.</>}
          </p>
          <div className="hero-actions">
            <Button onClick={() => navigate(hasSealedArtifact ? 'canonical' : 'intake')}><Play size={16} /> {hasSealedArtifact ? 'Continue active BRD' : 'Upload BRD'}</Button>
            <Button variant="secondary" onClick={() => navigate('intake')}>New upload <ArrowRight size={15} /></Button>
          </div>
        </div>
        <div className="hero-pulse">
          <div className="pulse-orbit"><div className="pulse-center"><ShieldCheck size={34} /><strong>{trustScore}</strong><span>TRUST SCORE</span></div></div>
          <div className="hero-pulse-label"><i /> {isDemo || hasSealedArtifact ? 'System healthy' : catalog.length > 0 ? `${catalog.length} BRDs ready` : 'Awaiting artifact'}</div>
        </div>
      </section>

      <Panel
        title="BRD library"
        subtitle={isDemo ? 'Demo workflows you can open instantly' : 'Persisted BRDs from Postgres — select one to restore the full flow'}
        action={
          <div className="brd-library-actions">
            <div className="table-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search BRDs" /></div>
            {!isDemo ? <button type="button" className="inline-action" onClick={onRefreshBrds} disabled={loadingBrds}>{loadingBrds ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} />} Refresh</button> : null}
            <Button variant="secondary" onClick={() => navigate('intake')}><Upload size={15} /> Upload</Button>
          </div>
        }
        className="brd-library-panel"
      >
        <div className="brd-library-stats">
          <div><strong>{catalog.length}</strong><span>Total BRDs</span></div>
          <div><strong>{sealedCount}</strong><span>Canonical ready</span></div>
          <div><strong>{validatedCount}</strong><span>Validated</span></div>
          <div><strong>{sttmCount}</strong><span>STTM ready</span></div>
        </div>

        <div className="filter-pills brd-filter-pills">
          {([
            ['ALL', 'All'],
            ['CANONICAL', 'Canonical'],
            ['VALIDATION', 'Validation'],
            ['STTM', 'STTM'],
          ] as const).map(([value, label]) => (
            <button type="button" key={value} className={statusFilter === value ? 'active' : ''} onClick={() => setStatusFilter(value)}>{label}</button>
          ))}
        </div>

        {loadingBrds && !isDemo ? (
          <div className="brd-loading"><LoaderCircle size={22} className="spin" /><span>Loading stored BRDs…</span></div>
        ) : visibleBrds.length === 0 ? (
          <EmptyState title="No BRDs found" description={isDemo ? 'Demo catalog is empty.' : 'Upload a BRD to create the first workflow, or clear search filters.'} />
        ) : (
          <div className="brd-gallery">
            {visibleBrds.map((item, index) => {
              const progress = stageProgress(String(item.status))
              const selected = selectedDocumentId === item.documentId
              return (
                <button
                  type="button"
                  key={item.documentId}
                  className={`brd-card ${selected ? 'selected' : ''}`}
                  style={{ animationDelay: `${index * 45}ms` }}
                  disabled={selectingBrd}
                  onClick={() => onSelectBrd(item.documentId)}
                >
                  <div className="brd-card-glow" />
                  <div className="brd-card-top">
                    <div className="brd-file-mark"><FileText size={18} /></div>
                    <Badge tone={statusTone(String(item.status))}>{String(item.status).replaceAll('_', ' ')}</Badge>
                  </div>
                  <h3>{item.documentTitle || item.fileName}</h3>
                  <p>{item.fileName}</p>
                  <div className="brd-stage-rail">
                    <span className={item.hasCanonical ? 'done' : ''}>Canonical</span>
                    <span className={item.hasValidation ? 'done' : ''}>Validation</span>
                    <span className={item.hasSttm ? 'done' : ''}>STTM</span>
                    <span className={item.hasLineage ? 'done' : ''}>Lineage</span>
                  </div>
                  <div className="brd-card-footer">
                    <div className="brd-progress"><Progress value={progress} tone={progress >= 85 ? 'success' : 'info'} /><strong>{progress}%</strong></div>
                    <div className="brd-meta"><Clock3 size={12} /><span>{formatWhen(item.updatedAt || item.createdAt)}</span></div>
                  </div>
                  <div className="brd-card-cta">{selectingBrd && selected ? <LoaderCircle size={14} className="spin" /> : <ArrowRight size={14} />}{nextActionLabel(String(item.status))}</div>
                </button>
              )
            })}
          </div>
        )}
      </Panel>

      <div className="metrics-grid">
        <MetricCard label="Governed assets" value={validated} change="12.8%" icon={<ShieldCheck size={20} />} tone="success" footnote={`${canonical.artifact.businessTermCandidates.length} business terms tracked`} />
        <MetricCard label="Physical datasets" value={canonical.artifact.sourceDatasets.length} change="100%" icon={<Database size={20} />} tone="info" footnote="Unity Catalog coverage" />
        <MetricCard label="Open governance gaps" value={gaps} change="-37%" icon={<TriangleAlert size={20} />} tone="warning" footnote="Compared with previous review" />
        <MetricCard label="Canonical attributes" value={attributes} change="8 entities" icon={<Layers3 size={20} />} tone="purple" footnote="Evidence-backed and sealed" />
      </div>

      <Panel title="Active governance workflow" subtitle={isDemo ? 'Customer 360 Data Integration · Workflow execution is explicitly stage-gated' : 'Live workflow stages populate after BRD selection or upload'} action={<Badge tone={hasSealedArtifact || isDemo ? 'info' : 'neutral'}>{hasSealedArtifact || isDemo ? 'IN PROGRESS' : 'WAITING'}</Badge>} className="workflow-panel">
        <div className="workflow-rail">
          {stages.map((stage, index) => (
            <div className="workflow-stage" key={stage.key}><div className={`stage-marker ${stage.progress === 100 ? 'complete' : stage.progress > 60 ? 'active' : 'pending'}`}>{stage.progress === 100 ? <CheckCircle2 size={17} /> : <span>{String(index + 1).padStart(2, '0')}</span>}</div><strong>{stage.label}</strong><span>{stage.owner}</span><Progress value={stage.progress} tone={stage.progress === 100 ? 'success' : 'info'} /></div>
          ))}
        </div>
      </Panel>

      <div className="dashboard-split">
        <Panel title="Governance coverage" subtitle={isDemo ? 'Asset discovery and technical validation over 7 days' : 'Coverage chart appears after live validation results are available'} action={isDemo ? <button className="inline-action" type="button"><RefreshCw size={14} /> Last 7 days</button> : undefined}>{isDemo ? <CoverageChart /> : <EmptyState title="No coverage history yet" description="Select a validated BRD or run live validation to build coverage metrics." />}</Panel>
        <Panel title="Quality posture" subtitle="Current governed publication readiness"><div className="quality-posture"><Donut value={trustScore} label="Trust score" /><div className="quality-breakdown"><Progress value={isDemo ? 96 : findings.length > 0 ? Math.round((findings.filter((finding) => finding.platform === 'Collibra' && finding.status === 'VALIDATED').length / Math.max(findings.filter((finding) => finding.platform === 'Collibra').length, 1)) * 100) : 0} tone="success" label="Business glossary" /><Progress value={isDemo ? 100 : canonical.artifact.sourceDatasets.length > 0 ? Math.round((findings.filter((finding) => finding.platform === 'Databricks' && finding.status === 'VALIDATED').length / Math.max(findings.filter((finding) => finding.platform === 'Databricks').length, 1)) * 100) : 0} tone="info" label="Physical metadata" /><Progress value={isDemo ? 86 : canonical.artifact.dataQualityRules.length > 0 ? Math.round((findings.filter((finding) => finding.category === 'Data quality rule' && finding.status === 'VALIDATED').length / Math.max(findings.filter((finding) => finding.category === 'Data quality rule').length, 1)) * 100) : 0} tone="purple" label="Data quality rules" /><Progress value={isDemo ? 78 : hasSealedArtifact ? Math.max(trustScore - 10, 0) : 0} tone="warning" label="Steward approvals" /></div></div></Panel>
      </div>

      <div className="dashboard-split activity-split">
        <Panel title="Connected intelligence" subtitle="Orchestrated governance and engineering services">
          <div className="platform-grid">{(
            isDemo
              ? [
                  { name: 'Databricks', detail: 'Unity Catalog · 11 tables', tone: 'success' as const },
                  { name: 'Collibra', detail: '4 domains · 64 assets', tone: 'success' as const },
                  { name: 'Agent supervisor', detail: '4 specialized agents active', tone: 'info' as const },
                  { name: 'Pipeline control', detail: 'Lakeflow design staged', tone: 'warning' as const },
                ]
              : [
                  { name: 'BRD service', detail: `${catalog.length} workflows on port 8088`, tone: 'success' as const },
                  { name: 'Collibra', detail: hasSealedArtifact ? 'Ready for validation' : 'Waiting for canonical artifact', tone: hasSealedArtifact ? 'info' as const : 'neutral' as const },
                  { name: 'Databricks', detail: canonical.artifact.sourceDatasets.length > 0 ? `${canonical.artifact.sourceDatasets.length} datasets in artifact` : 'No datasets extracted yet', tone: 'info' as const },
                  { name: 'Workflow orchestrator', detail: hasSealedArtifact ? 'Stage execution available' : 'Awaiting BRD intake', tone: 'warning' as const },
                ]
          ).map((platform, index) => { const Icon = platformIcons[index]; return <article className="platform-card" key={platform.name}><div className={`platform-icon tone-${platform.tone}`}><Icon size={19} /></div><div><strong>{platform.name}</strong><span>{platform.detail}</span></div><Badge tone={platform.tone}>{platform.tone === 'warning' ? 'STAGED' : platform.tone === 'neutral' ? 'IDLE' : 'ONLINE'}</Badge></article> })}</div>
        </Panel>
        <Panel title="Recent activity" subtitle="Live workflow and audit events" action={<button type="button" className="inline-action" onClick={() => navigate('audit')}>View all <ArrowRight size={14} /></button>}><div className="activity-feed">{activity.length > 0 ? activity.slice(0, 5).map((item) => <article key={item.id} className="activity-item"><div className={`activity-indicator tone-${item.tone}`}><Activity size={15} /></div><div><strong>{item.action}</strong><span>{item.description}</span></div><time>{item.time}</time></article>) : <EmptyState title="No activity yet" description="Select a BRD or upload a document to populate the live audit stream." />}</div></Panel>
      </div>

      <div className="artifact-strip">{hasSealedArtifact ? <><FileCheck2 size={17} /><span>Current artifact</span><strong>{canonical.artifact.artifact.artifactVersion}</strong><code>{canonical.seal.slice(0, 18)}…</code><Badge tone="success">SEALED</Badge></> : <><FileCheck2 size={17} /><span>Current artifact</span><strong>No sealed artifact yet</strong><Badge tone="neutral">LIVE BACKEND</Badge></>}</div>
    </div>
  )
}
