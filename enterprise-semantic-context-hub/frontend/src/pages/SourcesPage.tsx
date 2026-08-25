import { useState } from 'react';
import { Cable, Clock3, Play, Plus, RefreshCw, ShieldCheck } from 'lucide-react';

import { EmptyState, ErrorState, Form, FormField, LoadingState, Modal, MutationMessage, PageHeader, Panel, SourceBadge, StatusBadge } from '../components/ui';
import { appConfig } from '../lib/api';
import { formatDate, formatNumber, relativeTime } from '../lib/format';
import { useApiMutation, useApiQuery } from '../lib/hooks';
import type { ListResponse, SourceConnection, SyncJob } from '../types';

interface SourceForm {
  source_system: 'COLLIBRA' | 'DATABRICKS';
  connection_key: string;
  display_name: string;
  endpoint_url: string;
  credential_secret_ref: string;
  default_domain: string;
  catalogs: string;
  schemas: string;
  domain_ids: string;
  authentication: 'bearer' | 'basic';
  freshness_sla_seconds: number;
  include_lineage: boolean;
}

const initialForm: SourceForm = {
  source_system: 'COLLIBRA',
  connection_key: '',
  display_name: '',
  endpoint_url: '',
  credential_secret_ref: 'env://COLLIBRA_API_TOKEN',
  default_domain: 'Customer 360',
  catalogs: '',
  schemas: '',
  domain_ids: '',
  authentication: 'bearer',
  freshness_sla_seconds: 1800,
  include_lineage: false,
};

