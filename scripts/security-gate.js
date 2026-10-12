#!/usr/bin/env node
'use strict';

/**
 * Security gate. Reads reports/scan-status.txt and scanner JSON, then decides:
 *
 *   exit 0  PASS               every expected scan ran and nothing met the failure threshold
 *   exit 1  POLICY FAILURE     a scan ran and found issues at/above the threshold
 *   exit 2  EXECUTION FAILURE  a scan did not run, could not authenticate, or produced no usable
 *                              output. This is NEVER treated as "no vulnerabilities".
 *
 * Findings below the threshold are informational: they are logged but do not block.
 *
 * Usage: node scripts/security-gate.js --expect snyk_sca,snyk_code --out reports/gate-summary-sast.json
 *        node scripts/security-gate.js --expect zap --out reports/gate-summary-dast.json
 *
 * Env: ZAP_FAIL_RISK (informational|low|medium|high, default high)
 *      ZAP_MIN_CONFIDENCE (low|medium|high, default low)
 *      SNYK_CODE_REQUIRED (true|false, default true). When false, a Snyk Code execution failure
 *      (e.g. Snyk Code not enabled for the org) is reported as SKIPPED instead of failing.
 *      REPORT_DIR (default reports)
 */

const fs = require('node:fs');
const path = require('node:path');

const ZAP_RISK = { informational: 0, low: 1, medium: 2, high: 3 };
const ZAP_CONFIDENCE = { low: 1, medium: 2, high: 3 };

function parseStatusFile(text) {
  const statuses = {};
  for (const line of String(text || '').split('\n')) {
    const match = /^([a-z_]+)=(\d+)\s*$/.exec(line.trim());
    if (match) statuses[match[1]] = Number.parseInt(match[2], 10);
  }
  return statuses;
}

function countSnykSca(json) {
  const counts = { low: 0, medium: 0, high: 0, critical: 0 };
  const docs = Array.isArray(json) ? json : [json];
  const seen = new Set();
  for (const doc of docs) {
    for (const v of (doc && doc.vulnerabilities) || []) {
      const key = v.id + '|' + (v.packageName || '') + '|' + (v.version || '');
      if (seen.has(key)) continue;
      seen.add(key);
      if (counts[v.severity] !== undefined) counts[v.severity] += 1;
    }
  }
  return counts;
}

function countSarif(json) {
  // Snyk Code SARIF levels: error -> high, warning -> medium, note -> low
  const counts = { low: 0, medium: 0, high: 0 };
  for (const run of (json && json.runs) || []) {
    for (const result of run.results || []) {
      if (result.level === 'error') counts.high += 1;
      else if (result.level === 'warning') counts.medium += 1;
      else counts.low += 1;
    }
  }
  return counts;
}

function zapAlerts(json) {
  const alerts = [];
  for (const site of (json && json.site) || []) {
    for (const a of site.alerts || []) {
      alerts.push({
        name: a.alert || a.name,
        risk: Number.parseInt(a.riskcode, 10),
        confidence: Number.parseInt(a.confidence, 10),
        instances: Number.parseInt(a.count, 10) || (a.instances || []).length || 1
      });
    }
  }
  return alerts;
}

