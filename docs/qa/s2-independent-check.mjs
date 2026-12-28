// Independent review of the S2 acceptance cases (AC-54..AC-71) for baseline B2.
// Usage: node docs/qa/s2-independent-check.mjs . docs/qa/s2-independent-check.json
// 1. Allocation properties, checked from the definition with exact rationals, without the oracle's allocator.
// 2. Determinism: every permutation of participants, expenses and split entries gives the same oracle output.
// 3. Numeric bounds: A × w fits in 128 bits; AC-60/AC-61 really exceed 64 bits and defeat float/64-bit arithmetic.
// 4. Planted wrong expectations are flagged by the oracle.
// 5. Mutant implementations (common weighted-splitting bugs) each fail at least one S2 case.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const [repo, outPath] = process.argv.slice(2);
const suite = JSON.parse(readFileSync(join(repo, "acceptance/cases.json"), "utf8"));
const s2 = suite.cases.filter((c) => Number(c.id.slice(3)) >= 54);
const big = (text) => JSON.parse(text, (k, v, ctx) => (typeof v === "number" ? BigInt(ctx.source) : v));
const MAX = 2n ** 63n - 1n;
const report = { cases: s2.map((c) => c.id), checks: [] };
const check = (name, ok, detail) => { report.checks.push({ name, ok, ...(detail ? { detail } : {}) }); if (!ok) console.error("FAIL", name, detail ?? ""); };

// 1. Allocation properties from the definition (exact rationals as numerator/denominator BigInts).
for (const c of s2.filter((x) => x.expect.output)) {
  const input = big(c.input), out = big(c.expect.output);
  const ids = input.participants;
  const share = new Map(ids.map((id) => [id, 0n])), paid = new Map(ids.map((id) => [id, 0n]));
  let pool = 0n, total = 0n;
  for (const e of input.expenses) {
    total += e.amount; paid.set(e.payerId, paid.get(e.payerId) + e.amount);
    if (!e.split) { pool += e.amount; continue; }
    const entries = e.split.type === "equal" ? e.split.participants.map((id) => ({ id, w: 1n })) : e.split.weights.map((x) => ({ id: x.participantId, w: x.weight }));
    const W = entries.reduce((s, x) => s + x.w, 0n);
    // Hamilton apportionment written from scratch: each entry gets floor(quota) or floor(quota)+1,
    // and the entries rounded up are exactly the r with the largest fractional parts (ties: lower ID).
    const ranked = entries.map((x) => ({ ...x, fl: (e.amount * x.w) / W, fracNum: e.amount * x.w - ((e.amount * x.w) / W) * W }))
      .sort((a, b) => (a.fracNum === b.fracNum ? (a.id < b.id ? -1 : 1) : a.fracNum > b.fracNum ? -1 : 1));
    let r = e.amount - ranked.reduce((s, x) => s + x.fl, 0n);
    check(`${c.id} remainder below entry count`, r >= 0n && r < BigInt(entries.length));
    for (const x of ranked) { const p = x.fl + (r > 0n ? 1n : 0n); if (r > 0n) r -= 1n; share.set(x.id, share.get(x.id) + p); }
  }
  const sorted = [...ids].sort((a, b) => (a < b ? -1 : 1)), n = BigInt(ids.length);
  sorted.forEach((id, k) => share.set(id, share.get(id) + pool / n + (BigInt(k) < pool % n ? 1n : 0n)));
  const expected = { total, participants: sorted.map((id) => ({ id, paid: paid.get(id), share: share.get(id), balance: paid.get(id) - share.get(id) })) };
  const same = JSON.stringify(expected, (k, v) => (typeof v === "bigint" ? v.toString() : v)) === JSON.stringify(out, (k, v) => (typeof v === "bigint" ? v.toString() : v));
  check(`${c.id} matches independent Hamilton allocation`, same);
  check(`${c.id} shares sum to total, balances sum to 0`, out.participants.reduce((s, p) => s + p.share, 0n) === out.total && out.participants.reduce((s, p) => s + p.balance, 0n) === 0n);
}

