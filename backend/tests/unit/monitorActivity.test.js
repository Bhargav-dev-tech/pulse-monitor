import { describe, expect, it } from 'vitest';
import { withMonitorCheck, withMonitorMutation } from '../../src/services/monitorActivity.js';

describe('monitor check guard', () => {
  it('applies a global capacity limit and releases slots after failure', async () => {
    const finish = Promise.withResolvers();
    const running = Array.from({ length: 5 }, (_, index) =>
      withMonitorCheck(String(index), () => finish.promise),
    );

    try {
      await expect(withMonitorCheck('six', async () => {})).rejects.toHaveProperty(
        'code',
        'CHECK_CAPACITY_REACHED',
      );
    } finally {
      finish.reject(new Error('Simulated failure'));
      await Promise.allSettled(running);
    }
    await expect(withMonitorCheck('six', async () => 'checked')).resolves.toBe('checked');
  });

  it('blocks new checks until the last concurrent mutation completes', async () => {
    const first = Promise.withResolvers();
    const second = Promise.withResolvers();
    const mutations = [
      withMonitorMutation('id', () => first.promise),
      withMonitorMutation('id', () => second.promise),
    ];
    try {
      first.resolve();
      await mutations[0];
      await expect(withMonitorCheck('ID', async () => {})).rejects.toHaveProperty(
        'code',
        'MONITOR_CONFLICT',
      );
    } finally {
      first.resolve();
      second.resolve();
      await Promise.allSettled(mutations);
    }
    await expect(withMonitorCheck('id', async () => 'checked')).resolves.toBe('checked');
  });
});
