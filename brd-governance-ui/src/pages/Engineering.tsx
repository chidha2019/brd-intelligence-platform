import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Code2,
  Database,
  Download,
  Eye,
  GitBranch,
  Layers3,
  LoaderCircle,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Table2,
  Workflow,
  Zap,
} from 'lucide-react'
import { governanceApi } from '../api'
import { PipelineDag, PipelineNodeDetail } from '../components/PipelineDag'
import { demoPipelineGrid } from '../mock'
import { buildPipelineDag } from '../pipelineDag'
import type { AppMode, AppSettings, CanonicalizationResult, MappingRow, PipelineGridResponse, PipelineRunState, Screen, Tone } from '../types'
import { Badge, Button, Donut, EmptyState, MetricCard, PageHeader, Panel, Progress, statusTone } from '../components/UI'

type DryRunPhase = 'idle' | 'validating' | 'passed' | 'failed'

const demoGeneratedScript = `# Demo DLT pipeline — validate_only dry run
import dlt
from pyspark.sql import functions as F

@dlt.table(name="active_customer_summary")
def active_customer_summary():
    return spark.read.table("customer360_demo.silver.customer")
`

export function MappingStudio({
  mappings,
  generating = false,
  workflowStatus = '',
  hasPersistedSttm = false,
  onGenerate,
  onRegenerate,
  navigate,
}: {
  mappings: MappingRow[]
  generating?: boolean
  workflowStatus?: string
  hasPersistedSttm?: boolean
  onGenerate?: () => void
  onRegenerate?: () => void
  navigate: (screen: Screen) => void
}) {
  const [search, setSearch] = useState('')
  const visible = mappings.filter((mapping) => !search || `${mapping.source} ${mapping.target} ${mapping.rule}`.toLowerCase().includes(search.toLowerCase()))
  const resolved = mappings.filter((mapping) => mapping.status === 'Resolved').length
  const resolvedPct = mappings.length === 0 ? 0 : Math.round((resolved / mappings.length) * 100)

  function downloadCsv() {
    const lines = ['Mapping ID,Source,Target,Transformation,Data Quality Rule,Status', ...mappings.map((mapping) => [mapping.id, mapping.source, mapping.target, mapping.transformation, mapping.rule, mapping.status].map((value) => `"${value.replaceAll('"', '""')}"`).join(','))]
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'customer360-source-to-target-mapping.csv'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="page-stack"><PageHeader eyebrow="ENGINEERING / SOURCE MAPPING" title="Source-to-target mapping studio" description="Generate STTM from the validated BRD using the backend STTM agent." action={<><Button variant="secondary" onClick={downloadCsv} disabled={mappings.length === 0}><Download size={16} /> Export STTM</Button>{hasPersistedSttm && onRegenerate ? <Button onClick={onRegenerate} disabled={generating}>{generating ? <LoaderCircle size={16} className="spin" /> : <Sparkles size={16} />}{generating ? 'Regenerating STTM…' : 'Regenerate STTM'}</Button> : onGenerate ? <Button onClick={onGenerate} disabled={generating}>{generating ? <LoaderCircle size={16} className="spin" /> : <Sparkles size={16} />}{generating ? 'Generating STTM…' : 'Generate STTM'}</Button> : <Button onClick={() => navigate('approvals')}><ShieldCheck size={16} /> Submit for approval</Button>}</>} />

      {workflowStatus ? <div className="mapping-banner"><div><Badge tone="info">{workflowStatus}</Badge><h2>Live STTM workflow</h2><p>Mappings are produced only after validation completes on the sealed document.</p></div><Donut value={resolvedPct} label="Resolved" /></div> : null}

      {mappings.length === 0 ? (
        <Panel><EmptyState title="No STTM mappings yet" description="Run live validation first, then generate STTM from the validated document." /></Panel>
      ) : (
        <>
          {!workflowStatus && <div className="mapping-banner"><div><Badge tone="info">STTM-1.0</Badge><h2>Customer 360 transformation contract</h2><p>Every mapping references a physical source, governed business attribute, and quality control.</p></div><Donut value={resolvedPct} label="Resolved" /></div>}

          <div className="metrics-grid"><MetricCard label="Mapping rows" value={mappings.length} change={`${resolvedPct}%`} icon={<GitBranch size={19} />} footnote="Versioned transformation contract" /><MetricCard label="Resolved mappings" value={resolved} change={`${resolvedPct}%`} icon={<CheckCircle2 size={19} />} tone="success" footnote="Ready for governed generation" /><MetricCard label="Quality controls" value={mappings.length} change="100%" icon={<ShieldCheck size={19} />} tone="purple" footnote="Each mapping has a DQ rule" /><MetricCard label="Needs review" value={mappings.length - resolved} change="steward" icon={<Sparkles size={19} />} tone="warning" footnote="Never silently auto-resolved" /></div>

          <Panel title="Transformation mappings" subtitle="Approved STTM rows become input to deterministic Lakeflow pipeline generation" action={<div className="table-search"><Search size={15} /><input placeholder="Search mappings" value={search} onChange={(event) => setSearch(event.target.value)} /></div>}><div className="data-table-scroll"><table className="data-table mapping-table"><thead><tr><th>MAPPING</th><th>PHYSICAL SOURCE</th><th>GOVERNED TARGET</th><th>TRANSFORM</th><th>QUALITY CONTROL</th><th>STATUS</th></tr></thead><tbody>{visible.map((mapping) => <tr key={mapping.id}><td><code>{mapping.id}</code></td><td><span className="mapping-endpoint source">{mapping.source}</span></td><td><span className="mapping-endpoint target">{mapping.target}</span></td><td><span className="transformation-pill">{mapping.transformation}</span></td><td>{mapping.rule}</td><td><Badge tone={statusTone(mapping.status)}>{mapping.status.toUpperCase()}</Badge></td></tr>)}</tbody></table></div></Panel>

          <div className="mapping-flow-strip"><div><Database size={17} /><span>Bronze physical sources</span></div><ArrowRight size={18} /><div><Code2 size={17} /><span>Governed transformations</span></div><ArrowRight size={18} /><div><ShieldCheck size={17} /><span>DQ expectations</span></div><ArrowRight size={18} /><div><Layers3 size={17} /><span>Silver and gold targets</span></div></div>

          <Panel title="Next step" subtitle="Deploy the governed Lakeflow pipeline from this STTM artifact"><div className="pipeline-next-step"><div><Zap size={18} /><div><strong>Pipeline canvas</strong><span>Generate DLT code, submit the Databricks pipeline, and inspect live target rows.</span></div></div><Button onClick={() => navigate('pipeline')}><Play size={16} /> Open pipeline canvas</Button></div></Panel>
        </>
      )}
    </div>
  )
}

