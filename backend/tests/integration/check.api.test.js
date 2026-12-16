import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import app from '../../src/app.js';
import CheckResult from '../../src/models/CheckResult.js';
import Monitor from '../../src/models/Monitor.js';
import * as probe from '../../src/services/httpProbe.service.js';
import { runMonitorCheck } from '../../src/services/check.service.js';
import { advanceMonitorSchedule, findDueMonitors } from '../../src/services/monitor.service.js';

const uri = process.env.PULSE_TEST_MONGODB_URI;
const base = '/api/v1/monitors';
const up = { status: 'UP', statusCode: 204, latencyMs: 12, errorCode: null };

function checksPath(id) {
  return base + '/' + id + '/checks';
}

async function createMonitor(overrides = {}) {
  return Monitor.create({ name: 'API', url: 'https://example.com/health', ...overrides });
}

describe('check API validation', () => {
  it('rejects an invalid monitor ID before starting a manual probe', async () => {
    const response = await request(app).post(checksPath('invalid')).expect(400);
    expect(response.body.error.code).toBe('INVALID_MONITOR_ID');
  });

  it.each(['0', '101', '1.5', '1&limit=2'])('rejects invalid history limit %s', async (limit) => {
    const url = checksPath('507f1f77bcf86cd799439011') + '?limit=' + limit;
    const response = await request(app).get(url).expect(400);
    expect(response.body.error.code).toBe('INVALID_LIMIT');
  });
});

