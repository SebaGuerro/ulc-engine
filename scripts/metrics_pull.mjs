#!/usr/bin/env node
// P6 / Agent 07 measurement: join a month's planned pieces with what actually happened.
//
//   node scripts/metrics_pull.mjs --client ulc --month 2026-12 [--init]
//
// Inputs in clients/<slug>/campaigns/<month>/results/:
//   metricool*.csv   Metricool per-post analytics exports (any number; one per network is fine). Context only.
//   events.csv       the leads log: replies, DMs, assessment starts, bookings, sign-ups (header in config/learning_loop.json).
// --init creates results/ with an empty events.csv and a short how-to.
// Output: results/metrics.json (posts matched to pieces, normalised events, completeness, flat metric map).
// Exit 0 ok, 3 nothing to measure yet, 6 privacy problem in events.csv (personal data in the log).

import fs from "node:fs";
import { parseCsv, toCsv } from "./lib/csv.mjs";
import { cfg as loadCfg, resultsDir, loadPieces, aggregate } from "./lib/learning.mjs";

const args = process.argv.slice(2);
const opt = (n, d = null) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const slug = opt("--client"), month = opt("--month");
if (!slug || !month) { console.error("usage: metrics_pull.mjs --client <slug> --month yyyy-mm [--init]"); process.exit(1); }
const cfg = loadCfg();
const dir = resultsDir(slug, month);

if (args.includes("--init")) {
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(`${dir}/events.csv`)) fs.writeFileSync(`${dir}/events.csv`, toCsv(cfg.events_csv_header, []));
  fs.writeFileSync(`${dir}/README.md`, [
    `# Results for ${slug} ${month}`, "",
    "1. **events.csv**: one row per reply, DM, assessment start, booking or sign-up that came from a post.",
    `   - type: ${Object.keys(cfg.event_types).join(" | ")}`,
    "   - piece: the post id from the link's utm_content (e.g. 2026-12-03_linkedin). Leave empty if unknown.",
    "   - persona: icp | adjacent:early-stage-founders | none | unknown. qualified: yes | no | unknown.",
    "   - contact_ref: the CRM id only. Never a name, email or handle in this file.",
    "2. **metricool_<network>.csv**: Metricool → Analytics → network → Posts → export. Save as CSV in this folder.",
    `3. Run \`node scripts/metrics_pull.mjs --client ${slug} --month ${month}\`, then \`node scripts/bet_review.mjs --client ${slug} --month ${month}\`.`, "",
  ].join("\n"));
  console.log(`Ready: ${dir}/events.csv and README.md`);
  process.exit(0);
}
if (!fs.existsSync(dir)) { console.error(`No results folder yet. Run with --init first: ${dir}`); process.exit(3); }

const { pieces } = loadPieces(slug, month);
const byKey = Object.fromEntries(pieces.map((p) => [p.piece, p]));
const warnings = [];

// ---------- Metricool posts ----------
const aliasOf = (header) => {
  const map = {};
  for (const [field, names] of Object.entries(cfg.metricool_header_aliases)) {
    const h = header.find((x) => names.includes(x.toLowerCase())) || header.find((x) => names.some((n) => x.toLowerCase().includes(n)));
    if (h) map[field] = h;
  }
  return map;
};
const channelOf = (s) => { const v = String(s || "").toLowerCase(); return Object.entries(cfg.network_aliases).find(([, a]) => a.some((x) => v === x || v.includes(x)))?.[0] || null; };
const num = (s) => { if (s == null || s === "") return null; const n = Number(String(s).replace(/[%\s]/g, "").replace(/\.(?=\d{3}\b)/g, "").replace(",", ".")); return Number.isFinite(n) ? n : null; };
const isoDate = (s) => {
  const v = String(s || "").trim();
  let mm = v.match(/^(\d{4})-(\d{2})-(\d{2})/); if (mm) return `${mm[1]}-${mm[2]}-${mm[3]}`;
  mm = v.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})/); if (mm) return `${mm[3]}-${mm[2].padStart(2, "0")}-${mm[1].padStart(2, "0")}`; // dd/mm/yyyy (EU)
  return null;
};

