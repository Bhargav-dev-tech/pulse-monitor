import { useRef, useState } from 'react';
import { MonitorDialog } from './components/MonitorDialog.jsx';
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
  const { monitors, error, refreshing, refreshedAt, refresh, syncAfterWrite } = useMonitors();
  const [selection, setSelection] = useState(null);
  const [notice, setNotice] = useState(null);
  const addButton = useRef(null);
  let connection = 'Connecting';
  if (error) connection = 'API unavailable';
  else if (refreshedAt) connection = 'Live updates';

  function openEditor(monitor) {
    setNotice(null);
    setSelection({ monitor });
  }

  function monitorSaved(saved, message) {
    syncAfterWrite((list) =>
      list.some((monitor) => monitor.id === saved.id)
        ? list.map((monitor) => (monitor.id === saved.id ? saved : monitor))
        : [saved, ...list],
    );
    if (message) setNotice(message);
  }

  function monitorDeleted(deleted) {
    syncAfterWrite((list) => list.filter((monitor) => monitor.id !== deleted.id));
    setNotice('Monitor deleted.');
  }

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
          <div className="heading-actions">
            <button type="button" onClick={() => refresh()} disabled={refreshing}>
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
            <button
              ref={addButton}
              type="button"
              className="primary-button"
              onClick={() => openEditor(null)}
            >
              Add monitor
            </button>
          </div>
        </div>

        <HealthSummary monitors={monitors} />

        {notice && (
          <p className="dashboard-notice action-feedback" role="status">
            {notice}
          </p>
        )}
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
              <MonitorTable monitors={monitors} onManage={openEditor} />
              <p className="table-note">24-hour metrics use scheduled checks.</p>
            </>
          ) : monitors ? (
            <div className="table-state">
              <h3>No monitors yet</h3>
              <p>Add an HTTP or HTTPS endpoint to start monitoring.</p>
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
      {selection && (
        <MonitorDialog
          monitor={selection.monitor}
          onClose={() => setSelection(null)}
          onSaved={monitorSaved}
          onDeleted={monitorDeleted}
          onRefresh={syncAfterWrite}
          fallbackFocus={addButton}
        />
      )}
    </>
  );
}
