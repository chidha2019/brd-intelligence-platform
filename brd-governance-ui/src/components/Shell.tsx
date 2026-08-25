import {
  Activity,
  Bell,
  BookOpenCheck,
  Boxes,
  Cable,
  ChevronDown,
  ClipboardCheck,
  FileInput,
  GitBranch,
  LayoutDashboard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { BrandLockup } from './BrandLockup'
import type { ReactNode } from 'react'
import type { AppMode, Screen } from '../types'

const sections: Array<{ label: string; entries: Array<{ id: Screen; label: string; icon: typeof Activity; count?: number }> }> = [
  { label: 'COMMAND CENTER', entries: [{ id: 'overview', label: 'Overview', icon: LayoutDashboard }] },
  { label: 'SPECIFICATION', entries: [{ id: 'intake', label: 'BRD intake', icon: FileInput }, { id: 'canonical', label: 'Canonical studio', icon: BookOpenCheck }] },
  { label: 'GOVERNANCE', entries: [{ id: 'validation', label: 'Asset validation', icon: ShieldCheck }, { id: 'gaps', label: 'Gap intelligence', icon: ShieldAlert }, { id: 'approvals', label: 'Approvals', icon: ClipboardCheck }] },
  { label: 'ENGINEERING', entries: [{ id: 'sttm', label: 'Source mapping', icon: Cable }, { id: 'pipeline', label: 'Pipeline canvas', icon: Boxes }, { id: 'lineage', label: 'Data lineage', icon: GitBranch }] },
  { label: 'ADMINISTRATION', entries: [{ id: 'audit', label: 'Audit trail', icon: Activity }, { id: 'settings', label: 'Connections', icon: Settings2 }] },
]

export function Shell({
  screen,
  navigate,
  children,
  user,
  mode,
  setMode,
  collapsed,
  setCollapsed,
  onLogout,
  gapCount = 0,
  approvalCount = 0,
}: {
  screen: Screen
  navigate: (screen: Screen) => void
  children: ReactNode
  user: string
  mode: AppMode
  setMode: (mode: AppMode) => void
  collapsed: boolean
  setCollapsed: (value: boolean) => void
  onLogout: () => void
  gapCount?: number
  approvalCount?: number
}) {
  const activeLabel = sections.flatMap((section) => section.entries).find((entry) => entry.id === screen)?.label
  const navSections = sections.map((section) => ({
    ...section,
    entries: section.entries.map((entry) => {
      if (entry.id === 'gaps' && gapCount > 0) return { ...entry, count: gapCount }
      if (entry.id === 'approvals' && approvalCount > 0) return { ...entry, count: approvalCount }
      return entry
    }),
  }))

  return (
    <div className={`app-shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
      <aside className="sidebar">
        <div className="sidebar-brand"><BrandLockup compact={collapsed} /></div>
        <div className="workspace-picker"><div className="workspace-avatar">C</div><div className="workspace-meta"><strong>Customer 360</strong><span>Retail Banking · PROD</span></div><ChevronDown size={15} /></div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          {navSections.map((section) => (
            <div className="nav-group" key={section.label}>
              <div className="nav-group-title">{section.label}</div>
              {section.entries.map((entry) => (
                <button type="button" key={entry.id} className={`nav-entry ${screen === entry.id ? 'active' : ''}`} onClick={() => navigate(entry.id)} title={entry.label}>
                  <entry.icon size={18} /><span>{entry.label}</span>{entry.count && <i>{entry.count}</i>}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-insight"><Sparkles size={16} /><div><strong>Governance AI</strong><span>4 agents active</span></div><i /></div>
        <button type="button" className="collapse-sidebar" onClick={() => setCollapsed(!collapsed)} aria-label="Toggle navigation">{collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}{!collapsed && <span>Collapse sidebar</span>}</button>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="breadcrumbs"><span>Customer 360</span><b>/</b><strong>{activeLabel}</strong></div>
          <div className="top-actions">
            <div className="global-search"><Search size={16} /><span>Search anything</span><kbd>⌘ K</kbd></div>
            <button type="button" className={`mode-switch mode-${mode}`} onClick={() => setMode(mode === 'demo' ? 'live' : 'demo')}><i />{mode === 'demo' ? 'DEMO MODE' : 'LIVE BACKEND'}</button>
            <button type="button" className="top-icon" aria-label="Notifications"><Bell size={19} /><i /></button>
            <button type="button" className="user-menu" onClick={onLogout} title="Sign out"><div className="user-avatar">{user.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</div><div><strong>{user}</strong><span>Governance Admin</span></div><LogOut size={15} /></button>
          </div>
        </header>
        <main className="main-content">{children}</main>
      </div>
    </div>
  )
}
