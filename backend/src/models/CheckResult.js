import mongoose from 'mongoose';

export const HISTORY_RETENTION_SECONDS = 7 * 24 * 60 * 60;

const checkResultSchema = new mongoose.Schema(
  {
    monitorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Monitor', required: true },
    targetVersion: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    status: { type: String, required: true, enum: ['UP', 'DOWN'] },
    statusCode: {
      type: Number,
      default: null,
      min: 100,
      max: 999,
      validate: (value) => value === null || Number.isInteger(value),
    },
    latencyMs: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    errorCode: {
      type: String,
      default: null,
      enum: [
        null,
        'HTTP_ERROR',
        'DNS_ERROR',
        'CONNECTION_ERROR',
        'TIMEOUT',
        'TLS_ERROR',
        'DESTINATION_BLOCKED',
      ],
    },
    trigger: { type: String, required: true, enum: ['manual', 'scheduled'] },
    checkedAt: { type: Date, required: true },
  },
  { versionKey: false },
);

checkResultSchema.index({ monitorId: 1, targetVersion: 1, checkedAt: -1, _id: -1 });
checkResultSchema.index({ checkedAt: 1 }, { expireAfterSeconds: HISTORY_RETENTION_SECONDS });

export default mongoose.model('CheckResult', checkResultSchema);
