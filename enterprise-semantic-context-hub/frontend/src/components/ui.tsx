import type { FormEvent, ReactNode } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Database,
  LoaderCircle,
  ShieldAlert,
  X,
} from 'lucide-react';

import { titleCase } from '../lib/format';

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p className="page-description">{description}</p>
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function StatusBadge({ value }: { value: string | null | undefined }) {
  const normalized = value?.toUpperCase() || 'UNKNOWN';
  let tone = 'neutral';
  if (
    ['APPROVED', 'PUBLISHED', 'SUCCEEDED', 'VERIFIED', 'CURRENT', 'HEALTHY', 'CERTIFIED'].includes(
      normalized,
    )
  ) {
    tone = 'success';
  } else if (
    ['PENDING', 'REVIEW_REQUIRED', 'WARNING', 'RUNNING', 'PARTIAL', 'IN_REVIEW'].includes(normalized)
  ) {
    tone = 'warning';
  } else if (
    ['FAILED', 'REJECTED', 'CRITICAL', 'HIGH', 'BREACHED', 'STALE', 'CONFLICTED', 'REVOKED'].includes(
      normalized,
    )
  ) {
    tone = 'danger';
  } else if (['DRAFT', 'OPEN', 'CANDIDATE', 'NORMALIZED'].includes(normalized)) {
    tone = 'info';
  }
  return <span className={`status-badge status-${tone}`}>{titleCase(normalized)}</span>;
}

export function SourceBadge({ source }: { source: string }) {
  return <span className={`source-badge source-${source.toLowerCase()}`}>{titleCase(source)}</span>;
}

export function MetricCard({
  label,
  value,
  note,
  icon,
  accent = 'blue',
}: {
  label: string;
  value: string | number;
  note: string;
  icon: ReactNode;
  accent?: 'blue' | 'green' | 'amber' | 'purple';
}) {
  return (
    <article className={`metric-card accent-${accent}`}>
      <div className="metric-top">
        <span>{label}</span>
        <span className="metric-icon">{icon}</span>
      </div>
      <div className="metric-value">{value}</div>
      <div className="metric-note">{note}</div>
    </article>
  );
}

export function Panel({
  title,
  subtitle,
  action,
  children,
  className = '',
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`}>
      <div className="panel-heading">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action && <div>{action}</div>}
      </div>
      {children}
    </section>
  );
}

export function LoadingState({ message = 'Loading enterprise metadata…' }: { message?: string }) {
  return (
    <div className="state-screen loading-state">
      <LoaderCircle size={24} className="spin" />
      <span>{message}</span>
    </div>
  );
}

export function ErrorState({ error }: { error: Error }) {
  return (
    <div className="state-screen error-state">
      <AlertCircle size={26} />
      <div>
        <strong>Unable to retrieve governance data</strong>
        <p>{error.message}</p>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        <Database size={22} />
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function Modal({
  title,
  subtitle,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-heading">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function FormField({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="form-field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function Form({ children, onSubmit }: { children: ReactNode; onSubmit: (event: FormEvent) => void }) {
  return (
    <form className="form-grid" onSubmit={onSubmit}>
      {children}
    </form>
  );
}

export function MutationMessage({ error, success }: { error?: Error | null; success?: string }) {
  if (error) {
    return (
      <div className="inline-message message-error">
        <ShieldAlert size={16} />
        {error.message}
      </div>
    );
  }
  if (success) {
    return (
      <div className="inline-message message-success">
        <CheckCircle2 size={16} />
        {success}
      </div>
    );
  }
  return null;
}

export function ExternalLabel({ children }: { children: ReactNode }) {
  return (
    <span className="external-label">
      {children}
      <ArrowUpRight size={12} />
    </span>
  );
}