export function SourcesPage() {
  const [form, setForm] = useState<SourceForm>(initialForm);
  const [open, setOpen] = useState(false);
  const sources = useApiQuery<ListResponse<SourceConnection>>(['sources'], '/sources');
  const jobs = useApiQuery<ListResponse<SyncJob>>(['sync-jobs'], '/sources/jobs?limit=20');
  const createSource = useApiMutation<SourceConnection, Record<string, unknown>>('/sources', {
    invalidate: [['sources'], ['dashboard']],
    onSuccess: () => { setOpen(false); setForm(initialForm); },
  });
  const synchronize = useApiMutation<{ job_id: string }, { source_id: string }>(
    (payload) => `/sources/${payload.source_id}/synchronize`,
    {
      invalidate: [['sources'], ['sync-jobs'], ['dashboard']],
      body: () => ({ sync_mode: 'INCREMENTAL', run_in_background: true }),
    },
  );

  const submitSource = () => {
    const configuration: Record<string, unknown> = { default_domain: form.default_domain };
    if (form.source_system === 'DATABRICKS' && form.catalogs.trim()) {
      configuration.catalogs = form.catalogs.split(',').map((catalog) => catalog.trim()).filter(Boolean);
      configuration.include_columns = true;
    }
    if (form.source_system === 'DATABRICKS' && form.schemas.trim()) {
      configuration.schemas = form.schemas.split(',').map((schema) => schema.trim()).filter(Boolean);
    }
    if (form.source_system === 'DATABRICKS') configuration.include_lineage = form.include_lineage;
    if (form.source_system === 'COLLIBRA') {
      configuration.include_relationships = true;
      configuration.authentication = form.authentication;
      if (form.domain_ids.trim()) {
        configuration.domain_ids = form.domain_ids.split(',').map((identifier) => identifier.trim()).filter(Boolean);
      }
    }
    createSource.mutate({
      environment_id: appConfig.environmentId,
      source_system: form.source_system,
      connection_key: form.connection_key,
      display_name: form.display_name,
      endpoint_url: form.endpoint_url,
      credential_secret_ref: form.credential_secret_ref,
      connection_configuration: configuration,
      freshness_sla_seconds: form.freshness_sla_seconds,
    });
  };

  if (sources.isLoading) return <LoadingState message="Loading authoritative enterprise integrations…" />;
  if (sources.error) return <ErrorState error={sources.error} />;

  return (
    <>
      <PageHeader
        eyebrow="AUTHORITATIVE SYSTEM INTEGRATIONS"
        title="Source connections"
        description="Register Collibra and Databricks using external credential references, controlled scopes, and explicit freshness policies."
        actions={<button className="button button-primary" onClick={() => setOpen(true)}><Plus size={16} /> Register source</button>}
      />

      <div className="security-banner"><ShieldCheck size={18} /><div><strong>Credential-safe architecture</strong><span>Only env://, file://, or vault:// secret references are persisted. Raw tokens and API keys never enter metadata storage.</span></div></div>

      <Panel title="Registered authoritative systems" subtitle="Each source owns its synchronization scope, credential reference, and freshness SLA">
        {!sources.data?.items.length ? (
          <EmptyState title="Connect your first authoritative system" description="Register Collibra for approved business semantics and Databricks Unity Catalog for technical metadata." action={<button className="button button-secondary" onClick={() => setOpen(true)}><Cable size={16} /> Add source</button>} />
        ) : (
          <div className="source-card-grid">
            {sources.data.items.map((source) => (
              <article className="integration-card" key={source.id}>
                <div className="integration-top"><SourceBadge source={source.source_system} /><StatusBadge value={source.freshness_status || (source.active ? 'OPEN' : 'DISABLED')} /></div>
                <h3>{source.display_name}</h3>
                <p className="endpoint-value">{source.endpoint_url}</p>
                <div className="integration-details">
                  <span><Clock3 size={14} /> SLA: {Math.round(source.freshness_sla_seconds / 60)} minutes</span>
                  <span><RefreshCw size={14} /> Last successful: {relativeTime(source.last_successful_sync_at)}</span>
                  <span><ShieldCheck size={14} /> {source.credential_secret_ref}</span>
                </div>
                <button className="button button-secondary button-block" disabled={synchronize.isPending || !source.active} onClick={() => synchronize.mutate({ source_id: source.id })}>
                  <Play size={15} /> Start incremental sync
                </button>
              </article>
            ))}
          </div>
        )}
        <MutationMessage error={synchronize.error} success={synchronize.isSuccess ? 'Synchronization accepted and running in the background.' : undefined} />
      </Panel>

      <Panel title="Synchronization execution history" subtitle="Every ingestion run is auditable, bounded, and classified as succeeded, partial, or failed">
        {!jobs.data?.items.length ? (
          <EmptyState title="No synchronization executions" description="Start a source synchronization to collect immutable Bronze evidence and normalized Silver metadata." />
        ) : (
          <div className="table-wrap"><table><thead><tr><th>Source</th><th>Mode</th><th>Status</th><th>Discovered</th><th>Created</th><th>Failed</th><th>Started</th></tr></thead><tbody>
            {jobs.data.items.map((job) => <tr key={job.id}><td><strong>{job.source_name}</strong><span className="table-subtext">{job.source_system}</span></td><td>{job.sync_mode}</td><td><StatusBadge value={job.status} /></td><td>{formatNumber(job.records_discovered)}</td><td>{formatNumber(job.records_created)}</td><td className={job.records_failed ? 'danger-text' : ''}>{formatNumber(job.records_failed)}</td><td>{formatDate(job.started_at)}</td></tr>)}
          </tbody></table></div>
        )}
      </Panel>

      {open && <Modal title="Register authoritative source" subtitle="Credentials remain external; only a resolvable secret reference is stored." onClose={() => setOpen(false)}><Form onSubmit={(event) => { event.preventDefault(); submitSource(); }}>
        <FormField label="Authoritative system"><select value={form.source_system} onChange={(event) => { const source_system = event.target.value as SourceForm['source_system']; setForm({ ...form, source_system, credential_secret_ref: source_system === 'COLLIBRA' ? 'env://COLLIBRA_API_TOKEN' : 'env://DATABRICKS_TOKEN' }); }}><option value="COLLIBRA">Collibra Data Intelligence</option><option value="DATABRICKS">Databricks Unity Catalog</option></select></FormField>
        <FormField label="Connection key"><input required value={form.connection_key} onChange={(event) => setForm({ ...form, connection_key: event.target.value })} placeholder="collibra-enterprise" /></FormField>
        <FormField label="Display name"><input required value={form.display_name} onChange={(event) => setForm({ ...form, display_name: event.target.value })} placeholder="Enterprise Business Glossary" /></FormField>
        <FormField label="Endpoint URL"><input required type="url" value={form.endpoint_url} onChange={(event) => setForm({ ...form, endpoint_url: event.target.value })} placeholder={form.source_system === 'COLLIBRA' ? 'https://your-tenant.collibra.com' : 'https://your-workspace.cloud.databricks.com'} /></FormField>
        <FormField label="Credential reference" hint="Use env://VARIABLE, file:///mounted/secret, or vault://mount/path#field"><input required value={form.credential_secret_ref} onChange={(event) => setForm({ ...form, credential_secret_ref: event.target.value })} /></FormField>
        <FormField label="Governance domain"><input required value={form.default_domain} onChange={(event) => setForm({ ...form, default_domain: event.target.value })} /></FormField>
        {form.source_system === 'DATABRICKS' && <FormField label="Unity Catalog scope" hint="Comma-separated catalog names. Leave empty to discover accessible catalogs."><input value={form.catalogs} onChange={(event) => setForm({ ...form, catalogs: event.target.value })} placeholder="customer360_demo, enterprise_governance" /></FormField>}
        {form.source_system === 'DATABRICKS' && <FormField label="Schema scope" hint="Optional comma-separated schema names for least-privilege metadata discovery."><input value={form.schemas} onChange={(event) => setForm({ ...form, schemas: event.target.value })} placeholder="bronze, silver, gold" /></FormField>}
        {form.source_system === 'DATABRICKS' && <label className="checkbox-field"><input type="checkbox" checked={form.include_lineage} onChange={(event) => setForm({ ...form, include_lineage: event.target.checked })} /><span>Collect Unity Catalog runtime lineage; requires lineage API permissions</span></label>}
        {form.source_system === 'COLLIBRA' && <FormField label="Collibra domain scope" hint="Optional comma-separated Collibra domain UUIDs."><input value={form.domain_ids} onChange={(event) => setForm({ ...form, domain_ids: event.target.value })} placeholder="governed-domain-uuid" /></FormField>}
        {form.source_system === 'COLLIBRA' && <FormField label="Collibra authentication"><select value={form.authentication} onChange={(event) => setForm({ ...form, authentication: event.target.value as SourceForm['authentication'] })}><option value="bearer">Bearer token</option><option value="basic">Basic authentication from external secret</option></select></FormField>}
        <FormField label="Freshness SLA in seconds"><input type="number" min={30} value={form.freshness_sla_seconds} onChange={(event) => setForm({ ...form, freshness_sla_seconds: Number(event.target.value) })} /></FormField>
        <MutationMessage error={createSource.error} /><div className="form-actions"><button type="button" className="button button-ghost" onClick={() => setOpen(false)}>Cancel</button><button type="submit" className="button button-primary" disabled={createSource.isPending}>{createSource.isPending ? 'Registering…' : 'Register source'}</button></div>
      </Form></Modal>}
    </>
  );
}
