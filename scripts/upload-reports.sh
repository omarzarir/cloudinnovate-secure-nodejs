#!/usr/bin/env bash
# Uploads report files to the private S3 reports bucket under a unique per-build prefix:
#   s3://$REPORT_BUCKET/reports/<category>/<BUILD_ID>/<file>
#
# Usage: upload-reports.sh <category> <file-or-glob> [<file-or-glob> ...]
#   category: snyk | zap | test-results
#
# Designed to run in a buildspec `finally:` block so reports survive a failed security gate.
# Limits: it cannot run if the build never reaches the phase (install-phase failure, timeout,
# out-of-memory kill, or a cancelled build).
#
# Env: REPORT_BUCKET (required in CodeBuild). BUILD_ID is derived from CODEBUILD_BUILD_ID.
set -uo pipefail

if [ "$#" -lt 2 ]; then
  echo "Usage: $0 <category> <file-or-glob>..." >&2
  exit 64
fi

CATEGORY="$1"; shift

if [ -z "${REPORT_BUCKET:-}" ]; then
  if [ -n "${CODEBUILD_BUILD_ID:-}" ]; then
    echo "ERROR: REPORT_BUCKET is not set in CodeBuild; reports cannot be preserved." >&2
    exit 1
  fi
  echo "REPORT_BUCKET not set (local run): skipping upload."
  exit 0
fi

# CODEBUILD_BUILD_ID looks like "project:uuid". Replace ':' to keep S3 keys tidy.
RAW_ID="${CODEBUILD_BUILD_ID:-local-$(date -u +%Y%m%dT%H%M%SZ)}"
BUILD_ID="${RAW_ID//:/_}"
PREFIX="reports/${CATEGORY}/${BUILD_ID}"

uploaded=0
for pattern in "$@"; do
  # shellcheck disable=SC2086
  for f in $pattern; do
    [ -f "$f" ] || continue
    aws s3 cp "$f" "s3://${REPORT_BUCKET}/${PREFIX}/$(basename "$f")" --sse AES256 --only-show-errors || exit 1
    uploaded=$((uploaded + 1))
  done
done

echo "Uploaded $uploaded file(s) to s3://${REPORT_BUCKET}/${PREFIX}/"
if [ "$uploaded" -eq 0 ]; then
  echo "WARNING: no report files matched; check paths and earlier phases." >&2
fi
exit 0
