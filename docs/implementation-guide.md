# Implementation guide

Follow the steps in order; each depends on the one before. Region used throughout: **us-east-2 (Ohio)**, matching the
course slides. If you change it, change it everywhere (`AWS_REGION`, bucket names, ARNs).

Conventions:
- `S01`...`S17` are the screenshot IDs from `docs/screenshots-checklist.md`.
- "Expected output" blocks show the *shape* of what you should see. Values (account IDs, build IDs, dates, findings)
  will be yours. Do not paste example output into your report as if it were your result.
- Values you must supply yourself: AWS account ID, GitHub username, Snyk token, bucket names (must be globally unique),
  and the connection ARN.

Shell variables used by later steps (set them in every new terminal):

```bash
export AWS_REGION=us-east-2
export AWS_DEFAULT_REGION=$AWS_REGION
export GITHUB_OWNER=<your-github-username-or-org>
export ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
export REPORT_BUCKET=cloudinnovate-sec-reports-${ACCOUNT_ID}-${AWS_REGION}
export ARTIFACT_BUCKET=cloudinnovate-pipeline-artifacts-${ACCOUNT_ID}-${AWS_REGION}
```

---

## Step 1: Prepare the AWS account and the GitHub repository

**Objective:** a safe AWS account to work in and a GitHub repo containing this project.
**Prerequisites:** an AWS account, a GitHub account, a Snyk account (free is fine to start).

1. Sign in to AWS with an identity that can create IAM roles, S3 buckets, CodeBuild/CodePipeline resources and
   secrets (an administrator-level user or SSO role is normal for *setup*; the pipeline itself will use least-privilege roles).
   Prefer IAM Identity Center or an IAM user with MFA. Do not use the root user for daily work.
2. In the console, choose the **Ohio (us-east-2)** Region (top-right Region selector).
3. Create a budget alert now (see `docs/cost-and-cleanup.md`).
4. On GitHub create a new **private** repository named `cloudinnovate-secure-nodejs` (no README/licence; this repo has them).
   If your course asks you to *fork* a starter repository, fork it and copy these files over it, keeping its history.
5. Push the project:

```bash
cd cloudinnovate-secure-nodejs
git init -b main
git add .
git status        # confirm no node_modules, .env or reports/* files are staged
git commit -m "Initial commit: CloudInnovate secure Node.js pipeline project"
git remote add origin git@github.com:${GITHUB_OWNER}/cloudinnovate-secure-nodejs.git
git push -u origin main
```

**Expected output:** the last command ends with `branch 'main' set up to track 'origin/main'.`
**Screenshots:** S01 (repo homepage), S02 (source file tree).
**Validation:** repo visible on GitHub, `package-lock.json` present, `.env` absent.
**Troubleshooting:** `Permission denied (publickey)` means your SSH key is not added to GitHub; use the HTTPS URL or add the key.

---

## Step 2: Install local prerequisites

**Objective:** tools to run everything locally first.

| Tool | Check | Notes |
|---|---|---|
| Node.js 22+ | `node -v` | required by `engines` and the glob test patterns |
| npm | `npm -v` | ships with Node |
| Git | `git --version` | |
| AWS CLI v2 | `aws --version` | then `aws configure` or `aws sso login` |
| Docker | `docker info` | needed for the local ZAP scan |
| Snyk CLI | `snyk --version` | `npm install -g snyk` |
| Python 3 | `python3 --version` | only used by validation commands |

**Expected output:** each command prints a version. `aws sts get-caller-identity` prints your account ID and ARN.
**Validation:** all checks above succeed.

---

## Step 3: The Node.js application (already written)

**Objective:** understand what you are securing.

| Path | Purpose |
|---|---|
| `src/app.js` | Express app factory: helmet headers, JSON body limit, no-store for `/api`, static files, routes, error handlers |
| `src/server.js` | Starts the app on `HOST`/`PORT` (default `127.0.0.1:3000`), graceful shutdown |
| `src/config/index.js` | Environment-based config with safe defaults |
| `src/routes/health.js` | `GET /health` |
| `src/routes/customers.js` | `GET/POST /api/customers`, `GET /api/customers/:id` (fictional in-memory data) |
| `src/middleware/validate.js` | id and body validation, unknown-field rejection |
| `src/middleware/errorHandler.js` | JSON 404/400/413/500 without stack traces |
| `src/data/customers.js` | four fictional customers (`example.com` addresses only) |
| `src/public/*` | dashboard page, CSS and JS (CSP-compatible: no inline scripts, `textContent` rendering) |

