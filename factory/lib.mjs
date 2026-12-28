import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";

export const METHOD = "acceptance-test";
export const APP_DIR = "src/ExpenseSplitter";
export const APP_PROJECT = `${APP_DIR}/ExpenseSplitter.csproj`;
export const TEST_DIR = "tests/ExpenseSplitter.Tests";
export const TEST_PROJECT = `${TEST_DIR}/ExpenseSplitter.Tests.csproj`;
export const TEST_HARNESS = `${TEST_DIR}/TestHarness.cs`;
export const WEB_DIR = "src/ExpenseSplitter.Web";
export const WEB_PROJECT = `${WEB_DIR}/ExpenseSplitter.Web.csproj`;
export const WEB_ROOT = `${WEB_DIR}/wwwroot`;
// F4/F5: the maker writes the web adapter and unit tests. The engine (APP_DIR) is read-only and always taken from the baseline.
export const SOURCE_DIRS = [WEB_DIR, TEST_DIR];
export const ASSET_EXTENSIONS = [".html", ".css", ".js", ".svg"];
export const MAX_ASSET_BYTES = 256 * 1024;
export const MAX_ATTEMPTS = 3;
export const TIMEOUTS = { agent: 15 * 60_000, review: 10 * 60_000, build: 2 * 60_000, unit: 60_000, case: 10_000, web: 5 * 60_000, webCase: 30_000 };
export const isMakerSource = (path) => {
  if (path === TEST_HARNESS || path === WEB_PROJECT) return false;
  if (path.endsWith(".cs")) return path.startsWith(`${WEB_DIR}/`) || path.startsWith(`${TEST_DIR}/`);
  return path.startsWith(`${WEB_ROOT}/`) && ASSET_EXTENSIONS.some((e) => path.endsWith(e));
};

export const PROTECTED = [
  "docs/requirements.md",
  "docs/factory-requirements.md",
  "docs/factory-plan.md",
  "docs/mvp-capability-plan.md",
  "openspec",
  "acceptance",
  "factory",
  "scripts",
  "package.json",
  "package-lock.json",
  "global.json",
  "ExpenseSplitter.slnx",
  APP_DIR,
  APP_PROJECT,
  WEB_PROJECT,
  TEST_PROJECT,
  TEST_HARNESS,
];

// Files MSBuild would pick up from the repository root or src/.
const BUILD_INJECTION = /(^|\/)(Directory\.Build\.(props|targets|rsp)|Directory\.Packages\.props|Directory\.Solution\.(props|targets)|nuget\.config|MSBuild\.rsp)$/i;

