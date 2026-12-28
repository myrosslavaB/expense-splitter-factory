# Privacy and Secrets Audit: v2.0.0

Date: 2026-12-28. The repository has no remote and has not been published.

## Scope

Every Git object reachable from every local branch and tag: `main`, `v2-planning`, `experiment/v1-rounding-defect`, `factory/docker-sandbox`, the four `factory/<run-id>` candidate branches, and the tags `v1.0.0`, `v2-s1-accepted`, `v2-s2-accepted`, `v2-s3-accepted` and `v2.0.0`. That covers every file version in history and every commit's author, committer and message.

Patterns checked: the author's local user name, display name, email address and email domain; Windows and POSIX home-directory paths; Anthropic, OpenAI-style, GitHub, AWS and Slack tokens; private key blocks; bearer tokens; password, secret, API key and access token assignments; unredacted agent session IDs, message UUIDs, credential expiry times and rate-limit data; tracked `.env`, key, credential, `evidence-raw/`, `node_modules/`, `bin/` and `obj/` files.

The private values were passed to the scan and are not written in this report.

## Result

No secret, token, key, credential, session identifier or rate-limit data was found in any version of any file. No forbidden file is tracked.

| # | Finding | Where | Status |
|---|---|---|---|
| P-1 | The author's local user name, as part of a Windows home-directory path, in temporary paths recorded by `npm run factory:preflight` (16 occurrences) | Three versions of `docs/qa/preflight.json`: blob `d8ed1af` (commit `f8bf527`), blob `2d3a36f` (commits `4015027` to `71f5fe4`, including baseline `4015027` and `v1.0.0`), blob `b70ec22` (baseline B1 `62daac3`). All three are in the history of `v2-planning`, `main` (after delivery) and `v2.0.0`; `2d3a36f` is also in `v1.0.0`. | **Open in history.** Fixed from baseline B2 on: the file is sanitized at B2, B3 and the release. Removing it from history would rewrite the approved baselines `4015027` and B1, which was not done. |
| P-2 | The author's display name and work email address in commit metadata | Author and committer of every commit (all but `f8bf527` carry the display name; `f8bf527` has the placeholder name "Your Name" with the same email) | **Open.** Normal Git metadata. Changing it would rewrite every commit, including the baselines. |

False positives reviewed and dismissed:

- `dashboard/dashboard.test.mjs`: the fictitious path `C:\Users\jane.doe` used to test the dashboard's scrubber.
- `package-lock.json`: the npm package name `@inquirer/password`.
- `evidence/SANITIZATION.json`: redaction counts such as `"credential_expires_at": 1`, not credential values.

## Evidence handling

Run evidence in `evidence/` is sanitized as recorded in `evidence/SANITIZATION.json`: home paths are replaced with `%USERPROFILE%`, and session IDs, message UUIDs, credential expiry and rate-limit data are replaced with `<redacted>`. Raw originals stay in the git-ignored `evidence-raw/`.

## Before publishing

Decide on P-1 and P-2 before pushing any branch or tag. Options:

1. Publish only a fresh history, for example a squashed export of the `v2.0.0` tree with a neutral author identity, and keep this repository private as the audit record.
2. Rewrite history (for example with `git filter-repo`) to replace the path in the three `preflight.json` blobs and the author identity. This changes every commit SHA, including the approved baselines and the SHAs named in the evidence, so the evidence would need to be re-linked.
3. Publish as is, accepting the user name in old preflight files and the work email in commit metadata.

## Addendum, 2026-12-28 (after the W-S1 factory run)

**P-3.** `evidence/runs/2026-12-28T13-30-56-520Z/attempt-1.log` (the S3 run log, committed in `b68b460`) contains the Windows user name in Claude Code's encoded project-folder form (`C--Users-<name>-AppData-...`), which the sanitizer did not match. The sanitizer now replaces this form with `C--Users-<user>`, and the current copy of the file is sanitized. The earlier blob stays in history, like P-1; the options above apply to it as well. No other tracked file contains the user name.

## Addendum, 2026-12-28 (submission scan)

All 707 blobs and annotated tag objects reachable from the 23 local refs, and the metadata of all 39 commits, were scanned again with the patterns above. No secret, token, key, session ID, credential expiry or rate-limit value was found. The only private values are P-1 (blobs `d8ed1af`, `2d3a36f`, `b70ec22`), P-3 (blob `a36c1c0`) and P-2. P-2 also covers the tagger line of the 11 annotated tags (`v1.0.0`, `v2-s1-accepted`, `v2-s2-accepted`, `v2-s3-accepted`, `v2.0.0` and `w-s1-run1-attempt1..3`, `w-s1-run2-attempt1..3`). Options for sharing: `docs/submission/publication-plan.md`.
