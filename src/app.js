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
          // Helmet's default font-src allows any https: origin (ZAP 10055). This app uses
          // system fonts only, so restrict fonts to our own origin.
          'font-src': ["'self'"],
          'img-src': ["'self'", 'data:'],
          'object-src': ["'none'"],
          'frame-ancestors': ["'none'"],
          'form-action': ["'self'"]
        }
      },
      crossOriginResourcePolicy: { policy: 'same-origin' },
      crossOriginEmbedderPolicy: { policy: 'require-corp' },
      referrerPolicy: { policy: 'no-referrer' }
    })
  );

  // Permissions-Policy: switch off browser features this app never uses (ZAP 10063).
  app.use((req, res, next) => {
    res.set(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=(), accelerometer=(), gyroscope=(), magnetometer=()'
    );
    next();
  });

  // Cache-Control for ALL responses (API, static files and 404s): nothing is stored by
  // shared proxies or browsers (ZAP 10049 / 10049-non-cacheable).
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.use(express.json({ limit: config.jsonBodyLimit }));

  app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html', maxAge: 0 }));
  app.use(healthRoutes);
  app.use('/api', customerRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
