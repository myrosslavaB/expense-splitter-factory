# Video demonstration: `factory-demo.mp4` (final)

The video is attached to the homework PR. It is not committed to the repository.

| Property | Value |
|---|---|
| Length | 1:53 (112.7 s) |
| Format | MP4, H.264 High profile, yuv420p, 30 fps |
| Resolution | 1920×1080 |
| Audio | None: no voice-over and no music |
| Language | On-screen captions in Ukrainian; dashboard screens in English |
| Source | Presentation mode of the read-only Factory Dashboard (`dashboard/public/demo.html`), recorded automatically |

**Evidence, not a live run.** Every number, SHA and verdict comes from the committed, sanitized evidence. Steps 3 to 8 carry the label «ЗАПИСАНІ ДОКАЗИ · не живе виконання» ("recorded evidence, not live execution"). Steps 1 and 2 show the factory's configuration from the repository. No factory run or AI agent was started while the video was made. The SHAs on screen are the SHAs **recorded** at run time. The public copy's SHAs are listed in [docs/publication/sha-map.md](../publication/sha-map.md).

## Timeline

Each screen fades into the next over 0.7 s. The times are when each screen is fully visible.

| Time | Step | Screen | Caption (Ukrainian, as shown) | Evidence on screen |
|---|---|---|---|---|
| 0:00–0:04 | — | Title card | FWDAYS · SOFTWARE FACTORIES · Expense Splitter · Програмна фабрика на основі Maker–Checker · Мирослава Барабаш · Домашнє завдання | Pipeline: Claude Code → Docker → Codex (Implementation → Verification → Review) |
| 0:05–0:14 | 1 / 8 | Project | Проєкт і затверджені вимоги… Поставлений реліз — v2.0.0 (46844c8). | 21 functional and 7 non-functional requirements; FAC-1 to FAC-12 |
| 0:15–0:27 | 2 / 8 | Architecture | Архітектура Maker–Checker… Не більше 3 спроб. | Maker tools, Codex flags, Docker sandbox flags, limits, preflight passed 34/34 checks |
| 0:28–0:42 | 3 / 8 | Successful runs | Результати фабрики. Відтворення записаних тривалостей етапів, а не живий запуск… | Replay of the recorded stage durations, then held still. Baseline → candidate: `4015027`→`4e7cce8` (35/35, unit 22/22), `62daac3`→`d50defe` (53/53, 31/31), `d503244`→`0f5c084` (71/71, 41/41), `fb8c8f8`→`881ccff` (84/84, 52/52) |
| 0:42–0:52 | 4 / 8 | Rounding defect | Відомий дефект округлення. Кандидат 39c469e… REJECTED, 29/35… | `39c469e` REJECTED 29/35, exit 1, failed cases AC-3, 4, 5, 7, 10, 11, baseline `4015027` |
| 0:53–1:00 | 5 / 8 | Correct candidate | Правильний кандидат. 4e7cce8 (v1.0.0)… ACCEPTED, 35/35. | `4e7cce8` ACCEPTED 35/35, exit 0, same verifier and suite |
| 1:01–1:12 | 6 / 8 | Evolution | Контрольована еволюція до v2.0.0… Реліз c902339: 84/84 і 52/52… | Acceptance cases 35 → 53 → 71 → 84; unit tests 22 → 31 → 41 → 52; release `c902339` ACCEPTED 84/84 against baseline `fb8c8f8` |
| 1:12–1:26 | 7 / 8 | Rejected Web API runs | Відхилені прогони Web API… ATTEMPTS_EXHAUSTED. Код вручну не виправлявся. | Run on `d8688e6`: `6fe49e8` UNIT_TESTS_FAILED 74/75, `670e19d` and `2c4d3d5` with blocking review findings. Run on `94668d7`: `4e5ea4e`, `87d0bb3` and `ab3ed7e` passed 101/101, but each had blocking review findings. 3 of 3 attempts, then stop |
| 1:26–1:41 | 8 / 8 | Result | Робочий результат v2.0.0. Справжній вхід кейсу AC-83 і повний вихід… | Full AC-83 input and recorded stdout: total 1304; balances +676, −76, −250, −350; transfers 2→1 76, 3→1 250, 4→1 350; exit 0 |
| 1:41–1:53 | — | Closing card | Що підтверджують докази | Defect 29/35 rejected and correct candidate 35/35 accepted; release 84/84 and 52/52; the 3-attempt stop; limitations |

## How it was made

1. `submission/video-tools/record.mjs` runs in the pinned Playwright image with no network access. It serves the read-only dashboard from the committed evidence and opens each presentation screen at 1920×1080. It adds the captions and cards in the browser only, then saves the frames.
2. `submission/video-tools/build.mjs` encodes the frames with FFmpeg 9.1 (`linuxserver/ffmpeg`, pinned by digest, no network access): libx264, CRF 18, 0.7 s crossfades.

Checks done on the final file:
- ffprobe reported the expected format and 3,381 frames.
- A full decode ran without errors.
- Frames sampled from the encoded file showed no clipping, overflow or "undefined" text.
- Captions and metadata contain no paths, email addresses or credentials.