// 2. Determinism over every permutation (oracle), for the successful S2 cases.
const { evaluate } = await import(pathToFileURL(join(repo, "docs/qa/reference-oracle.mjs")).href);
const show = (o) => JSON.stringify(o, (k, v) => (typeof v === "bigint" ? v.toString() : v));
const perms = (a) => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));
const toText = (doc) => JSON.stringify(doc, (k, v) => (typeof v === "bigint" ? `@@${v}@@` : v)).replace(/"@@(-?\d+)@@"/g, "$1");
let variants = 0;
for (const c of s2.filter((x) => x.expect.output)) {
  const doc = big(c.input), base = show(evaluate(c.input));
  let allSame = true;
  for (const ps of perms(doc.participants)) for (const es of perms(doc.expenses)) {
    const expSets = es.map((e) => (!e.split ? [e] : e.split.type === "equal" ? perms(e.split.participants).map((p) => ({ ...e, split: { ...e.split, participants: p } })) : perms(e.split.weights).map((p) => ({ ...e, split: { ...e.split, weights: p } }))));
    const combos = expSets.reduce((acc, opts) => acc.flatMap((a) => opts.map((o) => [...a, o])), [[]]);
    for (const ex of combos) { variants++; if (show(evaluate(toText({ participants: ps, expenses: ex }))) !== base) allSame = false; }
  }
  check(`${c.id} invariant under reordering`, allSame);
}
report.permutationVariants = variants;

// 3. Numeric bounds.
for (const id of ["AC-60", "AC-61"]) {
  const e = big(s2.find((c) => c.id === id).input).expenses[0];
  const products = e.split.weights.map((x) => e.amount * x.weight);
  check(`${id} A×w exceeds 64 bits but stays below 2^126`, products.some((p) => p > MAX) && products.every((p) => p < 2n ** 126n));
  const W = e.split.weights.reduce((s, x) => s + x.weight, 0n);
  const floatPortions = e.split.weights.map((x) => BigInt(Math.floor(Number(e.amount) * Number(x.weight) / Number(W))));
  const wrap = (v) => BigInt.asIntN(64, v);
  const wrapPortions = e.split.weights.map((x) => wrap(wrap(e.amount * x.weight) / W));
  const exp = big(s2.find((c) => c.id === id).expect.output).participants.map((p) => p.share);
  check(`${id} detects floating-point arithmetic`, JSON.stringify(floatPortions.map(String)) !== JSON.stringify(exp.map(String)));
  check(`${id} detects 64-bit wraparound`, JSON.stringify(wrapPortions.map(String)) !== JSON.stringify(exp.map(String)));
}
check("AC-67 weight sum is MAX + 1", big(s2.find((c) => c.id === "AC-67").input).expenses[0].split.weights.reduce((s, x) => s + x.weight, 0n) === MAX + 1n);

// 4 and 5 use patched copies of the oracle.
const oracleSrc = readFileSync(join(repo, "docs/qa/reference-oracle.mjs"), "utf8");
const dir = mkdtempSync(join(tmpdir(), "s2-mutants-"));
const exact = (text) => JSON.stringify(JSON.parse(text, (k, v, ctx) => (typeof v === "number" ? `#${ctx.source}` : v)));
const tag = (o) => JSON.stringify(o, (k, v) => (typeof v === "bigint" ? `#${v}` : v));
const verdicts = (ev, cases) => cases.map((c) => {
  let a; try { a = { output: tag(ev(c.input, c.args ?? [])) }; } catch (e) { a = { error: e.code ?? "CRASH" }; }
  return { id: c.id, agrees: c.expect.error ? a.error === c.expect.error : a.output === exact(c.expect.output) };
});

// 4. Planted wrong expectations.
const planted = { "AC-55": ["29", "28"], "AC-56": ["\"share\":3", "\"share\":2"], "AC-61": ["3458764513820540928", "3458764513820540927"], "AC-65": ["INVALID_WEIGHT", "EMPTY_SPLIT"], "AC-71": ["INVALID_WEIGHT", "UNKNOWN_SPLIT_PARTICIPANT"] };
const plant = (c) => { const k = c.expect.output ? "output" : "error"; const v = c.expect[k].replace(planted[c.id][0], planted[c.id][1]); if (v === c.expect[k]) throw new Error("plant did not apply: " + c.id); return { ...c, expect: { [k]: v } }; };
const wrong = suite.cases.map((c) => (planted[c.id] ? plant(c) : c));
const flagged = verdicts(evaluate, wrong).filter((v) => !v.agrees).map((v) => v.id);
check("planted wrong expectations are all flagged", JSON.stringify(flagged) === JSON.stringify(Object.keys(planted)), flagged);
report.plantedErrors = { planted: Object.keys(planted), flagged };

