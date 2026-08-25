import { Navigate, Route, Routes } from 'react-router-dom';

import { Shell } from './components/Shell';
import { ApprovalsPage } from './pages/ApprovalsPage';
import { AuditPage } from './pages/AuditPage';
import { BronzePage } from './pages/BronzePage';
import { CatalogPage } from './pages/CatalogPage';
import { ContextPage } from './pages/ContextPage';
import { DashboardPage } from './pages/DashboardPage';
import { LineagePage } from './pages/LineagePage';
import { ModelsPage } from './pages/ModelsPage';
import { ObservabilityPage } from './pages/ObservabilityPage';
import { QualityPage } from './pages/QualityPage';
import { ResolutionPage } from './pages/ResolutionPage';
import { SettingsPage } from './pages/SettingsPage';
import { SnapshotsPage } from './pages/SnapshotsPage';
import { SourcesPage } from './pages/SourcesPage';
import { StewardshipPage } from './pages/StewardshipPage';

export function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<DashboardPage />} />
        <Route path="sources" element={<SourcesPage />} />
        <Route path="bronze" element={<BronzePage />} />
        <Route path="catalog" element={<CatalogPage />} />
        <Route path="resolution" element={<ResolutionPage />} />
        <Route path="stewardship" element={<StewardshipPage />} />
        <Route path="approvals" element={<ApprovalsPage />} />
        <Route path="snapshots" element={<SnapshotsPage />} />
        <Route path="context" element={<ContextPage />} />
        <Route path="lineage" element={<LineagePage />} />
        <Route path="quality" element={<QualityPage />} />
        <Route path="models" element={<ModelsPage />} />
        <Route path="observability" element={<ObservabilityPage />} />
        <Route path="audit" element={<AuditPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

