// Acceptance-author reference oracle (QA tooling, not application code).
// It implements the rules in docs/requirements.md separately from the maker and from the
// verifier, and recomputes every case in acceptance/cases.json. It is used to review the
// expected results independently before a baseline is frozen. Rules as of baseline B3
// (slice S3: equal and weighted splits, optional settlement). Usage:
//   node docs/qa/reference-oracle.mjs [cases.json] [report.json]
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const MAX = 9223372036854775807n, MIN = -9223372036854775808n;
class Reject extends Error { constructor(code) { super(code); this.code = code; } }
const fail = (code) => { throw new Reject(code); };

// Strict JSON parser: objects keep their property list (so repeats are visible), numbers keep their text.
function parse(text) {
  let i = 0;
  const ws = () => { while (" \t\n\r".includes(text[i]) && i < text.length) i++; };
  const value = () => {
    ws();
    const ch = text[i];
    if (ch === "{") {
      i++; const props = []; ws();
      if (text[i] === "}") { i++; return { kind: "object", props }; }
      for (;;) {
        ws(); if (text[i] !== "\"") throw new SyntaxError("key");
        const key = string(); ws(); if (text[i++] !== ":") throw new SyntaxError(":");
        props.push([key, value()]); ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i] === "}") { i++; return { kind: "object", props }; }
        throw new SyntaxError("object");
      }
    }
    if (ch === "[") {
      i++; const items = []; ws();
      if (text[i] === "]") { i++; return { kind: "array", items }; }
      for (;;) {
        items.push(value()); ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i] === "]") { i++; return { kind: "array", items }; }
        throw new SyntaxError("array");
      }
    }
    if (ch === "\"") return { kind: "string", value: string() };
    for (const [lit, kind, v] of [["true", "boolean", true], ["false", "boolean", false], ["null", "null", null]]) {
      if (text.startsWith(lit, i)) { i += lit.length; return { kind, value: v }; }
    }
    const m = /^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?/.exec(text.slice(i));
    if (!m) throw new SyntaxError("value");
    i += m[0].length;
    return { kind: "number", text: m[0] };
  };
  const string = () => {
    const m = /^"((?:[^"\\\u0000-\u001f]|\\["\\/bfnrt]|\\u[0-9a-fA-F]{4})*)"/.exec(text.slice(i));
    if (!m) throw new SyntaxError("string");
    i += m[0].length;
    return JSON.parse(m[0]);
  };
  const v = value(); ws();
  if (i !== text.length) throw new SyntaxError("trailing");
  return v;
}

// Schema helpers (validation step 3).
const obj = (node, required, optional = []) => {
  if (node?.kind !== "object") fail("INVALID_SCHEMA");
  const seen = new Map();
  for (const [k, v] of node.props) {
    if (![...required, ...optional].includes(k) || seen.has(k)) fail("INVALID_SCHEMA");
    seen.set(k, v);
  }
  for (const k of required) if (!seen.has(k)) fail("INVALID_SCHEMA");
  return seen;
};
const arr = (node) => (node?.kind === "array" ? node.items : fail("INVALID_SCHEMA"));
const int = (node) => (node?.kind === "number" && /^-?(0|[1-9][0-9]*)$/.test(node.text) ? node.text : fail("INVALID_SCHEMA"));
const range = (t) => { const v = BigInt(t); return v < MIN || v > MAX ? fail("OUT_OF_RANGE") : v; };

