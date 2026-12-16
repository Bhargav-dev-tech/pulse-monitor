import { describe, expect, it } from 'vitest';
import { readConfig } from '../../src/config/env.js';

const mongoUri = 'mongodb://127.0.0.1:27017/pulse_test';

describe('readConfig', () => {
  it('defaults to a loopback listener', () => {
    expect(readConfig({ MONGODB_URI: mongoUri })).toEqual({
      host: '127.0.0.1',
      port: 5000,
      mongoUri,
    });
  });

  it('accepts custom settings and converts the port to a number', () => {
    const uri = 'mongodb+srv://cluster.example.com/pulse_test';
    expect(readConfig({ HOST: '::1', PORT: '8080', MONGODB_URI: uri })).toEqual({
      host: '::1',
      port: 8080,
      mongoUri: uri,
    });
  });

  it.each(['', '0', '-1', '1.5', '65536', '5000abc'])('rejects port "%s"', (port) => {
    expect(() => readConfig({ PORT: port, MONGODB_URI: mongoUri })).toThrow(/PORT/);
  });

  it('rejects an invalid listener host', () => {
    expect(() => readConfig({ HOST: 'http://localhost', MONGODB_URI: mongoUri })).toThrow(/HOST/);
  });

  it.each([undefined, '', 'mongodb://', 'mongodb:///db', 'https://example.com/db'])(
    'rejects an absent or invalid connection string (%s)',
    (uri) => {
      expect(() => readConfig({ MONGODB_URI: uri })).toThrow(
        'MONGODB_URI must be a MongoDB connection string.',
      );
    },
  );
});
