// Records the dashboard's presentation mode (dashboard/public/demo.html) as lossless 1920x1080 frames with
// Ukrainian captions, for submission/factory-demo.mp4. Runs inside the pinned Playwright image, offline:
//   docker run --network none --read-only --user 1654:1654 -v <repo>:/repo:ro -v <frames>:/out ... node /repo/submission/video-tools/record.mjs
// The captions and the title cards are overlaid in this recording session only; the dashboard is not changed.
// Every number on screen comes from the dashboard's read-only evidence export; this script adds no results.
import { writeFileSync } from "node:fs";
import { createDashboardServer } from "/repo/dashboard/serve.mjs";
import { buildEvidence } from "/repo/dashboard/export.mjs";
import { chromium } from "/repo/node_modules/playwright-core/index.mjs";

const OUT = "/out";
const RECORDED = "ЗАПИСАНІ ДОКАЗИ · не живе виконання";
const CONFIG = "ДАНІ З РЕПОЗИТОРІЮ · конфігурація фабрики";

// One shot = one screen state held for `seconds`. `screen` is the demo screen (1-7); `highlight` dims one side.
const SHOTS = [
  { id: "title", card: "title", seconds: 5 },
  { id: "s1", screen: 1, seconds: 11, step: "1 / 8", badge: CONFIG, text: "Проєкт і затверджені вимоги. Консольна програма .NET ділить спільні витрати. Людина затвердила 21 функціональну і 7 нефункціональних вимог; код написала фабрика. Поставлений реліз — v2.0.0 (46844c8)." },
  { id: "s2", screen: 2, seconds: 14, step: "2 / 8", badge: CONFIG, text: "Архітектура Maker–Checker. Claude Code (виконавець) має лише файлові інструменти в тимчасовій теці. Детермінований верифікатор із базового коміту тестує кандидата в Docker без мережі. Codex (перевіряльник) рецензує лише для читання. Не більше 3 спроб." },
  { id: "s3", screen: 3, seconds: 7, replay: true, step: "3 / 8", badge: RECORDED, text: "Результати фабрики. Відтворення записаних тривалостей етапів, а не живий запуск: чотири зрізи продукту прийнято з першої спроби — Claude Code → збірка → приймальні тести → юніт-тести → рецензія Codex." },
  { id: "s4a", screen: 4, seconds: 11, highlight: "left", step: "4 / 8", badge: RECORDED, text: "Відомий дефект округлення. Кандидат 39c469e навмисно губить залишкові копійки. Той самий верифікатор (baseline 4015027): REJECTED, 29/35 — падають рівно 6 кейсів, де сума не ділиться націло." },
  { id: "s4b", screen: 4, seconds: 9, highlight: "right", step: "5 / 8", badge: RECORDED, text: "Правильний кандидат. 4e7cce8 (v1.0.0) — той самий верифікатор і ті самі 35 кейсів: ACCEPTED, 35/35." },
  { id: "s5", screen: 5, seconds: 12, step: "6 / 8", badge: RECORDED, text: "Контрольована еволюція до v2.0.0. Кожен зріз повторно проганяє всі попередні тести: 35 → 53 → 71 → 84 приймальних, 22 → 52 юніт-тести. Реліз c902339: 84/84 і 52/52, жоден тест не видалено." },
  { id: "s6", screen: 6, seconds: 15, step: "7 / 8", badge: RECORDED, text: "Відхилені прогони Web API. Два прогони по 3 спроби: усі 6 кандидатів пройшли приймальні тести, але 1 не пройшов юніт-тест, а 5 отримали блокувальні зауваження рецензії. Фабрика зупинилась: ATTEMPTS_EXHAUSTED. Код вручну не виправлявся." },
  { id: "s7", screen: 7, seconds: 15, step: "8 / 8", badge: RECORDED, text: "Робочий результат v2.0.0. Справжній вхід кейсу AC-83 і повний вихід, записаний під час перевірки релізу c902339: баланси в сумі 0, три перекази закривають борги." },
  { id: "outro", card: "outro", seconds: 12 },
];

