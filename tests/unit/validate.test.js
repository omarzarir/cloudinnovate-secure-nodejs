'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateIdParam, validateCustomerBody } = require('../../src/middleware/validate');
const { parsePort, loadConfig } = require('../../src/config');

function mockRes() {
  return {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; }
  };
}

test('validateIdParam accepts a positive integer', () => {
  const req = { params: { id: '42' } };
  const res = mockRes();
  let called = false;
  validateIdParam(req, res, () => { called = true; });
  assert.equal(called, true);
  assert.equal(req.customerId, 42);
});

test('validateIdParam rejects non-numeric, zero, negative and huge ids', () => {
  for (const bad of ['abc', '0', '-1', '1.5', '1e3', '9999999999', '1;DROP']) {
    const res = mockRes();
    let called = false;
    validateIdParam({ params: { id: bad } }, res, () => { called = true; });
    assert.equal(called, false, 'should reject ' + bad);
    assert.equal(res.statusCode, 400);
  }
});

test('validateCustomerBody accepts valid input and normalises it', () => {
  const req = { body: { name: '  Test Co  ', email: 'Ops@Test.Example.com', plan: 'growth' } };
  const res = mockRes();
  let called = false;
  validateCustomerBody(req, res, () => { called = true; });
  assert.equal(called, true);
  assert.deepEqual(req.validatedCustomer, { name: 'Test Co', email: 'ops@test.example.com', plan: 'growth' });
});

test('validateCustomerBody rejects invalid fields and unknown fields', () => {
  const cases = [
    { body: null },
    { body: [] },
    { body: { name: 'A', email: 'a@b.example.com', plan: 'starter' } },
    { body: { name: 'Valid', email: 'not-an-email', plan: 'starter' } },
    { body: { name: 'Valid', email: 'a@b.example.com', plan: 'enterprise' } },
    { body: { name: 'Valid', email: 'a@b.example.com', plan: 'starter', isAdmin: true } }
  ];
  for (const c of cases) {
    const res = mockRes();
    let called = false;
    validateCustomerBody({ body: c.body }, res, () => { called = true; });
    assert.equal(called, false);
    assert.equal(res.statusCode, 400);
  }
});

test('parsePort falls back for invalid values', () => {
  assert.equal(parsePort('8080', 3000), 8080);
  assert.equal(parsePort('0', 3000), 3000);
  assert.equal(parsePort('70000', 3000), 3000);
  assert.equal(parsePort('abc', 3000), 3000);
  assert.equal(parsePort(undefined, 3000), 3000);
});

test('loadConfig defaults to loopback binding', () => {
  const cfg = loadConfig({});
  assert.equal(cfg.host, '127.0.0.1');
  assert.equal(cfg.port, 3000);
});
