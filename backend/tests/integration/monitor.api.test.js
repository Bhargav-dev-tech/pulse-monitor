import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import app from '../../src/app.js';
import Monitor from '../../src/models/Monitor.js';

const path = '/api/v1/monitors';
const uri = process.env.PULSE_TEST_MONGODB_URI;

describe('Monitor API request validation', () => {
  afterEach(() => vi.restoreAllMocks());

  it('returns field errors for an invalid configuration', async () => {
    const response = await request(app)
      .post(path)
      .send({ name: ' ', url: 'ftp://example.com', enabled: 'false', targetVersion: 2 })
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.map(({ field }) => field)).toEqual([
      'name',
      'url',
      'enabled',
      'targetVersion',
    ]);
  });

  it('requires a JSON object for creation', async () => {
    const response = await request(app).post(path).send([]).expect(400);
    expect(response.body.error.details).toEqual([
      { field: 'body', message: 'Expected a JSON object.' },
    ]);
  });

  it('rejects a malformed monitor ID before querying the database', async () => {
    const aggregate = vi.spyOn(Monitor, 'aggregate');
    await request(app)
      .get(path + '/abcdefghijkl')
      .expect(400, {
        error: {
          code: 'INVALID_MONITOR_ID',
          message: 'Monitor ID must be a 24-character hex string.',
        },
      });
    expect(aggregate).not.toHaveBeenCalled();
  });

  it('rejects a malformed ID on update and deletion', async () => {
    const invalidPath = path + '/invalid-id';
    const updated = await request(app).patch(invalidPath).send({ name: 'New name' }).expect(400);
    const deleted = await request(app).delete(invalidPath).expect(400);
    expect(updated.body.error.code).toBe('INVALID_MONITOR_ID');
    expect(deleted.body.error.code).toBe('INVALID_MONITOR_ID');
  });

  it('rejects an empty update or changes to server-managed fields', async () => {
    const monitorPath = path + '/507f1f77bcf86cd799439011';
    const empty = await request(app).patch(monitorPath).send({}).expect(400);
    const managed = await request(app).patch(monitorPath).send({ targetVersion: 2 }).expect(400);
    expect(empty.body.error.details[0].field).toBe('body');
    expect(managed.body.error.details[0].field).toBe('targetVersion');
  });

  it('handles invalid percent encoding in the request path', async () => {
    await request(app)
      .get(path + '/%ZZ')
      .expect(400, {
        error: { code: 'INVALID_PATH', message: 'Invalid request path.' },
      });
  });

  it.each([
    new mongoose.mongo.MongoNotConnectedError('Private connection details'),
    Object.defineProperty(new mongoose.mongo.MongoDriverError('Private pool details'), 'name', {
      value: 'WaitQueueTimeoutError',
    }),
  ])('returns a sanitized 503 for database unavailability (%s)', async (error) => {
    vi.spyOn(Monitor, 'countDocuments').mockReturnValueOnce({
      exec: () => Promise.reject(error),
    });

    await request(app)
      .post(path)
      .send({ name: 'API', url: 'https://example.com' })
      .expect(503, {
        error: { code: 'DATABASE_UNAVAILABLE', message: 'Database unavailable.' },
      });
  });
});

