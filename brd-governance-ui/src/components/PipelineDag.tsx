import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  CircleDot,
  Database,
  Layers3,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import type { DagLayer, DagNode, PipelineDagGraph } from '../pipelineDag'
import { layerCaption, layerLabel } from '../pipelineDag'
import { Badge } from './UI'

const layerOrder: DagLayer[] = ['source', 'bronze', 'silver', 'gold']

const layerIcons = {
  source: Database,
  bronze: Layers3,
  silver: ShieldCheck,
  gold: Sparkles,
} as const

function statusTone(status: DagNode['status']) {
  if (status === 'complete') return 'success'
  if (status === 'running') return 'info'
  if (status === 'failed') return 'danger'
  if (status === 'ready') return 'purple'
  return 'neutral'
}

function nodeCenter(element: HTMLElement, container: DOMRect) {
  const rect = element.getBoundingClientRect()
  return {
    x: rect.left - container.left + rect.width / 2,
    y: rect.top - container.top + rect.height / 2,
  }
}

export function PipelineDag({
  graph,
  selectedId,
  onSelect,
}: {
  graph: PipelineDagGraph
  selectedId: string | null
  onSelect: (node: DagNode) => void
}) {
  const canvasRef = useRef<HTMLDivElement>(null)
  const nodeRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [paths, setPaths] = useState<string[]>([])

  const maxRows = useMemo(
    () => Math.max(...layerOrder.map((layer) => graph.layers[layer].length), 1),
    [graph],
  )

  useLayoutEffect(() => {
    const container = canvasRef.current
    if (!container) return

    function updatePaths() {
      const containerRect = container!.getBoundingClientRect()
      const nextPaths = graph.edges.flatMap((edge) => {
        const fromEl = nodeRefs.current[edge.from]
        const toEl = nodeRefs.current[edge.to]
        if (!fromEl || !toEl) return []

        const from = nodeCenter(fromEl, containerRect)
        const to = nodeCenter(toEl, containerRect)
        const dx = Math.max((to.x - from.x) * 0.42, 48)
        return [`M ${from.x} ${from.y} C ${from.x + dx} ${from.y}, ${to.x - dx} ${to.y}, ${to.x} ${to.y}`]
      })

      setPaths(nextPaths)
    }

    updatePaths()
    window.addEventListener('resize', updatePaths)
    return () => window.removeEventListener('resize', updatePaths)
  }, [graph, selectedId, maxRows])

  return (
    <div className="pipeline-dag-shell" ref={canvasRef}>
      <div className="pipeline-dag-ambient" />
      <svg className="pipeline-dag-edges" aria-hidden="true">
        <defs>
          <linearGradient id="dagEdgeTeal" x1="0%" x2="100%" y1="0%" y2="0%">
            <stop offset="0%" stopColor="#42d5bf" stopOpacity="0.15" />
            <stop offset="50%" stopColor="#42d5bf" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#7087ff" stopOpacity="0.85" />
          </linearGradient>
          <filter id="dagGlow">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {paths.map((path, index) => (
          <g key={`${path}-${index}`}>
            <path d={path} className="pipeline-dag-edge-glow" />
            <path d={path} className="pipeline-dag-edge" />
          </g>
        ))}
      </svg>

      <div className="pipeline-dag-grid">
        {layerOrder.map((layer) => {
          const Icon = layerIcons[layer]
          const nodes = graph.layers[layer]
          return (
            <section key={layer} className={`pipeline-dag-lane lane-${layer}`}>
              <header className="pipeline-dag-lane-head">
                <div className={`pipeline-dag-lane-icon lane-icon-${layer}`}><Icon size={18} /></div>
                <div>
                  <span>{layerLabel(layer)}</span>
                  <strong>{layerCaption(layer)}</strong>
                </div>
                <Badge tone="info">{nodes.length}</Badge>
              </header>

              <div className="pipeline-dag-node-stack" style={{ minHeight: `${Math.max(nodes.length, 1) * 104}px` }}>
                {nodes.length === 0 ? (
                  <div className="pipeline-dag-empty">No {layer} nodes yet</div>
                ) : (
                  nodes.map((node) => (
                    <button
                      type="button"
                      key={node.id}
                      ref={(element) => { nodeRefs.current[node.id] = element }}
                      className={`pipeline-dag-node ${selectedId === node.id ? 'selected' : ''} status-${node.status}`}
                      onClick={() => onSelect(node)}
                    >
                      <div className={`pipeline-dag-node-icon lane-icon-${layer}`}><Icon size={17} /></div>
                      <div className="pipeline-dag-node-copy">
                        <strong>{node.title}</strong>
                        <span>{node.subtitle}</span>
                        <em>{node.meta}</em>
                      </div>
                      <div className="pipeline-dag-node-side">
                        <Badge tone={statusTone(node.status)}>{node.status.toUpperCase()}</Badge>
                        <CircleDot size={14} />
                      </div>
                    </button>
                  ))
                )}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

export function PipelineNodeDetail({ node, targetTable, mappingCount }: { node: DagNode | null; targetTable: string; mappingCount: number }) {
  if (!node) {
    return (
      <div className="pipeline-node-detail empty">
        <strong>Select a DAG node</strong>
        <span>Click any source, bronze, silver, or gold node to inspect lineage, transforms, and execution metadata.</span>
      </div>
    )
  }

  return (
    <div className="pipeline-node-detail">
      <div className="pipeline-node-detail-top">
        <strong>{node.title}</strong>
        <Badge tone={statusTone(node.status)}>{node.status.toUpperCase()}</Badge>
      </div>
      <p>{node.subtitle}</p>
      <div className="pipeline-node-detail-stats">
        <span>Layer <strong>{node.layer.toUpperCase()}</strong></span>
        <span>Target <strong>{targetTable}</strong></span>
        <span>Mappings <strong>{node.mappingIds.length || mappingCount}</strong></span>
      </div>
      {node.transform ? <div className="pipeline-node-detail-pill">{node.transform}</div> : null}
      {node.rule ? <div className="pipeline-node-detail-pill rule">{node.rule}</div> : null}
    </div>
  )
}
