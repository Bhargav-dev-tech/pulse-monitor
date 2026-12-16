import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Monitor from '../../src/models/Monitor.js';

const uri = process.env.PULSE_TEST_MONGODB_URI;

describe.skipIf(!uri)('Monitor persistence', () => {
  let connection;
  let TestMonitor;

  beforeAll(async () => {
    connection = mongoose.createConnection(uri, {
      dbName: 'pulse_test_' + randomUUID(),
      serverSelectionTimeoutMS: 3000,
    });
    await connection.asPromise();
    TestMonitor = connection.model('Monitor', Monitor.schema);
    await TestMonitor.init();
  }, 10_000);

  afterAll(async () => {
    if (!connection) return;
    try {
      if (connection.readyState === mongoose.ConnectionStates.connected) {
        await connection.dropDatabase();
      }
    } finally {
      await connection.close();
    }
  });

  it('stores normalized values and reads back timestamps and defaults', async () => {
    const created = await TestMonitor.create({ name: ' API ', url: 'https://EXAMPLE.com' });
    const stored = await TestMonitor.findById(created.id).lean();
    expect(stored).toMatchObject({
      name: 'API',
      url: 'https://example.com/',
      targetVersion: 1,
      intervalSeconds: 60,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
    });
  });

  it('enforces uniqueness on concurrent writes to the same normalized URL', async () => {
    const writes = await Promise.allSettled([
      TestMonitor.create({ name: ' First ', url: 'https://EXAMPLE.com:443/Health' }),
      TestMonitor.create({ name: 'Second', url: 'https://example.com/Health' }),
    ]);

    expect(writes.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(writes.find(({ status }) => status === 'rejected')?.reason).toMatchObject({
      code: 11000,
      keyPattern: { url: 1 },
    });
    expect(await TestMonitor.countDocuments({ url: 'https://example.com/Health' })).toBe(1);
  });

  it('builds the index used to find enabled monitors by due time', async () => {
    expect(await TestMonitor.listIndexes()).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: { enabled: 1, nextCheckAt: 1 } })]),
    );
  });
});