export function DynamicResultsGrid({
  grid,
  loading,
  query,
  onQueryChange,
}: {
  grid: PipelineGridResponse | null
  loading: boolean
  query: string
  onQueryChange: (value: string) => void
}) {
  const columns = grid?.columns ?? []
  const filteredRows = useMemo(() => {
    if (!grid?.rows) return []
    if (!query.trim()) return grid.rows
    const needle = query.toLowerCase()
    return grid.rows.filter((row) =>
      columns.some((column) => String(row[column.field] ?? '').toLowerCase().includes(needle)),
    )
  }, [grid, query, columns])

  function columnTone(type: string): 'info' | 'success' | 'purple' | 'warning' | 'neutral' {
    const normalized = type.toUpperCase()
    if (normalized.includes('TIMESTAMP') || normalized.includes('DATE')) return 'purple'
    if (normalized.includes('INT') || normalized.includes('DOUBLE') || normalized.includes('DECIMAL')) return 'info'
    if (normalized.includes('BOOL')) return 'warning'
    return 'neutral'
  }

  function formatCell(value: unknown) {
    if (value == null) return '—'
    if (typeof value === 'object') return JSON.stringify(value)
    return String(value)
  }

  if (loading) {
    return <div className="pipeline-grid-loading"><LoaderCircle size={24} className="spin" /><span>Querying Databricks for live pipeline output…</span></div>
  }

  if (!grid || columns.length === 0) {
    return <EmptyState title="No pipeline results yet" description="Preview validates the DLT script only. Execute the pipeline to materialize gold data, then click Load grid or wait for auto-fetch when execution completes." />
  }

  return (
    <div className="dynamic-grid-shell">
      <div className="dynamic-grid-toolbar">
        <div className="dynamic-grid-stats">
          <div><strong>{grid.totalRows}</strong><span>Total rows</span></div>
          <div><strong>{columns.length}</strong><span>Columns</span></div>
          <div><strong>{filteredRows.length}</strong><span>Visible</span></div>
        </div>
        <div className="table-search"><Search size={15} /><input value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder="Filter grid rows" /></div>
      </div>

      <div className="dynamic-grid-table-wrap">
        <table className="dynamic-grid-table">
          <thead>
            <tr>
              <th>#</th>
              {columns.map((column) => (
                <th key={column.field}>
                  <div className="dynamic-grid-header">
                    <strong>{column.headerName || column.field}</strong>
                    <Badge tone={columnTone(column.type)}>{column.type}</Badge>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredRows.map((row, rowIndex) => (
              <tr key={`row-${rowIndex}`}>
                <td><span className="grid-row-index">{rowIndex + 1}</span></td>
                {columns.map((column) => (
                  <td key={`${rowIndex}-${column.field}`}>
                    <span className={`grid-cell grid-cell-${column.type.toLowerCase()}`}>{formatCell(row[column.field])}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function PipelineCanvas({
  mode,
  settings,
  canonical,
  sttmJson,
  mappings,
  workflowStatus,
  pipelineRun,
  onPipelineRun,
  navigate,
  notify,
  onActivity,
}: {
  mode: AppMode
  settings: AppSettings
  canonical: CanonicalizationResult
  sttmJson: unknown
  mappings: MappingRow[]
  workflowStatus: string
  pipelineRun: PipelineRunState | null
  onPipelineRun: (run: PipelineRunState | null) => void
  navigate: (screen: Screen) => void
  notify: (message: string, tone?: Tone) => void
  onActivity: (action: string, description: string, tone?: Tone) => void
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [validating, setValidating] = useState(false)
  const [deploying, setDeploying] = useState(false)
  const [loadingGrid, setLoadingGrid] = useState(false)
  const [grid, setGrid] = useState<PipelineGridResponse | null>(null)
  const [gridQuery, setGridQuery] = useState('')
  const [pipelineIdInput, setPipelineIdInput] = useState(pipelineRun?.pipelineId ?? '')
  const [pollState, setPollState] = useState(pipelineRun?.state ?? '')
  const [dryRunPhase, setDryRunPhase] = useState<DryRunPhase>('idle')
  const [generatedScript, setGeneratedScript] = useState('')
  const [validationError, setValidationError] = useState('')
  const [dryRunMeta, setDryRunMeta] = useState<{ pipelineId: string; updateId: string; state: string; targetTable?: string } | null>(null)
  const dryRunSettledRef = useRef(false)

  const hasSttm = Boolean(sttmJson) || mappings.length > 0
  const validationPassed = dryRunPhase === 'passed'
  const canExecute = hasSttm && validationPassed
  const targetTable = pipelineRun?.targetTable || dryRunMeta?.targetTable || grid?.qualifiedTable || '—'
  const pipelineReady = pollState.includes('COMPLETED') || pollState.includes('SUCCEEDED') || mode === 'demo'

  const dagGraph = useMemo(
    () => buildPipelineDag({ canonical, mappings, sttmJson, pipelineRun, pollState, grid }),
    [canonical, mappings, sttmJson, pipelineRun, pollState, grid],
  )

  const selectedNode = useMemo(
    () => dagGraph.nodes.find((node) => node.id === selectedId)
      ?? dagGraph.layers.gold[0]
      ?? dagGraph.nodes[dagGraph.nodes.length - 1]
      ?? null,
    [dagGraph, selectedId],
  )

  useEffect(() => {
    if (pipelineRun?.pipelineId) {
      setPipelineIdInput(pipelineRun.pipelineId)
    } else if (dryRunMeta?.pipelineId) {
      setPipelineIdInput(dryRunMeta.pipelineId)
    }
    if (pipelineRun?.state) setPollState(pipelineRun.state)
  }, [pipelineRun, dryRunMeta?.pipelineId])

  useEffect(() => {
    setDryRunPhase('idle')
    setValidationError('')
    setGeneratedScript('')
    setDryRunMeta(null)
    dryRunSettledRef.current = false
  }, [sttmJson])

  useEffect(() => {
    if (dryRunPhase !== 'validating' || !dryRunMeta || mode === 'demo') return

    let cancelled = false

    async function pollDryRun() {
      try {
        const status = await governanceApi.pollDryRunStatus(dryRunMeta!.pipelineId, dryRunMeta!.updateId, settings)
        if (cancelled) return

        setDryRunMeta((current) => current ? { ...current, state: status.state } : current)

        if (status.isValid || status.state.toUpperCase() === 'COMPLETED') {
          if (dryRunSettledRef.current) return
          dryRunSettledRef.current = true
          setDryRunPhase('passed')
          onActivity('Pipeline validation passed', `${dryRunMeta!.pipelineId} · DLT dry-run succeeded`, 'success')
          notify('Pipeline validation passed. You can execute the pipeline.', 'success')
          return
        }

        const failedState = ['FAILED', 'CANCELED'].includes(status.state.toUpperCase())
        if (failedState) {
          if (dryRunSettledRef.current) return
          dryRunSettledRef.current = true
          setDryRunPhase('failed')
          const diagnosticText = status.diagnostics?.length
            ? status.diagnostics.join('\n\n')
            : status.errorMessage || 'Databricks validation failed without a diagnostic message.'
          setValidationError(diagnosticText)
          onActivity('Pipeline validation failed', status.errorMessage || diagnosticText.slice(0, 180), 'danger')
          notify('Pipeline validation failed. Review the compilation diagnostics.', 'danger')
        }
      } catch {
      }
    }

    void pollDryRun()
    const timer = window.setInterval(pollDryRun, 6000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [dryRunPhase, dryRunMeta, mode, settings, notify, onActivity])

  useEffect(() => {
    if (!pipelineRun || mode === 'demo') return
    if (pollState.includes('COMPLETED') || pollState.includes('SUCCEEDED') || pollState.includes('FAILED')) return

    const timer = window.setInterval(async () => {
      try {
        const status = await governanceApi.pollPipelineStatus(pipelineRun.pipelineId, pipelineRun.updateId, settings)
        const nextState = status.state || 'UNKNOWN'
        setPollState(nextState)
        onPipelineRun({ ...pipelineRun, state: nextState })
        if (nextState.includes('COMPLETED') || nextState.includes('SUCCEEDED')) {
          void loadResults(pipelineRun.pipelineId)
        }
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Pipeline status polling failed.', 'warning')
      }
    }, 4000)

    return () => window.clearInterval(timer)
  }, [pipelineRun, pollState, mode, settings])

  useEffect(() => {
    if (mode === 'demo' || !pipelineRun?.pipelineId) return
    if (!pollState.includes('COMPLETED') && !pollState.includes('SUCCEEDED')) return
    if (grid) return
    void loadResults(pipelineRun.pipelineId)
  }, [pipelineRun?.pipelineId, pollState, mode, grid])

  async function validatePipeline() {
    setValidating(true)
    setDryRunPhase('validating')
    setValidationError('')
    setGeneratedScript('')
    dryRunSettledRef.current = false

    try {
      if (mode === 'demo') {
        await new Promise((resolve) => window.setTimeout(resolve, 2200))
        setGeneratedScript(demoGeneratedScript)
        setDryRunMeta({
          pipelineId: 'demo-pipeline-001',
          updateId: 'demo-validate-001',
          state: 'COMPLETED',
          targetTable: demoPipelineGrid.qualifiedTable,
        })
        setPipelineIdInput('demo-pipeline-001')
        setDryRunPhase('passed')
        onActivity('Pipeline validation passed', `${demoPipelineGrid.qualifiedTable} · Demo dry-run succeeded`, 'success')
        notify('Demo validation passed. Execute pipeline to materialize data.', 'success')
        return
      }

      const result = await governanceApi.dryRunPipeline(sttmJson, settings)
      setGeneratedScript(result.generatedPySpark || '')
      setDryRunMeta({
        pipelineId: result.pipelineId,
        updateId: result.updateId,
        state: result.status || 'VALIDATING',
        targetTable: result.targetTable,
      })
      setPipelineIdInput(result.pipelineId)
      onActivity('Pipeline dry-run started', `${result.pipelineId} · validate_only`, 'info')
      notify('Dry-run submitted. Polling Databricks validation status…', 'info')
    } catch (error) {
      setDryRunPhase('failed')
      setValidationError(error instanceof Error ? error.message : 'Dry-run failed to start.')
      notify(error instanceof Error ? error.message : 'Dry-run failed to start.', 'danger')
    } finally {
      setValidating(false)
    }
  }

  async function executePipeline() {
    setDeploying(true)
    try {
      if (mode === 'demo') {
        await new Promise((resolve) => window.setTimeout(resolve, 1400))
        const demoRun: PipelineRunState = {
          pipelineId: 'demo-pipeline-001',
          updateId: 'demo-update-001',
          targetTable: demoPipelineGrid.qualifiedTable,
          state: 'COMPLETED',
          deployedAt: new Date().toISOString(),
        }
        onPipelineRun(demoRun)
        setPipelineIdInput(demoRun.pipelineId)
        setPollState('COMPLETED')
        setGrid(demoPipelineGrid)
        onActivity('Pipeline deployed', `${demoRun.targetTable} · Demo DLT pipeline submitted`, 'success')
        notify('Demo pipeline deployed. Live grid loaded.', 'success')
        return
      }

      const deployment = await governanceApi.deployPipeline(sttmJson, settings, !sttmJson)
      const run: PipelineRunState = {
        pipelineId: deployment.pipelineId,
        updateId: deployment.updateId,
        targetTable: deployment.targetTable || '—',
        state: 'SUBMITTED',
        deployedAt: new Date().toISOString(),
      }
      onPipelineRun(run)
      setPollState('SUBMITTED')
      setPipelineIdInput(deployment.pipelineId)
      onActivity('Pipeline executed', `${deployment.pipelineId} · ${deployment.targetTable || 'target table pending'}`, 'success')
      notify('Pipeline submitted to Databricks. Polling execution status…', 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Pipeline deployment failed.', 'danger')
    } finally {
      setDeploying(false)
    }
  }

  async function loadResults(pipelineId = pipelineIdInput.trim()) {
    if (!pipelineId) {
      notify('Enter a pipeline ID to fetch results.', 'warning')
      return
    }

    setLoadingGrid(true)
    try {
      if (mode === 'demo') {
        await new Promise((resolve) => window.setTimeout(resolve, 700))
        setGrid(demoPipelineGrid)
        notify('Demo pipeline results loaded.', 'success')
        return
      }

      const results = await governanceApi.fetchPipelineResults(pipelineId, settings, 100)
      setGrid(results)
      onActivity('Pipeline results loaded', `${results.qualifiedTable} · ${results.totalRows} rows`, 'success')
      notify(`Loaded ${results.totalRows} rows from ${results.qualifiedTable}.`, 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to load pipeline results.', 'danger')
    } finally {
      setLoadingGrid(false)
    }
  }

  const stageProgress = pipelineRun
    ? pollState.includes('COMPLETED') || pollState.includes('SUCCEEDED') ? 100
      : pollState.includes('FAILED') ? 35
        : pollState.includes('RUNNING') ? 68
          : 42
    : 0

  return (
    <div className="page-stack pipeline-page">
      <PageHeader
        eyebrow="ENGINEERING / PIPELINE CANVAS"
        title="Governed Lakeflow pipeline"
        description="Validate STTM with a Databricks dry-run, then execute full data materialization and inspect live output."
        action={
          <div className="pipeline-action-bar">
            <Button variant="back" onClick={() => navigate('sttm')}><ArrowLeft size={16} /> Back to STTM</Button>
            <div className="pipeline-action-group">
              <Button variant="primary" className="button-rich" onClick={validatePipeline} disabled={validating || !hasSttm}>{validating || dryRunPhase === 'validating' ? <LoaderCircle size={16} className="spin" /> : <Eye size={16} />}{validating || dryRunPhase === 'validating' ? 'Validating…' : validationPassed ? 'Re-preview' : 'Preview'}</Button>
              <Button variant="rich" onClick={executePipeline} disabled={deploying || !canExecute}>{deploying ? <LoaderCircle size={16} className="spin" /> : <Play size={16} />}{deploying ? 'Executing…' : pipelineRun ? 'Re-execute' : 'Execute pipeline'}</Button>
              <Button variant="rich" onClick={() => loadResults()} disabled={loadingGrid || !pipelineIdInput.trim()}>{loadingGrid ? <LoaderCircle size={16} className="spin" /> : <RefreshCw size={16} />}{loadingGrid ? 'Loading…' : 'Fetch results'}</Button>
            </div>
          </div>
        }
      />

      <section className="pipeline-hero">
        <div className="pipeline-hero-copy">
          <Badge tone={pipelineRun ? 'success' : 'warning'}>{pipelineRun ? pollState || 'SUBMITTED' : 'NOT DEPLOYED'}</Badge>
          <h2>{targetTable}</h2>
          <p>{hasSttm ? 'Run validate_only dry-run first, then execute to materialize governed gold output.' : 'Generate STTM first, then validate and execute from this canvas.'}</p>
          <div className="pipeline-hero-meta">
            <span>Mappings <strong>{mappings.length}</strong></span>
            <span>Validation <strong>{validationPassed ? 'PASSED' : dryRunPhase === 'failed' ? 'FAILED' : dryRunPhase === 'validating' ? 'RUNNING' : 'PENDING'}</strong></span>
            <span>Workflow <strong>{workflowStatus || '—'}</strong></span>
            <span>Framework <strong>Lakeflow DLT</strong></span>
          </div>
        </div>
        <div className="pipeline-hero-donut"><Donut value={validationPassed ? 100 : dryRunPhase === 'validating' ? 55 : dryRunPhase === 'failed' ? 25 : stageProgress} label={validationPassed && !pipelineRun ? 'Validated' : 'Execution'} color={validationPassed ? '#57cf9a' : '#7b93ff'} /><span>{validationPassed && !pipelineRun ? 'Ready to execute' : pollState || dryRunMeta?.state || 'Idle'}</span></div>
      </section>

      <Panel
        title="DLT validation preview"
        subtitle="POST /api/v1/pipelines/dry-run · validate_only without mutating data"
        action={
          <Badge tone={validationPassed ? 'success' : dryRunPhase === 'failed' ? 'danger' : dryRunPhase === 'validating' ? 'info' : 'neutral'}>
            {validationPassed ? 'VALIDATION PASSED' : dryRunPhase === 'failed' ? 'VALIDATION FAILED' : dryRunPhase === 'validating' ? 'VALIDATING' : 'NOT VALIDATED'}
          </Badge>
        }
      >
        {validationPassed ? (
          <div className="pipeline-validation-banner success">
            <CheckCircle2 size={18} />
            <div>
              <strong>Validation passed</strong>
              <span>DLT syntax, table dependencies, and schema contracts verified. Execute pipeline to materialize data.</span>
            </div>
          </div>
        ) : null}
        {dryRunPhase === 'failed' ? (
          <div className="pipeline-validation-banner failed">
            <AlertCircle size={18} />
            <div>
              <strong>Validation failed</strong>
              <span>Databricks compilation error — review the diagnostic output below and fix STTM before revalidating.</span>
            </div>
          </div>
        ) : null}
        {dryRunPhase === 'validating' ? (
          <div className="pipeline-validation-banner running">
            <LoaderCircle size={18} className="spin" />
            <div>
              <strong>Validating pipeline plan</strong>
              <span>Polling dry-run status every 6 seconds against Databricks.</span>
            </div>
          </div>
        ) : null}
        <div className="pipeline-script-editor">
          <div className="pipeline-script-editor-head">
            <Code2 size={16} />
            <span>{dryRunPhase === 'failed' ? 'Compilation diagnostics' : 'Generated PySpark / DLT script'}</span>
          </div>
          <pre className={`pipeline-script-editor-body ${dryRunPhase === 'failed' ? 'error' : ''}`}>
            {dryRunPhase === 'failed'
              ? validationError || 'Unknown validation error.'
              : generatedScript || 'Click Preview to synthesize and validate the DLT pipeline script.'}
          </pre>
        </div>
        {dryRunMeta ? (
          <div className="pipeline-run-card">
            <div><strong>Dry-run pipeline</strong><code>{dryRunMeta.pipelineId}</code></div>
            <div><strong>Validation update</strong><code>{dryRunMeta.updateId}</code></div>
            <div><strong>Status</strong><Badge tone={validationPassed ? 'success' : dryRunPhase === 'failed' ? 'danger' : 'warning'}>{dryRunMeta.state || 'VALIDATING'}</Badge></div>
          </div>
        ) : null}
      </Panel>

      <div className="metrics-grid">
        <MetricCard label="Pipeline ID" value={pipelineRun?.pipelineId ? 'Live' : '—'} change={pipelineRun?.pipelineId?.slice(0, 8) || 'pending'} icon={<Workflow size={20} />} tone="info" footnote={pipelineRun?.pipelineId || 'Deploy to create pipeline'} />
        <MetricCard label="Update run" value={pipelineRun?.updateId ? 'Active' : '—'} change={pipelineRun?.updateId?.slice(0, 8) || 'pending'} icon={<Zap size={20} />} tone="purple" footnote="Databricks pipeline update id" />
        <MetricCard label="Grid rows" value={grid?.totalRows ?? 0} change={`${grid?.columns.length ?? 0} cols`} icon={<Table2 size={20} />} tone="success" footnote={grid?.qualifiedTable || 'Submit pipeline ID for results'} />
        <MetricCard label="Execution state" value={pollState ? 1 : 0} change={pollState || 'WAITING'} icon={<CheckCircle2 size={20} />} tone={pipelineReady ? 'success' : 'warning'} footnote="Polls every 4 seconds in live mode" />
      </div>

      <div className="dashboard-split">
        <Panel title="Pipeline lookup" subtitle="Submit a pipeline ID to query live Databricks table output" action={<Badge tone="info">GET /api/v1/pipelines/results</Badge>}>
          <div className="pipeline-lookup">
            <label>
              <span>Pipeline ID</span>
              <input value={pipelineIdInput} onChange={(event) => setPipelineIdInput(event.target.value)} placeholder={pipelineIdInput ? 'Pipeline ID ready' : 'Enter Databricks pipeline ID'} />
            </label>
            <Button onClick={() => loadResults()} disabled={loadingGrid || !pipelineIdInput.trim()}>{loadingGrid ? <LoaderCircle size={16} className="spin" /> : <Search size={16} />}{loadingGrid ? 'Querying…' : 'Load grid'}</Button>
          </div>
          {pipelineRun ? (
            <div className="pipeline-run-card">
              <div><strong>Update ID</strong><code>{pipelineRun.updateId}</code></div>
              <div><strong>Target table</strong><code>{pipelineRun.targetTable}</code></div>
              <div><strong>Status</strong><Badge tone={pipelineReady ? 'success' : 'warning'}>{pollState || 'SUBMITTED'}</Badge></div>
            </div>
          ) : null}
        </Panel>

        <Panel title="Execution timeline" subtitle="From STTM artifact to governed gold output">
          <div className="pipeline-timeline">
            {[
              { label: 'STTM artifact', detail: hasSttm ? 'Ready' : 'Missing', done: hasSttm },
              { label: 'Dry-run validation', detail: validationPassed ? 'Passed' : dryRunPhase === 'failed' ? 'Failed' : dryRunPhase === 'validating' ? 'Running' : 'Pending', done: validationPassed },
              { label: 'DLT script generated', detail: generatedScript ? 'Synthesized from STTM' : 'Pending', done: Boolean(generatedScript) },
              { label: 'Pipeline executed', detail: pipelineRun?.pipelineId || 'Pending', done: Boolean(pipelineRun) },
              { label: 'Execution complete', detail: pollState || 'Waiting', done: pipelineReady },
              { label: 'Results grid', detail: grid ? `${grid.totalRows} rows` : 'Pending', done: Boolean(grid) },
            ].map((step, index) => (
              <div className={`pipeline-timeline-step ${step.done ? 'done' : ''}`} key={step.label}>
                <div className="pipeline-timeline-marker">{step.done ? <CheckCircle2 size={16} /> : <span>{String(index + 1).padStart(2, '0')}</span>}</div>
                <div><strong>{step.label}</strong><span>{step.detail}</span></div>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <Panel className="canvas-panel" title="Pipeline topology" subtitle="Dynamic DAG from canonical sources, STTM mappings, and live execution state" action={<Badge tone="purple">{dagGraph.edges.length} edges · {dagGraph.nodes.length} nodes</Badge>}>
        <PipelineDag
          graph={dagGraph}
          selectedId={selectedNode?.id ?? null}
          onSelect={(node) => setSelectedId(node.id)}
        />
      </Panel>

      <Panel title="Live pipeline results" subtitle={grid?.qualifiedTable || 'Dynamic Databricks grid driven by pipeline ID'} action={<Badge tone={grid ? 'success' : 'neutral'}>{grid ? `${grid.totalRows} rows` : 'EMPTY'}</Badge>} className="pipeline-grid-panel">
        <DynamicResultsGrid grid={grid} loading={loadingGrid} query={gridQuery} onQueryChange={setGridQuery} />
      </Panel>

      <div className="pipeline-bottom"><Panel title="Selected node" subtitle="Lineage, transforms, and execution metadata"><PipelineNodeDetail node={selectedNode} targetTable={dagGraph.targetTable} mappingCount={dagGraph.mappingCount} /></Panel><Panel title="Execution safeguards" subtitle="Spring Boot owns every mutation and release decision"><div className="guardrail-list"><div><CheckCircle2 size={16} /> Approved source-to-target mapping required</div><div><CheckCircle2 size={16} /> Authorized release evidence is verified</div><div><CheckCircle2 size={16} /> Critical DQ failures route to quarantine</div><div><CheckCircle2 size={16} /> No autonomous workflow-stage transitions</div></div></Panel></div>
    </div>
  )
}

export function Lineage({ canonical }: { canonical: CanonicalizationResult }) {
  const [selected, setSelected] = useState('Customer Identifier')
  const concepts = useMemo(() => canonical.artifact.businessTermCandidates.slice(0, 9), [canonical])

  return (
    <div className="page-stack"><PageHeader eyebrow="ENGINEERING / GOVERNED LINEAGE" title="Requirement-to-product lineage" description="Trace an approved business concept from the BRD through source data, transformations, quality checks, and its final product." action={<Badge tone="success">END-TO-END EVIDENCE CAPTURED</Badge>} />

      <div className="lineage-concepts"><span>TRACE A CONCEPT</span>{concepts.map((concept) => <button type="button" className={selected === concept.name ? 'active' : ''} key={concept.candidateId || concept.name} onClick={() => setSelected(concept.name)}>{concept.name}</button>)}</div>

      <Panel className="lineage-main"><div className="lineage-heading"><GitBranch size={20} /><div><strong>{selected}</strong><span>Business meaning → physical metadata → quality evidence → published data product</span></div></div><div className="lineage-journey">{[
        { eyebrow: 'BUSINESS REQUIREMENT', title: 'Customer identity', detail: 'BR-001 · Customer 360 BRD', className: 'concept' },
        { eyebrow: 'GOVERNED CONCEPT', title: selected, detail: 'Approved Collibra term', className: 'governed' },
        { eyebrow: 'PHYSICAL SOURCE', title: 'core_customer.cust_id', detail: 'customer360_demo.bronze', className: 'physical' },
        { eyebrow: 'TRANSFORM', title: 'TRIM · CAST STRING', detail: 'STTM mapping MAP-001', className: 'transform' },
        { eyebrow: 'QUALITY CONTROL', title: 'Identifier completeness', detail: 'DQ-001 · 99.98% pass', className: 'quality' },
        { eyebrow: 'GOLD PRODUCT', title: 'customer_360.customer_id', detail: 'Approved Customer 360', className: 'product' },
      ].map((node, index) => <div key={node.eyebrow} className="lineage-stop"><article className={`lineage-node lineage-${node.className}`}><span>{node.eyebrow}</span><strong>{node.title}</strong><p>{node.detail}</p></article>{index < 5 && <ChevronRight size={18} />}</div>)}</div></Panel>

      <div className="lineage-evidence-grid"><Panel title="Governance evidence"><div className="evidence-item"><span>Business owner</span><strong>Retail Banking Governance</strong></div><div className="evidence-item"><span>Classification</span><Badge tone="warning">CONFIDENTIAL</Badge></div><div className="evidence-item"><span>Glossary status</span><Badge tone="success">APPROVED</Badge></div><div className="evidence-item"><span>Artifact version</span><code>{canonical.artifact.artifact.artifactVersion}</code></div></Panel><Panel title="Data quality evidence"><Progress value={99} tone="success" label="Completeness" /><Progress value={100} tone="info" label="Uniqueness" /><Progress value={98} tone="purple" label="Referential integrity" /><Progress value={100} tone="success" label="Freshness" /></Panel><Panel title="Operational evidence"><div className="evidence-item"><span>Catalog</span><strong>customer360_demo</strong></div><div className="evidence-item"><span>Pipeline framework</span><strong>Lakeflow</strong></div><div className="evidence-item"><span>Execution control</span><Badge tone="success">SPRING BOOT</Badge></div><div className="evidence-item"><span>Last validated</span><strong>2 minutes ago</strong></div></Panel></div>
    </div>
  )
}