const CARDS = {
  title: `<div class="k">Fwdays · Software Factories</div>
    <h1 class="hero">Expense Splitter</h1>
    <p class="sub">Програмна фабрика на основі Maker–Checker</p>
    <div class="flow">
      <div class="node"><b>Claude Code</b><span>Implementation</span></div><div class="arr">→</div>
      <div class="node"><b>Docker</b><span>Verification</span></div><div class="arr">→</div>
      <div class="node"><b>Codex</b><span>Review</span></div>
    </div>
    <div class="by">Мирослава Барабаш · Домашнє завдання</div>`,
  outro: `<div class="k">Підсумок</div>
    <h1>Що підтверджують докази</h1>
    <ul><li>Детермінований шлюз відхилив відомий дефект (29/35) і прийняв правильний кандидат (35/35) тим самим верифікатором.</li>
    <li>Чотири зрізи прийнято з першої спроби; реліз v2.0.0 проходить 84/84 приймальних і 52/52 юніт-тести.</li>
    <li>Ліміт у 3 спроби зупинив обидва невдалі прогони Web API; вердикт збережено, Web UI відкладено.</li>
    <li>Обмеження: рецензія LLM недетермінована; межа виконавця — обмежений набір інструментів, а не ОС-пісочниця.</li></ul>
    <p class="lead">Докази та відтворення: <code>docs/submission/README.md</code> · самооцінка: <code>factory-assessment.md</code></p>`,
};

const CSS = `
body.demo { font-size: 18px !important; }
.demo-top, .demo-nav { display: none !important; }
body.demo { grid-template-rows: auto 1fr !important; }
#cap { position: relative; }
#cap .prog { position: absolute; left: 0; bottom: 0; height: 6px; background: #fbb315; }
#cap { display: flex; align-items: center; gap: 28px; padding: 14px 40px; min-height: 112px; background: #102a43; color: #fff; }
#cap .step { font: 700 24px/1.2 system-ui, sans-serif; opacity: 0.9; white-space: nowrap; }
#cap .text { flex: 1; font: 500 25px/1.32 system-ui, sans-serif; }
#cap .badge { white-space: nowrap; font: 600 17px/1 system-ui, sans-serif; padding: 9px 16px; border-radius: 999px; border: 2px solid #fbb315; display: inline-flex; gap: 10px; align-items: center; }
#cap .badge::before { content: ""; width: 12px; height: 12px; border-radius: 50%; background: #fbb315; }
#cap .badge.config { border-color: #9fb3c8; }
#cap .badge.config::before { background: #9fb3c8; }
#card { position: fixed; inset: 0; z-index: 1000; background: #102a43; color: #fff; display: flex; flex-direction: column; justify-content: center; padding: 0 180px; font-family: system-ui, sans-serif; }
#card .k { font-size: 26px; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.75; }
#card h1 { font-size: 72px; margin: 12px 0 28px; font-weight: 650; }
#card .lead { font-size: 30px; line-height: 1.4; opacity: 0.92; max-width: 1500px; }
#card ul { font-size: 30px; line-height: 1.45; margin: 18px 0 0; padding-left: 1.1em; max-width: 1560px; }
#card li { margin: 0 0 14px; }
#card.title { align-items: center; text-align: center; padding: 0; }
#card .hero { font-size: 104px; margin: 18px 0 10px; letter-spacing: -0.01em; }
#card .sub { font-size: 36px; margin: 0 0 64px; opacity: 0.88; }
#card .flow { display: flex; align-items: center; gap: 28px; }
#card .node { width: 300px; padding: 26px 0 22px; border: 2px solid rgba(255,255,255,0.35); border-top: 6px solid #fbb315; border-radius: 14px; background: rgba(255,255,255,0.06); display: flex; flex-direction: column; gap: 10px; }
#card .node b { font-size: 36px; font-weight: 650; }
#card .node span { font-size: 24px; opacity: 0.8; }
#card .arr { font-size: 44px; opacity: 0.7; }
#card .by { margin-top: 72px; font-size: 28px; opacity: 0.8; }
.demo-slide pre.json { max-height: none !important; overflow: visible !important; }
#card code { font-size: 0.85em; background: rgba(255,255,255,0.12); padding: 2px 8px; border-radius: 6px; }
body.hl-left .vs > .panel:last-child, body.hl-right .vs > .panel:first-child { opacity: 0.28; }
body.hl-left .vs > .panel:first-child { outline: 5px solid #dc3c3d; outline-offset: 4px; }
body.hl-right .vs > .panel:last-child { outline: 5px solid #0aac23; outline-offset: 4px; }
`;

