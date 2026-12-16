import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App.jsx';

const api = {
  id: 'api',
  name: 'Product API',
  url: 'https://api.example.com/health',
  status: 'UP',
  uptimePercentage: 99.5,
  averageLatencyMs: 0,
  completedChecks: 200,
  lastCheckedAt: '2026-12-16T09:30:00.000Z',
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('monitor dashboard', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('shows loading and renders monitor counts, status and metrics from the API', async () => {
    const pending = Promise.withResolvers();
    const fetch = vi.fn(() => pending.promise);
    vi.stubGlobal('fetch', fetch);

    render(<App />);
    expect(screen.getByRole('status').textContent).toBe('Loading monitors…');
    expect(screen.getByRole('button', { name: 'Refreshing…' }).disabled).toBe(true);
    pending.resolve(
      json({
        data: [
          api,
          {
            id: 'paused',
            name: 'Paused API',
            url: 'https://paused.example.com/',
            status: 'PAUSED',
            uptimePercentage: null,
            averageLatencyMs: null,
            lastCheckedAt: null,
          },
        ],
      }),
    );

    const table = await screen.findByRole('table');
    const row = within(table).getByRole('row', { name: /Product API/ });
    expect(within(row).getByText('Up').textContent).toBe('Up');
    expect(within(row).getByText('99.50%')).toBeTruthy();
    expect(within(row).getByText('0 ms')).toBeTruthy();
    expect(row.querySelector('time')?.dateTime).toBe(api.lastCheckedAt);
    expect(within(table).getByText('Never')).toBeTruthy();
    expect(within(table).getByLabelText('No scheduled samples')).toBeTruthy();
    const counts = screen.getByText('Total monitors', { selector: 'dt' }).parentElement;
    expect(within(counts).getByText('2')).toBeTruthy();
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      '/api/v1/monitors',
      expect.objectContaining({ signal: expect.any(AbortSignal), cache: 'no-store' }),
    );
  });

  it('shows an empty state after a successful response with no monitors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ data: [] })));
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'No monitors yet' })).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows the API error on first load and can retry with the refresh button', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json({ error: { message: 'Database unavailable.' } }, 503))
      .mockResolvedValueOnce(json({ data: [api] }));
    vi.stubGlobal('fetch', fetch);
    render(<App />);

    expect((await screen.findByRole('alert')).textContent).toContain('Database unavailable.');
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findByRole('row', { name: /Product API/ })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('preserves loaded rows after a refresh error and updates them when the API recovers', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json({ data: [api] }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(json({ data: [{ ...api, status: 'DOWN' }] }));
    vi.stubGlobal('fetch', fetch);
    render(<App />);

    await screen.findByRole('row', { name: /Product API/ });
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Showing the last loaded data',
    );
    expect(screen.getByRole('row', { name: /Product API/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => {
      expect(
        within(screen.getByRole('row', { name: /Product API/ })).getByText('Down'),
      ).toBeTruthy();
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });

  it('polls while mounted, skips a refresh already in progress and cancels it on unmount', async () => {
    vi.useFakeTimers();
    const pending = Promise.withResolvers();
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json({ data: [api] }))
      .mockReturnValueOnce(pending.promise);
    vi.stubGlobal('fetch', fetch);
    const view = render(<App />);

    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(fetch).toHaveBeenCalledOnce();
    await act(async () => vi.advanceTimersByTimeAsync(15_000));
    expect(fetch).toHaveBeenCalledTimes(2);
    const signal = fetch.mock.calls[1][1].signal;
    await act(async () => vi.advanceTimersByTimeAsync(30_000));
    expect(fetch).toHaveBeenCalledTimes(2);

    view.unmount();
    expect(signal.aborted).toBe(true);
    pending.resolve(json({ data: [] }));
    await act(async () => vi.advanceTimersByTimeAsync(30_000));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('ignores the response from the first Strict Mode effect after cleanup', async () => {
    const old = Promise.withResolvers();
    const current = Promise.withResolvers();
    const fetch = vi.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
    vi.stubGlobal('fetch', fetch);
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    );

    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    current.resolve(json({ data: [api] }));
    await screen.findByRole('row', { name: /Product API/ });
    await act(async () => old.resolve(json({ data: [] })));
    expect(screen.getByRole('row', { name: /Product API/ })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'No monitors yet' })).toBeNull();
  });
});
