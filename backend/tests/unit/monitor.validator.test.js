import { describe, expect, it } from 'vitest';
import {
  normalizeMonitorUrl,
  validateMonitorInput,
} from '../../src/validators/monitor.validator.js';

describe('monitor URL normalization', () => {
  it('normalizes scheme, host and standard port while preserving path case', () => {
    expect(normalizeMonitorUrl(' HTTPS://EXAMPLE.COM:443/Health ')).toBe(
      'https://example.com/Health',
    );
    expect(normalizeMonitorUrl('http://example.com:80')).toBe('http://example.com/');
  });

  it.each([
    'example.com',
    'https:///example.com',
    'ftp://example.com',
    'https://user:pass@example.com',
    'https://@example.com',
    'https://example.com:8443',
    'http://example.com:443',
    'https://example.com/?',
    'https://example.com/#',
    'https://exa\tmple.com',
    'https://example.com\\health',
    'https://example.com/' + 'a'.repeat(2048),
    'https://example.com/' + 'é'.repeat(400),
  ])('rejects invalid URL %#', (url) => {
    expect(() => normalizeMonitorUrl(url)).toThrow();
  });
});

describe('monitor input validation', () => {
  it('trims the name and returns normalized values', () => {
    expect(
      validateMonitorInput({
        name: '  Product API  ',
        url: 'https://EXAMPLE.com',
        intervalSeconds: 60,
        enabled: true,
      }),
    ).toEqual({
      value: {
        name: 'Product API',
        url: 'https://example.com/',
        intervalSeconds: 60,
        enabled: true,
      },
    });
  });

  it('requires name and URL for creation', () => {
    expect(validateMonitorInput({}).errors.map(({ field }) => field)).toEqual(['name', 'url']);
  });

  it.each([null, [], 'invalid'])('rejects a non-object body (%j)', (input) => {
    expect(validateMonitorInput(input).errors[0].field).toBe('body');
  });

  it('rejects incorrect types and server-managed fields', () => {
    const { errors } = validateMonitorInput({
      name: 42,
      url: {},
      intervalSeconds: '60',
      enabled: 'false',
      targetVersion: 3,
      nextCheckAt: null,
      ...JSON.parse('{"__proto__":{}}'),
    });
    expect(errors.map(({ field }) => field)).toEqual([
      'name',
      'url',
      'intervalSeconds',
      'enabled',
      'targetVersion',
      'nextCheckAt',
      '__proto__',
    ]);
  });

  it('rejects blank or oversized names and unsupported intervals', () => {
    expect(validateMonitorInput({ name: '   ' }, { partial: true }).errors[0].field).toBe('name');
    const { errors } = validateMonitorInput(
      { name: 'a'.repeat(81), intervalSeconds: 61 },
      { partial: true },
    );
    expect(errors.map(({ field }) => field)).toEqual(['name', 'intervalSeconds']);
  });

  it('requires at least one field on update and preserves explicit false', () => {
    expect(validateMonitorInput({}, { partial: true }).errors[0].field).toBe('body');
    expect(validateMonitorInput({ enabled: false }, { partial: true })).toEqual({
      value: { enabled: false },
    });
  });
});
