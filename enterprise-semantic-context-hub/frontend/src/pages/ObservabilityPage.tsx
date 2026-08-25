import { Activity, AlertTriangle, CheckCircle2, Database } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { EmptyState, ErrorState, LoadingState, MetricCard, PageHeader, Panel, StatusBadge } from '../components/ui';
import { formatDate, formatNumber } from '../lib/format';
import { useApiQuery } from '../lib/hooks';
import type { DashboardResponse, ListResponse, ObservabilityMetric, SyncJob } from '../types';

export function ObservabilityPage() {
  const dashboard = useApiQuery<DashboardResponse>(['dashboard'], '/dashboard');
  const metrics = useApiQuery<ListResponse<ObservabilityMetric>>(['observability'], '/observability/metrics?limit=100');
  const jobs = useApiQuery<ListResponse<SyncJob>>(['sync-jobs'], '/sources/jobs?limit=30');
  if (dashboard.isLoading || metrics.isLoading) return <LoadingState message="Loading enterprise observability signals…" />;
  if (dashboard.error) return <ErrorState error={dashboard.error} />;
  if (metrics.error) return <ErrorState error={metrics.error} />;

  const signals = metrics.data?.items || [];
  const breaches = signals.filter((signal) => ['BREACHED', 'WARNING'].includes(signal.metric_status)).length;
  const chartData = [...signals].reverse().slice(-24).map((signal) => ({ name: signal.measured_at.slice(11, 16), value: signal.metric_value || 0, metric: signal.metric_type }));
  return <>
    <PageHeader eyebrow="OPERATIONAL TELEMETRY · DATA HEALTH" title="Semantic observability" description="Track source freshness, metadata ingestion, quality breaches, asset-level runtime metrics, and synchronization failures across the governance control plane." />
    <div className="metrics-grid"><MetricCard label="Active source systems" value={formatNumber(dashboard.data?.metrics.connected_sources)} note="Monitored authoritative connections" icon={<Database size={17} />} /><MetricCard label="Health observations" value={formatNumber(signals.length)} note="Recent asset-level measurements" icon={<Activity size={17} />} accent="purple" /><MetricCard label="Source executions" value={formatNumber(jobs.data?.items.length)} note="Recent synchronization runs" icon={<CheckCircle2 size={17} />} accent="green" /><MetricCard label="Warnings and breaches" value={formatNumber(breaches)} note="Require operational investigation" icon={<AlertTriangle size={17} />} accent="amber" /></div>
    <Panel title="Asset health signal history" subtitle="Metric values are collected against exact governed asset identities">
      {!signals.length ? <EmptyState title="No runtime observability metrics recorded" description="Send asset-level freshness, row-count, null-rate, or runtime health observations through POST /api/v1/observability/metrics." /> : <div className="chart-container"><ResponsiveContainer width="100%" height={250}><LineChart data={chartData}><CartesianGrid stroke="#202838" strokeDasharray="3 3" /><XAxis dataKey="name" tick={{ fill: '#91a0b9', fontSize: 11 }} /><YAxis tick={{ fill: '#91a0b9', fontSize: 11 }} /><Tooltip contentStyle={{ background: '#111722', border: '1px solid #273246', borderRadius: 10 }} /><Line type="monotone" dataKey="value" stroke="#63a0ff" strokeWidth={2.5} dot={{ r: 3 }} /></LineChart></ResponsiveContainer></div>}
    </Panel>
    {!!signals.length && <Panel title="Recent asset measurements" subtitle="Every metric remains linked to authoritative metadata and expected thresholds"><div className="table-wrap"><table><thead><tr><th>Governed asset</th><th>Signal</th><th>Observed value</th><th>Expected interval</th><th>Health</th><th>Measured</th></tr></thead><tbody>{signals.map((metric) => <tr key={metric.id}><td><strong>{metric.canonical_name}</strong><span className="table-subtext">{metric.qualified_name}</span></td><td>{metric.metric_type}</td><td>{metric.metric_value ?? '—'} {metric.metric_unit || ''}</td><td>{metric.expected_minimum ?? '—'} to {metric.expected_maximum ?? '—'}</td><td><StatusBadge value={metric.metric_status} /></td><td>{formatDate(metric.measured_at)}</td></tr>)}</tbody></table></div></Panel>}
  </>;
}

