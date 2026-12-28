// Independent review of the S3 acceptance cases (AC-72..AC-83) and regression case AC-84 for baseline B3.
// Usage: node docs/qa/s3-independent-check.mjs . docs/qa/s3-independent-check.json
// 1. Settlement invariants on every expected output: valid participant IDs, from ≠ to, debtor → creditor,
//    positive integer amounts, no zero-balance participant, no repeated pair, ascending (from, to) order,
//    at most (non-zero balances − 1) transfers, zero final balances; plus the verifier's own F2 check.
// 2. Balances and transfers recomputed from the input without the oracle (separate pool, split and matching code).
// 3. Determinism: every reordering of root properties, participants, expenses and split entries.
// 4. Planted wrong expectations are flagged by the oracle.
// 5. Mutant implementations (settlement and validation-order bugs) each fail at least one new case.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const [repo, outPath] = process.argv.slice(2);
const suite = JSON.parse(readFileSync(join(repo, "acceptance/cases.json"), "utf8"));
const isNew = (c) => Number(c.id.slice(3)) >= 72;
const fresh = suite.cases.filter(isNew);
const big = (text) => JSON.parse(text, (k, v, ctx) => (typeof v === "number" ? (/^-?\d+$/.test(ctx.source) ? BigInt(ctx.source) : v) : v));
const raw = (text) => JSON.parse(text, (k, v, ctx) => (typeof v === "number" ? ctx.source : v));
const str = (o) => JSON.stringify(o, (k, v) => (typeof v === "bigint" ? v.toString() : v));
const report = { cases: fresh.map((c) => c.id), checks: [] };
const check = (name, ok, detail) => { report.checks.push({ name, ok, ...(detail !== undefined ? { detail } : {}) }); if (!ok) console.error("FAIL", name, detail ?? ""); };
const { settlementViolation, parseExact } = await import(pathToFileURL(join(repo, "factory/verify.mjs")).href);

// 1. Invariants of each expected settlement list.
const settled = fresh.filter((c) => c.expect.output && big(c.input).settle === true);
for (const c of settled) {
  const out = big(c.expect.output), rawOut = raw(c.expect.output);
  const bal = new Map(out.participants.map((p) => [p.id, p.balance]));
  const t = out.settlements;
  const v = [];
  if (!Array.isArray(t)) v.push("settlements missing");
  t.forEach((x, i) => {
    const r = rawOut.settlements[i];
    if (Object.keys(x).join() !== "from,to,amount") v.push(`${i}: properties ${Object.keys(x)}`);
    if (![r.from, r.to, r.amount].every((n) => /^-?(0|[1-9]\d*)$/.test(n))) v.push(`${i}: not integer text`);
    if (!bal.has(x.from) || !bal.has(x.to)) v.push(`${i}: unknown participant`);
    if (x.from === x.to) v.push(`${i}: pays itself`);
    if (!(x.amount >= 1n)) v.push(`${i}: amount below 1`);
    if (!(bal.get(x.from) < 0n) || !(bal.get(x.to) > 0n)) v.push(`${i}: not debtor to creditor`);
    if (i > 0) { const p = t[i - 1]; if (!(p.from < x.from || (p.from === x.from && p.to < x.to))) v.push(`${i}: order or repeated pair`); }
  });
  const nonZero = [...bal.values()].filter((b) => b !== 0n).length;
  if (t.length > Math.max(0, nonZero - 1)) v.push(`too many transfers: ${t.length} for ${nonZero} non-zero balances`);
  const after = new Map(bal);
  for (const x of t) { after.set(x.from, after.get(x.from) + x.amount); after.set(x.to, after.get(x.to) - x.amount); }
  if ([...after.values()].some((b) => b !== 0n)) v.push("final balances not zero");
  if (Object.keys(out).join() !== "total,participants,settlements") v.push(`root properties ${Object.keys(out)}`);
  check(`${c.id} settlement invariants`, v.length === 0, v.length ? v : undefined);
  check(`${c.id} verifier F2 settlementViolation`, settlementViolation(parseExact(c.expect.output)) === null);
}
for (const c of fresh.filter((x) => x.expect.output && big(x.input).settle !== true)) {
  check(`${c.id} has no settlements property`, !("settlements" in big(c.expect.output)));
}

