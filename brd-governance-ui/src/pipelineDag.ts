import type { CanonicalizationResult, MappingRow, PipelineGridResponse, PipelineRunState, SourceDataset, SourceSystem } from './types'

export type DagLayer = 'source' | 'bronze' | 'silver' | 'gold'
export type DagNodeStatus = 'pending' | 'ready' | 'running' | 'complete' | 'failed'

export interface DagNode {
  id: string
  layer: DagLayer
  title: string
  subtitle: string
  meta: string
  status: DagNodeStatus
  mappingIds: string[]
  transform?: string
  rule?: string
}

export interface DagEdge {
  id: string
  from: string
  to: string
}

export interface PipelineDagGraph {
  nodes: DagNode[]
  edges: DagEdge[]
  layers: Record<DagLayer, DagNode[]>
  targetTable: string
  mappingCount: number
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function stringValue(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? value : fallback
}

function tableKey(qualified: string): string {
  const parts = qualified.split('.').filter(Boolean)
  if (parts.length >= 3) return `${parts[0]}.${parts[1]}.${parts[2]}`
  if (parts.length === 2) return `${parts[0]}.${parts[1]}`
  return qualified
}

function schemaLayer(qualified: string): DagLayer {
  const lower = qualified.toLowerCase()
  if (lower.includes('.gold.') || lower.startsWith('gold.')) return 'gold'
  if (lower.includes('.silver.') || lower.startsWith('silver.')) return 'silver'
  if (lower.includes('.bronze.') || lower.startsWith('bronze.')) return 'bronze'
  return 'silver'
}

function nodeStatus(layer: DagLayer, pollState: string, hasMappings: boolean): DagNodeStatus {
  if (pollState.includes('FAILED')) return layer === 'gold' ? 'failed' : 'pending'
  if (pollState.includes('RUNNING')) {
    if (layer === 'gold') return 'running'
    return 'complete'
  }
  if (pollState.includes('COMPLETED') || pollState.includes('SUCCEEDED')) return 'complete'
  if (hasMappings && (layer === 'source' || layer === 'bronze' || layer === 'silver')) return 'ready'
  return 'pending'
}

function upsertNode(map: Map<string, DagNode>, node: DagNode) {
  const existing = map.get(node.id)
  if (!existing) {
    map.set(node.id, node)
    return
  }
  map.set(node.id, {
    ...existing,
    mappingIds: [...new Set([...existing.mappingIds, ...node.mappingIds])],
    meta: node.meta || existing.meta,
    transform: existing.transform || node.transform,
    rule: existing.rule || node.rule,
  })
}

export function buildPipelineDag(input: {
  canonical: CanonicalizationResult
  mappings: MappingRow[]
  sttmJson: unknown
  pipelineRun: PipelineRunState | null
  pollState: string
  grid: PipelineGridResponse | null
}): PipelineDagGraph {
  const { canonical, mappings, sttmJson, pipelineRun, pollState, grid } = input
  const nodeMap = new Map<string, DagNode>()
  const edges: DagEdge[] = []
  const edgeKeys = new Set<string>()

  const sttm = asRecord(sttmJson)
  const pipelineExecution = asRecord(sttm?.pipelineExecution)
  const targetFromSttm = stringValue(pipelineExecution?.targetTable)
  const targetTable = pipelineRun?.targetTable || grid?.qualifiedTable || targetFromSttm || '—'

  const sourceSystems: SourceSystem[] = canonical.artifact.sourceSystems.length > 0
    ? canonical.artifact.sourceSystems
    : [...new Set(mappings.map((mapping) => mapping.source.split('.')[0]).filter(Boolean))].map((name) => ({
        name,
        description: 'Derived from STTM mappings',
      }))

  sourceSystems.forEach((system, index) => {
    const id = `source-${system.systemId || system.name || index}`
    upsertNode(nodeMap, {
      id,
      layer: 'source',
      title: system.name,
      subtitle: system.description || 'Enterprise source platform',
      meta: `${canonical.artifact.sourceDatasets.filter((dataset) => dataset.sourceSystem === system.name).length || '—'} datasets`,
      status: nodeStatus('source', pollState, mappings.length > 0),
      mappingIds: [],
    })
  })

  const datasets: SourceDataset[] = canonical.artifact.sourceDatasets.length > 0
    ? canonical.artifact.sourceDatasets
    : [...new Map(
        mappings.map((mapping) => {
          const key = tableKey(mapping.source)
          return [key, {
            qualifiedName: key,
            table: key.split('.').pop() || key,
            sourceSystem: mapping.source.split('.')[0] || 'Source',
            catalog: key.split('.')[0] || 'catalog',
            schema: key.split('.')[1] || 'bronze',
          } satisfies SourceDataset]
        }),
      ).values()]

  datasets.forEach((dataset, index) => {
    const id = `bronze-${dataset.datasetId || dataset.qualifiedName || index}`
    upsertNode(nodeMap, {
      id,
      layer: 'bronze',
      title: dataset.table || dataset.qualifiedName,
      subtitle: dataset.businessMeaning || 'Physical ingestion layer',
      meta: dataset.qualifiedName,
      status: nodeStatus('bronze', pollState, mappings.length > 0),
      mappingIds: [],
    })

    const sourceId = [...nodeMap.values()].find(
      (node) => node.layer === 'source' && (node.title === dataset.sourceSystem || !dataset.sourceSystem),
    )?.id
    if (sourceId) {
      const edgeId = `${sourceId}->${id}`
      if (!edgeKeys.has(edgeId)) {
        edgeKeys.add(edgeId)
        edges.push({ id: edgeId, from: sourceId, to: id })
      }
    }
  })

  const silverGroups = new Map<string, { mappings: MappingRow[] }>()
  mappings.forEach((mapping) => {
    const key = tableKey(mapping.target)
    const bucket = silverGroups.get(key) ?? { mappings: [] }
    bucket.mappings.push(mapping)
    silverGroups.set(key, bucket)
  })

  silverGroups.forEach((group, key) => {
    const layer = schemaLayer(key)
    const id = `${layer}-${key}`
    const rules = [...new Set(group.mappings.map((mapping) => mapping.rule).filter(Boolean))]
    upsertNode(nodeMap, {
      id,
      layer,
      title: key.split('.').pop() || key,
      subtitle: group.mappings[0]?.transformation || 'Governed transformation',
      meta: `${group.mappings.length} mapping${group.mappings.length === 1 ? '' : 's'}`,
      status: nodeStatus(layer, pollState, true),
      mappingIds: group.mappings.map((mapping) => mapping.id),
      transform: group.mappings[0]?.transformation,
      rule: rules[0],
    })

    const sourceKey = tableKey(group.mappings[0]?.source || '')
    const bronzeId = [...nodeMap.values()].find(
      (node) => node.layer === 'bronze' && (node.meta === sourceKey || node.title === sourceKey.split('.').pop()),
    )?.id
    if (bronzeId) {
      const edgeId = `${bronzeId}->${id}`
      if (!edgeKeys.has(edgeId)) {
        edgeKeys.add(edgeId)
        edges.push({ id: edgeId, from: bronzeId, to: id })
      }
    }
  })

  if (targetTable && targetTable !== '—') {
    const goldId = `gold-${targetTable}`
    const rowMeta = grid?.totalRows ? `${grid.totalRows.toLocaleString()} rows materialized` : 'Awaiting pipeline results'
    upsertNode(nodeMap, {
      id: goldId,
      layer: 'gold',
      title: targetTable.split('.').pop() || targetTable,
      subtitle: targetTable,
      meta: rowMeta,
      status: nodeStatus('gold', pollState, mappings.length > 0),
      mappingIds: mappings.map((mapping) => mapping.id),
    })

    const silverNodes = [...nodeMap.values()].filter((node) => node.layer === 'silver')
    silverNodes.forEach((silverNode) => {
      const edgeId = `${silverNode.id}->${goldId}`
      if (!edgeKeys.has(edgeId)) {
        edgeKeys.add(edgeId)
        edges.push({ id: edgeId, from: silverNode.id, to: goldId })
      }
    })

    if (grid && grid.totalRows > 0) {
      const qualityId = `gold-quality-${targetTable}`
      upsertNode(nodeMap, {
        id: qualityId,
        layer: 'gold',
        title: `${targetTable.split('.').pop()}_quality`,
        subtitle: 'Trust and quality metrics',
        meta: `${grid.columns.length} columns verified`,
        status: 'complete',
        mappingIds: [],
      })
      const edgeId = `${goldId}->${qualityId}`
      if (!edgeKeys.has(edgeId)) {
        edgeKeys.add(edgeId)
        edges.push({ id: edgeId, from: goldId, to: qualityId })
      }
    }
  }

  const nodes = [...nodeMap.values()]
  const layers: Record<DagLayer, DagNode[]> = {
    source: nodes.filter((node) => node.layer === 'source'),
    bronze: nodes.filter((node) => node.layer === 'bronze'),
    silver: nodes.filter((node) => node.layer === 'silver'),
    gold: nodes.filter((node) => node.layer === 'gold'),
  }

  return {
    nodes,
    edges,
    layers,
    targetTable,
    mappingCount: mappings.length,
  }
}

export function layerLabel(layer: DagLayer): string {
  if (layer === 'source') return 'SOURCE SYSTEMS'
  if (layer === 'bronze') return 'BRONZE'
  if (layer === 'silver') return 'SILVER + DQ'
  return 'GOLD DATA PRODUCT'
}

export function layerCaption(layer: DagLayer): string {
  if (layer === 'source') return 'Enterprise applications'
  if (layer === 'bronze') return 'Raw governed ingestion'
  if (layer === 'silver') return 'Conformance and controls'
  return 'Approved business output'
}
