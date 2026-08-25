import { useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  Braces,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCopy,
  CloudUpload,
  Database,
  Download,
  FileCheck2,
  FileText,
  Fingerprint,
  Layers3,
  LoaderCircle,
  Search,
  Shield,
  Sparkles,
} from 'lucide-react'
import type { CanonicalizationResult, Screen } from '../types'
import { Badge, Button, EmptyState, MetricCard, PageHeader, Panel } from '../components/UI'

export function Intake({
  canonical,
  onUpload,
  uploading,
  navigate,
}: {
  canonical: CanonicalizationResult
  onUpload: (file: File) => void
  uploading: boolean
  navigate: (screen: Screen) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const hasSealedArtifact = canonical.status === 'SEALED' && Boolean(canonical.seal)

  function handleFiles(files: FileList | null) {
    if (files?.[0]) onUpload(files[0])
  }

  return (
    <div className="page-stack">
      <PageHeader eyebrow="SPECIFICATION / INTAKE" title="Business requirements intake" description="Upload a BRD, extract evidence-backed sections, and seal a canonical governance artifact." action={<Button variant="secondary" onClick={() => navigate('canonical')}><FileCheck2 size={16} /> View canonical studio</Button>} />

      <div className="intake-layout"><Panel title="Create a governed specification" subtitle="Supported formats: DOCX and PDF · Maximum upload size 15 MB" className="upload-panel"><div className={`upload-dropzone ${dragging ? 'dragging' : ''}`} onDragOver={(event) => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); handleFiles(event.dataTransfer.files) }} onClick={() => input.current?.click()} role="button" tabIndex={0} onKeyDown={(event) => event.key === 'Enter' && input.current?.click()}><input ref={input} type="file" accept=".docx,.pdf,.doc,.txt" hidden onChange={(event) => handleFiles(event.target.files)} /><div className="upload-icon">{uploading ? <LoaderCircle size={31} className="spin" /> : <CloudUpload size={31} />}</div><h3>{uploading ? 'Building your canonical specification…' : 'Drop your requirements document here'}</h3><p>or click to browse files from your computer</p><div className="upload-types"><span>DOCX</span><span>PDF</span><span>TXT</span></div></div><div className="upload-checks"><span><Shield size={15} /> SHA-256 fingerprinting</span><span><Fingerprint size={15} /> Source evidence retention</span><span><CheckCircle2 size={15} /> Deterministic validation</span></div></Panel>

        <Panel title="Extraction blueprint" subtitle="Every section maps to a typed canonical contract"><div className="blueprint-list">{[
          ['01', 'Document intelligence', 'Sections, ownership, scope, and objectives'],
          ['02', 'Business concepts', 'Entities, attributes, glossary candidates'],
          ['03', 'Source landscape', 'Systems, catalogs, schemas, and datasets'],
          ['04', 'Governance controls', 'Business rules, DQ controls, and classifications'],
          ['05', 'Canonical sealing', 'Evidence validation and immutable artifact seal'],
        ].map(([number, title, detail]) => <article key={number}><span>{number}</span><div><strong>{title}</strong><p>{detail}</p></div><CheckCircle2 size={16} /></article>)}</div></Panel></div>

      {hasSealedArtifact ? (
        <Panel title="Recent documents" subtitle="Uploaded business requirements and their governed extraction status" action={<Badge tone="success">1 SEALED ARTIFACT</Badge>}><div className="document-row"><div className="document-file-icon"><FileText size={23} /></div><div className="document-meta"><strong>{canonical.artifact.document?.filename || 'Uploaded document'}</strong><span>{canonical.artifact.document?.businessUnit || 'Business unit pending'} · {canonical.artifact.sections?.length || 0} sections · Extracted in {(canonical.durationMillis / 1000).toFixed(1)}s</span></div><Badge tone="success">{canonical.status}</Badge><Button variant="ghost" onClick={() => navigate('canonical')}>Open artifact <ArrowRight size={15} /></Button></div></Panel>
      ) : (
        <Panel title="Recent documents" subtitle="Uploaded business requirements and their governed extraction status"><EmptyState title="No documents uploaded yet" description="Upload a BRD to call the live backend on port 8088 and create your first sealed artifact." /></Panel>
      )}
    </div>
  )
}

