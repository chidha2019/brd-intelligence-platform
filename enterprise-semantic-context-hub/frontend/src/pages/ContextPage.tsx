import { useState } from 'react';
import { CheckCircle2, Code2, Search, ShieldCheck } from 'lucide-react';

import { EmptyState, ErrorState, LoadingState, Modal, PageHeader, Panel, StatusBadge } from '../components/ui';
import { queryString } from '../lib/api';
import { titleCase } from '../lib/format';
import { useApiQuery } from '../lib/hooks';
import type { CertifiedContext, ListResponse } from '../types';

export function ContextPage() {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<CertifiedContext | null>(null);
  const context = useApiQuery<ListResponse<CertifiedContext>>(['context', search], `/context${queryString({ q: search, limit: 100 })}`);

  return <>
    <PageHeader eyebrow="GOLD · CERTIFIED ENTERPRISE CONTEXT API" title="Certified context explorer" description="Consume approved business definitions, physical Databricks assets, data-quality expectations, ownership, lineage, and immutable release evidence." />
    <div className="policy-banner"><ShieldCheck size={19} /><div><strong>Only published and non-invalidated mappings are served</strong><span>This read model is the trusted contract consumed by BRD validation, data-model generation, quality agents, and lineage services.</span></div></div>
    <div className="toolbar"><div className="search-field"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search certified business terms or physical assets…" /></div><span className="api-contract-label"><Code2 size={15} /> GET /api/v1/context</span></div>
    <Panel title="Published semantic mappings" subtitle="Authoritative evidence is joined with ownership, data-quality rules, and upstream lineage">
      {context.isLoading ? <LoadingState /> : context.error ? <ErrorState error={context.error} /> : !context.data?.items.length ? <EmptyState title="No published certified context" description="Create a Gold snapshot, promote approved mappings, complete independent publication approval, and publish the release." /> : <div className="context-grid">{context.data.items.map((item) => <article className="context-card" key={item.certified_mapping_id} onClick={() => setSelected(item)}><div className="context-top"><span className="certified-mark"><CheckCircle2 size={14} /> CERTIFIED</span><span>{item.domain_key}</span></div><h3>{item.business_term}</h3><p>{item.business_definition || 'Published approved semantic mapping'}</p><div className="physical-binding"><span>Databricks physical binding</span><strong>{item.technical_qualified_name}</strong></div><div className="context-tags"><span>{item.data_type || 'UNSPECIFIED'}</span>{item.is_critical_data_element && <span className="critical-tag">CRITICAL DATA ELEMENT</span>}<span>{item.quality_rules?.length || 0} DQ rules</span><span>{item.upstream_assets?.length || 0} upstream</span></div></article>)}</div>}
    </Panel>
    {selected && <Modal title={selected.business_term} subtitle="Approved Gold semantic contract for downstream validation and data-model generation" onClose={() => setSelected(null)} wide><div className="detail-grid"><div><span>Release key</span><strong>{selected.snapshot_key}</strong></div><div><span>Release version</span><strong>v{selected.snapshot_version}</strong></div><div><span>Collibra asset identity</span><strong className="detail-mono">{selected.collibra_asset_id}</strong></div><div><span>Certification method</span><StatusBadge value={selected.certification_method} /></div><div><span>Physical asset</span><strong className="detail-mono">{selected.technical_qualified_name}</strong></div><div><span>Physical datatype</span><strong>{selected.data_type || 'Not available'}</strong></div></div>{selected.business_definition && <div className="definition-block"><span>Approved business definition</span><p>{selected.business_definition}</p></div>}<div className="contract-sections"><div><h3>Quality controls</h3>{selected.quality_rules?.length ? selected.quality_rules.map((rule, index) => <p key={index}>{String(rule.ruleName || rule.ruleKey || 'Governed quality rule')}</p>) : <span>No certified controls attached</span>}</div><div><h3>Business ownership</h3>{selected.responsibilities?.length ? selected.responsibilities.map((owner, index) => <p key={index}>{titleCase(String(owner.responsibilityType))}: {String(owner.principal || 'Unassigned')}</p>) : <span>No owner attached</span>}</div><div><h3>Upstream lineage</h3>{selected.upstream_assets?.length ? selected.upstream_assets.map((upstream, index) => <p key={index}>{String(upstream.qualifiedName || 'Upstream asset')}</p>) : <span>No certified upstream lineage</span>}</div></div></Modal>}
  </>;
}

