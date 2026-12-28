// Assembles the frames from record.mjs into an H.264 MP4 (1920x1080, 30 fps, no audio) with crossfades.
//   node submission/video-tools/build.mjs <frames-dir> <output.mp4>
// FFmpeg runs in a container without network: linuxserver/ffmpeg pinned by digest (FFmpeg 9.1, libx264).
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";

const FFMPEG_IMAGE = "linuxserver/ffmpeg@sha256:03edd818f750c2b144872eac9de11396efec9502fecebe4ad3491c84382dd07d";
const FPS = 30, FADE = 0.7;
const [framesDir, output] = process.argv.slice(2).map((p) => resolve(p));
if (!framesDir || !output) { console.error("usage: build.mjs <frames-dir> <output.mp4>"); process.exit(2); }
const { shots } = JSON.parse(readFileSync(`${framesDir}/manifest.json`, "utf8"));

const inputs = [], filters = [], durations = [];
shots.forEach((s, i) => {
  if (s.frames) {
    inputs.push("-framerate", String(s.fps), "-i", `/frames/${s.id}-%03d.png`);
    filters.push(`[${i}:v]fps=${FPS},tpad=stop_mode=clone:stop_duration=${s.holdSeconds},format=yuv420p,setsar=1,settb=AVTB[v${i}]`);
    durations.push(s.frames / s.fps + s.holdSeconds);
  } else {
    inputs.push("-loop", "1", "-framerate", String(FPS), "-t", String(s.seconds), "-i", `/frames/${s.id}.png`);
    filters.push(`[${i}:v]fps=${FPS},format=yuv420p,setsar=1,settb=AVTB[v${i}]`);
    durations.push(s.seconds);
  }
});
let last = "v0", offset = 0;
for (let i = 1; i < shots.length; i++) {
  offset += durations[i - 1] - FADE;
  const out = i === shots.length - 1 ? "xf" : `x${i}`;
  filters.push(`[${last}][v${i}]xfade=transition=fade:duration=${FADE}:offset=${offset.toFixed(3)}[${out}]`);
  last = out;
}
const total = durations.reduce((a, b) => a + b, 0) - FADE * (shots.length - 1);
filters.push(`[${last}]fade=t=in:st=0:d=0.8,fade=t=out:st=${(total - 1).toFixed(3)}:d=1[out]`);

const args = ["run", "--rm", "--network", "none", "--read-only", "--tmpfs", "/tmp", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--user", "1654:1654", "--entrypoint", "/usr/local/bin/ffmpeg",
  "-v", `${framesDir}:/frames:ro`, "-v", `${dirname(output)}:/output`, FFMPEG_IMAGE,
  "-hide_banner", "-y", ...inputs, "-filter_complex", filters.join(";"), "-map", "[out]", "-an",
  "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-tune", "stillimage", "-profile:v", "high", "-pix_fmt", "yuv420p",
  "-r", String(FPS), "-movflags", "+faststart", `/output/${basename(output)}`];
console.log(`shots ${shots.length}, planned duration ${total.toFixed(2)} s`);
const r = spawnSync("docker", args, { stdio: ["ignore", "inherit", "pipe"], encoding: "utf8", env: { ...process.env, MSYS_NO_PATHCONV: "1" } });
if (r.status !== 0) { console.error(r.stderr.slice(-4000)); process.exit(r.status ?? 1); }
console.log(r.stderr.split("\n").filter((l) => /^(frame=|video:|\[libx264.*kb\/s)/.test(l.trim())).slice(-3).join("\n"));
