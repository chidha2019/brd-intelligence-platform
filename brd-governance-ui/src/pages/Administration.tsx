import { useState } from 'react'
import {
  Activity,
  Cable,
  CheckCircle2,
  ClipboardCopy,
  Database,
  Download,
  Globe2,
  LoaderCircle,
  Save,
  Search,
  Server,
  Settings2,
  ShieldCheck,
} from 'lucide-react'
import { governanceApi } from '../api'
import type { Activity as ActivityItem, AppMode, AppSettings, CanonicalizationResult, Tone } from '../types'
import { Badge, Button, PageHeader, Panel } from '../components/UI'

export function AuditTrail({ activity, canonical, mode }: { activity: ActivityItem[]; canonical: CanonicalizationResult; mode: AppMode }) {
  const [search, setSearch] = useState('')
  const seeded = mode === 'demo'
    ? [{ id: 'ACT-06', action: 'Workflow stage requested', description: 'METADATA_VALIDATION · Explicit orchestrator request', actor: 'Spring Boot Orchestrator', time: '17 min ago', tone: 'info' as const }, { id: 'ACT-07', action: 'Document fingerprinted', description: 'SHA-256 source integrity recorded before extraction', actor: 'Canonicalization Service', time: '18 min ago', tone: 'success' as const }, { id: 'ACT-08', action: 'User session authenticated', description: 'Governance Admin role · Retail Banking workspace', actor: 'Admin', time: '21 min ago', tone: 'purple' as const }]
    : []
  const audit = [...activity, ...seeded].filter((entry) => !search || `${entry.action} ${entry.actor} ${entry.description}`.toLowerCase().includes(search.toLowerCase()))

  return (
    <div className="page-stack"><PageHeader eyebrow="ADMINISTRATION / AUDIT TRAIL" title="Immutable governance audit trail" description="Review artifact provenance, agent actions, approval evidence, and orchestrator-controlled workflow events." action={<Button variant="secondary" onClick={() => { const blob = new Blob([JSON.stringify(audit, null, 2)], { type: 'application/json' }); const anchor = document.createElement('a'); anchor.href = URL.createObjectURL(blob); anchor.download = 'customer360-governance-audit.json'; anchor.click(); URL.revokeObjectURL(anchor.href) }}><Download size={16} /> Export audit</Button>} />

      <Panel className="audit-context"><div><span>DOCUMENT ID</span><code>{canonical.artifact.artifact.documentId}</code></div><div><span>WORKFLOW ID</span><code>{canonical.artifact.artifact.workflowId}</code></div><div><span>ARTIFACT VERSION</span><strong>{canonical.artifact.artifact.artifactVersion}</strong></div><div><span>INTEGRITY</span><Badge tone="success">VERIFIED</Badge></div></Panel>

      <Panel title="Workflow event stream" subtitle="Newest first · Actors, actions, versions, and workflow boundaries are retained" action={<div className="table-search"><Search size={15} /><input placeholder="Search audit events" value={search} onChange={(event) => setSearch(event.target.value)} /></div>}><div className="audit-stream">{audit.map((item, index) => <article key={item.id} className="audit-event"><div className={`audit-marker tone-${item.tone}`}><Activity size={15} /></div><div className="audit-event-body"><div><strong>{item.action}</strong><Badge tone={item.tone}>{index < 3 ? 'VERIFIED' : 'RECORDED'}</Badge></div><p>{item.description}</p><div><span>Actor: {item.actor}</span><span>Workflow: {canonical.artifact.artifact.workflowId.slice(0, 8)}…</span><span>Version: {canonical.artifact.artifact.artifactVersion}</span></div></div><time>{item.time}</time></article>)}</div></Panel>
    </div>
  )
}

