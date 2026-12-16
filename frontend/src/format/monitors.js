const uptime = new Intl.NumberFormat(undefined, {
  style: 'percent',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const latency = new Intl.NumberFormat(undefined, {
  style: 'unit',
  unit: 'millisecond',
  unitDisplay: 'short',
});
const time = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

const failureMessages = {
  HTTP_ERROR: 'The upstream status was outside 2xx.',
  TIMEOUT: 'The endpoint timed out.',
  DNS_ERROR: 'The hostname could not be resolved.',
  CONNECTION_ERROR: 'The connection failed.',
  TLS_ERROR: 'TLS verification or negotiation failed.',
  DESTINATION_BLOCKED: 'The destination is blocked by the public address policy.',
};

export const formatUptime = (value) => uptime.format(value / 100);
export const formatLatency = (value) => latency.format(value);
export const formatCheckTime = (value) => time.format(new Date(value));
export const formatCheckError = (code) => failureMessages[code];

export function checkFeedback(result) {
  const status = result.status === 'UP' ? 'Endpoint is up.' : 'Endpoint is down.';
  const details = result.statusCode
    ? `HTTP ${result.statusCode} in ${formatLatency(result.latencyMs)}.`
    : formatCheckError(result.errorCode);
  return details ? `${status} ${details}` : status;
}