// 2. Recompute from the input with separate code (pool rule 6, split rule 10, matching rule 12).
const recompute = (doc) => {
  const ids = [...doc.participants].sort((a, b) => (a < b ? -1 : 1));
  const paid = new Map(ids.map((i) => [i, 0n])), share = new Map(ids.map((i) => [i, 0n]));
  let pool = 0n, total = 0n;
  for (const e of doc.expenses) {
    total += e.amount; paid.set(e.payerId, paid.get(e.payerId) + e.amount);
    if (!e.split) { pool += e.amount; continue; }
    const ent = e.split.type === "equal" ? e.split.participants.map((id) => [id, 1n]) : e.split.weights.map((w) => [w.participantId, w.weight]);
    const W = ent.reduce((s, [, w]) => s + w, 0n);
    const q = ent.map(([id, w]) => ({ id, base: (e.amount * w) / W, frac: (e.amount * w) % W }));
    let r = e.amount - q.reduce((s, x) => s + x.base, 0n);
    q.sort((a, b) => (a.frac !== b.frac ? (b.frac > a.frac ? 1 : -1) : a.id < b.id ? -1 : 1));
    for (const x of q) { share.set(x.id, share.get(x.id) + x.base + (r > 0n ? 1n : 0n)); if (r > 0n) r--; }
  }
  const n = BigInt(ids.length);
  ids.forEach((id, k) => share.set(id, share.get(id) + pool / n + (BigInt(k) < pool % n ? 1n : 0n)));
  const parts = ids.map((id) => ({ id, paid: paid.get(id), share: share.get(id), balance: paid.get(id) - share.get(id) }));
  const out = { total, participants: parts };
  if (doc.settle === true) {
    // Two-pointer walk over owed amounts (written separately from the oracle's queue version).
    const owe = parts.filter((p) => p.balance < 0n).map((p) => [p.id, -p.balance]);
    const get = parts.filter((p) => p.balance > 0n).map((p) => [p.id, p.balance]);
    const s = []; let i = 0, j = 0;
    while (i < owe.length && j < get.length) {
      const m = owe[i][1] < get[j][1] ? owe[i][1] : get[j][1];
      s.push({ from: owe[i][0], to: get[j][0], amount: m });
      owe[i][1] -= m; get[j][1] -= m;
      if (owe[i][1] === 0n) i++;
      if (get[j][1] === 0n) j++;
    }
    out.settlements = s;
  }
  return out;
};
for (const c of fresh.filter((x) => x.expect.output)) {
  check(`${c.id} matches independent recomputation`, str(recompute(big(c.input))) === str(big(c.expect.output)));
}

// 3. Determinism over reorderings (oracle), including root property order.
const { evaluate } = await import(pathToFileURL(join(repo, "docs/qa/reference-oracle.mjs")).href);
const perms = (a) => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));
const toText = (pairs) => "{" + pairs.map(([k, v]) => JSON.stringify(k) + ":" + JSON.stringify(v, (kk, vv) => (typeof vv === "bigint" ? `@@${vv}@@` : vv))).join(",").replace(/"@@(-?\d+)@@"/g, "$1") + "}";
let variants = 0;
for (const c of settled) {
  const doc = big(c.input), base = str(evaluate(c.input));
  let same = true;
  for (const ps of perms(doc.participants)) for (const es of perms(doc.expenses)) {
    const opts = es.map((e) => (!e.split ? [e] : e.split.type === "equal" ? perms(e.split.participants).map((p) => ({ ...e, split: { ...e.split, participants: p } })) : perms(e.split.weights).map((p) => ({ ...e, split: { ...e.split, weights: p } }))));
    const combos = opts.reduce((acc, o) => acc.flatMap((a) => o.map((x) => [...a, x])), [[]]);
    for (const ex of combos) for (const order of perms(["participants", "expenses", "settle"])) {
      const values = { participants: ps, expenses: ex, settle: true };
      variants++;
      if (str(evaluate(toText(order.map((k) => [k, values[k]])))) !== base) same = false;
    }
  }
  check(`${c.id} invariant under reordering`, same);
}
report.permutationVariants = variants;

