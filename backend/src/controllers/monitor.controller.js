import {
  createMonitor,
  deleteMonitor,
  getMonitor,
  listMonitors,
  updateMonitor,
} from '../services/monitor.service.js';
import { AppError } from '../utils/AppError.js';
import { validateMonitorInput } from '../validators/monitor.validator.js';

function serializeMonitor(monitor) {
  return {
    id: monitor._id.toString(),
    name: monitor.name,
    url: monitor.url,
    intervalSeconds: monitor.intervalSeconds,
    enabled: monitor.enabled,
    status: monitor.enabled ? 'PENDING' : 'PAUSED',
    lastCheckedAt: null,
    uptimePercentage: null,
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
  const monitors = await listMonitors();
  res.json({ data: monitors.map(serializeMonitor) });
}

export async function getById(req, res) {
  const monitor = await getMonitor(req.params.id);
  res.json({ data: serializeMonitor(monitor) });
}

export async function update(req, res) {
  const config = readConfig(req.body, { partial: true });
  const monitor = await updateMonitor(req.params.id, config);
  res.json({ data: serializeMonitor(monitor) });
}

export async function remove(req, res) {
  await deleteMonitor(req.params.id);
  res.status(204).end();
}
