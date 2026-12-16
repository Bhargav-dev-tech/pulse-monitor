import { AppError } from '../utils/AppError.js';

const MAX_ACTIVE_CHECKS = 5;
const checks = new Map();
const mutations = new Map();

export function getCheckCapacity() {
  return {
    slots: MAX_ACTIVE_CHECKS - checks.size,
    busyIds: [...new Set([...checks.keys(), ...mutations.keys()])],
  };
}

export async function withMonitorCheck(id, check) {
  const key = id.toString().toLowerCase();
  if (mutations.has(key)) {
    throw new AppError(409, 'MONITOR_CONFLICT', 'Monitor is being updated. Try again.');
  }
  if (checks.has(key)) {
    throw new AppError(409, 'CHECK_IN_PROGRESS', 'A check is already running for this monitor.');
  }
  if (checks.size >= MAX_ACTIVE_CHECKS) {
    throw new AppError(429, 'CHECK_CAPACITY_REACHED', 'Check capacity reached. Try again shortly.');
  }

  const controller = new AbortController();
  const finished = Promise.withResolvers();
  checks.set(key, { controller, finished: finished.promise });
  try {
    return await check(controller.signal);
  } finally {
    checks.delete(key);
    finished.resolve();
  }
}

export async function withMonitorMutation(id, mutate) {
  const key = id.toString().toLowerCase();
  mutations.set(key, (mutations.get(key) ?? 0) + 1);
  try {
    const active = checks.get(key);
    if (active) {
      active.controller.abort(
        new AppError(409, 'CHECK_CANCELLED', 'Monitor changed during the check.'),
      );
      // A result insertion already in progress must finish before mutation and cleanup.
      await active.finished;
    }
    return await mutate();
  } finally {
    const remaining = mutations.get(key) - 1;
    if (remaining === 0) mutations.delete(key);
    else mutations.set(key, remaining);
  }
}
