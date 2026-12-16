export async function fetchMonitors(signal) {
  const response = await fetch('/api/v1/monitors', {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    signal,
  });
  const payload = await response.json().catch(() => {
    signal.throwIfAborted();
    return null;
  });

  if (!response.ok) {
    throw new Error(payload?.error?.message ?? 'Could not load monitors from the Pulse API.');
  }
  if (!Array.isArray(payload?.data)) {
    throw new Error('The Pulse API returned an unexpected monitor list.');
  }
  return payload.data;
}
