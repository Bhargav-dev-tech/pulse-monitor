import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { probeHttp } from '../../src/services/httpProbe.service.js';

function publicResolver() {
  return { resolve4: async () => ['1.1.1.1'], resolve6: async () => [], cancel() {} };
}

function fakeRequest(onEnd) {
  return vi.fn((options, callback) => {
    const req = new EventEmitter();
    req.end = () => onEnd({ options, callback, req });
    return req;
  });
}

describe('HTTP probe', () => {
  afterEach(() => vi.useRealTimers());

  it.each([
    [200, 'UP', null],
    [204, 'UP', null],
    [301, 'DOWN', 'HTTP_ERROR'],
    [503, 'DOWN', 'HTTP_ERROR'],
  ])('classifies HTTP %s and closes the response', async (statusCode, status, errorCode) => {
    const destroy = vi.fn();
    const requestHttps = fakeRequest(({ callback }) => callback({ statusCode, destroy }));
    const result = await probeHttp('https://example.com/Health', {
      requestHttps,
      createResolver: publicResolver,
    });

    expect(result).toEqual({ status, statusCode, errorCode, latencyMs: expect.any(Number) });
    expect(destroy).toHaveBeenCalledOnce();
    expect(requestHttps).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        hostname: '1.1.1.1',
        path: '/Health',
        method: 'GET',
        headers: { Host: 'example.com', Connection: 'close' },
        agent: false,
        rejectUnauthorized: true,
        servername: 'example.com',
        maxHeaderSize: 16 * 1024,
      }),
      expect.any(Function),
    );
  });

  it('stops before opening a socket when DNS returns a blocked address', async () => {
    const requestHttp = vi.fn();
    const createResolver = () => ({
      ...publicResolver(),
      resolve6: async () => ['fc00::1'],
    });
    const result = await probeHttp('http://example.com', { createResolver, requestHttp });
    expect(result).toMatchObject({
      status: 'DOWN',
      errorCode: 'DESTINATION_BLOCKED',
      statusCode: null,
    });
    expect(requestHttp).not.toHaveBeenCalled();
  });

  it('reports no DNS records without leaking resolver details', async () => {
    const result = await probeHttp('http://example.com', {
      createResolver: () => ({ ...publicResolver(), resolve4: async () => [] }),
      requestHttp: vi.fn(),
    });
    expect(result).toEqual({
      status: 'DOWN',
      errorCode: 'DNS_ERROR',
      statusCode: null,
      latencyMs: expect.any(Number),
    });
  });

  it.each([
    ['ECONNREFUSED', 'CONNECTION_ERROR'],
    ['ERR_TLS_CERT_ALTNAME_INVALID', 'TLS_ERROR'],
  ])('classifies %s without returning the raw error', async (code, errorCode) => {
    const requestHttps = fakeRequest(({ req }) => {
      req.emit('error', Object.assign(new Error('Private error details'), { code }));
    });
    expect(
      await probeHttp('https://example.com', { requestHttps, createResolver: publicResolver }),
    ).toEqual({ status: 'DOWN', statusCode: null, errorCode, latencyMs: expect.any(Number) });
  });

  it('cancels outstanding DNS work at the deadline', async () => {
    vi.useFakeTimers();
    const pending = Promise.withResolvers();
    const resolver = {
      ...publicResolver(),
      resolve4: () => pending.promise,
      cancel: vi.fn(() => pending.reject(new Error('Cancelled DNS'))),
    };
    const requestHttp = vi.fn();
    const result = probeHttp('http://example.com', { createResolver: () => resolver, requestHttp });
    await vi.advanceTimersByTimeAsync(5000);

    expect(await result).toMatchObject({ errorCode: 'TIMEOUT', statusCode: null, status: 'DOWN' });
    expect(resolver.cancel).toHaveBeenCalled();
    expect(requestHttp).not.toHaveBeenCalled();
  });

  it('shares the deadline between DNS and the HTTP request', async () => {
    vi.useFakeTimers();
    const createResolver = () => ({
      ...publicResolver(),
      resolve4: () => new Promise((resolve) => setTimeout(() => resolve(['1.1.1.1']), 4000)),
    });
    const onAbort = vi.fn();
    const requestHttp = fakeRequest(({ options, req }) => {
      options.signal.addEventListener('abort', () => {
        onAbort();
        req.emit('error', options.signal.reason);
      });
    });
    const result = probeHttp('http://example.com', { createResolver, requestHttp });
    await vi.advanceTimersByTimeAsync(4000);
    expect(requestHttp).toHaveBeenCalledOnce();
    expect(onAbort).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(await result).toMatchObject({ errorCode: 'TIMEOUT', statusCode: null, status: 'DOWN' });
    expect(onAbort).toHaveBeenCalledOnce();
  });

  it('propagates caller cancellation so it cannot become a downtime observation', async () => {
    const caller = new AbortController();
    const reason = new Error('Monitor was paused');
    const requestHttp = fakeRequest(({ options, req }) => {
      caller.abort(reason);
      req.emit('error', options.signal.reason);
    });
    await expect(
      probeHttp('http://example.com', {
        signal: caller.signal,
        createResolver: publicResolver,
        requestHttp,
      }),
    ).rejects.toBe(reason);
  });
});
