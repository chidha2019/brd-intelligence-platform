import { useState } from 'react';
import { CheckCircle2, LockKeyhole, Save, Server, ShieldCheck, UserRound } from 'lucide-react';

import { FormField, MutationMessage, PageHeader, Panel } from '../components/ui';
import { appConfig } from '../lib/api';

export function SettingsPage() {
  const [actor, setActor] = useState(localStorage.getItem('semantic_actor') || appConfig.actorId);
  const [token, setToken] = useState('');
  const [message, setMessage] = useState('');

  const saveActor = () => {
    localStorage.setItem('semantic_actor', actor.trim());
    setMessage('Approval actor updated. Reload the current page to apply the new operator identity.');
    window.setTimeout(() => window.location.reload(), 650);
  };

  const saveToken = () => {
    if (token.trim()) localStorage.setItem('semantic_access_token', token.trim());
    else localStorage.removeItem('semantic_access_token');
    setMessage(token.trim() ? 'JWT access token stored for this browser session.' : 'Stored access token removed.');
    setToken('');
  };

  return <>
    <PageHeader eyebrow="TENANT BOUNDARY · TRUSTED RUNTIME SETTINGS" title="Platform settings" description="Inspect the semantic control-plane environment, configure development approval actors, and attach externally issued production access tokens." />
    <MutationMessage success={message || undefined} />
    <div className="settings-grid"><Panel title="Tenant execution boundary" subtitle="Every database transaction receives a transaction-local, verified tenant identity"><div className="setting-row"><Server size={18} /><div><span>Python governance API</span><strong>{appConfig.apiOrigin}</strong></div><CheckCircle2 size={16} /></div><div className="setting-row"><LockKeyhole size={18} /><div><span>Tenant identity</span><strong className="detail-mono">{appConfig.tenantId}</strong></div></div><div className="setting-row"><ShieldCheck size={18} /><div><span>Governance environment</span><strong className="detail-mono">{appConfig.environmentId}</strong></div></div></Panel>
    <Panel title="Development approval actor" subtitle="Switch between maker and checker identities to validate four-eyes governance locally"><FormField label="Current operator identity"><input value={actor} onChange={(event) => setActor(event.target.value)} placeholder="governance-checker@example.com" /></FormField><button className="button button-primary" disabled={!actor.trim()} onClick={saveActor}><UserRound size={16} /> Apply governance operator</button><p className="setting-note">Production operator identity always comes from a validated JWT and cannot be overridden by browser-provided actor headers.</p></Panel>
    <Panel title="JWT access token" subtitle="Production deployments validate issuer, audience, expiry, signature, tenant claim, and granted roles"><FormField label="Externally issued Bearer token"><textarea rows={4} value={token} onChange={(event) => setToken(event.target.value)} placeholder="Paste an access token issued by your enterprise identity provider" /></FormField><button className="button button-secondary" onClick={saveToken}><Save size={16} /> {token.trim() ? 'Save access token' : 'Clear access token'}</button><p className="setting-note">Access tokens are used only as HTTP Authorization headers and are never sent to metadata storage or source registrations.</p></Panel>
    <Panel title="Operational guarantees" subtitle="Enterprise governance policies implemented across the Python service and PostgreSQL layer"><ul className="guarantee-list"><li><CheckCircle2 size={16} /> Row-level tenant isolation on every governed table</li><li><CheckCircle2 size={16} /> Immutable Bronze evidence and audit history</li><li><CheckCircle2 size={16} /> Source metadata SHA-256 integrity validation</li><li><CheckCircle2 size={16} /> External credential references and inline-secret rejection</li><li><CheckCircle2 size={16} /> Independent maker-checker approval decisions</li><li><CheckCircle2 size={16} /> Immutable published Gold semantic snapshots</li><li><CheckCircle2 size={16} /> Gold-only deterministic enterprise model generation</li></ul></Panel></div>
  </>;
}

