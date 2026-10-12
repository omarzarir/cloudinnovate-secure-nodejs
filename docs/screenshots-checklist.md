# Screenshot evidence checklist

Capture **genuine** screenshots from your own machine and AWS account after running the steps. Do not use mock-ups
or edited images as evidence. If you include illustrations (for example the Mermaid diagrams), label them "Illustration".
Before publishing a report, blur account IDs, tokens, session cookies and personal email addresses.
Save files in `docs/screenshots/` with the suggested names. Until you have captured one, the report keeps a placeholder.

| ID | Title | Where | What must be visible | Proves | Caption (edit after capture) | File |
|---|---|---|---|---|---|---|
| S01 | GitHub repository homepage | GitHub > your repo > Code tab | repo name, branch `main`, file list, latest commit | project is under version control | "Figure 1: CloudInnovate repository on GitHub." | `S01-github-repo-home.png` |
| S02 | Repository source files | GitHub > `src/`, `scripts/`, `buildspecs/` folders (or `tree -L 2` in terminal) | app code, scripts, buildspecs, `.github/workflows/security.yml` | complete implementation committed | "Figure 2: Repository structure." | `S02-repo-structure.png` |
| S03 | Application running | Terminal `npm start` + browser at `http://127.0.0.1:3000` | startup log line and dashboard with 4 customers | app works locally | "Figure 3: Dashboard served on localhost." | `S03-app-running.png` |
| S04 | Unit and integration tests | Terminal: `npm test` | summary with `tests`, `pass`, `fail 0` | automated tests pass | "Figure 4: Test results." | `S04-tests-pass.png` |
| S05 | Snyk dependency scan | Terminal: `snyk test --severity-threshold=high` (or CodeBuild log) | Snyk header, tested-dependency count, result | SCA actually executed | "Figure 5: Snyk Open Source (SCA) scan." | `S05-snyk-sca.png` |
| S06 | Snyk source-code scan | Terminal: `snyk code test` (or CodeBuild log) | Snyk Code banner and result (or the entitlement message if unavailable) | SAST executed (or documented as unavailable) | "Figure 6: Snyk Code (SAST) scan." | `S06-snyk-code.png` |
| S07 | ZAP scan execution | Terminal: `bash scripts/run-zap-baseline.sh` (or CodeBuild DAST log) | ZAP start, spider, summary lines, target `127.0.0.1` | DAST executed on the local test app | "Figure 7: OWASP ZAP baseline scan." | `S07-zap-run.png` |
| S08 | CodeBuild project configuration | Console: CodeBuild > Build projects > `cloudinnovate-sec-dast` > Edit > Environment | image, privileged mode, service role, buildspec name | project settings as designed | "Figure 8: CodeBuild project settings." | `S08-codebuild-config.png` |
| S09 | Pipeline Source stage | Console: CodePipeline > pipeline > Source stage | GitHub source, repo and branch, success/commit ID | GitHub connection works | "Figure 9: Source stage via the GitHub App connection." | `S09-pipeline-source.png` |
| S10 | Build and security stages | Console: CodePipeline > pipeline view | stages Build-Test, SCA-SAST, DAST, Approval, Release | stages integrated in order | "Figure 10: Pipeline stages." | `S10-pipeline-stages.png` |
| S11 | Successful execution | Console: CodePipeline > Execution history > an execution | every stage `Succeeded`, execution ID and time | end-to-end pass | "Figure 11: Successful pipeline execution." | `S11-pipeline-success.png` |
| S12 | Failing security gate | Console: execution with a `Failed` security stage + log lines `POLICY FAILURE` | failed stage, gate summary text | gate blocks the release | "Figure 12: Gate blocks a deliberately insecure test branch." | `S12-gate-failure.png` |
| S13 | S3 Block Public Access | Console: S3 > reports bucket > Permissions | Block public access: all four settings On | reports are private | "Figure 13: Reports bucket blocks public access." | `S13-s3-block-public.png` |
| S14 | S3 report objects | Console: S3 > bucket > `reports/snyk/<build-id>/` and `zap/...` | JSON/HTML report objects with timestamps | reports preserved per build | "Figure 14: Stored scan reports." | `S14-s3-reports.png` |
| S15 | Snyk report | Browser: open downloaded `snyk-sca.html` | report summary | Snyk output is reviewable | "Figure 15: Snyk HTML report." | `S15-snyk-report.png` |
| S16 | ZAP report | Browser: open downloaded `zap-baseline.html` | alert summary table (risk and counts) | ZAP output is reviewable | "Figure 16: ZAP baseline HTML report." | `S16-zap-report.png` |
| S17 | Remediation and rerun | Console: execution history showing the failed run then the passing run | both executions, newer one `Succeeded` | remediation closes the finding | "Figure 17: Failed run followed by a passing run after remediation." | `S17-remediation-rerun.png` |

How to reach each screen (generic steps):
1. Run the step that produces the evidence (see `docs/implementation-guide.md`).
2. For terminal shots: make the window wide enough that commands and results are not wrapped, and include the prompt/command line.
3. For console shots: confirm the Region selector shows **Ohio (us-east-2)** and include the page title and resource name.
4. Include the timestamp somewhere (console time column or `date` in the terminal) so the evidence is dated.

Report placeholder text to use until captured: `[Screenshot SNN pending: capture per docs/screenshots-checklist.md]`.
