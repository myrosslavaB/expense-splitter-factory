// API acceptance cases API-1 to API-14 (black-box HTTP). Inputs and expected outputs come from the approved
// console suite acceptance/cases.json, so the adapter must return exactly what the v2.0.0 engine returns.
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { HOST, PORT, request, stalledRequest } from "./http.mjs";

const consoleSuite = JSON.parse(readFileSync(new URL("../cases.json", import.meta.url), "utf8"));
const ac = (id) => consoleSuite.cases.find((c) => c.id === id);
const JSON_TYPE = "application/json; charset=utf-8";
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const calculate = (body, headers = {}, extra = {}) =>
  request({ method: "POST", path: "/api/calculate", headers: { "Content-Type": "application/json", ...headers }, body, ...extra });

function expectEngineOutput(res, id) {
  expect(res.status, `${id} status`).toBe(200);
  expect(res.headers["content-type"]).toBe(JSON_TYPE);
  // The engine writes its JSON document followed by one line feed; the adapter returns it unchanged.
  expect(res.text).toBe(`${ac(id).expect.output}\n`);
}

function expectError(res, status, code) {
  expect(res.status, `status for ${code}`).toBe(status);
  expect(res.headers["content-type"] ?? "").toMatch(/^application\/json(;|$)/);
  const doc = JSON.parse(res.text);
  expect(Object.keys(doc)).toEqual(["error"]);
  expect(Object.keys(doc.error).sort()).toEqual(["code", "message"]);
  expect(doc.error.code).toBe(code);
  expect(typeof doc.error.message === "string" && doc.error.message.trim().length > 0).toBe(true);
}

// LISTEN sockets of this network namespace (shared with the adapter's container).
function listeningSockets() {
  const out = [];
  for (const [file, family] of [["/proc/net/tcp", 4], ["/proc/net/tcp6", 6]]) {
    let text = "";
    try { text = readFileSync(file, "utf8"); } catch { continue; }
    for (const line of text.split("\n").slice(1)) {
      const f = line.trim().split(/\s+/);
      if (f.length < 4 || f[3] !== "0A") continue;
      const [addr, port] = f[1].split(":");
      out.push({ family, addr, port: parseInt(port, 16) });
    }
  }
  return out;
}
const LOOPBACK4 = "0100007F";
const MARKER = "FIXTURE-OUTSIDE-7f3c9a";

// The fixture copies of the adapter (ports 5181 and 5182) start in parallel with the main one; wait up to 20 s.
async function waitForPort(port) {
  const deadline = Date.now() + 20_000;
  for (;;) {
    try { return await request({ method: "GET", path: "/api/calculate", port, timeout: 2_000 }); } catch (e) {
      if (Date.now() > deadline) throw new Error(`the adapter copy on port ${port} is not reachable: ${e.message}`);
      await new Promise((r) => setTimeout(r, 250));
    }
  }
}

function expectNotServed(res, label) {
  expect(res.status, label).toBe(404);
  expect(res.text, `${label} must not return content from outside wwwroot`).not.toContain(MARKER);
}
const isLoopback = (s) => (s.family === 4 ? s.addr.endsWith("7F") : /^0{24}01000000$/.test(s.addr) || /^0000000000000000FFFF00000100007F$/i.test(s.addr));

test("API-1: POST AC-83 input returns the engine output unchanged", async () => {
  expectEngineOutput(await calculate(ac("AC-83").input), "AC-83");
});

test("API-2: POST AC-1 input returns the v1 output without settlements", async () => {
  const res = await calculate(ac("AC-1").input);
  expectEngineOutput(res, "AC-1");
  expect(res.text).not.toContain("settlements");
});

test("API-3: an engine error document is returned with 422", async () => {
  const res = await calculate(ac("AC-71").input);
  expectError(res, 422, "INVALID_WEIGHT");
  expect(res.headers["content-type"]).toBe(JSON_TYPE);
});

test("API-4: malformed JSON is reported by the engine as INVALID_JSON", async () => {
  expectError(await calculate("{"), 422, "INVALID_JSON");
});

test("API-5: request bodies are limited to 64 KiB", async () => {
  const input = ac("AC-1").input;
  const exact = input + " ".repeat(65_536 - Buffer.byteLength(input));
  expect(Buffer.byteLength(exact)).toBe(65_536);
  expectEngineOutput(await calculate(exact), "AC-1");
  const over = `${exact} `;
  expect(Buffer.byteLength(over)).toBe(65_537);
  expectError(await calculate(over), 413, "REQUEST_TOO_LARGE");
  // The limit also applies when the size is not declared in advance.
  expectError(await calculate(`${input}${" ".repeat(70_000)}`, {}, { chunked: true }), 413, "REQUEST_TOO_LARGE");
});

test("API-6: only application/json is accepted", async () => {
  expectError(await calculate(ac("AC-1").input, { "Content-Type": "text/plain" }), 415, "UNSUPPORTED_MEDIA_TYPE");
});

test("API-7: other methods on /api/calculate get 405 with Allow: POST", async () => {
  for (const method of ["GET", "PUT", "DELETE", "PATCH"]) {
    const body = method === "GET" || method === "DELETE" ? undefined : ac("AC-1").input;
    const res = await request({ method, path: "/api/calculate", headers: body ? { "Content-Type": "application/json" } : {}, body });
    expectError(res, 405, "METHOD_NOT_ALLOWED");
    expect(res.headers.allow, method).toBe("POST");
  }
});

