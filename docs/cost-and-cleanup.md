# Cost, budget controls and cleanup

I cannot see your account tier or current AWS prices, and prices differ by Region and change over time. Nothing here
is a price quote and the project is **not guaranteed free**. Check current pricing pages and your own billing console.

## What can cost money

| Service | Why | Notes |
|---|---|---|
| CodeBuild | build minutes per project run | `BUILD_GENERAL1_SMALL` is the smallest EC2 size used here. Cost depends on Region, size and minutes. The DAST project pulls a ZAP image and runs longest. |
| CodePipeline | pipeline existence/execution | V2 pipelines are billed by action execution minutes; free-tier allowances depend on account age and type. Verify on the CodePipeline pricing page. |
| S3 | report and artifact storage, requests | Small files, so small cost. Lifecycle rule expires reports after 90 days. |
| CloudWatch Logs | log ingestion and storage | Set retention (30 days suggested) so logs do not accumulate forever. |
| Secrets Manager | per-secret monthly charge + API calls | One secret. Delete it when the project is done. |
| Data transfer | image pulls, Snyk API, GitHub | Normally small. The ZAP image is pulled from ghcr.io on every DAST run. |

Deliberately **not** used: NAT gateways, load balancers, managed databases, EC2/ECS instances, always-on servers.
The pipeline stops at a release tarball; deployment is optional and out of scope. If you add one later, price it
separately and prefer something that scales to zero.

## Budget-control checklist

- [ ] Create an AWS Budget (Billing > Budgets) with a small monthly limit and email alerts at 50% and 100% of actual and forecasted spend.
- [ ] Enable Billing alerts / Cost Anomaly Detection if available to your account.
- [ ] Set CloudWatch log retention: `aws logs put-retention-policy --log-group-name /aws/codebuild/<project> --retention-in-days 30`.
- [ ] Keep project timeouts as provided (10 to 20 minutes) so a hung build cannot run for hours.
- [ ] Use the disposable `demo/*` branch only when demonstrating, and delete it after.
- [ ] Disable the pipeline's automatic trigger when idle (Edit > Source action > uncheck change detection, or use a pipeline trigger filter) if you will not push for a while.
- [ ] Review Cost Explorer a day after your first full run and again after a week.

## Cleanup guide (run when the project is finished)

Work in the same Region. Replace names if you changed them. Confirm each step before running the next.

```bash
# 1. Pipeline and CodeBuild projects
aws codepipeline delete-pipeline --name cloudinnovate-secure-nodejs
for p in cloudinnovate-ci-build cloudinnovate-sec-sca-sast cloudinnovate-sec-dast cloudinnovate-release-package; do
  aws codebuild delete-project --name "$p"
done

# 2. GitHub connection (this also removes pipeline access to the repo; uninstall the GitHub App from GitHub if unused)
aws codestar-connections delete-connection --connection-arn "$CONNECTION_ARN"

# 3. Secret (immediate delete; omit --force-delete-without-recovery to keep the default recovery window)
aws secretsmanager delete-secret --secret-id cloudinnovate/snyk-token --force-delete-without-recovery

# 4. Buckets: empty first, including old versions. Download any reports you need for your submission BEFORE this.
aws s3 rm "s3://$REPORT_BUCKET" --recursive
aws s3 rm "s3://$ARTIFACT_BUCKET" --recursive
#    Versioned buckets also need old versions and delete markers removed (console: Empty bucket), then:
aws s3api delete-bucket --bucket "$REPORT_BUCKET"
aws s3api delete-bucket --bucket "$ARTIFACT_BUCKET"

# 5. Log groups
for p in cloudinnovate-ci-build cloudinnovate-sec-sca-sast cloudinnovate-sec-dast cloudinnovate-release-package; do
  aws logs delete-log-group --log-group-name "/aws/codebuild/$p"
done

# 6. IAM roles (inline policies first)
for r in codepipeline codebuild-ci codebuild-sast codebuild-dast codebuild-release; do
  role="cloudinnovate-$r-role"
  for pol in $(aws iam list-role-policies --role-name "$role" --query 'PolicyNames[]' --output text); do
    aws iam delete-role-policy --role-name "$role" --policy-name "$pol"
  done
  aws iam delete-role --role-name "$role"
done
```

Verify with the console (CodePipeline, CodeBuild, S3, Secrets Manager, IAM, CloudWatch Logs) and, a few days later,
Cost Explorer. Also revoke the Snyk token and delete the demo GitHub branches.
