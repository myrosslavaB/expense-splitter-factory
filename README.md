# Expense Splitter: a Maker–Checker software factory

Expense Splitter is a .NET 10 console application that splits shared expenses. A **software factory** wrote all of its application code: Claude Code implements, a deterministic verifier in Docker checks, Codex reviews, and a human approves. This repository holds the product, the specification, the factory, the frozen acceptance tests, the sanitized evidence of every run, and a read-only dashboard.

It is the homework project for the Fwdays *Software Factories* course. The delivered product is **`v2.0.0`**.

> **About commit SHAs.** This is a privacy-cleaned copy of the repository the factory ran in. Its history was rewritten only to replace the author email and four old file versions that contained a local user path. Commit messages, dates and all other files are unchanged. **Every SHA differs from the SHA recorded in the evidence.** The evidence keeps the recorded SHAs. [docs/publication/sha-map.md](docs/publication/sha-map.md) maps each recorded SHA to its published SHA. The commands below use the published SHAs.

## 1. The product

Expense Splitter reads one JSON document from standard input: participants and the expenses they paid. It writes each participant's paid amount, share and balance as JSON. All amounts are integer minor units, such as cents.

- An expense without a `split` is shared equally by the whole group.
- An `equal` split shares an expense among the listed participants. A `weighted` split shares it in proportion to positive integer weights. Remaining units go by largest remainder, with ties to the lower participant ID.
- With `"settle": true`, the output also lists the transfers that settle every balance.
- Invalid input ends with exit code 2 and an error document on standard error.

```sh
echo '{"participants":[1,2],"expenses":[{"payerId":1,"amount":1000}],"settle":true}' | dotnet run --project src/ExpenseSplitter -c Release
```

| Release | Content |
|---|---|
| `v1.0.0` | Equal split of the combined total |
| `v2.0.0` | Expense-specific participants, weighted splitting, settlement. Every input valid in v1 gives byte-identical output |

## 2. Factory architecture

```
human approves the specification and a baseline commit (frozen acceptance suite + factory)
        │
        ▼
npm run factory:run -- --baseline <sha> --slice <name>        at most 3 attempts per run
        │
        ├─ Maker: Claude Code     writes C# in a temporary folder, file tools only
        ├─ Integrity + import     protected files must equal the baseline; only .cs sources are imported
        ├─ Verifier (Docker)      builds the candidate and runs the black-box acceptance cases from the baseline
        ├─ Unit tests (Docker)    the maker's unit tests, sandboxed
        ├─ Checker: Codex         read-only review; a critical or high finding blocks
        │
        ├─ any failure ──► failure summary to the maker ──► next attempt
        └─ ACCEPTED, or ATTEMPTS_EXHAUSTED after 3 attempts ──► human decides
```

| Role | Who | Rights and limits |
|---|---|---|
| Owner | Human | Approves the specification, baselines, evaluator changes and releases. Decides after `ATTEMPTS_EXHAUSTED` |
| Maker | Claude Code | Read, Write, Edit, Glob and Grep only, in a temporary folder outside the repository. No shell, web or MCP tools. Can't commit, tag or merge |
| Verifier | `factory/verify.mjs`, deterministic | Loaded from the **baseline** commit, so the maker can't change it. Runs candidate code in Docker: `--network none`, read-only, `--cap-drop ALL`, non-root, images pinned by digest |
| Checker | Codex CLI | New ephemeral session, read-only sandbox, shell and web search disabled. Sees the specification and the candidate source, not the maker's reasoning |
| Runner | `factory/run.mjs` | Decides every transition from the results. The maker reporting "done" never accepts a candidate |

Limits per run: 3 attempts. Timeouts: maker 15 min, review 10 min, build 2 min, unit tests 60 s, one acceptance case 10 s. `npm run factory:preflight` probes the boundaries on the current machine; the recorded probe passed 34 of 34 checks (`docs/qa/preflight.json`).

## 3. Requirements and acceptance criteria

- The product specification is [docs/requirements.md](docs/requirements.md): 21 functional requirements (11 MVP, 10 in v2) and 7 non-functional requirements (4 MVP, 3 in v2). Each one is verified by `acceptance-test`.
- The factory requirements are [docs/factory-requirements.md](docs/factory-requirements.md): FAC-1 to FAC-12.
- The acceptance cases are [acceptance/cases.json](acceptance/cases.json): 84 black-box cases. Each gives an input and the exact expected exit code, stdout and stderr.
- Traceability from requirement to specification to case: [trace/trace.json](trace/trace.json), checked by `npm run check:trace`.
- Each change was planned as an OpenSpec change in [openspec/](openspec/).

## 4. Setup

You need:
- .NET SDK 10;
- Node.js 22.20 or later;
- Git;
- Docker with a Linux engine.

