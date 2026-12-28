# Expense Splitter

This repository uses a minimal adaptation of Project Factory.

- `docs/requirements.md` is the approved product specification.
- `docs/factory-requirements.md` and `docs/factory-plan.md` define the factory process.
- The verification method is `acceptance-test`.
- Claude Code is the maker. It writes application code in `src/ExpenseSplitter/` and unit tests in `tests/ExpenseSplitter.Tests/` through `factory/run.mjs`.
- Codex is the checker. It reviews verified candidates in read-only mode.
- `factory/verify.mjs` is the deterministic verifier and is independent of both agents.
- Do not change `acceptance/`, `factory/`, `scripts/`, or the specification to make a candidate pass.
- Implementation and final delivery each require human approval.
