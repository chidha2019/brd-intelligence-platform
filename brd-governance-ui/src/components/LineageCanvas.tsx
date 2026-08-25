import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from 'react'
import {
  BookOpen,
  CircleDot,
  Columns3,
  Database,
  FileText,
  GitBranch,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
  Table2,
  Workflow,
} from 'lucide-react'
import { conceptNodes, lineageImpact, visibleLineage } from '../lineageGraph'
import type { LineageGraph, LineageLayer, LineageNode, PipelineRunState } from '../types'
import { Badge, Button, EmptyState } from './UI'

const layerOrder: LineageLayer[] = ['business', 'glossary', 'physical', 'transform', 'quality', 'product']

const layerMeta: Record<LineageLayer, { label: string; caption: string; icon: typeof FileText }> = {
  business: { label: 'Requirement', caption: 'Business need', icon: FileText },
  glossary: { label: 'Glossary', caption: 'Governed term', icon: BookOpen },
  physical: { label: 'Physical', caption: 'Table and column', icon: Database },
  transform: { label: 'Transform', caption: 'STTM mapping', icon: Workflow },
  quality: { label: 'Quality', caption: 'DQ control', icon: ShieldCheck },
  product: { label: 'Product', caption: 'Gold output', icon: Sparkles },
}

function statusTone(status: string) {
  const value = status.toUpperCase()
  if (value.includes('VALID') || value.includes('READY') || value.includes('APPROV') || value.includes('COMPLETE')) return 'success' as const
  if (value.includes('MISSING') || value.includes('BROKEN') || value.includes('FAIL')) return 'danger' as const
  if (value.includes('REVIEW') || value.includes('PENDING')) return 'warning' as const
  return 'info' as const
}

function evidenceText(node: LineageNode | null, key: string, fallback = '') {
  if (!node) return fallback
  const value = node.evidence[key]
  return value == null || value === '' ? fallback : String(value)
}

function nodeCenter(element: HTMLElement, container: DOMRect) {
  const rect = element.getBoundingClientRect()
  return {
    x: rect.left - container.left + rect.width / 2,
    y: rect.top - container.top + rect.height / 2,
  }
}

