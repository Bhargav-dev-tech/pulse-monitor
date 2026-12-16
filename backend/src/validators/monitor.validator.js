export const MONITOR_NAME_LIMIT = 80;
export const MONITOR_URL_LIMIT = 2048;
export const DEFAULT_CHECK_INTERVAL = 60;
export const CHECK_INTERVALS = Object.freeze([30, 60, 300, 900]);

export function normalizeMonitorUrl(value) {
  if (typeof value !== 'string' || value.length > MONITOR_URL_LIMIT) {
    throw new Error('URL must be a string of at most 2048 characters.');
  }

  const input = value.trim();
  const authority = /^https?:\/\/([^/]+)/i.exec(input)?.[1];
  const url = URL.parse(input);
  if (!authority || !url || /[\s\\\p{Cc}]/u.test(input)) {
    throw new Error('Enter an absolute HTTP or HTTPS URL.');
  }
  if (authority.includes('@')) {
    throw new Error('URL credentials are not allowed.');
  }
  if (input.includes('?') || input.includes('#')) {
    throw new Error('Query strings and fragments are not allowed.');
  }
  if (url.port) {
    throw new Error('Use the default port for HTTP or HTTPS.');
  }
  if (url.href.length > MONITOR_URL_LIMIT) {
    throw new Error('The normalized URL must be at most 2048 characters.');
  }

  return url.href;
}

const fields = {
  name(value) {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > MONITOR_NAME_LIMIT) {
      throw new Error('Name must be between 1 and 80 characters.');
    }
    return value.trim();
  },
  url: normalizeMonitorUrl,
  intervalSeconds(value) {
    if (!CHECK_INTERVALS.includes(value)) {
      throw new Error('Interval must be 30, 60, 300 or 900 seconds.');
    }
    return value;
  },
  enabled(value) {
    if (typeof value !== 'boolean') {
      throw new Error('Enabled must be a boolean.');
    }
    return value;
  },
};

export function validateMonitorInput(input, { partial = false } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { errors: [{ field: 'body', message: 'Expected a JSON object.' }] };
  }
  if (partial && Object.keys(input).length === 0) {
    return { errors: [{ field: 'body', message: 'Provide at least one field to update.' }] };
  }

  const value = {};
  const errors = [];
  for (const [field, rawValue] of Object.entries(input)) {
    if (!Object.hasOwn(fields, field)) {
      errors.push({ field, message: 'Unknown field.' });
      continue;
    }
    try {
      value[field] = fields[field](rawValue);
    } catch (error) {
      errors.push({ field, message: error.message });
    }
  }

  if (!partial) {
    for (const field of ['name', 'url']) {
      if (!Object.hasOwn(input, field)) errors.push({ field, message: 'Required field.' });
    }
  }

  return errors.length ? { errors } : { value };
}
