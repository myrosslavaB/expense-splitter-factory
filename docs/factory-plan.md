# Expense Splitter MVP — Factory Plan

Status: Revised for the course assignment
Date: 2026-12-28

## 1. Approach

The factory is a small Node.js runner around a .NET 10 console application. It keeps the spec-driven core of Project Factory and leaves the rest of that framework to `docs/factory-roadmap.md`.

Project Factory components used:
- The requirement table format in `docs/requirements.md`.
- The OpenSpec specification layout.
- An adapted `scripts/check-traceability.mjs`.
- The capability plan and current-state documents.

The traceability check is adapted to read acceptance cases, include non-functional requirements, require the `acceptance-test` verification method, and omit recording checks.

OpenSpec is installed as the pinned development dependency `@fission-ai/openspec`. It requires Node.js 22.20 or later.

## 2. Repository structure

```text
expense-splitter/
├── AGENTS.md
├── README.md
├── ExpenseSplitter.slnx
├── global.json
├── package.json
├── docs/
│   ├── requirements.md
│   ├── factory-requirements.md
│   ├── factory-plan.md
│   ├── factory-roadmap.md
│   ├── mvp-capability-plan.md
│   ├── current-state.md
│   └── qa/
├── openspec/specs/expense-splitting/spec.md
├── src/ExpenseSplitter/
├── tests/ExpenseSplitter.Tests/   # unit tests written by the maker
├── acceptance/cases.json          # acceptance-test cases
├── factory/
│   ├── lib.mjs                    # shared helpers
│   ├── agents.mjs                 # Claude Code and Codex invocations
│   ├── verify.mjs                 # acceptance-test verifier
│   ├── review.mjs                 # Codex review stage
│   ├── run.mjs                    # implementation runner
│   ├── preflight.mjs              # sandbox and trust-boundary checks
│   └── factory.test.mjs           # factory self-tests
├── scripts/check-traceability.mjs
├── trace/
├── evidence/<candidate-sha>/
└── .project-factory/LICENSE
```

## 3. Runner flow

`npm run factory:run -- --baseline <sha> [--slice <name>]`

1. Confirm the working tree is clean and the protected files match the baseline.
2. Create a candidate branch from the baseline.
3. For each attempt, up to three:
   1. Prepare a temporary workspace outside the repository with the specification and the current source.
   2. Run Claude Code in that workspace with a 15-minute timeout.
   3. Check that protected files still match the baseline.
   4. Import only `.cs` files, and (from baseline WB1) `.html`, `.css`, `.js` and `.svg` files under `src/ExpenseSplitter.Web/wwwroot/`, and commit them on the candidate branch. From WB1 an attempt that changes the engine `src/ExpenseSplitter` fails with feedback (F5).
   5. Verify the candidate commit with `acceptance-test`. The build and every case run in the Docker sandbox. From WB1 this runs the 84 console cases against the baseline engine and then the web suite `acceptance/web/suite.json` in two containers (F6).
   6. Run the candidate's unit tests in the Docker sandbox.
   7. Run a read-only Codex review of the candidate.
   8. Write evidence under `evidence/<candidate-sha>/`.
   9. Stop on success. Otherwise pass the failure summary to the next attempt.
4. Report the outcome.

The verifier exports the acceptance cases and its own code from the baseline commit, and exports the application source from the candidate commit. It builds the candidate with the baseline project file.

Unit tests use a small dependency-free harness in `tests/ExpenseSplitter.Tests/TestHarness.cs`.

From baseline WB1 (OpenSpec change `add-web-interface`, factory changes F4 to F10) the maker writes the web adapter `src/ExpenseSplitter.Web/` and unit tests; the engine is read-only and always exported from the baseline. The web stage starts the adapter in the runtime image with the usual hardening and no network, then runs the Playwright suite in the pinned Playwright image inside the adapter's network namespace (loopback only), with the baseline suite and `node_modules` read-only and an empty results directory as the only writable mount. A candidate is accepted only when all cases run and pass: 98 (84 console, 14 web) on WB1, 101 (84 console, 17 web) from WB1′. From WB1′ two more copies of the adapter run with a symbolic-link fixture (API-15, API-16).

## 4. Implementation plan

| Stage | Work | Status at setup |
|---|---|---|
| 1. Setup | Revise documents, install the minimal factory, create the empty skeleton and acceptance tests, and run preflight. | Complete |
| 2. Approval | Obtain human approval to implement. | Pending |
| 3. Implementation | Run the factory to produce an accepted candidate. | Pending |
| 4. Defect demonstration | Create a candidate from the accepted one that drops remainder units. Show that `acceptance-test` rejects it and accepts the corrected candidate with the same baseline. | Pending |
| 5. Delivery | Present the evidence and obtain human approval for delivery. | Pending |

The defective candidate is derived from the accepted candidate so that the only difference is the rounding defect.

## 5. Protection summary

- Claude Code works in a temporary directory outside the repository, with file tools confined to that directory and no shell access.
- Only C# source files return from that directory.
- Verification uses the acceptance tests and verifier stored in the baseline Git commit.
- Candidate code is built and run only in Docker containers from images pinned by digest. The containers have no network, a read-only root file system, no capabilities, a non-root user, and no host environment. Builds see only a temporary export. Test runs see only the build output, read-only.
- Codex reviews a supplied copy of the candidate with no shell execution.
- Any change to protected files in the repository stops the run.
- From WB1: the engine source is protected and never taken from a candidate; the browser tests share only the adapter's loopback, cannot reach any other address, and can write only to their results directory, of which only PNG screenshots are kept as evidence.
