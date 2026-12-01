#!/usr/bin/env node
// Approved pieces → Metricool bulk-import bundle (+ public media for the portal site).
//   node scripts/build_export.mjs --client ulc --month 2026-12 [--media-base https://<site>.vercel.app] [--dry-run]
// --dry-run: includes every piece as a Metricool Draft (for testing the import); otherwise only fully approved pieces.
// Output: campaigns/<month>/pack/export/{metricool_01.csv…, MANUAL_TASKS.md, export_manifest.json}
//         and <build dir>/public/m/<token>/<key>/<file> (public, unguessable path; deploy to make URLs live)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { buildDir } from "./lib/paths.mjs";

const args = process.argv.slice(2);
const opt = (n, d = null) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const slug = opt("--client"), month = opt("--month"), dry = args.includes("--dry-run");
const cfg = JSON.parse(fs.readFileSync("config/metricool.json", "utf8"));
const mediaBase = (opt("--media-base") || cfg.media_base_url || "https://REPLACE-WITH-PORTAL-URL").replace(/\/$/, "");
const dir = `clients/${slug}/campaigns/${month}`;
const out = `${dir}/pack/export`;
const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const approvals = fs.existsSync(`${dir}/pack/approvals.json`) ? read(`${dir}/pack/approvals.json`) : {};
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

// One unguessable token per month for the public media path.
const tokenFile = `${dir}/pack/media_token.txt`;
const token = fs.existsSync(tokenFile) ? fs.readFileSync(tokenFile, "utf8").trim() : crypto.randomBytes(12).toString("hex");
fs.writeFileSync(tokenFile, token);
const pubRoot = `${buildDir(slug, month)}/public/m/${token}`;
fs.rmSync(pubRoot, { recursive: true, force: true });

