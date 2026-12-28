# Factory Roadmap

This roadmap keeps the architectural decisions from the first factory proposal that are deferred for the course assignment. None of these items is installed or verified.

## 1. Full G0–G8 framework adaptation

Install the complete Project Factory lifecycle and adapt its gates to .NET:
- `check-acceptance-methods` with an `acceptance-test` method configured under `acceptance.tokens` in `quality/telemetry.config.json`. The upstream template uses an `acceptanceArtifacts` key that the checker does not read.
- `check-trajectory` tracking modules under `src/`.
- `check-factory-integrity` extended to cover `package.json`, hook implementations, the runner, and the acceptance suite.
- `qa-verify` and `gate-status` using console-oriented checks.
- Pre-commit and commit-message hooks running `dotnet format` and `dotnet build`.
- Project Factory agent prompts rewritten for a .NET console application.

## 2. Coverage and process-health ratchets

- Convert .NET coverage output into the summary format read by `check-coverage-ratchet`.
- Teach `check-process-ratchet` to recognize `.cs` files.
- Keep the process ledger in `trace/ledger.jsonl`.

## 3. Evidence hash chains

- Link evidence bundles in a hash chain.
- Add a separate command that verifies the chain and every file in each bundle.

## 4. Persistent attempt counters

- Store the attempt count outside the running process so that a restart cannot reset it.
- Require a new approval to start another run after attempts are exhausted.

## 5. Automated approval infrastructure

- Record each approval with the hashes of the approved artifacts.
- Have the runner refuse a stage when the approval is missing or stale.
- Add checkpoints for factory setup, freezing the acceptance tests, and escalation.

## 6. Full CI/CD integration

- Run build, acceptance tests, traceability, and evidence verification in GitHub Actions with .NET and Node.js.
- Verify acceptance tests against the protected baseline on every change.

## 7. Self-improvement mechanisms

- Enable the Project Factory correction intake, process auditor, and improvement proposals.
- Record factory adaptations in `factory-lock.json` and `RULES-CHANGELOG.md`.

## 8. Browser-related quality gates

- Visual fidelity, accessibility, Playwright end-to-end tests, and demo recordings apply only if the product gains a graphical interface.
- For the console application, a future proof pack could store recorded console sessions for representative scenarios.

## 9. Stronger isolation and review

- Run the implementation agent inside a container with only its workspace mounted.
- Done: candidates are built and run in Docker containers without network access and with resource limits (see FAC-4 in `docs/factory-requirements.md`).
- Extend the Codex review into multi-reviewer gates with adversarial verification of findings.
