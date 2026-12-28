# Publication plan (privacy-safe)

Status: **decided on 2026-12-28. Nothing has been published, pushed or shared yet.**

## Decision

The owner chose a **separate public copy with rewritten history**: option C, applied to a copy and not to this repository.

- This repository is **not rewritten**. It stays the private audit record with the original SHAs.
- The public copy is named `expense-splitter-factory`. In it:
  - the author, committer and tagger email is replaced with a placeholder;
  - P-1 and P-3 are replaced by blobs sanitized the same way as the current evidence (`%USERPROFILE%`, `<user>`).
  - Nothing else changes, so the trees match the original except in those four files.
- Every commit SHA changes. `docs/publication/sha-map.json` and `sha-map.md` map each recorded SHA to its published SHA. The evidence keeps the recorded SHAs and is not rewritten.
- The dashboard reads the map (`dashboard/sha-map.mjs`), so it works on both repositories.
- The demo video `factory-demo.mp4` is not committed to either repository. It is attached to the homework PR.

The rest of this file is the original analysis.

## 1. What must stay private

| Item | Where it is | Status |
|---|---|---|
| Claude Code and Codex sign-ins, API keys | The owner's user profile only, never in the repository | Not tracked (scan in section 2) |
| Raw agent logs (session IDs, message UUIDs, credential expiry, rate-limit data, home paths) | `evidence-raw/`, ignored by Git | Not tracked |
| Local user name in a home path | P-1: three old blobs of `docs/qa/preflight.json` (`d8ed1af`, `2d3a36f`, `b70ec22`); P-3: one old blob of `evidence/runs/2026-12-28T13-30-56-520Z/attempt-1.log` (`a36c1c0`) | In history; current files are sanitized |
| Display name and work email | P-2: author and committer of all 39 commits; tagger of the 11 annotated tags | Normal Git metadata |
| `node_modules/`, `bin/`, `obj/` | Ignored | Not tracked |

## 2. Scan executed on 2026-12-28

All 707 blobs and annotated tag objects reachable from the 23 local refs, and the metadata of all 39 commits, were scanned for:
- the user name, also in its encoded form;
- the display name, the email address and the email domain;
- Anthropic, OpenAI, GitHub, AWS and Slack tokens;
- private keys and bearer tokens;
- unredacted session IDs, credential expiry times and rate-limit data.

The private values were passed to the scan as arguments and are not written down anywhere.

Result:
- **No secret, token, key, session ID, credential expiry or rate-limit value was found.**
- The only private values are the known items P-1, P-2 and P-3. The tag tagger lines are an addition to P-2.
- The earlier audit, false positives included, is in `docs/qa/privacy-audit-v2.0.0.md`.

Run the scan again after the submission commit and before any step in section 3.

## 3. Options

Reproducing the factory's verdicts needs the original commits. The verifier loads its code and the acceptance cases from the baseline commit and builds the candidate commit, for example `--baseline 4015027 --candidate 39c469e`. Any rewrite of history changes every SHA named in the evidence.

| Option | Reproducibility | Private data exposed | History rewritten |
|---|---|---|---|
| **A. Private submission of the exact history (recommended for the course)** | Full: every command in the submission guide works with the recorded SHAs | P-1, P-2 and P-3, to the course staff only | No |
| B. Public snapshot without history | Final tree only: the product, the dashboard and the sanitized evidence can be read, and v2.0.0's own tests run. Historical verdicts can't be re-run, because their commits are missing | None, if committed with a neutral identity | No (a new repository) |
| C. Public rewritten history | Full after re-linking every SHA in the evidence | None | **Yes.** Every baseline SHA changes, which the project rules forbid without a new decision |

### A. Private submission (recommended)

1. Confirm that the course staff may see the work email and display name (P-2) and the local user name in four old blobs (P-1, P-3). These identify the student, who is known to the staff anyway.
2. Create one file containing the exact history:
   ```sh
   git bundle create expense-splitter-submission.bundle --all
   git bundle verify expense-splitter-submission.bundle
   ```
   `--all` includes the `experiment/v1-rounding-defect` branch, the `factory/*` candidate branches and all tags. Without these, the rounding experiment and the run evidence can't be reproduced.
3. Send the bundle, or a private repository shared with the course staff only, through the course's own submission channel. Add the submission guide's path (`docs/submission/README.md` on branch `submission`).
4. The staff clone it with `git clone expense-splitter-submission.bundle expense-splitter`, then `git switch submission`.

### B. Public snapshot (optional, later)

1. Export the `submission` tree with `git archive submission` into a new, empty repository.
2. Commit it with a neutral identity, for example `git -c user.name="Expense Splitter" -c user.email="noreply@example.invalid" commit`.
3. Run the scan from section 2 on the new repository; it must find nothing.
4. State in the README that the SHAs in the evidence refer to the private audit repository, and that historical verdicts can be re-run only from the bundle in option A.

### C. Rewritten history

Not recommended. It needs `git filter-repo` with a mailmap and blob replacements. All evidence has to be re-linked to the new SHAs, and the result no longer matches the approved baselines. It needs its own decision.

## 4. Checklist before any sharing

- [ ] Owner chooses option A, B or C.
- [ ] `git status` is clean, and `evidence-raw/` is not tracked (`git check-ignore evidence-raw`).
- [ ] The scan from section 2 is run again on the exact refs to be shared.
- [ ] `node dashboard/export.mjs` output is checked: it scrubs home paths, the user name and email addresses again.
- [ ] Nothing is pushed to a public host before this checklist is complete.
