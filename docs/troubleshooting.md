# Troubleshooting

Always read the actual log before applying a fix. Useful commands:

```bash
aws logs tail /aws/codebuild/<project-name> --since 1h                  # recent build log
aws codepipeline get-pipeline-state --name cloudinnovate-secure-nodejs  # which action failed
aws codebuild batch-get-builds --ids <build-id> --query 'builds[0].phases'   # which phase failed
```

Each entry: **Symptom / Likely cause / Diagnose / Fix / Verify.**

## 1. GitHub connection failures
- **Symptom:** Source action fails, or the connection shows `PENDING`; error mentions the connection is not available.
- **Cause:** a connection created from the CLI stays `PENDING` until the console handshake is completed; or the GitHub App cannot see the repo; or you are not the GitHub owner.
- **Diagnose:** `aws codestar-connections get-connection --connection-arn $CONNECTION_ARN --query Connection.ConnectionStatus`
- **Fix:** complete the pending-connection handshake in the console (install/authorise *AWS Connector for GitHub*, grant the repo). For organisation repos, an organisation owner must approve the app.
- **Verify:** status is `AVAILABLE`; release the change and the Source action succeeds.

## 2. Missing source artifacts / "no matching artifact paths found"
- **Symptom:** a CodeBuild action fails at `DOWNLOAD_SOURCE`, or at `UPLOAD_ARTIFACTS` with "no matching artifact paths".
- **Cause:** wrong input artifact name in the pipeline, buildspec `artifacts.files` globs match nothing, or the source stage failed.
- **Diagnose:** pipeline definition (`aws codepipeline get-pipeline`); build log phase list; check the files exist at the glob in an earlier log line (`ls -l reports`).
- **Fix:** make `inputArtifacts` equal `SourceArtifact`; fix the globs so they match what the scripts write into `reports/`.
- **Verify:** rerun; `UPLOAD_ARTIFACTS` shows `SUCCEEDED`.

## 3. CodeBuild permission errors
- **Symptom:** `AccessDenied`, `not authorized to perform logs:CreateLogStream`, `secretsmanager:GetSecretValue`, or S3 errors.
- **Cause:** the project's service role lacks the specific action/resource.
- **Diagnose:** the error names the action and ARN; confirm the project uses the intended role: `aws codebuild batch-get-projects --names <p> --query 'projects[0].serviceRole'`.
- **Fix:** add only that action on that resource to that role's inline policy (templates in `aws/policies/`); do not widen to `*`.
- **Verify:** rerun the build; the error is gone.

## 4. npm installation and test failures
- **Symptom:** `npm ci` fails ("package.json and package-lock.json are not in sync" / engine errors) or tests fail.
- **Cause:** lockfile out of date; Node older than 22 (glob test patterns, `engines`); a real test failure.
- **Diagnose:** `node -v` in the log (`install` phase); the failing test name in the spec output.
- **Fix:** run `npm install` locally, commit the updated `package-lock.json`; ensure `runtime-versions: nodejs: 22`; fix the failing test or code.
- **Verify:** `npm ci && npm test` passes locally and in CodeBuild.

## 5. Missing Snyk authentication
- **Symptom:** `ERROR: SNYK_TOKEN is not set` in the log; gate prints `EXECUTION FAILURE ... exited with 2`.
- **Cause:** secret name/key mismatch, secret in another Region, role cannot read it, or the variable is empty.
- **Diagnose:** `aws secretsmanager describe-secret --secret-id cloudinnovate/snyk-token` (same Region as the build); check the buildspec line `SNYK_TOKEN: "cloudinnovate/snyk-token:SNYK_TOKEN"`, and that the JSON key inside the secret is exactly `SNYK_TOKEN`. Do **not** print the value.
- **Fix:** correct the name/key/Region; ensure the SAST role has `GetSecretValue` on `...:secret:cloudinnovate/snyk-token-??????`. If the token was revoked, rotate it (see `docs/iam-and-secrets.md`).
- **Verify:** SAST stage log shows the Snyk banner, not the error.

## 6. Unsupported Snyk commands or unavailable features
- **Symptom:** `snyk code test` exits `2` with a message that Snyk Code is not enabled/entitled; or `--html-file-output` is rejected as unknown.
- **Cause:** Snyk Code is not enabled for the org or plan limit reached; Snyk CLI too old for `--html-file-output` (needs 1.1308.0+).
- **Diagnose:** the message printed by the CLI; `snyk --version` in the install phase; Snyk > Settings.
- **Fix:** enable Snyk Code, upgrade the plan, or set `SNYK_CODE_REQUIRED=false` (reported as `SKIPPED`, and you must document it); install a newer CLI (`SNYK_VERSION=latest`).
- **Verify:** `scan-status.txt` shows `snyk_code=0` or `1` (a real scan result) rather than `2`.

## 7. ZAP cannot reach the application
- **Symptom:** ZAP log shows connection refused/`Failed to attempt to access target`; `zap=3` or the gate says the report is missing.
- **Cause:** the app is not running or not healthy; wrong `TARGET_URL`; container not on the host network.
- **Diagnose:** `reports/app.log`; `curl -fsS http://127.0.0.1:3000/health` in the build before ZAP; confirm `--network host` in `run-zap-baseline.sh`.
- **Fix:** keep `start-test-app.sh` before the scan; use `http://127.0.0.1:3000`; do not change `HOST` away from loopback in CodeBuild.
- **Verify:** ZAP log lists URLs spidered; `zap-baseline.json` exists.

