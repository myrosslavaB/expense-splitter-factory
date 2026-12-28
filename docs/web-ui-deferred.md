# Web UI initiative: deferred

Status on 2026-12-28: **deferred** by decision of the human owner. The delivered product is `v2.0.0` (console application). The OpenSpec change `openspec/changes/add-web-interface` stays active and unarchived on branch `web-ui-planning`; slice W-S2 (browser interface) was never started.

## What happened

Slice W-S1 (local web API adapter, `add-web-adapter`) ran twice, each with the full budget of three attempts. Both runs ended with `ATTEMPTS_EXHAUSTED`. No candidate was accepted, and no application code was repaired by hand.

| Run | Baseline | Suite | Attempt | Candidate (tag) | Acceptance | Unit tests | Review (high / medium) | Result |
|---|---|---|---|---|---|---|---|---|
| `2026-12-28T14-47-55-208Z` (730 s) | WB1 `d8688e6` | 98 | 1 | `6fe49e8` (`w-s1-run1-attempt1`) | 98/98 | 74/75 | not reached | UNIT_TESTS_FAILED |
| | | | 2 | `670e19d` (`w-s1-run1-attempt2`) | 98/98 | 75/75 | 2 / 0 | REVIEW_CHANGES_REQUESTED |
| | | | 3 | `2c4d3d5` (`w-s1-run1-attempt3`) | 98/98 | 81/81 | 1 / 3 | REVIEW_CHANGES_REQUESTED |
| `2026-12-28T15-37-28-391Z` (666 s) | WB1′ `94668d7` | 101 | 1 | `4e5ea4e` (`w-s1-run2-attempt1`) | 101/101 | 89/89 | 1 / 2 | REVIEW_CHANGES_REQUESTED |
| | | | 2 | `87d0bb3` (`w-s1-run2-attempt2`) | 101/101 | 94/94 | 2 / 3 | REVIEW_CHANGES_REQUESTED |
| | | | 3 | `ab3ed7e` (`w-s1-run2-attempt3`) | 101/101 | 96/96 | 1 / 3 | REVIEW_CHANGES_REQUESTED |

Between the runs, baseline WB1′ clarified specification section 9 and added regression cases API-15 to API-17 for the run 1 findings. Both run 1 candidates with blocking findings fail the new cases for the intended reasons (`evidence/baselines/WB1prime-94668d7/readiness.json`). Every run 2 candidate passes them: the defects the black-box suite can observe were fixed, and the remaining blocking findings concern behaviour the suite can't observe.

## Unresolved findings

Findings from the last candidate of run 2 (`ab3ed7e`), grouped with earlier findings on the same topic. Severity is Codex's; only critical and high block acceptance, and the threshold was not changed.

| # | Topic | Severity | Seen in | Finding | Why the suite doesn't catch it |
|---|---|---|---|---|---|
| WF-1 | Engine lifetime at shutdown | **high** | `87d0bb3` (medium), `ab3ed7e` (high) | Stopping the adapter while a calculation runs can leave the engine process alive after the adapter exits; the 5 s termination guarantee (NFR-9) is not enforced during shutdown. | No case stops the adapter during a calculation; the v2.0.0 engine always finishes within milliseconds. |
| WF-2 | Link checks and file opening are separate steps (check-then-open race) | high in `4e5ea4e`, `87d0bb3` | `4e5ea4e`, `87d0bb3` (Windows junctions) | A path component replaced with a link between the check and the open is followed. `ab3ed7e` received no finding on this. | Needs a concurrent swap during a request; the black-box suite uses static fixtures. |
| WF-3 | Static file name filter stricter than section 9.3 step 7 | medium | `4e5ea4e`, `87d0bb3`, `ab3ed7e` | Ordinary files such as `wwwroot/app+theme.css` get 404 instead of 200. | No case requests such a name. The specification doesn't list which characters are allowed. |
| WF-4 | Concurrency unit test can pass vacuously | medium | `87d0bb3`, `ab3ed7e` | The directory-replacement test passes if the reader never runs or every read returns null (section 9.6). | Unit tests are written by the maker; only the review checks their strength. |
| WF-5 | Stale result in the page | medium | `ab3ed7e` | Editing the input or loading the example during a calculation can show a result for different input. | Browser cases belong to W-S2, which was not started. |
| WF-6 | Oversized request drain | no finding in `ab3ed7e` | `2c4d3d5`, `4e5ea4e` (medium), `87d0bb3` (high) | Reading the rejected body after the 413. API-17 enforces the timing; the review enforced "no read". | — |

Run 1 also found: an environment-selected `dotnet` host (`670e19d`, fixed later), links in intermediate directories (`670e19d`, now API-15), `wwwroot` itself as a link (`2c4d3d5`, now API-16), unverified termination after a timeout and a test that passed when the engine was missing (`2c4d3d5`, now in section 9). Every finding is in `evidence/<candidate>/review.json`.

## What a restart would need

A restart is a new human decision; none is planned.

1. Specify adapter shutdown: on stop, wait for or terminate the running engine before exiting, with a bound, and add a black-box case that stops the adapter during a long calculation (needs a slow-engine fixture, since the engine is protected).
2. Decide whether opening a file without following links must be atomic (for example `O_NOFOLLOW` per component on Linux) and how Windows is treated, or record the race as an accepted limitation. The factory sandbox runs Linux only.
3. List the characters allowed in static file names in section 9.3, and add a case for `+`.
4. Then prepare a new baseline from the last candidate (not accepted), as was done for WB1′, and run the factory with a fresh budget.

## Evidence

- Run records: `evidence/runs/2026-12-28T14-47-55-208Z.json`, `evidence/runs/2026-12-28T15-37-28-391Z.json`
- Candidates: `evidence/<candidate-sha>/` (`verification.json`, `web-acceptance.json`, `unit-tests.json`, `review.json`)
- Baseline readiness: `evidence/baselines/WB1-d8688e6/`, `evidence/baselines/WB1prime-94668d7/`
- Independent checks of the web suite: `docs/qa/wb1-independent-check.json`, `docs/qa/wb1prime-independent-check.json`
- Commits: WB1 `d8688e6`, run 1 evidence `f258d46`, WB1′ `94668d7`, run 2 evidence `1fffd56`
