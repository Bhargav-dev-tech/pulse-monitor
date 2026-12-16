import { createMonitor, deleteMonitor, updateMonitor } from '../services/monitor.service.js';
import {
  getMonitorStats,
  getMonitorSummary,
  listMonitorSummaries,
  summarizeUpdatedMonitor,
} from '../services/statistics.service.js';
import { AppError } from '../utils/AppError.js';
import { validateMonitorInput } from '../validators/monitor.validator.js';

function serializeMonitor(monitor) {
  const { latest, stats } = monitor;
  return {
    id: monitor._id.toString(),
    name: monitor.name,
    url: monitor.url,
    intervalSeconds: monitor.intervalSeconds,
    enabled: monitor.enabled,
    status: monitor.enabled ? (latest?.status ?? 'PENDING') : 'PAUSED',
    lastCheckedAt: latest?.checkedAt ?? null,
    lastLatencyMs: latest?.status === 'UP' ? latest.latencyMs : null,
    uptimePercentage: stats?.uptimePercentage ?? null,
    averageLatencyMs: stats?.averageLatencyMs ?? null,
    completedChecks: stats?.completedChecks ?? 0,
    createdAt: monitor.createdAt,
    updatedAt: monitor.updatedAt,
  };
}

function readConfig(body, options) {
  const { value, errors } = validateMonitorInput(body, options);
  if (errors) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Monitor configuration is invalid.', errors);
  }

  return value;
}

export async function create(req, res) {
  const data = serializeMonitor(await createMonitor(readConfig(req.body)));
  res.location(`${req.baseUrl}/${data.id}`).status(201).json({ data });
}

export async function list(req, res) {
  const monitors = await listMonitorSummaries();
  res.json({ data: monitors.map(serializeMonitor) });
}

export async function getById(req, res) {
  const monitor = await getMonitorSummary(req.params.id);
  res.json({ data: serializeMonitor(monitor) });
}

export async function update(req, res) {
  const config = readConfig(req.body, { partial: true });
  const monitor = await updateMonitor(req.params.id, config);
  res.json({ data: serializeMonitor(await summarizeUpdatedMonitor(monitor)) });
}

export async function remove(req, res) {
  await deleteMonitor(req.params.id);
  res.status(204).end();
}

export async function getStats(req, res) {
  const range = req.query.range ?? '24h';
  if (range !== '24h') {
    throw new AppError(400, 'INVALID_RANGE', 'Statistics are available for the last 24 hours.');
  }
  res.json({ data: await getMonitorStats(req.params.id) });
}