There is no database, no credentials and no real customer data.

---

## Step 4: Test locally

```bash
npm ci
npm test
npm start      # in one terminal
```

In a second terminal:

```bash
curl -i http://127.0.0.1:3000/health
curl -s http://127.0.0.1:3000/api/customers
curl -s -X POST http://127.0.0.1:3000/api/customers -H 'Content-Type: application/json' \
  -d '{"name":"Echo Cafe","email":"hi@echocafe.example.com","plan":"starter"}'
```

Open http://127.0.0.1:3000 in a browser for the dashboard.

**Expected output:** `npm test` ends with `# fail 0`; `/health` returns `200` with `{"status":"ok",...}` and headers including
`Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`; the POST returns `201`.
**Screenshots:** S03 (app running and dashboard), S04 (test summary).
**Validation checklist:** [ ] all tests pass [ ] dashboard lists 4 customers [ ] invalid POST returns `400`.
Stop the app with Ctrl+C.

---

## Step 5: Configure and run Snyk locally

**Objective:** confirm Snyk authenticates and see real SCA and SAST output before putting it in a pipeline.

1. Create/sign in to a Snyk account, then copy your token (Account settings > API token / Auth Token).
2. Enable Snyk Code for your organisation if it is off (Snyk > Settings > Snyk Code). Availability, test limits and
   which languages are supported depend on your plan, so check what your account allows. If Snyk Code is unavailable,
   you can still complete the project: set `SNYK_CODE_REQUIRED` to `false` in `buildspecs/sca-sast.yml`, and state this
   limitation and the Snyk response in your report. The gate reports it as `SKIPPED`, never as clean.
3. Authenticate locally and scan:

```bash
npm install -g snyk
snyk auth                       # opens a browser; or export SNYK_TOKEN for this shell only
snyk test --severity-threshold=high
snyk code test --severity-threshold=high
echo "exit code: $?"
```

Snyk exit codes: `0` no issues, `1` issues found, `2` failure, `3` no supported project. Output-file flags used by the
pipeline: `--json-file-output`, `--sarif-file-output`, `--html-file-output` (HTML needs Snyk CLI 1.1308.0 or newer, so
keep the CLI current).

4. Run the exact wrapper the pipeline uses, then the gate:

```bash
bash scripts/run-snyk-scans.sh
node scripts/security-gate.js --expect snyk_sca,snyk_code --out reports/gate-summary-sast.json
```

**Expected output:** the gate prints `Outcome: PASS (exit 0)`, or `POLICY FAILURE` listing which scan found issues, or
`EXECUTION FAILURE` if auth/entitlement failed. Whatever it prints is your real result.
**Screenshots:** S05 (`snyk test`), S06 (`snyk code test`).
**Severity thresholds:** change `SNYK_SEVERITY_THRESHOLD` (`low|medium|high|critical`). Findings below it are informational.
**Troubleshooting:** `docs/troubleshooting.md` (Snyk authentication, unsupported commands).

---

## Step 6: Configure and run OWASP ZAP locally

**Objective:** run a baseline DAST scan against the local test app only.

```bash
docker pull ghcr.io/zaproxy/zaproxy:stable
bash scripts/start-test-app.sh
bash scripts/run-zap-baseline.sh
bash scripts/stop-test-app.sh
node scripts/security-gate.js --expect zap --out reports/gate-summary-dast.json
```

What happens: the app listens on `127.0.0.1:3000`; ZAP runs in Docker with `--network host` so it can reach loopback
(Linux). Reports are written to `reports/zap-baseline.{json,html,md}`. The scripts refuse any target that is not
`127.0.0.1`/`localhost`/`host.docker.internal`.

- **Docker Desktop (macOS/Windows):** host networking behaves differently. Use
  `TARGET_URL=http://host.docker.internal:3000` and start the app with `HOST=0.0.0.0` *for local experiments only*, then set HOST back.
- **Interpreting alerts:** each alert has a *risk* (Informational/Low/Medium/High) and a *confidence* (Low/Medium/High;
  False Positive and User Confirmed also exist). The gate fails on `ZAP_FAIL_RISK` (default `high`) with confidence at
  least `ZAP_MIN_CONFIDENCE` (default `low`); the rest is informational.
