# Design: Local web interface (Expense Splitter v2.1.0)

## 1. Context

### 1.1 The engine

`v2.0.0` is a console program. It reads one JSON document on standard input and writes the result on standard output (exit code 0) or an error document on standard error (exit code 2). The contract is `docs/requirements.md` §6 and is covered by 84 acceptance cases. The calculation lives in `src/ExpenseSplitter` (`InputParser`, `Splitter`, `Settler`, `OutputWriter`); `App.Run` is `internal`.

The interface therefore has exactly one way to reuse the engine without copying it: build an input document, give it to the engine, show what comes back.

### 1.2 The factory today

| Part | Behavior | Consequence for a web UI |
|---|---|---|
| Maker scope (`isMakerSource`, `SOURCE_DIRS`) | Only `.cs` files under `src/ExpenseSplitter` and `tests/ExpenseSplitter.Tests` | Frontend files would be discarded |
| Build and run sandbox | Pinned SDK and runtime images, `--network none`, read-only, non-root, no capabilities, resource limits | Good for an HTTP server; nothing can reach it from outside the container |
| Verifier | Runs 84 console cases | No HTTP or browser checks |
| Review | Codex reads `docs/requirements.md`, project files and maker sources | Must also see frontend files |
| Protected paths | `docs/requirements.md`, `acceptance`, `factory`, `scripts`, project files, … | New web project file and web suite must be protected too |

## 2. Goals and non-goals

**Goals:** a usable, polished local page for the full v2 feature set; zero duplication of financial logic; an adapter with a minimal attack surface; black-box acceptance of both the API and the page, run inside the sandbox; no regression of the console product.

**Non-goals:** persistence, accounts, multiple groups, currencies or exchange rates, sharing over a network, a hosted deployment, offline install (PWA), internationalization, printing or export.

## 3. User flows

| # | Flow | Steps | Result |
|---|---|---|---|
| UF-1 | Open | Start the app, open `http://127.0.0.1:5180` | The demonstration scenario "Weekend trip" is loaded and its results are shown |
| UF-2 | Start fresh | Click **Start empty** | No participants, no expenses; an empty state explains the first step. **Load demo** restores the scenario. |
| UF-3 | Manage participants | Type a name, **Add**. Rename inline. Remove. | Names are unique (case-insensitive), 1–40 characters after trimming. A participant who paid an expense or is part of a split can't be removed; the message names the expenses. |
| UF-4 | Add an expense | **Add expense** opens a dialog: description (optional, up to 60 characters), amount, paid by, split. **Save**. | The expense appears in the list and the results update |
| UF-5 | Choose the split | Segmented control: **Everyone** (default), **Selected people**, **By weight** | Everyone: no `split` (group pool). Selected: equal split among the ticked people (at least one). By weight: a whole-number weight of at least 1 for each person included; people left empty are excluded; at least one person. |
| UF-6 | Edit or delete | **Edit** reopens the dialog with the current values; **Delete** removes the expense | Results update |
| UF-7 | Read results | Results panel | Total, then one row per participant: paid, share, balance ("gets back" or "owes"), then the settlement transfers ("Blake pays Alex 49.44"), or "Everyone is settled up" |
| UF-8 | Fix input | Invalid values in the dialog are flagged next to the field and **Save** stays disabled. A rejection from the engine appears as a banner above the results. | Nothing invalid reaches the engine from the form; engine rejections are explained in plain words |

## 4. Requirements (to be merged into `docs/requirements.md` §9)

All rows use the verification method `acceptance-test`. The web suite is `acceptance/web/suite.json` (§8, F6), traced like `acceptance/cases.json`.

### 4.1 Functional requirements

