import { createMonitor, getMonitor, listMonitors } from '../services/monitor.service.js';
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

export async function create(req, res) {
  const { value, errors } = validateMonitorInput(req.body);
  if (errors) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Monitor configuration is invalid.', errors);
  }

  const data = serializeMonitor(await createMonitor(value));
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
