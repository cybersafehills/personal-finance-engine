#!/usr/bin/env node
// Turns a recorded guide capture (e2e/guides/*.capture.ts → test-results/
// guide-captures/<key>/) into the small files the app serves from
// public/guides/<key>/:
//   clip.webp   animated WebP that plays once and rests on its last frame:
//               the web card shows it as a plain image, no video player
//   clip.mp4    H.264, for native video players (the mobile app)
//   poster.webp the still shown before playing and with Reduce Motion on
//   still-<n>.webp one still per chapter (the side-by-side Reduce Motion view)
//   clip.json   size, length and chapter captions for the player
// and keeps a full-screen reference (reference.mp4) next to the capture so
// the crop in e2e/guides/clips.json can be checked.
//
// Usage: node scripts/guides/encode-clips.mjs [key ...]   (default: every key in clips.json)
// Needs ffmpeg on PATH. No audio is ever written.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const captures = process.env.GUIDE_CAPTURES_DIR ?? path.join(web, "test-results", "guide-captures");
const outRoot = process.env.GUIDE_OUTPUT_DIR ?? path.join(web, "public", "guides");
const manifest = JSON.parse(fs.readFileSync(path.join(web, "e2e", "guides", "clips.json"), "utf8"));

const keys = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(manifest).filter((k) => !k.startsWith("$"));

function ffmpeg(args) {
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "inherit" });
}

const even = (n) => Math.max(2, Math.round(n / 2) * 2);

for (const key of keys) {
  const spec = manifest[key];
  if (!spec) throw new Error(`No entry for ${key} in e2e/guides/clips.json`);
  const dir = path.join(captures, key);
  const timeline = JSON.parse(fs.readFileSync(path.join(dir, "timeline.json"), "utf8"));
  const { frames, durationMs, chapters, viewport } = timeline;

  // Frame size → CSS pixel scale.
  const probe = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width", "-of", "csv=p=0", path.join(dir, frames[0].file)], { encoding: "utf8" });
  const scale = Number(probe.trim()) / viewport.width;

  // Concat list with each frame held until the next one (Chromium only sends a frame when the screen changes).
  const lines = ["ffconcat version 1.0"];
  frames.forEach((f, i) => {
    const next = i + 1 < frames.length ? frames[i + 1].atMs : durationMs;
    lines.push(`file '${f.file}'`, `duration ${Math.max(0.001, (next - f.atMs) / 1000).toFixed(3)}`);
  });
  lines.push(`file '${frames.at(-1).file}'`);
  const list = path.join(dir, "frames.ffconcat");
  fs.writeFileSync(list, lines.join("\n") + "\n");

  const c = spec.crop;
  const crop = `crop=${even(c.width * scale)}:${even(c.height * scale)}:${Math.round(c.x * scale)}:${Math.round(c.y * scale)}`;
  const outW = even(spec.width * 2);
  const outH = even((c.height / c.width) * outW);
  const vf = `${crop},scale=${outW}:${outH}:flags=lanczos,fps=30,format=yuv420p`;
  const input = ["-f", "concat", "-safe", "0", "-i", list];

  const out = path.join(outRoot, key);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });

  ffmpeg([...input, "-vf", vf, "-an", "-c:v", "libx264", "-profile:v", "main", "-preset", "slow", "-crf", "26", "-movflags", "+faststart", path.join(out, "clip.mp4")]);
  // -loop 1: play once, then stay on the last frame.
  ffmpeg(["-i", path.join(out, "clip.mp4"), "-vf", "fps=20", "-an", "-c:v", "libwebp", "-lossless", "0", "-quality", "72", "-compression_level", "6", "-loop", "1", path.join(out, "clip.webp")]);

  const still = (atMs, file) => {
    const t = Math.min(Math.max(0, atMs), durationMs - 40) / 1000;
    ffmpeg(["-ss", t.toFixed(3), "-i", path.join(out, "clip.mp4"), "-frames:v", "1", "-c:v", "libwebp", "-quality", "82", path.join(out, file)]);
  };
  const posterAt = (spec.posterAtMs ?? -300) < 0 ? durationMs + (spec.posterAtMs ?? -300) : spec.posterAtMs;
  still(posterAt, "poster.webp");
  const chapterFiles = chapters.map((ch, i) => {
    const end = i + 1 < chapters.length ? chapters[i + 1].atMs : durationMs;
    const file = `still-${i + 1}.webp`;
    still(end - 300, file);
    return { atMs: ch.atMs, label: ch.label, still: file };
  });

  fs.writeFileSync(
    path.join(out, "clip.json"),
    JSON.stringify({ key, width: spec.width, height: Math.round((c.height / c.width) * spec.width), durationMs, chapters: chapterFiles }, null, 2) + "\n",
  );

  // Full-screen reference, to check the crop against.
  ffmpeg([...input, "-vf", `scale=390:-2:flags=lanczos,fps=30,format=yuv420p`, "-an", "-c:v", "libx264", "-crf", "28", "-movflags", "+faststart", path.join(dir, "reference.mp4")]);

  const sizes = fs.readdirSync(out).map((f) => `${f} ${(fs.statSync(path.join(out, f)).size / 1024).toFixed(1)} KB`);
  console.log(`${key}: ${(durationMs / 1000).toFixed(1)} s, ${frames.length} frames → ${path.relative(web, out)}\n  ${sizes.join("\n  ")}`);
}
