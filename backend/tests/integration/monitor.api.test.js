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
    const findById = vi.spyOn(Monitor, 'findById');
    await request(app)
      .get(path + '/abcdefghijkl')
      .expect(400, {
        error: {
          code: 'INVALID_MONITOR_ID',
          message: 'Monitor ID must be a 24-character hex string.',
        },
      });
    expect(findById).not.toHaveBeenCalled();
  });

  it('handles invalid percent encoding in the request path', async () => {
    await request(app)
      .get(path + '/%ZZ')
      .expect(400, {
        error: { code: 'INVALID_PATH', message: 'Invalid request path.' },
      });
  });

  it('returns a sanitized 503 when the database is unavailable', async () => {
    vi.spyOn(Monitor, 'create').mockRejectedValueOnce(
      new mongoose.mongo.MongoNotConnectedError('Private connection details'),
    );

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
      uptimePercentage: null,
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
});
