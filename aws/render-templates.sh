#!/usr/bin/env bash
# Fills the <PLACEHOLDERS> in aws/policies, aws/codebuild and aws/pipeline with YOUR values and
# writes the result to aws/rendered/ (git-ignored). Nothing account-specific is ever committed.
#
# Required env vars:
#   ACCOUNT_ID        12-digit AWS account id
#   AWS_REGION        e.g. us-east-2
#   REPORT_BUCKET     private reports bucket name
#   ARTIFACT_BUCKET   CodePipeline artifact bucket name
#   CONNECTION_ARN    ARN of your AVAILABLE GitHub connection
#   GITHUB_OWNER      your GitHub user or organisation
set -euo pipefail

cd "$(dirname "$0")"

for v in ACCOUNT_ID AWS_REGION REPORT_BUCKET ARTIFACT_BUCKET CONNECTION_ARN GITHUB_OWNER; do
  if [ -z "${!v:-}" ]; then echo "Missing required env var: $v" >&2; exit 1; fi
done

rm -rf rendered
mkdir -p rendered

for src in policies/*.json codebuild/*.json pipeline/*.json; do
  out="rendered/$(basename "$src")"
  sed \
    -e "s|<ACCOUNT_ID>|${ACCOUNT_ID}|g" \
    -e "s|<REGION>|${AWS_REGION}|g" \
    -e "s|<REPORT_BUCKET>|${REPORT_BUCKET}|g" \
    -e "s|<ARTIFACT_BUCKET>|${ARTIFACT_BUCKET}|g" \
    -e "s|<CONNECTION_ARN>|${CONNECTION_ARN}|g" \
    -e "s|<GITHUB_OWNER>|${GITHUB_OWNER}|g" \
    "$src" > "$out"
  if grep -q '<[A-Z_]*>' "$out"; then
    echo "Unreplaced placeholder left in $out:" >&2
    grep -n '<[A-Z_]*>' "$out" >&2
    exit 1
  fi
  python3 -c "import json,sys; json.load(open('$out'))" || { echo "Invalid JSON: $out" >&2; exit 1; }
done

echo "Rendered $(ls rendered | wc -l) files into aws/rendered/"
