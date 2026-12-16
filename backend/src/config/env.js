import { isIP } from 'node:net';

export function readConfig(env = process.env) {
  const { HOST: host = '127.0.0.1', PORT: port = '5000', MONGODB_URI: mongoUri } = env;

  if (host !== 'localhost' && !isIP(host)) {
    throw new Error('HOST must be an IP address or localhost.');
  }
  if (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535) {
    throw new Error('PORT must be an integer from 1 to 65535.');
  }
  if (!/^mongodb(?:\+srv)?:\/\/[^/\s?#][^\s]*$/.test(mongoUri)) {
    throw new Error('MONGODB_URI must be a MongoDB connection string.');
  }

  return { host, port: Number(port), mongoUri };
}
