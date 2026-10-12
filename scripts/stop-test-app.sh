#!/usr/bin/env bash
# Stops the test app started by start-test-app.sh. Safe to run more than once.
set -uo pipefail

PID_FILE="${PID_FILE:-.app.pid}"

if [ -f "$PID_FILE" ]; then
  PID="$(cat "$PID_FILE")"
  if kill -0 "$PID" 2>/dev/null; then
    kill "$PID" 2>/dev/null || true
    echo "Stopped app (pid $PID)."
  else
    echo "App was not running."
  fi
  rm -f "$PID_FILE"
else
  echo "No pid file; nothing to stop."
fi
exit 0
