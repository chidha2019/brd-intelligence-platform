import type {
  CanonicalizationResult,
  LineageEdge,
  LineageGraph,
  LineageLayer,
  LineageNode,
  MappingRow,
  PipelineRunState,
  ValidationFinding,
} from './types'

type NodeMap = Map<string, LineageNode>

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function asArray(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return []
  return value.map((item) => asRecord(item) ?? { value: item })
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? value : fallback
}

function slug(primary: string, fallback = ''): string {
  const raw = text(primary, fallback).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return raw || 'node'
}

function lastSegment(value: string): string {
  const parts = value.split('.')
  return parts[parts.length - 1] || value
}

function join(...parts: string[]): string {
  return parts.filter((part) => part && part.trim()).join('.')
}

function evidence(...pairs: unknown[]): Record<string, unknown> {
  const map: Record<string, unknown> = {}
  for (let index = 0; index + 1 < pairs.length; index += 2) {
    if (pairs[index] != null && pairs[index + 1] != null) {
      map[String(pairs[index])] = pairs[index + 1]
    }
  }
  return map
}

function statusFor(findings: Map<string, string>, name: string, fallback: string): string {
  if (!name) return fallback || 'READY'
  return findings.get(name.trim().toLowerCase()) || fallback || 'READY'
}

function put(nodes: NodeMap, node: LineageNode) {
  if (!nodes.has(node.id)) nodes.set(node.id, node)
}

function connect(
  edges: LineageEdge[],
  keys: Set<string>,
  from: string | null | undefined,
  to: string | null | undefined,
  kind: string,
  mappingId: string | null,
  confidence: number,
  grain: string,
  source: string,
) {
  if (!from || !to || from === to) return
  const key = `${from}->${to}:${kind}:${grain}`
  if (keys.has(key)) return
  keys.add(key)
  edges.push({ id: key, from, to, kind, mappingId, confidence, grain, source })
}

function firstNodeByLabel(nodes: NodeMap, label: string): string | null {
  const needle = label.trim().toLowerCase()
  if (!needle) return null
  for (const node of nodes.values()) {
    if (node.label.toLowerCase() === needle || node.qualifiedName.toLowerCase() === needle) return node.id
  }
  return null
}

function summarize(nodes: LineageNode[], edges: LineageEdge[]) {
  const ids = new Set(nodes.map((node) => node.id))
  let columnEdges = 0
  let tableEdges = 0
  let brokenEdges = 0
  let missingNodes = 0
  for (const node of nodes) {
    if (node.status.toUpperCase() === 'MISSING' || node.status.toUpperCase() === 'BROKEN') missingNodes += 1
  }
  for (const edge of edges) {
    if (String(edge.grain).toLowerCase() === 'column') columnEdges += 1
    else tableEdges += 1
    if (!ids.has(edge.from) || !ids.has(edge.to)) brokenEdges += 1
  }
  return { nodeCount: nodes.length, edgeCount: edges.length, columnEdges, tableEdges, missingNodes, brokenEdges }
}

function indexFindings(findings: ValidationFinding[]): Map<string, string> {
  const index = new Map<string, string>()
  for (const finding of findings) {
    if (finding.asset) index.set(finding.asset.trim().toLowerCase(), finding.status)
    if (finding.matchedAssetName) index.set(finding.matchedAssetName.trim().toLowerCase(), finding.status)
  }
  return index
}

function splitQualified(value: string): { table: string; column: string; qualified: string } {
  const parts = value.split('.').filter(Boolean)
  if (parts.length <= 1) return { table: value, column: '', qualified: value }
  const column = parts[parts.length - 1]
  const table = parts.slice(0, -1).join('.')
  return { table, column, qualified: value }
}

function mappingRecords(sttmJson: unknown, mappings: MappingRow[]): Record<string, unknown>[] {
  const root = asRecord(sttmJson)
  const fromJson = asArray(root?.mappings)
  if (fromJson.length > 0) return fromJson
  return mappings.map((row) => {
    const source = splitQualified(row.source)
    const target = splitQualified(row.target)
    return {
      mappingId: row.id,
      status: row.status,
      source: { qualifiedName: row.source, table: source.table, column: source.column },
      target: { qualifiedName: row.target, table: target.table, column: target.column },
      transformation: { expression: row.transformation, type: row.transformation },
      dataQualityControls: row.rule ? [{ ruleId: row.id, ruleName: row.rule }] : [],
    }
  })
}

function qualifiedOf(field: Record<string, unknown> | null): string {
  if (!field) return ''
  return text(
    field.qualifiedName,
    join(text(field.catalog), text(field.schema), text(field.table), text(field.column)),
  )
}

