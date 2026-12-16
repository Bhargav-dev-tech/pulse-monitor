import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createScheduler } from '../../src/services/scheduler.js';
import { AppError } from '../../src/utils/AppError.js';

describe('scheduler polling', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('dispatches within the available capacity and skips polling when full', async () => {
    const findDue = vi.fn().mockResolvedValue([{ _id: 'due' }]);
    const runCheck = vi.fn().mockResolvedValue(null);
    const getCapacity = vi
      .fn()
      .mockReturnValueOnce({ slots: 1, busyIds: ['running'] })
      .mockReturnValue({ slots: 0, busyIds: ['running'] });
    const scheduler = createScheduler({ findDue, runCheck, getCapacity });
    try {
      scheduler.start();
      scheduler.start();
      await vi.advanceTimersByTimeAsync(0);
      expect(findDue).toHaveBeenCalledExactlyOnceWith({
        now: expect.any(Date),
        limit: 1,
        busyIds: ['running'],
      });
      expect(runCheck).toHaveBeenCalledExactlyOnceWith('due', 'scheduled');
      await vi.advanceTimersByTimeAsync(5000);
      expect(getCapacity).toHaveBeenCalledTimes(2);
      expect(findDue).toHaveBeenCalledOnce();
    } finally {
      await scheduler.stop();
    }
  });

  it('waits for in-flight checks on stop and never overlaps poll cycles', async () => {
    const finished = Promise.withResolvers();
    const findDue = vi.fn().mockResolvedValue([{ _id: 'due' }]);
    const runCheck = vi.fn(() => finished.promise);
    const scheduler = createScheduler({ findDue, runCheck });
    try {
      scheduler.start();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(runCheck).toHaveBeenCalledOnce();
      expect(findDue).toHaveBeenCalledOnce();

      const stopped = vi.fn();
      const draining = scheduler.stop().then(stopped);
      await vi.advanceTimersByTimeAsync(0);
      expect(stopped).not.toHaveBeenCalled();
      finished.resolve();
      await draining;
      await vi.advanceTimersByTimeAsync(30_000);
      expect(findDue).toHaveBeenCalledOnce();
    } finally {
      finished.resolve();
      await scheduler.stop();
    }
  });

  it('does not dispatch work from a query completed after stop', async () => {
    const pending = Promise.withResolvers();
    const runCheck = vi.fn();
    const scheduler = createScheduler({ findDue: () => pending.promise, runCheck });
    scheduler.start();
    const stopping = scheduler.stop();
    pending.resolve([{ _id: 'due' }]);
    await stopping;
    expect(runCheck).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('backs off on database errors, caps the delay and resets after recovery', async () => {
    const findDue = vi
      .fn()
      .mockRejectedValueOnce(new Error('Database unavailable'))
      .mockRejectedValueOnce(new Error('Database unavailable'))
      .mockRejectedValueOnce(new Error('Database unavailable'))
      .mockResolvedValue([]);
    const logError = vi.fn();
    const scheduler = createScheduler({ findDue, logError });
    try {
      scheduler.start();
      await vi.advanceTimersByTimeAsync(9999);
      expect(findDue).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(findDue).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(findDue).toHaveBeenCalledTimes(3);
      await vi.advanceTimersByTimeAsync(29_999);
      expect(findDue).toHaveBeenCalledTimes(3);
      await vi.advanceTimersByTimeAsync(1);
      expect(findDue).toHaveBeenCalledTimes(4);
      await vi.advanceTimersByTimeAsync(5000);
      expect(findDue).toHaveBeenCalledTimes(5);
      expect(logError).toHaveBeenCalledTimes(3);
    } finally {
      await scheduler.stop();
    }
  });

  it('ignores expected conflicts and logs unexpected check failures without stopping', async () => {
    const findDue = vi.fn().mockResolvedValue([{ _id: 'busy' }, { _id: 'broken' }]);
    const runCheck = vi
      .fn()
      .mockRejectedValueOnce(new AppError(409, 'CHECK_IN_PROGRESS', 'Busy'))
      .mockRejectedValueOnce(new Error('Database failure'))
      .mockResolvedValue(null);
    const logError = vi.fn();
    const scheduler = createScheduler({ findDue, runCheck, logError });
    try {
      scheduler.start();
      await vi.advanceTimersByTimeAsync(5000);
      expect(runCheck).toHaveBeenCalledTimes(4);
      expect(logError).toHaveBeenCalledExactlyOnceWith('Scheduled check failed.');
    } finally {
      await scheduler.stop();
    }
  });
});
