import mongoose from 'mongoose';
import {
  CHECK_INTERVALS,
  DEFAULT_CHECK_INTERVAL,
  MONITOR_NAME_LIMIT,
  MONITOR_URL_LIMIT,
  normalizeMonitorUrl,
} from '../validators/monitor.validator.js';

const monitorSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: MONITOR_NAME_LIMIT },
    url: { type: String, required: true, set: normalizeMonitorUrl, maxlength: MONITOR_URL_LIMIT },
    intervalSeconds: {
      type: Number,
      required: true,
      enum: CHECK_INTERVALS,
      default: DEFAULT_CHECK_INTERVAL,
    },
    enabled: { type: Boolean, required: true, default: true },
    targetVersion: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
      default: 1,
    },
    nextCheckAt: {
      type: Date,
      default() {
        return this.enabled ? new Date() : null;
      },
    },
  },
  { timestamps: true, optimisticConcurrency: true },
);

monitorSchema.index({ url: 1 }, { unique: true });
monitorSchema.index({ enabled: 1, nextCheckAt: 1 });

export default mongoose.model('Monitor', monitorSchema);
