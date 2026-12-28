# Video demonstration script (2–3 minutes)

Target length is about 2 min 40 s, with roughly 360 spoken words.

**Before recording:** the presentation mode in the dashboard (`demo.html`) covers the same story on seven screens without switching applications. The Ukrainian narration for it is `docs/homework-video-script.md`.

- `git switch submission`; Docker is running and the pinned images are pulled.
- Start the dashboard: `node dashboard/serve.mjs`.
- Open two terminal tabs and the browser.
- Run each command once beforehand so the .NET and Docker caches are warm.
- Cut the waits in editing, or let them run: the defect check takes about 25 s.
- Don't show any window with the account name, email or home folder. Use a neutral terminal prompt.

| Time | Screen | Narration |
|---|---|---|
| 0:00–0:15 | `docs/submission/README.md`, section 1 diagram | "This is Expense Splitter, a .NET console app that splits shared expenses. I didn't write its code: a software factory did. I wrote the specification and the acceptance tests and approved each step." |
| 0:15–0:45 | Same diagram, then section 2 table | "Each run starts from an approved baseline commit. Claude Code is the maker: it works in a temporary folder with file tools only, no shell. The runner imports only C# sources. A deterministic verifier, loaded from the baseline so the maker can't change it, builds and runs the candidate in Docker with no network, a read-only file system and no privileges. Unit tests run there too. Then Codex reviews it read-only; a critical or high finding sends it back. That's three attempts at most." |
| 0:45–1:15 | Terminal: `npm run acceptance-test -- --baseline 4015027 --candidate 39c469e` → `REJECTED … passed=29/35`, then `--candidate 4e7cce8` → `ACCEPTED … 35/35` | "Here's the key check. This candidate has a planted rounding defect: it drops the leftover cents. The same verifier and suite reject it, 29 of 35: exactly the six cases whose totals don't divide evenly. The correct v1 candidate passes 35 of 35." |
| 1:15–1:30 | Dashboard → Known-defect experiments, side-by-side cells | "The dashboard shows the two side by side. The outlined cells are the ones that differ." |
| 1:30–2:00 | Dashboard → Runs and pipeline; switch the filter to *Accepted runs*, then *Rejected runs* | "Six runs in total. Four were accepted on the first attempt; together they became release 2.0.0, which still passes all 84 cases. Two were rejected: the web adapter that came next. All six candidates passed every acceptance case. One failed a unit test, and the review found blocking issues, mostly security, in the other five. After three attempts in each run the factory stopped with ATTEMPTS_EXHAUSTED. I kept that verdict and didn't fix the code by hand." |
| 2:00–2:20 | Dashboard → Review findings (high), then `docs/web-ui-deferred.md` | "For example, the adapter could leave the engine process running when it shuts down. The tests can't see that, but the review can. The web interface is deferred, and its open findings are documented." |
| 2:20–2:40 | Terminal: `npm run factory:preflight` summary line, then `docs/submission/README.md` section 8 | "Preflight proves the sandbox and agent boundaries on this machine. Known limitations: one input-size edge case, the deferred web UI, and the fact that review findings depend on an LLM. Everything is linked to commit SHAs and sanitized evidence in the repository. Thanks." |

**Fallback:** if a live command is slow, show the committed results instead: `evidence/experiments/v1-rounding-defect/console-runs.json` and the dashboard.
