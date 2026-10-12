# Architecture

All diagrams are Mermaid. Render them on GitHub, in VS Code (Mermaid preview) or at https://mermaid.live.
They are illustrations of the design; they are not evidence that anything has been deployed.

**GitHub Actions vs CodePipeline.** The course slides mention GitHub Actions in the objective, but all six tasks
and the output screenshot use AWS CodePipeline + CodeBuild. This project uses **CodePipeline as the primary
orchestrator** and adds an optional `.github/workflows/security.yml` that runs the same scripts on pull requests
for early feedback. The workflow never deploys, so the two do not conflict.

---

## Diagram 1: Overall system architecture

```mermaid
flowchart LR
    Dev([Developer]) -->|push or pull request| GH[GitHub repository]
    GH -->|"GitHub App connection"| CP[AWS CodePipeline]
    CP --> CB1["CodeBuild: ci-build<br/>build and tests"]
    CP --> CB2["CodeBuild: sec-sca-sast<br/>Snyk SCA and SAST"]
    CP --> CB3["CodeBuild: sec-dast<br/>OWASP ZAP baseline"]
    CP --> CB4["CodeBuild: release-package<br/>after approval"]
    CB2 -->|"reads token"| SM[("Secrets Manager<br/>cloudinnovate/snyk-token")]
    CB2 -->|"HTTPS API"| SNYK[Snyk service]
    CB1 --> S3R[("S3 private reports bucket")]
    CB2 --> S3R
    CB3 --> S3R
    CB1 --> CWL[CloudWatch Logs]
    CB2 --> CWL
    CB3 --> CWL
    CP --> S3A[("S3 pipeline artifact bucket")]
    CP --> APP{Manual approval}
    APP --> CB4
```

**Components:** GitHub (source of truth), CodePipeline (orchestration), four CodeBuild projects, Secrets Manager
(Snyk token), Snyk SaaS (the only external service called), two private S3 buckets, CloudWatch Logs.
**Data and artifact flow:** source zip -> each build stage; each stage writes reports to `reports/<tool>/<BUILD_ID>/`
in S3 (from the buildspec `finally` block) and to a CodePipeline output artifact.
**Trust boundaries:** internet (GitHub, Snyk) / AWS account / build container (runs the code under test).
**Controls:** per-project IAM roles, token injected as an environment variable only in the SAST project, reports
bucket private and encrypted, no inbound network exposure (the test app listens on 127.0.0.1 inside the build).

---

## Diagram 2: CodePipeline stage sequence

```mermaid
flowchart LR
    S["Source<br/>GitHub main"] --> B["Build-Test<br/>ci-build"]
    B --> SC["Security-SCA-SAST<br/>sec-sca-sast"]
    SC --> D["Security-DAST<br/>sec-dast"]
    D --> A["Approval<br/>manual"]
    A --> R["Release<br/>release-package"]
```

**Explanation:** stages run strictly in order; a failed stage stops the pipeline, so DAST only runs after SCA/SAST
passes, and nothing is packaged without a human approval. Each CodeBuild stage receives `SourceArtifact` as input and
emits a reports artifact (`BuildReports`, `SastReports`, `DastReports`); Release emits `ReleasePackage`.
Deployment is intentionally not part of the pipeline (see Cost and Cleanup).

---

## Diagram 3: Snyk SCA/SAST and ZAP DAST workflow

```mermaid
flowchart TD
    subgraph SAST["CodeBuild: sec-sca-sast"]
      A1["npm ci"] --> A2["snyk test<br/>SCA"]
      A2 --> A3["snyk code test<br/>SAST"]
      A3 --> A4["security-gate.js"]
      A4 --> A5["finally: upload-reports.sh"]
    end
    subgraph DAST["CodeBuild: sec-dast, privileged"]
      B1["npm ci --omit=dev"] --> B2["start app on 127.0.0.1:3000"]
      B2 --> B3["ZAP baseline in Docker<br/>--network host"]
      B3 --> B4["stop app"]
      B4 --> B5["security-gate.js"]
      B5 --> B6["finally: upload-reports.sh"]
    end
    SAST --> DAST
    A5 --> S3[("S3 reports")]
    B6 --> S3
```

**Explanation:** the scan wrappers record every tool's exit code in `reports/scan-status.txt` and never fail the
build themselves; `security-gate.js` makes the decision afterwards. The `finally:` upload runs even when the gate
fails, so a blocked build still leaves its evidence in S3. ZAP shares the host network so it can reach the app on
loopback; the scripts refuse any target that is not local.

---

## Diagram 4: Security-gate decision flow

```mermaid
flowchart TD
    S[Scan step finishes] --> X{"Exit code recorded<br/>and report usable?"}
    X -- "No, or tool exit 2/3" --> E["EXECUTION FAILURE<br/>gate exit 2<br/>never reported as clean"]
    X -- Yes --> P{"Findings at or above<br/>the threshold?"}
    P -- No --> OK["PASS<br/>gate exit 0<br/>lower findings are informational"]
    P -- Yes --> F["POLICY FAILURE<br/>gate exit 1<br/>pipeline stops"]
    E --> INV["Investigate logs, auth, entitlement"]
    F --> RM["Remediate the cause<br/>do not just suppress"]
    RM --> RR[Push fix, pipeline reruns]
    INV --> RR
```

| Outcome | Meaning | Gate exit | Example |
|---|---|---|---|
| Informational | Finding below threshold | 0 | ZAP medium alert while `ZAP_FAIL_RISK=high` |
| Policy failure | Scan ran, found issues at or above threshold | 1 | `snyk test` exit 1 |
| Execution failure | Scan did not run or output unusable | 2 | missing `SNYK_TOKEN`, Docker unavailable |

Execution failure takes precedence over policy failure when both occur, because the gate cannot certify a build
it could not fully scan. The logic is unit-tested in `tests/unit/security-gate.test.js` (with synthetic inputs).

---

## Diagram 5: IAM roles, secrets and storage boundaries

```mermaid
flowchart LR
    subgraph ACCT["AWS account"]
      CPR["Role: codepipeline"] -->|"StartBuild on 4 projects"| CBP[CodeBuild projects]
      CPR -->|"read/write"| ART[("Artifact bucket")]
      CPR -->|"UseConnection"| CONN[GitHub connection]
      R1["Role: ci"] -->|"PutObject reports/test-results/*"| RPT[("Reports bucket")]
      R2["Role: sast"] -->|"PutObject reports/snyk/*"| RPT
      R2 -->|"GetSecretValue on one secret"| SEC[("Snyk token secret")]
      R3["Role: dast"] -->|"PutObject reports/zap/*"| RPT
      R4["Role: release"] --> ART
    end
    CONN -.->|"GitHub App, read repo"| GH[GitHub]
    R2 -.->|HTTPS| SN[Snyk]
```

**Explanation:** every CodeBuild project has its own role, limited to its own log group, the artifact bucket, and one
prefix of the reports bucket. Only the SAST role can read the Snyk secret. The pipeline role can start the four named
projects and use one connection, nothing else. No long-lived IAM access keys exist anywhere in this design.
Reports can contain file paths, package names, URLs and response snippets, so the reports bucket is private,
encrypted (SSE-S3), TLS-only, and not shared. Policy templates are in `aws/policies/`.
