# IAM, secrets and supply-chain security

Templates live in `aws/policies/`. They contain `<PLACEHOLDERS>`; `aws/render-templates.sh` fills them with your
values into `aws/rendered/` (git-ignored). Review every rendered policy before attaching it.

## Roles and what each may do

| Role (create these) | Trust | Allowed actions (scoped) |
|---|---|---|
| `cloudinnovate-codepipeline-role` | codepipeline.amazonaws.com | S3 get/put on the artifact bucket; `codebuild:StartBuild` + `BatchGetBuilds` on the 4 projects; `UseConnection` on one connection |
| `cloudinnovate-codebuild-ci-role` | codebuild.amazonaws.com | own log group; artifact bucket; `PutObject` on `reports/test-results/*`; CodeBuild report-group actions |
| `cloudinnovate-codebuild-sast-role` | codebuild.amazonaws.com | own log group; artifact bucket; `PutObject` on `reports/snyk/*`; `GetSecretValue` on `cloudinnovate/snyk-token` only |
| `cloudinnovate-codebuild-dast-role` | codebuild.amazonaws.com | own log group; artifact bucket; `PutObject` on `reports/zap/*` |
| `cloudinnovate-codebuild-release-role` | codebuild.amazonaws.com | own log group; artifact bucket |

Both trust policies add `aws:SourceAccount` to prevent the confused-deputy problem. Nobody gets `AdministratorAccess`,
`s3:*` or `Resource: "*"` in the final design. (Wizard-created roles are convenient for a first experiment but are
broader; replace them before calling the project finished.)

Notes and limits:
- The pipeline role policy lists both `codestar-connections:UseConnection` and `codeconnections:UseConnection`. AWS
  documents the first; the second is the newer service prefix. The `Resource` must be the exact connection ARN
  returned to you, whichever prefix it carries.
- If you later add "Full clone" source output, the CodeBuild roles need extra Git clone permissions on the
  connection (see the CodePipeline connections documentation).
- If you encrypt the artifact bucket or the secret with a customer-managed KMS key, add `kms:Decrypt` /
  `kms:GenerateDataKey` for that key to the relevant roles.

## Why IAM roles instead of access keys

CodeBuild and CodePipeline assume roles and receive short-lived credentials automatically. There is nothing to leak,
rotate, or accidentally commit; credentials expire on their own and every call is attributed to a named role in
CloudTrail. Long-lived access keys in a build system are one leaked log line away from account compromise.

## The Snyk token

1. Create the secret from a file, not a command-line argument (arguments appear in shell history and process lists):

   ```bash
   read -rs SNYK_TOKEN                      # paste token, press Enter (not echoed)
   umask 077
   printf '{"SNYK_TOKEN":"%s"}' "$SNYK_TOKEN" > /tmp/snyk-secret.json
   aws secretsmanager create-secret --name cloudinnovate/snyk-token \
     --description "Snyk API token for CloudInnovate pipeline" \
     --secret-string file:///tmp/snyk-secret.json --region "$AWS_REGION"
   shred -u /tmp/snyk-secret.json 2>/dev/null || rm -f /tmp/snyk-secret.json
   unset SNYK_TOKEN
   ```
2. The buildspec maps it with `env.secrets-manager` (`<secret-name>:<json-key>`), so the value exists only as an
   environment variable inside the SAST build.
3. Never `echo`, `env`, `printenv` or `set -x` in build scripts. The scripts only test whether the variable is
   non-empty. Treat CodeBuild log masking as a safety net, not a licence to print secrets.
4. Do not put the token in `buildspec.yml`, the repo, project plaintext variables, or the pipeline definition.

**Rotating a leaked or old token:** revoke/regenerate it in Snyk (Account settings > Auth Token, or revoke the
service account token), then `aws secretsmanager put-secret-value --secret-id cloudinnovate/snyk-token --secret-string file://new.json`,
rerun the SAST stage, and search CloudWatch logs and S3 reports for the old value. If the token ever reached Git,
rewrite history **and** treat it as compromised regardless.

## Protecting the default branch (GitHub)

Settings > Branches > add a rule for `main` (or use Rulesets): require a pull request before merging, require
status checks (the `security` workflow jobs if you use it), require review, block force-pushes and deletions, and
require signed commits if your team uses them. This stops unreviewed code from reaching the branch the pipeline builds.
Note that the CodePipeline source connection is the **AWS Connector for GitHub** app; grant it access to this one
repository only.

## Dependency hygiene

- `package-lock.json` is committed and the pipeline uses `npm ci`, which installs exactly the locked tree and fails if
  `package.json` and the lockfile disagree.
- Direct dependencies use caret ranges in `package.json`; the lockfile pins what is actually installed. Update
  deliberately: `npm outdated`, then `npm update` / `npm install pkg@x.y.z`, review `git diff package-lock.json`,
  run `npm test` and `snyk test` before merging.
- Review a dependency update PR by checking: the changelog and release notes, new transitive dependencies in the
  lockfile diff, install scripts (`npm explain`, or `npm install --ignore-scripts` to test), publisher/maintainer
  changes, and the Snyk result.
- Pin tooling too: set `SNYK_VERSION` in `buildspecs/sca-sast.yml` to an exact version once you have a known-good run,
  and pin the ZAP image tag (`ZAP_IMAGE`) instead of `stable` if you need reproducible scans. Pin GitHub Actions to
  commit SHAs for production use (the sample uses major-version tags for readability).
- Run `npm audit --omit=dev` as a quick, free cross-check; it is not a replacement for Snyk.

## Log hygiene

- Scripts avoid `set -x` and never print environment variables.
- Reports and logs can contain URLs, headers, file paths and package names. Keep the reports bucket private
  (see `docs/implementation-guide.md`, step 7), limit who can read it, and expire old reports.
