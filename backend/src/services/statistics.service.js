import mongoose from 'mongoose';
import CheckResult, { HISTORY_RETENTION_SECONDS } from '../models/CheckResult.js';
import Monitor from '../models/Monitor.js';
import { getMonitor, monitorNotFound, validateMonitorId } from './monitor.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const BUCKET_MINUTES = 15;
const BUCKET_MS = BUCKET_MINUTES * 60 * 1000;
const healthy = { $eq: ['$status', 'UP'] };
const countChecks = {
  completedChecks: { $sum: 1 },
  successfulChecks: { $sum: { $cond: [healthy, 1, 0] } },
  successfulLatencyMs: { $sum: { $cond: [healthy, '$latencyMs', 0] } },
};

function summarize({ completedChecks = 0, successfulChecks = 0, successfulLatencyMs = 0 } = {}) {
  return {
    completedChecks,
    successfulChecks,
    failedChecks: completedChecks - successfulChecks,
    uptimePercentage: completedChecks
      ? Math.round((successfulChecks / completedChecks) * 10_000) / 100
      : null,
    averageLatencyMs: successfulChecks ? Math.round(successfulLatencyMs / successfulChecks) : null,
  };
}

function timeWindow(now, durationMs) {
  return { $gte: new Date(now.getTime() - durationMs), $lte: now };
}

function lookupResults(as, pipeline) {
  return {
    $lookup: {
      from: CheckResult.collection.name,
      localField: '_id',
      foreignField: 'monitorId',
      let: { currentTarget: '$targetVersion' },
      pipeline: [
        { $match: { $expr: { $eq: ['$targetVersion', '$$currentTarget'] } } },
        ...pipeline,
      ],
      as,
    },
  };
}

async function readMonitorSummaries(stages) {
  const now = new Date();
  const monitors = await Monitor.aggregate([
    ...stages,
    lookupResults('latest', [
      { $match: { checkedAt: timeWindow(now, HISTORY_RETENTION_SECONDS * 1000) } },
      { $sort: { checkedAt: -1, _id: -1 } },
      { $limit: 1 },
      { $project: { status: 1, checkedAt: 1, latencyMs: 1 } },
    ]),
    lookupResults('scheduled', [
      { $match: { trigger: 'scheduled', checkedAt: timeWindow(now, DAY_MS) } },
      { $group: { _id: null, ...countChecks } },
    ]),
  ]).exec();

  return monitors.map(({ latest, scheduled, ...monitor }) => ({
    ...monitor,
    latest: latest[0],
    stats: summarize(scheduled[0]),
  }));
}

export function listMonitorSummaries() {
  return readMonitorSummaries([{ $sort: { createdAt: -1, _id: -1 } }]);
}

export async function getMonitorSummary(id) {
  validateMonitorId(id);
  const [monitor] = await readMonitorSummaries([
    { $match: { _id: new mongoose.Types.ObjectId(id) } },
  ]);
  if (!monitor) throw monitorNotFound();
  return monitor;
}

export async function summarizeUpdatedMonitor(monitor) {
  const [summary] = await readMonitorSummaries([
    { $match: { _id: monitor._id, targetVersion: monitor.targetVersion } },
  ]);
  return { ...monitor.toObject(), latest: summary?.latest, stats: summary?.stats };
}

export async function getMonitorStats(id) {
  const monitor = await getMonitor(id);
  const now = new Date();
  const buckets = await CheckResult.aggregate([
    {
      $match: {
        monitorId: monitor._id,
        targetVersion: monitor.targetVersion,
        trigger: 'scheduled',
        checkedAt: timeWindow(now, DAY_MS),
      },
    },
    {
      $group: {
        _id: { $dateTrunc: { date: '$checkedAt', unit: 'minute', binSize: BUCKET_MINUTES } },
        ...countChecks,
      },
    },
  ]).exec();

  const totals = { completedChecks: 0, successfulChecks: 0, successfulLatencyMs: 0 };
  const byTimestamp = new Map();
  for (const bucket of buckets) {
    totals.completedChecks += bucket.completedChecks;
    totals.successfulChecks += bucket.successfulChecks;
    totals.successfulLatencyMs += bucket.successfulLatencyMs;
    byTimestamp.set(bucket._id.getTime(), bucket);
  }

  const series = [];
  if (buckets.length) {
    const firstBucket = Math.floor((now.getTime() - DAY_MS) / BUCKET_MS) * BUCKET_MS;
    for (let timestamp = firstBucket; timestamp <= now.getTime(); timestamp += BUCKET_MS) {
      const { completedChecks, failedChecks, averageLatencyMs } = summarize(
        byTimestamp.get(timestamp),
      );
      series.push({
        timestamp: new Date(timestamp),
        averageLatencyMs,
        completedChecks,
        failedChecks,
      });
    }
  }

  return { range: '24h', ...summarize(totals), series };
}