export function LineageCanvas({
  graph,
  selectedId,
  grain,
  onSelect,
}: {
  graph: LineageGraph
  selectedId: string | null
  grain: 'table' | 'column'
  onSelect: (node: LineageNode) => void
}) {
  const canvasRef = useRef<HTMLDivElement>(null)
  const nodeRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [paths, setPaths] = useState<Array<{ d: string; selected: boolean }>>([])
  const visible = useMemo(() => visibleLineage(graph, grain), [graph, grain])
  const impact = useMemo(() => selectedId ? lineageImpact(graph, selectedId) : null, [graph, selectedId])
  const related = impact?.related ?? null
  const layers = useMemo(() => {
    const grouped: Record<LineageLayer, LineageNode[]> = {
      business: [],
      glossary: [],
      physical: [],
      transform: [],
      quality: [],
      product: [],
    }
    for (const node of visible.nodes) {
      if (grouped[node.layer as LineageLayer]) grouped[node.layer as LineageLayer].push(node)
    }
    return grouped
  }, [visible.nodes])
  const maxRows = Math.max(...layerOrder.map((layer) => layers[layer].length), 1)

  useLayoutEffect(() => {
    const container = canvasRef.current
    if (!container) return

    function updatePaths() {
      const containerRect = container!.getBoundingClientRect()
      const next = visible.edges.flatMap((edge) => {
        const fromEl = nodeRefs.current[edge.from]
        const toEl = nodeRefs.current[edge.to]
        if (!fromEl || !toEl) return []
        const from = nodeCenter(fromEl, containerRect)
        const to = nodeCenter(toEl, containerRect)
        const dx = Math.max((to.x - from.x) * 0.42, 48)
        const selected = Boolean(related && related.has(edge.from) && related.has(edge.to))
        return [{ d: `M ${from.x} ${from.y} C ${from.x + dx} ${from.y}, ${to.x - dx} ${to.y}, ${to.x} ${to.y}`, selected }]
      })
      setPaths(next)
    }

    updatePaths()
    window.addEventListener('resize', updatePaths)
    return () => window.removeEventListener('resize', updatePaths)
  }, [visible, selectedId, maxRows, related, grain])

  return (
    <div className="lineage-dag-shell" ref={canvasRef}>
      <div className="lineage-dag-ambient" />
      <svg className="lineage-dag-edges" aria-hidden="true">
        <defs>
          <linearGradient id="lineageEdge" x1="0%" x2="100%" y1="0%" y2="0%">
            <stop offset="0%" stopColor="#42d5bf" stopOpacity="0.18" />
            <stop offset="50%" stopColor="#42d5bf" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#7087ff" stopOpacity="0.9" />
          </linearGradient>
          <linearGradient id="lineageEdgeHot" x1="0%" x2="100%" y1="0%" y2="0%">
            <stop offset="0%" stopColor="#73dfcd" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#ffd37c" stopOpacity="1" />
          </linearGradient>
          <filter id="lineageGlow">
            <feGaussianBlur stdDeviation="2.8" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {paths.map((path, index) => (
          <g key={`${path.d}-${index}`} className={path.selected ? 'is-selected' : related ? 'is-dimmed' : ''}>
            <path d={path.d} className={`lineage-dag-edge-glow ${path.selected ? 'hot' : ''}`} />
            <path d={path.d} className={`lineage-dag-edge ${path.selected ? 'hot' : ''}`} />
          </g>
        ))}
      </svg>

      <div className="lineage-dag-grid">
        {layerOrder.map((layer) => {
          const Icon = layerMeta[layer].icon
          const nodes = layers[layer]
          return (
            <section key={layer} className={`lineage-dag-lane lane-${layer}`}>
              <header className="lineage-dag-lane-head">
                <div className={`lineage-dag-lane-icon lane-icon-${layer}`}><Icon size={18} /></div>
                <div>
                  <span>{layerMeta[layer].label.toUpperCase()}</span>
                  <strong>{layerMeta[layer].caption}</strong>
                </div>
                <Badge tone="info">{nodes.length}</Badge>
              </header>
              <div className="lineage-dag-node-stack" style={{ minHeight: `${Math.max(nodes.length, 1) * 104}px` }}>
                {nodes.length === 0 ? (
                  <div className="lineage-dag-empty">No {layer} nodes</div>
                ) : (
                  nodes.map((node) => {
                    const dimmed = Boolean(related && !related.has(node.id))
                    return (
                      <button
                        type="button"
                        key={node.id}
                        ref={(element) => { nodeRefs.current[node.id] = element }}
                        className={`lineage-dag-node ${selectedId === node.id ? 'selected' : ''} ${dimmed ? 'dimmed' : ''} status-${statusTone(node.status)}`}
                        onClick={() => onSelect(node)}
                      >
                        <div className={`lineage-dag-node-icon lane-icon-${layer}`}><Icon size={17} /></div>
                        <div className="lineage-dag-node-copy">
                          <strong>{node.label}</strong>
                          <span>{node.qualifiedName}</span>
                          <em>{evidenceText(node, 'mappingId', node.grain)}</em>
                        </div>
                        <div className="lineage-dag-node-side">
                          <Badge tone={statusTone(node.status)}>{node.status.toUpperCase()}</Badge>
                          <CircleDot size={14} />
                        </div>
                      </button>
                    )
                  })
                )}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

export function LineageInspector({
  node,
  graph,
  pipelineRun,
}: {
  node: LineageNode | null
  graph: LineageGraph
  pipelineRun?: PipelineRunState | null
}) {
  if (!node) {
    return (
      <EmptyState
        title="Select a lineage node"
        description="Click a requirement, glossary term, table, transform, quality control, or gold product to inspect evidence."
      />
    )
  }

  const narrative = graph.narratives.find((item) => item.nodeId === node.id)
  const impact = lineageImpact(graph, node.id)

  return (
    <div className="lineage-inspector">
      <div className="lineage-inspector-top">
        <strong>{node.label}</strong>
        <Badge tone={statusTone(node.status)}>{node.status.toUpperCase()}</Badge>
      </div>
      {narrative ? <p>{narrative.detail}</p> : <p>{node.qualifiedName}</p>}
      <div className="lineage-inspector-grid">
        <div><span>Collibra status</span><strong>{evidenceText(node, 'collibraStatus', node.status)}</strong></div>
        <div><span>STTM mapping</span><strong>{evidenceText(node, 'mappingId', '—')}</strong></div>
        <div><span>Transform</span><strong>{evidenceText(node, 'expression', evidenceText(node, 'type', '—'))}</strong></div>
        <div><span>DQ rule</span><strong>{node.layer === 'quality' ? node.label : evidenceText(node, 'ruleId', '—')}</strong></div>
        <div><span>Unity Catalog</span><strong>{node.qualifiedName || '—'}</strong></div>
        <div><span>Pipeline state</span><strong>{pipelineRun?.state || evidenceText(node, 'pipelineState', graph.unityCatalogOverlay ? 'UC overlay on' : 'Not executed')}</strong></div>
        <div><span>Owner</span><strong>{node.owner}</strong></div>
        <div><span>Layer</span><strong>{node.layer.toUpperCase()} · {String(node.grain).toUpperCase()}</strong></div>
      </div>
      <div className="lineage-inspector-impact">
        <span>Upstream <strong>{impact.upstream.length}</strong></span>
        <span>Downstream <strong>{impact.downstream.length}</strong></span>
        <span>Broken edges <strong>{graph.summary.brokenEdges}</strong></span>
      </div>
    </div>
  )
}

export function LineageWorkbench({
  graph,
  pipelineRun,
  live,
  generating,
  onGenerate,
}: {
  graph: LineageGraph | null
  pipelineRun?: PipelineRunState | null
  live: boolean
  generating: boolean
  onGenerate: () => void
}) {
  const [grain, setGrain] = useState<'table' | 'column'>('table')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pan, setPan] = useState({ x: 0, y: 0, scale: 1 })
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)

  const selected = graph?.nodes.find((node) => node.id === selectedId) || null
  const impact = selectedId && graph ? lineageImpact(graph, selectedId) : null
  const chips = graph ? conceptNodes(graph).slice(0, 14) : []

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('button')) return
    drag.current = { x: event.clientX, y: event.clientY, ox: pan.x, oy: pan.y }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    setPan((value) => ({
      ...value,
      x: drag.current!.ox + (event.clientX - drag.current!.x),
      y: drag.current!.oy + (event.clientY - drag.current!.y),
    }))
  }

  function onPointerUp() {
    drag.current = null
  }

  function onWheel(event: WheelEvent<HTMLDivElement>) {
    event.preventDefault()
    const next = Math.min(1.6, Math.max(0.55, pan.scale + (event.deltaY > 0 ? -0.08 : 0.08)))
    setPan((value) => ({ ...value, scale: next }))
  }

  if (!graph || graph.nodes.length === 0) {
    return (
      <div className="lineage-empty-wrap">
        <EmptyState
          title={live ? 'No lineage graph yet' : 'Lineage graph is empty'}
          description={live ? 'Run the Data Lineage Agent to assemble BRD, Collibra, STTM, and Unity Catalog evidence into a governed graph.' : 'Seal a canonical BRD and generate STTM to assemble requirement-to-product lineage.'}
        />
        <Button variant="primary" onClick={onGenerate} disabled={generating}>
          {generating ? <LoaderCircle size={16} className="spin" /> : <GitBranch size={16} />}
          {generating ? 'Assembling…' : 'Run Lineage Agent'}
        </Button>
      </div>
    )
  }

  return (
    <div className="lineage-workbench">
      <div className="lineage-toolbar">
        <div className="lineage-concepts">
          <span>TRACE A CONCEPT</span>
          {chips.map((node) => (
            <button type="button" className={selectedId === node.id ? 'active' : ''} key={node.id} onClick={() => setSelectedId(node.id)}>
              {node.label}
            </button>
          ))}
        </div>
        <div className="lineage-toolbar-actions">
          <div className="lineage-grain">
            <button type="button" className={grain === 'table' ? 'active' : ''} onClick={() => setGrain('table')}><Table2 size={14} /> Table</button>
            <button type="button" className={grain === 'column' ? 'active' : ''} onClick={() => setGrain('column')}><Columns3 size={14} /> Column</button>
          </div>
          <Button variant="primary" onClick={onGenerate} disabled={generating}>
            {generating ? <LoaderCircle size={16} className="spin" /> : <GitBranch size={16} />}
            {generating ? 'Assembling…' : live ? 'Run Lineage Agent' : 'Refresh graph'}
          </Button>
        </div>
      </div>

      <div className="lineage-impact-strip">
        <span>Nodes <strong>{graph.summary.nodeCount}</strong></span>
        <span>Edges <strong>{graph.summary.edgeCount}</strong></span>
        <span>Upstream <strong>{impact?.upstream.length ?? 0}</strong></span>
        <span>Downstream <strong>{impact?.downstream.length ?? 0}</strong></span>
        <span>Missing <strong>{graph.summary.missingNodes}</strong></span>
        <span>Broken <strong>{graph.summary.brokenEdges}</strong></span>
        <Badge tone={graph.unityCatalogOverlay ? 'success' : 'neutral'}>{graph.unityCatalogOverlay ? 'UNITY CATALOG OVERLAY' : 'STTM + CANONICAL'}</Badge>
      </div>

      <div className="lineage-stage">
        <div
          className="lineage-viewport"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onWheel={onWheel}
        >
          <div className="lineage-pan" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${pan.scale})` }}>
            <LineageCanvas graph={graph} selectedId={selectedId} grain={grain} onSelect={(node) => setSelectedId(node.id)} />
          </div>
        </div>
        <aside className="lineage-drawer">
          <LineageInspector node={selected} graph={graph} pipelineRun={pipelineRun} />
        </aside>
      </div>
    </div>
  )
}
