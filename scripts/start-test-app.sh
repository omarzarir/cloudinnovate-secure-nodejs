#!/usr/bin/env bash
# Starts the app on loopback only and waits until /health responds.
# The app is never exposed publicly: HOST=127.0.0.1.
set -euo pipefail

REPORT_DIR="${REPORT_DIR:-reports}"
PORT="${PORT:-3000}"
PID_FILE="${PID_FILE:-.app.pid}"
mkdir -p "$REPORT_DIR"

if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  echo "App already running (pid $(cat "$PID_FILE"))."
  exit 0
fi

HOST=127.0.0.1 PORT="$PORT" NODE_ENV=production LOG_LEVEL=info \
  node src/server.js > "$REPORT_DIR/app.log" 2>&1 &
echo $! > "$PID_FILE"

for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:$PORT/health" > /dev/null 2>&1; then
    echo "App is healthy on http://127.0.0.1:$PORT (pid $(cat "$PID_FILE"))."
    exit 0
  fi
  sleep 1
done

echo "ERROR: app did not become healthy within 30s. Last log lines:" >&2
tail -n 20 "$REPORT_DIR/app.log" >&2 || true
exit 1
