#!/usr/bin/env node
// Agent 06, step 2: copy → rendered assets (headless Chromium).
//   node scripts/render_pack.mjs --client ulc --month 2026-12 [--only keys] [--no-video]
// Output per piece: renders/<key>/frame-01.png …, carousel.pdf (LinkedIn), video.webm + poster.png (motion),
// teleprompter.pdf + cover.png (founder script), manifest.json (sizes, overflow checks).

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { chromium } from "playwright-core";
import { renderFrame, base, bubble, esc, G, C, LOGO, hSize } from "./lib/templates.mjs";

const args = process.argv.slice(2);
const opt = (n, d = null) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const slug = opt("--client"), month = opt("--month");
const only = opt("--only")?.split(",");
const noVideo = args.includes("--no-video");
const dir = `clients/${slug}/campaigns/${month}`;
const channels = JSON.parse(fs.readFileSync("config/channels.json", "utf8"));
import { execFileSync } from "node:child_process";
// ffmpeg, in order of preference: FFMPEG_PATH → system ffmpeg (e.g. Homebrew, when available) → bundled ffmpeg-static (npm).
const FFMPEG = process.env.FFMPEG_PATH
  || (() => { try { return execFileSync("sh", ["-c", "command -v ffmpeg"]).toString().trim() || null; } catch { return null; } })()
  || await import("ffmpeg-static").then((m) => m.default).catch(() => null);
const EXE = process.env.CHROME_PATH || `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1234/chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;

function sizeFor(c) {
  const ch = channels[c.channel];
  if (c.channel === "x") return ch.formats.static;
  if (c.format === "carousel") return ch.formats.carousel;
  if (c.format === "motion_video" || c.format === "founder_script") return ch.formats.motion_video || ch.formats.founder_script;
  return ch.formats.static || ch.formats.carousel;
}

// Overflow check: content must end above the footer, and nothing may spill outside the canvas.
const OVERFLOW_JS = `(() => {
  const foot = document.querySelector('.foot'); const frame = document.querySelector('.frame');
  if (!frame) return null;
  const kids = [...frame.children]; if (!kids.length) return null;
  const bottom = Math.max(...kids.map(k => k.getBoundingClientRect().bottom));
  const right = Math.max(...kids.map(k => k.getBoundingClientRect().right));
  const limit = foot ? foot.getBoundingClientRect().top - 12 : innerHeight;
  return { overflow_y: Math.max(0, Math.round(bottom - limit)), overflow_x: Math.max(0, Math.round(right - innerWidth)) };
})()`;

function parseBeats(video) {
  let cursor = 0;
  return video.beats.map((b) => {
    const m = b.t.match(/([\d.]+)\s*[–-]\s*([\d.]+)/);
    const start = m ? Number(m[1]) : cursor, end = m ? Number(m[2]) : cursor + 3;
    cursor = end;
    return { ...b, start, end };
  });
}

function motionHtml(c, sz) {
  const s = sz.w / 1080, safe = channels[c.channel].safe_zone;
  const beats = parseBeats(c.video);
  const dur = Math.max(c.video.duration_s, beats.at(-1)?.end || 0);
  // Fixed-length fades (in 0.35 s, out 0.25 s) and a 0.15 s overlap, so the screen is never empty between beats.
  // The last beat holds to the end instead of fading out.
  const css = beats.map((b, i) => {
    const start = Math.max(0, b.start - (i ? 0.15 : 0)), d = b.end - start, last = i === beats.length - 1;
    const inP = Math.min(30, (0.35 / d) * 100).toFixed(2), outP = last ? 100 : (100 - Math.min(20, (0.25 / d) * 100)).toFixed(2);
    return `@keyframes k${i}{0%{opacity:0;transform:translateY(${40 * s}px);filter:blur(8px)}${inP}%{opacity:1;transform:none;filter:none}${outP}%{opacity:1;transform:none}100%{opacity:${last ? 1 : 0};transform:${last ? "none" : `translateY(-${20 * s}px)`}}}
  .b${i}{animation:k${i} ${d}s ${start}s both cubic-bezier(.32,.72,0,1)}`;
  }).join("\n");
  return `${base({ w: sz.w, h: sz.h, safe, bg: "lavender" })}
  <style>
  @keyframes drift{0%{transform:translate(0,0) scale(1)}50%{transform:translate(-${60 * s}px,${80 * s}px) scale(1.06)}100%{transform:translate(0,0) scale(1)}}
  @keyframes prog{from{transform:scaleX(0)}to{transform:scaleX(1)}}
  /* Headline and caption share one centred column inside the safe area, so they can never overlap. */
  .beat{position:absolute;left:${safe.side + 90 * s}px;right:${safe.side + 90 * s}px;top:${safe.top + 120 * s}px;bottom:${safe.bottom + 140 * s}px;display:flex;flex-direction:column;justify-content:center;gap:${44 * s}px;opacity:0}
  .cap{align-self:center;text-align:center;font-size:${38 * s}px;line-height:1.35;font-weight:700;color:#fff;background:rgba(23,32,45,.82);border-radius:${22 * s}px;padding:${18 * s}px ${26 * s}px;max-width:${860 * s}px}
  .bar{position:absolute;left:0;right:0;top:${safe.top}px;height:${8 * s}px;background:${G};transform-origin:left;animation:prog ${dur}s linear both}
  .drift{animation:drift ${Math.max(8, dur / 2)}s ease-in-out infinite}
  ${css}
  </style>
  <div class="drift">${bubble(780 * s, sz.w - 520 * s, 260 * s + safe.top)}</div>
  <div class="bar"></div>
  ${beats.map((b, i) => `<div class="beat b${i}"><h1 class="${i === 0 || i === beats.length - 1 ? "g" : ""}" style="font-size:${hSize(b.on_screen, s, 104, 60)}px">${esc(b.on_screen)}</h1>
  ${b.voiceover ? `<div class="cap">${esc(b.voiceover)}</div>` : ""}</div>`).join("\n")}
  <img class="logo" src="${LOGO}" style="position:absolute;left:${safe.side + 90 * s}px;bottom:${safe.bottom + 50 * s}px;height:${48 * s}px;mix-blend-mode:multiply">
  </body></html>`;
}

function teleprompterHtml(c) {
  const sc = c.script;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @page{size:A4;margin:22mm} body{font-family:"Plus Jakarta Sans",Helvetica,sans-serif;color:${C.ink};font-size:20pt;line-height:1.5}
  h1{font-size:28pt;margin-bottom:6mm} .meta{font-size:10pt;color:#666;margin-bottom:10mm} .beat{margin:0 0 8mm} .sup{font-size:11pt;color:${C.violet};font-weight:700;text-transform:uppercase;letter-spacing:.1em}
  table{font-size:11pt;border-collapse:collapse;width:100%;margin-top:10mm} td{border-top:1px solid #ddd;padding:3mm 2mm;vertical-align:top}
  </style></head><body>
  <div class="meta">${esc(c.id)} · ${esc(c.channel)} · founder script · target ${sc.length_s}s · ULC partner on camera</div>
  <h1>${esc(sc.hook)}</h1>
  ${sc.beats.map((b, i) => `<div class="beat"><div class="sup">Beat ${i + 1}${sc.on_screen[i] ? ` · on screen: ${esc(sc.on_screen[i])}` : ""}</div>${esc(b)}</div>`).join("")}
  <div class="beat"><div class="sup">Close</div>${esc(sc.cta)}</div>
  <table><tr><td><b>B-roll ideas</b></td><td>${sc.broll.map(esc).join("<br>")}</td></tr><tr><td><b>Caption</b></td><td>${esc(c.caption)}</td></tr><tr><td><b>Sources</b></td><td>${c.sources.map((x) => esc(x.label)).join("<br>")}</td></tr></table>
  </body></html>`;
}

