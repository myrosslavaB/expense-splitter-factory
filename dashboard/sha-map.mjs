// Optional map from the SHAs recorded in the evidence to the SHAs of a republished copy of this repository
// (docs/publication/sha-map.json). The evidence keeps the recorded SHAs. Git lookups are translated to the published
// commits, and SHAs that git returns are translated back, so the dashboard matches tags and branches to the evidence.
// Without the file, both translations are the identity.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const SHA_MAP_FILE = "docs/publication/sha-map.json";
const ARG = /^([0-9a-f]{7,40})((?:[:^~].*)?)$/;

export function loadShaMap(repo) {
  const file = join(repo, SHA_MAP_FILE);
  if (!existsSync(file)) return { size: 0, toPublished: (s) => s, toRecorded: (s) => s, arg: (a) => a, output: (o) => o };
  const commits = JSON.parse(readFileSync(file, "utf8")).commits ?? [];
  // The map is also kept in the original repository, where the published commits don't exist: use it only where they do.
  const present = commits.length > 0 && spawnSync("git", ["cat-file", "-e", `${commits.at(-1).published}^{commit}`], { cwd: repo }).status === 0;
  if (!present) return { size: 0, toPublished: (s) => s, toRecorded: (s) => s, arg: (a) => a, output: (o) => o };
  const toPub = new Map(commits.map((c) => [c.recorded, c.published]));
  const toRec = new Map(commits.map((c) => [c.published, c.recorded]));
  const toPublished = (sha) => {
    if (toPub.has(sha)) return toPub.get(sha);
    const hits = [...toPub.keys()].filter((k) => k.startsWith(sha));
    return hits.length === 1 ? toPub.get(hits[0]) : sha;
  };
  const toRecorded = (sha) => toRec.get(sha) ?? sha;
  return {
    size: commits.length, toPublished, toRecorded,
    // A git argument such as "fb8c8f8" or "fb8c8f8:acceptance/cases.json".
    arg: (a) => { const m = ARG.exec(a); return m ? toPublished(m[1]) + m[2] : a; },
    // Full SHAs in git output.
    output: (o) => (typeof o === "string" ? o.replace(/\b[0-9a-f]{40}\b/g, toRecorded) : o),
  };
}
