import mongoose from 'mongoose';
import Monitor from '../models/Monitor.js';
import { AppError } from '../utils/AppError.js';

export async function createMonitor(config) {
  try {
    return await Monitor.create(config);
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.url === 1) {
      throw new AppError(409, 'DUPLICATE_URL', 'A monitor already exists for this URL.');
    }
    throw error;
  }
}

export function listMonitors() {
  return Monitor.find().sort({ createdAt: -1, _id: -1 }).lean().exec();
}

export async function getMonitor(id) {
  if (!mongoose.isObjectIdOrHexString(id)) {
    throw new AppError(400, 'INVALID_MONITOR_ID', 'Monitor ID must be a 24-character hex string.');
  }

  const monitor = await Monitor.findById(id).lean().exec();
  if (!monitor) {
    throw new AppError(404, 'MONITOR_NOT_FOUND', 'Monitor not found.');
  }
  return monitor;
}
