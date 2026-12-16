import { formatCheckError, formatCheckTime, formatLatency } from '../format/monitors.js';
import { StatusBadge } from './StatusBadge.jsx';

export function CheckHistory({ checks }) {
  return (
    <section className="endpoints" aria-labelledby="check-history-title">
      <div className="section-heading">
        <h2 id="check-history-title">Recent checks</h2>
        {checks.length > 0 && <span className="section-meta">{checks.length} most recent</span>}
      </div>
      {checks.length === 0 ? (
        <p className="table-state">No checks recorded for this endpoint yet.</p>
      ) : (
        <div className="table-scroll" role="region" aria-label="Check history table" tabIndex={0}>
          <table className="history-table">
            <thead>
              <tr>
                <th scope="col">Checked at</th>
                <th scope="col">Status</th>
                <th scope="col">Trigger</th>
                <th scope="col">HTTP</th>
                <th scope="col" className="numeric">
                  Latency
                </th>
                <th scope="col">Details</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check) => (
                <tr key={check.id}>
                  <th scope="row" className="check-time">
                    <time dateTime={check.checkedAt} title={check.checkedAt}>
                      {formatCheckTime(check.checkedAt)}
                    </time>
                  </th>
                  <td>
                    <StatusBadge status={check.status} />
                  </td>
                  <td>{check.trigger === 'manual' ? 'Manual' : 'Scheduled'}</td>
                  <td aria-label={check.statusCode == null ? 'No HTTP response' : undefined}>
                    {check.statusCode ?? '—'}
                  </td>
                  <td className="numeric">{formatLatency(check.latencyMs)}</td>
                  <td className="muted">{formatCheckError(check.errorCode) ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
