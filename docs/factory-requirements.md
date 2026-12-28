# Expense Splitter MVP — Factory Requirements

Status: Revised for the course assignment
Date: 2026-12-28
Framework: [Project Factory](https://github.com/koldovsky/project-factory), commit `0d7286a187df7ca22af80be78c9bd32491f5a781`

## 1. Purpose

The factory delivers the approved Expense Splitter specification through a small, repeatable process. A deterministic runner starts the maker, commits each candidate, verifies it against independent acceptance tests, and then requests an independent review.

Deferred capabilities are listed in `docs/factory-roadmap.md`.

## 2. Roles

| Role | Responsibility |
|---|---|
| Human owner | Approves the start of implementation and the final delivery. |
| Factory runner | Runs attempts, commits candidates, invokes the verifier, and writes evidence. |
| Acceptance author | Writes the acceptance tests from the specification before implementation. |
| Maker | Claude Code implements the application, writes unit tests, and fixes defects inside its workspace. |
| Checker | Codex reviews a verified candidate in a fresh, read-only context. |
| Deterministic verifier | Runs the frozen acceptance suite and reports pass or fail, independently of both agents. |

## 3. Verification method

| Name | Command | Meaning |
|---|---|---|
| `acceptance-test` | `npm run acceptance-test -- --candidate <sha> --baseline <sha>` | Runs the black-box acceptance suite from the baseline commit against the candidate commit. |

Every MVP requirement in `docs/requirements.md` uses `acceptance-test`.

## 4. Mandatory requirements

### FAC-1 Spec-driven development

- `docs/requirements.md` is the approved product specification.
- Each MVP requirement is cited in an OpenSpec specification and assigned in `docs/mvp-capability-plan.md`.
- Each acceptance case lists the requirement IDs it covers.
- The specification and acceptance tests are fixed before implementation starts.

Verification: `npm run spec:validate` and `npm run check:trace` pass.

### FAC-2 Minimal Project Factory adaptation for .NET

- Reuse Project Factory's requirement format, OpenSpec layout, and traceability check.
- Adapt the traceability check to read the acceptance cases and to cover both functional and non-functional requirements.
- Use `dotnet` for the application build.

Verification: the adapted traceability check runs against this repository.

### FAC-3 Claude Code as the isolated maker

- The runner starts Claude Code non-interactively in a temporary workspace outside the repository.
- Claude Code runs in restricted mode with only the Read, Write, Edit, Glob, and Grep tools. User settings, hooks, plugins, skills, and MCP servers are disabled.
- The workspace contains the specification, the application skeleton, and the unit test project.
- The maker writes application code and unit tests. The factory builds and runs them.

Verification: `npm run factory:preflight` confirms that the maker can write inside its workspace and cannot read or write outside it.

### FAC-4 Independent deterministic black-box acceptance tests

- Acceptance cases are written from the specification before implementation.
- The verifier starts the built application as a separate process and checks only its exit code, standard output, and standard error.
- Cases use fixed inputs and expected outputs.
- The suite passes only when every case runs and passes.
- The suite declares `expectedCaseCount`, and its cases must be exactly `AC-1` to `AC-<expectedCaseCount>`. A suite with missing, extra or reordered cases stops verification with an error. A case that isn't executed rejects the candidate.
- When a successful output contains `settlements`, the verifier independently checks that each transfer is well formed, names two different listed participants, has an amount of at least 1, and that applying all transfers leaves every balance at zero. This is in addition to comparing the output with the expected output.
- Candidate code is built and executed only inside Docker containers from images pinned by digest: no network, a read-only root file system, all capabilities dropped, a non-root user, no host environment variables, and resource limits. The build container sees only a temporary export of the baseline project files and the candidate `.cs` sources. Each test run mounts only the build output, read-only. The verifier and unit test stage stop with an error if Docker or a pinned image is unavailable.

From baseline WB1 there is a second suite, `acceptance/web/suite.json`, with its own `expectedCaseCount` and cases `API-1` to `API-n` followed by `UI-1` to `UI-m`. Its Playwright tests run in the pinned Playwright image in the network namespace of the adapter container, read-only, non-root, with no capabilities, one worker, no retries and `--forbid-only`. The verifier accepts the web suite only when every declared test ran exactly once and passed; skipped, retried, missing, duplicated or undeclared tests reject the candidate. A candidate must pass the console suite and the web suite together (101 cases in slice W-S1 from baseline WB1′). For the symbolic-link cases the verifier also starts two copies of the adapter in the same network namespace, with the same hardening and a private tmpfs at `/fixture`, where the baseline script `acceptance/web/fixtures/symlinks.sh` copies the build output and adds marker files and links.

Verification: the empty skeleton fails the suite, and repeated runs give the same results. `npm run factory:preflight` runs a probe program in the sandbox and confirms that it cannot write to its build output or root file system, reach the network, or read a host environment variable.

### FAC-5 Protection of acceptance tests and verification rules

Protected files are the specification, OpenSpec files, acceptance cases, verifier, runner, traceability check, and build configuration.

- The implementation agent works only in its temporary workspace.
- The runner imports only `.cs` files from the maker's directories and, from baseline WB1, `.html`, `.css`, `.js` and `.svg` files of at most 256 KiB under `src/ExpenseSplitter.Web/wwwroot/`. The project files and the unit test harness always come from the baseline commit.
- From baseline WB1 the engine `src/ExpenseSplitter` is protected: the maker can read it, an attempt that changes it fails, and every build uses the baseline engine.
- The verifier loads the acceptance cases and its own code from the baseline Git commit.
- Before and after each attempt, and after each review, the runner checks that the protected files in the repository still match the baseline commit. A mismatch stops the run.

Verification: factory tests show that a changed protected file is detected and that non-source files are not imported.

### FAC-6 Maximum three total implementation attempts

- One run makes at most three implementation attempts in total.
- A later attempt receives the failure summary from the previous attempt.

Verification: a simulated agent that always fails is called exactly three times.

### FAC-7 Execution timeout and stop conditions

| Operation | Timeout |
|---|---|
| One Claude Code implementation attempt | 15 minutes |
| One Codex review | 10 minutes |
| Candidate build | 2 minutes |
| Unit test run | 1 minute |
| One acceptance case | 10 seconds |

The run stops when:
- A candidate passes verification, unit tests, and review. Outcome: `ACCEPTED`.
- Three attempts have failed. Outcome: `ATTEMPTS_EXHAUSTED`.
- Protected files differ from the baseline, the maker has unexpected tools, or the review workspace changes. Outcome: `INTEGRITY_VIOLATION`.
- The review fails, times out, or returns invalid output. Outcome: `REVIEW_FAILED`.
- The repository is not clean at the start, or the baseline is invalid. Outcome: `INVALID_START`.

A timed-out or failed maker process, a rejected import, a failed build, a failed acceptance suite, failed or missing unit tests, or blocking review findings count as a failed attempt.

Verification: factory tests cover the timeout, exhaustion, and integrity outcomes.

### FAC-8 Reproducible evidence linked to candidate Git SHAs

- Each candidate is committed on a dedicated branch before verification.
- The verifier builds from an export of that commit.
- Candidate commit messages and the run record name the slice given with `--slice` (default `add-expense-splitting`).
- Evidence for each candidate records the baseline SHA, the candidate SHA, tool versions, commands, exit codes, and per-case results. Unit test and review results are stored beside it when those stages run.
- Running the verifier again with the same baseline and candidate SHAs reproduces the verdict.

Verification: two verifications of the same SHAs produce the same case results.

### FAC-9 Known rounding defect rejected

- A candidate with a known rounding defect, in which remainder units are dropped, is committed.
- The verifier rejects that candidate.

Verification: the evidence for the defective candidate shows `REJECTED`, with the remainder cases failing.

### FAC-10 Corrected version accepted by the same verifier

- The corrected candidate is verified with the same baseline and the same verifier.
- The verifier accepts that candidate.

Verification: the evidence for the corrected candidate shows `ACCEPTED` and the same baseline SHA as the defective candidate.

### FAC-11 Human approval

- The human owner approves before implementation starts.
- The human owner approves the final delivery after reviewing the evidence.
- Approvals are given in the working session and noted in `docs/current-state.md`.

### FAC-12 Codex as the independent checker

- Codex reviews a candidate only after `acceptance-test` and the unit tests pass.
- Each review starts a new ephemeral Codex session in read-only mode, with shell execution, plugins, apps, browser tools, and web search disabled.
- The runner supplies the specification and candidate source in the review prompt.
- Findings cover specification compliance, correctness, security, and edge cases. Each finding has a severity, category, location, evidence, and description.
- Critical and high findings send the candidate back to the maker. Medium and low findings are recorded for the human owner.
- The candidate commit is never checked out for the reviewer, and the runner confirms the review workspace is unchanged.

Verification: `npm run factory:preflight` confirms that Codex returns structured findings and leaves the workspace unchanged.

## 5. Limits

- The runner and the human owner's account are trusted.
- The maker's boundary is enforced by Claude Code's restricted tool set.
- Candidate code runs only in the Docker sandbox described in FAC-4. The Docker engine and the pinned images are trusted. From WB1 the installed `@playwright/test` package in the repository's `node_modules` is also trusted; its version must match the pinned Playwright image.
- The reviewer sees only the files supplied in its prompt.
