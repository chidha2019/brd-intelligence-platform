import { useMemo, useState } from 'react';
import { Background, Controls, MarkerType, MiniMap, ReactFlow, type Edge, type Node } from '@xyflow/react';
import { GitBranch, Search, ShieldCheck } from 'lucide-react';

import { EmptyState, ErrorState, LoadingState, PageHeader, Panel, StatusBadge } from '../components/ui';
import { queryString } from '../lib/api';
import { useApiQuery } from '../lib/hooks';
import type { LineageGraph } from '../types';

import '@xyflow/react/dist/style.css';

function buildFlow(graph: LineageGraph): { nodes: Node[]; edges: Edge[] } {
  const incoming = new Map<string, number>();
  for (const node of graph.nodes) incoming.set(node.id, 0);
  for (const edge of graph.edges) incoming.set(edge.downstream_asset_id, (incoming.get(edge.downstream_asset_id) || 0) + 1);
  const roots = graph.nodes.filter((node) => (incoming.get(node.id) || 0) === 0);
  const depths = new Map<string, number>();
  const queue = roots.map((node) => ({ id: node.id, depth: 0 }));
  while (queue.length) {
    const current = queue.shift();
    if (!current || depths.has(current.id)) continue;
    depths.set(current.id, current.depth);
    graph.edges.filter((edge) => edge.upstream_asset_id === current.id).forEach((edge) => queue.push({ id: edge.downstream_asset_id, depth: current.depth + 1 }));
  }
  const lanes = new Map<number, number>();
  const nodes: Node[] = graph.nodes.map((node) => {
    const depth = depths.get(node.id) || 0;
    const lane = lanes.get(depth) || 0;
    lanes.set(depth, lane + 1);
    return {
      id: node.id,
      position: { x: depth * 310, y: lane * 125 },
      data: { label: <div className="lineage-node"><span>{node.asset_type}</span><strong>{node.name}</strong><small>{node.qualified_name || 'Authoritative metadata'}</small></div> },
      style: { background: '#141c2a', border: '1px solid #30415c', color: '#edf3ff', borderRadius: 12, width: 245 },
    };
  });
  const edges: Edge[] = graph.edges.map((edge) => ({
    id: edge.id,
    source: edge.upstream_asset_id,
    target: edge.downstream_asset_id,
    animated: edge.evidence_type === 'OBSERVED',
    label: edge.evidence_type,
    markerEnd: { type: MarkerType.ArrowClosed, color: '#63a0ff' },
    style: { stroke: '#63a0ff', strokeWidth: 1.7 },
    labelStyle: { fill: '#a8b6ca', fontSize: 10 },
    labelBgStyle: { fill: '#111722', fillOpacity: 0.9 },
  }));
  return { nodes, edges };
}

export function LineagePage() {
  const [domain, setDomain] = useState('');
  const lineage = useApiQuery<LineageGraph>(['lineage', domain], `/lineage${queryString({ domain_key: domain, limit: 250 })}`);
  const flow = useMemo(() => lineage.data ? buildFlow(lineage.data) : { nodes: [], edges: [] }, [lineage.data]);

  return <>
    <PageHeader eyebrow="EVIDENCE-BACKED TECHNICAL AND BUSINESS LINEAGE" title="Enterprise lineage graph" description="Explore observed, declared, parsed, and approved lineage relationships without presenting inferred connections as authoritative facts." />
    <div className="toolbar"><div className="search-field"><Search size={17} /><input value={domain} onChange={(event) => setDomain(event.target.value)} placeholder="Filter by governance domain…" /></div><span className="api-contract-label"><GitBranch size={15} /> {lineage.data?.nodes.length || 0} assets · {lineage.data?.edges.length || 0} relationships</span></div>
    <Panel title="Source-to-target semantic dependencies" subtitle="Runtime-observed lineage is animated; every relationship retains its evidence classification">
      {lineage.isLoading ? <LoadingState /> : lineage.error ? <ErrorState error={lineage.error} /> : !lineage.data?.edges.length ? <EmptyState title="No evidence-backed lineage relationships" description="Ingest Databricks lineage events, OpenLineage runtime evidence, or independently approved lineage declarations to construct the dependency graph." /> : <div className="lineage-canvas"><ReactFlow nodes={flow.nodes} edges={flow.edges} fitView minZoom={0.2} maxZoom={1.6}><Background color="#2b3547" gap={20} size={1} /><Controls /><MiniMap nodeColor="#4d81ca" maskColor="rgba(8,12,18,.75)" /></ReactFlow></div>}
    </Panel>
    {!!lineage.data?.edges.length && <Panel title="Lineage evidence ledger" subtitle="Observed and approved evidence remains distinguishable from inferred dependencies"><div className="table-wrap"><table><thead><tr><th>Upstream asset</th><th>Downstream asset</th><th>Evidence class</th><th>Verification</th><th>Transformation</th></tr></thead><tbody>{lineage.data.edges.map((edge) => <tr key={edge.id}><td>{edge.upstream_name}</td><td>{edge.downstream_name}</td><td><span className="evidence-chip"><ShieldCheck size={13} /> {edge.evidence_type}</span></td><td><StatusBadge value={edge.verification_status} /></td><td className="mono-cell">{edge.transformation_expression || 'Source relationship'}</td></tr>)}</tbody></table></div></Panel>}
  </>;
}

