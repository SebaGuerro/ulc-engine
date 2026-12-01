#!/usr/bin/env node
// Monthly pack audit (QA gate 4). Blocks a pack on any rule in build prompt §6.
//   node scripts/audit_pack.mjs --client ulc --month 2026-12 [--stage review|publish]
// review  : everything except approvals (the pack can go to reviewers).
// publish : additionally requires Compliance approval for every regulated piece and ULC approval for all.
// Exit 0 = pass, 7 = blocked. Writes campaigns/<month>/pack/audit.json.

import fs from "node:fs";
import { vocabularyLeaks } from "./lib/leaks.mjs";

const args = process.argv.slice(2);
const opt = (n, d = null) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const slug = opt("--client"), month = opt("--month"), stage = opt("--stage", "review");
const dir = `clients/${slug}/campaigns/${month}`;
const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const channels = read("config/channels.json");
const library = Object.fromEntries(read(`${dir}/proof_library.json`).map((p) => [p.id, p]));
const plan = read(`${dir}/plan.json`);
const approvals = fs.existsSync(`${dir}/pack/approvals.json`) ? read(`${dir}/pack/approvals.json`) : {};

const TRACK1 = [/\bcustomers? love\b/i, /\bproven\b/i, /\bguarantee/i, /\bROI\b/, /\b\d+x (more|faster|revenue)/i, /\bclients? (grew|increased|doubled|tripled)/i, /\bwe (helped|got) .{0,40}(revenue|customers|growth)/i];
const SLOP = [/—/, /\bin today'?s\b/i, /\bgame[- ]changer\b/i, /\bunlock\w*\b/i, /\bleverag\w+\b/i, /\bdelve\b/i, /\bseamless\w*\b/i, /\bunleash\w*\b/i];
// Placeholders, other clients' confidential names, internal deck placeholders.
const FORBIDDEN = [/\[Full name\]/i, /\[Company\]/i, /\[link\]/i, /\[booking link\]/i, /\bPocket\b/, /pocketfi/i, /\[4×\]/, /\bCONFIRM\b/, /\[SECTOR/i, /\bTODO\b/];
const pngSize = (f) => { const b = fs.readFileSync(f); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; };
const EN = /\b(the|and|you|your|to|of|is|a|in|for|what)\b/gi;

const problems = [];
const add = (key, rule, detail, blocking = true) => problems.push({ key, rule, detail, blocking });

// Schedule: every slot filled
const briefKeys = fs.readdirSync(`${dir}/briefs`).map((f) => f.replace(".json", ""));
if (briefKeys.length !== plan.calendar.pieces) add("-", "empty_schedule_slots", `${briefKeys.length}/${plan.calendar.pieces} briefs`);

const hooks = [];
for (const key of briefKeys.sort()) {
  const b = read(`${dir}/briefs/${key}.json`);
  const cp = `${dir}/copy/${key}.json`, rp = `${dir}/renders/${key}`;
  if (!fs.existsSync(cp)) { add(key, "missing_copy", ""); continue; }
  const c = read(cp);
  if (!b.framework_primary || !b.why) add(key, "missing_framework_or_why", "");
  const text = [c.caption, c.alt_text, ...c.frames.flatMap((f) => [f.kicker, f.headline, f.body, f.stat_label]), ...c.thread, ...c.video.beats.flatMap((x) => [x.on_screen, x.voiceover]), c.script.hook, ...c.script.beats, c.script.cta].join(" \n ");
  for (const re of TRACK1) if (b.track === 1 && re.test(text)) add(key, "claim_above_track", String(re));
  for (const re of FORBIDDEN) if (re.test(text)) add(key, "forbidden_string", String(re));
  for (const re of SLOP) if (re.test(text)) add(key, "anti_slop", String(re), false);
  const v = vocabularyLeaks(text).filter((x) => !["RED", "GREEN", "ADVANCE", "REFINE"].includes(x)); // common words in caps are fine here
  if (v.length) add(key, "internal_vocabulary", v.join(", "));
  // proof: permission and sourcing
  for (const ref of b.proof_refs) {
    const p = library[ref];
    if (!p) { add(key, "unknown_proof", ref); continue; }
    if (p.permission === "pending") add(key, "proof_without_permission", ref);
    if (p.origin === "MARKET" && !/https?:\/\//.test(p.source || "")) add(key, "market_claim_without_url", ref);
    if (["HYPOTHESIS", "UNKNOWN"].includes(p.status)) add(key, "hypothesis_cited", `${ref}: must be posed as a question; reviewer to confirm`, false);
  }
  c.frames.forEach((f, i) => { if (f.stat_value && !f.source) add(key, "figure_without_source_line", `frame ${i + 1}`); });
  // accessibility
  if (!c.alt_text) add(key, "missing_alt_text", "");
  if (c.format === "motion_video" && !c.video.beats.every((x) => x.on_screen)) add(key, "missing_captions", "");
  // language
  // Compare languages instead of a fixed ratio: terse, number-heavy English is still English.
  const count = (re) => (text.match(re) || []).length;
  const en = count(EN), other = { es: count(/\b(el|los|las|que|para|con|una|por|del|como)\b/gi), pt: count(/\b(os|as|que|para|com|uma|não|do|da|como)\b/gi), de: count(/\b(der|die|das|und|nicht|mit|für|ist|ein|eine)\b/gi) };
  const top = Object.entries(other).sort((x, y) => y[1] - x[1])[0];
  if (b.language === "en" && top[1] >= 5 && top[1] > en) add(key, "language_mismatch", `${top[0]} ${top[1]} vs en ${en}`);
  // copy limits
  const lim = channels[b.channel].copy;
  if (lim.max_chars && c.caption.length > lim.max_chars) add(key, "caption_too_long", c.caption.length);
  if (lim.hashtags_max != null && c.hashtags.length > lim.hashtags_max) add(key, "too_many_hashtags", c.hashtags.length);
  // renders: present, right size, no overflow
  if (!fs.existsSync(`${rp}/manifest.json`)) add(key, "not_rendered", "");
  else {
    const m = read(`${rp}/manifest.json`);
    const [W, H] = m.size.split("x").map(Number);
    for (const f of m.files.filter((x) => x.endsWith(".png") && x !== "poster.png")) {
      const s = pngSize(`${rp}/${f}`);
      if (s.w !== W || s.h !== H) add(key, "wrong_dimensions", `${f} ${s.w}x${s.h} ≠ ${m.size}`);
    }
    for (const ck of m.checks.filter((x) => x.frame)) add(key, "overflow_or_safe_zone", `frame ${ck.frame}: y+${ck.overflow_y} x+${ck.overflow_x}`);
    if (c.format === "motion_video" && !m.files.includes("video.mp4")) add(key, "video_not_rendered", "MP4 missing: install ffmpeg and re-run render_pack");
  }
  hooks.push({ key, date: b.date, hook: b.hook });
  // approvals (publish stage only)
  if (stage === "publish") {
    const a = approvals[key] || {};
    if (b.regulated_topic && a.compliance !== "approved") add(key, "regulated_without_compliance_review", "");
    if (a.ulc !== "approved") add(key, "not_approved_by_ulc", a.ulc || "pending");
  }
}
// duplicate hooks within 30 days (normalised exact + near-duplicate by word overlap)
const norm = (h) => h.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 3);
// The planned STAR moment runs the same message on every channel on one day: allowed on that date only.
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const sm = (plan.star_moment || "").toLowerCase().match(/\b(\d{1,2})\s+(january|february|march|april|may|june|july|august|september|october|november|december)\b/);
const starDate = sm ? `${month.slice(0, 4)}-${String(MONTHS.indexOf(sm[2]) + 1).padStart(2, "0")}-${sm[1].padStart(2, "0")}` : null;
for (let i = 0; i < hooks.length; i++) for (let j = i + 1; j < hooks.length; j++) {
  const a = norm(hooks[i].hook), b = norm(hooks[j].hook);
  if (starDate && hooks[i].date === starDate && hooks[j].date === starDate) continue;
  const days = Math.abs(new Date(hooks[i].date) - new Date(hooks[j].date)) / 864e5;
  const overlap = a.filter((w) => b.includes(w)).length / Math.max(1, Math.min(a.length, b.length));
  if (days <= 30 && overlap >= 0.8 && a.length >= 3) add(hooks[j].key, "duplicate_hook", `≈ ${hooks[i].key}: "${hooks[i].hook}"`);
}

const blocking = problems.filter((p) => p.blocking);
const summary = { stage, pieces: briefKeys.length, blocking: blocking.length, warnings: problems.length - blocking.length, by_rule: problems.reduce((a, p) => ((a[p.rule] = (a[p.rule] || 0) + 1), a), {}), regulated_pieces: briefKeys.filter((k) => read(`${dir}/briefs/${k}.json`).regulated_topic).length };
fs.mkdirSync(`${dir}/pack`, { recursive: true });
fs.writeFileSync(`${dir}/pack/audit.json`, JSON.stringify({ summary, problems }, null, 2));
console.log(JSON.stringify(summary, null, 2));
for (const p of blocking.slice(0, 40)) console.log(`BLOCK ${p.key} ${p.rule} ${p.detail}`);
process.exit(blocking.length ? 7 : 0);
