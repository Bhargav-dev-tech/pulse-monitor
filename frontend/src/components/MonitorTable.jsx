import { formatCheckTime, formatLatency, formatUptime } from '../format/monitors.js';
import { StatusBadge } from './StatusBadge.jsx';

export function MonitorTable({ monitors, onManage }) {
  return (
    <div className="table-scroll" role="region" aria-label="Monitor table" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">Monitor</th>
            <th scope="col">Status</th>
            <th scope="col" className="numeric">
              Uptime (24h)
            </th>
            <th scope="col" className="numeric">
              Avg. latency (24h)
            </th>
            <th scope="col">Last check</th>
          </tr>
        </thead>
        <tbody>
          {monitors.map((monitor) => (
            <tr key={monitor.id}>
              <th scope="row">
                <div className="monitor-links">
                  <a className="monitor-name" href={`#/monitors/${monitor.id}`}>
                    {monitor.name}
                  </a>
                  <button
                    type="button"
                    className="manage-link text-button"
                    aria-label={`Manage ${monitor.name}`}
                    onClick={() => onManage(monitor)}
                  >
                    Manage
                  </button>
                </div>
                <span className="monitor-url" title={monitor.url}>
                  {monitor.url}
                </span>
              </th>
              <td>
                <StatusBadge status={monitor.status} />
              </td>
              <td
                className="numeric"
                aria-label={monitor.uptimePercentage == null ? 'No scheduled samples' : undefined}
              >
                {monitor.uptimePercentage == null ? (
                  <span className="muted">—</span>
                ) : (
                  <span title={monitor.completedChecks + ' scheduled checks'}>
                    {formatUptime(monitor.uptimePercentage)}
                  </span>
                )}
              </td>
              <td
                className="numeric"
                aria-label={monitor.averageLatencyMs == null ? 'No successful samples' : undefined}
              >
                {monitor.averageLatencyMs == null ? (
                  <span className="muted">—</span>
                ) : (
                  formatLatency(monitor.averageLatencyMs)
                )}
              </td>
              <td className="muted check-time">
                {monitor.lastCheckedAt ? (
                  <time dateTime={monitor.lastCheckedAt} title={monitor.lastCheckedAt}>
                    {formatCheckTime(monitor.lastCheckedAt)}
                  </time>
                ) : (
                  'Never'
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
