import { runMonitorCheck } from './check.service.js';
import { findDueMonitors } from './monitor.service.js';
import { getCheckCapacity } from './monitorActivity.js';
import { AppError } from '../utils/AppError.js';

const POLL_INTERVAL_MS = 5000;
const MAX_BACKOFF_MS = 30_000;
const SKIPPED_CHECK_CODES = new Set([
  'CHECK_IN_PROGRESS',
  'CHECK_CAPACITY_REACHED',
  'CHECK_CANCELLED',
  'MONITOR_CONFLICT',
  'MONITOR_NOT_FOUND',
  'MONITOR_PAUSED',
]);

export function createScheduler({
  findDue = findDueMonitors,
  runCheck = runMonitorCheck,
  getCapacity = getCheckCapacity,
  logError = console.error,
} = {}) {
  let running = false;
  let timer;
  let inFlight;
  let delay = POLL_INTERVAL_MS;

  async function poll() {
    const { slots, busyIds } = getCapacity();
    if (slots === 0) return;

    const monitors = await findDue({ now: new Date(), limit: slots, busyIds });
    if (!running) return;

    const results = await Promise.allSettled(
      monitors.map(async ({ _id }) => runCheck(_id, 'scheduled')),
    );
    for (const result of results) {
      if (result.status === 'fulfilled') continue;
      const error = result.reason;
      if (error instanceof AppError && SKIPPED_CHECK_CODES.has(error.code)) continue;
      logError('Scheduled check failed.');
    }
  }

  function tick() {
    inFlight = poll()
      .then(() => {
        delay = POLL_INTERVAL_MS;
      })
      .catch(() => {
        logError('Scheduler could not load due monitors.');
        delay = Math.min(delay * 2, MAX_BACKOFF_MS);
      })
      .finally(() => {
        inFlight = undefined;
        if (running) timer = setTimeout(tick, delay);
      });
  }

  return {
    start() {
      if (running || inFlight) return;
      running = true;
      tick();
    },
    async stop() {
      running = false;
      clearTimeout(timer);
      await inFlight;
    },
  };
}
