import { Resolver } from 'node:dns/promises';
import { isIP } from 'node:net';
import ipaddr from 'ipaddr.js';
import { normalizeMonitorUrl } from '../validators/monitor.validator.js';

const globalUnicastV6 = ipaddr.parseCIDR('2000::/3');
// Special-purpose addresses that ipaddr.js may group under unicast.
const excludedV4 = [
  '168.63.129.16/32', // Azure platform virtual IP
  '192.31.196.0/24',
  '192.52.193.0/24',
  '192.175.48.0/24',
  '198.18.0.0/15',
].map((cidr) => ipaddr.parseCIDR(cidr));
const excludedV6 = ['2001::/23', '2620:4f:8000::/48', '3fff::/20'].map((cidr) =>
  ipaddr.parseCIDR(cidr),
);

export class DestinationBlockedError extends Error {}

function isPublicAddress(address) {
  const family = isIP(address);
  if (!family || address.includes('%')) return false;

  const ip = ipaddr.parse(address);
  if (ip.range() !== 'unicast') return false;
  if (family === 4) return !excludedV4.some((range) => ip.match(range));
  return ip.match(globalUnicastV6) && !excludedV6.some((range) => ip.match(range));
}

async function readFamily(query) {
  try {
    return await query;
  } catch (error) {
    if (error.code === 'ENODATA' || error.code === 'ENOTFOUND') return [];
    throw error;
  }
}

async function resolveAddresses(hostname, signal, resolver) {
  const cancel = () => resolver.cancel();
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const [v4, v6] = await Promise.all([
      readFamily(resolver.resolve4(hostname)),
      readFamily(resolver.resolve6(hostname)),
    ]);
    return [...v4, ...v6];
  } finally {
    signal.removeEventListener('abort', cancel);
    resolver.cancel();
  }
}

export async function resolveDestination(input, signal, createResolver = () => new Resolver()) {
  signal.throwIfAborted();
  let url;
  try {
    url = new URL(normalizeMonitorUrl(input));
  } catch {
    throw new DestinationBlockedError('Unsupported monitor URL.');
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(hostname)
    ? [hostname]
    : await resolveAddresses(hostname, signal, createResolver());

  signal.throwIfAborted();
  if (!addresses.length) throw new Error('No DNS addresses found.');
  if (addresses.some((address) => !isPublicAddress(address))) {
    throw new DestinationBlockedError('Destination is outside the public address policy.');
  }

  return { url, address: addresses[0], hostname };
}
