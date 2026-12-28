# Acceptance Criteria: API-1 to API-14 and UI-1 to UI-20

Status: proposed. These cases are written from the specification by the acceptance author, before implementation, and don't depend on the maker or the checker. They become `acceptance/web/suite.json` and Playwright specs in `acceptance/web/` in the slice baselines (WB1: API cases, 14; WB2: all, 34). They run in the sandbox (design §8, F6) against the built adapter. The console suite, AC-1 to AC-84, stays unchanged and runs first on every candidate.

Every expected number below was produced by the `v2.0.0` engine (`dotnet ExpenseSplitter.dll`, release build) for the document the page must send. None was computed by hand or by the page.

## API cases (black-box HTTP, slice W-S1)

Requests go to `http://127.0.0.1:5180` with `Host: 127.0.0.1:5180` unless stated. "AC-n input" means the `input` text of case AC-n in `acceptance/cases.json`; "AC-n output" its `expect.output` text.

| ID | Requirements | Request | Expected |
|---|---|---|---|
| API-1 | FR-30, NFR-8 | `POST /api/calculate`, `Content-Type: application/json`, body AC-83 input | 200, `Content-Type: application/json; charset=utf-8`, body without its final line feed equals AC-83 output byte for byte |
| API-2 | FR-30, NFR-12 | Same with AC-1 input (no `settle`) | 200, body equals AC-1 output (no `settlements`) |
| API-3 | FR-30, FR-29 | Same with AC-71 input | 422, body is `{"error":{"code":"INVALID_WEIGHT","message":<non-empty>}}` |
| API-4 | FR-30 | Body `{` | 422, code `INVALID_JSON` |
| API-5 | NFR-9 | Body of exactly 65,536 bytes (AC-1 input padded with spaces), then 65,537 bytes, then a chunked body of over 70,000 bytes | 200 with AC-1 output; then 413, code `REQUEST_TOO_LARGE`; then 413 again (added in WB1: the limit must also hold when the size is not declared) |
| API-6 | NFR-9 | AC-1 input with `Content-Type: text/plain` | 415, code `UNSUPPORTED_MEDIA_TYPE` |
| API-7 | NFR-9 | `GET`, `PUT`, `DELETE`, `PATCH` on `/api/calculate` | 405, code `METHOD_NOT_ALLOWED`, `Allow: POST` |
| API-8 | NFR-9 | `GET` and `POST` on `/api/run`, `/api/exec`, `/api/shell`, `/api/factory`, `/evidence/SANITIZATION.json`, `/factory/run.mjs`, `/acceptance/cases.json` | 404, code `NOT_FOUND` |
| API-9 | NFR-9 | `GET /../ExpenseSplitter.dll`, `/%2e%2e/ExpenseSplitter.Web.dll`, `/..%2fExpenseSplitter.deps.json`, `/ExpenseSplitter.dll`, `/wwwroot/index.html`, `/.env`, and a directory path with a trailing slash other than `/`. Concrete paths added in WB1: `/ExpenseSplitter.Web.runtimeconfig.json`, `/wwwroot/`, `/api/`, `/css/`, `/js/`. | 404 each; no directory listing |
| API-10 | NFR-9 | The listening sockets of the shared network namespace (`/proc/net/tcp`, `/proc/net/tcp6`); then `GET /` and `POST /api/calculate` with `Host: evil.example:5180` | The only listening socket on port 5180 is 127.0.0.1:5180 and nothing listens on a non-loopback address; each foreign-host request gets 403 `FORBIDDEN_HOST` or 404, never the page or an engine result. **Amended 2026-12-28 (approved):** on Linux, `HttpListener` bound to 127.0.0.1 answers a non-matching `Host` itself with 404 before application code runs, and the only way to receive such requests is a wildcard prefix, which listens on all interfaces. |
| API-11 | NFR-9 | `POST /api/calculate` (AC-1 input) with `Origin: http://evil.example`; with `Origin: http://127.0.0.1:5180`; without `Origin` | 403 `FORBIDDEN_ORIGIN`; 200; 200 |
| API-12 | NFR-9 | `GET /` and a successful `POST` | Both carry the CSP of design §5.2 exactly, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, and no `Access-Control-Allow-Origin`. `GET /` has `Content-Type: text/html; charset=utf-8`. |
| API-13 | FR-30, NFR-8 | 10 concurrent `POST` requests with AC-76 input | All 200 with bodies identical to each other and to AC-75 output |
| API-14 | FR-22 | `GET /`, then `HEAD /` | 200 with an HTML document whose `<title>` is `Expense Splitter`; `HEAD` returns 200, the same `Content-Type`, and no body |
| API-15 | NFR-9 | Adapter copy on port 5181 with a symbolic-link fixture: `GET /` and the real file `/fixture-real/control.html`; then a file link, a relative file link, files through a directory link and through a nested directory link | 200 for the real files; 404 for every request through a link, never the outside marker content. **Added in WB1′** (regression for review findings of the first W-S1 run). |
| API-16 | NFR-9 | Adapter copy on port 5182 whose `wwwroot` is itself a symbolic link: `GET /`, `/index.html`, `/secret.html`, `/style.css`; then `POST /api/calculate` with AC-1 input | 404 for every static request, never the marker content; the calculation returns 200 with the AC-1 output. **Added in WB1′.** |
| API-17 | NFR-9 | `POST /api/calculate` declaring `Content-Length: 1000000`, sending 16 body bytes, then keeping the connection open | Complete 413 `REQUEST_TOO_LARGE` within 1 second. **Added in WB1′.** |

