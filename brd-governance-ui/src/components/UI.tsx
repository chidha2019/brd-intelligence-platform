import type { CSSProperties, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  CircleAlert,
  Clock3,
  Info,
  Sparkles,
  X,
} from 'lucide-react'
import type { Tone } from '../types'

export function Badge({ children, tone = 'neutral', dot = true }: { children: ReactNode; tone?: Tone; dot?: boolean }) {
  return <span className={`badge badge-${tone}`}>{dot && <i />}{children}</span>
}

export function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action && <div className="page-actions">{action}</div>}
    </div>
  )
}

export function Panel({
  title,
  subtitle,
  action,
  children,
  className = '',
}: {
  title?: string
  subtitle?: string
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`panel ${className}`}>
      {title && (
        <div className="panel-heading">
          <div>
            <h3>{title}</h3>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {action && <div>{action}</div>}
        </div>
      )}
      {children}
    </section>
  )
}

export function Button({
  children,
  onClick,
  variant = 'primary',
  disabled = false,
  type = 'button',
  className = '',
}: {
  children: ReactNode
  onClick?: () => void
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'back' | 'rich'
  disabled?: boolean
  type?: 'button' | 'submit'
  className?: string
}) {
  return (
    <button type={type} className={`button button-${variant} ${className}`} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  )
}

export function MetricCard({
  label,
  value,
  change,
  icon,
  tone = 'info',
  footnote,
}: {
  label: string
  value: string | number
  change: string
  icon: ReactNode
  tone?: Tone
  footnote: string
}) {
  const positive = !change.startsWith('-')

  return (
    <article className={`metric-card metric-${tone}`}>
      <div className="metric-top">
        <div className={`metric-icon tone-${tone}`}>{icon}</div>
        <span className={`metric-change ${positive ? 'up' : 'down'}`}>
          {positive ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
          {change}
        </span>
      </div>
      <span className="metric-label">{label}</span>
      <strong className="metric-value">{value}</strong>
      <span className="metric-footnote">{footnote}</span>
    </article>
  )
}

export function Progress({ value, tone = 'info', label }: { value: number; tone?: Tone; label?: string }) {
  return (
    <div className="progress-wrap">
      {label && <div className="progress-label"><span>{label}</span><strong>{value}%</strong></div>}
      <div className="progress-track">
        <span className={`progress-fill progress-${tone}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </div>
    </div>
  )
}

export function Donut({ value, label, color = '#56d9a8', size = 148 }: { value: number; label: string; color?: string; size?: number }) {
  const circumference = 2 * Math.PI * 44

  return (
    <div className="donut" style={{ '--donut-size': `${size}px` } as CSSProperties}>
      <svg viewBox="0 0 100 100" aria-label={`${label}: ${value}%`}>
        <circle className="donut-track" cx="50" cy="50" r="44" />
        <circle
          className="donut-progress"
          cx="50"
          cy="50"
          r="44"
          stroke={color}
          strokeDasharray={`${(value / 100) * circumference} ${circumference}`}
        />
      </svg>
      <div className="donut-content"><strong>{value}%</strong><span>{label}</span></div>
    </div>
  )
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <div className="empty-icon"><Sparkles size={25} /></div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  )
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Yes',
  cancelLabel = 'No',
  confirmDisabled = false,
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  confirmDisabled?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  if (!open) return null

  return createPortal(
    <div className="confirm-overlay" role="presentation" onClick={onCancel}>
      <div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="confirm-dialog-title" onClick={(event) => event.stopPropagation()}>
        <div className="confirm-dialog-copy">
          <h3 id="confirm-dialog-title">{title}</h3>
          <p>{description}</p>
        </div>
        <div className="confirm-dialog-actions">
          <Button variant="secondary" onClick={onCancel} disabled={confirmDisabled}>{cancelLabel}</Button>
          <Button onClick={onConfirm} disabled={confirmDisabled}>{confirmLabel}</Button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

export function Toast({ message, tone, dismiss }: { message: string; tone: Tone; dismiss: () => void }) {
  const Icon = tone === 'success' ? Check : tone === 'danger' ? CircleAlert : tone === 'warning' ? Clock3 : Info

  return (
    <div className={`toast toast-${tone}`} role="status">
      <Icon size={19} />
      <span>{message}</span>
      <button type="button" aria-label="Dismiss notification" onClick={dismiss}><X size={16} /></button>
    </div>
  )
}

export function statusTone(status: string): Tone {
  const value = status.toUpperCase()
  if (['VALIDATED', 'FOUND', 'APPROVED', 'SEALED', 'RESOLVED', 'HEALTHY', 'PASSED'].includes(value)) return 'success'
  if (['MISSING', 'REJECTED', 'FAILED', 'CRITICAL'].includes(value)) return 'danger'
  if (['REVIEW', 'PENDING', 'UNAPPROVED', 'HIGH'].includes(value)) return 'warning'
  return 'info'
}
