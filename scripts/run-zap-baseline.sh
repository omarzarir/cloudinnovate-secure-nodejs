#!/usr/bin/env bash
# OWASP ZAP baseline scan (passive scan + short spider) against the LOCAL test app only.
#
# A baseline scan is a lower-impact check. It is NOT a penetration test and cannot prove the
# absence of vulnerabilities.
#
# Networking: the container uses --network host (Linux), so 127.0.0.1:3000 inside the container
# is the same loopback the app listens on. On Docker Desktop (macOS/Windows) host networking
# behaves differently; use TARGET_URL=http://host.docker.internal:3000 and start the app with
# HOST=0.0.0.0 for local experiments only.
#
# Env: TARGET_URL (default http://127.0.0.1:3000), ZAP_IMAGE, ZAP_SPIDER_MINUTES (default 1)
set -uo pipefail

REPORT_DIR="${REPORT_DIR:-reports}"
STATUS_FILE="$REPORT_DIR/scan-status.txt"
TARGET_URL="${TARGET_URL:-http://127.0.0.1:3000}"
ZAP_IMAGE="${ZAP_IMAGE:-ghcr.io/zaproxy/zaproxy:stable}"
SPIDER_MINUTES="${ZAP_SPIDER_MINUTES:-1}"
mkdir -p "$REPORT_DIR"

# Safety guard: refuse anything that is not the isolated local test instance.
case "$TARGET_URL" in
  http://127.0.0.1:*|http://localhost:*|http://host.docker.internal:*) ;;
  *)
    echo "REFUSING to scan '$TARGET_URL'. Only the local test app may be scanned." >&2
    echo "zap=3" >> "$STATUS_FILE"
    exit 0
    ;;
esac

if ! command -v docker >/dev/null 2>&1 || ! docker info >/dev/null 2>&1; then
  echo "ERROR: Docker is not available. In CodeBuild enable Privileged mode on the project." >&2
  echo "zap=3" >> "$STATUS_FILE"
  exit 0
fi

# The ZAP container runs as a non-root user and must be able to write into the mounted folder.
chmod a+rwx "$REPORT_DIR"
cp security/zap/zap-baseline.conf "$REPORT_DIR/zap-baseline.conf"

echo "=== ZAP baseline scan: $TARGET_URL (image: $ZAP_IMAGE) ==="
docker run --rm --network host \
  -v "$(pwd)/$REPORT_DIR:/zap/wrk:rw" \
  -t "$ZAP_IMAGE" zap-baseline.py \
  -t "$TARGET_URL" \
  -c zap-baseline.conf \
  -m "$SPIDER_MINUTES" \
  -J zap-baseline.json \
  -r zap-baseline.html \
  -w zap-baseline.md \
  -I 2>&1 | tee "$REPORT_DIR/zap-baseline.txt"
CODE="${PIPESTATUS[0]}"

echo "zap=$CODE" >> "$STATUS_FILE"
echo "ZAP exit code: $CODE (0=ok, 1=FAIL rule, 2=WARN, 3=tool failure)"
exit 0