function tableOf(field: Record<string, unknown> | null, qualified: string): string {
  const table = join(text(field?.catalog), text(field?.schema), text(field?.table))
  if (table) return table
  const parts = qualified.split('.')
  if (parts.length >= 3) return parts.slice(0, 3).join('.')
  return splitQualified(qualified).table
}

function ensureTable(nodes: NodeMap, layer: LineageLayer, table: string, qualified: string, findings: Map<string, string>) {
  const tableName = text(table, splitQualified(qualified).table)
  const id = `${layer}-table-${slug(tableName, tableName)}`
  put(nodes, {
    id,
    layer,
    grain: 'table',
    label: lastSegment(tableName),
    qualifiedName: tableName,
    status: statusFor(findings, tableName, 'READY'),
    owner: 'Data Engineering',
    evidence: evidence('kind', `${layer}-table`),
  })
  return id
}

export function emptyLineageGraph(documentId = '', workflowId = ''): LineageGraph {
  return {
    documentId,
    workflowId,
    status: 'EMPTY',
    generatedAt: new Date().toISOString(),
    unityCatalogOverlay: false,
    nodes: [],
    edges: [],
    summary: { nodeCount: 0, edgeCount: 0, columnEdges: 0, tableEdges: 0, missingNodes: 0, brokenEdges: 0 },
    narratives: [],
    rankedPaths: [],
  }
}

