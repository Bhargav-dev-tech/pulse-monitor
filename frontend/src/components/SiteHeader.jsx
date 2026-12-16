export function SiteHeader({ error, refreshedAt }) {
  let connection = 'Connecting';
  if (error) connection = 'API unavailable';
  else if (refreshedAt) connection = 'Live updates';

  return (
    <header className="site-header">
      <div className="page-width header-inner">
        <a className="brand" href="#monitors">
          <span className="brand-mark" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          Pulse
        </a>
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
  );
}
