import { useEffect, useState } from 'react'
import { governanceApi } from './api'
import { Login } from './components/Login'
import { Shell } from './components/Shell'
import { ConfirmDialog, Toast } from './components/UI'
import { demoCanonical, createAppSnapshot } from './mock'
import { AuditTrail, Settings } from './pages/Administration'
import { Lineage, MappingStudio, PipelineCanvas } from './pages/Engineering'
import { Approvals, Gaps, Validation } from './pages/Governance'
import { Overview } from './pages/Overview'
import { CanonicalStudio, Intake } from './pages/Specification'
import { ApiError } from './errors'
import { buildLineageGraph } from './lineageGraph'
import type { Activity, AppMode, AppSettings, Approval, BrdWorkflowSummary, CanonicalizationResult, LineageGraph, MappingRow, PipelineRunState, Screen, Tone, ValidationFinding } from './types'

const defaultSettings: AppSettings = {
  mode: import.meta.env.VITE_DEFAULT_MODE === 'demo' ? 'demo' : 'live',
  brdApiBase: import.meta.env.VITE_BRD_API_BASE || '/api/brd-service',
  collibraApiBase: import.meta.env.VITE_COLLIBRA_API_BASE || '/api/collibra-service',
  orchestratorApiBase: import.meta.env.VITE_ORCHESTRATOR_API_BASE || '/api/orchestrator-service',
}

function storedSettings(): AppSettings {
  const modeFromEnv =
    import.meta.env.VITE_DEFAULT_MODE === 'demo'
      ? 'demo'
      : 'live'

  try {
    const raw = localStorage.getItem('aegis-governance-settings')
    const parsed = raw ? (JSON.parse(raw) as Partial<AppSettings>) : {}
    return {
      ...defaultSettings,
      brdApiBase: parsed.brdApiBase ?? defaultSettings.brdApiBase,
      collibraApiBase: parsed.collibraApiBase ?? defaultSettings.collibraApiBase,
      orchestratorApiBase: parsed.orchestratorApiBase ?? defaultSettings.orchestratorApiBase,
      mode: modeFromEnv,
    }
  } catch {
    return defaultSettings
  }
}