// 4 and 5 use the oracle and patched copies of it.
const oracleSrc = readFileSync(join(repo, "docs/qa/reference-oracle.mjs"), "utf8");
const dir = mkdtempSync(join(tmpdir(), "s3-mutants-"));
const exact = (text) => JSON.stringify(JSON.parse(text, (k, v, ctx) => (typeof v === "number" ? `#${ctx.source}` : v)));
const tag = (o) => JSON.stringify(o, (k, v) => (typeof v === "bigint" ? `#${v}` : v));
const verdicts = (ev, cases) => cases.map((c) => {
  let a; try { a = { output: tag(ev(c.input, c.args ?? [])) }; } catch (e) { a = { error: e.code ?? "CRASH" }; }
  return { id: c.id, agrees: c.expect.error ? a.error === c.expect.error : a.output === exact(c.expect.output) };
});
const planted = { "AC-74": ["\"to\":2,\"amount\":50", "\"to\":2,\"amount\":49"], "AC-75": ["{\"from\":2,\"to\":3", "{\"from\":2,\"to\":4"], "AC-77": ["\"settlements\":[]", "\"settlements\":[{\"from\":1,\"to\":2,\"amount\":0}]"], "AC-80": ["}]}", "}],\"settlements\":[]}"], "AC-84": ["UNKNOWN_SPLIT_PARTICIPANT", "INVALID_WEIGHT"] };
const plant = (c) => { const k = c.expect.output ? "output" : "error"; const v = c.expect[k].replace(planted[c.id][0], planted[c.id][1]); if (v === c.expect[k]) throw new Error("plant did not apply: " + c.id); return { ...c, expect: { [k]: v } }; };
const flagged = verdicts(evaluate, suite.cases.map((c) => (planted[c.id] ? plant(c) : c))).filter((v) => !v.agrees).map((v) => v.id);
check("planted wrong expectations are all flagged", str(flagged) === str(Object.keys(planted)), flagged);
report.plantedErrors = { planted: Object.keys(planted), flagged };

const mutants = {
  "largest debtor and creditor first": [`const debtors = result.participants.filter((p) => p.balance < 0n).map((p) => ({ id: p.id, left: -p.balance }));`, `const debtors = result.participants.filter((p) => p.balance < 0n).map((p) => ({ id: p.id, left: -p.balance })).sort((a, b) => (b.left > a.left ? 1 : b.left < a.left ? -1 : 0));`],
  "creditors in descending ID order": [`const creditors = result.participants.filter((p) => p.balance > 0n).map((p) => ({ id: p.id, left: p.balance }));`, `const creditors = result.participants.filter((p) => p.balance > 0n).map((p) => ({ id: p.id, left: p.balance })).reverse();`],
  "transfers listed in reverse order": [`  return result;\n}`, `  result.settlements.reverse();\n  return result;\n}`],
  "transfer direction reversed": [`result.settlements.push({ from: d.id, to: c.id, amount: m });`, `result.settlements.push({ from: c.id, to: d.id, amount: m });`],
  "debtor pays only first creditor": [`if (c.left === 0n) creditors.shift();`, `if (c.left === 0n || d.left === 0n) creditors.shift();`],
  "settlements always output": [`  if (!settle) return result;`, ``],
  "settlements never output": [`  if (!settle) return result;`, `  return result;`],
  "settle not validated as boolean": [`(root.get("settle").kind === "boolean" ? root.get("settle").value : fail("INVALID_SCHEMA"))`, `root.get("settle").value === true`],
  "settle rejected as unknown property (S2 behaviour)": [`obj(doc, ["participants", "expenses"], ["settle"])`, `obj(doc, ["participants", "expenses"])`],
  "all weights checked before any membership": [`for (const { id, w } of e.split) {`, `for (const { w } of e.split) if (w < 1n) fail("INVALID_WEIGHT");\n      for (const { id, w } of e.split) {`],
  "all memberships checked before any weight": [`for (const { id, w } of e.split) {`, `for (const { id } of e.split) if (!paid.has(id)) fail("UNKNOWN_SPLIT_PARTICIPANT");\n      for (const { id, w } of e.split) {`],
};
report.mutants = [];
for (const [name, [from, to]] of Object.entries(mutants)) {
  if (oracleSrc.split(from).length !== 2) throw new Error(`mutant anchor not unique: ${name}`);
  const file = join(dir, `m${report.mutants.length}.mjs`);
  writeFileSync(file, oracleSrc.replace(from, () => to));
  const { evaluate: ev } = await import(pathToFileURL(file).href);
  const v = verdicts(ev, suite.cases);
  const killedBy = v.filter((x) => !x.agrees).map((x) => x.id);
  report.mutants.push({ mutant: name, killedBy });
  check(`mutant killed: ${name}`, killedBy.length > 0, killedBy);
}
rmSync(dir, { recursive: true, force: true });

// Equivalent mutant, recorded but not counted: sorting transfers by recipient never changes the output,
// because the ascending greedy matching only moves forward through both debtors and creditors.
report.equivalentMutants = [{ mutant: "transfers sorted by recipient, then payer", reason: "Greedy matching in ascending ID order produces transfers that are non-decreasing in both from and to, so this order equals the specified one for every input." }];
report.passed = report.checks.filter((c) => c.ok).length;
report.failed = report.checks.filter((c) => !c.ok).length;
writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ passed: report.passed, failed: report.failed, permutationVariants: variants, plantedErrors: report.plantedErrors, mutants: report.mutants.map((m) => `${m.mutant}: ${m.killedBy.join(",")}`) }, null, 1));
process.exitCode = report.failed ? 1 : 0;
