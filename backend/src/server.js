import app from './app.js';

const host = '127.0.0.1';
const port = 5000;

const server = app.listen(port, host, () => {
  console.log(`Pulse API listening at http://${host}:${port}`);
});

server.on('error', (error) => {
  console.error('Pulse API failed to listen:', error.code);
  process.exitCode = 1;
});
