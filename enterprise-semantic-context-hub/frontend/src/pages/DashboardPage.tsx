import { Activity, Boxes, CheckCheck, Database, Layers3, ShieldCheck, Waypoints } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { EmptyState, ErrorState, LoadingState, MetricCard, PageHeader, Panel, SourceBadge, StatusBadge } from '../components/ui';
import { formatNumber, relativeTime, titleCase } from '../lib/format';
import { useApiQuery } from '../lib/hooks';
import type { DashboardResponse } from '../types';

const chartColors = ['#63a0ff', '#54d6ae', '#dfae61', '#ba9cff'];

export function DashboardPage() {
  const dashboard = useApiQuery<DashboardResponse>(['dashboard'], '/dashboard');
  if (dashboard.isLoading) return <LoadingState />;
  if (dashboard.error) return <ErrorState error={dashboard.error} />;
  if (!dashboard.data) return null;

  const { metrics, domains, source_health: sources, recent_activity: activity } = dashboard.data;
  const layerData = [
    { name: 'Bronze evidence', value: metrics.bronze_records },
    { name: 'Silver assets', value: metrics.canonical_assets },
    { name: 'Candidates', value: metrics.semantic_candidates },
    { name: 'Gold mappings', value: metrics.certified_mappings },
  ].filter((item) => item.value > 0);

  return (
    <>
      <PageHeader
        eyebrow="TRUSTED SEMANTIC CONTROL PLANE"
        title="Governance command center"
        description="Observe authoritative source health, semantic certification, stewardship decisions, and enterprise data readiness."
        actions={
          <Link className="button button-primary" to="/sources">
            <Database size={16} /> Manage sources
          </Link>
        }
      />

      <div className="metrics-grid">
        <MetricCard label="Source connections" value={formatNumber(metrics.connected_sources)} note="Authoritative integrations" icon={<Database size={17} />} />
        <MetricCard label="Canonical assets" value={formatNumber(metrics.canonical_assets)} note="Governed Silver metadata" icon={<Boxes size={17} />} accent="purple" />
        <MetricCard label="Certified mappings" value={formatNumber(metrics.certified_mappings)} note="Published Gold context" icon={<ShieldCheck size={17} />} accent="green" />
        <MetricCard label="Pending decisions" value={formatNumber(metrics.pending_reviews + metrics.pending_approvals)} note={`${metrics.pending_approvals} approvals · ${metrics.pending_reviews} reviews`} icon={<CheckCheck size={17} />} accent="amber" />
      </div>

      <div className="layer-flow">
        <article className="flow-step bronze-flow">
          <span>01 / IMMUTABLE EVIDENCE</span>
          <strong>Bronze ingestion</strong>
          <p>{formatNumber(metrics.bronze_records)} source-native metadata records</p>
        </article>
        <div className="flow-connector" />
        <article className="flow-step silver-flow">
          <span>02 / CANONICAL INTELLIGENCE</span>
          <strong>Silver resolution</strong>
          <p>{formatNumber(metrics.semantic_candidates)} explainable semantic candidates</p>
        </article>
        <div className="flow-connector" />
        <article className="flow-step gold-flow">
          <span>03 / CERTIFIED ENTERPRISE TRUTH</span>
          <strong>Gold snapshots</strong>
          <p>{formatNumber(metrics.published_snapshots)} approved published snapshots</p>
        </article>
      </div>

      <div className="dashboard-grid">
        <Panel title="Domain semantic coverage" subtitle="Business terms and physical metadata by governance domain">
          {domains.length === 0 ? (
            <EmptyState title="No domains synchronized" description="Register Collibra and Databricks sources to establish governed domain coverage." />
          ) : (
            <div className="chart-container">
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={domains} barGap={4}>
                  <CartesianGrid vertical={false} stroke="#202838" strokeDasharray="3 3" />
                  <XAxis dataKey="domain_key" tick={{ fill: '#91a0b9', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#78869d', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ background: '#111722', border: '1px solid #273246', borderRadius: 10 }} />
                  <Bar dataKey="business_terms" fill="#63a0ff" radius={[4, 4, 0, 0]} name="Business terms" />
                  <Bar dataKey="technical_columns" fill="#54d6ae" radius={[4, 4, 0, 0]} name="Technical columns" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>

        <Panel title="Metadata maturity" subtitle="Distribution across semantic certification layers">
          {layerData.length === 0 ? (
            <EmptyState title="Awaiting source evidence" description="Metadata maturity appears after your first successful source synchronization." />
          ) : (
            <>
              <div className="maturity-chart">
                <ResponsiveContainer width="100%" height={185}>
                  <PieChart>
                    <Pie data={layerData} dataKey="value" nameKey="name" innerRadius={56} outerRadius={78} paddingAngle={4}>
                      {layerData.map((item, index) => (
                        <Cell key={item.name} fill={chartColors[index % chartColors.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ background: '#111722', border: '1px solid #273246', borderRadius: 10 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="legend-grid">
                {layerData.map((item, index) => (
                  <div key={item.name}>
                    <i style={{ backgroundColor: chartColors[index % chartColors.length] }} />
                    <span>{item.name}</span>
                    <strong>{formatNumber(item.value)}</strong>
                  </div>
                ))}
              </div>
            </>
          )}
        </Panel>
      </div>

      <div className="dashboard-grid">
        <Panel title="Authoritative source health" subtitle="Freshness and recent synchronization status" action={<Link className="text-link" to="/sources">View integrations</Link>}>
          {sources.length === 0 ? (
            <EmptyState title="No sources configured" description="Connect Collibra and Databricks Unity Catalog to begin evidence-backed ingestion." />
          ) : (
            <div className="source-health-list">
              {sources.map((source) => (
                <div className="health-row" key={source.id || source.connection_key}>
                  <div>
                    <strong>{source.display_name}</strong>
                    <div className="subtle-text"><SourceBadge source={source.source_system} /> · synced {relativeTime(source.last_successful_sync_at)}</div>
                  </div>
                  <StatusBadge value={source.freshness_status} />
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Governance activity" subtitle="Immutable approval, ingestion, and certification audit events" action={<Link className="text-link" to="/audit">Open audit trail</Link>}>
          {activity.length === 0 ? (
            <EmptyState title="No governance events yet" description="Source registrations, approvals, and snapshot releases appear in the immutable audit trail." />
          ) : (
            <div className="activity-list">
              {activity.map((event) => (
                <div className="activity-row" key={event.id}>
                  <div className="activity-marker"><Activity size={14} /></div>
                  <div>
                    <strong>{titleCase(event.event_type)}</strong>
                    <span>{event.actor_id} · {relativeTime(event.occurred_at)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <div className="capability-strip">
        <span><Layers3 size={15} /> {metrics.published_snapshots} published releases</span>
        <span><Waypoints size={15} /> {metrics.lineage_edges} lineage relationships</span>
        <span><ShieldCheck size={15} /> {metrics.quality_rules} quality controls</span>
        <span><Activity size={15} /> {metrics.critical_findings} blocking findings</span>
      </div>
    </>
  );
}

