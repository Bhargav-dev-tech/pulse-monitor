export const STATUS_LABELS = { UP: 'Up', DOWN: 'Down', PENDING: 'Pending', PAUSED: 'Paused' };

export function StatusBadge({ status }) {
  return (
    <span className={'status-badge status-' + status.toLowerCase()}>
      <span className="status-dot" aria-hidden="true" />
      {STATUS_LABELS[status]}
    </span>
  );
}
