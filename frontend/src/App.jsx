import { MonitorTable, STATUS_LABELS } from './components/MonitorTable.jsx';
import { useMonitors } from './hooks/useMonitors.js';

const refreshTime = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' });

function HealthSummary({ monitors }) {
  const counts = { UP: 0, DOWN: 0, PENDING: 0, PAUSED: 0 };
  for (const monitor of monitors ?? []) counts[monitor.status] += 1;

  return (
    <dl className="health-summary" aria-label="Monitor counts">
      <div>
        <dt>Total monitors</dt>
        <dd>{monitors?.length ?? '—'}</dd>
      </div>
      {Object.entries(STATUS_LABELS).map(([status, label]) => (
        <div key={status}>
          <dt className={'status-' + status.toLowerCase()}>
            <span className="status-dot" aria-hidden="true" />
            {label}
          </dt>
          <dd>{monitors ? counts[status] : '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function App() {
  const { monitors, error, refreshing, refreshedAt, refresh } = useMonitors();
  let connection = 'Connecting';
  if (error) connection = 'API unavailable';
  else if (refreshedAt) connection = 'Live updates';

  return (
    <>
      <header className="site-header">
        <div className="page-width header-inner">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            Pulse
          </div>
          <div
            className={
              'connection ' + (error ? 'status-down' : refreshedAt ? 'status-up' : 'status-pending')
            }
          >
            <span className="status-dot" aria-hidden="true" />
            {connection}
          </div>
        </div>
      </header>

      <main className="page-width dashboard">
        <div className="page-heading">
          <div>
            <h1>Monitors</h1>
            <p>Refreshes every 15 seconds</p>
          </div>
          <button type="button" onClick={refresh} disabled={refreshing}>
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>

        <HealthSummary monitors={monitors} />

        {error && (
          <div className="error-message" role="alert">
            <strong>
              {monitors
                ? 'Refresh failed. Showing the last loaded data.'
                : 'Could not load monitors'}
            </strong>
            <span>{error}</span>
          </div>
        )}

        <section
          className="endpoints"
          aria-labelledby="endpoints-title"
          aria-busy={refreshing && !monitors}
        >
          <div className="section-heading">
            <h2 id="endpoints-title">Endpoints</h2>
            {refreshedAt && (
              <time dateTime={refreshedAt.toISOString()}>
                Refreshed at {refreshTime.format(refreshedAt)}
              </time>
            )}
          </div>
          {monitors?.length > 0 ? (
            <>
              <MonitorTable monitors={monitors} />
              <p className="table-note">24-hour metrics use scheduled checks.</p>
            </>
          ) : monitors ? (
            <div className="table-state">
              <h3>No monitors yet</h3>
              <p>
                Create a monitor with <code>POST /api/v1/monitors</code> to see it here.
              </p>
            </div>
          ) : refreshing ? (
            <p className="table-state" role="status">
              Loading monitors…
            </p>
          ) : (
            <p className="table-state">Refresh to try loading the monitor list again.</p>
          )}
        </section>
      </main>
    </>
  );
}