Claude Code and Codex CLI are needed only to start a **new** factory run. Reproducing the recorded verdicts doesn't need them.

```sh
git clone <repository-url> expense-splitter-factory && cd expense-splitter-factory
npm ci
docker pull mcr.microsoft.com/dotnet/sdk@sha256:20ea3ff66cb468380b277c332b64cf816a385e44179a11f43fbd9385de4b0f60
docker pull mcr.microsoft.com/dotnet/runtime@sha256:5248d1fe87c7a74753b99db96a1509850cd22329285e614a2b58a21956ab785d
```

Checks that need no agent:

```sh
npm run build              # 0 warnings, 0 errors
npm run spec:validate      # OpenSpec, strict
npm run check:trace        # requirement → spec → case
npm run factory:test       # factory self-tests (28)
npm run factory:preflight  # sandbox and agent boundary probes (needs signed-in agents for the agent probes)
node --test dashboard/dashboard.test.mjs
```

## 5. Reproduce the verdicts

The verifier is deterministic. It takes the acceptance suite and its own code from the baseline commit and builds the candidate commit in Docker.

The commands use the published SHAs. The evidence files (such as `attribution.json`) and the demo video show the SHAs recorded at run time. They are the same commits:

| Commit | Recorded SHA (evidence, video) | Published SHA (commands) |
|---|---|---|
| Baseline (v1) | `4015027` | `27309ab` |
| Defective candidate | `39c469e` | `bd2cc6d` |
| Correct candidate (`v1.0.0`) | `4e7cce8` | `b4d4cf3` |

All other commits: [docs/publication/sha-map.md](docs/publication/sha-map.md).

The two accepted results belong to different releases and have separate evidence:

