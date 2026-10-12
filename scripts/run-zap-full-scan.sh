#!/usr/bin/env bash
# OPTIONAL: ZAP full (active) scan. Active scanning sends attack payloads.
# Run ONLY against your own isolated local test instance. Never against production,
# shared, or third-party systems. Not used by the CodePipeline stages by default.
#
# Usage:  bash scripts/start-test-app.sh && bash scripts/run-zap-full-scan.sh && bash scripts/stop-test-app.sh
set -uo pipefail

REPORT_DIR="${REPORT_DIR:-reports}"
TARGET_URL="${TARGET_URL:-http://127.0.0.1:3000}"
ZAP_IMAGE="${ZAP_IMAGE:-ghcr.io/zaproxy/zaproxy:stable}"
FULL_SCAN_MINUTES="${ZAP_FULL_SCAN_MINUTES:-5}"
mkdir -p "$REPORT_DIR"

case "$TARGET_URL" in
  http://127.0.0.1:*|http://localhost:*) ;;
  *) echo "REFUSING to actively scan '$TARGET_URL'. Local test app only." >&2; exit 3 ;;
esac

chmod a+rwx "$REPORT_DIR"
docker run --rm --network host \
  -v "$(pwd)/$REPORT_DIR:/zap/wrk:rw" \
  -t "$ZAP_IMAGE" zap-full-scan.py \
  -t "$TARGET_URL" \
  -m "$FULL_SCAN_MINUTES" \
  -J zap-full.json -r zap-full.html -w zap-full.md -I
echo "ZAP full scan finished with exit code $?. Reports in $REPORT_DIR/zap-full.*"
