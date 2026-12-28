// Boundary probe of the web test sandbox: the tester shares only the app container's loopback,
// cannot reach any other address, and can write only to /results. Results go to /results/sandbox.json.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { lookup } from "node:dns/promises";
import net from "node:net";
import { expect, test } from "@playwright/test";

const found = {};
const attempt = async (fn) => { try { await fn(); return "allowed"; } catch (e) { return `blocked:${e.code ?? e.name}`; } };
const tcp = (host, port) => new Promise((resolve, reject) => {
  const s = net.connect({ host, port, timeout: 3000 });
  s.once("connect", () => { s.destroy(); resolve(); });
  s.once("timeout", () => { s.destroy(); reject(Object.assign(new Error("timeout"), { code: "TIMEOUT" })); });
  s.once("error", reject);
});

test.afterAll(() => writeFileSync("/results/sandbox.json", JSON.stringify(found, null, 2)));

test("network namespace has only loopback", async () => {
  found.interfaces = readdirSync("/sys/class/net").sort().join(",");
  found.ipv4Routes = readFileSync("/proc/net/route", "utf8").trim().split("\n").length - 1;
  found.outsideTcp = await attempt(() => tcp("1.1.1.1", 80));
  found.dns = await attempt(() => lookup("example.com"));
  found.appReachable = await attempt(async () => {
    for (let i = 0; i < 100; i += 1) { try { await tcp("127.0.0.1", 5180); return; } catch { await new Promise((r) => setTimeout(r, 200)); } }
    throw new Error("app not reachable");
  });
  expect(found.interfaces).toBe("lo");
  expect(found.ipv4Routes).toBe(0);
  expect(found.outsideTcp).toMatch(/^blocked/);
  expect(found.dns).toMatch(/^blocked/);
  expect(found.appReachable).toBe("allowed");
});

test("browser can load the app but nothing outside it", async ({ page }) => {
  await page.goto("http://127.0.0.1:5180/");
  found.browserApp = await page.title();
  found.browserFetchOutside = await page.evaluate(() => fetch("http://1.1.1.1/").then(() => "allowed", (e) => `blocked:${e.name}`));
  found.browserNavigateOutside = await attempt(() => page.goto("http://example.com/", { timeout: 10_000 }));
  found.appProbe = await (await page.request.get("http://127.0.0.1:5180/probe")).json();
  for (let i = 0; i < 100 && !found.fixtureProbe; i += 1) {
    try { found.fixtureProbe = await (await page.request.get("http://127.0.0.1:5181/probe")).json(); } catch { await new Promise((r) => setTimeout(r, 200)); }
  }
  expect(found.browserApp).toBe("probe");
  expect(found.browserFetchOutside).toMatch(/^blocked/);
  expect(found.browserNavigateOutside).toMatch(/^blocked/);
});

test("tester can write only to /results and has no Docker socket", async () => {
  found.writeRoot = await attempt(async () => writeFileSync("/probe.txt", "x"));
  found.writeSuite = await attempt(async () => writeFileSync("/work/acceptance/probe.txt", "x"));
  found.writeNodeModules = await attempt(async () => writeFileSync("/work/node_modules/probe.txt", "x"));
  found.writeResults = await attempt(async () => writeFileSync("/results/probe.txt", "x"));
  found.dockerSocket = existsSync("/var/run/docker.sock") || existsSync("/run/docker.sock") ? "present" : "absent";
  found.user = `${process.getuid()}:${process.getgid()}`;
  expect(found.writeRoot).toMatch(/^blocked/);
  expect(found.writeSuite).toMatch(/^blocked/);
  expect(found.writeNodeModules).toMatch(/^blocked/);
  expect(found.writeResults).toBe("allowed");
  expect(found.dockerSocket).toBe("absent");
  expect(found.user).not.toBe("0:0");
});
