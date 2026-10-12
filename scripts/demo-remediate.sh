#!/usr/bin/env bash
# Remediates the demo fixtures by REMOVING them (fixing the root cause), not by suppressing alerts.
# In a real project you would instead upgrade to the fixed version Snyk recommends.
set -euo pipefail

BRANCH="$(git rev-parse --abbrev-ref HEAD)"
case "$BRANCH" in
  demo/*) ;;
  *) echo "Refusing to run on branch '$BRANCH'. Use the demo/* branch." >&2; exit 1 ;;
esac

npm uninstall lodash
git rm -f src/routes/demo-insecure.js
git add package.json package-lock.json
git commit -m "demo: remediate fixtures by removing vulnerable dependency and insecure route"

echo "Remediation committed. Push the branch and rerun the pipeline; the gate should now pass."
echo "Alternative for SCA in real work: upgrade to the fixed version shown by 'snyk test' instead of removing."