| ID | Area | Description |
|---|---|---|
| FR-22 | Web | Serve a local single-page interface on the loopback interface that uses the engine for every calculation. |
| FR-23 | Web: participants | Add, rename and remove participants. Names are 1–40 characters after trimming and unique without regard to case. A participant used by an expense can't be removed. |
| FR-24 | Web: expenses | Create, edit and delete expenses with an optional description, an amount and a payer chosen from the participants. |
| FR-25 | Web: splits | Offer three split modes per expense: everyone (no `split`, group pool), selected participants (`equal` split), and weights (`weighted` split with whole-number weights of at least 1). |
| FR-26 | Web: balances | Show the total and, for every participant, the paid amount, share and balance exactly as returned by the engine. |
| FR-27 | Web: settlement | Always request settlement and show the engine's transfers in engine order, with participant names, or an explicit settled-up message when there are none. |
| FR-28 | Web: demonstration | Open with the demonstration scenario in §7, and offer **Load demo** and **Start empty**. |
| FR-29 | Web: feedback | Validate form input next to each field before anything is sent, and show any engine error document as a plain-language banner that names the error code. |
| FR-30 | Adapter | `POST /api/calculate` passes the request body to the engine on standard input, unchanged, and returns the engine's standard output (200) or error document (422), unchanged. |
| FR-31 | Web: amounts | Accept amounts with up to 2 decimal places and convert them to integer minor units exactly; show every amount with 2 decimal places and exact digits up to the signed 64-bit maximum. |

### 4.2 Non-functional requirements and constraints

| ID | Category | Description |
|---|---|---|
| NFR-8 | Engine reuse | Every amount, share, balance and transfer shown comes from an engine response. The adapter and the page contain no splitting, rounding, balance or settlement calculation. `src/ExpenseSplitter` is unchanged from `v2.0.0`. |
| NFR-9 | Security | The adapter listens on 127.0.0.1 only; checks `Host` and `Origin`; allows only `GET` and `HEAD` for static files and `POST` for `/api/calculate`; limits request bodies to 64 KiB; runs only the fixed engine executable, without arguments or a shell, with a 5-second timeout; serves files only from `wwwroot`; sends a strict Content Security Policy; and loads nothing from other origins. |
| NFR-10 | Responsive | Usable from 360 to 1600 CSS pixels wide without horizontal scrolling. Two columns from 1024 pixels, one column below. |
| NFR-11 | Accessibility | Every control has an accessible name, everything works with the keyboard, focus is visible, text contrast meets WCAG 2.2 AA, field errors are linked to their fields, and banners use `role="alert"`. Colour is never the only signal. |
| NFR-12 | Compatibility | The console program, its 84 acceptance cases and the 52 existing unit tests are unchanged and keep passing. |
| TC-5 | Technology | The page is plain HTML, CSS and JavaScript with no framework, build step, package or external resource. The adapter uses only the .NET base class library. |

## 5. Adapter architecture

### 5.1 Components

```
Browser (page from wwwroot)            ExpenseSplitter.Web (adapter)                ExpenseSplitter (v2.0.0 engine)
-----------------------------          ------------------------------------         -------------------------------
state: names, expenses (memory)  --->  POST /api/calculate                    --->  dotnet ExpenseSplitter.dll
builds the engine input document       checks: Host, Origin, method,                (no arguments, no shell)
shows results, transfers, errors       Content-Type, size <= 64 KiB                 stdin: request body, unchanged
                                 <---  200 + stdout   (exit 0)               <---  stdout / stderr / exit code
                                       422 + stderr   (exit 2)
                                       5xx adapter error (timeout, crash)
                                       GET/HEAD static files from wwwroot only
```

- **Process boundary (W1).** The adapter starts the engine as a child process for each request. It is exactly the console product that the 84 cases verify; the adapter never sees its internals. The cost is about 50–80 ms per calculation, which is invisible behind the 300 ms debounce.
- **Engine location.** `ExpenseSplitter.Web.csproj` references `ExpenseSplitter.csproj`, so the engine DLL is copied next to the adapter. The adapter resolves it relative to its own assembly, never from request data or the environment.
- **No duplicated logic (NFR-8).** The adapter does not parse amounts, validate expenses or look inside results. The page only formats numbers and builds the document.

### 5.2 HTTP contract