const posts = {}, unmatchedPosts = [];
const mcFiles = fs.readdirSync(dir).filter((f) => /^metricool.*\.csv$/i.test(f));
for (const f of mcFiles) {
  const { header, records } = parseCsv(fs.readFileSync(`${dir}/${f}`, "utf8"));
  const a = aliasOf(header);
  const fileChannel = channelOf(f);
  if (!a.date) warnings.push(`${f}: no date column recognised (headers: ${header.join(", ")}); add it to metricool_header_aliases`);
  for (const r of records) {
    const date = isoDate(r[a.date]);
    const channel = channelOf(r[a.network]) || fileChannel;
    const blob = `${r[a.link] || ""} ${r[a.text] || ""}`;
    const utm = blob.match(/utm_content=([0-9]{4}-[0-9]{2}-[0-9]{2}_[a-z]+)/)?.[1];
    let key = utm && byKey[utm] ? utm : null, how = key ? "utm" : null;
    if (!key && date && channel && byKey[`${date}_${channel}`]) { key = `${date}_${channel}`; how = "date+channel"; }
    const metrics = Object.fromEntries(["impressions", "reach", "reactions", "comments", "shares", "saves", "clicks", "video_views"].filter((k) => a[k]).map((k) => [k, num(r[a[k]])]));
    if (!key) { unmatchedPosts.push({ file: f, date, channel, text: (r[a.text] || "").slice(0, 80) }); continue; }
    if (posts[key]) { warnings.push(`${key}: more than one Metricool row; kept the first`); continue; }
    posts[key] = { channel, date, matched_by: how, metrics };
  }
}

// ---------- events ----------
// Personal data must not be in the log: emails, @handles, phone numbers (free-text columns only).
const PII = [/[^\s@]+@[^\s@]+\.[a-z]{2,}/i, /(^|\s)@[A-Za-z0-9_.]{2,}/, /\+\d[\d\s().-]{7,}\d/, /\b\d{9,}\b/, /\b\d{3}[\s.]\d{3}[\s.]\d{3,4}\b/];
const FREE_TEXT = ["contact_ref", "note", "source", "persona", "channel"];
const privacy = [], events = [];
const evPath = `${dir}/events.csv`;
if (fs.existsSync(evPath)) {
  const { header, records } = parseCsv(fs.readFileSync(evPath, "utf8"));
  const missing = cfg.events_csv_header.filter((h) => !header.includes(h));
  if (missing.length) warnings.push(`events.csv is missing columns: ${missing.join(", ")}`);
  records.forEach((r, i) => {
    const line = i + 2;
    for (const [k, v] of Object.entries(r)) if (FREE_TEXT.includes(k) && PII.some((re) => re.test(v))) privacy.push(`events.csv line ${line}, column "${k}": looks like an email, handle or phone number`);
    const date = isoDate(r.date), type = (r.type || "").trim().toLowerCase();
    if (!date) { warnings.push(`events.csv line ${line}: date "${r.date}" not understood; row skipped`); return; }
    if (!cfg.event_types[type]) { warnings.push(`events.csv line ${line}: unknown type "${r.type}"; row skipped`); return; }
    let piece = (r.piece || "").trim().replace(/^ulc-/, "");
    if (piece && !byKey[piece]) { warnings.push(`events.csv line ${line}: piece "${piece}" is not in the ${month} plan; counted without a piece`); piece = ""; }
    const qualified = ["yes", "no"].includes((r.qualified || "").toLowerCase()) ? r.qualified.toLowerCase() : "unknown";
    events.push({ date, type, piece, channel: channelOf(r.channel) || byKey[piece]?.channel || "", persona: (r.persona || "unknown").trim(), qualified, source: r.source || "" });
  });
}
if (privacy.length) { console.error("PRIVACY: personal data in the leads log. Replace it with the CRM id, then rerun.\n- " + privacy.join("\n- ")); process.exit(6); }

// ---------- completeness ----------
const published = pieces.filter((p) => posts[p.piece]).length;
const completeness = {
  pieces_planned: pieces.length,
  pieces_published_matched: published,
  metricool_files: mcFiles.length,
  metricool_rows_unmatched: unmatchedPosts.length,
  events: events.length,
  events_without_piece: events.filter((e) => !e.piece).length,
  replies_dms_qualification_unknown: events.filter((e) => ["reply", "dm"].includes(e.type) && e.qualified === "unknown").length,
  last_event_date: events.map((e) => e.date).sort().at(-1) || null,
};
if (!mcFiles.length) warnings.push("No Metricool export yet: published status is unknown, so every bet will read as not run.");
if (!events.length) warnings.push("events.csv is empty: no leads, replies or bookings logged.");

const out = { client: slug, month, generated_at: new Date().toISOString(), synthetic: events.some((e) => /synthetic/i.test(e.source)), completeness, warnings, posts, unmatched_posts: unmatchedPosts, events, metrics: aggregate({ pieces, events, posts }) };
fs.writeFileSync(`${dir}/metrics.json`, JSON.stringify(out, null, 2));
console.log(`metrics.json: ${published}/${pieces.length} pieces matched to Metricool, ${events.length} events (${completeness.events_without_piece} without a piece).`);
for (const w of warnings) console.log(`  ! ${w}`);
process.exit(mcFiles.length || events.length ? 0 : 3);