describe.skipIf(!uri)('Monitor API with MongoDB', () => {
  beforeAll(async () => {
    await mongoose.connect(uri, {
      dbName: 'pulse_test_' + randomUUID(),
      serverSelectionTimeoutMS: 3000,
    });
    await Monitor.init();
  }, 10_000);

  beforeEach(async () => {
    await Monitor.deleteMany({});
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

  it('creates a monitor with defaults and returns the same record from its Location', async () => {
    const created = await request(app)
      .post(path)
      .send({ name: ' API ', url: ' HTTPS://EXAMPLE.COM:443/Health ' })
      .expect(201);
    const { data } = created.body;

    expect(data).toEqual({
      id: expect.stringMatching(/^[a-f0-9]{24}$/),
      name: 'API',
      url: 'https://example.com/Health',
      intervalSeconds: 60,
      enabled: true,
      status: 'PENDING',
      lastCheckedAt: null,
      lastLatencyMs: null,
      uptimePercentage: null,
      averageLatencyMs: null,
      completedChecks: 0,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    expect(created.headers.location).toBe(path + '/' + data.id);
    await request(app).get(created.headers.location).expect(200, created.body);
  });

  it('lists monitors newest first and reports disabled monitors as paused', async () => {
    const first = await request(app)
      .post(path)
      .send({
        name: 'First',
        url: 'https://example.com/first',
        enabled: false,
        intervalSeconds: 300,
      })
      .expect(201);
    const second = await request(app)
      .post(path)
      .send({ name: 'Second', url: 'https://example.com/second' })
      .expect(201);

    expect(first.body.data).toMatchObject({ status: 'PAUSED', intervalSeconds: 300 });
    const result = await request(app).get(path).expect(200);
    expect(result.body.data).toEqual([second.body.data, first.body.data]);
  });

  it('returns an empty list and 404 for a valid but absent ID', async () => {
    await request(app).get(path).expect(200, { data: [] });
    await request(app)
      .get(path + '/507f1f77bcf86cd799439011')
      .expect(404, {
        error: { code: 'MONITOR_NOT_FOUND', message: 'Monitor not found.' },
      });
  });

  it('returns 409 when concurrent creates normalize to the same URL', async () => {
    const results = await Promise.all([
      request(app).post(path).send({ name: 'First', url: 'HTTPS://EXAMPLE.COM:443' }),
      request(app).post(path).send({ name: 'Second', url: 'https://example.com/' }),
    ]);

    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(results.find(({ status }) => status === 409).body).toEqual({
      error: { code: 'DUPLICATE_URL', message: 'A monitor already exists for this URL.' },
    });
    expect(await Monitor.countDocuments()).toBe(1);
  });

  it('allows one concurrent create at the final slot and frees capacity when deleted', async () => {
    await Monitor.insertMany(
      Array.from({ length: 49 }, (_, index) => ({
        name: 'Seed monitor',
        url: 'https://example.com/monitor/' + index,
      })),
    );
    const results = await Promise.all([
      request(app).post(path).send({ name: 'First', url: 'https://example.com/first' }),
      request(app).post(path).send({ name: 'Second', url: 'https://example.com/second' }),
    ]);

    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(results.find(({ status }) => status === 409).body.error.code).toBe(
      'MONITOR_LIMIT_REACHED',
    );
    expect(await Monitor.countDocuments()).toBe(50);
    const created = results.find(({ status }) => status === 201);
    await request(app).delete(created.headers.location).expect(204);
    await request(app).post(path).send({ name: 'New', url: 'https://example.com/new' }).expect(201);
    expect(await Monitor.countDocuments()).toBe(50);
  });

  it('preserves the schedule and version on rename or equivalent URL edits', async () => {
    const nextCheckAt = new Date('2099-01-01T00:00:00Z');
    const monitor = await Monitor.create({
      name: 'API',
      url: 'https://example.com/health',
      nextCheckAt,
    });
    const response = await request(app)
      .patch(path + '/' + monitor.id)
      .send({ name: '  Product API ', url: 'HTTPS://EXAMPLE.COM:443/health' })
      .expect(200);

    expect(response.body.data.name).toBe('Product API');
    expect(await Monitor.findById(monitor.id).lean()).toMatchObject({
      nextCheckAt,
      targetVersion: 1,
    });
  });

  it('clears a paused schedule and makes a resumed monitor due immediately', async () => {
    const monitor = await Monitor.create({ name: 'API', url: 'https://example.com' });
    const monitorPath = path + '/' + monitor.id;

    const paused = await request(app).patch(monitorPath).send({ enabled: false }).expect(200);
    expect(paused.body.data).toMatchObject({ enabled: false, status: 'PAUSED' });
    expect((await Monitor.findById(monitor.id)).nextCheckAt).toBeNull();
    await request(app).patch(monitorPath).send({ intervalSeconds: 300 }).expect(200);
    expect((await Monitor.findById(monitor.id)).nextCheckAt).toBeNull();

    const beforeResume = Date.now();
    const resumed = await request(app).patch(monitorPath).send({ enabled: true }).expect(200);
    expect(resumed.body.data).toMatchObject({
      enabled: true,
      status: 'PENDING',
      intervalSeconds: 300,
    });
    const stored = await Monitor.findById(monitor.id);
    expect(stored.nextCheckAt.getTime()).toBeGreaterThanOrEqual(beforeResume);
    expect(stored.nextCheckAt.getTime()).toBeLessThanOrEqual(Date.now());
    expect(stored.targetVersion).toBe(1);
  });

  it('recalculates the due time for an interval change and resets it for a new URL', async () => {
    const monitor = await Monitor.create({ name: 'API', url: 'https://example.com' });
    const monitorPath = path + '/' + monitor.id;
    const beforeInterval = Date.now();

    await request(app).patch(monitorPath).send({ intervalSeconds: 300 }).expect(200);
    const rescheduled = await Monitor.findById(monitor.id);
    expect(rescheduled.nextCheckAt.getTime()).toBeGreaterThanOrEqual(beforeInterval + 300_000);
    expect(rescheduled.nextCheckAt.getTime()).toBeLessThanOrEqual(Date.now() + 300_000);
    expect(rescheduled.targetVersion).toBe(1);

    const beforeUrl = Date.now();
    await request(app).patch(monitorPath).send({ url: 'https://example.com/new' }).expect(200);
    const changed = await Monitor.findById(monitor.id);
    expect(changed.targetVersion).toBe(2);
    expect(changed.nextCheckAt.getTime()).toBeGreaterThanOrEqual(beforeUrl);
    expect(changed.nextCheckAt.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('advances the target version for a paused monitor and keeps it unscheduled', async () => {
    const monitor = await Monitor.create({
      name: 'API',
      url: 'https://example.com',
      enabled: false,
    });
    await request(app)
      .patch(path + '/' + monitor.id)
      .send({ url: 'https://example.com/new' })
      .expect(200);

    expect(await Monitor.findById(monitor.id).lean()).toMatchObject({
      enabled: false,
      targetVersion: 2,
      nextCheckAt: null,
    });
  });

  it('rejects a duplicate URL edit without changing any monitor fields', async () => {
    const monitor = await Monitor.create({ name: 'Original', url: 'https://example.com/original' });
    await Monitor.create({ name: 'Other', url: 'https://example.com/other' });

    await request(app)
      .patch(path + '/' + monitor.id)
      .send({ name: 'New name', url: 'https://EXAMPLE.com:443/other' })
      .expect(409, {
        error: { code: 'DUPLICATE_URL', message: 'A monitor already exists for this URL.' },
      });
    expect(await Monitor.findById(monitor.id).lean()).toMatchObject({
      name: 'Original',
      url: 'https://example.com/original',
      targetVersion: 1,
      nextCheckAt: monitor.nextCheckAt,
    });
  });

  it('rejects one of two URL edits based on the same revision', async () => {
    const monitor = await Monitor.create({ name: 'API', url: 'https://example.com' });
    const monitorPath = path + '/' + monitor.id;
    const ready = Promise.withResolvers();
    const save = Monitor.prototype.save;
    let arrivals = 0;
    const saveSpy = vi.spyOn(Monitor.prototype, 'save').mockImplementation(async function () {
      // Hold both requests after they read the same revision but before either saves.
      arrivals += 1;
      if (arrivals === 2) ready.resolve();
      await ready.promise;
      return save.call(this);
    });

    try {
      const results = await Promise.all([
        request(app).patch(monitorPath).send({ url: 'https://example.com/one' }).timeout(2000),
        request(app).patch(monitorPath).send({ url: 'https://example.com/two' }).timeout(2000),
      ]);
      expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
      expect(results.find(({ status }) => status === 409).body.error.code).toBe('MONITOR_CONFLICT');
      expect(await Monitor.findById(monitor.id).lean()).toMatchObject({
        url: results.find(({ status }) => status === 200).body.data.url,
        targetVersion: 2,
      });
    } finally {
      ready.resolve();
      saveSpy.mockRestore();
    }
  });

  it('returns an empty 204 on delete and 404 for later operations on that ID', async () => {
    const monitor = await Monitor.create({ name: 'API', url: 'https://example.com' });
    const monitorPath = path + '/' + monitor.id;
    const deleted = await request(app).delete(monitorPath).expect(204);
    expect(deleted.text).toBe('');
    await request(app).get(monitorPath).expect(404);
    await request(app).patch(monitorPath).send({ name: 'New name' }).expect(404);
    await request(app).delete(monitorPath).expect(404);
    expect(await Monitor.findById(monitor.id)).toBeNull();
  });

  it('does not recreate a monitor deleted between an edit read and save', async () => {
    const monitor = await Monitor.create({ name: 'API', url: 'https://example.com' });
    const monitorPath = path + '/' + monitor.id;
    const save = Monitor.prototype.save;
    const saveSpy = vi.spyOn(Monitor.prototype, 'save').mockImplementationOnce(async function () {
      await request(app).delete(monitorPath).expect(204);
      return save.call(this);
    });

    try {
      const stale = await request(app).patch(monitorPath).send({ name: 'New name' }).expect(409);
      expect(stale.body.error.code).toBe('MONITOR_CONFLICT');
      await request(app).get(monitorPath).expect(404);
    } finally {
      saveSpy.mockRestore();
    }
  });
});
