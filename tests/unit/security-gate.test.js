'use strict';

// NOTE: every input below is SYNTHETIC data written to test the gate's decision logic.
// None of it is real Snyk or ZAP output, and it must never be presented as scan results.

const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluate, parseStatusFile, countSnykSca, countSarif } = require('../../scripts/security-gate');

const noJson = () => null;

test('parseStatusFile reads tool=exitcode lines', () => {
  assert.deepEqual(parseStatusFile('snyk_sca=0\nsnyk_code=1\n\nbad line\nzap=2\n'), { snyk_sca: 0, snyk_code: 1, zap: 2 });
});

test('both Snyk tools clean -> pass (exit 0)', () => {
  const r = evaluate({ statuses: { snyk_sca: 0, snyk_code: 0 }, expect: ['snyk_sca', 'snyk_code'], readJson: noJson });
  assert.equal(r.exitCode, 0);
  assert.equal(r.outcome, 'pass');
});

test('Snyk exit 1 -> policy failure (exit 1)', () => {
  const r = evaluate({ statuses: { snyk_sca: 1, snyk_code: 0 }, expect: ['snyk_sca', 'snyk_code'], readJson: noJson });
  assert.equal(r.exitCode, 1);
  assert.equal(r.outcome, 'policy-failure');
});

test('Snyk exit 2 (e.g. auth failure) -> execution failure (exit 2), never a pass', () => {
  const r = evaluate({ statuses: { snyk_sca: 2, snyk_code: 0 }, expect: ['snyk_sca', 'snyk_code'], readJson: noJson });
  assert.equal(r.exitCode, 2);
  assert.equal(r.outcome, 'execution-failure');
});

test('missing exit code (scan never ran) -> execution failure', () => {
  const r = evaluate({ statuses: { snyk_sca: 0 }, expect: ['snyk_sca', 'snyk_code'], readJson: noJson });
  assert.equal(r.exitCode, 2);
});

test('execution failure takes precedence over policy failure', () => {
  const r = evaluate({ statuses: { snyk_sca: 1, snyk_code: 2 }, expect: ['snyk_sca', 'snyk_code'], readJson: noJson });
  assert.equal(r.exitCode, 2);
  assert.equal(r.policyFailures.length, 1);
});

test('SNYK_CODE_REQUIRED=false downgrades a Snyk Code execution failure to skipped', () => {
  const r = evaluate({
    statuses: { snyk_sca: 0, snyk_code: 2 },
    expect: ['snyk_sca', 'snyk_code'],
    env: { SNYK_CODE_REQUIRED: 'false' },
    readJson: noJson
  });
  assert.equal(r.exitCode, 0);
  assert.equal(r.skipped.length, 1);
});

test('SNYK_CODE_REQUIRED=false does not hide real Snyk Code findings (exit 1)', () => {
  const r = evaluate({
    statuses: { snyk_sca: 0, snyk_code: 1 },
    expect: ['snyk_sca', 'snyk_code'],
    env: { SNYK_CODE_REQUIRED: 'false' },
    readJson: noJson
  });
  assert.equal(r.exitCode, 1);
});

const zapDoc = (alerts) => ({ site: [{ '@name': 'http://127.0.0.1:3000', alerts }] });
const alert = (name, riskcode, confidence) => ({ alert: name, riskcode: String(riskcode), confidence: String(confidence), count: '1' });

test('ZAP: medium alert does not block when threshold is high', () => {
  const r = evaluate({
    statuses: { zap: 2 }, expect: ['zap'], env: {},
    readJson: () => zapDoc([alert('Synthetic medium', 2, 2)])
  });
  assert.equal(r.exitCode, 0);
  assert.equal(r.informational.length, 1);
});

test('ZAP: high-risk alert blocks (exit 1)', () => {
  const r = evaluate({
    statuses: { zap: 2 }, expect: ['zap'], env: {},
    readJson: () => zapDoc([alert('Synthetic high', 3, 2)])
  });
  assert.equal(r.exitCode, 1);
});

test('ZAP: ZAP_FAIL_RISK=medium makes a medium alert block', () => {
  const r = evaluate({
    statuses: { zap: 2 }, expect: ['zap'], env: { ZAP_FAIL_RISK: 'medium' },
    readJson: () => zapDoc([alert('Synthetic medium', 2, 2)])
  });
  assert.equal(r.exitCode, 1);
});

test('ZAP: false positives (confidence 0) never block', () => {
  const r = evaluate({
    statuses: { zap: 2 }, expect: ['zap'], env: {},
    readJson: () => zapDoc([alert('Synthetic false positive', 3, 0)])
  });
  assert.equal(r.exitCode, 0);
});

test('ZAP: min confidence high ignores a low-confidence high-risk alert', () => {
  const r = evaluate({
    statuses: { zap: 2 }, expect: ['zap'], env: { ZAP_MIN_CONFIDENCE: 'high' },
    readJson: () => zapDoc([alert('Synthetic', 3, 1)])
  });
  assert.equal(r.exitCode, 0);
});

test('ZAP: tool failure exit 3 -> execution failure', () => {
  const r = evaluate({ statuses: { zap: 3 }, expect: ['zap'], readJson: noJson });
  assert.equal(r.exitCode, 2);
});

test('ZAP: exit 0 but report missing -> execution failure (not a clean pass)', () => {
  const r = evaluate({ statuses: { zap: 0 }, expect: ['zap'], readJson: noJson });
  assert.equal(r.exitCode, 2);
});

test('count helpers de-duplicate Snyk findings and map SARIF levels', () => {
  const sca = countSnykSca({ vulnerabilities: [
    { id: 'A', packageName: 'x', version: '1', severity: 'high' },
    { id: 'A', packageName: 'x', version: '1', severity: 'high' },
    { id: 'B', packageName: 'y', version: '2', severity: 'low' }
  ] });
  assert.deepEqual(sca, { low: 1, medium: 0, high: 1, critical: 0 });
  const sarif = countSarif({ runs: [{ results: [{ level: 'error' }, { level: 'warning' }, { level: 'note' }] }] });
  assert.deepEqual(sarif, { low: 1, medium: 1, high: 1 });
});