- **A baseline scan is not a penetration test.** It is a passive scan plus a short spider. Automated scans cannot
  prove the absence of vulnerabilities. For deeper testing there is an *optional* active scan, only against your own
  local instance: `bash scripts/start-test-app.sh && bash scripts/run-zap-full-scan.sh && bash scripts/stop-test-app.sh`.

**Expected output:** a ZAP summary (`FAIL-NEW: 0 FAIL-INPROG: 0 WARN-NEW: n ...`), then the gate summary.
**Screenshots:** S07 (ZAP run), S16 (HTML report opened in a browser).
**Cleanup:** `bash scripts/stop-test-app.sh`; `docker image rm ghcr.io/zaproxy/zaproxy:stable` if you want the space back.

---

## Step 7: Create the S3 buckets

**Objective:** a private, encrypted reports bucket and a pipeline artifact bucket.
Naming: `cloudinnovate-sec-reports-<ACCOUNT_ID>-<REGION>` (globally unique because of the account ID).

```bash
for B in "$REPORT_BUCKET" "$ARTIFACT_BUCKET"; do
  aws s3api create-bucket --bucket "$B" --region "$AWS_REGION" \
    --create-bucket-configuration LocationConstraint="$AWS_REGION"   # omit this line only in us-east-1
  aws s3api put-public-access-block --bucket "$B" --public-access-block-configuration \
    BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
  aws s3api put-bucket-encryption --bucket "$B" --server-side-encryption-configuration \
    '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
done
aws s3api put-bucket-versioning --bucket "$REPORT_BUCKET" --versioning-configuration Status=Enabled
aws s3api put-bucket-lifecycle-configuration --bucket "$REPORT_BUCKET" \
  --lifecycle-configuration file://aws/policies/reports-lifecycle.json
```

Verify:

```bash
aws s3api get-public-access-block --bucket "$REPORT_BUCKET"
aws s3api get-bucket-encryption   --bucket "$REPORT_BUCKET"
aws s3api get-bucket-lifecycle-configuration --bucket "$REPORT_BUCKET"
```

**Expected output:** all four Block Public Access flags are `true`; encryption shows `AES256`; lifecycle shows the 90-day rule.
**Layout:** `s3://$REPORT_BUCKET/reports/{snyk|zap|test-results}/<BUILD_ID>/<file>`, where `BUILD_ID` is
`CODEBUILD_BUILD_ID` with `:` replaced by `_`, so reruns never overwrite earlier reports.
**Why private:** reports list file paths, package names, URLs, headers and code locations. Treat them as sensitive;
do not share the bucket and do not attach reports to public tickets unredacted.
**Screenshot:** S13 (console: bucket > Permissions > Block public access, all four On).
The TLS-only bucket policy is applied in Step 8 after rendering.

---

## Step 8: GitHub connection, secret and IAM roles

**Objective:** least-privilege roles and the Snyk token secret. The pipeline role needs the connection ARN, so the
connection comes first.

### 8.1 Create the GitHub connection

```bash
aws codestar-connections create-connection --provider-type GitHub --connection-name cloudinnovate-github
```

It returns a `ConnectionArn` and the connection starts as **PENDING**. In the console open **Developer Tools >
Settings > Connections** (label may vary by console version), select the connection and choose the *update pending
connection* action. Then **Install a new app** (the *AWS Connector for GitHub* app; install only once per GitHub
account), authorise it, grant it access to `cloudinnovate-secure-nodejs` only, and choose **Connect**.
Do this as the GitHub owner of the repository.

```bash
export CONNECTION_ARN=<paste the ConnectionArn>
aws codestar-connections get-connection --connection-arn "$CONNECTION_ARN" --query 'Connection.ConnectionStatus'
```

**Expected output:** `"AVAILABLE"`. Do not continue while it says `PENDING`.

### 8.2 Store the Snyk token

Use the file-based commands in `docs/iam-and-secrets.md` ("The Snyk token"). Verify without printing the value:

```bash
aws secretsmanager describe-secret --secret-id cloudinnovate/snyk-token --query '{Name:Name,ARN:ARN}'
```

### 8.3 Render templates, apply the bucket policy, create roles

