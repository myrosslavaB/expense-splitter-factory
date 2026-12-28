## Purpose

A local HTTP adapter that serves the web interface and passes calculation requests to the unchanged v2.0.0 console engine through its JSON contract, with a minimal and closed attack surface.

## ADDED Requirements

### Requirement: FR-22
The application SHALL satisfy FR-22: Serve a local single-page interface on the loopback interface that uses the engine for every calculation. Verification: acceptance-test.

#### Scenario: Page served
- **WHEN** the browser requests `/` (API-14)
- **THEN** the adapter returns the HTML page titled Expense Splitter

### Requirement: FR-30
The application SHALL satisfy FR-30: `POST /api/calculate` passes the request body to the engine on standard input unchanged and returns the engine's standard output (200) or error document (422) unchanged. Verification: acceptance-test.

#### Scenario: Same result as the console
- **WHEN** the AC-83 input is posted (API-1)
- **THEN** the response is 200 and its body equals the AC-83 expected output

#### Scenario: Engine rejection passed through
- **WHEN** the AC-71 input is posted (API-3)
- **THEN** the response is 422 with the error code `INVALID_WEIGHT`

### Requirement: NFR-8
The application SHALL satisfy NFR-8: Every amount, share, balance and transfer shown comes from an engine response; the adapter and the page contain no splitting, rounding, balance or settlement calculation; the engine source is unchanged from v2.0.0. Verification: acceptance-test.

#### Scenario: Page shows engine output only
- **WHEN** the calculation endpoint answers with a sentinel result (UI-20)
- **THEN** the page shows exactly the sentinel values

### Requirement: NFR-9
The application SHALL satisfy NFR-9: The adapter listens on 127.0.0.1 only, checks Host and Origin, allows only GET and HEAD for static files and POST for the calculation endpoint, limits request bodies to 64 KiB, runs only the fixed engine executable without arguments or a shell under a 5-second timeout, serves files only from wwwroot, sends a strict Content Security Policy and loads nothing from other origins. Verification: acceptance-test.

#### Scenario: Oversized request
- **WHEN** a request body of 65,537 bytes is posted (API-5)
- **THEN** the response is 413 `REQUEST_TOO_LARGE` and the engine is not started

#### Scenario: No execution or evidence endpoints
- **WHEN** `/api/run`, `/api/exec`, `/factory/run.mjs` or `/evidence/SANITIZATION.json` is requested (API-8)
- **THEN** the response is 404

#### Scenario: Foreign host
- **WHEN** a request carries `Host: evil.example:5180` (API-10)
- **THEN** the response is 403 `FORBIDDEN_HOST` or 404, never the page or an engine result

#### Scenario: Loopback only
- **WHEN** the listening sockets of the adapter's network namespace are read (API-10)
- **THEN** the only listening socket on port 5180 is 127.0.0.1:5180 and nothing listens on a non-loopback address

### Requirement: NFR-12
The application SHALL satisfy NFR-12: The console program, its 84 acceptance cases and the 52 existing unit tests are unchanged and keep passing. Verification: acceptance-test.

#### Scenario: Console contract over HTTP
- **WHEN** the AC-1 input is posted (API-2)
- **THEN** the body equals the AC-1 expected output, with no settlements
