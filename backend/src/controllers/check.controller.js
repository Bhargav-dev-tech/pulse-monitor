import { listMonitorChecks, runMonitorCheck } from '../services/check.service.js';
import { AppError } from '../utils/AppError.js';

function serializeCheck(result) {
  return {
    id: result._id.toString(),
    status: result.status,
    statusCode: result.statusCode,
    latencyMs: result.latencyMs,
    errorCode: result.errorCode,
    trigger: result.trigger,
    checkedAt: result.checkedAt,
  };
}

export async function createCheck(req, res) {
  const result = await runMonitorCheck(req.params.id, 'manual');
  res.status(201).json({ data: serializeCheck(result) });
}

export async function listChecks(req, res) {
  const limit = req.query.limit ?? '20';
  if (typeof limit !== 'string' || !/^(?:[1-9]\d?|100)$/.test(limit)) {
    throw new AppError(
      400,
      'INVALID_LIMIT',
      'Check history limit must be an integer from 1 to 100.',
    );
  }

  const results = await listMonitorChecks(req.params.id, Number(limit));
  res.json({ data: results.map(serializeCheck) });
}
