import { describe, expect, it } from 'vitest';
import Monitor from '../../src/models/Monitor.js';

const base = { name: '  Product API  ', url: 'https://EXAMPLE.com:443/Health' };

describe('Monitor model', () => {
  it('normalizes the URL and defaults an enabled monitor to due now', async () => {
    const before = Date.now();
    const monitor = new Monitor(base);
    await monitor.validate();

    expect(monitor).toMatchObject({
      name: 'Product API',
      url: 'https://example.com/Health',
      enabled: true,
      intervalSeconds: 60,
      targetVersion: 1,
    });
    expect(monitor.nextCheckAt.getTime()).toBeGreaterThanOrEqual(before);
    expect(monitor.nextCheckAt.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('starts a disabled monitor without a due time', async () => {
    const monitor = new Monitor({ ...base, enabled: false });
    await monitor.validate();
    expect(monitor.nextCheckAt).toBeNull();
  });

  it.each([
    ['name', ' '],
    ['url', 'file:///tmp/pulse'],
    ['intervalSeconds', 120],
    ['enabled', null],
    ['targetVersion', 1.5],
    ['targetVersion', 0],
    ['nextCheckAt', 'invalid date'],
  ])('rejects an invalid %s', async (field, input) => {
    const monitor = new Monitor({ ...base, [field]: input });
    await expect(monitor.validate()).rejects.toHaveProperty('errors.' + field);
  });
});
