import { once } from 'node:events';
import { createServer } from 'node:http';
import app from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { readConfig } from './config/env.js';
import CheckResult from './models/CheckResult.js';
import Monitor from './models/Monitor.js';
import { createScheduler } from './services/scheduler.js';

const server = createServer(app);
const scheduler = createScheduler();
let stopping = false;

async function shutdown() {
  if (stopping) return;
  stopping = true;

  const deadline = setTimeout(() => {
    console.error('Shutdown timed out.');
    process.exit(1);
  }, 10_000);
  deadline.unref();

  try {
    // Drain HTTP handlers and scheduled checks while MongoDB is still connected.
    const httpClosed = server.listening
      ? new Promise((resolve) => server.close(resolve))
      : undefined;
    await Promise.all([scheduler.stop(), httpClosed]);
    await disconnectDatabase();
  } catch {
    console.error('Failed to close application resources.');
    process.exitCode = 1;
  }
}

let stage = 'configuration';
try {
  const { host, port, mongoUri } = readConfig();
  stage = 'database connection';
  await connectDatabase(mongoUri);

  stage = 'index initialization';
  await Promise.all([Monitor.init(), CheckResult.init()]);

  stage = 'HTTP listener';
  server.listen(port, host);
  await once(server, 'listening');
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  scheduler.start();
  console.log(`Pulse API listening on ${host} port ${port}`);
} catch (error) {
  // Driver errors can contain connection details. Only configuration errors are safe to print.
  const message = stage === 'configuration' ? error.message : `Failed to start ${stage}.`;
  console.error(message);
  process.exitCode = 1;
  await shutdown();
}
