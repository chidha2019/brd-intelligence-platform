import { Fingerprint, LockKeyhole, ShieldCheck } from 'lucide-react';

import { EmptyState, ErrorState, LoadingState, MetricCard, PageHeader, Panel, SourceBadge, StatusBadge } from '../components/ui';
import { formatDate, formatNumber } from '../lib/format';
import { useApiQuery } from '../lib/hooks';
import type { BronzeEvent, DashboardResponse, Paginated } from '../types';

export function BronzePage() {
  const evidence = useApiQuery<Paginated<BronzeEvent>>(['bronze'], '/bronze/events?limit=100');
  const dashboard = useApiQuery<DashboardResponse>(['dashboard'], '/dashboard');
  if (evidence.isLoading) return <LoadingState message="Loading immutable source-native evidence…" />;
  if (evidence.error) return <ErrorState error={evidence.error} />;

  const items = evidence.data?.items || [];
  const sources = new Set(items.map((item) => item.source_system)).size;
  return <>
    <PageHeader eyebrow="BRONZE · IMMUTABLE AUTHORITATIVE EVIDENCE" title="Raw metadata ingestion" description="Source-native Collibra and Databricks metadata is append-only, SHA-256 verified, tenant-isolated, and scrubbed for credential fields." />
    <div className="metrics-grid three-columns"><MetricCard label="Bronze evidence records" value={formatNumber(evidence.data?.total)} note="Append-only source snapshots" icon={<Fingerprint size={17} />} accent="amber" /><MetricCard label="Active source systems" value={formatNumber(sources || dashboard.data?.metrics.connected_sources)} note="Governed authoritative origins" icon={<ShieldCheck size={17} />} /><MetricCard label="Integrity guarantees" value="SHA-256" note="Canonical payload hashing" icon={<LockKeyhole size={17} />} accent="green" /></div>
    <Panel title="Immutable ingestion ledger" subtitle="Payload hashes prove evidence integrity; raw payloads stay inside the governed service boundary">
      {!items.length ? <EmptyState title="No Bronze evidence collected" description="Synchronize a registered Collibra or Databricks connection to populate the immutable evidence ledger." /> : <div className="table-wrap"><table><thead><tr><th>Origin</th><th>Object type</th><th>Source object identity</th><th>Operation</th><th>SHA-256 fingerprint</th><th>Ingested</th></tr></thead><tbody>{items.map((event) => <tr key={event.id}><td><SourceBadge source={event.source_system} /></td><td>{event.source_object_type}</td><td className="mono-cell">{event.source_object_id}</td><td><StatusBadge value={event.operation_type} /></td><td className="hash-value" title={event.payload_hash}>{event.payload_hash.slice(0, 16)}…</td><td>{formatDate(event.ingested_at)}</td></tr>)}</tbody></table></div>}
    </Panel>
  </>;
}

