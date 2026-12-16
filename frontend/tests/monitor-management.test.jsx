import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App.jsx';

const path = '/api/v1/monitors';
const product = {
  id: 'product',
  name: 'Product API',
  url: 'https://api.example.com/health',
  intervalSeconds: 60,
  enabled: true,
  status: 'PENDING',
  lastCheckedAt: null,
  averageLatencyMs: null,
  uptimePercentage: null,
};

// jsdom has the dialog element but does not implement native modal behavior.
// Firefox smoke tests exercise the real focus and dismissal behavior.
Object.assign(HTMLDialogElement.prototype, {
  showModal() {
    this.open = true;
  },
  close() {
    this.open = false;
  },
});

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function addDialog() {
  fireEvent.click(screen.getByRole('button', { name: 'Add monitor' }));
  return screen.getByRole('dialog', { name: 'Add monitor' });
}

async function manageDialog() {
  const opener = await screen.findByRole('button', { name: 'Manage Product API' });
  opener.focus();
  fireEvent.click(opener);
  return screen.getByRole('dialog', { name: 'Manage monitor' });
}

function completeForm(dialog) {
  fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: product.name } });
  fireEvent.change(within(dialog).getByLabelText('Endpoint URL'), {
    target: { value: product.url },
  });
}

describe('monitor management', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('adds a monitor with selected interval and enabled state', async () => {
    const saved = { ...product, enabled: false, status: 'PAUSED', intervalSeconds: 300 };
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json({ data: [] }))
      .mockResolvedValueOnce(json({ data: saved }, 201))
      .mockResolvedValueOnce(json({ data: [saved] }));
    vi.stubGlobal('fetch', fetch);
    render(<App />);
    await screen.findByRole('heading', { name: 'No monitors yet' });
    const dialog = addDialog();
    expect(document.activeElement).toBe(within(dialog).getByLabelText('Name'));
    completeForm(dialog);
    fireEvent.change(within(dialog).getByLabelText('Check interval'), { target: { value: '300' } });
    fireEvent.click(within(dialog).getByLabelText('Enable monitoring'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add monitor' }));

    await screen.findByText('Monitor added.');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      within(screen.getByRole('row', { name: /Product API/ })).getByText('Paused'),
    ).toBeTruthy();
    expect(fetch.mock.calls[1][0]).toBe(path);
    const submitted = fetch.mock.calls[1][1];
    expect(submitted.method).toBe('POST');
    expect(JSON.parse(submitted.body)).toEqual({
      name: product.name,
      url: product.url,
      enabled: false,
      intervalSeconds: 300,
    });
  });

  it('keeps the draft open and labels the invalid field when the API rejects it', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json({ data: [] }))
      .mockResolvedValueOnce(
        json(
          {
            error: {
              message: 'Monitor configuration is invalid.',
              details: [{ field: 'url', message: 'Use the default port for HTTP or HTTPS.' }],
            },
          },
          400,
        ),
      );
    vi.stubGlobal('fetch', fetch);
    render(<App />);
    await screen.findByRole('heading', { name: 'No monitors yet' });
    const dialog = addDialog();
    completeForm(dialog);
    const url = within(dialog).getByLabelText('Endpoint URL');
    fireEvent.change(url, { target: { value: 'https://example.com:8443/health' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add monitor' }));

    expect((await within(dialog).findByRole('alert')).textContent).toContain(
      'configuration is invalid',
    );
    expect(url.value).toBe('https://example.com:8443/health');
    expect(url.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(url.getAttribute('aria-describedby')).textContent).toContain(
      'default port',
    );
  });

  it('sends only changed fields and discards a list request started before the edit', async () => {
    const oldList = Promise.withResolvers();
    const updated = { ...product, name: 'Store API' };
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json({ data: [product] }))
      .mockReturnValueOnce(oldList.promise)
      .mockResolvedValueOnce(json({ data: updated }))
      .mockResolvedValueOnce(json({ data: [updated] }));
    vi.stubGlobal('fetch', fetch);
    render(<App />);
    await screen.findByRole('button', { name: 'Manage Product API' });
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    const dialog = await manageDialog();
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: updated.name } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    await screen.findByRole('button', { name: 'Manage Store API' });
    expect(fetch.mock.calls[2][0]).toBe(path + '/product');
    expect(fetch.mock.calls[2][1].method).toBe('PATCH');
    expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ name: 'Store API' });
    expect(fetch.mock.calls[1][1].signal.aborted).toBe(true);
    await act(async () => oldList.resolve(json({ data: [product] })));
    expect(screen.queryByRole('button', { name: 'Manage Product API' })).toBeNull();
  });

  it('pauses, resumes and records a failed manual check without treating it as an API error', async () => {
    let monitor = product;
    const fetch = vi.fn(async (url, options) => {
      if (options.method === 'GET') return json({ data: [monitor] });
      if (options.method === 'PATCH') {
        const { enabled } = JSON.parse(options.body);
        monitor = { ...monitor, enabled, status: enabled ? 'PENDING' : 'PAUSED' };
        return json({ data: monitor });
      }
      if (url === path + '/product/checks' && options.method === 'POST') {
        monitor = { ...monitor, status: 'DOWN' };
        return json({ data: { status: 'DOWN', statusCode: null, errorCode: 'TIMEOUT' } }, 201);
      }
      throw new Error('Unexpected request');
    });
    vi.stubGlobal('fetch', fetch);
    render(<App />);
    const dialog = await manageDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Pause monitoring' }));
    expect(await within(dialog).findByText('Monitoring paused.')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Run check' }).disabled).toBe(true);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Resume monitoring' }));
    expect(await within(dialog).findByText('Monitoring resumed.')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Run check' }));
    expect(
      await within(dialog).findByText('Endpoint is down. The endpoint timed out.'),
    ).toBeTruthy();
    expect(within(dialog).queryByRole('alert')).toBeNull();
    await waitFor(() => {
      expect(
        within(screen.getByRole('row', { name: /Product API/ })).getByText('Down'),
      ).toBeTruthy();
    });
  });

  it('requires confirmation to delete and restores focus when the row is removed', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json({ data: [product] }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json({ data: [] }));
    vi.stubGlobal('fetch', fetch);
    render(<App />);
    let dialog = await manageDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete monitor' }));
    dialog = screen.getByRole('dialog', { name: 'Delete monitor' });
    const keep = within(dialog).getByRole('button', { name: 'Keep monitor' });
    expect(document.activeElement).toBe(keep);
    expect(fetch).toHaveBeenCalledOnce();
    fireEvent.click(keep);

    dialog = screen.getByRole('dialog', { name: 'Manage monitor' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete monitor' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete monitor' }));
    expect(await screen.findByText('Monitor deleted.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Manage Product API' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add monitor' }));
    expect(fetch.mock.calls[1][0]).toBe(path + '/product');
    expect(fetch.mock.calls[1][1].method).toBe('DELETE');
  });
});