export function evaluate(input, args = []) {
  if (args.length) fail("INVALID_ARGUMENTS");                                  // step 1
  let doc;
  try { doc = parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.from(input, "utf8"))); }
  catch { fail("INVALID_JSON"); }                                              // step 2
  if (input.trim() === "") fail("INVALID_JSON");
  const root = obj(doc, ["participants", "expenses"], ["settle"]);             // step 3
  const settle = root.has("settle") ? (root.get("settle").kind === "boolean" ? root.get("settle").value : fail("INVALID_SCHEMA")) : false;
  const pText = arr(root.get("participants")).map(int);
  const eNodes = arr(root.get("expenses")).map((e) => {
    const f = obj(e, ["payerId", "amount"], ["split"]);
    const x = { payer: int(f.get("payerId")), amount: int(f.get("amount")) };
    if (f.has("split")) {
      // A split has exactly "type" plus the one property its type requires (6.2).
      const s = obj(f.get("split"), ["type"], ["participants", "weights"]);
      const type = s.get("type").kind === "string" ? s.get("type").value : fail("INVALID_SCHEMA");
      if (type === "equal" && s.has("participants") && !s.has("weights")) {
        x.split = arr(s.get("participants")).map((t) => ({ id: int(t), w: "1" }));
      } else if (type === "weighted" && s.has("weights") && !s.has("participants")) {
        x.split = arr(s.get("weights")).map((e) => { const g = obj(e, ["participantId", "weight"]); return { id: int(g.get("participantId")), w: int(g.get("weight")) }; });
        x.weighted = true;
      } else fail("INVALID_SCHEMA");
    }
    return x;
  });
  const ids = pText.map(range);                                                // step 4
  // Range order: payerId, amount, then each entry's participant ID followed by its weight.
  const expenses = eNodes.map((e) => ({ payer: range(e.payer), amount: range(e.amount), split: e.split?.map((x) => ({ id: range(x.id), w: range(x.w) })) }));
  if (!ids.length) fail("NO_PARTICIPANTS");                                    // step 5
  const paid = new Map();
  for (const id of ids) {                                                      // step 6
    if (id < 1n) fail("INVALID_PARTICIPANT_ID");
    if (paid.has(id)) fail("DUPLICATE_PARTICIPANT");
    paid.set(id, 0n);
  }
  let total = 0n;
  for (const e of expenses) {                                                  // step 7
    if (!paid.has(e.payer)) fail("UNKNOWN_PAYER");
    if (e.amount < 1n) fail("NON_POSITIVE_EXPENSE");
    if (total + e.amount > MAX) fail("TOTAL_OVERFLOW");
    total += e.amount;
    paid.set(e.payer, paid.get(e.payer) + e.amount);
    if (e.split) {
      if (!e.split.length) fail("EMPTY_SPLIT");
      const listed = new Set();
      let weightSum = 0n;
      for (const { id, w } of e.split) {                                       // each entry completely, in order
        if (!paid.has(id)) fail("UNKNOWN_SPLIT_PARTICIPANT");
        if (listed.has(id)) fail("DUPLICATE_SPLIT_PARTICIPANT");
        listed.add(id);
        if (w < 1n) fail("INVALID_WEIGHT");
        weightSum += w;
        if (weightSum > MAX) fail("WEIGHT_OVERFLOW");
      }
    }
  }
  // Calculation (business rules 6, 7, 9, 10). BigInt keeps A × w exact (NFR-6).
  const sorted = [...paid.keys()].sort((a, b) => (a < b ? -1 : 1));
  const share = new Map(sorted.map((id) => [id, 0n]));
  let pool = 0n;
  for (const e of expenses) {
    if (!e.split) { pool += e.amount; continue; }
    const entries = e.split.map(({ id, w }) => ({ id, w })).sort((a, b) => (a.id < b.id ? -1 : 1));
    const W = entries.reduce((s, x) => s + x.w, 0n);
    for (const x of entries) { x.portion = (e.amount * x.w) / W; x.rem = (e.amount * x.w) % W; }
    let r = e.amount - entries.reduce((s, x) => s + x.portion, 0n);
    for (const x of [...entries].sort((a, b) => (a.rem !== b.rem ? (a.rem > b.rem ? -1 : 1) : a.id < b.id ? -1 : 1))) {
      if (r === 0n) break; x.portion += 1n; r -= 1n;
    }
    for (const x of entries) share.set(x.id, share.get(x.id) + x.portion);
  }
  const n = BigInt(sorted.length);
  sorted.forEach((id, k) => share.set(id, share.get(id) + pool / n + (BigInt(k) < pool % n ? 1n : 0n)));
  const result = { total, participants: sorted.map((id) => ({ id, paid: paid.get(id), share: share.get(id), balance: paid.get(id) - share.get(id) })) };
  if (!settle) return result;
  // Settlement (business rule 12): greedy matching of debtors and creditors in ascending ID order.
  const debtors = result.participants.filter((p) => p.balance < 0n).map((p) => ({ id: p.id, left: -p.balance }));
  const creditors = result.participants.filter((p) => p.balance > 0n).map((p) => ({ id: p.id, left: p.balance }));
  result.settlements = [];
  while (debtors.length && creditors.length) {
    const d = debtors[0], c = creditors[0], m = d.left < c.left ? d.left : c.left;
    result.settlements.push({ from: d.id, to: c.id, amount: m });
    d.left -= m; c.left -= m;
    if (d.left === 0n) debtors.shift();
    if (c.left === 0n) creditors.shift();
  }
  return result;
}

const exact = (text) => JSON.stringify(JSON.parse(text, (k, v, ctx) => (typeof v === "number" ? `#${ctx.source}` : v)));
const show = (o) => JSON.stringify(o, (k, v) => (typeof v === "bigint" ? `#${v}` : v));

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const casesPath = process.argv[2] ?? "acceptance/cases.json";
  const text = readFileSync(casesPath, "utf8");
  const suite = JSON.parse(text);
  const results = suite.cases.map((c) => {
    let actual;
    try { actual = { output: show(evaluate(c.input, c.args ?? [])) }; } catch (e) { if (!(e instanceof Reject)) throw e; actual = { error: e.code }; }
    const agrees = c.expect.error ? actual.error === c.expect.error : actual.output !== undefined && actual.output === exact(c.expect.output);
    return { id: c.id, expected: c.expect.error ?? "output", agrees, ...(agrees ? {} : { oracle: actual }) };
  });
  const report = {
    suite: casesPath, sha256: createHash("sha256").update(text).digest("hex"),
    expectedCaseCount: suite.expectedCaseCount, cases: suite.cases.length,
    agreed: results.filter((r) => r.agrees).length, disagreements: results.filter((r) => !r.agrees),
  };
  if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({ ...report, disagreements: report.disagreements }, null, 1));
  process.exitCode = report.disagreements.length ? 1 : 0;
}