function evaluate({ statuses, expect, env = {}, readJson }) {
  const failRisk = ZAP_RISK[(env.ZAP_FAIL_RISK || 'high').toLowerCase()];
  const minConf = ZAP_CONFIDENCE[(env.ZAP_MIN_CONFIDENCE || 'low').toLowerCase()];
  const codeRequired = String(env.SNYK_CODE_REQUIRED || 'true').toLowerCase() !== 'false';

  const result = { tools: {}, executionFailures: [], policyFailures: [], skipped: [], informational: [] };

  for (const tool of expect) {
    const status = statuses[tool];
    const entry = { exitCode: status === undefined ? null : status };
    result.tools[tool] = entry;

    if (status === undefined) {
      entry.outcome = 'execution-failure';
      result.executionFailures.push(tool + ': no exit code recorded (scan step did not run)');
      continue;
    }

    if (tool === 'snyk_sca' || tool === 'snyk_code') {
      if (status === 0) {
        entry.outcome = 'pass';
      } else if (status === 1) {
        entry.outcome = 'policy-failure';
        result.policyFailures.push(tool + ': findings at or above the severity threshold (snyk exit 1)');
      } else if (tool === 'snyk_code' && !codeRequired) {
        entry.outcome = 'skipped';
        result.skipped.push('snyk_code: execution failure tolerated because SNYK_CODE_REQUIRED=false (exit ' + status + ')');
      } else {
        entry.outcome = 'execution-failure';
        result.executionFailures.push(tool + ': snyk exited with ' + status + ' (auth, entitlement, or tool error)');
      }
      // Informational counts, best effort.
      try {
        if (tool === 'snyk_sca') {
          const json = readJson('snyk-sca.json');
          if (json) entry.counts = countSnykSca(json);
        } else {
          const json = readJson('snyk-code.sarif');
          if (json) entry.counts = countSarif(json);
        }
      } catch (e) {
        result.informational.push(tool + ': could not parse report for counts (' + e.message + ')');
      }
      continue;
    }

    if (tool === 'zap') {
      if (![0, 1, 2].includes(status)) {
        entry.outcome = 'execution-failure';
        result.executionFailures.push('zap: exit code ' + status + ' (tool failure, unreachable target, or refused target)');
        continue;
      }
      let json;
      try {
        json = readJson('zap-baseline.json');
      } catch (e) {
        json = null;
      }
      if (!json) {
        entry.outcome = 'execution-failure';
        result.executionFailures.push('zap: exit code ' + status + ' but zap-baseline.json is missing or invalid');
        continue;
      }
      const alerts = zapAlerts(json);
      const blocking = alerts.filter((a) => a.risk >= failRisk && a.confidence >= minConf);
      entry.alertCount = alerts.length;
      entry.blockingAlerts = blocking.map((a) => a.name);
      if (blocking.length > 0) {
        entry.outcome = 'policy-failure';
        result.policyFailures.push('zap: ' + blocking.length + ' alert(s) at or above risk threshold: ' + entry.blockingAlerts.join('; '));
      } else {
        entry.outcome = 'pass';
        const below = alerts.length;
        if (below > 0) result.informational.push('zap: ' + below + ' alert(s) below the failure threshold (informational)');
      }
      continue;
    }

    entry.outcome = 'execution-failure';
    result.executionFailures.push(tool + ': unknown tool name passed to --expect');
  }

  if (result.executionFailures.length > 0) {
    result.outcome = 'execution-failure';
    result.exitCode = 2;
  } else if (result.policyFailures.length > 0) {
    result.outcome = 'policy-failure';
    result.exitCode = 1;
  } else {
    result.outcome = 'pass';
    result.exitCode = 0;
  }
  return result;
}

function parseArgs(argv) {
  const args = { expect: [], out: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--expect') args.expect = String(argv[++i] || '').split(',').filter(Boolean);
    else if (argv[i] === '--out') args.out = argv[++i];
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const reportDir = process.env.REPORT_DIR || 'reports';
  if (args.expect.length === 0) {
    console.error('Usage: security-gate.js --expect <tool[,tool]> [--out file]');
    process.exit(2);
  }

  const statusPath = path.join(reportDir, 'scan-status.txt');
  const statuses = fs.existsSync(statusPath) ? parseStatusFile(fs.readFileSync(statusPath, 'utf8')) : {};
  const readJson = (name) => {
    const p = path.join(reportDir, name);
    return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
  };

  const result = evaluate({ statuses, expect: args.expect, env: process.env, readJson });

  console.log('=== SECURITY GATE ===');
  console.log('Outcome: ' + result.outcome.toUpperCase() + ' (exit ' + result.exitCode + ')');
  for (const [tool, entry] of Object.entries(result.tools)) {
    console.log(' - ' + tool + ': ' + entry.outcome + ' (exit code ' + entry.exitCode + ')' + (entry.counts ? ' counts=' + JSON.stringify(entry.counts) : ''));
  }
  for (const m of result.executionFailures) console.log('EXECUTION FAILURE: ' + m);
  for (const m of result.policyFailures) console.log('POLICY FAILURE: ' + m);
  for (const m of result.skipped) console.log('SKIPPED: ' + m);
  for (const m of result.informational) console.log('INFO: ' + m);

  if (args.out) {
    fs.mkdirSync(path.dirname(args.out), { recursive: true });
    fs.writeFileSync(args.out, JSON.stringify(result, null, 2) + '\n');
  }
  process.exit(result.exitCode);
}

if (require.main === module) main();

module.exports = { parseStatusFile, evaluate, countSnykSca, countSarif, zapAlerts };
