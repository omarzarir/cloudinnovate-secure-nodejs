# Security validation: failing gate, remediation, successful rerun

Goal: show, with real runs in your own account, that the pipeline passes a clean build, **blocks** an insecure one,
**preserves** the report, and passes again after a genuine fix. Use a disposable branch and your own isolated
pipeline. Never add the fixtures to `main`.

Nothing in this document is a result. Do not write "Snyk found X" in your report until your own scan has printed it.

## Phase A: baseline (clean build)

1. On `main`, let the pipeline run (or start it). Record the execution ID.
2. Expected: Build-Test, SCA-SAST and DAST succeed (or report real findings you then handle). Approve and release if you want to show it.
3. Capture S11 and S14. Keep this build ID as your "before" reference.

## Phase B: introduce the controlled fixtures (disposable branch)

```bash
git checkout -b demo/failing-gate
bash scripts/demo-failing-gate.sh      # refuses to run outside demo/*; commits locally, does not push
```

The script adds (a) a deliberately old `lodash` version for SCA and (b) `security/fixtures/insecure-xss-route.js.txt`
copied to `src/routes/demo-insecure.js` for SAST (never imported by the app). See `security/fixtures/README.md`.

Check locally first so you see what the scanner says before the pipeline does:

```bash
bash scripts/run-snyk-scans.sh
node scripts/security-gate.js --expect snyk_sca,snyk_code
echo "gate exit: $?"          # 1 means a policy failure; 2 means the scan itself failed
```

Record exactly what Snyk reports (package, version, severity, title; or that Snyk Code is unavailable). Whether the
fixture trips your threshold depends on Snyk's current database and your plan. If nothing is flagged at `high`,
lower the threshold for the demo (`SNYK_SEVERITY_THRESHOLD=medium`, or `low`) and say so in the report.

## Phase C: run it through the pipeline in isolation

Point a **separate** disposable pipeline (or temporarily change `BranchName` on a copy) at `demo/failing-gate`. Do not
change the branch of your real pipeline and forget to switch it back.

```bash
git push -u origin demo/failing-gate
```

Expected: the `Security-SCA-SAST` stage fails with `POLICY FAILURE`; later stages (DAST, Approval, Release) do not run.
Capture **S12** (failed stage plus the gate lines in the log).

## Phase D: confirm the report was preserved

```bash
aws s3 ls "s3://$REPORT_BUCKET/reports/snyk/" --recursive | tail
```

The failed build's `snyk-sca.json/html`, `scan-status.txt` and `gate-summary-sast.json` should be present because they are
uploaded from the buildspec `finally:` block. Capture S14/S15. Limitation: if a build never reaches that phase (install
failure, timeout, OOM, cancel) nothing can be uploaded; the CloudWatch log is then your evidence.

## Phase E: remediate (fix, do not suppress)

```bash
bash scripts/demo-remediate.sh        # removes the vulnerable dependency and the insecure route
npm test && bash scripts/run-snyk-scans.sh && node scripts/security-gate.js --expect snyk_sca,snyk_code
git push
```

In real work you would normally *upgrade* to the fixed version that `snyk test` recommends, or change the code to fix the
flaw (for XSS: do not write raw input into HTML; encode it or use a templating layer that escapes by default).

**Fix vs suppress.** Fixing removes the vulnerability. Suppressing (a `.snyk` ignore or ZAP `IGNORE`) only hides the
alert; the flaw remains. Suppression is acceptable only for confirmed false positives or consciously accepted risk, with a
written reason, an owner and an expiry date, so it comes back for review. Lowering the severity threshold just to get a
green build is suppression in disguise.

## Phase F: rerun and verify

Rerun the pipeline on the demo branch (or merge the clean state through a normal PR to `main`). Expected: all security
stages succeed and the gate prints `PASS`. Capture **S17** showing the failed and the later passing execution together.

## Phase G: clean up

```bash
git checkout main
git branch -D demo/failing-gate
git push origin --delete demo/failing-gate
```

Delete the disposable pipeline if you created one, and note in the report that the fixtures were isolated and never merged.