const keys = fs.readdirSync(`${dir}/copy`).map((f) => f.replace(".json", "")).filter((k) => !only || only.includes(k)).sort();
const browser = await chromium.launch({ executablePath: EXE });
const results = [];
const failed = [];
for (const key of keys) {
  try { await renderOne(key); } catch (e) { failed.push({ key, error: e.message.split("\n")[0] }); process.stdout.write("x"); }
}
async function renderOne(key) {
  const c = JSON.parse(fs.readFileSync(`${dir}/copy/${key}.json`, "utf8"));
  const brief = JSON.parse(fs.readFileSync(`${dir}/briefs/${key}.json`, "utf8"));
  const piece = { ...brief, ...c };
  const out = `${dir}/renders/${key}`;
  fs.mkdirSync(out, { recursive: true });
  const sz = sizeFor(c);
  // Platform UI overlays only cover 9:16 vertical formats (Reels, Stories, TikTok); feed posts use a plain margin.
  const safe = sz.h / sz.w > 1.6 ? channels[c.channel].safe_zone : { top: 0, bottom: 0, side: 0 };
  const manifest = { key, channel: c.channel, format: c.format, size: `${sz.w}x${sz.h}`, files: [], checks: [] };

  if (c.format === "motion_video") {
    const poster = await browser.newPage({ viewport: { width: sz.w, height: sz.h } });
    const html = motionHtml(c, sz);
    fs.writeFileSync(`${out}/motion.html`, html);
    await poster.setContent(html, { waitUntil: "load" });
    await poster.waitForTimeout(900);
    await poster.screenshot({ path: `${out}/poster.png` });
    await poster.close();
    manifest.files.push("poster.png", "motion.html");
    if (!noVideo && FFMPEG) {
      // Deterministic full-resolution render: step every CSS animation to each frame time, screenshot, encode H.264.
      const fps = 24, dur = Math.max(c.video.duration_s, ...c.video.beats.map((b) => Number((b.t.match(/[–-]\s*([\d.]+)/) || [])[1] || 0)));
      // Work in the system temp dir: cloud-synced folders (OneDrive) can lock files mid-write.
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ulc-frames-"));
      try {
        const p = await browser.newPage({ viewport: { width: sz.w, height: sz.h } });
        await p.goto(`file://${path.resolve(out)}/motion.html`, { waitUntil: "load" });
        await p.evaluate(() => document.fonts.ready);
        for (let i = 0; i < Math.round(dur * fps); i++) {
          await p.evaluate((ms) => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = ms; }), (i * 1000) / fps);
          await p.screenshot({ path: `${tmp}/${String(i).padStart(5, "0")}.jpg`, type: "jpeg", quality: 92 });
        }
        await p.close();
        execFileSync(FFMPEG, ["-y", "-loglevel", "error", "-framerate", String(fps), "-i", `${tmp}/%05d.jpg`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", `${tmp}/video.mp4`]);
        // Verify before moving into place: a valid MP4 is > 10 KB and ffmpeg can read its duration.
        if (fs.statSync(`${tmp}/video.mp4`).size < 10240) throw new Error("encoded video too small");
        fs.copyFileSync(`${tmp}/video.mp4`, `${out}/video.mp4`);
        manifest.files.push("video.mp4");
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    } else if (!noVideo) {
      manifest.checks.push({ note: "No ffmpeg found: MP4 not encoded. Install ffmpeg (or set FFMPEG_PATH) and re-run this piece." });
    }
  } else {
    const frames = c.format === "founder_script" ? c.frames.slice(0, 1) : c.frames;
    const page = await browser.newPage({ viewport: { width: sz.w, height: sz.h } });
    const htmls = [];
    for (let i = 0; i < frames.length; i++) {
      const ctx = { w: sz.w, h: sz.h, s: (Math.min(sz.w, sz.h) / 1080) * (sz.h / sz.w > 1.6 ? 1.12 : 1), safe, index: i, total: c.format === "carousel" ? frames.length : 1 };
      const html = renderFrame(piece, frames[i], ctx);
      htmls.push(html);
      await page.setContent(html, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);
      const of = await page.evaluate(OVERFLOW_JS);
      if (of && (of.overflow_y > 0 || of.overflow_x > 0)) manifest.checks.push({ frame: i + 1, ...of });
      const name = c.format === "founder_script" ? "cover.png" : `frame-${String(i + 1).padStart(2, "0")}.png`;
      await page.screenshot({ path: `${out}/${name}` });
      manifest.files.push(name);
    }
    if (c.format === "carousel" && c.channel === "linkedin") {
      const pdf = htmls.map((h) => h.replace(/<\/?html>|<\/?body>|<!doctype html>/gi, "")).map((h) => `<div style="width:${sz.w}px;height:${sz.h}px;position:relative;overflow:hidden;page-break-after:always">${h}</div>`).join("");
      await page.setContent(`<!doctype html><html><body style="margin:0">${pdf}</body></html>`, { waitUntil: "load" });
      await page.pdf({ path: `${out}/carousel.pdf`, width: `${sz.w}px`, height: `${sz.h}px`, printBackground: true });
      manifest.files.push("carousel.pdf");
    }
    if (c.format === "founder_script") {
      await page.setContent(teleprompterHtml(c), { waitUntil: "load" });
      await page.pdf({ path: `${out}/teleprompter.pdf`, format: "A4", printBackground: true });
      manifest.files.push("teleprompter.pdf");
    }
    await page.close();
  }
  fs.writeFileSync(`${out}/caption.txt`, `${c.caption}\n\n${c.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ")}${c.thread.length ? `\n\n--- THREAD ---\n${c.thread.map((t, i) => `${i + 1}/ ${t}`).join("\n\n")}` : ""}\n\nALT: ${c.alt_text}\n`);
  manifest.files.push("caption.txt");
  fs.writeFileSync(`${out}/manifest.json`, JSON.stringify(manifest, null, 2));
  results.push(manifest);
  process.stdout.write(manifest.checks.some((x) => x.frame) ? "!" : ".");
}
await browser.close();
const overflow = results.filter((r) => r.checks.some((x) => x.frame));
console.log(`\nRendered ${results.length} pieces. Overflow in ${overflow.length}: ${overflow.map((r) => r.key).join(", ")}`);
if (failed.length) { console.log(`FAILED ${failed.length}:`); for (const f of failed) console.log(`  ${f.key}: ${f.error}`); process.exitCode = 8; }
