import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import CheckResult from '../../src/models/CheckResult.js';
import Monitor from '../../src/models/Monitor.js';

const uri = process.env.PULSE_TEST_MONGODB_URI;
const path = '/api/v1/monitors';
const MINUTE = 60_000;
const UP = { status: 'UP', statusCode: 200, errorCode: null, latencyMs: 100 };
const DOWN = { status: 'DOWN', statusCode: null, errorCode: 'TIMEOUT', latencyMs: 5000 };

async function observe(monitor, checkedAt, fields) {
  await CheckResult.create({
    monitorId: monitor._id,
    targetVersion: monitor.targetVersion,
    trigger: 'scheduled',
    checkedAt,
    ...UP,
    ...fields,
  });
}

describe('statistics request validation', () => {
  it.each(['7d', '24h&range=24h', ''])('rejects unsupported statistics range %s', async (range) => {
    const response = await request(app)
      .get(path + '/507f1f77bcf86cd799439011/stats?range=' + range)
      .expect(400);
    expect(response.body.error.code).toBe('INVALID_RANGE');
  });

  it('rejects malformed IDs on the stats route', async () => {
    const response = await request(app)
      .get(path + '/invalid/stats')
      .expect(400);
    expect(response.body.error.code).toBe('INVALID_MONITOR_ID');
  });
});

