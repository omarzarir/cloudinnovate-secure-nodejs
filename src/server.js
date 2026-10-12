'use strict';

const { loadConfig } = require('./config');
const { createApp } = require('./app');

const config = loadConfig();
const app = createApp(config);

const server = app.listen(config.port, config.host, () => {
  // eslint-disable-next-line no-console
  console.log(JSON.stringify({ msg: 'server started', host: config.host, port: config.port, env: config.env }));
});

function shutdown(signal) {
  // eslint-disable-next-line no-console
  console.log(JSON.stringify({ msg: 'shutting down', signal }));
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
