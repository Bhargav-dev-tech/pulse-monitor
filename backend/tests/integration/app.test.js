import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import app from '../../src/app.js';
import { errorHandler } from '../../src/middleware/errorHandler.js';

describe('Pulse API', () => {
  it('reports API availability as JSON', async () => {
    await request(app)
      .get('/api/v1/health')
      .expect('Content-Type', /json/)
      .expect(200, { data: { status: 'ok' } });
  });

  it('responds to unknown routes with a JSON error', async () => {
    await request(app)
      .get('/api/v1/missing')
      .expect(404, { error: { code: 'NOT_FOUND', message: 'Route not found.' } });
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