export function buildLineageGraph({
  canonical,
  mappings,
  sttmJson,
  pipelineRun,
  findings = [],
}: {
  canonical: CanonicalizationResult
  mappings: MappingRow[]
  sttmJson?: unknown
  pipelineRun?: PipelineRunState | null
  findings?: ValidationFinding[]
}): LineageGraph {
  const artifact = canonical.artifact
  const nodes: NodeMap = new Map()
  const edges: LineageEdge[] = []
  const keys = new Set<string>()
  const findingStatus = indexFindings(findings)
  const owner = artifact.document?.businessOwner || 'Governance Admin'
  const requirements = artifact.businessRequirements || []
  const entities = artifact.businessEntities || []
  const terms = artifact.businessTermCandidates || []
  const datasets = artifact.sourceDatasets || []
  const dqRules = artifact.dataQualityRules || []

  for (const requirement of requirements) {
    const id = `business-req-${slug(requirement.requirementId || '', requirement.title)}`
    put(nodes, {
      id,
      layer: 'business',
      grain: 'concept',
      label: requirement.title,
      qualifiedName: requirement.requirementId || requirement.title,
      status: 'READY',
      owner,
      evidence: evidence('kind', 'requirement', 'requirementId', requirement.requirementId || ''),
    })
  }

  for (const entity of entities) {
    const entityId = `business-ent-${slug(entity.entityId || '', entity.name)}`
    put(nodes, {
      id: entityId,
      layer: 'business',
      grain: 'concept',
      label: entity.name,
      qualifiedName: entity.name,
      status: statusFor(findingStatus, entity.name, 'READY'),
      owner,
      evidence: evidence('kind', 'entity', 'entityId', entity.entityId || ''),
    })
    if (requirements[0]) {
      connect(edges, keys, `business-req-${slug(requirements[0].requirementId || '', requirements[0].title)}`, entityId, 'requires', null, 1, 'concept', 'canonical')
    }
    for (const attribute of entity.attributes) {
      const attrId = `business-attr-${slug(attribute.attributeId || '', attribute.name)}`
      put(nodes, {
        id: attrId,
        layer: 'business',
        grain: 'column',
        label: attribute.name,
        qualifiedName: join(entity.name, attribute.name),
        status: statusFor(findingStatus, attribute.name, 'READY'),
        owner,
        evidence: evidence('kind', 'attribute', 'entity', entity.name, 'dataType', attribute.dataType || '', 'classification', attribute.classification || ''),
      })
      connect(edges, keys, entityId, attrId, 'requires', null, 1, 'column', 'canonical')
    }
  }

  for (const term of terms) {
    const glossaryId = `glossary-${slug(term.candidateId || '', term.name)}`
    put(nodes, {
      id: glossaryId,
      layer: 'glossary',
      grain: 'concept',
      label: term.name,
      qualifiedName: term.name,
      status: statusFor(findingStatus, term.name, term.glossaryStatus || 'PENDING'),
      owner,
      evidence: evidence('kind', 'glossary', 'conceptType', term.conceptType || '', 'relatedEntity', term.relatedEntity || '', 'collibraStatus', term.glossaryStatus || ''),
    })
    const related = firstNodeByLabel(nodes, term.relatedEntity || '')
    if (related) connect(edges, keys, related, glossaryId, 'representedBy', null, 1, 'concept', 'canonical')
  }

  for (const dataset of datasets) {
    const qualified = text(dataset.qualifiedName, dataset.table || '')
    const tableId = `physical-table-${slug(qualified, dataset.table || '')}`
    put(nodes, {
      id: tableId,
      layer: 'physical',
      grain: 'table',
      label: text(dataset.table, lastSegment(qualified)),
      qualifiedName: qualified,
      status: statusFor(findingStatus, qualified, statusFor(findingStatus, dataset.table || '', 'REVIEW')),
      owner: 'Data Engineering',
      evidence: evidence('kind', 'physical-table', 'catalog', dataset.catalog || '', 'schema', dataset.schema || '', 'sourceSystem', dataset.sourceSystem || '', 'businessMeaning', dataset.businessMeaning || ''),
    })
    const meaning = firstNodeByLabel(nodes, dataset.businessMeaning || '')
    if (meaning) connect(edges, keys, meaning, tableId, 'representedBy', null, 0.85, 'table', 'canonical')
  }

  const mappingList = mappingRecords(sttmJson, mappings)
  mappingList.forEach((mapping, index) => {
    const mappingId = text(mapping.mappingId, `MAP-${index + 1}`)
    const source = asRecord(mapping.source)
    const target = asRecord(mapping.target)
    const transformation = asRecord(mapping.transformation)
    const sourceQualified = qualifiedOf(source)
    const targetQualified = qualifiedOf(target)
    const expression = text(transformation?.expression, text(transformation?.type, 'DIRECT'))
    const mappingStatus = text(mapping.status, 'Review')
    const nodeStatus = mappingStatus.toUpperCase().includes('RESOLVED') || mappingStatus.toUpperCase() === 'MAPPED' ? 'VALIDATED' : 'REVIEW'
    const sourceTable = tableOf(source, sourceQualified)
    const targetTable = tableOf(target, targetQualified)
    const sourceCol = text(source?.column)
    const targetCol = text(target?.column)
    const physicalTableId = ensureTable(nodes, 'physical', sourceTable, sourceQualified || sourceTable, findingStatus)
    const productTableId = ensureTable(nodes, 'product', targetTable, targetQualified || targetTable, findingStatus)

    let physicalColId: string | null = null
    if (sourceCol) {
      physicalColId = `physical-col-${slug(sourceQualified, sourceCol)}`
      put(nodes, {
        id: physicalColId,
        layer: 'physical',
        grain: 'column',
        label: sourceCol,
        qualifiedName: sourceQualified,
        status: nodeStatus,
        owner: 'Data Engineering',
        evidence: evidence('kind', 'source-column', 'table', sourceTable, 'dataType', text(source?.dataType)),
      })
      connect(edges, keys, physicalTableId, physicalColId, 'requires', mappingId, 1, 'column', 'sttm')
    }

    const transformId = `transform-${slug(mappingId, expression)}`
    put(nodes, {
      id: transformId,
      layer: 'transform',
      grain: 'column',
      label: expression,
      qualifiedName: mappingId,
      status: nodeStatus,
      owner: 'Mapping Agent',
      evidence: evidence('kind', 'transform', 'mappingId', mappingId, 'type', text(transformation?.type, 'DIRECT'), 'expression', expression, 'businessAttribute', text(mapping.businessAttribute), 'businessEntity', text(mapping.businessEntity)),
    })

    let productColId: string | null = null
    if (targetCol) {
      productColId = `product-col-${slug(targetQualified, targetCol)}`
      put(nodes, {
        id: productColId,
        layer: 'product',
        grain: 'column',
        label: targetCol,
        qualifiedName: targetQualified,
        status: nodeStatus,
        owner: 'Data Engineering',
        evidence: evidence('kind', 'target-column', 'table', targetTable, 'dataType', text(target?.dataType)),
      })
      connect(edges, keys, productColId, productTableId, 'publishes', mappingId, 1, 'table', 'sttm')
    }

    connect(edges, keys, physicalColId || physicalTableId, transformId, 'mapsTo', mappingId, 1, physicalColId ? 'column' : 'table', 'sttm')
    connect(edges, keys, transformId, productColId || productTableId, 'transforms', mappingId, 1, productColId ? 'column' : 'table', 'sttm')
    connect(edges, keys, physicalTableId, productTableId, 'mapsTo', mappingId, 1, 'table', 'sttm')

    const businessNode = firstNodeByLabel(nodes, text(mapping.businessAttribute)) || firstNodeByLabel(nodes, text(mapping.businessEntity))
    if (businessNode) {
      connect(edges, keys, businessNode, physicalColId || physicalTableId, 'representedBy', mappingId, 1, 'column', 'sttm')
    }

    for (const control of asArray(mapping.dataQualityControls)) {
      const ruleId = text(control.ruleId, text(control.ruleName, `DQ-${index + 1}`))
      const qualityId = `quality-${slug(ruleId, text(control.ruleName))}`
      put(nodes, {
        id: qualityId,
        layer: 'quality',
        grain: 'column',
        label: text(control.ruleName, ruleId),
        qualifiedName: ruleId,
        status: nodeStatus,
        owner: 'Data Quality Office',
        evidence: evidence('kind', 'quality-control', 'severity', text(control.severity), 'expression', text(control.expression), 'mappingId', mappingId),
      })
      connect(edges, keys, qualityId, productColId || productTableId, 'checks', mappingId, 1, 'column', 'sttm')
    }

    const attributeName = text(mapping.businessAttribute)
    for (const rule of dqRules) {
      if (!attributeName) continue
      if (rule.relatedAttribute?.toLowerCase() !== attributeName.toLowerCase() && rule.title.toLowerCase() !== attributeName.toLowerCase()) continue
      const qualityId = `quality-${slug(rule.ruleId || '', rule.title)}`
      put(nodes, {
        id: qualityId,
        layer: 'quality',
        grain: 'column',
        label: rule.title,
        qualifiedName: rule.ruleId || rule.title,
        status: statusFor(findingStatus, rule.title, 'READY'),
        owner: 'Data Quality Office',
        evidence: evidence('kind', 'canonical-quality', 'severity', rule.severity || '', 'ruleType', rule.ruleType || ''),
      })
      connect(edges, keys, qualityId, productColId || productTableId, 'checks', mappingId, 1, 'column', 'canonical')
    }
  })

  const goldTable = text(
    pipelineRun?.targetTable,
    text(asRecord(sttmJson)?.pipelineExecution && asRecord(asRecord(sttmJson)?.pipelineExecution)?.targetTable, mappingList.length ? tableOf(asRecord(mappingList[mappingList.length - 1].target), qualifiedOf(asRecord(mappingList[mappingList.length - 1].target))) : ''),
  )
  if (goldTable) {
    const productId = `product-table-${slug(goldTable, goldTable)}`
    put(nodes, {
      id: productId,
      layer: 'product',
      grain: 'table',
      label: lastSegment(goldTable),
      qualifiedName: goldTable,
      status: pipelineRun?.state || 'READY',
      owner: 'Data Engineering',
      evidence: evidence('kind', 'gold-product', 'pipelineTarget', goldTable, 'pipelineState', pipelineRun?.state || ''),
    })
    for (const node of nodes.values()) {
      if (node.layer === 'product' && node.grain === 'column') {
        connect(edges, keys, node.id, productId, 'publishes', null, 1, 'table', 'sttm')
      }
    }
  }

  const nodeList = [...nodes.values()]
  return {
    documentId: artifact.artifact.documentId,
    workflowId: artifact.artifact.workflowId,
    status: 'ASSEMBLED',
    generatedAt: new Date().toISOString(),
    unityCatalogOverlay: false,
    nodes: nodeList,
    edges,
    summary: summarize(nodeList, edges),
    narratives: [],
    rankedPaths: [],
  }
}