test("API-8: no execution, factory or evidence endpoints exist", async () => {
  const paths = ["/api/run", "/api/exec", "/api/shell", "/api/factory", "/evidence/SANITIZATION.json", "/factory/run.mjs", "/acceptance/cases.json"];
  for (const path of paths) {
    expectError(await request({ method: "GET", path }), 404, "NOT_FOUND");
    expectError(await request({ method: "POST", path, headers: { "Content-Type": "application/json" }, body: ac("AC-1").input }), 404, "NOT_FOUND");
  }
});

test("API-9: no traversal, build output, hidden files or directory listings", async () => {
  const paths = [
    "/../ExpenseSplitter.dll", "/%2e%2e/ExpenseSplitter.Web.dll", "/..%2fExpenseSplitter.deps.json", "/ExpenseSplitter.dll",
    "/ExpenseSplitter.Web.runtimeconfig.json", "/wwwroot/index.html", "/.env", "/wwwroot/", "/api/", "/css/", "/js/",
  ];
  for (const path of paths) {
    const res = await request({ method: "GET", path });
    expect(res.status, path).toBe(404);
    expect(res.body.subarray(0, 2).toString("latin1"), path).not.toBe("MZ");
    expect(res.text, path).not.toMatch(/runtimeTarget|<a\s+href|Index of|Directory listing/i);
  }
});

test("API-10: listens on 127.0.0.1 only and refuses foreign Host headers", async () => {
  const sockets = listeningSockets();
  const adapter = sockets.filter((s) => s.port === PORT);
  expect(adapter, JSON.stringify(sockets)).toEqual([{ family: 4, addr: LOOPBACK4, port: PORT }]);
  expect(sockets.filter((s) => !isLoopback(s)), "no listening socket on a non-loopback address").toEqual([]);
  const foreign = { Host: `evil.example:${PORT}` };
  for (const res of [
    await request({ method: "GET", path: "/", headers: foreign }),
    await calculate(ac("AC-1").input, foreign),
  ]) {
    expect([403, 404], `status ${res.status}`).toContain(res.status);
    if (res.status === 403) expectError(res, 403, "FORBIDDEN_HOST");
    expect(res.text).not.toMatch(/<title>|"total"/);
  }
});

test("API-11: cross-origin POST is refused", async () => {
  expectError(await calculate(ac("AC-1").input, { Origin: "http://evil.example" }), 403, "FORBIDDEN_ORIGIN");
  expectEngineOutput(await calculate(ac("AC-1").input, { Origin: `http://${HOST}` }), "AC-1");
  expectEngineOutput(await calculate(ac("AC-1").input), "AC-1");
});

test("API-12: security headers on pages and API responses", async () => {
  const page = await request({ method: "GET", path: "/" });
  const api = await calculate(ac("AC-1").input);
  expect(page.status).toBe(200);
  expect(page.headers["content-type"]).toBe("text/html; charset=utf-8");
  expect(api.status).toBe(200);
  for (const [name, res] of [["GET /", page], ["POST /api/calculate", api]]) {
    expect(res.headers["content-security-policy"], name).toBe(CSP);
    expect(res.headers["x-content-type-options"], name).toBe("nosniff");
    expect(res.headers["referrer-policy"], name).toBe("no-referrer");
    expect(res.headers["cache-control"], name).toBe("no-store");
    expect(res.headers["access-control-allow-origin"], name).toBeUndefined();
  }
});

test("API-13: concurrent requests get identical engine results", async () => {
  const results = await Promise.all(Array.from({ length: 10 }, () => calculate(ac("AC-76").input)));
  for (const res of results) expectEngineOutput(res, "AC-75");
});

test("API-14: GET and HEAD of the page", async () => {
  const get = await request({ method: "GET", path: "/" });
  expect(get.status).toBe(200);
  expect(get.headers["content-type"]).toBe("text/html; charset=utf-8");
  expect(get.text).toMatch(/<!doctype html>/i);
  expect(get.text).toMatch(/<title>\s*Expense Splitter\s*<\/title>/);
  const head = await request({ method: "HEAD", path: "/" });
  expect(head.status).toBe(200);
  expect(head.headers["content-type"]).toBe(get.headers["content-type"]);
  expect(head.rawBody.length, "HEAD response has no body").toBe(0);
});

test("API-15: no file is served through a symbolic link inside wwwroot", async () => {
  const port = 5181;
  await waitForPort(port);
  const page = await request({ path: "/", port });
  expect(page.status, "GET / on the fixture copy").toBe(200);
  const control = await request({ path: "/fixture-real/control.html", port });
  expect(control.status, "a real file in a real subdirectory is served").toBe(200);
  expect(control.text).toContain("FIXTURE-CONTROL");
  for (const path of ["/fixture-file-link.html", "/fixture-relative-link.css", "/fixture-dir-link/secret.html", "/fixture-dir-link/style.css", "/fixture-real/nested-dir-link/secret.html"]) {
    expectNotServed(await request({ path, port }), path);
  }
});

test("API-16: nothing is served when wwwroot itself is a symbolic link", async () => {
  const port = 5182;
  await waitForPort(port);
  for (const path of ["/", "/index.html", "/secret.html", "/style.css"]) expectNotServed(await request({ path, port }), path);
  const res = await request({ method: "POST", path: "/api/calculate", port, headers: { "Content-Type": "application/json" }, body: ac("AC-1").input });
  expect(res.status, "the API still works").toBe(200);
  expect(res.text).toBe(`${ac("AC-1").expect.output}\n`);
});

test("API-17: an oversized declared body is refused at once, even if the client stops sending", async () => {
  const res = await stalledRequest({ path: "/api/calculate", headers: { "Content-Type": "application/json" }, declaredLength: 1_000_000, partial: ac("AC-1").input.slice(0, 16), timeout: 1_000 });
  expectError(res, 413, "REQUEST_TOO_LARGE");
  expect(res.elapsedMs).toBeLessThanOrEqual(1_000);
});