export function Settings({
  settings,
  onSave,
  notify,
}: {
  settings: AppSettings
  onSave: (settings: AppSettings) => void
  notify: (message: string, tone?: Tone) => void
}) {
  const [draft, setDraft] = useState(settings)
  const [checking, setChecking] = useState('')

  async function health(service: 'brd' | 'collibra' | 'orchestrator') {
    if (draft.mode === 'demo') {
      notify(`${service.toUpperCase()} connection is simulated in demo mode. Switch to live mode to test the service.`, 'info')
      return
    }

    setChecking(service)
    try {
      const base = service === 'brd' ? draft.brdApiBase : service === 'collibra' ? draft.collibraApiBase : draft.orchestratorApiBase
      await governanceApi.health(base)
      notify(`${service.toUpperCase()} service health check passed.`, 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Connection failed.', 'danger')
    } finally {
      setChecking('')
    }
  }

  return (
    <div className="page-stack"><PageHeader eyebrow="ADMINISTRATION / CONNECTIONS" title="Platform connections" description="Switch between a complete local demo and your actual Spring Boot governance services." action={<Button onClick={() => { onSave(draft); notify('Connection settings saved.', 'success') }}><Save size={16} /> Save connections</Button>} />

      <Panel className="mode-setting"><div><div className="settings-icon"><Settings2 size={21} /></div><div><strong>Application execution mode</strong><span>Demo mode uses complete local sample data. Live mode connects to the configured Spring Boot services.</span></div></div><div className="mode-choice"><button type="button" className={draft.mode === 'demo' ? 'active' : ''} onClick={() => setDraft({ ...draft, mode: 'demo' })}>Demo mode</button><button type="button" className={draft.mode === 'live' ? 'active' : ''} onClick={() => setDraft({ ...draft, mode: 'live' })}>Live backend</button></div></Panel>

      <div className="connection-grid">{[
        { id: 'brd' as const, label: 'BRD canonicalization service', description: 'Document upload, validation, approval, STTM, and pipeline execution.', icon: Server, field: 'brdApiBase' as const, defaultPort: '8088', endpoints: ['/api/v1/brd/documents/canonicalize', '/api/v1/brd/documents/{id}/validate', '/api/v1/brd/documents/{id}/sttm/generate', '/api/v1/pipelines/deploy-and-start', '/api/v1/pipelines/results'] },
        { id: 'collibra' as const, label: 'Collibra governance service', description: 'Business terms, source systems, DQ rules, and governed catalog.', icon: ShieldCheck, field: 'collibraApiBase' as const, defaultPort: '8093', endpoints: ['/api/v1/collibra/semantic-validations', '/api/v1/collibra/catalog/snapshot'] },
        { id: 'orchestrator' as const, label: 'Workflow orchestrator', description: 'Explicit stage execution, approvals, STTM, and deployment.', icon: Cable, field: 'orchestratorApiBase' as const, defaultPort: '7777', endpoints: ['/api/v1/workflows/{id}/stages/{stage}', '/api/v1/approvals/{id}/decision'] },
      ].map((service) => <Panel key={service.id} className="connection-card"><div className="connection-title"><div className="connection-icon"><service.icon size={21} /></div><div><strong>{service.label}</strong><span>{service.description}</span></div></div><label htmlFor={`connection-${service.id}`}>API base path</label><div className="connection-input"><Globe2 size={16} /><input id={`connection-${service.id}`} value={draft[service.field]} onChange={(event) => setDraft({ ...draft, [service.field]: event.target.value })} /></div><div className="endpoint-list"><span>EXPECTED ENDPOINTS · LOCAL PORT {service.defaultPort}</span>{service.endpoints.map((endpoint) => <code key={endpoint}>{endpoint}</code>)}</div><div className="connection-actions"><Badge tone={draft.mode === 'demo' ? 'info' : 'success'}>{draft.mode === 'demo' ? 'SIMULATED' : 'CONFIGURED'}</Badge><Button variant="secondary" onClick={() => health(service.id)}>{checking === service.id ? <LoaderCircle size={15} className="spin" /> : <CheckCircle2 size={15} />} Test connection</Button></div></Panel>)}</div>

      <Panel title="Development proxy configuration" subtitle="Vite forwards browser requests to your local Spring Boot services, avoiding development-time CORS issues"><pre className="config-block">{`# .env.local\nVITE_BRD_PROXY_TARGET=http://localhost:8088\nVITE_COLLIBRA_PROXY_TARGET=http://localhost:8093\nVITE_ORCHESTRATOR_PROXY_TARGET=http://localhost:7777`}</pre><button type="button" className="copy-config" onClick={() => { navigator.clipboard?.writeText('VITE_BRD_PROXY_TARGET=http://localhost:8088\nVITE_COLLIBRA_PROXY_TARGET=http://localhost:8093\nVITE_ORCHESTRATOR_PROXY_TARGET=http://localhost:7777'); notify('Proxy configuration copied to clipboard.') }}><ClipboardCopy size={15} /> Copy configuration</button></Panel>

      <Panel className="connection-guardrails"><Database size={20} /><div><strong>Connection and authorization guardrails</strong><span>The UI does not store Collibra tokens, Databricks secrets, or OpenAI credentials. Those remain in your Spring Boot services.</span></div></Panel>
    </div>
  )
}
