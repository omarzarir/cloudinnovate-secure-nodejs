'use strict';

/**
 * Environment-based configuration.
 * No secrets are read or required: this demo app uses fictional data only.
 */
function parsePort(value, fallback) {
  const port = Number.parseInt(value, 10);
  if (Number.isInteger(port) && port > 0 && port < 65536) {
    return port;
  }
  return fallback;
}

function loadConfig(env = process.env) {
  return Object.freeze({
    env: env.NODE_ENV || 'development',
    port: parsePort(env.PORT, 3000),
    host: env.HOST || '127.0.0.1',
    logLevel: env.LOG_LEVEL || 'info',
    jsonBodyLimit: env.JSON_BODY_LIMIT || '10kb'
  });
}

module.exports = { loadConfig, parsePort };
