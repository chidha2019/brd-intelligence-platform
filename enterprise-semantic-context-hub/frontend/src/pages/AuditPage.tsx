import { useState } from 'react';
import { Fingerprint, Search, ShieldCheck } from 'lucide-react';

import { EmptyState, ErrorState, LoadingState, Modal, PageHeader, Panel } from '../components/ui';
import { queryString } from '../lib/api';
import { formatDate, titleCase } from '../lib/format';
import { useApiQuery } from '../lib/hooks';
import type { AuditEvent, Paginated } from '../types';

export function AuditPage() {
  const [entityType, setEntityType] = useState('');
  const [selected, setSelected] = useState<AuditEvent | null>(null);
  const audit = useApiQuery<Paginated<AuditEvent>>(['audit', entityType], `/audit${queryString({ entity_type: entityType, limit: 150 })}`);
  return <>
    <PageHeader eyebrow="IMMUTABLE · TENANT-ISOLATED GOVERNANCE AUDIT" title="Enterprise audit trail" description="Inspect immutable records for source registrations, synchronization runs, approvals, semantic certification, snapshot publications, and generated enterprise artifacts." />
    <div className="policy-banner"><Fingerprint size={19} /><div><strong>Audit records are append-only at the PostgreSQL layer</strong><span>Update and deletion triggers reject all mutations; tenant isolation and actor identity are enforced independently for every transaction.</span></div></div>
    <div className="toolbar"><div className="search-field"><Search size={17} /><select value={entityType} onChange={(event) => setEntityType(event.target.value)}><option value="">All governed entity types</option><option value="SOURCE_CONNECTION">Source connections</option><option value="SYNC_JOB">Synchronization jobs</option><option value="APPROVAL_REQUEST">Approval decisions</option><option value="CERTIFIED_MAPPING">Certified mappings</option><option value="CONTEXT_SNAPSHOT">Semantic snapshots</option><option value="DATA_MODEL">Enterprise models</option><option value="DATA_QUALITY_RULE">Quality rules</option></select></div><span className="api-contract-label"><ShieldCheck size={15} /> {audit.data?.total || 0} immutable records</span></div>
    <Panel title="Governance evidence and actor accountability" subtitle="Select an event to inspect its independently persisted decision state">
      {audit.isLoading ? <LoadingState /> : audit.error ? <ErrorState error={audit.error} /> : !audit.data?.items.length ? <EmptyState title="No governance audit events recorded" description="Source registration, synchronization, approvals, and snapshot publication automatically generate immutable audit evidence." /> : <div className="table-wrap"><table><thead><tr><th>Governance event</th><th>Entity type</th><th>Accountable actor</th><th>Entity identity</th><th>Occurred</th></tr></thead><tbody>{audit.data.items.map((event) => <tr key={event.id} className="clickable-row" onClick={() => setSelected(event)}><td><strong>{titleCase(event.event_type)}</strong></td><td>{event.entity_type}</td><td>{event.actor_id}</td><td className="mono-cell">{event.entity_id ? `${event.entity_id.slice(0, 13)}…` : 'System-level'}</td><td>{formatDate(event.occurred_at)}</td></tr>)}</tbody></table></div>}
    </Panel>
    {selected && <Modal title={titleCase(selected.event_type)} subtitle="Immutable evidence of actor identity, governed entity, and persisted state transition" onClose={() => setSelected(null)} wide><div className="detail-grid"><div><span>Event identity</span><strong className="detail-mono">{selected.id}</strong></div><div><span>Actor identity</span><strong>{selected.actor_id}</strong></div><div><span>Governed entity</span><strong>{selected.entity_type}</strong></div><div><span>Event timestamp</span><strong>{formatDate(selected.occurred_at)}</strong></div></div><div className="audit-state-grid"><div><h3>Previous governed state</h3><pre>{JSON.stringify(selected.previous_state || {}, null, 2)}</pre></div><div><h3>Persisted new state</h3><pre>{JSON.stringify(selected.new_state || {}, null, 2)}</pre></div></div></Modal>}
  </>;
}

