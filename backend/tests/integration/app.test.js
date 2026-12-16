import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import app from '../../src/app.js';
import { isDatabaseReady } from '../../src/config/database.js';
import { errorHandler } from '../../src/middleware/errorHandler.js';

vi.mock('../../src/config/database.js', () => ({ isDatabaseReady: vi.fn() }));

describe('Pulse API', () => {
  it('reports readiness when the database responds', async () => {
    isDatabaseReady.mockResolvedValueOnce(true);
    await request(app)
      .get('/api/v1/health')
      .expect('Content-Type', /json/)
      .expect('Cache-Control', 'no-store')
      .expect(200, { data: { status: 'ok' } });
  });

  it('returns 503 while the database is unavailable', async () => {
    isDatabaseReady.mockResolvedValueOnce(false);
    await request(app)
      .get('/api/v1/health')
      .expect('Cache-Control', 'no-store')
      .expect(503, { error: { code: 'DATABASE_UNAVAILABLE', message: 'Database unavailable.' } });
  });

  it('responds to unknown routes with a JSON error', async () => {
    await request(app)
      .get('/api/v1/missing')
      .expect(404, { error: { code: 'NOT_FOUND', message: 'Route not found.' } });
  });

  it('rejects a request whose host does not refer to the listener', async () => {
    await request(app)
      .get('/api/v1/health')
      .set('Host', 'untrusted.example')
      .expect(403, { error: { code: 'UNTRUSTED_HOST', message: 'Request host is not allowed.' } });
  });

  it('rejects a cross-origin manual check before using the database', async () => {
    await request(app)
      .post('/api/v1/monitors/507f1f77bcf86cd799439011/checks')
      .set('Host', 'localhost:5000')
      .set('Origin', 'http://untrusted.example')
      .expect(403, {
        error: { code: 'UNTRUSTED_ORIGIN', message: 'Use the same origin to manage monitors.' },
      });
  });

  it('rejects browser requests marked cross-site even when Origin is absent', async () => {
    const response = await request(app)
      .delete('/api/v1/monitors/507f1f77bcf86cd799439011')
      .set('Sec-Fetch-Site', 'cross-site')
      .expect(403);
    expect(response.body.error.code).toBe('UNTRUSTED_ORIGIN');
  });

  it('passes same-origin requests with the development proxy preserving Host', async () => {
    const response = await request(app)
      .post('/api/v1/monitors')
      .set('Host', 'localhost:5173')
      .set('Origin', 'http://localhost:5173')
      .set('Sec-Fetch-Site', 'same-origin')
      .send({})
      .expect(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects malformed JSON without echoing the input', async () => {
    await request(app)
      .post('/api/v1/health')
      .type('json')
      .send('{"secret":')
      .expect(400, { error: { code: 'INVALID_JSON', message: 'Invalid JSON body.' } });
  });

  it('rejects JSON bodies above 16 KiB', async () => {
    const response = await request(app)
      .post('/api/v1/health')
      .send({ value: 'a'.repeat(16 * 1024) })
      .expect(413);

    expect(response.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('rejects compressed JSON before attempting to decode it', async () => {
    const response = await request(app)
      .post('/api/v1/health')
      .set('Content-Encoding', 'gzip')
      .send({ value: 'example' })
      .expect(415);

    expect(response.body.error.code).toBe('UNSUPPORTED_ENCODING');
  });

  it('hides unexpected errors from asynchronous handlers', async () => {
    const fixture = express();
    fixture.get('/', async () => {
      throw new Error('Private diagnostic details');
    });
    fixture.use(errorHandler);

    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await request(fixture)
        .get('/')
        .expect(500, {
          error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
        });
    } finally {
      log.mockRestore();
    }
  });
});
