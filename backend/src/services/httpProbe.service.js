import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import { DestinationBlockedError, resolveDestination } from './destinationPolicy.js';

const DEFAULT_TIMEOUT_MS = 5000;
const MAX_HEADER_BYTES = 16 * 1024;

function readStatus({ url, address, hostname }, signal, requestHttp, requestHttps) {
  const secure = url.protocol === 'https:';
  const request = secure ? requestHttps : requestHttp;
  const tlsOptions = secure
    ? { rejectUnauthorized: true, servername: isIP(hostname) ? '' : hostname.replace(/\.$/, '') }
    : {};

  return new Promise((resolve, reject) => {
    const req = request(
      {
        protocol: url.protocol,
        // A literal IP prevents a second DNS lookup and automatic address fallback.
        hostname: address,
        path: url.pathname,
        method: 'GET',
        headers: { Host: url.host, Connection: 'close' },
        agent: false,
        maxHeaderSize: MAX_HEADER_BYTES,
        signal,
        ...tlsOptions,
      },
      (response) => {
        resolve(response.statusCode);
        response.destroy();
      },
    );
    req.once('upgrade', (response, socket) => {
      resolve(response.statusCode);
      socket.destroy();
    });
    req.once('error', reject);
    req.end();
  });
}

function isTlsError(error) {
  const code = error.code ?? '';
  return /^(ERR_TLS_|ERR_SSL_|CERT_|UNABLE_TO_|SELF_SIGNED_|DEPTH_ZERO_|EPROTO$)/.test(code);
}

export async function probeHttp(
  input,
  {
    signal,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    createResolver,
    requestHttp = http.request,
    requestHttps = https.request,
  } = {},
) {
  const start = performance.now();
  const deadline = new AbortController();
  const probeSignal = signal ? AbortSignal.any([signal, deadline.signal]) : deadline.signal;
  const timeout = setTimeout(() => deadline.abort(), timeoutMs);
  timeout.unref();

  let phase = 'dns';
  try {
    const destination = await resolveDestination(input, probeSignal, createResolver);
    phase = 'request';
    const statusCode = await readStatus(destination, probeSignal, requestHttp, requestHttps);
    probeSignal.throwIfAborted();
    const healthy = statusCode >= 200 && statusCode < 300;
    return {
      status: healthy ? 'UP' : 'DOWN',
      statusCode,
      latencyMs: Math.round(performance.now() - start),
      errorCode: healthy ? null : 'HTTP_ERROR',
    };
  } catch (error) {
    signal?.throwIfAborted();

    let errorCode = 'CONNECTION_ERROR';
    if (deadline.signal.aborted || error.code === 'ETIMEOUT' || error.code === 'ETIMEDOUT') {
      errorCode = 'TIMEOUT';
    } else if (error instanceof DestinationBlockedError) {
      errorCode = 'DESTINATION_BLOCKED';
    } else if (phase === 'dns') {
      errorCode = 'DNS_ERROR';
    } else if (isTlsError(error)) {
      errorCode = 'TLS_ERROR';
    }

    return {
      status: 'DOWN',
      statusCode: null,
      latencyMs: Math.round(performance.now() - start),
      errorCode,
    };
  } finally {
    clearTimeout(timeout);
  }
}
