import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Play, Search, ShieldCheck, XCircle } from 'lucide-react';

import { EmptyState, ErrorState, LoadingState, Modal, MutationMessage, PageHeader, Panel, SourceBadge, StatusBadge } from '../components/ui';
import { appConfig, queryString } from '../lib/api';
import { formatDate, percentage } from '../lib/format';
import { useApiMutation, useApiQuery } from '../lib/hooks';
import type { Paginated, SemanticCandidate } from '../types';

function PolicySignal({ label, passed }: { label: string; passed: boolean }) {
  return <div className={`policy-signal ${passed ? 'signal-pass' : 'signal-fail'}`}>{passed ? <CheckCircle2 size={15} /> : <XCircle size={15} />}<span>{label}</span></div>;
}

export function ResolutionPage() {
  const [domain, setDomain] = useState('Customer 360');
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const candidates = useApiQuery<Paginated<SemanticCandidate>>(['candidates', domain, status], `/candidates${queryString({ domain_key: domain, verification_status: status, limit: 100 })}`);
  const detail = useApiQuery<SemanticCandidate>(['candidate', selected || ''], `/candidates/${selected}`, Boolean(selected));
  const discover = useApiMutation<{ candidates_discovered: number }, { environment_id: string; domain_key: string; minimum_score: number }>('/candidates/discover', { invalidate: [['candidates'], ['dashboard']] });
  const createApproval = useApiMutation<{ id: string }, Record<string, unknown>>('/approvals', { invalidate: [['approvals'], ['dashboard']] });
  const createReview = useApiMutation<{ id: string }, Record<string, unknown>>('/reviews', { invalidate: [['reviews'], ['dashboard']] });

  const requestApproval = (candidate: SemanticCandidate) => {
    createApproval.mutate({
      environment_id: candidate.environment_id,
      request_type: 'SEMANTIC_MAPPING',
      target_type: 'MATCH_CANDIDATE',
      target_id: candidate.id,
      domain_key: candidate.domain_key,
      required_approvals: 1,
      approval_context: { businessTerm: candidate.business_term, technicalAsset: candidate.technical_qualified_name },
    });
  };

  return <>
    <PageHeader eyebrow="SILVER · EVIDENCE-BACKED ENTITY RESOLUTION" title="Semantic resolution workbench" description="Compare approved business vocabulary with physical Databricks metadata. Similarity scores identify candidates but never independently certify enterprise truth." actions={<button className="button button-primary" disabled={discover.isPending || !domain} onClick={() => discover.mutate({ environment_id: appConfig.environmentId, domain_key: domain, minimum_score: 0.34 })}><Play size={16} /> {discover.isPending ? 'Discovering…' : 'Discover candidates'}</button>} />
    <div className="policy-banner"><ShieldCheck size={19} /><div><strong>Certification requires evidence, not AI confidence</strong><span>Gold publication checks authoritative Collibra + Databricks records, freshness, domain compatibility, datatype controls, classification, conflicts, and approval evidence.</span></div></div>
    <div className="toolbar"><div className="search-field"><Search size={17} /><input value={domain} onChange={(event) => setDomain(event.target.value)} placeholder="Governance domain" /></div><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All verification states</option><option value="REVIEW_REQUIRED">Requires steward review</option><option value="VERIFIED">Authoritatively verified</option><option value="CONFLICTED">Conflicted</option></select></div>
    <MutationMessage error={discover.error || createApproval.error || createReview.error} success={discover.isSuccess ? `Discovery completed: ${discover.data.candidates_discovered} evidence-backed candidates evaluated.` : createApproval.isSuccess ? 'Maker-checker approval request created.' : createReview.isSuccess ? 'Steward review task created.' : undefined} />
    <Panel title="Cross-source mapping candidates" subtitle={`${candidates.data?.total || 0} candidates evaluated against deterministic governance controls`}>
      {candidates.isLoading ? <LoadingState /> : candidates.error ? <ErrorState error={candidates.error} /> : !candidates.data?.items.length ? <EmptyState title="No semantic candidates discovered" description="Synchronize both authoritative systems and run candidate discovery for a domain shared by Collibra and Databricks." /> : <div className="candidate-list">{candidates.data.items.map((candidate) => <article className="candidate-card" key={candidate.id} onClick={() => setSelected(candidate.id)}><div className="candidate-mapping"><div><SourceBadge source="COLLIBRA" /><strong>{candidate.business_term}</strong><span>{candidate.business_definition || 'Business definition unavailable'}</span></div><div className="mapping-arrow">→</div><div><SourceBadge source="DATABRICKS" /><strong>{candidate.technical_qualified_name}</strong><span>{candidate.technical_data_type || 'Datatype unavailable'}</span></div></div><div className="candidate-meta"><div className="confidence-block"><span>Candidate score</span><strong>{percentage(candidate.aggregate_score)}</strong></div><StatusBadge value={candidate.verification_status} />{candidate.eligible_for_auto_certification ? <span className="eligible-label"><CheckCircle2 size={14} /> Policy eligible</span> : <span className="review-label"><AlertTriangle size={14} /> Steward decision</span>}</div></article>)}</div>}
    </Panel>
    {selected && <Modal title={detail.data?.business_term || 'Semantic mapping candidate'} subtitle="Authoritative source evidence and deterministic certification policy evaluation" onClose={() => { setSelected(null); createApproval.reset(); createReview.reset(); }} wide>{detail.isLoading ? <LoadingState /> : detail.error ? <ErrorState error={detail.error} /> : detail.data && <><div className="mapping-comparison"><div><SourceBadge source="COLLIBRA" /><strong>{detail.data.business_term}</strong><span>{detail.data.business_definition}</span></div><div className="comparison-arrow">⟶</div><div><SourceBadge source="DATABRICKS" /><strong>{detail.data.technical_qualified_name}</strong><span>{detail.data.technical_data_type}</span></div></div><div className="policy-grid"><PolicySignal label="Governance domain matches" passed={detail.data.domain_matches} /><PolicySignal label="Datatype compatibility verified" passed={detail.data.data_type_compatible} /><PolicySignal label="Classification policy compatible" passed={detail.data.classification_compatible} /><PolicySignal label="Authoritative source data is current" passed={detail.data.metadata_is_current} /><PolicySignal label="Approved source mapping exists" passed={detail.data.authoritative_mapping_exists} /><PolicySignal label="No competing semantic candidates" passed={!detail.data.competing_candidate_exists} /></div><h3 className="section-title">Authoritative source evidence</h3><div className="evidence-list">{detail.data.source_evidence?.map((evidence) => <div className="evidence-row" key={evidence.id}><SourceBadge source={evidence.source_system} /><div><strong>{evidence.evidence_type}</strong><span>{evidence.source_object_id}</span></div><span>{formatDate(evidence.observed_at)}</span></div>)}</div><MutationMessage error={createApproval.error || createReview.error} success={createApproval.isSuccess ? 'Approval request created. A different actor must approve it.' : createReview.isSuccess ? 'Stewardship review task created.' : undefined} /><div className="form-actions"><button className="button button-secondary" disabled={createReview.isPending} onClick={() => createReview.mutate({ environment_id: detail.data!.environment_id, domain_key: detail.data!.domain_key, target_type: 'MATCH_CANDIDATE', target_id: detail.data!.id, severity: 'MEDIUM', title: `Review mapping: ${detail.data!.business_term}`, description: detail.data!.technical_qualified_name })}>Create review task</button><button className="button button-primary" disabled={createApproval.isPending} onClick={() => requestApproval(detail.data!)}>Request mapping approval</button></div></>}</Modal>}
  </>;
}
