const MONITORS_PATH = '/api/v1/monitors';
const WRITE_TIMEOUT_MS = 15_000;

export function requestErrorMessage(error) {
  if (error.name === 'TimeoutError') return 'The Pulse API took too long to respond.';
  if (error instanceof TypeError) return 'Could not reach the Pulse API.';
  return error.message;
}

async function request(path, { method = 'GET', body, signal } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
    signal,
  });
  if (response.status === 204) return null;

  const payload = await response.json().catch(() => {
    signal?.throwIfAborted();
    return null;
  });
  if (!response.ok) {
    const error = new Error(
      payload?.error?.message ?? 'The Pulse API could not complete the request.',
    );
    if (Array.isArray(payload?.error?.details)) error.details = payload.error.details;
    throw error;
  }
  if (!payload?.data) {
    throw new Error('The Pulse API returned an unexpected response.');
  }

  return payload.data;
}

export async function fetchMonitors(signal) {
  const data = await request(MONITORS_PATH, { signal });
  if (!Array.isArray(data)) {
    throw new Error('The Pulse API returned an unexpected monitor list.');
  }
  return data;
}

function send(path, method, body) {
  return request(path, { method, body, signal: AbortSignal.timeout(WRITE_TIMEOUT_MS) });
}

function monitorPath(id) {
  return MONITORS_PATH + '/' + encodeURIComponent(id);
}

export function createMonitor(config) {
  return send(MONITORS_PATH, 'POST', config);
}

export function updateMonitor(id, changes) {
  return send(monitorPath(id), 'PATCH', changes);
}

export function deleteMonitor(id) {
  return send(monitorPath(id), 'DELETE');
}

export function runManualCheck(id) {
  return send(monitorPath(id) + '/checks', 'POST');
}

export async function fetchMonitorDetails(id, signal) {
  const path = monitorPath(id);
  const [monitor, statistics, checks] = await Promise.all([
    request(path, { signal }),
    request(path + '/stats?range=24h', { signal }),
    request(path + '/checks?limit=20', { signal }),
  ]);
  if (!monitor || !Array.isArray(checks) || !Array.isArray(statistics?.series)) {
    throw new Error('The Pulse API returned unexpected monitor details.');
  }
  return { monitor, statistics, checks };
}
