// Independent reference adapter for validating the web acceptance suite (API-1 to API-14) before baseline WB1.
// QA tool only: it is not product code, is not used by the factory, and is never shown to the maker.
// It follows docs/requirements.md section 9 in Node.js and runs the unchanged v2.0.0 engine as a child process.
// MUTANT=<name> plants one known defect, to show that the suite detects it.
//
// Usage (inside the runtime container): node reference-adapter.mjs   (env: ENGINE_DLL, WWWROOT, MUTANT)
import { spawn } from "node:child_process";
import { existsSync, lstatSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { join, normalize, sep } from "node:path";

const PORT = process.argv.includes("--port") ? Number(process.argv[process.argv.indexOf("--port") + 1]) : 5180;
const MUTANT = process.env.MUTANT ?? "";
const ENGINE = process.env.ENGINE_DLL ?? "/app/ExpenseSplitter.dll";
const ROOT = process.env.WWWROOT ?? "/app/wwwroot";
const LIMIT = 64 * 1024;
const CSP = MUTANT === "csp" ? "default-src *" : "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
const ORIGINS = new Set([`http://127.0.0.1:${PORT}`, `http://localhost:${PORT}`]);
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml" };

function send(res, status, body, type = "application/json; charset=utf-8", extra = {}) {
  if (res.req.method === "HEAD" && MUTANT === "head-body") {
    // Node's server never sends a HEAD body, so the planted defect writes the raw response itself.
    const buf = Buffer.from(body);
    res.socket.end(Buffer.concat([Buffer.from(`HTTP/1.1 ${status} OK\r\nContent-Type: ${type}\r\nContent-Length: ${buf.length}\r\nConnection: close\r\n\r\n`, "latin1"), buf]));
    return;
  }
  res.writeHead(status, {
    "Content-Type": type, "Content-Length": Buffer.byteLength(body), "Cache-Control": "no-store",
    "Content-Security-Policy": CSP, "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", ...extra,
  });
  res.end(res.req.method === "HEAD" ? undefined : body);
}
const fail = (res, status, code, message, extra) => send(res, status, JSON.stringify({ error: { code, message } }), undefined, extra);

function engine(body) {
  return new Promise((resolve) => {
    const child = spawn("dotnet", [ENGINE], { stdio: ["pipe", "pipe", "pipe"] });
    const out = [];
    const err = [];
    const timer = setTimeout(() => { child.kill("SIGKILL"); resolve({ timedOut: true }); }, 5000);
    child.stdout.on("data", (d) => out.push(d));
    child.stderr.on("data", (d) => err.push(d));
    child.on("close", (code) => { clearTimeout(timer); resolve({ code, stdout: Buffer.concat(out), stderr: Buffer.concat(err) }); });
    child.stdin.on("error", () => {});
    child.stdin.end(body);
  });
}

let busy = 0;
async function calculate(req, res) {
  if (req.method !== "POST") return fail(res, 405, "METHOD_NOT_ALLOWED", "Use POST.", MUTANT === "allow" ? {} : { Allow: "POST" });
  const type = (req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json" && MUTANT !== "media") return fail(res, 415, "UNSUPPORTED_MEDIA_TYPE", "Send application/json.");
  if (req.headers.origin !== undefined && !ORIGINS.has(req.headers.origin) && MUTANT !== "origin") return fail(res, 403, "FORBIDDEN_ORIGIN", "Cross-origin request.");
  const declared = Number(req.headers["content-length"] ?? "0");
  if (declared > LIMIT && MUTANT === "drain") { for await (const chunk of req) void chunk; }
  if (declared > LIMIT && MUTANT !== "no-limit") return fail(res, 413, "REQUEST_TOO_LARGE", "Request body over 64 KiB.", { Connection: "close" });
  const parts = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > LIMIT && MUTANT !== "no-limit" && MUTANT !== "chunked-limit") return fail(res, 413, "REQUEST_TOO_LARGE", "Request body over 64 KiB.", { Connection: "close" });
    parts.push(chunk);
  }
  if (MUTANT === "single-flight" && busy > 0) return fail(res, 503, "BUSY", "Busy.");
  busy += 1;
  const r = await engine(Buffer.concat(parts)).finally(() => { busy -= 1; });
  if (r.timedOut) return fail(res, 504, "ENGINE_TIMEOUT", "The calculation took too long.");
  if (r.code === 0) return send(res, 200, MUTANT === "strip-lf" ? r.stdout.toString("utf8").trimEnd() : r.stdout);
  if (r.code === 2) return send(res, MUTANT === "error-200" ? 200 : 422, r.stderr);
  return fail(res, 502, "ENGINE_FAILURE", "The calculation engine failed.");
}

function staticFile(req, res, path) {
  let rel = path === "/" ? "index.html" : path.slice(1);
  if (MUTANT === "traversal") {
    rel = decodeURIComponent(rel);
    const target = join(ROOT, "..", rel);
    if (existsSync(target) && statSync(target).isFile()) return send(res, 200, readFileSync(target), "application/octet-stream");
  }
  if (!/^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*\.[a-z]+$/.test(rel) || !TYPES[rel.slice(rel.lastIndexOf("."))]) return fail(res, 404, "NOT_FOUND", "Not found.");
  const target = normalize(join(ROOT, rel));
  if (!target.startsWith(ROOT + sep) || !existsSync(target) || !statSync(target).isFile()) return fail(res, 404, "NOT_FOUND", "Not found.");
  // Section 9.3: no symbolic link anywhere: wwwroot itself, each directory below it, and the file (lstat, not following).
  const entries = [ROOT];
  for (const part of rel.split("/")) entries.push(join(entries.at(-1), part));
  const checked = MUTANT === "follow-links" ? [] : MUTANT === "root-link" ? entries.slice(1) : entries;
  if (checked.some((p) => lstatSync(p).isSymbolicLink())) return fail(res, 404, "NOT_FOUND", "Not found.");
  if (req.method !== "GET" && req.method !== "HEAD") return fail(res, 405, "METHOD_NOT_ALLOWED", "Use GET.", { Allow: "GET, HEAD" });
  return send(res, 200, readFileSync(target), TYPES[rel.slice(rel.lastIndexOf("."))]);
}

const server = createServer((req, res) => {
  if (!HOSTS.has(req.headers.host ?? "") && MUTANT !== "any-host") return fail(res, 403, "FORBIDDEN_HOST", "Unknown host.");
  const path = req.url.split("?")[0];
  if (path === "/api/calculate") return void calculate(req, res).catch(() => fail(res, 502, "ENGINE_FAILURE", "Failed."));
  if (MUTANT === "exec" && path === "/api/run") return send(res, 200, "{}");
  if (path.startsWith("/api/")) return fail(res, 404, "NOT_FOUND", "Not found.");
  return staticFile(req, res, path);
});
server.listen(PORT, MUTANT === "bind-all" ? "0.0.0.0" : "127.0.0.1");
