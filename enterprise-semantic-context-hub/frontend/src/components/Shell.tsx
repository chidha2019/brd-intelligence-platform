import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  Boxes,
  Braces,
  Cable,
  CheckCheck,
  Database,
  GitBranch,
  Layers3,
  LayoutDashboard,
  LockKeyhole,
  ScrollText,
  Settings2,
  ShieldCheck,
  Sparkles,
  UserRound,
  Waypoints,
} from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';

import { appConfig } from '../lib/api';

interface NavigationItem {
  label: string;
  path: string;
  icon: LucideIcon;
  layer?: string;
}

const navigation: { label: string; items: NavigationItem[] }[] = [
  {
    label: 'Command center',
    items: [{ label: 'Overview', path: '/', icon: LayoutDashboard }],
  },
  {
    label: 'Authoritative sources',
    items: [
      { label: 'Source connections', path: '/sources', icon: Cable },
      { label: 'Raw ingestion', path: '/bronze', icon: Database, layer: 'B' },
    ],
  },
  {
    label: 'Semantic intelligence',
    items: [
      { label: 'Canonical catalog', path: '/catalog', icon: Boxes, layer: 'S' },
      { label: 'Semantic resolution', path: '/resolution', icon: Waypoints, layer: 'S' },
      { label: 'Stewardship queue', path: '/stewardship', icon: UserRound },
      { label: 'Approvals', path: '/approvals', icon: CheckCheck },
    ],
  },
  {
    label: 'Certified context',
    items: [
      { label: 'Gold snapshots', path: '/snapshots', icon: Layers3, layer: 'G' },
      { label: 'Context explorer', path: '/context', icon: Sparkles, layer: 'G' },
      { label: 'Lineage graph', path: '/lineage', icon: GitBranch },
      { label: 'Data quality', path: '/quality', icon: ShieldCheck },
      { label: 'Data models', path: '/models', icon: Braces },
    ],
  },
  {
    label: 'Operational governance',
    items: [
      { label: 'Observability', path: '/observability', icon: Activity },
      { label: 'Audit trail', path: '/audit', icon: ScrollText },
      { label: 'Platform settings', path: '/settings', icon: Settings2 },
    ],
  },
];

export function Shell() {
  const actor = localStorage.getItem('semantic_actor') || appConfig.actorId;
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-symbol">
            <Waypoints size={21} />
          </div>
          <div>
            <strong>Context Hub</strong>
            <span>ENTERPRISE GOVERNANCE</span>
          </div>
        </div>

        <div className="tenant-indicator">
          <span className="tenant-status" />
          <div>
            <strong>Semantic production plane</strong>
            <span>Tenant-isolated metadata</span>
          </div>
          <LockKeyhole size={14} />
        </div>

        <nav className="side-navigation" aria-label="Governance navigation">
          {navigation.map((group) => (
            <section className="navigation-group" key={group.label}>
              <h2>{group.label}</h2>
              {group.items.map(({ label, path, icon: Icon, layer }) => (
                <NavLink
                  key={path}
                  to={path}
                  end={path === '/'}
                  className={({ isActive }) => `navigation-link ${isActive ? 'active' : ''}`}
                >
                  <Icon size={17} />
                  <span>{label}</span>
                  {layer && <span className={`layer-token layer-${layer.toLowerCase()}`}>{layer}</span>}
                </NavLink>
              ))}
            </section>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="actor-avatar">{actor.slice(0, 1).toUpperCase()}</div>
          <div>
            <strong>{actor}</strong>
            <span>Governance operator</span>
          </div>
        </div>
      </aside>

      <main className="workspace">
        <div className="workspace-topbar">
          <div className="environment-pill">
            <span /> Trusted semantic control plane
          </div>
          <div className="topbar-context">
            <span>Collibra + Databricks</span>
            <span className="topbar-divider" />
            <span>Evidence-backed certification</span>
          </div>
        </div>
        <div className="page-content">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

