import { once } from 'node:events';
import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { probeHttp } from '../../src/services/httpProbe.service.js';

describe('HTTP probe transport', () => {
  let server;

  async function serve(handler) {
    server = http.createServer(handler);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const { port } = server.address();

    // Route the validated address to a local fixture for the transport test.
    return (options, callback) => {
      expect(options.hostname).toBe('1.1.1.1');
      return http.request({ ...options, hostname: '127.0.0.1', port }, callback);
    };
  }

  afterEach(async () => {
    if (!server?.listening) return;
    const closed = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await closed;
  });

  it('returns when redirect headers arrive and closes the unfinished response', async () => {
    const disconnected = Promise.withResolvers();
    const paths = [];
    const requestHttp = await serve((req, res) => {
      paths.push(req.url);
      res.once('close', disconnected.resolve);
      res.writeHead(302, { Location: '/next' });
      res.flushHeaders();
    });

    await expect(probeHttp('http://1.1.1.1/health', { requestHttp })).resolves.toMatchObject({
      status: 'DOWN',
      statusCode: 302,
      errorCode: 'HTTP_ERROR',
    });
    await disconnected.promise;
    expect(paths).toEqual(['/health']);
  });

  it('rejects response headers above the configured size limit', async () => {
    const requestHttp = await serve((req, res) => {
      res.writeHead(200, { 'x-large': 'a'.repeat(20 * 1024) });
      res.end();
    });

    await expect(probeHttp('http://1.1.1.1/', { requestHttp })).resolves.toMatchObject({
      status: 'DOWN',
      statusCode: null,
      errorCode: 'CONNECTION_ERROR',
    });
  });
});
