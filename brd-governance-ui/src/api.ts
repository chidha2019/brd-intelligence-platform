import { normalizeCanonicalizationResult, adaptWorkflowValidation, adaptSttmMappings, synthesizeDatabricksFindings, adaptWorkflowBundle, adaptLineageGraph } from './backendAdapter'
export { ApiError } from './errors'
import { ApiError } from './errors'
import type { AppSettings, BrdWorkflowSummary, CanonicalizationResult, LineageGraph, MappingRow, PipelineDeployment, PipelineDryRunStatus, PipelineGridResponse, ValidationFinding } from './types'

export interface WorkflowView {
  workflowId?: string
  documentId?: string
  fileName?: string
  canonicalJson?: unknown
  validationJson?: unknown
  sttmJson?: unknown
  lineageJson?: unknown
  status?: string
  approvedBy?: string
  approvedAt?: string
  createdAt?: string
  updatedAt?: string
  reused?: boolean
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response

  try {
    response = await fetch(url, init)
  } catch {
    throw new ApiError(`Unable to reach ${url}. Confirm the backend is running on port 8088 and the Vite proxy is configured.`)
  }

  if (!response.ok) {
    const body = await response.text()
    throw new ApiError(`Request failed with HTTP ${response.status}: ${body.slice(0, 350)}`, response.status)
  }

  if (response.status === 204) return undefined as T

  const body = await response.text()
  if (!body.trim()) {
    throw new ApiError('Backend returned an empty response body. Verify the BRD service completed extraction successfully.')
  }

  try {
    return JSON.parse(body) as T
  } catch {
    throw new ApiError(`Backend returned a non-JSON response: ${body.slice(0, 350)}`)
  }
}

function json(method: string, body: unknown): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
}

function documentBase(settings: AppSettings, documentId: string) {
  return `${settings.brdApiBase}/api/v1/brd/documents/${documentId}`
}

function pipelineBase(settings: AppSettings) {
  return `${settings.brdApiBase}/api/v1/pipelines`
}

export const governanceApi = {
  async canonicalize(file: File, settings: AppSettings, workflowId?: string) {
    const body = new FormData()
    body.append('file', file)
    if (workflowId) body.append('workflowId', workflowId)

    const raw = await request<unknown>(
      `${settings.brdApiBase}/api/v1/brd/documents/canonicalize`,
      { method: 'POST', body },
    )

    return normalizeCanonicalizationResult(raw, file.name)
  },

  previewSections(file: File, settings: AppSettings) {
    const body = new FormData()
    body.append('file', file)

    return request<Record<string, unknown>>(
      `${settings.brdApiBase}/api/v1/brd/documents/sections/preview`,
      { method: 'POST', body },
    )
  },

  getCanonical(documentId: string, settings: AppSettings) {
    return request<CanonicalizationResult>(
      `${documentBase(settings, documentId)}/canonical`,
    )
  },

  async runValidation(documentId: string, settings: AppSettings, datasets: CanonicalizationResult['artifact']['sourceDatasets'] = []): Promise<{ workflow: WorkflowView; findings: ValidationFinding[] }> {
    const workflow = await request<WorkflowView>(
      `${documentBase(settings, documentId)}/validate`,
      { method: 'POST' },
    )
    const findings = synthesizeDatabricksFindings(
      datasets,
      adaptWorkflowValidation(workflow.validationJson ?? workflow),
    )
    return { workflow, findings }
  },

  approveValidation(documentId: string, settings: AppSettings, approvedBy: string) {
    return request<WorkflowView>(
      `${documentBase(settings, documentId)}/approve`,
      json('POST', { approvedBy }),
    )
  },

  getWorkflow(documentId: string, settings: AppSettings) {
    return request<WorkflowView>(documentBase(settings, documentId))
  },

  listBrds(settings: AppSettings) {
    return request<BrdWorkflowSummary[]>(`${settings.brdApiBase}/api/v1/brd/documents`)
  },

  async loadBrd(documentId: string, settings: AppSettings) {
    const workflow = await this.getWorkflow(documentId, settings)
    return adaptWorkflowBundle(workflow)
  },

  async generateSttm(documentId: string, settings: AppSettings, approvedBy = 'Governance Admin', regenerate = false) {
    const params = new URLSearchParams({ approvedBy })
    if (regenerate) params.set('regenerate', 'true')
    const workflow = await request<WorkflowView>(
      `${documentBase(settings, documentId)}/sttm/generate?${params.toString()}`,
      { method: 'POST' },
    )

    return {
      workflow,
      mappings: adaptSttmMappings(workflow.sttmJson ?? workflow),
    }
  },

  async getSttm(documentId: string, settings: AppSettings): Promise<MappingRow[]> {
    const sttm = await request<unknown>(`${documentBase(settings, documentId)}/sttm`)
    return adaptSttmMappings(sttm)
  },

  async generateLineage(documentId: string, settings: AppSettings) {
    const graph = await request<unknown>(`${documentBase(settings, documentId)}/lineage/generate`, { method: 'POST' })
    return adaptLineageGraph(graph)
  },

  async getLineage(documentId: string, settings: AppSettings): Promise<LineageGraph | null> {
    try {
      const graph = await request<unknown>(`${documentBase(settings, documentId)}/lineage`)
      return adaptLineageGraph(graph)
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null
      throw error
    }
  },

  deployPipeline(sttmJson: unknown, settings: AppSettings, mock = false) {
    const url = mock
      ? `${pipelineBase(settings)}/deploy-and-start-mock`
      : `${pipelineBase(settings)}/deploy-and-start`
    return request<PipelineDeployment>(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: typeof sttmJson === 'string' ? sttmJson : JSON.stringify(sttmJson ?? {}),
    })
  },

  dryRunPipeline(sttmJson: unknown, settings: AppSettings) {
    return request<PipelineDeployment>(`${pipelineBase(settings)}/dry-run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: typeof sttmJson === 'string' ? sttmJson : JSON.stringify(sttmJson ?? {}),
    })
  },

  pollDryRunStatus(pipelineId: string, updateId: string, settings: AppSettings) {
    return request<PipelineDryRunStatus>(`${pipelineBase(settings)}/dry-run/status/${pipelineId}/${updateId}`)
  },

  pollPipelineStatus(pipelineId: string, updateId: string, settings: AppSettings) {
    return request<{ state: string }>(`${pipelineBase(settings)}/status/${pipelineId}/${updateId}`)
  },

  fetchPipelineResults(pipelineId: string, settings: AppSettings, limit = 100) {
    const params = new URLSearchParams({ pipelineId, limit: String(limit) })
    return request<PipelineGridResponse>(`${pipelineBase(settings)}/results?${params.toString()}`)
  },

  health(base: string) {
    return request<Record<string, unknown>>(`${base}/actuator/health`)
  },
}