export function lineageImpact(graph: LineageGraph, nodeId: string) {
  const upstream = new Set<string>()
  const downstream = new Set<string>()
  const incoming = new Map<string, string[]>()
  const outgoing = new Map<string, string[]>()
  for (const edge of graph.edges) {
    incoming.set(edge.to, [...(incoming.get(edge.to) || []), edge.from])
    outgoing.set(edge.from, [...(outgoing.get(edge.from) || []), edge.to])
  }

  function walk(start: string, dirs: Map<string, string[]>, seen: Set<string>) {
    const stack = [...(dirs.get(start) || [])]
    while (stack.length) {
      const current = stack.pop()!
      if (seen.has(current)) continue
      seen.add(current)
      stack.push(...(dirs.get(current) || []))
    }
  }

  walk(nodeId, incoming, upstream)
  walk(nodeId, outgoing, downstream)
  const related = new Set([nodeId, ...upstream, ...downstream])
  const pathEdges = graph.edges.filter((edge) => related.has(edge.from) && related.has(edge.to))
  return { upstream: [...upstream], downstream: [...downstream], related, pathEdges }
}

export function visibleLineage(graph: LineageGraph, grain: 'table' | 'column') {
  const nodes = graph.nodes.filter((node) => grain === 'column' || node.grain !== 'column')
  const ids = new Set(nodes.map((node) => node.id))
  const edges = graph.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to) && (grain === 'column' || edge.grain !== 'column'))
  return { nodes, edges }
}

export function conceptNodes(graph: LineageGraph) {
  return graph.nodes.filter((node) => node.layer === 'glossary' || (node.layer === 'business' && node.grain === 'concept'))
}
