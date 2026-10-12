# Findings and remediation

This file starts **empty on purpose**. I did not run Snyk or ZAP against this project (no Snyk token or Docker daemon
was available where the code was built), so there are no real findings to list. Fill the register below only with what
your own scans printed.

## Findings register (fill in from your real reports)

| # | Date | Tool | Finding (as reported) | Severity / confidence | Location | True positive? | Decision | Fix commit / reason + expiry |
|---|---|---|---|---|---|---|---|---|
| 1 | | | | | | | | |

Decision values: **Fix**, **Accept** (reason, owner, expiry), **False positive** (evidence).

## How to read ZAP alerts

- **Risk:** Informational, Low, Medium, High (impact if exploited).
- **Confidence:** Low, Medium, High, plus False Positive and User Confirmed (how sure ZAP is). Triage high risk with high
  confidence first; verify low-confidence ones by hand before fixing or ignoring.
- The gate fails on `ZAP_FAIL_RISK` and `ZAP_MIN_CONFIDENCE` (defaults: risk high, confidence at least low).
  Alerts with confidence "False Positive" never block.

## Representative remediation patterns (examples, not results)

These are typical web-app findings that DAST/SAST tools can raise and how this codebase approaches them. Whether any of
them appears in your reports is for the scanners to say.

| Typical finding | Fix pattern | Where in this repo |
|---|---|---|
| Missing/weak Content-Security-Policy | set a strict CSP; avoid inline scripts/styles | `src/app.js` (helmet CSP), `src/public/` uses external JS/CSS only |
| Missing `X-Content-Type-Options`, clickjacking protection, HSTS | use `helmet` defaults, tighten per need | `src/app.js` |
| Server technology disclosure (`X-Powered-By`) | `app.disable('x-powered-by')` | `src/app.js` |
| Cacheable sensitive API responses | `Cache-Control: no-store` on `/api` | `src/app.js` |
| Reflected XSS (SAST/DAST) | never concatenate user input into HTML; encode output; render with `textContent` | `src/public/app.js`; insecure variant only in `security/fixtures/` |
| Verbose error pages / stack traces | generic JSON errors, log details server-side | `src/middleware/errorHandler.js` |
| Mass assignment / unvalidated input | allow-list fields, validate types and lengths | `src/middleware/validate.js` |
| Vulnerable dependency | upgrade to fixed version, re-lock, retest | `package.json`, `package-lock.json` |

## Suppression rules

- `.snyk`: `ignore` entry with `reason` and `expires`.
- `security/zap/zap-baseline.conf`: `IGNORE` line with a comment containing reason and review date.
- Review all suppressions on their expiry dates; remove them once the underlying issue is fixed.