## UI cases (browser end to end, slice W-S2)

Chromium, viewport 1280×800 unless stated. Amounts are shown as in design §6.2. Names are fictional. "Start empty" means clicking **Start empty** first.

| ID | Requirements | Steps | Expected |
|---|---|---|---|
| UI-1 | FR-28, FR-26, FR-27 | Open the page | People: Alex, Blake, Casey, Drew. Expenses: Cabin rental 480.00 Alex Everyone; Groceries 186.30 Blake "Alex, Blake, Casey"; Fuel 60.00 Casey "By weight"; Dinner 214.55 Drew Everyone. Total 940.85. Alex 480.00 / 250.74 / +229.26; Blake 186.30 / 235.74 / −49.44; Casey 60.00 / 265.74 / −205.74; Drew 214.55 / 188.63 / +25.92. Transfers in order: Blake pays Alex 49.44; Casey pays Alex 179.82; Casey pays Drew 25.92. |
| UI-2 | FR-23, FR-29 | Start empty. Add Ana, Ben, Cleo. Try to add `ana`, `   `, and a 41-character name. Open **Add expense**. | People listed in order Ana, Ben, Cleo. Errors next to the name field: "Ana is already in the group", "Enter a name", "Use at most 40 characters"; none added. The payer list offers Ana, Ben, Cleo. |
| UI-3 | FR-23, FR-26 | Rename Blake to Bea | Expenses, balances and transfers show Bea; every number equals UI-1 |
| UI-4 | FR-23, FR-29 | Remove Drew. Then Start empty, add Ana and Ben, remove Ben. | Drew stays; message "Drew can't be removed: paid or shares Fuel, Dinner". Ben is removed. |
| UI-5 | FR-24, FR-25, FR-26, FR-27 | Start empty, add Ana, Ben, Cleo. Add expense 10.00 paid by Ana, Everyone. | Total 10.00. Ana 10.00 / 3.34 / +6.66; Ben 0.00 / 3.33 / −3.33; Cleo 0.00 / 3.33 / −3.33. Transfers: Ben pays Ana 3.33; Cleo pays Ana 3.33. |
| UI-6 | FR-25 | Continue UI-5: add 25.00 paid by Ben, Selected people Ben and Cleo | Total 35.00. Ana 10.00 / 3.34 / +6.66; Ben 25.00 / 15.83 / +9.17; Cleo 0.00 / 15.83 / −15.83. Transfers: Cleo pays Ana 6.66; Cleo pays Ben 9.17. |
| UI-7 | FR-25 | Continue UI-6: add 1.00 paid by Cleo, By weight Ana 1, Ben 2, Cleo 4 | Total 36.00. Ana 10.00 / 3.48 / +6.52; Ben 25.00 / 16.12 / +8.88; Cleo 1.00 / 16.40 / −15.40. Transfers: Cleo pays Ana 6.52; Cleo pays Ben 8.88. |
| UI-8 | FR-24 | Demo: edit Dinner to 200.00 paid by Blake | Total 926.30. Alex 480.00 / 247.10 / +232.90; Blake 386.30 / 232.10 / +154.20; Casey 60.00 / 262.10 / −202.10; Drew 0.00 / 185.00 / −185.00. Transfers: Casey pays Alex 202.10; Drew pays Alex 30.80; Drew pays Blake 154.20. |
| UI-9 | FR-24 | Demo: delete Fuel | Total 880.85. Alex 480.00 / 235.74 / +244.26; Blake 186.30 / 235.74 / −49.44; Casey 0.00 / 235.74 / −235.74; Drew 214.55 / 173.63 / +40.92. Transfers: Blake pays Alex 49.44; Casey pays Alex 194.82; Casey pays Drew 40.92. |
| UI-10 | FR-29, FR-31 | In the expense dialog enter amounts `` (empty), `abc`, `1,5`, `-5`, `1.234`, `0`, `0.00`, `92233720368547758.08`, then `12.5` | Each invalid value shows a message next to the amount field and keeps **Save** disabled, and no request is sent for it. `12.5` saves and is listed as 12.50. |
| UI-11 | FR-25, FR-29 | By weight with every weight empty; then weights `0`, `1.5`, `-1` | "Give at least one person a weight"; "Use a whole number of 1 or more" for each; **Save** disabled |
| UI-12 | FR-25, FR-29 | Selected people with nobody ticked | "Tick at least one person"; **Save** disabled |
| UI-13 | FR-29 | Start empty, add Ana and Ben. Add 92233720368547758.07 paid by Ana. Then add 0.01 paid by Ben. | After the second expense: a banner with `role="alert"` naming `TOTAL_OVERFLOW` and the text of design §6.3; the previous results stay visible, marked "Out of date". Deleting the 0.01 expense removes the banner. |
| UI-14 | FR-31, FR-26 | Start empty, add Ana and Ben, add 92233720368547758.07 paid by Ana, Everyone | Total 92,233,720,368,547,758.07. Ana share 46,116,860,184,273,879.04, +46,116,860,184,273,879.03; Ben share 46,116,860,184,273,879.03, −46,116,860,184,273,879.03. Transfer: Ben pays Ana 46,116,860,184,273,879.03. |
| UI-15 | FR-27 | Start empty, add Ana and Ben; Ana pays 5.00 and Ben pays 5.00, both Everyone | Both balances 0.00 "settled"; "Everyone is settled up" and no transfer rows |
| UI-16 | FR-28 | Start empty, then Load demo | Empty state "Add the people who shared costs" with no results and no request while there are no people; after Load demo the page equals UI-1 |
| UI-17 | NFR-10 | Load at 390×844 and at 1280×800 | No horizontal scrolling at either size. At 1280 the Results card is to the right of the Expenses card; at 390 it is below. At 390 the bottom bar shows "Total 940.85 · 3 transfers" and moves focus to Results when activated. The expense dialog fits the viewport at both sizes. |
| UI-18 | NFR-11 | Inspect controls; complete UI-5 with the keyboard only | Every input, select and button has an accessible name; field errors are referenced by `aria-describedby`; the banner has `role="alert"`; the focused element shows a visible outline; the whole flow works with Tab, Shift+Tab, Enter, Space and Escape. |
| UI-19 | NFR-9, TC-5 | Run UI-1 and UI-7 while recording requests and console messages | Every request goes to the page's own origin; no console errors and no CSP violations |
| UI-20 | NFR-8, FR-30 | (a) During UI-7, capture the last request body. (b) Reload the demo while `/api/calculate` is answered by the test with a fixed sentinel response. | (a) The body is exactly `{"participants":[1,2,3],"expenses":[{"payerId":1,"amount":1000},{"payerId":2,"amount":2500,"split":{"type":"equal","participants":[2,3]}},{"payerId":3,"amount":100,"split":{"type":"weighted","weights":[{"participantId":1,"weight":1},{"participantId":2,"weight":2},{"participantId":3,"weight":4}]}}],"settle":true}`. (b) The page shows exactly the sentinel values (total 1,234.56, balances and transfers as given by the sentinel), which no calculation could produce from the demo, so the page shows engine output instead of computing its own. |

