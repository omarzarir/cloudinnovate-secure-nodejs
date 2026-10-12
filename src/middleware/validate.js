'use strict';

const PLANS = Object.freeze(['starter', 'growth', 'business']);
const EMAIL_PATTERN = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;

/**
 * Validates a positive-integer :id route parameter.
 */
function validateIdParam(req, res, next) {
  const raw = req.params.id;
  if (!/^[1-9][0-9]{0,8}$/.test(raw)) {
    return res.status(400).json({ error: 'Invalid customer id' });
  }
  req.customerId = Number.parseInt(raw, 10);
  return next();
}

/**
 * Validates the body for POST /api/customers.
 * Rejects unknown fields to avoid mass-assignment style bugs.
 */
function validateCustomerBody(req, res, next) {
  const body = req.body;
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object' });
  }

  const allowed = new Set(['name', 'email', 'plan']);
  const unknown = Object.keys(body).filter((key) => !allowed.has(key));
  if (unknown.length > 0) {
    return res.status(400).json({ error: 'Unknown field(s): ' + unknown.join(', ') });
  }

  const errors = [];
  if (typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.length > 80) {
    errors.push('name must be a string of 2-80 characters');
  }
  if (typeof body.email !== 'string' || !EMAIL_PATTERN.test(body.email)) {
    errors.push('email must be a valid email address');
  }
  if (!PLANS.includes(body.plan)) {
    errors.push('plan must be one of: ' + PLANS.join(', '));
  }

  if (errors.length > 0) {
    return res.status(400).json({ error: 'Validation failed', details: errors });
  }

  req.validatedCustomer = {
    name: body.name.trim(),
    email: body.email.trim().toLowerCase(),
    plan: body.plan
  };
  return next();
}

module.exports = { validateIdParam, validateCustomerBody, PLANS };