| Request | Response |
|---|---|
| `GET /`, `GET /<file>` under `wwwroot` (`.html`, `.css`, `.js`, `.svg`) | 200 with the file, correct `Content-Type`, `Cache-Control: no-store` |
| `HEAD` of the same | Headers only |
| `POST /api/calculate`, `Content-Type: application/json`, body ≤ 64 KiB | Engine exit 0: **200**, body = engine standard output bytes. Engine exit 2: **422**, body = engine error document bytes. `Content-Type: application/json; charset=utf-8` |
| Body over 64 KiB | **413** `REQUEST_TOO_LARGE`; the engine is not started (this also keeps KL-1 out of reach) |
| Other `Content-Type` | **415** `UNSUPPORTED_MEDIA_TYPE` |
| Other method on a known path | **405** `METHOD_NOT_ALLOWED`, with `Allow` |
| Unknown path, traversal, hidden file, file outside `wwwroot`, any path through a symbolic link (including `wwwroot` itself; added in WB1′) | **404** `NOT_FOUND` |
| `Host` other than `127.0.0.1:<port>` or `localhost:<port>` | **403** `FORBIDDEN_HOST`, or the 404 that `HttpListener` itself sends for a host that doesn't match its prefix (protects against DNS rebinding; amended with API-10) |
| `POST` with an `Origin` other than the page's own | **403** `FORBIDDEN_ORIGIN` |
| Engine runs longer than 5 s, crashes, or exits with another code | **504** `ENGINE_TIMEOUT` (process tree killed) or **502** `ENGINE_FAILURE` |

Adapter errors use the engine's error shape, `{"error":{"code":"...","message":"..."}}`, so the page handles one format. Every response carries `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`. No CORS headers are sent.

### 5.3 Running it

```sh
dotnet run --project src/ExpenseSplitter.Web -c Release            # http://127.0.0.1:5180
dotnet run --project src/ExpenseSplitter.Web -c Release -- --port 5181
```

The only argument is `--port` (1024–65535). The address is always 127.0.0.1. The console program still accepts no arguments (AC-33).

### 5.4 What the adapter must never do (reviewed, and tested by API-7 to API-12)

No endpoint runs anything other than the engine; no request value becomes a path, argument or environment variable; no access to `evidence/`, `factory/`, `acceptance/`, the repository or the file system outside `wwwroot`; no directory listings; no logging of request bodies; no network access beyond the loopback listener.

## 6. Frontend design

### 6.1 State and the engine document

```
state = { participants: [{ id, name }], expenses: [{ key, description, amountMinor (string), payerId, mode, selected: [id], weights: { id: "weight" } }], nextId }
```

- IDs are assigned 1, 2, 3, … in creation order and never reused in a session. The engine sees only IDs; names stay in the page.
- The document sent is `{"participants":[ids],"expenses":[{"payerId","amount","split"?}],"settle":true}`. It is compact JSON with keys in exactly that order; `participants` and every split list are in ascending ID order; expenses are in list order; a split is `{"type":"equal","participants":[...]}` or `{"type":"weighted","weights":[{"participantId","weight"}]}`. UI-20 checks the exact text. Amounts and weights are inserted as digit strings, never through JavaScript `Number`, so values up to 9223372036854775807 stay exact.
- Responses are parsed with a reviver that keeps the number's source text (`JSON.parse` with source access), then formatted as text.
- With no participants the page shows the empty state and sends nothing. With participants and no expenses it still asks the engine (all zero).

### 6.2 Amount conversion (W3, FR-31)

Input must match `^\d{1,17}(\.\d{1,2})?$` after trimming (a comma or spaces are rejected with a message). Minor units = integer part × 100 + fraction padded to 2 digits, done on strings. It must be at least 0.01 and at most 92233720368547758.07. Display: thousands separated by commas, 2 decimals (`46,116,860,184,273,879.04`). Balances: `+229.26` with "gets back", `−49.44` (U+2212) with "owes", `0.00` with "settled".

### 6.3 Engine errors in plain words (FR-29)

| Code | Banner text |
|---|---|
| `TOTAL_OVERFLOW` | The expenses add up to more than the largest supported total (92,233,720,368,547,758.07). |
| `WEIGHT_OVERFLOW` | The weights of one expense add up to more than the supported maximum. |
| `OUT_OF_RANGE` | An amount or weight is larger than supported. |
| `INVALID_WEIGHT`, `EMPTY_SPLIT`, `UNKNOWN_SPLIT_PARTICIPANT`, `DUPLICATE_SPLIT_PARTICIPANT`, `UNKNOWN_PAYER`, `NON_POSITIVE_EXPENSE`, `DUPLICATE_PARTICIPANT`, `NO_PARTICIPANTS`, `INVALID_PARTICIPANT_ID`, `INVALID_SCHEMA`, `INVALID_JSON` | Specific sentence per code (the form prevents these, so they indicate a defect) |
| Adapter codes, network failure | "The calculator is not responding. Your data is still here; try again." |

The banner shows the code in small type, keeps the previous results greyed out and labelled "Out of date", and clears on the next successful calculation.

