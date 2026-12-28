# Proposal: Local web interface (Expense Splitter v2.1.0)

Status: Draft, awaiting human approval
Date: 2026-12-28
Base: release `v2.0.0` (`46844c830b30df1b589f3dbd791241b800ef6988`), application code of accepted candidate `881ccfff8ba0c3d650ff4a040b7fbe4a52b3306b`

## Why

Expense Splitter is only usable by writing JSON on standard input. A group that wants to split a trip needs to enter names, add and correct expenses, choose who shares each one, and read who owes whom. The calculation is finished and verified: 84 acceptance cases, 52 unit tests, three accepted factory slices. The missing piece is an interface that uses that engine as it is.

## What Changes

- **New local web interface.** A single page served on `http://127.0.0.1:5180` for managing participants and expenses, choosing the payer and the split (whole group, selected participants, or weights), and reading balances and settlement transfers. It opens with a demonstration scenario and can start an empty group.
- **New API adapter.** A new project, `src/ExpenseSplitter.Web`, serves the page and one endpoint, `POST /api/calculate`. The endpoint passes the request body unchanged to the v2.0.0 console engine on standard input and returns the engine's standard output or error document unchanged. The adapter calculates nothing.
- **Engine unchanged.** `src/ExpenseSplitter` stays byte-identical to `v2.0.0`. All 84 console acceptance cases and all 52 unit tests keep running on every candidate.
- **New acceptance suite.** 34 black-box cases run in the sandbox: 14 HTTP cases against the adapter (`API-1` to `API-14`) and 20 browser end-to-end cases (`UI-1` to `UI-20`) at desktop and mobile sizes. Every expected number was produced by the v2.0.0 engine.
- **Requirements.** FR-22 to FR-31, NFR-8 to NFR-12 and TC-5 are added to `docs/requirements.md`. The console contract (FR-1 to FR-21, NFR-1 to NFR-7) does not change.
- **Factory.** Seven targeted changes (F4 to F10) let the maker write frontend files, keep the engine read-only, and add a sandboxed web acceptance stage. Isolation, attempts, timeouts of the existing stages, and the maker–checker split stay as they are.
- **No** database, authentication, cloud deployment, external CDN, frontend framework, or build step. The Factory Dashboard stays a separate tool.

## Capabilities

### New Capabilities

- `web-interface`: the page, its user flows, input rules, results display, demonstration scenario, responsiveness and accessibility.
- `web-adapter`: the local HTTP adapter, its single calculation endpoint, static file serving and its security limits.

### Modified Capabilities

None. `expense-splitting`, `expense-scope`, `weighted-splitting` and `settlement` are unchanged.

## Decisions for approval

| # | Decision | Proposed | Main alternative |
|---|---|---|---|
| W1 | Adapter technology | .NET project using only the base class library: `HttpListener` for HTTP, and the engine run as a child process (`dotnet ExpenseSplitter.dll`, no arguments, no shell) | A Node.js adapter (second runtime, needs a new sandbox image), ASP.NET Core (not BCL; needs a different runtime image), or calling the internal `App.Run` in process (needs `InternalsVisibleTo` in the engine project) |
| W2 | Engine protection | `src/ExpenseSplitter` is read-only for the maker during this change. The factory builds it from the baseline. | Leave it writable and rely on the 84 cases and review |
| W3 | Amount entry | Amounts typed and shown with 2 decimal places (`12.50`), converted to integer minor units by exact string arithmetic | Enter raw minor units (`1250`), or a configurable number of decimals |
| W4 | State | Held in browser memory. Reloading restores the demonstration scenario. | Save to `localStorage` |
| W5 | Recalculation | Automatic after every valid change, debounced by 300 ms | An explicit Calculate button |
| W6 | Browser tests | Playwright in a pinned image, sharing the app container's isolated network namespace; `@playwright/test` pinned as a dev dependency | A host browser (would run candidate JavaScript outside the sandbox), or HTTP-only tests without a browser |
| W7 | Delivery | Two slices: W-S1 adapter (14 API cases), W-S2 interface (all 34 cases), each with its own baseline | One slice and one baseline |
| W8 | Version | `v2.1.0`: the console contract is unchanged, so this is a minor release | `v3.0.0` |

## Impact

- **New code (maker):** `src/ExpenseSplitter.Web/` (`.cs` files and `wwwroot/` HTML, CSS, JavaScript and SVG), and new unit test files in `tests/ExpenseSplitter.Tests/`.
- **New fixed files (baseline author):** `src/ExpenseSplitter.Web/ExpenseSplitter.Web.csproj`, a project reference from the test project, `acceptance/web/` (suite and Playwright specs), and the solution entry.
- **Factory:** `factory/lib.mjs`, `factory/run.mjs`, `factory/verify.mjs`, a new `factory/web-verify.mjs`, `factory/preflight.mjs`, `factory/review.mjs`, `factory/factory.test.mjs`, `scripts/check-traceability.mjs`, `package.json` and `package-lock.json`. See `design.md` §8.
- **Unchanged:** the console engine and its contract, `acceptance/cases.json` (84 cases), the 52 unit tests, `TestHarness.cs`, the Docker hardening of candidate containers, `MAX_ATTEMPTS = 3`, the existing timeouts, maker tools, the Codex read-only review and the blocking severities, all evidence and tags up to `v2.0.0`.
- **Effort:** about 300 to 500 lines of C# and 600 to 900 lines of frontend code, in two factory runs. One new pinned image (Playwright, about 2 GB).