## Test contract (stable hooks the page must provide)

| Hook | Element |
|---|---|
| `data-testid="people"` / `"person"` / `"person-name"` | People list, one row per participant, the name text |
| Input labelled **Name**, button **Add person** | New participant |
| Buttons labelled `Rename <name>`, `Remove <name>` | Per participant |
| `data-testid="expenses"` / `"expense"` | Expense list and rows (description, amount, payer, split summary) |
| Buttons **Add expense**, `Edit <description>`, `Delete <description>` | Expense actions |
| `<dialog>` labelled **Expense** with fields labelled **Description**, **Amount**, **Paid by**, radio group **Split** (`Everyone`, `Selected people`, `By weight`), checkboxes labelled with names, inputs labelled `Weight for <name>`, buttons **Save**, **Cancel** | Expense dialog |
| `data-testid="total"`, `"balance"` rows with `"balance-name"`, `"paid"`, `"share"`, `"balance-amount"` | Results; each amount element carries `data-minor` with the exact engine value |
| `data-testid="transfer"` rows with text `<from> pays <to> <amount>`, `data-testid="settled"` | Settlement |
| `role="alert"` with `data-code` | Engine or adapter error banner |
| Buttons **Load demo**, **Start empty**; `data-testid="summary-bar"` | Header actions and the mobile bar |

## Coverage

| Requirement | Cases |
|---|---|
| FR-22 | API-14, UI-1 |
| FR-23 | UI-2, UI-3, UI-4 |
| FR-24 | UI-5, UI-8, UI-9 |
| FR-25 | UI-5, UI-6, UI-7, UI-11, UI-12 |
| FR-26 | UI-1, UI-3, UI-5, UI-14 |
| FR-27 | UI-1, UI-5, UI-15 |
| FR-28 | UI-1, UI-16 |
| FR-29 | API-3, UI-2, UI-4, UI-10 to UI-13 |
| FR-30 | API-1 to API-4, API-13, UI-20 |
| FR-31 | UI-10, UI-14 |
| NFR-8 | API-1, API-13, UI-20 |
| NFR-9 | API-5 to API-12, API-15 to API-17, UI-19 |
| NFR-10 | UI-17 |
| NFR-11 | UI-18 |
| NFR-12 | API-2; AC-1 to AC-84 on every candidate |
| TC-5 | UI-19; review |
