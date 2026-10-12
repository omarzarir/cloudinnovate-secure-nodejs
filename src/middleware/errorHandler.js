'use strict';

function notFoundHandler(req, res) {
  res.status(404).json({ error: 'Not found' });
}

// Express recognises error handlers by their 4-argument signature.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const status = err.status || err.statusCode || 500;

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Malformed JSON body' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body too large' });
  }

  if (req.log) {
    req.log.error({ err }, 'request failed');
  }

  // Never leak stack traces or internal messages to clients.
  if (status >= 500) {
    return res.status(500).json({ error: 'Internal server error' });
  }
  return res.status(status).json({ error: 'Request error' });
}

module.exports = { notFoundHandler, errorHandler };