### 6.4 Visual design

- **Look:** calm, light interface with a dark mode that follows the system. System font stack, 8-pixel spacing grid, 12-pixel rounded cards with a subtle border, one accent colour (indigo `#4f46e5`, `#818cf8` in dark mode). Amounts use tabular figures.
- **Balance colours:** "gets back" in green `#0aac23`, "owes" in coral `#dc3c3d`, each with a sign, a word and an icon, never colour alone. Each balance row has a thin diverging bar around a centre line, scaled to the largest absolute balance.
- **Layout from 1024 px:** header (title, "Demo" badge, **Load demo**, **Start empty**). Left column: People card, Expenses card. Right column, sticky: Results card (total, balances, settle-up).
- **Layout below 1024 px:** one column in the order People, Expenses, Results; a sticky bottom bar shows the total and "3 transfers" and jumps to Results. The expense dialog becomes a full-screen sheet. Touch targets are at least 44 px.
- **Expense dialog:** native `<dialog>`. Fields: description, amount (`inputmode="decimal"`), paid by (`<select>`), split mode (segmented radio group), then either the people checklist or a weight input per person, each showing the person's resulting part as "share decided by the calculator" (no preview numbers, NFR-8).
- **Mockup:** `mockup/index.html` shows the demonstration scenario at both sizes with the numbers returned by the engine. It is a static design reference, not application code.

## 7. Demonstration scenario "Weekend trip" (FR-28)

Participants: Alex (1), Blake (2), Casey (3), Drew (4). Names are fictional.

| Expense | Amount | Paid by | Split |
|---|---|---|---|
| Cabin rental | 480.00 | Alex | Everyone |
| Groceries | 186.30 | Blake | Selected: Alex, Blake, Casey |
| Fuel | 60.00 | Casey | By weight: Casey 2, Drew 1, Alex 1 |
| Dinner | 214.55 | Drew | Everyone |

Engine result (v2.0.0, `settle: true`): total 940.85. Alex paid 480.00, share 250.74, gets back 229.26. Blake paid 186.30, share 235.74, owes 49.44. Casey paid 60.00, share 265.74, owes 205.74. Drew paid 214.55, share 188.63, gets back 25.92. Transfers: Blake pays Alex 49.44; Casey pays Alex 179.82; Casey pays Drew 25.92.

## 8. Factory impact (minimal)