export default function App() {
  const [user, setUser] = useState(() => sessionStorage.getItem('aegis-governance-user') || '')
  const [screen, setScreen] = useState<Screen>('overview')
  const [settings, setSettings] = useState<AppSettings>(storedSettings)
  const [canonical, setCanonical] = useState<CanonicalizationResult>(() => createAppSnapshot(storedSettings().mode).canonical)
  const [findings, setFindings] = useState<ValidationFinding[]>(() => createAppSnapshot(storedSettings().mode).findings)
  const [approvals, setApprovals] = useState<Approval[]>(() => createAppSnapshot(storedSettings().mode).approvals)
  const [activity, setActivity] = useState<Activity[]>(() => createAppSnapshot(storedSettings().mode).activity)
  const [mappings, setMappings] = useState<MappingRow[]>(() => createAppSnapshot(storedSettings().mode).mappings)
  const [sttmJson, setSttmJson] = useState<unknown>(null)
  const [pipelineRun, setPipelineRun] = useState<PipelineRunState | null>(null)
  const [workflowStatus, setWorkflowStatus] = useState('')
  const [brds, setBrds] = useState<BrdWorkflowSummary[]>([])
  const [loadingBrds, setLoadingBrds] = useState(false)
  const [selectingBrd, setSelectingBrd] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [validating, setValidating] = useState(false)
  const [generatingSttm, setGeneratingSttm] = useState(false)
  const [sttmConfirmOpen, setSttmConfirmOpen] = useState(false)
  const [toast, setToast] = useState<{ message: string; tone: Tone } | null>(null)
  const [lineageGraph, setLineageGraph] = useState<LineageGraph | null>(() => {
    const snapshot = createAppSnapshot(storedSettings().mode)
    return storedSettings().mode === 'demo'
      ? buildLineageGraph({ canonical: snapshot.canonical, mappings: snapshot.mappings, findings: snapshot.findings })
      : null
  })
  const [generatingLineage, setGeneratingLineage] = useState(false)

  const documentId = canonical.artifact.artifact.documentId

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 5200)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (settings.mode !== 'live') return

    governanceApi.health(settings.brdApiBase)
      .then(() => notify('Connected to backend on port 8088.', 'success'))
      .catch((error) => notify(error instanceof Error ? error.message : 'Backend health check failed.', 'warning'))

    void refreshBrds()
  }, [settings.mode, settings.brdApiBase])

  useEffect(() => {
    if (settings.mode !== 'live' || screen !== 'lineage' || !documentId) return
    let cancelled = false
    governanceApi.getLineage(documentId, settings)
      .then((graph) => {
        if (!cancelled && graph) setLineageGraph(graph)
      })
      .catch((error) => {
        if (cancelled) return
        if (error instanceof ApiError && error.status === 404) return
        notify(error instanceof Error ? error.message : 'Unable to load stored lineage.', 'warning')
      })
    return () => { cancelled = true }
  }, [screen, documentId, settings.mode, settings.brdApiBase])

  useEffect(() => {
    if (settings.mode === 'live' && screen === 'overview') {
      void refreshBrds()
    }
  }, [screen, settings.mode])

  async function refreshBrds() {
    if (settings.mode !== 'live') return
    setLoadingBrds(true)
    try {
      const items = await governanceApi.listBrds(settings)
      setBrds(items)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Unable to load stored BRDs.', 'warning')
    } finally {
      setLoadingBrds(false)
    }
  }

  async function selectBrd(selectedDocumentId: string) {
    if (settings.mode === 'demo') {
      const snapshot = createAppSnapshot('demo')
      setCanonical(snapshot.canonical)
      setFindings(snapshot.findings)
      setMappings(snapshot.mappings)
      setSttmJson(null)
      setPipelineRun(null)
      setLineageGraph(buildLineageGraph({ canonical: snapshot.canonical, mappings: snapshot.mappings, findings: snapshot.findings }))
      setWorkflowStatus('STTM_GENERATED')
      setScreen(selectedDocumentId.includes('payments') ? 'validation' : 'sttm')
      addActivity('Demo BRD selected', `${selectedDocumentId} · Demo workflow restored`, 'info')
      notify('Demo BRD loaded. Continue the guided workflow.', 'success')
      return
    }

    setSelectingBrd(true)
    try {
      const loaded = await governanceApi.loadBrd(selectedDocumentId, settings)
      setCanonical(loaded.canonical)
      setFindings(loaded.findings)
      setMappings(loaded.mappings)
      setSttmJson(loaded.sttmJson)
      setLineageGraph(loaded.lineageGraph)
      setWorkflowStatus(loaded.workflowStatus)
      setScreen(loaded.nextScreen)
      addActivity('BRD selected', `${loaded.canonical.artifact.document?.filename || selectedDocumentId} · Workflow restored from database`, 'success')
      notify(`Loaded ${loaded.canonical.artifact.document?.filename || 'BRD'} · ${loaded.workflowStatus}`, 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Unable to load the selected BRD.', 'danger')
    } finally {
      setSelectingBrd(false)
    }
  }

  function notify(message: string, tone: Tone = 'info') {
    setToast({ message, tone })
  }

  function addActivity(action: string, description: string, tone: Tone = 'info') {
    setActivity((items) => [{ id: crypto.randomUUID(), action, description, actor: user || 'Governance Admin', time: 'Just now', tone }, ...items])
  }

  function updateSettings(value: AppSettings) {
    setSettings(value)
    localStorage.setItem('aegis-governance-settings', JSON.stringify(value))
  }

  function setMode(mode: AppMode) {
    const snapshot = createAppSnapshot(mode)
    updateSettings({ ...settings, mode })
    setCanonical(snapshot.canonical)
    setFindings(snapshot.findings)
    setApprovals(snapshot.approvals)
    setActivity(snapshot.activity)
    setMappings(snapshot.mappings)
    setSttmJson(null)
    setPipelineRun(null)
    setLineageGraph(mode === 'demo'
      ? buildLineageGraph({ canonical: snapshot.canonical, mappings: snapshot.mappings, findings: snapshot.findings })
      : null)
    setWorkflowStatus('')
    notify(mode === 'demo' ? 'Demo mode enabled. All screens use complete local example data.' : 'Live backend enabled. Upload a BRD to load data from port 8088.', mode === 'demo' ? 'info' : 'success')
  }

  async function upload(file: File) {
    if (!/\.(docx|doc|pdf|txt)$/i.test(file.name)) {
      notify('Please upload a DOCX, PDF, DOC, or TXT business requirements document.', 'warning')
      return
    }

    setUploading(true)

    try {
      if (settings.mode === 'demo') {
        await new Promise((resolve) => window.setTimeout(resolve, 1200))
        setCanonical({ ...demoCanonical, artifact: { ...demoCanonical.artifact, document: { ...demoCanonical.artifact.document, filename: file.name } } })
        setLineageGraph(buildLineageGraph({ canonical: { ...demoCanonical, artifact: { ...demoCanonical.artifact, document: { ...demoCanonical.artifact.document, filename: file.name } } }, mappings, findings }))
        setWorkflowStatus('CANONICAL_READY')
        addActivity('BRD canonicalized and sealed', `${file.name} · Canonical specification ready`, 'success')
        notify('BRD successfully canonicalized and sealed. Review the extracted specification.', 'success')
      } else {
        const result = await governanceApi.canonicalize(file, settings)
        setCanonical(result)
        setFindings([])
        setMappings([])
        setSttmJson(null)
        setLineageGraph(null)
        setWorkflowStatus(result.status === 'SEALED' ? 'CANONICAL_READY' : 'QUARANTINED')
        if (result.reused) {
          addActivity('Existing canonical loaded', `${file.name} · Stored specification reused`, 'success')
          notify('This file name already exists. Loaded the stored canonical specification from the database.', 'success')
        } else {
          addActivity('BRD canonicalized and sealed', `${file.name} · Canonical specification ready`, 'success')
          notify('BRD successfully canonicalized and sealed. Review the extracted specification.', 'success')
        }
      }

      setScreen('canonical')
      if (settings.mode === 'live') void refreshBrds()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Document canonicalization failed.', 'danger')
    } finally {
      setUploading(false)
    }
  }

  async function validate() {
    if (settings.mode === 'live' && !documentId) {
      notify('Upload and canonicalize a BRD before running validation.', 'warning')
      return
    }

    setScreen('validation')
    setValidating(true)

    try {
      if (settings.mode === 'demo') {
        await new Promise((resolve) => window.setTimeout(resolve, 1100))
        setWorkflowStatus('VALIDATION_COMPLETED')
        addActivity('Governance validation completed', 'Collibra and Databricks validation finished for the sealed BRD.', 'success')
        notify('Governance validation completed. Review findings, then generate STTM.', 'success')
      } else {
        const { workflow, findings: liveFindings } = await governanceApi.runValidation(
          documentId,
          settings,
          canonical.artifact.sourceDatasets,
        )
        setWorkflowStatus(String(workflow.status || 'VALIDATION_COMPLETED'))
        setLineageGraph(null)
        if (liveFindings.length > 0) {
          setFindings(liveFindings)
        } else {
          notify('Validation completed but no findings were returned by the agent.', 'warning')
        }
        if (workflow.reused) {
          addActivity('Existing validation loaded', `${documentId} · Stored validation JSON reused`, 'success')
          notify('Validation already completed for this document. Loaded stored results from the database.', 'success')
        } else {
          addActivity('Governance validation completed', 'Collibra and Databricks validation finished for the sealed BRD.', 'success')
          notify('Governance validation completed. Results were saved. Review findings, then generate STTM.', 'success')
        }
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Governance validation failed.', 'danger')
    } finally {
      setValidating(false)
    }
  }

  function hasPersistedSttm() {
    return workflowStatus.includes('STTM_GENERATED') || Boolean(sttmJson) || mappings.length > 0
  }

  async function runGenerateSttm(regenerate = false) {
    if (settings.mode === 'live' && !documentId) {
      notify('Upload and validate a BRD before generating STTM.', 'warning')
      return
    }

    setScreen('sttm')
    setGeneratingSttm(true)
    notify(regenerate ? 'Calling STTM service to regenerate mappings…' : 'Calling STTM service to generate mappings…', 'info')

    try {
      if (settings.mode === 'demo') {
        await new Promise((resolve) => window.setTimeout(resolve, 1100))
        setMappings(createAppSnapshot('demo').mappings)
        setLineageGraph(buildLineageGraph({ canonical, mappings: createAppSnapshot('demo').mappings, findings, pipelineRun }))
        setWorkflowStatus('STTM_GENERATED')
        addActivity(regenerate ? 'STTM regenerated' : 'STTM generated', `${documentId || 'demo'} · Source-to-target mappings ready`, 'success')
        notify(regenerate ? 'STTM regenerated successfully.' : 'STTM generated successfully.', 'success')
      } else {
        const { workflow, mappings: liveMappings } = await governanceApi.generateSttm(
          documentId,
          settings,
          user || 'Governance Admin',
          regenerate,
        )
        setWorkflowStatus(String(workflow.status || 'STTM_GENERATED'))
        setMappings(liveMappings)
        setSttmJson(workflow.sttmJson ?? null)
        setLineageGraph(null)
        if (liveMappings.length === 0) {
          notify('STTM generation completed but no mapping rows were returned.', 'warning')
        } else if (workflow.reused && !regenerate) {
          addActivity('Existing STTM loaded', `${documentId} · Stored STTM JSON reused`, 'success')
          notify('STTM already exists for this document. Loaded stored mappings from the database.', 'success')
        } else {
          addActivity(regenerate ? 'STTM regenerated' : 'STTM generated', `${documentId} · Source-to-target mappings updated`, 'success')
          notify(regenerate ? 'STTM regenerated and saved to the database.' : 'STTM generated successfully and saved to the database.', 'success')
        }
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : 'STTM generation failed.', 'danger')
    } finally {
      setGeneratingSttm(false)
    }
  }

  function generateSttm() {
    void runGenerateSttm(false)
  }

  function regenerateSttm() {
    setSttmConfirmOpen(true)
  }

  function handleSttmAction() {
    if (hasPersistedSttm()) {
      regenerateSttm()
      return
    }
    generateSttm()
  }

  function confirmRegenerateSttm() {
    setSttmConfirmOpen(false)
    void runGenerateSttm(true)
  }

  async function runGenerateLineage() {
    setGeneratingLineage(true)
    try {
      if (settings.mode === 'demo') {
        const graph = buildLineageGraph({ canonical, mappings, sttmJson, pipelineRun, findings })
        setLineageGraph(graph)
        addActivity('Lineage graph assembled', `${documentId || 'demo'} · ${graph.summary.nodeCount} nodes · ${graph.summary.edgeCount} edges`, 'success')
        notify('Demo lineage graph assembled from the sealed BRD and STTM mappings.', 'success')
        return
      }
      if (!documentId) {
        notify('Upload and canonicalize a BRD before running the lineage agent.', 'warning')
        return
      }
      notify('Calling Data Lineage Agent to assemble the enterprise graph…', 'info')
      const graph = await governanceApi.generateLineage(documentId, settings)
      setLineageGraph(graph)
      addActivity('Lineage agent completed', `${documentId} · ${graph.summary.nodeCount} nodes · ${graph.summary.edgeCount} edges`, 'success')
      notify(graph.unityCatalogOverlay
        ? 'Lineage graph generated with Unity Catalog overlay and saved.'
        : 'Lineage graph generated from BRD, Collibra, and STTM evidence and saved.', 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Lineage generation failed.', 'danger')
    } finally {
      setGeneratingLineage(false)
    }
  }

  async function decision(id: string, outcome: 'Approved' | 'Rejected') {
    try {
      if (settings.mode === 'live' && outcome === 'Approved' && documentId) {
        await governanceApi.approveValidation(documentId, settings, user || 'Governance Admin')
        setWorkflowStatus('VALIDATION_APPROVED')
      }
      setApprovals((items) => items.map((item) => item.id === id ? { ...item, status: outcome } : item))
      addActivity(`Artifact ${outcome.toLowerCase()}`, `${id} · Explicit human approval evidence recorded`, outcome === 'Approved' ? 'success' : 'warning')
      notify(outcome === 'Approved' ? 'Validation approved. You can generate STTM next.' : `Approval ${id} rejected.`, outcome === 'Approved' ? 'success' : 'warning')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Approval decision failed.', 'danger')
    }
  }

  if (!user) return <Login onLogin={(name) => { sessionStorage.setItem('aegis-governance-user', name); setUser(name) }} />

  return (
    <>
    <Shell screen={screen} navigate={setScreen} user={user} mode={settings.mode} setMode={setMode} collapsed={collapsed} setCollapsed={setCollapsed} onLogout={() => { sessionStorage.removeItem('aegis-governance-user'); setUser('') }} gapCount={findings.filter((finding) => finding.status !== 'VALIDATED').length} approvalCount={approvals.filter((approval) => approval.status === 'Pending').length}>
    {screen === 'overview' && <Overview mode={settings.mode} user={user} canonical={canonical} findings={findings} activity={activity} selectedDocumentId={documentId} brds={brds} loadingBrds={loadingBrds} selectingBrd={selectingBrd} onRefreshBrds={refreshBrds} onSelectBrd={selectBrd} navigate={setScreen} />}
    {screen === 'intake' && <Intake canonical={canonical} onUpload={upload} uploading={uploading} navigate={setScreen} />}
    {screen === 'canonical' && <CanonicalStudio canonical={canonical} navigate={setScreen} notify={notify} onRunValidation={validate} validating={validating} />}
    {screen === 'validation' && <Validation canonical={canonical} findings={findings} validating={validating} generatingSttm={generatingSttm} workflowStatus={workflowStatus} hasPersistedSttm={hasPersistedSttm()} onValidate={validate} onGenerateSttm={handleSttmAction} navigate={setScreen} />}
    {screen === 'gaps' && <Gaps findings={findings} navigate={setScreen} />}
    {screen === 'approvals' && <Approvals approvals={approvals} onDecision={decision} />}
    {screen === 'sttm' && <MappingStudio mappings={mappings} generating={generatingSttm} workflowStatus={workflowStatus} hasPersistedSttm={hasPersistedSttm()} onGenerate={generateSttm} onRegenerate={regenerateSttm} navigate={setScreen} />}
    {screen === 'pipeline' && <PipelineCanvas mode={settings.mode} settings={settings} canonical={canonical} sttmJson={sttmJson} mappings={mappings} workflowStatus={workflowStatus} pipelineRun={pipelineRun} onPipelineRun={setPipelineRun} navigate={setScreen} notify={notify} onActivity={addActivity} />}
    {screen === 'lineage' && <Lineage mode={settings.mode} canonical={canonical} mappings={mappings} sttmJson={sttmJson} pipelineRun={pipelineRun} findings={findings} graph={lineageGraph} generating={generatingLineage} onGenerate={runGenerateLineage} />}
    {screen === 'audit' && <AuditTrail activity={activity} canonical={canonical} mode={settings.mode} />}
    {screen === 'settings' && <Settings settings={settings} onSave={updateSettings} notify={notify} />}
    {toast && <Toast message={toast.message} tone={toast.tone} dismiss={() => setToast(null)} />}
    </Shell>
    <ConfirmDialog
      open={sttmConfirmOpen}
      title="STTM already exists"
      description="This document already has a stored source-to-target mapping. Regenerating will call the STTM service again and replace the current version with the latest result."
      confirmLabel="Yes, regenerate"
      cancelLabel="No, keep existing"
      confirmDisabled={generatingSttm}
      onConfirm={confirmRegenerateSttm}
      onCancel={() => setSttmConfirmOpen(false)}
    />
    </>
  )
}
