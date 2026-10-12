#!/usr/bin/env bash
# Local end-to-end security run (same scripts the pipeline uses):
#   tests -> Snyk SCA/SAST -> gate -> start app -> ZAP baseline -> stop app -> gate
#
# Prerequisites: Node 22, `npm ci` done, `snyk auth` (or SNYK_TOKEN exported), Docker running.
# Use SKIP_ZAP=true to skip the DAST part. Only the local test app is ever scanned.
set -uo pipefail

REPORT_DIR="${REPORT_DIR:-reports}"
mkdir -p "$REPORT_DIR"
rm -f "$REPORT_DIR/scan-status.txt"

echo "### 1/4 tests"
npm run test:ci || { echo "Tests failed; stopping."; exit 1; }

echo "### 2/4 Snyk SCA + SAST"
bash scripts/run-snyk-scans.sh
node scripts/security-gate.js --expect snyk_sca,snyk_code --out "$REPORT_DIR/gate-summary-sast.json"
SAST_RC=$?

DAST_RC=0
if [ "${SKIP_ZAP:-false}" != "true" ]; then
  echo "### 3/4 ZAP baseline (local test app)"
  bash scripts/start-test-app.sh || exit 2
  bash scripts/run-zap-baseline.sh
  bash scripts/stop-test-app.sh
  node scripts/security-gate.js --expect zap --out "$REPORT_DIR/gate-summary-dast.json"
  DAST_RC=$?
fi

echo "### 4/4 upload (skipped automatically when REPORT_BUCKET is unset)"
bash scripts/upload-reports.sh snyk "$REPORT_DIR/snyk-*" "$REPORT_DIR/scan-status.txt" "$REPORT_DIR/gate-summary-sast.json"
bash scripts/upload-reports.sh zap "$REPORT_DIR/zap-baseline.*" "$REPORT_DIR/gate-summary-dast.json"

echo "SAST gate exit: $SAST_RC | DAST gate exit: $DAST_RC"
[ "$SAST_RC" -ge "$DAST_RC" ] && exit "$SAST_RC" || exit "$DAST_RC"
