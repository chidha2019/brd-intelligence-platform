import { useState } from 'react';
import { Search, ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react';

import { EmptyState, ErrorState, LoadingState, Modal, MutationMessage, PageHeader, Panel, SourceBadge, StatusBadge } from '../components/ui';
import { queryString } from '../lib/api';
import { formatDate } from '../lib/format';
import { useApiMutation, useApiQuery } from '../lib/hooks';
import type { CanonicalAsset, Paginated } from '../types';

export function CatalogPage() {
  const [search, setSearch] = useState('');
  const [source, setSource] = useState('');
  const [assetType, setAssetType] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const query = queryString({ q: search, source_system: source, asset_type: assetType, limit: 100 });
  const assets = useApiQuery<Paginated<CanonicalAsset>>(['assets', search, source, assetType], `/assets${query}`);
  const detail = useApiQuery<CanonicalAsset & { versions?: Record<string, unknown>[]; responsibilities?: Record<string, unknown>[] }>(['asset', selected || ''], `/assets/${selected}`, Boolean(selected));
  const validate = useApiMutation<{ conforms: boolean; findings: { message: string }[] }, { asset_id: string }>((payload) => `/assets/${payload.asset_id}/validate`, { invalidate: [['assets'], ['asset'], ['dashboard']], body: () => ({}) });
  const embed = useApiMutation<{ model: string; dimensions: number }, { asset_id: string }>((payload) => `/assets/${payload.asset_id}/embedding`, { body: () => ({}) });

  return <>
    <PageHeader eyebrow="SILVER · NORMALIZED ENTERPRISE METADATA" title="Canonical semantic catalog" description="Explore normalized business terms, technical assets, source approvals, classifications, and source-backed metadata history." />
    <div className="toolbar"><div className="search-field"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search business terms, tables, or columns…" /></div><select value={source} onChange={(event) => setSource(event.target.value)}><option value="">All source systems</option><option value="COLLIBRA">Collibra</option><option value="DATABRICKS">Databricks</option></select><select value={assetType} onChange={(event) => setAssetType(event.target.value)}><option value="">All asset types</option><option value="BUSINESS_TERM">Business terms</option><option value="TABLE">Tables</option><option value="VIEW">Views</option><option value="COLUMN">Columns</option></select></div>
    <Panel title="Governed enterprise assets" subtitle={`${assets.data?.total || 0} normalized assets across approved business and technical systems`}>
      {assets.isLoading ? <LoadingState /> : assets.error ? <ErrorState error={assets.error} /> : !assets.data?.items.length ? <EmptyState title="Canonical catalog is empty" description="Synchronize Collibra and Databricks to produce normalized, versioned Silver assets." /> : <div className="table-wrap"><table><thead><tr><th>Asset</th><th>Origin</th><th>Type</th><th>Domain</th><th>Verification</th><th>Last observed</th></tr></thead><tbody>{assets.data.items.map((asset) => <tr className="clickable-row" key={asset.id} onClick={() => setSelected(asset.id)}><td><strong>{asset.canonical_name}</strong><span className="table-subtext">{asset.qualified_name || 'No technical qualified name'}</span>{asset.is_critical_data_element && <span className="cde-label"><ShieldAlert size={12} /> Critical data element</span>}</td><td><SourceBadge source={asset.source_system} /></td><td>{asset.asset_type}</td><td>{asset.domain_key || 'Unassigned'}</td><td><StatusBadge value={asset.verification_status} /></td><td>{formatDate(asset.last_seen_at)}</td></tr>)}</tbody></table></div>}
    </Panel>
    {selected && <Modal title={detail.data?.canonical_name || 'Canonical asset'} subtitle="Versioned authoritative metadata, deterministic SHACL validation, and optional BGE-M3 vectors" onClose={() => { setSelected(null); validate.reset(); embed.reset(); }} wide>{detail.isLoading ? <LoadingState /> : detail.error ? <ErrorState error={detail.error} /> : detail.data && <><div className="detail-grid"><div><span>Authoritative system</span><strong>{detail.data.source_system}</strong></div><div><span>Governance domain</span><strong>{detail.data.domain_key || 'Unassigned'}</strong></div><div><span>Qualified name</span><strong className="detail-mono">{detail.data.qualified_name || 'Not available'}</strong></div><div><span>Physical datatype</span><strong>{detail.data.data_type || 'Not applicable'}</strong></div><div><span>Source approval</span><strong>{detail.data.source_approval_status || 'Not provided'}</strong></div><div><span>Historical versions</span><strong>{detail.data.versions?.length || 0}</strong></div></div>{detail.data.description && <div className="definition-block"><span>Business definition</span><p>{detail.data.description}</p></div>}<MutationMessage error={validate.error || embed.error} success={validate.isSuccess ? (validate.data.conforms ? 'RDF/SHACL ontology validation passed all deterministic governance constraints.' : `SHACL validation identified ${validate.data.findings.length} blocking governance violations.`) : embed.isSuccess ? `Indexed ${embed.data.dimensions}-dimension ${embed.data.model} semantic vector.` : undefined} /><div className="form-actions"><button className="button button-secondary" disabled={embed.isPending} onClick={() => embed.mutate({ asset_id: detail.data!.id })}><Sparkles size={15} /> Index semantic vector</button><button className="button button-primary" disabled={validate.isPending} onClick={() => validate.mutate({ asset_id: detail.data!.id })}><ShieldCheck size={15} /> Validate SHACL ontology</button></div></>}</Modal>}
  </>;
}
