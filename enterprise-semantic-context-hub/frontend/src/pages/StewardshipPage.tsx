import { useState } from 'react';
import { UserRoundCheck } from 'lucide-react';

import { EmptyState, ErrorState, LoadingState, MutationMessage, PageHeader, Panel, StatusBadge } from '../components/ui';
import { formatDate, titleCase } from '../lib/format';
import { useApiMutation, useApiQuery } from '../lib/hooks';
import type { ListResponse, ReviewTask } from '../types';

interface ReviewAction { task_id: string; status: string }

export function StewardshipPage() {
  const [status, setStatus] = useState('OPEN');
  const reviews = useApiQuery<ListResponse<ReviewTask>>(['reviews', status], `/reviews${status ? `?status=${status}` : ''}`);
  const update = useApiMutation<ReviewTask, ReviewAction>((payload) => `/reviews/${payload.task_id}`, {
    method: 'PATCH',
    invalidate: [['reviews'], ['dashboard']],
    body: (payload) => ({ status: payload.status }),
  });
  return <>
    <PageHeader eyebrow="HUMAN-IN-THE-LOOP · DATA STEWARDSHIP" title="Stewardship review queue" description="Resolve ambiguous mappings, conflicting source evidence, governance exceptions, and quality findings before promotion into certified context." />
    <div className="segmented-control">{['OPEN', 'ASSIGNED', 'IN_REVIEW', 'APPROVED', 'REJECTED', ''].map((value) => <button key={value || 'all'} className={status === value ? 'active' : ''} onClick={() => setStatus(value)}>{value ? titleCase(value) : 'All tasks'}</button>)}</div>
    <MutationMessage error={update.error} success={update.isSuccess ? 'Stewardship decision recorded successfully.' : undefined} />
    <Panel title="Human review and exception resolution" subtitle="Stewardship tasks do not bypass independent maker-checker approval requirements">
      {reviews.isLoading ? <LoadingState /> : reviews.error ? <ErrorState error={reviews.error} /> : !reviews.data?.items.length ? <EmptyState title="No stewardship tasks in this state" description="Create review tasks for unresolved or conflicting semantic candidates in the resolution workbench." /> : <div className="review-grid">{reviews.data.items.map((task) => <article className="review-card" key={task.id}><div className="review-card-top"><StatusBadge value={task.severity} /><StatusBadge value={task.status} /></div><h3>{task.title}</h3><p>{task.description || 'Review authoritative source evidence and record a governed resolution.'}</p><div className="review-metadata"><span>{task.domain_key}</span><span>{task.assigned_to || 'Unassigned'}</span><span>{formatDate(task.created_at)}</span></div><div className="review-actions">{['OPEN', 'ASSIGNED'].includes(task.status) && <button className="button button-secondary button-small" onClick={() => update.mutate({ task_id: task.id, status: 'IN_REVIEW' })}><UserRoundCheck size={14} /> Start review</button>}{task.status === 'IN_REVIEW' && <><button className="button button-danger button-small" onClick={() => update.mutate({ task_id: task.id, status: 'REJECTED' })}>Reject</button><button className="button button-primary button-small" onClick={() => update.mutate({ task_id: task.id, status: 'APPROVED' })}>Resolve</button></>}</div></article>)}</div>}
    </Panel>
  </>;
}

