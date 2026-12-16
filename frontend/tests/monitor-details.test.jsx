import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App.jsx';

const id = '507f1f77bcf86cd799439011';
const path = '/api/v1/monitors/' + id;
const monitor = {
  id,
  name: 'Product API',
  url: 'https://api.example.com/health',
  status: 'UP',
  enabled: true,
  lastCheckedAt: '2026-12-16T09:45:00.000Z',
};
const up = {
  id: 'up',
  status: 'UP',
  statusCode: 200,
  latencyMs: 145,
  errorCode: null,
  trigger: 'scheduled',
  checkedAt: monitor.lastCheckedAt,
};
const down = {
  id: 'down',
  status: 'DOWN',
  statusCode: null,
  latencyMs: 5000,
  errorCode: 'TIMEOUT',
  trigger: 'manual',
  checkedAt: '2026-12-16T09:30:00.000Z',
};
const chartStart = Date.parse('2026-12-16T08:00:00.000Z');
const statistics = {
  range: '24h',
  uptimePercentage: 80,
  averageLatencyMs: 120,
  completedChecks: 5,
  successfulChecks: 4,
  failedChecks: 1,
  series: [90, 110, null, 135, 145].map((averageLatencyMs, index) => ({
    timestamp: new Date(chartStart + index * 15 * 60_000).toISOString(),
    averageLatencyMs,
  })),
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockDetails({
  initialMonitor = monitor,
  initialStats = statistics,
  initialChecks = [up, down],
  failStatsOnce = false,
} = {}) {
  let current = initialMonitor;
  let checks = initialChecks;
  return vi.fn(async (url, options) => {
    if (url === '/api/v1/monitors') return json({ data: [current] });
    if (url === path) return json({ data: current });
    if (url === path + '/stats?range=24h') {
      if (failStatsOnce) {
        failStatsOnce = false;
        return json({ error: { message: 'Database unavailable.' } }, 503);
      }
      return json({ data: initialStats });
    }
    if (url === path + '/checks?limit=20') return json({ data: checks });
    if (url === path + '/checks' && options.method === 'POST') {
      checks = [down, ...checks];
      current = { ...current, status: 'DOWN', lastCheckedAt: down.checkedAt };
      return json({ data: down }, 201);
    }
    throw new Error('Unexpected API request: ' + url);
  });
}

function openDetailsDirectly(fetch) {
  window.history.replaceState(null, '', '#/monitors/' + id);
  vi.stubGlobal('fetch', fetch);
  render(<App />);
}

describe('monitor details', () => {
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(900);
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(250);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    cleanup();
    window.history.replaceState(null, '', '#monitors');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('opens from a monitor name, displays check history and returns to the list', async () => {
    const fetch = mockDetails();
    vi.stubGlobal('fetch', fetch);
    render(<App />);
    fireEvent.click(await screen.findByRole('link', { name: 'Product API' }));

    const history = await screen.findByRole(
      'region',
      { name: 'Check history table' },
      { timeout: 3000 },
    );
    expect(screen.getByRole('heading', { name: 'Product API', level: 1 })).toBeTruthy();
    expect(within(history).getByText('Scheduled')).toBeTruthy();
    expect(within(history).getByText('Manual')).toBeTruthy();
    expect(within(history).getByText('The endpoint timed out.')).toBeTruthy();
    expect(within(history).getByRole('cell', { name: 'No HTTP response' })).toBeTruthy();
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(
      expect.arrayContaining([path, path + '/stats?range=24h', path + '/checks?limit=20']),
    );

    const chart = screen.getByRole('figure', { name: 'Response time' });
    await waitFor(() => {
      const line = chart.querySelector('.recharts-line-curve')?.getAttribute('d');
      expect(line?.match(/M/g)).toHaveLength(2);
    });
    fireEvent.click(screen.getByRole('link', { name: 'All monitors' }));
    expect(await screen.findByRole('heading', { name: 'Monitors', level: 1 })).toBeTruthy();
  });

  it('shows empty history and no chart when there have been no checks', async () => {
    openDetailsDirectly(
      mockDetails({
        initialMonitor: { ...monitor, enabled: false, status: 'PAUSED', lastCheckedAt: null },
        initialStats: {
          ...statistics,
          uptimePercentage: null,
          averageLatencyMs: null,
          completedChecks: 0,
          failedChecks: 0,
          series: [],
        },
        initialChecks: [],
      }),
    );

    expect(await screen.findByText('No checks recorded for this endpoint yet.')).toBeTruthy();
    expect(screen.getByText('No successful scheduled checks in the last 24 hours.')).toBeTruthy();
    expect(screen.queryByRole('figure')).toBeNull();
    expect(screen.getByRole('button', { name: 'Run check' }).disabled).toBe(true);
  });

  it('allows retrying if the API cannot load details', async () => {
    openDetailsDirectly(mockDetails({ failStatsOnce: true }));
    expect((await screen.findByRole('alert')).textContent).toContain('Database unavailable.');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await screen.findByRole('heading', { name: 'Product API', level: 1 });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('refreshes check history after an unsuccessful manual observation', async () => {
    openDetailsDirectly(mockDetails({ initialChecks: [up] }));
    const history = await screen.findByRole('region', { name: 'Check history table' });
    expect(within(history).queryByText('Manual')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Run check' }));
    expect(await screen.findByText('Endpoint is down. The endpoint timed out.')).toBeTruthy();
    expect(await within(history).findByText('Manual')).toBeTruthy();
    expect(screen.getByText('80.00%')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
