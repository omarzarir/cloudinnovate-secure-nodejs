# CloudInnovate: Securing Node.js with AWS CodePipeline

A small Express app (fictional customer-records data) plus an automated DevSecOps pipeline on AWS:

**GitHub -> CodePipeline -> CodeBuild (build/test) -> Snyk SCA + SAST -> OWASP ZAP DAST -> manual approval -> release package**,
with every scan report stored in a private S3 bucket under a unique per-build prefix.

Student: Syed Omar Zarir | Programme: DevSecOps | Course-end project: *Securing NodeJS with AWS CodePipeline*

> **Honest status.** The app, tests, scan scripts and the security-gate logic were run and verified in a sandbox
> (see "What was verified"). Snyk, ZAP, CodeBuild, CodePipeline and S3 were **not** run there: no Snyk token, Docker
> daemon or AWS account was available. You must run them in your account and capture your own evidence.

## Quick start (local)

```bash
npm ci
npm test            # 34 tests: unit + integration + security-gate logic
npm start           # http://127.0.0.1:3000  (binds to loopback by default)
```

Endpoints: `GET /` dashboard, `GET /health`, `GET /api/customers`, `GET /api/customers/:id`, `POST /api/customers`.
Config via environment: `NODE_ENV`, `HOST` (default `127.0.0.1`), `PORT` (default `3000`), `LOG_LEVEL`. See `.env.example`.
Requires Node 22 or newer.

## Security scans (local, same scripts as the pipeline)

```bash
npm install -g snyk && snyk auth
bash scripts/run-security-scans.sh      # tests, Snyk SCA+SAST, gate, ZAP baseline (Docker), gate
SKIP_ZAP=true bash scripts/run-security-scans.sh   # without Docker
```

Gate outcomes: exit `0` pass, `1` policy failure (findings at/above threshold), `2` execution failure (a scan did not
run or produced nothing usable; never treated as clean).

## Repository map

| Path | What it is |
|---|---|
| `src/`, `tests/` | application and its tests |
| `scripts/` | scan wrappers, security gate, report upload, local runner, demo helpers |
| `buildspec.yml`, `buildspecs/` | the four CodeBuild buildspecs (CI, SCA/SAST, DAST, release) |
| `security/` | ZAP rules file, insecure demo fixtures (isolated, `.txt`) |
| `.snyk` | Snyk policy file |
| `aws/` | IAM, S3, CodeBuild and CodePipeline templates + `render-templates.sh` |
| `.github/workflows/security.yml` | optional PR-time workflow (same scripts) |
| `docs/` | architecture diagrams, implementation guide, IAM/secrets, troubleshooting, screenshot checklist, validation demo, findings register, cost and cleanup |
| `reports/` | scan output lands here (git-ignored); see its README |

## Where to start

1. `docs/implementation-guide.md`: 17 steps in execution order.
2. `docs/architecture.md`: five diagrams.
3. `docs/screenshots-checklist.md`: the 17 pieces of evidence to capture yourself.
4. `docs/security-validation-demo.md`: failing gate -> remediation -> passing rerun.

## GitHub Actions vs CodePipeline

The course objective mentions GitHub Actions, but its tasks and sample output use CodePipeline. CodePipeline is the primary
orchestrator here. The optional workflow runs the same scripts on pull requests for early feedback and never deploys.

## What was verified (and what was not)

Verified by running them in a sandbox: `npm ci`, `npm test` (34 passing), `npm audit` (0 vulnerabilities at the time),
app start and `curl` of `/health` and `/api/customers/2` (security headers present), shell syntax of all scripts, YAML
parsing of buildspecs and the workflow, JSON validity and placeholder rendering of all AWS templates, and the fail-closed
behaviour of the wrappers and gate (missing Snyk CLI and missing Docker daemon both produce gate exit 2; a non-local
ZAP target is refused).

Not run: Snyk scans, ZAP scans, any AWS API call, the GitHub Actions workflow, the Mermaid diagrams in a renderer.
CodeBuild behaviour that I relied on from documentation or general knowledge and that you should confirm on the first run:
Docker daemon auto-start in privileged mode, artifact upload behaviour when a build fails, and the exact console labels.

## Licence

MIT, see `LICENSE`.
