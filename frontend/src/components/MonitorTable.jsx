export const STATUS_LABELS = { UP: 'Up', DOWN: 'Down', PENDING: 'Pending', PAUSED: 'Paused' };

const uptime = new Intl.NumberFormat(undefined, {
  style: 'percent',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const latency = new Intl.NumberFormat(undefined, {
  style: 'unit',
  unit: 'millisecond',
  unitDisplay: 'short',
});
const checkTime = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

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
                <button
                  type="button"
                  className="monitor-name text-button"
                  aria-label={`Manage ${monitor.name}`}
                  onClick={() => onManage(monitor)}
                >
                  {monitor.name}
                </button>{' '}
                <span className="monitor-url" title={monitor.url}>
                  {monitor.url}
                </span>
              </th>
              <td>
                <span className={'status-badge status-' + monitor.status.toLowerCase()}>
                  <span className="status-dot" aria-hidden="true" />
                  {STATUS_LABELS[monitor.status]}
                </span>
              </td>
              <td
                className="numeric"
                aria-label={monitor.uptimePercentage == null ? 'No scheduled samples' : undefined}
              >
                {monitor.uptimePercentage == null ? (
                  <span className="muted">—</span>
                ) : (
                  <span title={monitor.completedChecks + ' scheduled checks'}>
                    {uptime.format(monitor.uptimePercentage / 100)}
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
                  latency.format(monitor.averageLatencyMs)
                )}
              </td>
              <td className="muted check-time">
                {monitor.lastCheckedAt ? (
                  <time dateTime={monitor.lastCheckedAt} title={monitor.lastCheckedAt}>
                    {checkTime.format(new Date(monitor.lastCheckedAt))}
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
