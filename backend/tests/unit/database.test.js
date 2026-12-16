import mongoose from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isDatabaseReady } from '../../src/config/database.js';

describe('database readiness', () => {
  afterEach(() => vi.restoreAllMocks());

  it('returns immediately when disconnected', async () => {
    expect(await isDatabaseReady()).toBe(false);
  });

  it('requires a successful bounded ping even when connected', async () => {
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
    const command = vi
      .fn()
      .mockRejectedValueOnce(new Error('Timeout'))
      .mockResolvedValueOnce({ ok: 1 });
    vi.spyOn(mongoose, 'connection', 'get').mockReturnValue({
      readyState: mongoose.ConnectionStates.connected,
      db: { command },
    });

    expect(await isDatabaseReady()).toBe(false);
    expect(await isDatabaseReady()).toBe(true);
    expect(timeout).toHaveBeenCalledWith(1000);
    expect(command).toHaveBeenCalledWith({ ping: 1 }, { signal: controller.signal });
  });
});
