'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp } = require('../../src/app');
const { loadConfig } = require('../../src/config');
const store = require('../../src/data/customers');

const app = createApp(loadConfig({ NODE_ENV: 'test' }));

test.beforeEach(() => store.reset());

test('GET /health returns ok', async () => {
  const res = await request(app).get('/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
});

test('GET / serves the dashboard HTML', async () => {
  const res = await request(app).get('/');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /text\/html/);
  assert.match(res.text, /CloudInnovate/);
});

test('security headers are present and x-powered-by is hidden', async () => {
  const res = await request(app).get('/health');
  assert.equal(res.headers['x-powered-by'], undefined);
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.ok(res.headers['content-security-policy'].includes("default-src 'self'"));
  assert.ok(res.headers['strict-transport-security']);
  assert.ok(res.headers['referrer-policy']);
});

test('API responses are marked no-store', async () => {
  const res = await request(app).get('/api/customers');
  assert.equal(res.headers['cache-control'], 'no-store');
});

test('hardened headers from the first ZAP baseline are present (remediation)', async () => {
  const res = await request(app).get('/');
  const csp = res.headers['content-security-policy'];
  assert.match(csp, /font-src 'self'(;|$)/, 'font-src must not allow https: wildcard');
  assert.ok(!/font-src[^;]*https:/.test(csp));
  assert.match(res.headers['permissions-policy'], /camera=\(\)/);
  assert.equal(res.headers['cross-origin-embedder-policy'], 'require-corp');
});

test('static files and 404 responses are marked no-store', async () => {
  for (const url of ['/', '/app.js', '/styles.css', '/robots.txt']) {
    const res = await request(app).get(url);
    assert.equal(res.headers['cache-control'], 'no-store', url);
  }
});

test('GET /api/customers lists fictional customers', async () => {
  const res = await request(app).get('/api/customers');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.length, 4);
  for (const c of res.body.data) {
    assert.match(c.email, /\.example\.com$/);
  }
});

test('GET /api/customers/:id returns one customer or 404', async () => {
  const ok = await request(app).get('/api/customers/1');
  assert.equal(ok.status, 200);
  assert.equal(ok.body.data.id, 1);

  const missing = await request(app).get('/api/customers/9999');
  assert.equal(missing.status, 404);
});

test('GET /api/customers/:id rejects malformed ids with 400', async () => {
  const res = await request(app).get('/api/customers/abc');
  assert.equal(res.status, 400);
});

test('POST /api/customers creates a record', async () => {
  const res = await request(app)
    .post('/api/customers')
    .send({ name: 'Echo Cafe', email: 'hi@echocafe.example.com', plan: 'starter' });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.id, 5);

  const list = await request(app).get('/api/customers');
  assert.equal(list.body.data.length, 5);
});

test('POST /api/customers validates input', async () => {
  const res = await request(app).post('/api/customers').send({ name: 'x', email: 'bad', plan: 'nope' });
  assert.equal(res.status, 400);
  assert.equal(res.body.error, 'Validation failed');
});

test('malformed JSON returns 400 without a stack trace', async () => {
  const res = await request(app).post('/api/customers').set('Content-Type', 'application/json').send('{"name":');
  assert.equal(res.status, 400);
  assert.equal(res.body.error, 'Malformed JSON body');
  assert.equal(JSON.stringify(res.body).includes('at '), false);
});

test('oversized body returns 413', async () => {
  const res = await request(app)
    .post('/api/customers')
    .send({ name: 'x'.repeat(20000), email: 'a@b.example.com', plan: 'starter' });
  assert.equal(res.status, 413);
});

test('unknown route returns JSON 404', async () => {
  const res = await request(app).get('/does-not-exist');
  assert.equal(res.status, 404);
  assert.equal(res.body.error, 'Not found');
});