```bash
bash aws/render-templates.sh          # writes aws/rendered/ (git-ignored); fails if a placeholder is left
aws s3api put-bucket-policy --bucket "$REPORT_BUCKET" --policy file://aws/rendered/reports-bucket-policy.json

for r in ci sast dast release; do
  aws iam create-role --role-name "cloudinnovate-codebuild-$r-role" \
    --assume-role-policy-document file://aws/rendered/trust-codebuild.json
  aws iam put-role-policy --role-name "cloudinnovate-codebuild-$r-role" \
    --policy-name "cloudinnovate-$r" --policy-document "file://aws/rendered/codebuild-$r-policy.json"
done
aws iam create-role --role-name cloudinnovate-codepipeline-role \
  --assume-role-policy-document file://aws/rendered/trust-codepipeline.json
aws iam put-role-policy --role-name cloudinnovate-codepipeline-role \
  --policy-name cloudinnovate-pipeline --policy-document file://aws/rendered/codepipeline-policy.json
sleep 15   # IAM is eventually consistent; creating projects immediately can fail with an AssumeRole error
```

**Validation:** `aws iam list-roles --query "Roles[?starts_with(RoleName,'cloudinnovate-')].RoleName"` lists 5 roles.
Read `docs/iam-and-secrets.md` to understand each permission before moving on.

---

## Step 9: Create the CodeBuild projects

**Objective:** four projects with fixed buildspec paths, a pinned runtime image and CloudWatch logging.

| Project | Buildspec | Image | Compute | Privileged | Timeout |
|---|---|---|---|---|---|
| `cloudinnovate-ci-build` | `buildspec.yml` | `aws/codebuild/standard:7.0` (Node 22) | small | no | 10 min |
| `cloudinnovate-sec-sca-sast` | `buildspecs/sca-sast.yml` | same | small | no | 15 min |
| `cloudinnovate-sec-dast` | `buildspecs/dast.yml` | same | small | **yes** (Docker for ZAP) | 20 min |
| `cloudinnovate-release-package` | `buildspecs/release.yml` | same | small | no | 10 min |

The definitions are in `aws/codebuild/*.json` (source and artifacts type `CODEPIPELINE`, `REPORT_BUCKET` env var set
to your bucket, logs to `/aws/codebuild/<project>`).

```bash
for p in cloudinnovate-ci-build cloudinnovate-sec-sca-sast cloudinnovate-sec-dast cloudinnovate-release-package; do
  aws logs create-log-group --log-group-name "/aws/codebuild/$p"
  aws logs put-retention-policy --log-group-name "/aws/codebuild/$p" --retention-in-days 30
  aws codebuild create-project --cli-input-json "file://aws/rendered/$p.json" --query 'project.name'
done
```

**Expected output:** each iteration prints the project name in quotes.
**Notes:** `runtime-versions: nodejs: 22` is supported on the Ubuntu standard 7.0 image according to the CodeBuild
runtime table. The Docker daemon is expected to start automatically on AWS-managed images when privileged mode is on;
the DAST buildspec checks `docker info` first and fails with a clear message if it is not. If a build image
or runtime changes, update the project; do not rely on `latest`.
**Screenshot:** S08 (console: CodeBuild > Build projects > a project > Edit > Environment, showing image, privileged
setting and service role).

---

## Step 10: Create the CodePipeline

**Objective:** Source -> Build-Test -> Security-SCA-SAST -> Security-DAST -> Approval -> Release.

Option A (exact, reproducible): create it from the rendered definition.

```bash
aws codepipeline create-pipeline --cli-input-json file://aws/rendered/cloudinnovate-pipeline.json \
  --query 'pipeline.name'
```

Option B (console wizard): CodePipeline > **Create pipeline**. Wizard labels and step order change between console
versions, so use the definition in Option A as the specification. Choose a V2 pipeline, source provider
**GitHub (via GitHub App)**, your existing `cloudinnovate-github` connection, repository
`cloudinnovate-secure-nodejs`, branch `main`, output format **CodePipeline default** (zip). Choose **your existing**
service role (`cloudinnovate-codepipeline-role`) and **custom** artifact bucket (`$ARTIFACT_BUCKET`), add each CodeBuild
action with its existing project, skip deploy.

Source artifact: `SourceArtifact` (a zip of the repo from the GitHub App connection, i.e. AWS CodeConnections). It is
passed unchanged to every CodeBuild stage; each security stage reinstalls dependencies with `npm ci`, so stages stay independent.

