import { spawn, spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";

export const METHOD = "acceptance-test";
export const APP_DIR = "src/ExpenseSplitter";
export const APP_PROJECT = `${APP_DIR}/ExpenseSplitter.csproj`;
export const TEST_DIR = "tests/ExpenseSplitter.Tests";
export const TEST_PROJECT = `${TEST_DIR}/ExpenseSplitter.Tests.csproj`;
export const TEST_HARNESS = `${TEST_DIR}/TestHarness.cs`;
export const SOURCE_DIRS = [APP_DIR, TEST_DIR];
export const MAX_ATTEMPTS = 3;
export const TIMEOUTS = { agent: 15 * 60_000, review: 10 * 60_000, build: 2 * 60_000, unit: 60_000, case: 10_000 };
export const isMakerSource = (path) => path.endsWith(".cs") && path !== TEST_HARNESS;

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
  APP_PROJECT,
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
  for (const dir of ["", "src", APP_DIR, "tests", TEST_DIR]) {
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

// Collect only regular .cs files from the agent's source directory.
// Returns repository-relative paths of maker-owned .cs files.
export function collectSources(workspace) {
  const files = new Map();
  const rejected = [];
  const fixed = new Set([APP_PROJECT, TEST_PROJECT, TEST_HARNESS]);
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
        files.set(rel, readFileSync(abs));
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

// Create a commit from the baseline tree with the maker's .cs files replaced.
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

export function toolVersion(command) {
  const r = spawnSync(command, ["--version"], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : "unavailable";
}
