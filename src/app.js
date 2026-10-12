'use strict';

const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const pino = require('pino');
const pinoHttp = require('pino-http');

const { loadConfig } = require('./config');
const healthRoutes = require('./routes/health');
const customerRoutes = require('./routes/customers');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

function createApp(config = loadConfig()) {
  const app = express();
  const logger = pino({
    level: config.env === 'test' ? 'silent' : config.logLevel,
    redact: ['req.headers.authorization', 'req.headers.cookie']
  });

  app.disable('x-powered-by');
  app.set('trust proxy', false);

  app.use(pinoHttp({ logger }));

  // Secure response headers (CSP, HSTS, X-Content-Type-Options, frame protection, etc.).
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'default-src': ["'self'"],
          'script-src': ["'self'"],
          'style-src': ["'self'"],
          'img-src': ["'self'", 'data:'],
          'object-src': ["'none'"],
          'frame-ancestors': ["'none'"],
          'form-action': ["'self'"]
        }
      },
      crossOriginResourcePolicy: { policy: 'same-origin' },
      referrerPolicy: { policy: 'no-referrer' }
    })
  );

  app.use(express.json({ limit: config.jsonBodyLimit }));

  // Cache-Control for API responses: sensitive data must not be cached by shared proxies.
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html', maxAge: 0 }));
  app.use(healthRoutes);
  app.use('/api', customerRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
