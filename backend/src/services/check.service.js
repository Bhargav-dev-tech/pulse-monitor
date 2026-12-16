import CheckResult, { HISTORY_RETENTION_SECONDS } from '../models/CheckResult.js';
import { AppError } from '../utils/AppError.js';
import { probeHttp } from './httpProbe.service.js';
import { advanceMonitorSchedule, getMonitor, validateMonitorId } from './monitor.service.js';
import { withMonitorCheck } from './monitorActivity.js';

const MANUAL_COOLDOWN_MS = 10_000;

export function runMonitorCheck(id, trigger) {
  validateMonitorId(id);
  return withMonitorCheck(id, async (signal) => {
    const monitor = await getMonitor(id);
    signal.throwIfAborted();
    if (!monitor.enabled) {
      throw new AppError(409, 'MONITOR_PAUSED', 'Resume the monitor before running a check.');
    }

    if (trigger === 'manual') {
      const recent = await CheckResult.exists({
        monitorId: monitor._id,
        trigger: 'manual',
        checkedAt: { $gte: new Date(Date.now() - MANUAL_COOLDOWN_MS) },
      });
      signal.throwIfAborted();
      if (recent) {
        throw new AppError(429, 'CHECK_RATE_LIMIT', 'Wait ten seconds between manual checks.');
      }
    } else if (!(await advanceMonitorSchedule(monitor))) {
      return null;
    }

    signal.throwIfAborted();
    const observation = await probeHttp(monitor.url, { signal });
    signal.throwIfAborted();
    return CheckResult.create({
      ...observation,
      monitorId: monitor._id,
      targetVersion: monitor.targetVersion,
      trigger,
      checkedAt: new Date(),
    });
  });
}

export async function listMonitorChecks(id, limit) {
  const monitor = await getMonitor(id);
  return CheckResult.find({
    monitorId: monitor._id,
    targetVersion: monitor.targetVersion,
    checkedAt: { $gte: new Date(Date.now() - HISTORY_RETENTION_SECONDS * 1000) },
  })
    .sort({ checkedAt: -1, _id: -1 })
    .limit(limit)
    .lean()
    .exec();
}
