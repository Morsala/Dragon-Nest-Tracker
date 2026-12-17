import { Link, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Dashboard } from './pages/Dashboard';
import { Accounts } from './pages/Accounts';
import { Characters } from './pages/Characters';
import { Gold } from './pages/Gold';
import { Raids } from './pages/Raids';
import { Trackers } from './pages/Trackers';
import { TrackerDetail } from './pages/TrackerDetail';
import { SettingsPage } from './pages/Settings';
import { VersionHistory } from './pages/VersionHistory';
import { LiveConnection } from './components/LiveConnection';

function NotFound() {
  return (
    <div className="card p-8 text-center">
      <div className="mb-2 text-lg font-semibold">Страница не найдена</div>
      <Link className="text-sm text-accent2 hover:underline" to="/">
        Вернуться на дашборд
      </Link>
    </div>
  );
}

export default function App() {
  return (
    <>
      <LiveConnection />
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="accounts" element={<Accounts />} />
          <Route path="characters" element={<Characters />} />
          <Route path="gold" element={<Gold />} />
          <Route path="raids" element={<Raids />} />
          <Route path="trackers" element={<Trackers />} />
          <Route path="trackers/:id" element={<TrackerDetail />} />
          <Route path="versions" element={<VersionHistory />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </>
  );
}