## 8. Docker networking and daemon issues
- **Symptom:** `Cannot connect to the Docker daemon` or the install phase prints "Docker daemon unavailable".
- **Cause:** the DAST CodeBuild project is not in privileged mode (or you run Docker Desktop with host networking differences locally).
- **Diagnose:** project environment `privilegedMode`; `docker info` output in the install phase.
- **Fix:** enable Privileged on `cloudinnovate-sec-dast` (`aws codebuild update-project --name cloudinnovate-sec-dast --environment ...` or console > Edit > Environment > Privileged). Locally on macOS/Windows use `host.docker.internal` as described in the guide.
- **Verify:** `docker info` succeeds in the build log and the ZAP image pulls.

## 9. Missing scan reports
- **Symptom:** S3 has no objects for a build, or fewer files than expected.
- **Cause:** build failed in the `install` phase (the `finally:` block belongs to `build`, so uploads never run); timeout, out-of-memory or cancelled build; `REPORT_BUCKET` unset; role lacks `s3:PutObject` on the prefix.
- **Diagnose:** build phase table; CloudWatch log for `upload-reports.sh` lines ("Uploaded N file(s)" or the warnings); `aws s3 ls s3://$REPORT_BUCKET/reports/ --recursive`.
- **Fix:** fix the install failure first; set `REPORT_BUCKET` on the project; correct the IAM prefix. The CloudWatch log is the fallback evidence when a build dies before uploading. This is a real limitation: nothing in a build can upload after the build is killed.
- **Verify:** objects appear under `reports/<tool>/<build-id>/`.

## 10. S3 AccessDenied
- **Symptom:** `AccessDenied` on `PutObject` (build) or `ListBucket`/`GetObject` (you, from the CLI).
- **Cause:** role policy prefix mismatch; Block Public Access / bucket policy (the TLS-only deny blocks non-HTTPS); your own user lacks read permission (the bucket is private by design).
- **Diagnose:** the failing key in the error vs `reports/snyk|zap|test-results/*` in the role policy; `aws s3api get-bucket-policy --bucket $REPORT_BUCKET`.
- **Fix:** align prefixes; give *your* user/role read access to the reports bucket (identity policy), never make the bucket public.
- **Verify:** `aws s3 ls s3://$REPORT_BUCKET/reports/` works for you.

## 11. CodePipeline stage failures
- **Symptom:** a stage shows `Failed`.
- **Cause:** CodeBuild build failed (gate exit 1 or 2, or an infrastructure error), or the pipeline role cannot start the project.
- **Diagnose:** `get-pipeline-state` summary and the *Details* link to the build; the gate summary lines in the log.
- **Fix:** policy failure -> remediate; execution failure -> fix auth/Docker/etc.; `codebuild:StartBuild` denied -> check the project ARN list in `codepipeline-policy.json`.
- **Verify:** rerun (push a fix or use **Retry** on the failed stage).

## 12. Incorrect buildspec paths
- **Symptom:** the build fails in `DOWNLOAD_SOURCE`/`YAML_FILE_ERROR` with a message that the buildspec file does not exist (for example `buildspecs/sca-sast.yml`).
- **Cause:** project `source.buildspec` does not match the repo path, or the file was not committed.
- **Diagnose:** `aws codebuild batch-get-projects --names <p> --query 'projects[0].source.buildspec'` vs `git ls-files | grep buildspec`.
- **Fix:** correct the path in the project (`aws codebuild update-project`) or commit the file.
- **Verify:** the `DOWNLOAD_SOURCE` and `INSTALL` phases start.

## 13. Security gate blocks the pipeline
- **Symptom:** `Outcome: POLICY-FAILURE (exit 1)` in the log.
- **Cause:** findings at/above the threshold. That is the intended behaviour.
- **Diagnose:** the HTML/JSON reports in S3 (or `reports/` locally); the `POLICY FAILURE:` lines name the tool.
- **Fix:** remediate the cause. Upgrade the dependency to the fixed version Snyk suggests, encode/validate the input, add the missing header. Suppress only confirmed false positives or accepted risks, with a reason and expiry (see `.snyk`, `security/zap/zap-baseline.conf`). Lowering the threshold to get a green build is not a fix.
- **Verify:** rerun; the gate prints `PASS`.

## 14. IAM role trust-policy errors
- **Symptom:** `CodeBuild is not authorized to perform: sts:AssumeRole on <role>` when creating a project or starting a build; pipeline cannot assume its role.
- **Cause:** role just created (eventual consistency); wrong service principal; `aws:SourceAccount` does not match your account ID.
- **Diagnose:** `aws iam get-role --role-name <role> --query Role.AssumeRolePolicyDocument`.
- **Fix:** wait 10 to 30 seconds and retry; make sure `codebuild.amazonaws.com` / `codepipeline.amazonaws.com` is the principal and the account ID is right (rerender templates).
- **Verify:** `create-project` / `start-build` succeeds.

## 15. AWS Region mismatches
- **Symptom:** resources "not found", secret not found in the build, connection not visible, buckets in different Regions.
- **Cause:** the console Region selector, CLI profile Region, secret, connection and projects are not all in us-east-2. CodePipeline, CodeBuild and the connection must share a Region; the secret must be in the build's Region.
- **Diagnose:** `aws configure get region`, `echo $AWS_REGION`; the Region selector; ARNs (the 4th field).
- **Fix:** set `AWS_REGION` consistently and recreate misplaced resources.
- **Verify:** `aws codepipeline list-pipelines`, `aws secretsmanager list-secrets`, `aws codebuild list-projects` all show your resources in the same Region.