// 5. Mutants.
const mutants = {
  "remainder to lowest IDs, ignoring fractions": [`for (const x of [...entries].sort((a, b) => (a.rem !== b.rem ? (a.rem > b.rem ? -1 : 1) : a.id < b.id ? -1 : 1))) {`, `for (const x of [...entries]) {`],
  "ties broken by higher ID": [`(a.rem > b.rem ? -1 : 1) : a.id < b.id ? -1 : 1`, `(a.rem > b.rem ? -1 : 1) : a.id < b.id ? 1 : -1`],
  "remaining units dropped": [`if (r === 0n) break; x.portion += 1n; r -= 1n;`, `break;`],
  "weights ignored (equal split)": [`const entries = e.split.map(({ id, w }) => ({ id, w }))`, `const entries = e.split.map(({ id }) => ({ id, w: 1n }))`],
  "64-bit wraparound in A × w": [`x.portion = (e.amount * x.w) / W; x.rem = (e.amount * x.w) % W;`, `x.portion = BigInt.asIntN(64, e.amount * x.w) / W; x.rem = BigInt.asIntN(64, e.amount * x.w) % W;`],
  "zero weight allowed": [`if (w < 1n) fail("INVALID_WEIGHT");`, `if (w < 0n) fail("INVALID_WEIGHT");`],
  "negative weight allowed": [`if (w < 1n) fail("INVALID_WEIGHT");`, `if (w === 0n) fail("INVALID_WEIGHT");`],
  "weight sum not checked": [`if (weightSum > MAX) fail("WEIGHT_OVERFLOW");`, ``],
  "all memberships checked before any weight": [`for (const { id, w } of e.split) {`, `for (const { id } of e.split) if (!paid.has(id)) fail("UNKNOWN_SPLIT_PARTICIPANT");\n      for (const { id, w } of e.split) {`],
  "weights not range-checked": [`({ id: range(x.id), w: range(x.w) })`, `({ id: range(x.id), w: BigInt(x.w) })`],
  "weighted split rejected as schema error (S1 behaviour)": [`} else if (type === "weighted"`, `} else if (false`],
};
report.mutants = [];
for (const [name, [from, to]] of Object.entries(mutants)) {
  if (oracleSrc.split(from).length !== 2) throw new Error(`mutant anchor not unique: ${name}`);
  const file = join(dir, `m${report.mutants.length}.mjs`);
  writeFileSync(file, oracleSrc.replace(from, () => to));
  const { evaluate: ev } = await import(pathToFileURL(file).href);
  const v = verdicts(ev, suite.cases);
  const failedS2 = v.filter((x) => !x.agrees && Number(x.id.slice(3)) >= 54).map((x) => x.id);
  const failedEarlier = v.filter((x) => !x.agrees && Number(x.id.slice(3)) < 54).map((x) => x.id);
  report.mutants.push({ mutant: name, killedBy: failedS2, earlierCasesFailed: failedEarlier });
  check(`mutant killed: ${name}`, failedS2.length > 0, failedS2);
}
{
  const from = `for (const { id, w } of e.split) {`;
  const file = join(dir, "observe.mjs");
  writeFileSync(file, oracleSrc.replace(from, () => `for (const { w } of e.split) if (w < 1n) fail("INVALID_WEIGHT");\n      for (const { id, w } of e.split) {`));
  const { evaluate: ev } = await import(pathToFileURL(file).href);
  const killed = verdicts(ev, suite.cases).filter((x) => !x.agrees).map((x) => x.id);
  report.observations = [{ mutant: "all weights checked before any membership", killedBy: killed,
    note: killed.length ? "detected" : "Not detected by the approved suite: it would answer INVALID_WEIGHT instead of UNKNOWN_SPLIT_PARTICIPANT for an input such as weights {1: 1, 3: 0}. The specified order (each entry completely, in order) is stated in docs/requirements.md 6.5 step 7; AC-71 detects only the opposite deviation. No case was added, because B2 adds exactly the 18 approved cases." }];
}
rmSync(dir, { recursive: true, force: true });

report.passed = report.checks.filter((c) => c.ok).length;
report.failed = report.checks.filter((c) => !c.ok).length;
writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ passed: report.passed, failed: report.failed, permutationVariants: variants, plantedErrors: report.plantedErrors, mutants: report.mutants.map((m) => `${m.mutant}: ${m.killedBy.join(",")}`) }, null, 1));
process.exitCode = report.failed ? 1 : 0;