describe.skipIf(!uri)('check API with MongoDB', () => {
  beforeAll(async () => {
    await mongoose.connect(uri, {
      dbName: 'pulse_test_' + randomUUID(),
      serverSelectionTimeoutMS: 3000,
    });
    await Promise.all([Monitor.init(), CheckResult.init()]);
  }, 10_000);

  beforeEach(async () => {
    await Promise.all([Monitor.deleteMany({}), CheckResult.deleteMany({})]);
  });

  afterEach(() => vi.restoreAllMocks());

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === mongoose.ConnectionStates.connected) {
        await mongoose.connection.dropDatabase();
      }
    } finally {
      await mongoose.disconnect();
    }
  });

  it('persists the observation and returns it from history, with a manual cooldown', async () => {
    const monitor = await createMonitor();
    const run = vi.spyOn(probe, 'probeHttp').mockResolvedValue(up);
    const url = checksPath(monitor.id);
    const originalDueTime = monitor.nextCheckAt;
    const response = await request(app).post(url).expect(201);

    expect(response.body.data).toMatchObject({
      ...up,
      trigger: 'manual',
      checkedAt: expect.any(String),
    });
    await request(app)
      .get(url)
      .expect(200, { data: [response.body.data] });
    const limited = await request(app).post(url).expect(429);
    expect(limited.body.error.code).toBe('CHECK_RATE_LIMIT');
    expect(run).toHaveBeenCalledOnce();
    expect(await CheckResult.findById(response.body.data.id).lean()).toMatchObject({
      monitorId: monitor._id,
      targetVersion: 1,
    });
    expect((await Monitor.findById(monitor.id)).nextCheckAt).toEqual(originalDueTime);
  });

  it.each([
    { status: 'DOWN', statusCode: 503, latencyMs: 30, errorCode: 'HTTP_ERROR' },
    { status: 'DOWN', statusCode: null, latencyMs: 5000, errorCode: 'TIMEOUT' },
  ])('stores a failed probe as an observation ($errorCode)', async (observation) => {
    const monitor = await createMonitor();
    vi.spyOn(probe, 'probeHttp').mockResolvedValue(observation);
    const result = await request(app).post(checksPath(monitor.id)).expect(201);
    expect(result.body.data).toMatchObject(observation);
    expect(await CheckResult.findById(result.body.data.id).lean()).toMatchObject(observation);
  });

  it('records a blocked destination using the actual probe without opening a socket', async () => {
    const monitor = await createMonitor({ url: 'http://127.0.0.1/health' });
    const result = await request(app).post(checksPath(monitor.id)).expect(201);
    expect(result.body.data).toMatchObject({
      status: 'DOWN',
      statusCode: null,
      errorCode: 'DESTINATION_BLOCKED',
    });
  });

  it('rejects paused and missing monitors before running a probe', async () => {
    const monitor = await createMonitor({ enabled: false });
    const run = vi.spyOn(probe, 'probeHttp');
    const response = await request(app).post(checksPath(monitor.id)).expect(409);
    expect(response.body.error.code).toBe('MONITOR_PAUSED');
    const missing = checksPath('507f1f77bcf86cd799439011');
    await request(app).post(missing).expect(404);
    await request(app).get(missing).expect(404);
    expect(run).not.toHaveBeenCalled();
  });

  it('rejects overlapping requests for the same monitor regardless of ID case', async () => {
    const monitor = await createMonitor();
    const started = Promise.withResolvers();
    const finish = Promise.withResolvers();
    vi.spyOn(probe, 'probeHttp').mockImplementation(() => {
      started.resolve();
      return finish.promise;
    });
    const active = request(app).post(checksPath(monitor.id)).timeout(3000).then();
    try {
      await Promise.race([started.promise, active]);
      await expect(runMonitorCheck(monitor.id, 'scheduled')).rejects.toHaveProperty(
        'code',
        'CHECK_IN_PROGRESS',
      );
      const duplicate = await request(app).post(checksPath(monitor.id.toUpperCase())).expect(409);
      expect(duplicate.body.error.code).toBe('CHECK_IN_PROGRESS');
    } finally {
      finish.resolve(up);
      expect((await active).status).toBe(201);
    }
    expect(await CheckResult.countDocuments()).toBe(1);
  });

  it.each(['pause', 'edit', 'delete'])('cancels an active probe before %s', async (change) => {
    const monitor = await createMonitor();
    const started = Promise.withResolvers();
    vi.spyOn(probe, 'probeHttp').mockImplementation((url, { signal }) => {
      started.resolve();
      return new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    });
    const active = request(app).post(checksPath(monitor.id)).timeout(3000).then();
    await Promise.race([started.promise, active]);
    const monitorPath = base + '/' + monitor.id;
    if (change === 'delete') {
      await request(app).delete(monitorPath).timeout(2000).expect(204);
    } else {
      const updates = change === 'pause' ? { enabled: false } : { url: 'https://example.com/new' };
      await request(app).patch(monitorPath).send(updates).timeout(2000).expect(200);
    }
    const cancelled = await active;
    expect(cancelled.status).toBe(409);
    expect(cancelled.body.error.code).toBe('CHECK_CANCELLED');
    expect(await CheckResult.countDocuments()).toBe(0);
  });

  it('waits for an insert already in progress before deleting its history', async () => {
    const monitor = await createMonitor();
    const cancelled = Promise.withResolvers();
    vi.spyOn(probe, 'probeHttp').mockImplementation(async (url, { signal }) => {
      signal.addEventListener('abort', cancelled.resolve, { once: true });
      return up;
    });
    const started = Promise.withResolvers();
    const write = Promise.withResolvers();
    const create = CheckResult.create.bind(CheckResult);
    vi.spyOn(CheckResult, 'create').mockImplementationOnce(async (values) => {
      started.resolve();
      await write.promise;
      return create(values);
    });
    const active = request(app).post(checksPath(monitor.id)).timeout(3000).then();
    try {
      await Promise.race([started.promise, active]);
      const removed = request(app)
        .delete(base + '/' + monitor.id)
        .timeout(3000)
        .expect(204)
        .then();
      await Promise.race([cancelled.promise, removed]);
      expect(await Monitor.exists({ _id: monitor.id })).not.toBeNull();
      write.resolve();
      await removed;
    } finally {
      write.resolve();
      expect((await active).status).toBe(201);
    }
    expect(await CheckResult.countDocuments()).toBe(0);
  });

  it('releases the check guard on a database write failure', async () => {
    const monitor = await createMonitor();
    vi.spyOn(probe, 'probeHttp').mockResolvedValue(up);
    vi.spyOn(CheckResult, 'create').mockRejectedValueOnce(
      new mongoose.mongo.MongoNetworkError('Private connection details'),
    );
    const url = checksPath(monitor.id);
    await request(app).post(url).expect(503);
    expect(await CheckResult.countDocuments()).toBe(0);
    await request(app).post(url).expect(201);
  });

  it('filters history by target version and retention, sorts it and enforces the result limit', async () => {
    const monitor = await createMonitor({ targetVersion: 2 });
    const now = Date.now();
    const observations = [
      { targetVersion: 2, checkedAt: new Date(now - 1000), latencyMs: 1 },
      { targetVersion: 2, checkedAt: new Date(now - 2000), latencyMs: 2 },
      { targetVersion: 1, checkedAt: new Date(now - 500), latencyMs: 3 },
      { targetVersion: 2, checkedAt: new Date(now - 8 * 86_400_000), latencyMs: 4 },
    ];
    await CheckResult.create(
      observations.map((values) => ({
        monitorId: monitor._id,
        trigger: 'scheduled',
        ...up,
        ...values,
      })),
    );

    const result = await request(app).get(checksPath(monitor.id)).expect(200);
    expect(result.body.data.map(({ latencyMs }) => latencyMs)).toEqual([1, 2]);
    const limited = await request(app)
      .get(checksPath(monitor.id) + '?limit=1')
      .expect(200);
    expect(limited.body.data.map(({ latencyMs }) => latencyMs)).toEqual([1]);
    expect(await CheckResult.listIndexes()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: { checkedAt: 1 }, expireAfterSeconds: 604800 }),
      ]),
    );
  });

  it('finds the oldest due enabled monitors and skips blocked IDs', async () => {
    const oldest = await createMonitor({
      url: 'https://example.com/oldest',
      nextCheckAt: new Date(0),
    });
    const due = await createMonitor({ nextCheckAt: new Date(1000) });
    await createMonitor({ url: 'https://example.com/future', nextCheckAt: new Date('2099-01-01') });
    await createMonitor({
      url: 'https://example.com/paused',
      enabled: false,
      nextCheckAt: new Date(0),
    });

    const now = new Date();
    expect(await findDueMonitors({ now, limit: 1, busyIds: [] })).toEqual([{ _id: oldest._id }]);
    expect(await findDueMonitors({ now, limit: 5, busyIds: [oldest.id] })).toEqual([
      { _id: due._id },
    ]);
  });

  it('records one scheduled observation for an overdue monitor and advances from now', async () => {
    const monitor = await createMonitor({ nextCheckAt: new Date(0), intervalSeconds: 60 });
    const run = vi.spyOn(probe, 'probeHttp').mockResolvedValue(up);
    const before = Date.now();
    const observation = await runMonitorCheck(monitor._id, 'scheduled');
    const stored = await Monitor.findById(monitor.id);

    expect(observation).toMatchObject({ ...up, trigger: 'scheduled', targetVersion: 1 });
    expect(stored.nextCheckAt.getTime()).toBeGreaterThanOrEqual(before + 60_000);
    expect(stored.nextCheckAt.getTime()).toBeLessThanOrEqual(Date.now() + 60_000);
    expect(stored.updatedAt).toEqual(monitor.updatedAt);
    await expect(runMonitorCheck(monitor._id, 'scheduled')).resolves.toBeNull();
    expect(run).toHaveBeenCalledOnce();
    expect(await CheckResult.countDocuments()).toBe(1);
  });

  it('does not replace a newer due time using a stale snapshot', async () => {
    const monitor = await createMonitor({ nextCheckAt: new Date(0) });
    const newer = new Date('2099-01-01');
    await Monitor.updateOne({ _id: monitor._id }, { $set: { nextCheckAt: newer } });
    await expect(advanceMonitorSchedule(monitor)).resolves.toBe(false);
    expect((await Monitor.findById(monitor.id)).nextCheckAt).toEqual(newer);
  });

  it('skips a deleted or paused monitor selected before its state changed', async () => {
    const deleted = await createMonitor({ url: 'https://example.com/deleted' });
    const paused = await createMonitor({ url: 'https://example.com/paused' });
    const run = vi.spyOn(probe, 'probeHttp');
    await Monitor.deleteOne({ _id: deleted._id });
    await Monitor.updateOne({ _id: paused._id }, { $set: { enabled: false } });

    await expect(runMonitorCheck(deleted._id, 'scheduled')).rejects.toHaveProperty(
      'code',
      'MONITOR_NOT_FOUND',
    );
    await expect(runMonitorCheck(paused._id, 'scheduled')).rejects.toHaveProperty(
      'code',
      'MONITOR_PAUSED',
    );
    expect(run).not.toHaveBeenCalled();
  });
});