| # | Change | Files | Why it is needed |
|---|---|---|---|
| F4 | **Maker scope.** Add `src/ExpenseSplitter.Web` to the maker's directories. Accept `.cs` files there and in the test directory, and `.html`, `.css`, `.js`, `.svg` files only under `src/ExpenseSplitter.Web/wwwroot/`, each at most 256 KiB. `ExpenseSplitter.Web.csproj` is a fixed, protected file. | `factory/lib.mjs` | Without it the frontend is discarded |
| F5 | **Frozen engine (W2).** Remove `src/ExpenseSplitter` from the maker's directories for this change and export it from the **baseline** for every build. A workspace in which an engine file differs from the baseline fails the attempt with feedback ("the engine is read-only"). Build the web project in the existing SDK sandbox in addition to the console project. | `factory/lib.mjs`, `factory/run.mjs`, `factory/verify.mjs` | Guarantees NFR-8 and NFR-12 by construction; the 84 console cases then verify an engine that is provably v2.0.0 |
| F6 | **Web acceptance stage**, after the console cases and before unit tests. (1) Start the adapter in the existing runtime image with the existing hardening: `--network none`, read-only, non-root, no capabilities, build output mounted read-only. (2) Start a pinned Playwright container with `--network container:<app>` (it shares only the app's loopback; verified on this machine: the namespace has only `lo` and no route), read-only, non-root, no capabilities, with the baseline's `acceptance/web/` and the trusted `node_modules` mounted read-only and an empty results directory as the only writable mount. (3) Run the specs with one worker, no retries and `forbidOnly`. (4) The verifier parses the JSON report and accepts only if the test IDs are exactly those declared in `acceptance/web/suite.json` (`expectedCaseCount`), each executed once, all passed, none skipped. (5) Evidence: `web-acceptance.json` (per-case status, duration, failure message) and failure screenshots, checked to be PNG. Stage timeout 5 minutes, 30 seconds per case. Failure messages go back to the maker like console failures. | new `factory/web-verify.mjs`, `factory/run.mjs`, `factory/lib.mjs` (one new pinned image) | Black-box, independent acceptance of the API and the page, with candidate JavaScript running only inside the sandbox |
| F7 | **Preflight.** The Playwright image is present at its digest; `@playwright/test` matches the image version; the shared namespace has only loopback; a probe page cannot fetch an outside address; the app container cannot write to its output or root file system. | `factory/preflight.mjs` | Same proof standard as the existing sandbox checks |
| F8 | **Review.** Include web files and the web project file in the Codex bundle; add the NFR-9 checklist to the review prompt. Severities and blocking rules unchanged. | `factory/review.mjs` | The reviewer must see the whole candidate |
| F9 | **Traceability.** Read requirement references from `acceptance/web/suite.json` as well as `acceptance/cases.json`. | `scripts/check-traceability.mjs` | Otherwise FR-22 to FR-31 have no traced tests and `check:trace` fails |
| F10 | **Self-tests and dependency.** Tests for F4–F6 (scope, frozen engine, suite shape, skipped or flaky or missing cases rejected). `@playwright/test` pinned exactly as a dev dependency. | `factory/factory.test.mjs`, `package.json`, `package-lock.json` | Every factory change is tested, like F1–F3 |

Baseline author files (not factory code): `src/ExpenseSplitter.Web/ExpenseSplitter.Web.csproj` (net10.0, references the engine project, `InternalsVisibleTo` for the test project), a `ProjectReference` from the test project to the web project so adapter logic can be unit-tested, the solution entry, `acceptance/web/suite.json` and the Playwright specs.

**Unchanged:** maker tools and permissions, `MAX_ATTEMPTS = 3`, the existing stage timeouts, the console verifier and its 84 cases, the unit harness (`TestHarness.cs`) and the 52 tests, Docker hardening, the two existing pinned images, the Codex read-only review, protected-path integrity (extended to the new fixed files), evidence sanitization. The Factory Dashboard is not changed by this change; showing the new stage there is an optional follow-up outside the factory.

Pipeline per attempt after the change: Claude Code → build (console + web) → console acceptance (84) → web acceptance (34) → unit tests → Codex review.

## 9. Delivery slices (W7)

| Slice | Requirements activated | New cases (suite size) | Content |
|---|---|---|---|
| W-S1 `add-web-adapter` | FR-22, FR-30, NFR-8, NFR-9, NFR-12, TC-5 | API-1 to API-14 (14) | Adapter, static serving, security; the page may be a placeholder |
| W-S2 `add-web-interface` | FR-23 to FR-29, FR-31, NFR-10, NFR-11 | UI-1 to UI-20 (34) | The interface |

Each slice gets its own baseline (WB1 with F4–F10, WB2), readiness checks, approval and factory run. Expected factory time per slice: 5–20 minutes; the web stage adds about 1–2 minutes per attempt.

## 10. Risks

| # | Risk | Likelihood / impact | Mitigation |
|---|---|---|---|
| R1 | Browser tests are flaky (timing) | Medium / medium | Playwright auto-waiting, one worker, no retries but deterministic waits on the network response; the engine is deterministic. Flakes fail the attempt visibly instead of passing silently. |
| R2 | `HttpListener` behaves differently on Linux | Low / medium | The adapter runs in the same Linux image in tests as in the factory; API-1 to API-14 exercise it there. |
| R3 | Large Playwright image and version drift | Certain / low | Pinned by digest and checked by preflight; documented in the README prerequisites. |
| R4 | The maker computes previews in JavaScript (duplicate logic) | Medium / medium | UI-20 replaces engine responses with sentinel values and requires the page to show exactly those; review checklist; requirement NFR-8. |
| R5 | Candidate JavaScript attacks the test environment | Low / high | Runs only in the Playwright container with no network beyond the app's loopback, read-only, no capabilities, one empty writable directory whose output is type-checked. |
| R6 | Users confuse "Everyone" with "Selected people" ticking everyone (rule 11) | Medium / low | Hint text in the dialog: "Everyone shares it in the group pool; ticking everyone rounds this expense on its own." |
| R7 | Child process per request is slow on some machines | Low / low | 300 ms debounce; only the latest response is applied. |
| R8 | KL-1 reachable through the UI | — | The 64 KiB request limit (413) prevents oversized input from reaching the engine. |
