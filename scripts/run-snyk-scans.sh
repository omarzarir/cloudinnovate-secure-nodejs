#!/usr/bin/env bash
# Runs Snyk Open Source (SCA) and Snyk Code (SAST) and records each tool's exit code.
#
# This wrapper NEVER fails the build itself. It writes reports/scan-status.txt and lets
# scripts/security-gate.js decide, so that:
#   exit 0 -> clean               (gate: pass)
#   exit 1 -> findings >= threshold (gate: policy failure)
#   exit 2/3 -> tool/auth failure  (gate: execution failure, never "clean")
#
# Required env: SNYK_TOKEN  (from AWS Secrets Manager in CodeBuild; `snyk auth` locally)
# Optional env: SNYK_SEVERITY_THRESHOLD (low|medium|high|critical, default high)
set -uo pipefail

REPORT_DIR="${REPORT_DIR:-reports}"
STATUS_FILE="$REPORT_DIR/scan-status.txt"
THRESHOLD="${SNYK_SEVERITY_THRESHOLD:-high}"
mkdir -p "$REPORT_DIR"

# Snyk Code does not use the "critical" level.
CODE_THRESHOLD="$THRESHOLD"
if [ "$CODE_THRESHOLD" = "critical" ]; then CODE_THRESHOLD="high"; fi

record() { echo "$1=$2" >> "$STATUS_FILE"; }

if ! command -v snyk >/dev/null 2>&1; then
  echo "ERROR: snyk CLI not found. Install with: npm install -g snyk" >&2
  record snyk_sca 2; record snyk_code 2
  exit 0
fi

# Do not echo the token. We only check that it is non-empty.
if [ -z "${SNYK_TOKEN:-}" ]; then
  echo "ERROR: SNYK_TOKEN is not set. Snyk scans cannot authenticate." >&2
  record snyk_sca 2; record snyk_code 2
  exit 0
fi

echo "=== Snyk Open Source (SCA): snyk test (threshold: $THRESHOLD) ==="
snyk test \
  --severity-threshold="$THRESHOLD" \
  --json-file-output="$REPORT_DIR/snyk-sca.json" 2>&1 | tee "$REPORT_DIR/snyk-sca.txt"
record snyk_sca "${PIPESTATUS[0]}"

# --html-file-output is a preview flag not present in released CLIs, so build the HTML
# report from the JSON with snyk-to-html. Best effort only: it never affects the gate.
if [ -s "$REPORT_DIR/snyk-sca.json" ]; then
  npx --yes snyk-to-html -i "$REPORT_DIR/snyk-sca.json" -o "$REPORT_DIR/snyk-sca.html" >/dev/null 2>&1 \
    || echo "NOTE: HTML report not generated (snyk-to-html unavailable); JSON and text reports are kept."
fi

echo "=== Snyk Code (SAST): snyk code test (threshold: $CODE_THRESHOLD) ==="
snyk code test \
  --severity-threshold="$CODE_THRESHOLD" \
  --sarif-file-output="$REPORT_DIR/snyk-code.sarif" \
  --json-file-output="$REPORT_DIR/snyk-code.json" 2>&1 | tee "$REPORT_DIR/snyk-code.txt"
record snyk_code "${PIPESTATUS[0]}"

echo "Recorded exit codes:"
cat "$STATUS_FILE"
exit 0
