// Local, read-only dashboard server.
//   node dashboard/serve.mjs [--port 4178] [--no-open]
// Serves dashboard/public/ and GET /api/evidence (rebuilt from the repository on every request).
// Binds to 127.0.0.1 only. Accepts only GET and HEAD. Has no endpoint that runs agents or writes files.
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DEFAULT_REPO, buildEvidence } from "./export.mjs";

const PUBLIC = resolve(fileURLToPath(new URL("./public", import.meta.url)));
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml" };
const HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

export function createDashboardServer({ repo = DEFAULT_REPO, build = buildEvidence } = {}) {
  return createServer(async (req, res) => {
    const send = (status, body, type = "text/plain; charset=utf-8", extra = {}) => {
      res.writeHead(status, { ...HEADERS, "Content-Type": type, ...extra });
      res.end(req.method === "HEAD" ? undefined : body);
    };
    if (req.method !== "GET" && req.method !== "HEAD") return send(405, "Read-only dashboard: only GET and HEAD are allowed.\n", undefined, { Allow: "GET, HEAD" });
    let path;
    try { path = decodeURIComponent(new URL(req.url, "http://localhost").pathname); } catch { return send(400, "Bad request\n"); }
    if (path === "/api/evidence") {
      try { return send(200, JSON.stringify(await build({ repo })), "application/json; charset=utf-8"); }
      catch (e) { return send(500, JSON.stringify({ error: `evidence export failed: ${e.message}` }), "application/json; charset=utf-8"); }
    }
    const rel = path === "/" ? "index.html" : path.replace(/^\/+/, "");
    const file = normalize(join(PUBLIC, rel));
    if (!file.startsWith(PUBLIC + sep) || !TYPES[extname(file)]) return send(404, "Not found\n");
    try { return send(200, await readFile(file), TYPES[extname(file)]); } catch { return send(404, "Not found\n"); }
  });
}

function openBrowser(url) {
  const [cmd, args] = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  try { spawn(cmd, args, { stdio: "ignore", detached: true, windowsHide: true }).unref(); } catch { /* the URL is printed anyway */ }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const argv = process.argv.slice(2);
  const portArg = argv.indexOf("--port");
  const port = portArg >= 0 ? Number(argv[portArg + 1]) : Number(process.env.DASHBOARD_PORT ?? 4178);
  if (!Number.isInteger(port) || port < 0 || port > 65535) { console.error("invalid --port"); process.exit(2); }
  const server = createDashboardServer();
  server.on("error", (e) => { console.error(`dashboard: ${e.message}`); process.exit(1); });
  server.listen(port, "127.0.0.1", () => {
    const url = `http://127.0.0.1:${server.address().port}/`;
    console.log(`Factory dashboard (read-only): ${url}`);
    console.log("Evidence is re-read on every page load and on Refresh. Press Ctrl+C to stop.");
    if (!argv.includes("--no-open")) openBrowser(url);
  });
}
