#!/usr/bin/env bash
# Prepares a DISPOSABLE branch that should trip the security gate.
# It edits files in your working tree and commits them locally. It does not push.
#
# Usage:
#   git checkout -b demo/failing-gate
#   bash scripts/demo-failing-gate.sh
#   git push -u origin demo/failing-gate      # then run/point a pipeline at this branch
set -euo pipefail

BRANCH="$(git rev-parse --abbrev-ref HEAD)"
case "$BRANCH" in
  demo/*) ;;
  *) echo "Refusing to run on branch '$BRANCH'. Create a demo/* branch first." >&2; exit 1 ;;
esac

if [ -n "$(git status --porcelain)" ]; then
  echo "Working tree is not clean. Commit or stash your changes first." >&2
  exit 1
fi

# 1) SCA fixture: a deliberately old dependency version.
npm install lodash@4.17.15 --save-exact

# 2) SAST fixture: an insecure route that is never imported by the app.
cp security/fixtures/insecure-xss-route.js.txt src/routes/demo-insecure.js

git add package.json package-lock.json src/routes/demo-insecure.js
git commit -m "demo: add deliberately insecure fixtures (DO NOT MERGE)"

echo
echo "Fixtures committed on $BRANCH. Push this branch only to your isolated demo pipeline."
echo "Check locally first:  bash scripts/run-snyk-scans.sh && node scripts/security-gate.js --expect snyk_sca,snyk_code"
