import { useMemo, useState } from 'react';
import { GitBranch, Search, ShieldCheck } from 'lucide-react';

import { EmptyState, ErrorState, LoadingState, PageHeader, Panel, StatusBadge } from '../components/ui';
import { queryString } from '../lib/api';
import { useApiQuery } from '../lib/hooks';
import type { LineageGraph, LineageNode } from '../types';

interface PositionedNode extends LineageNode {
  x: number;
  y: number;
}

interface LineageLayout {
  nodes: PositionedNode[];
  width: number;
  height: number;
}

const NODE_WIDTH = 245;
const NODE_HEIGHT = 82;
const COLUMN_GAP = 105;
const ROW_GAP = 42;
const CANVAS_PADDING = 38;

function truncate(value: string, limit: number): string {
  return value.length > limit ? `${value.slice(0, limit - 1)}…` : value;
}

function buildLayout(graph: LineageGraph): LineageLayout {
  const incoming = new Map(graph.nodes.map((node) => [node.id, 0]));
  const outgoing = new Map<string, string[]>();
  for (const edge of graph.edges) {
    incoming.set(edge.downstream_asset_id, (incoming.get(edge.downstream_asset_id) || 0) + 1);
    outgoing.set(edge.upstream_asset_id, [...(outgoing.get(edge.upstream_asset_id) || []), edge.downstream_asset_id]);
  }

  const roots = graph.nodes.filter((node) => (incoming.get(node.id) || 0) === 0);
  const queue = (roots.length ? roots : graph.nodes.slice(0, 1)).map((node) => ({ id: node.id, depth: 0 }));
  const depths = new Map<string, number>();
  while (queue.length) {
    const current = queue.shift();
    if (!current) continue;
    if (depths.has(current.id)) continue;
    depths.set(current.id, current.depth);
    for (const downstreamId of outgoing.get(current.id) || []) {
      queue.push({ id: downstreamId, depth: current.depth + 1 });
    }
  }

  const lanes = new Map<number, number>();
  const nodes = graph.nodes.map((node) => {
    const depth = depths.get(node.id) || 0;
    const lane = lanes.get(depth) || 0;
    lanes.set(depth, lane + 1);
    return {
      ...node,
      x: CANVAS_PADDING + depth * (NODE_WIDTH + COLUMN_GAP),
      y: CANVAS_PADDING + lane * (NODE_HEIGHT + ROW_GAP),
    };
  });
  const maxDepth = Math.max(0, ...nodes.map((node) => depths.get(node.id) || 0));
  const maxLaneCount = Math.max(1, ...lanes.values());
  return {
    nodes,
    width: CANVAS_PADDING * 2 + (maxDepth + 1) * NODE_WIDTH + maxDepth * COLUMN_GAP,
    height: CANVAS_PADDING * 2 + maxLaneCount * NODE_HEIGHT + (maxLaneCount - 1) * ROW_GAP,
  };
}

function LineageCanvas({ graph }: { graph: LineageGraph }) {
  const layout = useMemo(() => buildLayout(graph), [graph]);
  const positions = new Map(layout.nodes.map((node) => [node.id, node]));

  return (
    <div className="lineage-canvas" role="img" aria-label="Enterprise source-to-target lineage graph">
      <svg width={Math.max(layout.width, 760)} height={Math.max(layout.height, 430)} className="lineage-svg">
        <defs>
          <pattern id="lineage-grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="1" fill="#29364a" />
          </pattern>
          <marker id="lineage-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#63a0ff" />
          </marker>
        </defs>
        <rect width="100%" height="100%" fill="url(#lineage-grid)" />
        {graph.edges.map((edge) => {
          const source = positions.get(edge.upstream_asset_id);
          const target = positions.get(edge.downstream_asset_id);
          if (!source || !target) return null;
          const startX = source.x + NODE_WIDTH;
          const startY = source.y + NODE_HEIGHT / 2;
          const endX = target.x;
          const endY = target.y + NODE_HEIGHT / 2;
          const bend = Math.max(42, (endX - startX) / 2);
          return (
            <g key={edge.id}>
              <path
                d={`M ${startX} ${startY} C ${startX + bend} ${startY}, ${endX - bend} ${endY}, ${endX} ${endY}`}
                className={edge.evidence_type === 'OBSERVED' ? 'lineage-edge lineage-edge-observed' : 'lineage-edge'}
                markerEnd="url(#lineage-arrow)"
              />
              <title>{edge.evidence_type}: {edge.upstream_name} to {edge.downstream_name}</title>
            </g>
          );
        })}
        {layout.nodes.map((node) => (
          <g key={node.id} transform={`translate(${node.x} ${node.y})`} className="lineage-svg-node">
            <rect width={NODE_WIDTH} height={NODE_HEIGHT} rx="12" />
            <text x="16" y="21" className="lineage-node-type">{node.asset_type}</text>
            <text x="16" y="44" className="lineage-node-name">{truncate(node.name, 31)}</text>
            <text x="16" y="64" className="lineage-node-qualified">
              {truncate(node.qualified_name || 'Authoritative metadata', 38)}
            </text>
            <title>{node.name}{node.qualified_name ? ` — ${node.qualified_name}` : ''}</title>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function LineagePage() {
  const [domain, setDomain] = useState('');
  const lineage = useApiQuery<LineageGraph>(['lineage', domain], `/lineage${queryString({ domain_key: domain, limit: 250 })}`);

  return <>
    <PageHeader eyebrow="EVIDENCE-BACKED TECHNICAL AND BUSINESS LINEAGE" title="Enterprise lineage graph" description="Explore observed, declared, parsed, and approved lineage relationships without presenting inferred connections as authoritative facts." />
    <div className="toolbar"><div className="search-field"><Search size={17} /><input value={domain} onChange={(event) => setDomain(event.target.value)} placeholder="Filter by governance domain…" /></div><span className="api-contract-label"><GitBranch size={15} /> {lineage.data?.nodes.length || 0} assets · {lineage.data?.edges.length || 0} relationships</span></div>
    <Panel title="Source-to-target semantic dependencies" subtitle="Runtime-observed lineage is highlighted; every relationship retains its evidence classification">
      {lineage.isLoading ? <LoadingState /> : lineage.error ? <ErrorState error={lineage.error} /> : !lineage.data?.edges.length ? <EmptyState title="No evidence-backed lineage relationships" description="Ingest Databricks lineage events, OpenLineage runtime evidence, or independently approved lineage declarations to construct the dependency graph." /> : <LineageCanvas graph={lineage.data} />}
    </Panel>
    {!!lineage.data?.edges.length && <Panel title="Lineage evidence ledger" subtitle="Observed and approved evidence remains distinguishable from inferred dependencies"><div className="table-wrap"><table><thead><tr><th>Upstream asset</th><th>Downstream asset</th><th>Evidence class</th><th>Verification</th><th>Transformation</th></tr></thead><tbody>{lineage.data.edges.map((edge) => <tr key={edge.id}><td>{edge.upstream_name}</td><td>{edge.downstream_name}</td><td><span className="evidence-chip"><ShieldCheck size={13} /> {edge.evidence_type}</span></td><td><StatusBadge value={edge.verification_status} /></td><td className="mono-cell">{edge.transformation_expression || 'Source relationship'}</td></tr>)}</tbody></table></div></Panel>}
  </>;
}
