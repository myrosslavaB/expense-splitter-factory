# Expense Splitter

A .NET 10 console application built with a minimal Project Factory setup. Current release: `v2.0.0`.

Expense Splitter reads one JSON document from standard input with participants and the expenses they paid, and writes each participant's paid amount, share and balance as JSON. All amounts are integer minor units.

- An expense without a `split` is shared equally by the whole group (pooled, as in v1).
- An expense with an `equal` split is shared by the listed participants; a `weighted` split shares it in proportion to positive integer weights. Remaining units go by largest remainder, ties to the lower ID.
- With `"settle": true` the output also lists the transfers that settle every balance.
- Invalid input ends with exit code 2 and an error document on standard error.

The full contract is in `docs/requirements.md`. Every input valid in v1 gives byte-identical output in v2.

```sh
echo '{"participants":[1,2],"expenses":[{"payerId":1,"amount":1000}],"settle":true}' | dotnet run --project src/ExpenseSplitter -c Release
```

## Releases

| Release | Content | Evidence |
|---|---|---|
| `v1.0.0` | Equal split of the combined total | `evidence/4e7cce8d199ceee9ce3c9fdc1b06d8284bb64f3d/` |
| `v2.0.0` | Expense-specific participants, weighted splitting, settlement | `docs/release-notes-v2.0.0.md`, `evidence/release/v2.0.0/` |

Known limitations are listed in `docs/known-limitations.md`. The Web UI initiative (OpenSpec change `add-web-interface`) is deferred: `docs/web-ui-deferred.md`.

## Course submission

The submission guide is `docs/submission/README.md`. It covers the factory architecture, agent roles and isolation boundaries, reproduction commands, the rounding-defect experiment, retry and stop-condition evidence, evidence paths and SHAs, and known limitations. The same folder has the publication plan (`publication-plan.md`) and the video script (`video-script.md`).

## Prerequisites

- .NET SDK 10
- Node.js 22.20 or later
- Git
- Claude Code, signed in, as the maker
- Codex CLI, signed in, as the reviewer
- Docker with a Linux engine, used as the sandbox for building and running candidate code. Pull the pinned images once:
  - `docker pull mcr.microsoft.com/dotnet/sdk@sha256:20ea3ff66cb468380b277c332b64cf816a385e44179a11f43fbd9385de4b0f60`
  - `docker pull mcr.microsoft.com/dotnet/runtime@sha256:5248d1fe87c7a74753b99db96a1509850cd22329285e614a2b58a21956ab785d`
  - `docker pull mcr.microsoft.com/playwright@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199` (Playwright 1.66.1, about 2 GB; used by the web acceptance stage from baseline WB1)
- `npm ci`, which installs `@playwright/test` 1.66.1 for the web acceptance stage

## Commands

```sh
npm ci
npm run build
npm run spec:validate
npm run check:trace
npm run factory:test
npm run factory:preflight
npm run acceptance-test -- --baseline <sha> --candidate <sha>
npm run factory:run -- --baseline <sha> --slice <slice-name>
```

`factory:run` needs a clean working tree and a committed baseline. It creates candidates on a `factory/<run-id>` branch and writes evidence to `evidence/`.

## Factory dashboard

```sh
node dashboard/serve.mjs
```

A local, read-only page with the runs, pipeline stages, test results, review findings and capability progress, built from `evidence/`. See `dashboard/README.md`.