**Security-gate behaviour:** a stage fails when its CodeBuild build fails (gate exit 1 or 2). A failed stage stops the
pipeline, so a blocked build never reaches Approval or Release.
**Approval and release:** the *Approval* stage waits for a human in the console. Approving runs
`cloudinnovate-release-package`, which only creates a tarball and checksum. No deployment happens; if you add one,
make it a separate stage after Release, with its own least-privilege role.

**Screenshots:** S09 (pipeline Source stage showing repository and branch), S10 (all stages).
**Validation:** `aws codepipeline get-pipeline --name cloudinnovate-secure-nodejs --query 'pipeline.stages[].name'`
returns the six stage names.

---

## Step 11: Run the first build

Creating the pipeline normally starts an execution. To start one manually:

```bash
aws codepipeline start-pipeline-execution --name cloudinnovate-secure-nodejs
aws codepipeline get-pipeline-state --name cloudinnovate-secure-nodejs \
  --query 'stageStates[].{stage:stageName,status:latestExecution.status}' --output table
aws logs tail /aws/codebuild/cloudinnovate-sec-sca-sast --follow     # Ctrl+C to stop
```

**Expected output:** stages turn `InProgress` then `Succeeded` one at a time; the pipeline pauses at *Approval* with
status `InProgress`. A first run may legitimately fail at SCA/SAST or DAST. That is the system working: read the gate
summary in the logs and in S3 (Step 12).
**Screenshot:** S11 (execution view with the stages and statuses you actually got, after approving if you want to show Release).
**Approving:** CodePipeline > pipeline > Approval stage > **Review** > Approve.

---

## Step 12: Investigate failures

Do not guess; read the logs.

```bash
# Which action failed and why
aws codepipeline get-pipeline-state --name cloudinnovate-secure-nodejs \
  --query 'stageStates[].actionStates[].{action:actionName,status:latestExecution.status,summary:latestExecution.summary}'
# Latest builds and phases for a project
IDS=$(aws codebuild list-builds-for-project --project-name cloudinnovate-sec-sca-sast --query 'ids[0]' --output text)
aws codebuild batch-get-builds --ids "$IDS" --query 'builds[0].phases[].{phase:phaseType,status:phaseStatus}' --output table
# Reports that were preserved
aws s3 ls "s3://$REPORT_BUCKET/reports/" --recursive
```

Rerun options: push a fix to `main` (new execution), or in the console choose **Retry** on a failed stage
(re-runs the failed actions with the same source revision). Outcome meanings are in `docs/architecture.md` (Diagram 4);
symptoms and fixes in `docs/troubleshooting.md`.

---

## Step 13: Validate the security gates

Follow `docs/security-validation-demo.md`: a normal passing run, a deliberately failing run on a `demo/*` branch, report
preservation, remediation and the passing rerun. **Screenshot:** S12.

---

## Step 14: Review the reports

```bash
mkdir -p /tmp/cloudinnovate-reports && aws s3 sync "s3://$REPORT_BUCKET/reports/" /tmp/cloudinnovate-reports/
```

Open `snyk/*/snyk-sca.html`, `snyk/*/snyk-code.html` (if produced) and `zap/*/zap-baseline.html`. For each finding record in
`docs/findings-and-remediation.md`: ID, tool, severity/confidence, location, whether it is a true positive,
decision (fix / accept with reason and expiry / false positive), and the fix commit.
**Screenshots:** S14 (S3 objects), S15 (Snyk report), S16 (ZAP report).

---

## Step 15: Remediate

Fix root causes (upgrade a dependency, encode output, add a header); do not just add ignores. Suppression
(`.snyk` ignores, ZAP `IGNORE` rules) needs a written reason and an expiry date, and is for confirmed false positives or
accepted risks only. After the fix: `npm test`, rerun the local scans, push, and watch the pipeline pass.
**Screenshot:** S17 (failing run followed by a passing run of the same pipeline).

---

## Step 16: Capture the final screenshots

Use `docs/screenshots-checklist.md`. Capture from your own account and terminal, crop out nothing that proves provenance,
but **blur** account IDs, tokens and email addresses if you publish the report. Save under `docs/screenshots/` using the
suggested file names.

---

## Step 17: Clean up

Follow `docs/cost-and-cleanup.md`. Download any reports you need *before* emptying buckets, then delete the pipeline,
projects, connection, secret, buckets, log groups and roles, and revoke the Snyk token.