function JsonExplorer({ canonical }: { canonical: CanonicalizationResult }) {
  const formatted = useMemo(() => JSON.stringify(canonical.artifact, null, 2), [canonical])

  return <pre className="json-viewer">{formatted}</pre>
}

export function CanonicalStudio({
  canonical,
  navigate,
  notify,
  onRunValidation,
  validating = false,
}: {
  canonical: CanonicalizationResult
  navigate: (screen: Screen) => void
  notify: (message: string) => void
  onRunValidation?: () => void
  validating?: boolean
}) {
  const [tab, setTab] = useState<'entities' | 'systems' | 'rules' | 'json'>('entities')
  const [expanded, setExpanded] = useState<string[]>(() => canonical.artifact.businessEntities.slice(0, 2).map((entity) => entity.name))
  const [search, setSearch] = useState('')
  const entities = canonical.artifact.businessEntities.filter((entity) => !search || entity.name.toLowerCase().includes(search.toLowerCase()) || entity.attributes.some((attribute) => attribute.name.toLowerCase().includes(search.toLowerCase())))
  const sealed = canonical.status === 'SEALED' && Boolean(canonical.seal)

  function download() {
    const blob = new Blob([JSON.stringify(canonical, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'customer360-canonical-brd.json'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  function runValidation() {
    if (onRunValidation) onRunValidation()
    else navigate('validation')
  }

  return (
    <div className="page-stack">
      <PageHeader eyebrow="SPECIFICATION / CANONICAL STUDIO" title="Canonical specification" description="Review the extracted entities, systems, and controls before running governance validation." action={<><Button variant="secondary" onClick={download}><Download size={16} /> Export JSON</Button><Button onClick={runValidation} disabled={validating || !canonical.artifact.artifact.documentId}>{validating ? <LoaderCircle size={16} className="spin" /> : <Shield size={16} />}{validating ? 'Opening validation…' : 'Run validation'}</Button></>} />

      <div className="seal-banner"><div><div className="seal-symbol"><FileCheck2 size={23} /></div><div><strong>{canonical.artifact.document?.title || canonical.artifact.document?.filename || 'Business Requirements Document'}</strong><span>{canonical.artifact.document?.businessUnit || 'Business unit pending'} · Version {canonical.artifact.document?.version || '1.0'} · {canonical.artifact.artifact.artifactVersion}</span></div></div><div>{sealed ? <code>{canonical.seal.slice(0, 20)}…</code> : <code>No seal yet</code>}<Badge tone={sealed ? 'success' : 'warning'}>{sealed ? 'CRYPTOGRAPHICALLY SEALED' : canonical.status || 'PENDING'}</Badge></div></div>

      <div className="metrics-grid"><MetricCard label="Business entities" value={canonical.artifact.businessEntities.length} change="100%" icon={<Layers3 size={19} />} footnote="Evidence-backed entity models" /><MetricCard label="Glossary candidates" value={canonical.artifact.businessTermCandidates.length} change="8 entities" icon={<Sparkles size={19} />} tone="purple" footnote="Concepts queued for validation" /><MetricCard label="Source systems" value={canonical.artifact.sourceSystems.length} change={`${canonical.artifact.sourceDatasets.length} tables`} icon={<Database size={19} />} tone="success" footnote="Connected enterprise platforms" /><MetricCard label="Governance controls" value={canonical.artifact.businessRules.length + canonical.artifact.dataQualityRules.length} change={`${canonical.artifact.dataQualityRules.length} DQ`} icon={<Shield size={19} />} tone="warning" footnote="Business and quality rules" /></div>

      <Panel className="studio-panel"><div className="studio-toolbar"><div className="tabs">{([['entities', 'Business entities'], ['systems', 'Source landscape'], ['rules', 'Governance controls'], ['json', 'Canonical JSON']] as const).map(([id, label]) => <button type="button" className={tab === id ? 'active' : ''} onClick={() => setTab(id)} key={id}>{label}</button>)}</div><div className="table-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Filter concepts" /></div></div>

        {tab === 'entities' && <div className="entity-list">{entities.length ? entities.map((entity) => <article className="entity-card" key={entity.name}><button type="button" className="entity-header" onClick={() => setExpanded(expanded.includes(entity.name) ? expanded.filter((item) => item !== entity.name) : [...expanded, entity.name])}><div className="entity-chevron">{expanded.includes(entity.name) ? <ChevronDown size={17} /> : <ChevronRight size={17} />}</div><div className="entity-mark"><Layers3 size={17} /></div><div><strong>{entity.name}</strong><span>{entity.description || 'Governed business entity'}</span></div><Badge tone="info">{entity.attributes.length} ATTRIBUTES</Badge></button>{expanded.includes(entity.name) && <div className="attribute-table"><div className="attribute-row attribute-heading"><span>ATTRIBUTE NAME</span><span>DATA TYPE</span><span>CRITICALITY</span><span>CLASSIFICATION</span></div>{entity.attributes.map((attribute) => <div className="attribute-row" key={attribute.name}><strong>{attribute.name}</strong><code>{attribute.dataType || 'STRING'}</code><Badge tone={attribute.criticality === 'Critical' ? 'danger' : 'info'}>{attribute.criticality || 'High'}</Badge><Badge tone={attribute.classification === 'PII' || attribute.classification === 'Restricted' ? 'warning' : 'neutral'}>{attribute.classification || 'Internal'}</Badge></div>)}</div>}</article>) : <EmptyState title="No concepts matched" description="Try another search phrase." />}</div>}

        {tab === 'systems' && <div className="data-table-scroll"><table className="data-table"><thead><tr><th>SOURCE SYSTEM</th><th>BUSINESS PURPOSE</th><th>STATUS</th></tr></thead><tbody>{canonical.artifact.sourceSystems.filter((system) => !search || system.name.toLowerCase().includes(search.toLowerCase())).map((system) => <tr key={system.name}><td><div className="table-strong"><Database size={16} /> {system.name}</div></td><td>{system.description || 'Enterprise source platform'}</td><td><Badge tone="success">REGISTERED</Badge></td></tr>)}</tbody></table><div className="dataset-heading">PHYSICAL DATASETS</div><table className="data-table"><thead><tr><th>QUALIFIED TABLE</th><th>SOURCE PLATFORM</th><th>CATALOG STATUS</th></tr></thead><tbody>{canonical.artifact.sourceDatasets.map((dataset) => <tr key={dataset.qualifiedName}><td><code>{dataset.qualifiedName}</code></td><td>{dataset.sourceSystem || 'Databricks'}</td><td><Badge tone="success">DISCOVERED</Badge></td></tr>)}</tbody></table></div>}

        {tab === 'rules' && <table className="data-table"><thead><tr><th>CONTROL</th><th>CATEGORY</th><th>SEVERITY</th><th>DESCRIPTION</th></tr></thead><tbody>{[...canonical.artifact.businessRules.map((rule) => ({ ...rule, category: 'Business rule' })), ...canonical.artifact.dataQualityRules.map((rule) => ({ ...rule, category: 'Data quality' }))].filter((rule) => !search || rule.title.toLowerCase().includes(search.toLowerCase())).map((rule) => <tr key={rule.ruleId || rule.title}><td><strong>{rule.title}</strong><br /><code>{rule.ruleId}</code></td><td><Badge tone={rule.category === 'Data quality' ? 'purple' : 'info'}>{rule.category}</Badge></td><td><Badge tone={rule.severity === 'CRITICAL' ? 'danger' : 'warning'}>{rule.severity || 'HIGH'}</Badge></td><td>{rule.description}</td></tr>)}</tbody></table>}

        {tab === 'json' && <div className="json-section"><div className="json-toolbar"><span><Braces size={16} /> canonical-brd.json</span><button type="button" onClick={() => { navigator.clipboard?.writeText(JSON.stringify(canonical.artifact, null, 2)); notify('Canonical JSON copied to clipboard.') }}><ClipboardCopy size={15} /> Copy JSON</button></div><JsonExplorer canonical={canonical} /></div>}
      </Panel>
    </div>
  )
}
