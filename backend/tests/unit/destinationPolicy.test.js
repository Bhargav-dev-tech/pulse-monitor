import { describe, expect, it, vi } from 'vitest';
import {
  DestinationBlockedError,
  resolveDestination,
} from '../../src/services/destinationPolicy.js';

const signal = new AbortController().signal;

function fakeResolver(v4, v6) {
  return {
    resolve4: vi.fn().mockResolvedValue(v4),
    resolve6: vi.fn().mockResolvedValue(v6),
    cancel: vi.fn(),
  };
}

describe('destination policy', () => {
  it.each([
    'http://127.0.0.1/',
    'http://10.0.0.1/',
    'http://100.64.0.1/',
    'http://169.254.169.254/',
    'http://168.63.129.16/',
    'http://198.18.0.1/',
    'http://224.0.0.1/',
    'http://[::1]/',
    'http://[fc00::1]/',
    'http://[fe80::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://[2001:db8::1]/',
    'http://[3fff::1]/',
    'https://example.com:8080/',
  ])('blocks unsupported destinations (%s)', async (url) => {
    const createResolver = vi.fn();
    await expect(resolveDestination(url, signal, createResolver)).rejects.toBeInstanceOf(
      DestinationBlockedError,
    );
    expect(createResolver).not.toHaveBeenCalled();
  });

  it('validates a public IPv6 literal without DNS resolution', async () => {
    const createResolver = vi.fn();
    const result = await resolveDestination(
      'https://[2606:4700:4700::1111]/health',
      signal,
      createResolver,
    );
    expect(result.address).toBe('2606:4700:4700::1111');
    expect(result.url.host).toBe('[2606:4700:4700::1111]');
    expect(createResolver).not.toHaveBeenCalled();
  });

  it('checks both address families and rejects a mixed public and private answer', async () => {
    const resolver = fakeResolver(['1.1.1.1'], ['fc00::1']);
    await expect(
      resolveDestination('https://example.com', signal, () => resolver),
    ).rejects.toBeInstanceOf(DestinationBlockedError);
    expect(resolver.resolve4).toHaveBeenCalledWith('example.com');
    expect(resolver.resolve6).toHaveBeenCalledWith('example.com');
  });

  it('accepts a public IPv6 answer when IPv4 has no records', async () => {
    const resolver = fakeResolver([], ['2606:4700:4700::1111']);
    resolver.resolve4.mockRejectedValueOnce(
      Object.assign(new Error('No data'), { code: 'ENODATA' }),
    );
    const result = await resolveDestination('https://example.com', signal, () => resolver);
    expect(result.address).toBe('2606:4700:4700::1111');
  });

  it('fails closed when one family returns a resolver error', async () => {
    const resolver = fakeResolver(['1.1.1.1'], []);
    const failure = Object.assign(new Error('DNS failure'), { code: 'ESERVFAIL' });
    resolver.resolve6.mockRejectedValueOnce(failure);
    await expect(resolveDestination('https://example.com', signal, () => resolver)).rejects.toBe(
      failure,
    );
    expect(resolver.cancel).toHaveBeenCalled();
  });
});
