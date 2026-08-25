import { ApiError } from './errors'
import type { CanonicalArtifact, CanonicalizationResult, LineageEdge, LineageGraph, LineageLayer, LineageNode, MappingRow, ValidationFinding } from './types'

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function asArray<T = Record<string, unknown>>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : []
}

function stringValue(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? value : fallback
}

function createId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`
}

function normalizeNestedArtifact(raw: Record<string, unknown>): CanonicalArtifact {
  const artifact = asRecord(raw.artifact) ?? raw
  const meta = asRecord(artifact.artifact) ?? {}
  const document = asRecord(artifact.document) ?? {}

  return {
    artifact: {
      documentId: stringValue(meta.documentId, createId('DOC')),
      workflowId: stringValue(meta.workflowId, createId('WF')),
      artifactType: stringValue(meta.artifactType, 'CANONICAL_BRD'),
      schemaVersion: stringValue(meta.schemaVersion, '1.0.0'),
      artifactVersion: stringValue(meta.artifactVersion, 'CANONICAL-1.0'),
      status: stringValue(meta.status, stringValue(raw.status, 'SEALED')),
      createdAt: stringValue(meta.createdAt, new Date().toISOString()),
    },
    document: {
      title: stringValue(document.title, stringValue(document.project, 'Business Requirements Document')),
      project: stringValue(document.project),
      businessUnit: stringValue(document.businessUnit),
      version: stringValue(document.version, '1.0'),
      filename: stringValue(document.filename),
      businessOwner: stringValue(document.businessOwner),
    },
    sections: asArray(artifact.sections).map((section, index) => ({
      sectionId: stringValue(section.sectionId, `SEC-${index + 1}`),
      title: stringValue(section.title, `Section ${index + 1}`),
    })),
    businessObjectives: asArray(artifact.businessObjectives).map((objective, index) => ({
      objectiveId: stringValue(objective.objectiveId, `OBJ-${index + 1}`),
      description: stringValue(objective.description),
    })),
    businessEntities: asArray(artifact.businessEntities).map((entity, index) => ({
      entityId: stringValue(entity.entityId, `ENT-${index + 1}`),
      name: stringValue(entity.name, `Entity ${index + 1}`),
      description: stringValue(entity.description),
      attributes: asArray(entity.attributes).map((attribute, attributeIndex) => ({
        attributeId: stringValue(attribute.attributeId, `ATTR-${index + 1}-${attributeIndex + 1}`),
        name: stringValue(attribute.name, `Attribute ${attributeIndex + 1}`),
        entityName: stringValue(attribute.entityName, stringValue(entity.name)),
        dataType: stringValue(attribute.dataType, 'STRING'),
        criticality: stringValue(attribute.criticality, 'Medium'),
        classification: stringValue(attribute.classification, 'Internal'),
      })),
    })),
    businessTermCandidates: asArray(artifact.businessTermCandidates).map((term, index) => ({
      candidateId: stringValue(term.candidateId, `TERM-${index + 1}`),
      name: stringValue(term.name),
      conceptType: stringValue(term.conceptType, 'ATTRIBUTE'),
      relatedEntity: stringValue(term.relatedEntity),
      glossaryStatus: stringValue(term.glossaryStatus, 'PENDING_VALIDATION'),
    })),
    sourceSystems: asArray(artifact.sourceSystems).map((system, index) => ({
      systemId: stringValue(system.systemId, `SYS-${index + 1}`),
      name: stringValue(system.name, `Source system ${index + 1}`),
      description: stringValue(system.description),
    })),
    sourceDatasets: asArray(artifact.sourceDatasets).map((dataset, index) => ({
      datasetId: stringValue(dataset.datasetId, `DS-${index + 1}`),
      catalog: stringValue(dataset.catalog),
      schema: stringValue(dataset.schema),
      table: stringValue(dataset.table),
      qualifiedName: stringValue(dataset.qualifiedName, stringValue(dataset.table, `dataset_${index + 1}`)),
      sourceSystem: stringValue(dataset.sourceSystem),
      businessMeaning: stringValue(dataset.businessMeaning),
    })),
    businessRequirements: asArray(artifact.businessRequirements).map((requirement, index) => ({
      requirementId: stringValue(requirement.requirementId, `BR-${index + 1}`),
      title: stringValue(requirement.title, stringValue(requirement.description, `Requirement ${index + 1}`)),
      description: stringValue(requirement.description),
    })),
    businessRules: asArray(artifact.businessRules).map((rule, index) => ({
      ruleId: stringValue(rule.ruleId, `RULE-${index + 1}`),
      title: stringValue(rule.title, stringValue(rule.description, `Business rule ${index + 1}`)),
      description: stringValue(rule.description),
      relatedEntity: stringValue(rule.relatedEntity),
      relatedAttribute: stringValue(rule.relatedAttribute),
      ruleType: stringValue(rule.ruleType, 'Business'),
      severity: stringValue(rule.severity, 'MEDIUM'),
    })),
    dataQualityRules: asArray(artifact.dataQualityRules).map((rule, index) => ({
      ruleId: stringValue(rule.ruleId, `DQ-${index + 1}`),
      title: stringValue(rule.title, stringValue(rule.description, `Data quality rule ${index + 1}`)),
      description: stringValue(rule.description),
      relatedEntity: stringValue(rule.relatedEntity, stringValue(rule.appliesToDataElement, stringValue(rule.applies_to_data_element))),
      relatedAttribute: stringValue(rule.relatedAttribute),
      ruleType: stringValue(rule.ruleType, stringValue(rule.dimension, 'Quality')),
      severity: stringValue(rule.severity, 'MEDIUM'),
    })),
    validation: asRecord(artifact.validation) as CanonicalArtifact['validation'],
  }
}

function fromGovernedPipelineBrd(raw: Record<string, unknown>, filename?: string): CanonicalizationResult {
  const brd = asRecord(raw.brd)
  if (!brd) throw new ApiError('Backend returned a sealed status without a canonical BRD payload.')

  const documentInfo = asRecord(brd.document) ?? {}
  const criticalDataElements = asArray(brd.critical_data_elements)
  const businessTerms = asArray(brd.business_terms)
  const sourceSystems = asArray(brd.source_systems)
  const dataQualityRules = asArray(brd.data_quality_rules)
  const businessRequirements = asArray(brd.business_requirements)

  const entities = criticalDataElements.map((element, index) => ({
    entityId: `ENT-${index + 1}`,
    name: stringValue(element.name, `Element ${index + 1}`),
    description: stringValue(element.definition),
    attributes: [{
      attributeId: `ATTR-${index + 1}-1`,
      name: stringValue(element.name, `Attribute ${index + 1}`),
      entityName: stringValue(element.name, `Element ${index + 1}`),
      dataType: 'STRING',
      criticality: stringValue(element.mandatory, 'Medium') === 'Yes' ? 'Critical' : 'High',
      classification: stringValue(element.classification, stringValue(element.sensitivity, 'Internal')),
    }],
  }))

  const artifact: CanonicalArtifact = {
    artifact: {
      documentId: createId('DOC'),
      workflowId: createId('WF'),
      artifactType: 'CANONICAL_BRD',
      schemaVersion: '1.0.0',
      artifactVersion: 'CANONICAL-1.0',
      status: stringValue(raw.status, 'SEALED'),
      createdAt: stringValue(asRecord(brd.extraction)?.extracted_at, new Date().toISOString()),
    },
    document: {
      title: stringValue(documentInfo.project, 'Business Requirements Document'),
      project: stringValue(documentInfo.project),
      businessUnit: stringValue(documentInfo.business_unit),
      version: stringValue(documentInfo.version, '1.0'),
      filename,
      businessOwner: stringValue(documentInfo.status),
    },
    sections: [],
    businessObjectives: [],
    businessEntities: entities,
    businessTermCandidates: businessTerms.map((term, index) => ({
      candidateId: `TERM-${index + 1}`,
      name: stringValue(term.term, stringValue(term.name, `Term ${index + 1}`)),
      conceptType: 'ATTRIBUTE',
      relatedEntity: stringValue(term.term, stringValue(term.name)),
      glossaryStatus: 'PENDING_VALIDATION',
    })),
    sourceSystems: sourceSystems.map((system, index) => ({
      systemId: `SYS-${index + 1}`,
      name: stringValue(system.name, `Source system ${index + 1}`),
      description: stringValue(system.description, stringValue(system.type)),
    })),
    sourceDatasets: [],
    businessRequirements: businessRequirements.map((requirement, index) => ({
      requirementId: stringValue(requirement.requirement_id, `BR-${index + 1}`),
      title: stringValue(requirement.statement, `Requirement ${index + 1}`),
      description: stringValue(requirement.statement),
    })),
    businessRules: [],
    dataQualityRules: dataQualityRules.map((rule, index) => ({
      ruleId: stringValue(rule.rule_id, `DQ-${index + 1}`),
      title: stringValue(rule.description, `Data quality rule ${index + 1}`),
      description: stringValue(rule.description),
      relatedEntity: stringValue(rule.applies_to_data_element, stringValue(rule.appliesToDataElement)),
      ruleType: stringValue(rule.dimension, 'Quality'),
      severity: 'HIGH',
    })),
    validation: {
      valid: asArray(raw.violations).length === 0,
      errors: asArray(raw.violations).map((item) => String(item)),
      warnings: [],
    },
  }

  return {
    status: stringValue(raw.status, 'SEALED'),
    seal: stringValue(raw.seal),
    durationMillis: Number(raw.durationMillis ?? raw.duration_millis ?? 0),
    artifact,
    reused: Boolean(raw.reused),
  }
}

export function normalizeCanonicalizationResult(raw: unknown, filename?: string): CanonicalizationResult {
  const data = asRecord(raw)
  if (!data) throw new ApiError('Backend returned an empty canonicalization response.')

  if (data.brd) return fromGovernedPipelineBrd(data, filename)

  const artifactRoot = asRecord(data.artifact)
  if (artifactRoot && (artifactRoot.businessEntities || artifactRoot.sourceSystems || artifactRoot.artifact)) {
    return {
      status: stringValue(data.status, 'SEALED'),
      seal: stringValue(data.seal),
      durationMillis: Number(data.durationMillis ?? data.duration_millis ?? 0),
      artifact: normalizeNestedArtifact(data),
      reused: Boolean(data.reused),
    }
  }

  if (data.businessEntities || data.sourceSystems || data.businessTermCandidates) {
    return {
      status: stringValue(data.status, 'SEALED'),
      seal: stringValue(data.seal),
      durationMillis: Number(data.durationMillis ?? data.duration_millis ?? 0),
      artifact: normalizeNestedArtifact({ artifact: data }),
      reused: Boolean(data.reused),
    }
  }

  throw new ApiError('Unexpected canonicalization response shape from backend.')
}

function normalizeFindingStatus(raw: string): ValidationFinding['status'] {
  const status = raw.toUpperCase()
  if (status.includes('UNAPPROVED') || status.includes('WITHOUT_DEFINITION')) return 'UNAPPROVED'
  if (status.includes('NOT_FOUND') || status.includes('MISSING') || status === 'TERM_NOT_FOUND' || status === 'SOURCE_SYSTEM_NOT_FOUND' || status === 'RULE_NOT_FOUND') return 'MISSING'
  if (status.includes('MATCHED_APPROVED') || status === 'MATCHED' || status === 'FOUND' || status === 'VALIDATED' || status === 'APPROVED') return 'VALIDATED'
  return 'REVIEW'
}

function resolveMatchedAssetType(item: Record<string, unknown>, fallback = '—'): string {
  return stringValue(
    item.matchedAssetType,
    stringValue(
      item.matched_asset_type,
      stringValue(
        item.requestedAssetType,
        stringValue(
          item.requested_asset_type,
          stringValue(item.assetType, stringValue(item.type, fallback)),
        ),
      ),
    ),
  )
}

function mapValidationFinding(item: Record<string, unknown>, index: number, platformFallback: ValidationFinding['platform']): ValidationFinding {
  const findingCategory = stringValue(item.category, stringValue(item.requestedAssetType, '')).toUpperCase()
  const platform: ValidationFinding['platform'] =
    platformFallback === 'Databricks'
    || findingCategory.includes('DATASET')
    || findingCategory.includes('PHYSICAL')
    || findingCategory.includes('DATABRICKS')
    || findingCategory.includes('TABLE')
      ? 'Databricks'
      : 'Collibra'

  const status = normalizeFindingStatus(stringValue(item.status, stringValue(item.findingStatus, 'REVIEW')))

  return {
    id: stringValue(item.findingId, stringValue(item.id, `${platform}-${index + 1}`)),
    asset: stringValue(
      item.requestedName,
      stringValue(item.sourceName, stringValue(item.name, stringValue(item.qualifiedName, 'Governed asset'))),
    ),
    matchedAssetName: stringValue(item.matchedAssetName, stringValue(item.matched_asset_name, stringValue(item.assetName))),
    category: resolveMatchedAssetType(item),
    platform,
    status,
    confidence: Number(item.confidence ?? (status === 'VALIDATED' ? 1 : 0)),
    detail: stringValue(item.reason, stringValue(item.explanation, stringValue(item.message, 'Validated against the live Collibra / Databricks catalog.'))),
    owner: stringValue(item.owner, platform === 'Databricks' ? 'Data Engineering' : 'Data Steward'),
  }
}

function mapNamedBucket(items: unknown[], status: ValidationFinding['status'], platform: ValidationFinding['platform']): ValidationFinding[] {
  return asArray(items).map((raw, index) => {
    const item = asRecord(raw)
    if (item) {
      return {
        ...mapValidationFinding(item, index, platform),
        status,
        confidence: Number(item.confidence ?? (status === 'VALIDATED' ? 1 : 0)),
      }
    }

    return {
      id: `${platform}-${status}-${index + 1}`,
      asset: String(raw),
      matchedAssetName: status === 'VALIDATED' ? String(raw) : '',
      category: platform === 'Databricks' ? 'Physical Table' : '—',
      platform,
      status,
      confidence: status === 'VALIDATED' ? 1 : 0,
      detail: status === 'VALIDATED' ? 'Matched by live governance validation.' : 'Requires steward attention after live validation.',
      owner: platform === 'Databricks' ? 'Data Engineering' : 'Data Steward',
    }
  })
}

function mapPlatformSection(section: Record<string, unknown> | null, platform: ValidationFinding['platform']): ValidationFinding[] {
  if (!section) return []

  const findings = asArray(section.findings).map((item, index) => mapValidationFinding(asRecord(item) ?? {}, index, platform))
  if (findings.length > 0) return findings

  return [
    ...mapNamedBucket(asArray(section.validated), 'VALIDATED', platform),
    ...mapNamedBucket(asArray(section.missing), 'MISSING', platform),
    ...mapNamedBucket(asArray(section.reviewRequired), 'REVIEW', platform),
  ]
}

function findingKey(finding: ValidationFinding): string {
  return `${finding.platform}|${finding.asset.trim().toLowerCase()}`
}

export function adaptWorkflowValidation(raw: unknown): ValidationFinding[] {
  const data = asRecord(raw)
  if (!data) return []

  if (Array.isArray(data.findings) && data.findings.length > 0) {
    return asArray(data.findings).map((item, index) => {
      const finding = asRecord(item) ?? {}
      const matchedType = resolveMatchedAssetType(finding).toUpperCase()
      const platform: ValidationFinding['platform'] =
        matchedType.includes('PHYSICAL') || matchedType.includes('TABLE') || matchedType.includes('DATASET')
          ? 'Databricks'
          : 'Collibra'
      return mapValidationFinding(finding, index, platform)
    })
  }

  const collibra = asRecord(data.collibra)
  const databricks = asRecord(data.databricks)
  if (!collibra && !databricks) return []

  const merged = [
    ...mapPlatformSection(collibra, 'Collibra'),
    ...mapPlatformSection(databricks, 'Databricks'),
  ]

  const seen = new Set<string>()
  return merged.filter((finding) => {
    const key = findingKey(finding)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function synthesizeDatabricksFindings(
  datasets: CanonicalizationResult['artifact']['sourceDatasets'],
  existing: ValidationFinding[],
): ValidationFinding[] {
  if (existing.some((finding) => finding.platform === 'Databricks')) return existing
  if (!datasets.length) return existing

  const synthesized = datasets.map((dataset, index): ValidationFinding => ({
    id: `DBX-PENDING-${index + 1}`,
    asset: dataset.qualifiedName || dataset.table || `dataset_${index + 1}`,
    matchedAssetName: '',
    category: 'Physical Table',
    platform: 'Databricks',
    status: 'REVIEW',
    confidence: 0,
    detail: 'Databricks validation did not return findings for this physical dataset.',
    owner: 'Data Engineering',
  }))

  return [...existing, ...synthesized]
}

export function adaptLineageGraph(raw: unknown): LineageGraph {
  const data = asRecord(raw) ?? {}
  const nodes: LineageNode[] = asArray(data.nodes).map((item, index) => {
    const node = asRecord(item) ?? {}
    const layer = stringValue(node.layer, 'physical') as LineageLayer
    return {
      id: stringValue(node.id, `node-${index + 1}`),
      layer: ['business', 'glossary', 'physical', 'transform', 'quality', 'product'].includes(layer) ? layer : 'physical',
      grain: stringValue(node.grain, 'table'),
      label: stringValue(node.label, `Node ${index + 1}`),
      qualifiedName: stringValue(node.qualifiedName, stringValue(node.label)),
      status: stringValue(node.status, 'READY'),
      owner: stringValue(node.owner, 'Governance Admin'),
      evidence: asRecord(node.evidence) ?? {},
    }
  })
  const edges: LineageEdge[] = asArray(data.edges).map((item, index) => {
    const edge = asRecord(item) ?? {}
    return {
      id: stringValue(edge.id, `edge-${index + 1}`),
      from: stringValue(edge.from),
      to: stringValue(edge.to),
      kind: stringValue(edge.kind, 'mapsTo'),
      mappingId: stringValue(edge.mappingId) || null,
      confidence: Number(edge.confidence ?? 1),
      grain: stringValue(edge.grain, 'table'),
      source: stringValue(edge.source, 'canonical'),
    }
  })
  const summary = asRecord(data.summary) ?? {}
  const narratives = asArray(data.narratives).map((item) => {
    const narrative = asRecord(item) ?? {}
    return {
      nodeId: stringValue(narrative.nodeId),
      title: stringValue(narrative.title),
      detail: stringValue(narrative.detail),
    }
  })
  const rankedPaths = asArray(data.rankedPaths).map((item) => {
    const path = asRecord(item) ?? {}
    return {
      nodeIds: Array.isArray(path.nodeIds) ? path.nodeIds.map((id) => String(id)) : [],
      score: Number(path.score ?? 0),
      label: stringValue(path.label),
    }
  })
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

  return {
    documentId: stringValue(data.documentId),
    workflowId: stringValue(data.workflowId),
    status: stringValue(data.status, 'ASSEMBLED'),
    generatedAt: stringValue(data.generatedAt, new Date().toISOString()),
    unityCatalogOverlay: Boolean(data.unityCatalogOverlay),
    nodes,
    edges,
    summary: {
      nodeCount: Number(summary.nodeCount ?? nodes.length),
      edgeCount: Number(summary.edgeCount ?? edges.length),
      columnEdges: Number(summary.columnEdges ?? columnEdges),
      tableEdges: Number(summary.tableEdges ?? tableEdges),
      missingNodes: Number(summary.missingNodes ?? missingNodes),
      brokenEdges: Number(summary.brokenEdges ?? brokenEdges),
    },
    narratives,
    rankedPaths,
  }
}

export function adaptSttmMappings(raw: unknown): MappingRow[] {
  const data = asRecord(raw)
  if (!data) return []

  const mappings = asArray(data.mappings)
  if (mappings.length === 0) return []

  return mappings.map((item, index) => {
    const mapping = asRecord(item) ?? {}
    const source = asRecord(mapping.source) ?? {}
    const target = asRecord(mapping.target) ?? {}
    const transformation = asRecord(mapping.transformation) ?? {}
    const dq = asArray(mapping.dataQualityControls)
    const firstDq = asRecord(dq[0]) ?? {}
    const statusRaw = stringValue(mapping.status, 'Review').toUpperCase()
    const status: MappingRow['status'] = statusRaw.includes('RESOLVED') || statusRaw === 'MAPPED' ? 'Resolved' : 'Review'

    return {
      id: stringValue(mapping.mappingId, stringValue(mapping.id, `MAP-${index + 1}`)),
      source: stringValue(source.qualifiedName, [stringValue(source.table), stringValue(source.column)].filter(Boolean).join('.') || stringValue(mapping.source as string, 'source')),
      target: stringValue(target.qualifiedName, [stringValue(target.table), stringValue(target.column)].filter(Boolean).join('.') || stringValue(mapping.target as string, 'target')),
      transformation: stringValue(transformation.expression, stringValue(transformation.type, stringValue(transformation.description, 'DIRECT'))),
      rule: stringValue(firstDq.ruleName, stringValue(firstDq.ruleId, stringValue(mapping.rule as string, 'No DQ rule'))),
      status,
    }
  })
}

export function adaptWorkflowBundle(workflow: {
  documentId?: string
  fileName?: string
  status?: string
  canonicalJson?: unknown
  validationJson?: unknown
  sttmJson?: unknown
  lineageJson?: unknown
}) {
  const canonicalRaw = normalizeCanonicalizationResult(
    workflow.canonicalJson ?? { status: 'SEALED', artifact: {} },
    workflow.fileName,
  )
  const canonical: CanonicalizationResult = {
    ...canonicalRaw,
    status: canonicalRaw.status || 'SEALED',
    seal: canonicalRaw.seal || `stored-${stringValue(workflow.documentId, 'artifact')}`,
  }
  const findings = synthesizeDatabricksFindings(
    canonical.artifact.sourceDatasets,
    adaptWorkflowValidation(workflow.validationJson ?? {}),
  )
  const mappings = adaptSttmMappings(workflow.sttmJson ?? {})
  const status = stringValue(workflow.status)
  const nextScreen =
    status.includes('STTM') ? 'sttm' as const
      : status.includes('VALIDATION') || status.includes('APPROVED') ? 'validation' as const
        : 'canonical' as const
  const lineageGraph = workflow.lineageJson ? adaptLineageGraph(workflow.lineageJson) : null

  return { canonical, findings, mappings, workflowStatus: status, nextScreen, sttmJson: workflow.sttmJson ?? null, lineageGraph }
}
