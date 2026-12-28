# Factory dashboard

A local, read-only web page that shows the factory's evidence: every run, accepted or rejected, with its attempts and stop condition, pipeline stages, durations, acceptance and unit-test results, Codex findings, known-defect experiments, capability progress, baseline readiness, preflight and sandbox checks.

## Open it

```sh
node dashboard/serve.mjs
```

The command starts a server on `http://127.0.0.1:4178/` and opens it in your browser. Use `--no-open` to skip opening the browser, and `--port <n>` to choose another port. Use Node.js 22.20 or later; the factory runs used 24.21.0. Press Ctrl+C to stop.

## Presentation mode

Click **Start demo** in the header, or open `http://127.0.0.1:4178/demo.html`. Seven full-screen screens for a recorded walkthrough: project and requirement, architecture, successful runs, the rounding-defect experiment, product evolution, rejected runs, and the v2.0.0 result.

- Navigate with **Previous** / **Next**, the arrow keys, Page Up / Page Down, Home / End, or the progress bar. `demo.html#3` opens screen 3. **F** toggles full screen.
- Every value comes from the same read-only export (`/api/evidence`, built by `dashboard/presentation.mjs`). Screens that replay past executions carry a "Recorded evidence" label; the timeline replay is a compressed playback of recorded durations, not a live run. Durations the runner did not record are shown as not recorded.
- The result screen shows acceptance case AC-83 (pooled, equal and weighted expenses with settlement): its input from the verifier's baseline commit and the output recorded by the v2.0.0 release verification.
- Laid out for 1920×1080; smaller windows scroll.

## Refresh the evidence

The page rebuilds its data from the repository on every load and every time you click **Refresh evidence**. Tick **Auto-refresh** to reload every 15 seconds while a factory run is in progress. A run directory that has no run record yet is shown as in progress or interrupted.

To print the exported data without the server:

```sh
node dashboard/export.mjs > factory-evidence.json
```

The run history counts accepted and rejected runs and can be filtered to either. Capabilities whose plan status says "Deferred" are marked as deferred.

## What it reads

- `evidence/`: the sanitized evidence committed to Git (run records, verification, unit tests, review, experiments, baseline readiness, reviewer permission probes). It never reads `evidence-raw/`, logs, prompts or process output.
- `docs/qa/preflight.json`, `docs/mvp-capability-plan.md`, the constants in `factory/lib.mjs`, and Git refs, read with `git --no-optional-locks`.

The export copies only the fields the page shows and scrubs every string again, replacing your home directory, user name and email addresses. Values the evidence doesn't contain are shown as "not recorded", "no evidence" or "not run". Nothing is estimated.

## Safety

- It binds to `127.0.0.1` only, accepts only `GET` and `HEAD`, and serves only `dashboard/public/` plus `/api/evidence`.
- It has no endpoint that runs agents, the factory or Git commands that write.
- It writes no files, so it doesn't make the working tree dirty and doesn't affect a running factory.
- `dashboard/` isn't one of the factory's protected paths and has no dependencies.

## Tests

```sh
node --test dashboard/dashboard.test.mjs
```