const header = cfg.header_override ? cfg.header_override.split(",").map((h) => h.trim().replace(/^"|"$/g, "")) : cfg.header_from_help_annex;
const csvCell = (v) => { const s = String(v ?? ""); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const link = (ch, key) => `${cfg.link.base}?utm_source=${ch}&utm_medium=${cfg.link.utm_medium}&utm_campaign=${slug}-${month}&utm_content=${key}${cfg.link.anchor}`;

const isApproved = (b) => {
  const a = approvals[b.key] || {};
  return a.ulc === "approved" && (!b.regulated_topic || a.compliance === "approved");
};

const rows = [], manual = [], skipped = [];
for (const key of fs.readdirSync(`${dir}/briefs`).map((f) => f.replace(".json", "")).sort()) {
  const b = { ...read(`${dir}/briefs/${key}.json`), key };
  const c = read(`${dir}/copy/${key}.json`);
  const m = read(`${dir}/renders/${key}/manifest.json`);
  if (!dry && !isApproved(b)) { skipped.push(key); continue; }

  // public media for this piece
  const src = `${dir}/renders/${key}`, pub = `${pubRoot}/${key}`;
  const publish = (f) => { fs.mkdirSync(pub, { recursive: true }); fs.copyFileSync(`${src}/${f}`, `${pub}/${f}`); return `${mediaBase}/m/${token}/${key}/${f}`; };
  const fill = (s) => String(s).replace(/\{\{link\}\}/g, link(b.channel, key));
  const r = Object.fromEntries(header.map((h) => [h, ""]));
  for (const [ch, col] of Object.entries(cfg.network_column)) r[col] = ch === b.channel ? "TRUE" : "FALSE";
  for (const col of ["Facebook", "GBP", "Pinterest", "YouTube", "Threads", "Bluesky"]) if (col in r) r[col] = "FALSE";
  r.Date = b.date; r.Time = cfg.default_times[b.channel]; r.Draft = dry ? "TRUE" : "FALSE";
  r["Brand name (Optional)"] = cfg.brand_name;
  const tags = c.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ");
  r.Text = fill(c.caption) + (tags ? `\n\n${tags}` : "");
  const pngs = m.files.filter((f) => /^frame-\d+\.png$/.test(f));
  const setPics = (files) => files.slice(0, 10).forEach((f, i) => { r[`Picture Url ${i + 1}`] = publish(f); r[`Alt text picture ${i + 1}`] = i === 0 ? c.alt_text : (c.frames[i]?.headline || ""); });
  let note = null;

  if (b.format === "founder_script") {
    manual.push({ key, channel: b.channel, date: b.date, task: "Film with a ULC partner from the teleprompter script, then schedule the video in Metricool by hand.", file: `renders/${key}/teleprompter.pdf` });
    continue;
  }
  if (b.format === "motion_video") {
    if (!m.files.includes("video.mp4")) { manual.push({ key, channel: b.channel, date: b.date, task: "MP4 not encoded yet (ffmpeg). Re-run render_pack, then build_export.", file: `renders/${key}/motion.html` }); continue; }
    r["Picture Url 1"] = publish("video.mp4");
    r["Video Thumbnail Url"] = publish("poster.png");
    if (b.channel === "instagram") { r["Instagram Post Type"] = "REEL"; r["Instagram Show Reel On Feed"] = "TRUE"; }
  } else if (b.channel === "linkedin" && b.format === "carousel") {
    r["Picture Url 1"] = publish("carousel.pdf");
    r["Document title"] = (c.frames[0]?.headline || b.hook).slice(0, 58);
    r["LinkedIn Type"] = "POST";
  } else if (b.channel === "x" && c.thread.length) {
    r.Text = fill(c.thread[0]);
    setPics(pngs.slice(0, 1));
    r["Twitter/X Type"] = "POST";
    manual.push({ key, channel: "x", date: b.date, task: `Metricool's CSV has no thread field. After import, open this post in Metricool and add posts 2–${c.thread.length} as a thread.`, thread: c.thread.slice(1).map(fill) });
    note = "thread";
  } else {
    setPics(pngs);
    if (b.channel === "instagram") r["Instagram Post Type"] = "POST";
    if (b.channel === "linkedin") r["LinkedIn Type"] = "POST";
    if (b.channel === "x") r["Twitter/X Type"] = "POST";
    if (b.channel === "tiktok") { r["TikTok Title"] = b.hook.slice(0, 90); r["TikTok Photo Cover Index"] = "0"; }
  }
  if (b.channel === "tiktok") { r["TikTok disable comments"] = "FALSE"; r["TikTok disable duet"] = "FALSE"; r["TikTok disable stitch"] = "FALSE"; }
  if (b.channel === "x") {
    // X counts every URL as 23 characters. Drop hashtags first if the post would run over 280.
    const xLen = (s) => s.replace(/https?:\/\/\S+/g, "x".repeat(23)).length;
    if (xLen(r.Text) > 280 && tags) r.Text = r.Text.replace(`\n\n${tags}`, "");
    if (xLen(r.Text) > 280) note = (note ? note + "; " : "") + `X text ${xLen(r.Text)} chars > 280 (blocking)`;
  }
  rows.push({ key, row: r, note });
}

// split into files of ≤ rows_per_file
const files = [];
for (let i = 0; i < rows.length; i += cfg.rows_per_file) {
  const name = `metricool_${String(files.length + 1).padStart(2, "0")}.csv`;
  const body = [header.map(csvCell).join(","), ...rows.slice(i, i + cfg.rows_per_file).map(({ row }) => header.map((h) => csvCell(row[h])).join(","))].join("\r\n");
  fs.writeFileSync(`${out}/${name}`, "﻿" + body + "\r\n"); // UTF-8 with BOM for Excel; Metricool requires UTF-8
  files.push(name);
}

const md = [`# Manual tasks: ${slug.toUpperCase()} ${month}`, "", `${rows.length} posts are in the Metricool CSV${files.length > 1 ? "s" : ""} (${files.join(", ") || "none"}). These need a person:`, "",
  ...manual.map((t) => `- **${t.date} ${t.channel}** (\`${t.key}\`): ${t.task}${t.file ? ` File: \`${t.file}\`.` : ""}${t.thread ? `\n${t.thread.map((x, i) => `  ${i + 2}/ ${x}`).join("\n")}` : ""}`),
  "", "## Import steps", "1. Deploy the portal (media under `/m/<token>/` must be live before import).", "2. Metricool → Planning → Calendar → ⋯ → Import CSV → CSV file. Date format YYYY-MM-DD, time HH:MM:SS (brand time zone Europe/Berlin).", "3. Fix any errors shown in the preview, then import. Max 50 posts per file.", "4. Add the X threads and founder videos above."];
fs.writeFileSync(`${out}/MANUAL_TASKS.md`, md.join("\n") + "\n");
const manifest = { built_at: new Date().toISOString(), dry_run: dry, media_base: mediaBase, token, csv_files: files, posts_in_csv: rows.length, manual_tasks: manual.length, not_approved_skipped: skipped.length, notes: rows.filter((r) => r.note).map((r) => ({ key: r.key, note: r.note })), header_source: cfg.header_override ? "downloaded template" : "help-page annex (verify against the downloaded template)" };
fs.writeFileSync(`${out}/export_manifest.json`, JSON.stringify(manifest, null, 2));
console.log(JSON.stringify(manifest, null, 2));
