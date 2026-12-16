import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchMonitorDetails, requestErrorMessage, runManualCheck } from '../api/monitors.js';
import { CheckHistory } from '../components/CheckHistory.jsx';
import { LatencyChart } from '../components/LatencyChart.jsx';
import { SiteHeader } from '../components/SiteHeader.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { checkFeedback, formatCheckTime, formatLatency, formatUptime } from '../format/monitors.js';
import { usePollingResource } from '../hooks/usePollingResource.js';
import './monitorDetails.css';

function DetailSummary({ monitor, statistics }) {
  return (
    <dl className="health-summary detail-summary" aria-label="Monitor summary">
      <div>
        <dt>Status</dt>
        <dd>
          <StatusBadge status={monitor.status} />
          <span className="metric-note">
            {monitor.lastCheckedAt ? (
              <time dateTime={monitor.lastCheckedAt}>
                Last check {formatCheckTime(monitor.lastCheckedAt)}
              </time>
            ) : (
              'No check yet'
            )}
          </span>
        </dd>
      </div>
      <div>
        <dt>Uptime (24h)</dt>
        <dd>
          {statistics.uptimePercentage == null ? '—' : formatUptime(statistics.uptimePercentage)}
        </dd>
      </div>
      <div>
        <dt>Avg. latency (24h)</dt>
        <dd>
          {statistics.averageLatencyMs == null ? '—' : formatLatency(statistics.averageLatencyMs)}
        </dd>
      </div>
      <div>
        <dt>Scheduled checks</dt>
        <dd>
          {statistics.completedChecks}
          <span className="metric-note">{statistics.failedChecks} failed in 24h</span>
        </dd>
      </div>
    </dl>
  );
}

export default function MonitorDetails({ id }) {
  const load = useCallback((signal) => fetchMonitorDetails(id, signal), [id]);
  const { data, error, refreshing, refreshedAt, refresh } = usePollingResource(load);
  const [checking, setChecking] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [checkError, setCheckError] = useState(null);
  const heading = useRef(null);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    heading.current?.focus();
    return () => {
      mounted.current = false;
    };
  }, []);

  async function checkNow() {
    setChecking(true);
    setFeedback(null);
    setCheckError(null);
    try {
      const result = await runManualCheck(id);
      if (mounted.current) {
        setFeedback(checkFeedback(result));
        await refresh({ replaceActive: true });
      }
    } catch (failure) {
      if (mounted.current) setCheckError(requestErrorMessage(failure));
    } finally {
      if (mounted.current) setChecking(false);
    }
  }

  const monitor = data?.monitor;
  return (
    <>
      <SiteHeader error={error} refreshedAt={refreshedAt} />
      <main className="page-width dashboard details-page">
        <a className="back-link" href="#monitors">
          <span aria-hidden="true">← </span>All monitors
        </a>
        <div className="page-heading">
          <div className="detail-heading">
            <h1 ref={heading} tabIndex={-1}>
              {monitor?.name ?? 'Monitor details'}
            </h1>
            {monitor && <p className="detail-url">{monitor.url}</p>}
          </div>
          <div className="heading-actions">
            <button type="button" onClick={() => refresh()} disabled={refreshing}>
              Refresh
            </button>
            {monitor && (
              <button
                type="button"
                className="primary-button"
                onClick={checkNow}
                disabled={checking || !monitor.enabled}
              >
                {checking ? 'Checking…' : 'Run check'}
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="error-message" role="alert">
            <strong>
              {data
                ? 'Refresh failed. Showing the last loaded details.'
                : 'Could not load monitor details'}
            </strong>
            <span>{error}</span>
          </div>
        )}
        {checkError && (
          <p className="error-message" role="alert">
            {checkError}
          </p>
        )}
        {feedback && (
          <p className="action-feedback" role="status">
            {feedback}
          </p>
        )}

        {data ? (
          <>
            <DetailSummary monitor={monitor} statistics={data.statistics} />
            <LatencyChart series={data.statistics.series} />
            <CheckHistory checks={data.checks} />
          </>
        ) : (
          refreshing && (
            <p className="table-state" role="status">
              Loading monitor details…
            </p>
          )
        )}
      </main>
    </>
  );
}