const server = createDashboardServer({ build: () => buildEvidence({ repo: "/repo" }) });
await new Promise((r) => server.listen(4178, "127.0.0.1", r));
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, bypassCSP: true, locale: "uk-UA", timezoneId: "UTC" });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.clock.install();
await page.goto("http://127.0.0.1:4178/demo.html#1");
await page.waitForSelector(".demo-slide h1");
await page.addStyleTag({ content: CSS });

const manifest = [];
const checks = [];
for (const shot of SHOTS) {
  await page.evaluate(({ shot, cards }) => {
    document.getElementById("card")?.remove();
    document.getElementById("cap")?.remove();
    document.body.classList.remove("hl-left", "hl-right");
    if (shot.card) {
      const c = document.createElement("div");
      c.id = "card";
      c.className = shot.card;
      c.innerHTML = cards[shot.card];
      document.body.append(c);
      return;
    }
    const cap = document.createElement("div");
    cap.id = "cap";
    const step = Object.assign(document.createElement("div"), { className: "step", textContent: shot.step });
    const text = Object.assign(document.createElement("div"), { className: "text", textContent: shot.text });
    const badge = Object.assign(document.createElement("div"), { className: `badge${shot.badge.startsWith("ДАНІ") ? " config" : ""}`, textContent: shot.badge });
    const [n, total] = shot.step.split("/").map((x) => Number(x.trim()));
    const prog = Object.assign(document.createElement("div"), { className: "prog" });
    prog.style.setProperty("width", `${(n / total) * 100}%`);
    cap.append(step, text, badge, prog);
    document.body.prepend(cap);
    if (shot.highlight) document.body.classList.add(`hl-${shot.highlight}`);
  }, { shot, cards: CARDS });
  if (shot.screen) {
    await page.evaluate((n) => { location.hash = `#${n}`; }, shot.screen);
    await page.waitForFunction((n) => document.querySelector("#counter")?.textContent.startsWith(`${n} /`), shot.screen);
  }
  // Layout check for every shot: nothing may be clipped or need scrolling.
  checks.push({ id: shot.id, ...(await page.evaluate(() => {
    const s = document.querySelector("#slide"), cap = document.querySelector("#cap"), card = document.querySelector("#card");
    const t = (card ?? s).innerText;
    return {
      slideOverflowY: card ? 0 : s.scrollHeight - s.clientHeight, slideOverflowX: card ? 0 : s.scrollWidth - s.clientWidth,
      captionHeight: cap ? Math.round(cap.getBoundingClientRect().height) : null,
      cardOverflow: card ? card.scrollHeight - card.clientHeight : 0,
      jsonOverflow: Math.max(0, ...[...document.querySelectorAll("pre.json")].map((p) => p.scrollHeight - p.clientHeight)),
      bottom: card ? 0 : Math.round(Math.max(...[...s.querySelectorAll("*")].map((e) => e.getBoundingClientRect().bottom))),
      badText: (t.match(/undefined|NaN|\[object Object\]/g) ?? []).length,
      title: card ? card.querySelector("h1").textContent : document.querySelector(".demo-slide h1").textContent,
    };
  })) });
  if (shot.replay) {
    // Frame-by-frame capture of the timeline replay under a controlled clock: 10 frames per second of page time.
    await page.click("text=Replay recorded timeline");
    let k = 0;
    for (; k < 80; k++) {
      await page.screenshot({ path: `${OUT}/${shot.id}-${String(k).padStart(3, "0")}.png` });
      await page.clock.runFor(100);
    }
    manifest.push({ id: shot.id, frames: k, fps: 10, holdSeconds: shot.seconds });
  } else {
    await page.screenshot({ path: `${OUT}/${shot.id}.png` });
    manifest.push({ id: shot.id, seconds: shot.seconds });
  }
}
writeFileSync(`${OUT}/manifest.json`, JSON.stringify({ shots: manifest, checks, errors }, null, 2));
console.log(JSON.stringify({ checks, errors }, null, 1));
await browser.close();
server.close();
