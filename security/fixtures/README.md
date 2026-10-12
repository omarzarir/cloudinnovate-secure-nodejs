# security/fixtures

Deliberately insecure inputs for the **failing security gate demonstration**. They exist only so you can
watch the pipeline block a release and then fix the problem.

| Fixture | Used for | Where it goes |
|---------|----------|---------------|
| old `lodash` version (installed by the demo script, no file here) | Snyk Open Source (SCA) | `package.json` on a `demo/*` branch |
| `insecure-xss-route.js.txt` | Snyk Code (SAST) | copied to `src/routes/demo-insecure.js` on a `demo/*` branch; never imported by the app |

Rules:

1. Use a disposable branch named `demo/...`. The scripts refuse to run on `main`/`master`.
2. Never merge a demo branch. Delete it after capturing screenshots.
3. Do not expect specific findings. Snyk's database and engine change; record what the scan actually reports.
4. Fix by upgrading or removing the vulnerable code. Adding an ignore to `.snyk` is suppression, not remediation.