describe.skipIf(!uri)('statistics with MongoDB', () => {
  beforeAll(async () => {
    await mongoose.connect(uri, {
      dbName: 'pulse_test_' + randomUUID(),
      serverSelectionTimeoutMS: 3000,
    });
    await Promise.all([Monitor.init(), CheckResult.init()]);
  }, 10_000);

  beforeEach(async () => {
    await Promise.all([CheckResult.deleteMany({}), Monitor.deleteMany({})]);
  });

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === mongoose.ConnectionStates.connected) {
        await mongoose.connection.dropDatabase();
      }
    } finally {
      await mongoose.disconnect();
    }
  });

  it('uses the latest observation for status and scheduled samples for uptime', async () => {
    const monitor = await Monitor.create({
      name: 'Main API',
      url: 'https://example.com',
      targetVersion: 2,
    });
    const other = await Monitor.create({ name: 'Other API', url: 'https://example.com/other' });
    const now = Date.now();
    const lastCheck = new Date(now - MINUTE);
    await observe(monitor, now - 5 * MINUTE, { latencyMs: 123 });
    await observe(monitor, now - 4 * MINUTE, { latencyMs: 101 });
    await observe(monitor, now - 3 * MINUTE, DOWN);
    await observe(monitor, lastCheck, { ...DOWN, trigger: 'manual' });
    await observe(monitor, now - 1000, { targetVersion: 1 });
    await observe(monitor, now + MINUTE, UP);
    await observe(monitor, now - 25 * 60 * MINUTE, DOWN);
    await observe(other, now - MINUTE, { latencyMs: 0 });

    const result = await request(app)
      .get(path + '/' + monitor.id)
      .expect(200);
    expect(result.body.data).toMatchObject({
      status: 'DOWN',
      lastCheckedAt: lastCheck.toISOString(),
      lastLatencyMs: null,
      uptimePercentage: 66.67,
      averageLatencyMs: 112,
      completedChecks: 3,
    });
    const list = await request(app).get(path).expect(200);
    expect(list.body.data).toHaveLength(2);
    expect(list.body.data.find(({ id }) => id === monitor.id)).toEqual(result.body.data);
    expect(list.body.data.find(({ id }) => id === other.id)).toMatchObject({
      status: 'UP',
      lastLatencyMs: 0,
      uptimePercentage: 100,
      averageLatencyMs: 0,
      completedChecks: 1,
    });
  });

  it('keeps paused status and prior samples, then resets summary on retarget', async () => {
    const monitor = await Monitor.create({ name: 'Main API', url: 'https://example.com' });
    await observe(monitor, Date.now() - MINUTE);
    const monitorPath = path + '/' + monitor.id;

    const paused = await request(app).patch(monitorPath).send({ enabled: false }).expect(200);
    expect(paused.body.data).toMatchObject({
      status: 'PAUSED',
      completedChecks: 1,
      uptimePercentage: 100,
    });

    const changed = await request(app)
      .patch(monitorPath)
      .send({ enabled: true, url: 'https://example.com/new' })
      .expect(200);
    expect(changed.body.data).toMatchObject({
      status: 'PENDING',
      lastCheckedAt: null,
      completedChecks: 0,
      uptimePercentage: null,
    });
  });

  it('reports no scheduled data separately from zero percent uptime', async () => {
    const monitor = await Monitor.create({ name: 'API', url: 'https://example.com' });
    const stats = path + '/' + monitor.id + '/stats';
    await observe(monitor, Date.now() - MINUTE, { trigger: 'manual' });
    const empty = await request(app).get(stats).expect(200);
    expect(empty.body.data).toEqual({
      range: '24h',
      completedChecks: 0,
      successfulChecks: 0,
      failedChecks: 0,
      uptimePercentage: null,
      averageLatencyMs: null,
      series: [],
    });
    await observe(monitor, Date.now() - MINUTE, DOWN);
    const down = await request(app).get(stats).expect(200);
    expect(down.body.data).toMatchObject({
      completedChecks: 1,
      successfulChecks: 0,
      failedChecks: 1,
      uptimePercentage: 0,
      averageLatencyMs: null,
    });
  });

  it('returns weighted latency and ordered chart buckets with gaps', async () => {
    const monitor = await Monitor.create({
      name: 'API',
      url: 'https://example.com',
      targetVersion: 2,
    });
    const bucketMs = 15 * MINUTE;
    const base = Math.floor(Date.now() / bucketMs) * bucketMs - 4 * bucketMs;
    await observe(monitor, base + 1000);
    await observe(monitor, base + 2000, { latencyMs: 200 });
    await observe(monitor, base + 3000, DOWN);
    await observe(monitor, base + 2 * bucketMs, { latencyMs: 600 });
    await observe(monitor, base + 3 * bucketMs, DOWN);
    await observe(monitor, base + bucketMs, { trigger: 'manual' });
    await observe(monitor, base + bucketMs, { targetVersion: 1 });
    await observe(monitor, base - 24 * 60 * MINUTE, DOWN);

    const response = await request(app)
      .get(path + '/' + monitor.id + '/stats?range=24h')
      .expect(200);
    expect(response.body.data).toMatchObject({
      completedChecks: 5,
      successfulChecks: 3,
      failedChecks: 2,
      uptimePercentage: 60,
      averageLatencyMs: 300,
    });
    const series = response.body.data.series;
    expect(series.length).toBeLessThanOrEqual(97);
    const position = series.findIndex(
      ({ timestamp }) => timestamp === new Date(base).toISOString(),
    );
    expect(series.slice(position, position + 4)).toEqual([
      {
        timestamp: new Date(base).toISOString(),
        averageLatencyMs: 150,
        completedChecks: 3,
        failedChecks: 1,
      },
      {
        timestamp: new Date(base + bucketMs).toISOString(),
        averageLatencyMs: null,
        completedChecks: 0,
        failedChecks: 0,
      },
      {
        timestamp: new Date(base + 2 * bucketMs).toISOString(),
        averageLatencyMs: 600,
        completedChecks: 1,
        failedChecks: 0,
      },
      {
        timestamp: new Date(base + 3 * bucketMs).toISOString(),
        averageLatencyMs: null,
        completedChecks: 1,
        failedChecks: 1,
      },
    ]);
  });

  it('returns 404 when the monitor does not exist', async () => {
    await request(app)
      .get(path + '/507f1f77bcf86cd799439011/stats')
      .expect(404);
  });
});
