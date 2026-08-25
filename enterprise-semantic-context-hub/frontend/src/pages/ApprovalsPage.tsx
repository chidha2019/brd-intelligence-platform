import { useState } from 'react';
import { Check, ShieldCheck, UserRoundCheck, X } from 'lucide-react';

import { EmptyState, ErrorState, LoadingState, Modal, MutationMessage, PageHeader, Panel, StatusBadge } from '../components/ui';
import { appConfig } from '../lib/api';
import { formatDate, titleCase } from '../lib/format';
import { useApiMutation, useApiQuery } from '../lib/hooks';
import type { ApprovalRequest, ListResponse } from '../types';

interface ApprovalAction { approval_id: string; decision: 'APPROVED' | 'REJECTED'; comment: string }

export function ApprovalsPage() {
  const [status, setStatus] = useState('PENDING');
  const [selected, setSelected] = useState<ApprovalRequest | null>(null);
  const [comment, setComment] = useState('');
  const approvals = useApiQuery<ListResponse<ApprovalRequest>>(['approvals', status], `/approvals${status ? `?status=${status}` : ''}`);
  const decide = useApiMutation<{ status: string }, ApprovalAction>((payload) => `/approvals/${payload.approval_id}/decision`, {
    invalidate: [['approvals'], ['dashboard'], ['snapshots'], ['candidates']],
    body: (payload) => ({ decision: payload.decision, comment: payload.comment || null }),
    onSuccess: () => { setSelected(null); setComment(''); },
  });
  const actor = localStorage.getItem('semantic_actor') || appConfig.actorId;

  return <>
    <PageHeader eyebrow="MAKER-CHECKER · STRUCTURED APPROVAL EVIDENCE" title="Governance approvals" description="Approve semantic mappings, data-quality controls, model proposals, and Gold publications using independently persisted, auditable decisions." />
    <div className="policy-banner"><UserRoundCheck size={19} /><div><strong>Four-eyes governance is enforced by PostgreSQL</strong><span>The requester cannot approve their own decision. Current approval actor: <b>{actor}</b>. Change the actor in Platform Settings to validate maker-checker separation.</span></div></div>
    <div className="segmented-control">{['PENDING', 'APPROVED', 'REJECTED', ''].map((value) => <button key={value || 'all'} className={status === value ? 'active' : ''} onClick={() => setStatus(value)}>{value ? titleCase(value) : 'All decisions'}</button>)}</div>
    <MutationMessage error={decide.error} success={decide.isSuccess ? `Governance decision recorded: ${decide.data.status}.` : undefined} />
    <Panel title="Approval decision queue" subtitle="Approval requests are persisted independently from natural-language instructions and agent outputs">
      {approvals.isLoading ? <LoadingState /> : approvals.error ? <ErrorState error={approvals.error} /> : !approvals.data?.items.length ? <EmptyState title="No approval requests in this state" description="Create a semantic mapping or snapshot publication approval from the resolution workbench or Gold snapshot screen." /> : <div className="table-wrap"><table><thead><tr><th>Decision type</th><th>Governance domain</th><th>Requested by</th><th>Approvals</th><th>Status</th><th>Created</th><th /></tr></thead><tbody>{approvals.data.items.map((approval) => <tr key={approval.id}><td><strong>{titleCase(approval.request_type)}</strong><span className="table-subtext">{approval.target_type}</span></td><td>{approval.domain_key}</td><td>{approval.requested_by}</td><td>{approval.approvals_received}/{approval.required_approvals}</td><td><StatusBadge value={approval.status} /></td><td>{formatDate(approval.created_at)}</td><td>{approval.status === 'PENDING' && <button className="button button-secondary button-small" onClick={() => { decide.reset(); setSelected(approval); }}>Review</button>}</td></tr>)}</tbody></table></div>}
    </Panel>
    {selected && <Modal title="Record governance decision" subtitle="This approval becomes immutable evidence for downstream certification." onClose={() => setSelected(null)}><div className="detail-grid"><div><span>Approval type</span><strong>{titleCase(selected.request_type)}</strong></div><div><span>Domain</span><strong>{selected.domain_key}</strong></div><div><span>Requested by</span><strong>{selected.requested_by}</strong></div><div><span>Current decision-maker</span><strong>{actor}</strong></div></div>{selected.requested_by === actor && <div className="inline-message message-error"><ShieldCheck size={16} /> Maker-checker restriction: switch to a different approval actor in Platform Settings.</div>}<label className="form-field"><span>Decision justification</span><textarea value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Record the evidence reviewed and reason for this governance decision." rows={4} /></label><MutationMessage error={decide.error} /><div className="form-actions"><button className="button button-danger" disabled={decide.isPending || selected.requested_by === actor} onClick={() => decide.mutate({ approval_id: selected.id, decision: 'REJECTED', comment })}><X size={16} /> Reject</button><button className="button button-primary" disabled={decide.isPending || selected.requested_by === actor} onClick={() => decide.mutate({ approval_id: selected.id, decision: 'APPROVED', comment })}><Check size={16} /> Approve</button></div></Modal>}
  </>;
}

