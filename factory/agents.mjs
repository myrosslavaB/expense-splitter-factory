import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { runProcess } from "./lib.mjs";

export const MAKER_TOOLS = ["Read", "Write", "Edit", "Glob", "Grep"];

export function claudeArgs() {
  return [
    "--print",
    "--restricted",
    "--safe-mode",
    "--strict-mcp-config",
    "--disable-slash-commands",
    "--no-chrome",
    "--no-session-persistence",
    "--tools", MAKER_TOOLS.join(","),
    "--permission-mode", "acceptEdits",
    "--permission-prompts", "none",
    "--output-format", "stream-json",
    "--verbose",
  ];
}

export function claudeExecutable() {
  if (process.env.FACTORY_CLAUDE) return process.env.FACTORY_CLAUDE;
  const exe = process.platform === "win32" ? "claude.exe" : "claude";
  for (const dir of (process.env.PATH ?? "").split(process.platform === "win32" ? ";" : ":")) {
    if (dir && existsSync(join(dir, exe))) return join(dir, exe);
  }
  const data = join(process.env.LOCALAPPDATA ?? "", "Claude-Data");
  const found = [];
  const children = (d) => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => join(d, e.name)) : []);
  for (const pkg of children(data)) {
    for (const version of children(join(pkg, "claude-code"))) {
      for (const build of children(version)) {
        if (existsSync(join(build, exe))) found.push({ version, path: join(build, exe) });
      }
    }
  }
  found.sort((a, b) => a.version.localeCompare(b.version, undefined, { numeric: true }));
  if (!found.length) throw new Error("Claude Code executable not found; set FACTORY_CLAUDE");
  return found.at(-1).path;
}

export function parseEvents(stdout) {
  return stdout.split("\n").filter((l) => l.startsWith("{")).flatMap((l) => {
    try { return [JSON.parse(l)]; } catch { return []; }
  });
}

export async function claudeMaker({ workspace, prompt, timeout }) {
  const result = await runProcess(claudeExecutable(), claudeArgs(), { cwd: workspace, input: prompt, timeout });
  const events = parseEvents(result.stdout);
  const init = events.find((e) => e.type === "system" && e.subtype === "init");
  const final = events.findLast((e) => e.type === "result");
  if (result.exitCode === 0 && (!final || final.is_error)) result.exitCode = 1;
  const tools = init?.tools ?? [];
  if (init && (tools.some((t) => !MAKER_TOOLS.includes(t)) || (init.mcp_servers ?? []).length)) {
    result.boundaryViolation = `unexpected Claude Code tools: ${tools.join(",") || "none reported"}`;
  }
  return result;
}

export function codexExecutable() {
  if (process.env.FACTORY_CODEX) return process.env.FACTORY_CODEX;
  if (process.platform !== "win32") return "codex";
  const roots = [dirname(process.execPath), ...(process.env.PATH ?? "").split(";")];
  for (const root of roots) {
    const exe = join(root, "node_modules/@openai/codex/node_modules/@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/bin/codex.exe");
    if (existsSync(exe)) return exe;
  }
  throw new Error("Codex CLI executable not found; set FACTORY_CODEX");
}

const DISABLED_CODEX_FEATURES = [
  "plugins", "apps", "remote_plugin", "computer_use", "browser_use", "browser_use_external",
  "in_app_browser", "image_generation", "hooks", "memories", "tool_suggest",
  "shell_tool", "unified_exec", "view_image",
];

export function codexReviewArgs({ workspace, schema, output }) {
  return [
    "exec",
    "--cd", workspace,
    "--sandbox", "read-only",
    "--skip-git-repo-check",
    "--ephemeral",
    "--ignore-user-config",
    "--ignore-rules",
    "--no-subagents",
    "--no-read-memories",
    "--web-search", "disabled",
    ...DISABLED_CODEX_FEATURES.flatMap((f) => ["--disable", f]),
    "--output-schema", schema,
    "--output-last-message", output,
    "--json",
    "-",
  ];
}

export function codexReviewer({ workspace, prompt, timeout, schema, output }) {
  return runProcess(codexExecutable(), codexReviewArgs({ workspace, schema, output }), { cwd: workspace, input: prompt, timeout });
}