export function git(repo, args, opts = {}) {
  const r = spawnSync("git", args, { cwd: repo, maxBuffer: 64 * 1024 * 1024, ...opts });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${r.stderr?.toString().trim()}`);
  return opts.buffer ? r.stdout : r.stdout.toString("utf8").trim();
}

export function resolveSha(repo, ref) {
  if (!ref) throw new Error("missing Git reference");
  return git(repo, ["rev-parse", "--verify", `${ref}^{commit}`]);
}

export function listTree(repo, sha, paths = []) {
  const out = git(repo, ["ls-tree", "-r", "-z", sha, "--", ...paths]);
  return out.split("\0").filter(Boolean).map((line) => {
    const [meta, path] = line.split("\t");
    const [mode, type, object] = meta.split(" ");
    return { mode, type, object, path };
  });
}

export function readBlob(repo, object) {
  return git(repo, ["cat-file", "blob", object], { buffer: true });
}

export function exportTree(repo, sha, paths, dest, filter = () => true) {
  const files = listTree(repo, sha, paths).filter((f) => filter(f.path));
  for (const f of files) {
    if (f.type !== "blob" || f.mode === "120000") throw new Error(`unsupported entry ${f.path}`);
    const target = join(dest, f.path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, readBlob(repo, f.object));
  }
  return files.map((f) => f.path);
}

export function tempDir(prefix) {
  return mkdtempSync(join(realpathSync.native(tmpdir()), `expense-factory-${prefix}-`));
}

export function cleanup(dir) {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

export function integrityViolations(repo, baseline) {
  const changed = git(repo, ["diff", "--name-only", baseline, "--", ...PROTECTED]).split("\n").filter(Boolean);
  const untracked = git(repo, ["ls-files", "--others", "--exclude-standard", "--", ...PROTECTED]).split("\n").filter(Boolean);
  const injected = [];
  for (const dir of ["", "src", APP_DIR, WEB_DIR, "tests", TEST_DIR]) {
    const abs = join(repo, dir);
    if (!existsSync(abs)) continue;
    for (const name of readdirSync(abs)) {
      const rel = dir ? `${dir}/${name}` : name;
      if (BUILD_INJECTION.test(rel)) injected.push(rel);
    }
  }
  return [...new Set([...changed, ...untracked, ...injected])].sort();
}

export function killTree(pid) {
  if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
  else {
    try { process.kill(-pid, "SIGKILL"); } catch { /* already gone */ }
  }
}

export function runProcess(command, args, { cwd, input = "", timeout, env = process.env, shell = false } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(command, args, { cwd, env, shell, windowsHide: true, detached: process.platform !== "win32" });
    const out = [];
    const err = [];
    let timedOut = false;
    let done = false;
    const finish = (code, error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({
        command: [command, ...args].join(" "),
        exitCode: code,
        timedOut,
        durationMs: Date.now() - started,
        stdout: Buffer.concat(out).toString("utf8"),
        stderr: Buffer.concat(err).toString("utf8") + (error ? String(error) : ""),
      });
    };
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child.pid);
      setTimeout(() => finish(null), 2000).unref();
    }, timeout);
    child.stdout.on("data", (d) => out.push(d));
    child.stderr.on("data", (d) => err.push(d));
    child.stdin.on("error", () => {});
    child.on("error", (e) => finish(null, e));
    child.on("close", (code) => finish(code));
    child.stdin.end(input);
  });
}

// Collect maker-owned files from the agent's source directories: .cs files in the web and test projects,
// and .html, .css, .js and .svg files of at most MAX_ASSET_BYTES under wwwroot (F4).
export function collectSources(workspace) {
  const files = new Map();
  const rejected = [];
  const fixed = new Set([WEB_PROJECT, TEST_PROJECT, TEST_HARNESS]);
  const walk = (current) => {
    for (const name of readdirSync(current).sort()) {
      const abs = join(current, name);
      const rel = relative(workspace, abs).split(sep).join("/");
      const st = lstatSync(abs);
      if (st.isSymbolicLink()) { rejected.push(rel); continue; }
      if (st.isDirectory()) {
        if (name === "bin" || name === "obj") continue;
        walk(abs);
      } else if (fixed.has(rel)) {
        continue;
      } else if (st.isFile() && isMakerSource(rel) && /^[A-Za-z0-9_./-]+$/.test(rel)) {
        if (!rel.endsWith(".cs") && st.size > MAX_ASSET_BYTES) rejected.push(`${rel} (larger than ${MAX_ASSET_BYTES} bytes)`);
        else files.set(rel, readFileSync(abs));
      } else {
        rejected.push(rel);
      }
    }
  };
  for (const dir of SOURCE_DIRS) {
    const parts = dir.split("/");
    let current = workspace;
    let safe = true;
    for (const part of parts) {
      current = join(current, part);
      if (!existsSync(current) || !lstatSync(current).isDirectory()) { safe = false; break; }
    }
    if (safe) walk(current);
    else rejected.push(`${dir} (missing or not a directory)`);
  }
  return { files, rejected };
}

// F5: list engine files in the workspace that differ from the baseline (changed, added or deleted).
export function engineChanges(workspace, repo, baseline) {
  const expected = new Map(listTree(repo, baseline, [APP_DIR]).map((f) => [f.path, readBlob(repo, f.object)]));
  const changed = [];
  const walk = (current) => {
    if (!existsSync(current)) return;
    for (const name of readdirSync(current).sort()) {
      const abs = join(current, name);
      const rel = relative(workspace, abs).split(sep).join("/");
      const st = lstatSync(abs);
      if (st.isDirectory() && !st.isSymbolicLink()) {
        if (name !== "bin" && name !== "obj") walk(abs);
      } else if (!expected.has(rel) || !st.isFile() || !readFileSync(abs).equals(expected.get(rel))) {
        changed.push(rel);
      }
      expected.delete(rel);
    }
  };
  walk(join(workspace, APP_DIR));
  return [...changed, ...expected.keys()].sort();
}

// Create a commit from the baseline tree with the maker's files replaced. Files outside SOURCE_DIRS,
// including the engine, stay exactly as in the baseline.
export function commitCandidate(repo, baseline, parent, sources, message) {
  const dir = tempDir("index");
  const env = { ...process.env, GIT_INDEX_FILE: join(dir, "index") };
  try {
    git(repo, ["read-tree", baseline], { env });
    for (const f of listTree(repo, baseline, SOURCE_DIRS)) {
      if (isMakerSource(f.path)) git(repo, ["update-index", "--force-remove", f.path], { env });
    }
    for (const [rel, content] of sources) {
      const object = git(repo, ["hash-object", "-w", "--stdin"], { input: content });
      git(repo, ["update-index", "--add", "--cacheinfo", `100644,${object},${rel}`], { env });
    }
    const tree = git(repo, ["write-tree"], { env });
    return git(repo, ["commit-tree", tree, "-p", parent, "-m", message]);
  } finally {
    cleanup(dir);
  }
}

export function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith("--")) throw new Error(`unexpected argument ${argv[i]}`);
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) args[key] = true;
    else { args[key] = next; i += 1; }
  }
  return args;
}

export function writeJson(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
}

// Candidate code is built and executed only inside Docker containers.
// Images are pinned by digest; containers get no network, no host environment,
// a read-only root file system, and only a temporary export of the candidate.
export const SANDBOX = {
  sdkImage: "mcr.microsoft.com/dotnet/sdk@sha256:20ea3ff66cb468380b277c332b64cf816a385e44179a11f43fbd9385de4b0f60",
  runtimeImage: "mcr.microsoft.com/dotnet/runtime@sha256:5248d1fe87c7a74753b99db96a1509850cd22329285e614a2b58a21956ab785d",
  // F6: mcr.microsoft.com/playwright:v1.66.1-noble. Must match @playwright/test in package.json (checked by preflight and the web stage).
  playwrightImage: "mcr.microsoft.com/playwright@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199",
  playwrightVersion: "1.66.1",
  user: "1654:1654",
  webPort: 5180,
};

const HARDENING = [
  "--rm", "--pull", "never", "--network", "none", "--read-only", "--cap-drop", "ALL",
  "--security-opt", "no-new-privileges", "--user", SANDBOX.user, "--cpus", "2",
];

const BUILD_VARS = {
  HOME: "/tmp", DOTNET_CLI_HOME: "/tmp", NUGET_PACKAGES: "/tmp/nuget", DOTNET_CLI_TELEMETRY_OPTOUT: "1",
  DOTNET_NOLOGO: "1", DOTNET_SKIP_FIRST_TIME_EXPERIENCE: "1", DOTNET_GENERATE_ASPNET_CERTIFICATE: "false",
  MSBUILDDISABLENODEREUSE: "1", UseSharedCompilation: "false",
};

const envArgs = (vars) => Object.entries(vars).flatMap(([k, v]) => ["--env", `${k}=${v}`]);
const bind = (source, target, readonly) => ["--mount", `type=bind,source=${source},target=${target}${readonly ? ",readonly" : ""}`];

// Build a project inside the SDK container. Only `hostDir` (a temporary export) is mounted, read-write.
export function sandboxBuildArgs({ name, hostDir, project }) {
  return [
    "run", "--name", name, ...HARDENING, "--memory", "2g", "--pids-limit", "512",
    "--tmpfs", "/tmp:exec,size=1g", ...envArgs(BUILD_VARS), ...bind(hostDir, "/work", false), "--workdir", "/work",
    SANDBOX.sdkImage,
    "dotnet", "build", project, "-c", "Release", "-o", "/work/out", "--nologo", "-v", "q", "-p:UseSharedCompilation=false",
  ];
}

// Run a built assembly inside the runtime container. The build output is mounted read-only.
export function sandboxExecArgs({ name, outDir, dll, args = [] }) {
  return [
    "run", "--name", name, "--interactive", ...HARDENING, "--memory", "512m", "--pids-limit", "128",
    "--tmpfs", "/tmp:size=64m", ...envArgs({ HOME: "/tmp", DOTNET_EnableDiagnostics: "0", DOTNET_CLI_TELEMETRY_OPTOUT: "1" }),
    ...bind(outDir, "/app", true), "--workdir", "/tmp",
    SANDBOX.runtimeImage, "dotnet", `/app/${dll}`, ...args,
  ];
}

// F6: start the web adapter detached in the runtime container, with the same hardening and no network.
// Only the build output is mounted, read-only. The default command runs ExpenseSplitter.Web.dll without arguments.
// The container is kept after it exits (no --rm) so its state and output can be reported; the stage removes it.
// Fixture copies of the adapter (API-15, API-16) join the first app's network namespace (`network: container:<app>`)
// and get a private tmpfs at /fixture, where the baseline fixture script builds their file layout.
export function sandboxServeArgs({ name, outDir, command = ["dotnet", "/app/ExpenseSplitter.Web.dll"], network = "none", fixture = false }) {
  if (network !== "none" && !/^container:expense-factory-[a-z0-9-]+$/.test(network)) throw new Error(`unsupported app network ${network}`);
  const hardening = HARDENING.filter((a) => a !== "--rm");
  hardening[hardening.indexOf("--network") + 1] = network;
  return [
    "run", "--name", name, "--detach", ...hardening, "--memory", "1g", "--pids-limit", "256",
    "--tmpfs", "/tmp:size=64m", ...(fixture ? ["--tmpfs", "/fixture:exec,size=512m,mode=1777"] : []), ...envArgs({ HOME: "/tmp", DOTNET_EnableDiagnostics: "0", DOTNET_CLI_TELEMETRY_OPTOUT: "1" }),
    ...bind(outDir, "/app", true), "--workdir", "/tmp",
    SANDBOX.runtimeImage, ...command,
  ];
}

// F6: run the Playwright tests in the app container's network namespace (loopback only, no route).
// The suite and the trusted node_modules are read-only; the results directory is the only writable mount.
export function sandboxTesterArgs({ name, app, nodeModules, suiteDir, resultsDir, config = "/work/acceptance/web/playwright.config.mjs" }) {
  return [
    "run", "--name", name, "--rm", "--pull", "never", "--network", `container:${app}`, "--read-only", "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges", "--user", SANDBOX.user, "--cpus", "2", "--memory", "2g", "--pids-limit", "512", "--shm-size", "256m",
    "--tmpfs", "/tmp:exec,size=512m", ...envArgs({ HOME: "/tmp", CI: "1", PLAYWRIGHT_BROWSERS_PATH: "/ms-playwright", WEB_RESULTS: "/results" }),
    ...bind(nodeModules, "/work/node_modules", true), ...bind(suiteDir, "/work/acceptance", true), ...bind(resultsDir, "/results", false),
    "--workdir", config.slice(0, config.lastIndexOf("/")),
    SANDBOX.playwrightImage, "node", "/work/node_modules/@playwright/test/cli.js", "test", "--config", config,
    "--workers", "1", "--retries", "0", "--forbid-only",
  ];
}

// Run a docker command; remove the container if it outlives the timeout.
export async function runSandboxed(makeArgs, params, { input = "", timeout }) {
  const name = `expense-factory-${randomBytes(8).toString("hex")}`;
  const result = await runProcess("docker", makeArgs({ ...params, name }), { input, timeout });
  if (result.timedOut) spawnSync("docker", ["rm", "--force", name], { stdio: "ignore" });
  return result;
}

// Fail closed when Docker or a pinned image is unavailable.
export function assertSandboxReady() {
  for (const image of [SANDBOX.sdkImage, SANDBOX.runtimeImage, SANDBOX.playwrightImage]) {
    const r = spawnSync("docker", ["image", "inspect", "--format", "{{.Id}}", image], { encoding: "utf8" });
    if (r.status !== 0) throw new Error(`sandbox image unavailable: ${image}. Run docker pull ${image}. ${(r.stderr ?? "").trim()}`);
  }
  const info = spawnSync("docker", ["info", "--format", "{{.OSType}}"], { encoding: "utf8" });
  if (info.status !== 0 || info.stdout.trim() !== "linux") throw new Error("Docker with a Linux engine is required for the sandbox");
}

export function sandboxDescription() {
  return {
    engine: "docker",
    sdkImage: SANDBOX.sdkImage,
    runtimeImage: SANDBOX.runtimeImage,
    user: SANDBOX.user,
    network: "none",
    rootFileSystem: "read-only",
    capabilities: "all dropped",
    hostEnvironment: "not passed",
    mounts: "build: temporary export of baseline project files, the baseline engine and candidate sources (read-write); run: build output (read-only)",
    web: {
      playwrightImage: SANDBOX.playwrightImage,
      playwrightVersion: SANDBOX.playwrightVersion,
      app: "runtime image, same hardening, network none, build output read-only",
      tester: "Playwright image, network namespace of the app container (loopback only), read-only, non-root, no capabilities; suite and node_modules read-only, results directory writable",
    },
  };
}

export function toolVersion(command) {
  const r = spawnSync(command, ["--version"], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : "unavailable";
}
