import ipaddr from 'ipaddr.js';
import { AppError } from '../utils/AppError.js';

const readMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

function matchesListener(hostname, localAddress) {
  if (!localAddress || !ipaddr.isValid(localAddress)) return false;
  const local = ipaddr.process(localAddress);
  const host = hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost') return local.range() === 'loopback';
  if (!ipaddr.isValid(host)) return false;

  const requested = ipaddr.process(host);
  return (
    local.toString() === requested.toString() ||
    (local.range() === 'loopback' && requested.range() === 'loopback')
  );
}

export function checkRequestOrigin(req, res, next) {
  const host = req.get('host');
  const trustedHosts = new Set(
    (process.env.TRUSTED_HOSTS ?? '').split(',').map((value) => value.trim().toLowerCase()),
  );
  const target = host && !/[\s\\/@?#]/.test(host) ? URL.parse('http://' + host) : null;
  if (
    !target ||
    (!trustedHosts.has(host.toLowerCase()) &&
      !matchesListener(target.hostname, req.socket.localAddress))
  ) {
    throw new AppError(403, 'UNTRUSTED_HOST', 'Request host is not allowed.');
  }

  if (!readMethods.has(req.method)) {
    const origin = req.get('origin');
    const fetchSite = req.get('sec-fetch-site');
    if (
      (origin !== undefined && origin !== target.origin) ||
      (fetchSite !== undefined && fetchSite !== 'same-origin')
    ) {
      throw new AppError(403, 'UNTRUSTED_ORIGIN', 'Use the same origin to manage monitors.');
    }
  }

  next();
}
