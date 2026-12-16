import mongoose from 'mongoose';
import CheckResult from '../models/CheckResult.js';
import Monitor from '../models/Monitor.js';
import { AppError } from '../utils/AppError.js';
import { withMonitorMutation } from './monitorActivity.js';

const MAX_MONITORS = 50;
let createQueue = Promise.resolve();

function monitorWriteError(error) {
  if (error.code === 11000 && error.keyPattern?.url === 1) {
    return new AppError(409, 'DUPLICATE_URL', 'A monitor already exists for this URL.');
  }
  if (error instanceof mongoose.Error.VersionError) {
    return new AppError(409, 'MONITOR_CONFLICT', 'Monitor changed. Reload it and try again.');
  }
  if (error instanceof mongoose.Error.DocumentNotFoundError) {
    return monitorNotFound();
  }
  return error;
}

export function createMonitor(config) {
  // Keep count and insert together within the single backend process.
  const created = createQueue.then(async () => {
    if ((await Monitor.countDocuments().exec()) >= MAX_MONITORS) {
      throw new AppError(409, 'MONITOR_LIMIT_REACHED', 'Delete a monitor before adding another.');
    }

    try {
      return await Monitor.create(config);
    } catch (error) {
      throw monitorWriteError(error);
    }
  });
  createQueue = created.then(
    () => undefined,
    () => undefined,
  );
  return created;
}

export function findDueMonitors({ now, limit, busyIds }) {
  return Monitor.find({
    enabled: true,
    nextCheckAt: { $lte: now },
    _id: { $nin: busyIds },
  })
    .sort({ nextCheckAt: 1 })
    .limit(limit)
    .select('_id')
    .lean()
    .exec();
}

export async function advanceMonitorSchedule(monitor) {
  const now = Date.now();
  if (!monitor.nextCheckAt || monitor.nextCheckAt.getTime() > now) return false;

  const updated = await Monitor.updateOne(
    {
      _id: monitor._id,
      enabled: true,
      targetVersion: monitor.targetVersion,
      intervalSeconds: monitor.intervalSeconds,
      nextCheckAt: monitor.nextCheckAt,
    },
    { $set: { nextCheckAt: new Date(now + monitor.intervalSeconds * 1000) } },
    { timestamps: false },
  ).exec();
  return updated.matchedCount === 1;
}

export function validateMonitorId(id) {
  if (!mongoose.isObjectIdOrHexString(id)) {
    throw new AppError(400, 'INVALID_MONITOR_ID', 'Monitor ID must be a 24-character hex string.');
  }
}

export function monitorNotFound() {
  return new AppError(404, 'MONITOR_NOT_FOUND', 'Monitor not found.');
}

export async function getMonitor(id) {
  validateMonitorId(id);
  const monitor = await Monitor.findById(id).lean().exec();
  if (!monitor) throw monitorNotFound();
  return monitor;
}

export async function updateMonitor(id, config) {
  validateMonitorId(id);
  if (Object.hasOwn(config, 'url') || Object.hasOwn(config, 'enabled')) {
    return withMonitorMutation(id, () => saveMonitorUpdate(id, config));
  }
  return saveMonitorUpdate(id, config);
}

async function saveMonitorUpdate(id, config) {
  const monitor = await Monitor.findById(id).exec();
  if (!monitor) throw monitorNotFound();

  monitor.set(config);
  const urlChanged = monitor.isModified('url');
  if (urlChanged) monitor.targetVersion += 1;

  if (!monitor.enabled) {
    monitor.nextCheckAt = null;
  } else if (urlChanged || monitor.isModified('enabled')) {
    monitor.nextCheckAt = new Date();
  } else if (monitor.isModified('intervalSeconds')) {
    monitor.nextCheckAt = new Date(Date.now() + monitor.intervalSeconds * 1000);
  }

  try {
    return await monitor.save();
  } catch (error) {
    throw monitorWriteError(error);
  }
}

export async function deleteMonitor(id) {
  validateMonitorId(id);
  return withMonitorMutation(id, async () => {
    const { deletedCount } = await Monitor.deleteOne({ _id: id }).exec();
    await CheckResult.deleteMany({ monitorId: id }).exec();
    if (deletedCount === 0) throw monitorNotFound();
  });
}
