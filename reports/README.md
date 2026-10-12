# reports/

Scan and test outputs are written here during a pipeline run, then uploaded to S3 by `scripts/upload-reports.sh`.
Files in this folder are git-ignored on purpose: reports can contain package names, file paths and URLs, so they
belong in the private S3 bucket, not in the repository.

Expected files after a full run:

| File | Produced by |
|------|-------------|
| `test-results.xml` | `npm run test:ci` |
| `snyk-sca.json`, `snyk-sca.html` | `snyk test` + `snyk-to-html` |
| `snyk-code.sarif`, `snyk-code.json` | `snyk code test` |
| `zap-baseline.json`, `zap-baseline.html`, `zap-baseline.md` | ZAP baseline scan |
| `gate-summary.json` | `scripts/security-gate.js` |
| `scan-status.txt` | scan wrapper scripts (exit codes per tool) |