| Release | Acceptance result | Evidence |
|---|---|---|
| `v1.0.0` | 35/35 | [evidence/4e7cce8…/](evidence/4e7cce8d199ceee9ce3c9fdc1b06d8284bb64f3d/) |
| `v2.0.0` | 84/84 | [final verification report](https://github.com/myrosslavaB/expense-splitter-factory/tree/v2.0.0/evidence/release/v2.0.0/final) |

### Known defect rejected: 29/35

Candidate `bd2cc6d` (recorded `39c469e`, branch `experiment/v1-rounding-defect`) changes one line in `Splitter.cs` so that remainder units are not allocated. The verifier and the 35-case suite come from the **v1 baseline `27309ab`** (recorded `4015027`). That is not B1 (`ea121fe`, recorded `62daac3`), which is the baseline of v2 slice S1.

```sh
npm run acceptance-test -- --baseline 27309ab --candidate bd2cc6d    # REJECTED 29/35, exit 1
```

The failed cases are AC-3, AC-4, AC-5, AC-7, AC-10 and AC-11: exactly the cases whose total has a remainder. Evidence: [evidence/experiments/v1-rounding-defect/](evidence/experiments/v1-rounding-defect/).

### Correct v1 candidate accepted: 35/35

```sh
npm run acceptance-test -- --baseline 27309ab --candidate v1.0.0     # ACCEPTED 35/35, exit 0  (v1.0.0 = b4d4cf3, recorded 4e7cce8)
```

Same verifier, same v1 baseline (`27309ab`, recorded `4015027`), same 35 cases. Evidence (v1 only): [evidence/4e7cce8…/](evidence/4e7cce8d199ceee9ce3c9fdc1b06d8284bb64f3d/).

### Final release v2.0.0: 84/84 acceptance, 52/52 unit tests

```sh
npm run acceptance-test -- --baseline 2b010fd --candidate v2.0.0     # ACCEPTED 84/84, exit 0  (baseline B3, recorded fb8c8f8)
```

The unit tests run with the factory **as it was at baseline B3**. Later factory versions take the engine from the baseline, which applies only to the web slice.

```sh
git worktree add --detach ../b3-factory 2b010fd && mkdir -p ../unit-evidence
node --input-type=module -e "import { pathToFileURL } from 'node:url'; import { resolve } from 'node:path'; const m = await import(pathToFileURL(resolve('../b3-factory/factory/run.mjs')).href); const r = await m.runUnitTests({ repo: '.', baseline: '2b010fd', candidate: 'v2.0.0', evidenceRoot: resolve('../unit-evidence') }); console.log(r.passed, r.total, r.failed)"   # true 52 0
git worktree remove ../b3-factory
```

Recorded evidence: [final v2.0.0 verification report](https://github.com/myrosslavaB/expense-splitter-factory/tree/v2.0.0/evidence/release/v2.0.0/final), made for the release commit `699cc83` (recorded `c902339`). To keep new evidence out of the working tree, add `--evidence <empty folder>` to `acceptance-test`.

## 6. Delivery history and stop conditions

| Run | Baseline → candidate (published, recorded in brackets) | Attempts | Outcome |
|---|---|---|---|
| v1: equal split | `27309ab` → `b4d4cf3` (`4015027` → `4e7cce8`) | 1 of 3 | ACCEPTED: 35/35, unit tests 22/22 |
| S1: expense participants | `ea121fe` → `5cc3633` (`62daac3` → `d50defe`) | 1 of 3 | ACCEPTED: 53/53, unit tests 31/31 |
| S2: weighted splitting | `2900576` → `15b7d74` (`d503244` → `0f5c084`) | 1 of 3 | ACCEPTED: 71/71, unit tests 41/41 |
| S3: settlement | `2b010fd` → `fe9cc2e` (`fb8c8f8` → `881ccff`) | 1 of 3 | ACCEPTED: 84/84, unit tests 52/52 |
| W-S1 Web API, run 1 | `3c01f50` (`d8688e6`) | 3 of 3 | **ATTEMPTS_EXHAUSTED**. Candidates: `70320f2` failed its unit tests (74/75); `03604ec` and `167da83` had blocking review findings |
| W-S1 Web API, run 2 | `95103ae` (`94668d7`) | 3 of 3 | **ATTEMPTS_EXHAUSTED**. `7d90fab`, `c09b661` and `397f154` each passed 101/101 but had blocking review findings |

Release `v2.0.0` (release commit `699cc83`, recorded `c902339`) passes all 84 acceptance cases and all 52 unit tests. No test was removed or weakened between slices.

**Retry and stop behaviour, seen in real runs:**
- A run stops at the first accepted attempt; the four product runs never started a second attempt.
- A failure goes back to the maker as a summary. In web run 1, attempt 1 failed a unit test and attempt 2 passed it.
- After 3 failed attempts the run stops with `ATTEMPTS_EXHAUSTED`. No fourth attempt is started; the human decides.
- Both web runs stopped this way. The verdicts were kept, no code was fixed by hand, and the Web UI initiative is **deferred**: [docs/web-ui-deferred.md](docs/web-ui-deferred.md).

Timeouts, protected-file tampering and dirty working trees are covered by the factory self-tests (`factory/factory.test.mjs`). They didn't occur in real runs. Run records: `evidence/runs/<run-id>.json`. Per-candidate evidence: `evidence/<recorded-sha>/`.

## 7. Dashboard

```sh
node dashboard/serve.mjs              # http://127.0.0.1:4178/
```

The dashboard is a local, **read-only** page built from `evidence/`. It shows:
- runs and attempts, with an accepted/rejected filter;
- pipeline stages and durations;
- test results and review findings;
- the rounding-defect experiment side by side.

**▶ Start demo** (`/demo.html`) opens a seven-screen presentation mode: arrow keys to move, `F` for full screen. The dashboard can't start runs or commands. It reads [docs/publication/sha-map.json](docs/publication/sha-map.json), so it matches the recorded SHAs to this copy's commits. See [dashboard/README.md](dashboard/README.md).

## 8. Known limitations

1. **KL-1:** input over about 2 GiB ends with an unhandled exception instead of `INVALID_JSON` ([docs/known-limitations.md](docs/known-limitations.md)).
2. **The Web UI is deferred** after two `ATTEMPTS_EXHAUSTED` runs. Open findings WF-1 to WF-5, mainly the engine's lifetime when the adapter stops, are in [docs/web-ui-deferred.md](docs/web-ui-deferred.md).
3. **The LLM review is not deterministic.** The same kind of code got different findings in different attempts. Some findings, such as races and shutdown behaviour, can't be caught by black-box tests.
4. **The maker's boundary is a tool restriction, not an OS sandbox.** The maker runs under the owner's account with Claude Code's restricted tool set. Only candidate code runs in Docker. The runner, Docker and the pinned images are trusted.
5. **The acceptance suite is a frozen reference, not a secret holdout.**
   - The maker can't read it during a run.
   - The retry feedback names failing cases and, for error codes and web statuses, the expected value.
   - The suite is public in this repository.
6. **Approvals are human and recorded in documents.** They are not signed or bound to SHAs by a machine. One person holds every human role.
7. **Evidence gaps:** the retry feedback text and the review duration aren't stored.
8. **Agent runs can't be replayed exactly.** Only verifier verdicts are reproducible. Runs were made on Windows 11 with Docker Desktop (Linux engine) only.

## 9. More

- Self-assessment against the course's 35 principles: [factory-assessment.md](factory-assessment.md)
- Submission guide, with evidence paths and recorded SHAs: [docs/submission/README.md](docs/submission/README.md)
- Timeline of the demo video, which is attached to the homework PR and not committed here: [docs/submission/video-script.md](docs/submission/video-script.md)
- Privacy and publication decisions: [docs/submission/publication-plan.md](docs/submission/publication-plan.md)
