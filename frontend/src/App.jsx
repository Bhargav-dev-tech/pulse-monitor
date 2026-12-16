import { lazy, Suspense, useEffect, useState } from 'react';
import { Dashboard } from './pages/Dashboard.jsx';

const MonitorDetails = lazy(() => import('./pages/MonitorDetails.jsx'));

function selectedMonitor() {
  return /^#\/monitors\/([a-f\d]{24})$/i.exec(window.location.hash)?.[1] ?? null;
}

export default function App() {
  const [monitorId, setMonitorId] = useState(selectedMonitor);

  useEffect(() => {
    const update = () => setMonitorId(selectedMonitor());
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);

  return monitorId ? (
    <Suspense
      fallback={
        <main className="page-width dashboard" role="status">
          Loading monitor…
        </main>
      }
    >
      <MonitorDetails key={monitorId} id={monitorId} />
    </Suspense>
  ) : (
    <Dashboard />
  );
}
