#!/usr/bin/env node
// Agent 06, step 1: brief → final copy (copy/<id>.json).
//   node scripts/write_copy.mjs --client ulc --month 2026-12 [--only 2026-12-01_linkedin,...] [--concurrency 4]
// Resumable: existing copy files are skipped (delete one to regenerate).

import fs from "node:fs";
import { loadEnv, jsonCall, costUSD } from "./lib/llm.mjs";

const args = process.argv.slice(2);
const opt = (n, d = null) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const slug = opt("--client"), month = opt("--month");
const only = opt("--only")?.split(",");
const concurrency = Number(opt("--concurrency", 4));
if (!slug || !month) { console.error("usage: write_copy.mjs --client <slug> --month yyyy-mm [--only keys]"); process.exit(1); }
loadEnv();

const dir = `clients/${slug}/campaigns/${month}`;
fs.mkdirSync(`${dir}/copy`, { recursive: true });
const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const library = Object.fromEntries(read(`${dir}/proof_library.json`).map((p) => [p.id, p]));
const channels = read("config/channels.json");

// Anti-slop: checked after generation; violations trigger one rewrite.
export const SLOP = [/—/, /\bin today'?s\b/i, /\bfast-paced\b/i, /\bhere'?s the thing\b/i, /\bgame[- ]changer\b/i, /\bunlock\w*\b/i, /\bleverag\w+\b/i, /\bdelve\b/i, /\bnavigat\w+ the\b/i, /\blandscape\b/i, /\bseamless\w*\b/i, /\brevolutioni[sz]\w*\b/i, /\bsupercharg\w*\b/i, /\bin the world of\b/i, /\bit'?s not (just )?(about )?\w+[,;] it'?s\b/i, /\bembark\b/i, /\btapestry\b/i, /\bunleash\w*\b/i];
const TRACK1 = [/\bcustomers? love\b/i, /\bproven\b/i, /\bguarantee/i, /\bROI\b/, /\b\d+x (more|faster|revenue)/i, /\bclients? (grew|increased|doubled|tripled)/i, /\bwe (helped|got) .{0,40}(revenue|customers|growth)/i];

const SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["caption", "hashtags", "alt_text", "frames", "thread", "video", "script", "sources"],
  properties: {
    caption: { type: "string" }, hashtags: { type: "array", items: { type: "string" } }, alt_text: { type: "string" },
    frames: { type: "array", items: { type: "object", additionalProperties: false, required: ["kicker", "headline", "body", "stat_value", "stat_label", "source"], properties: { kicker: { type: "string" }, headline: { type: "string" }, body: { type: "string" }, stat_value: { type: "string" }, stat_label: { type: "string" }, source: { type: "string" } } } },
    thread: { type: "array", items: { type: "string" } },
    video: { type: "object", additionalProperties: false, required: ["duration_s", "beats"], properties: { duration_s: { type: "integer" }, beats: { type: "array", items: { type: "object", additionalProperties: false, required: ["t", "on_screen", "voiceover"], properties: { t: { type: "string" }, on_screen: { type: "string" }, voiceover: { type: "string" } } } } } },
    script: { type: "object", additionalProperties: false, required: ["hook", "beats", "on_screen", "broll", "length_s", "cta"], properties: { hook: { type: "string" }, beats: { type: "array", items: { type: "string" } }, on_screen: { type: "array", items: { type: "string" } }, broll: { type: "array", items: { type: "string" } }, length_s: { type: "integer" }, cta: { type: "string" } } },
    sources: { type: "array", items: { type: "object", additionalProperties: false, required: ["ref", "label"], properties: { ref: { type: "string" }, label: { type: "string" } } } },
  },
};

const SYSTEM = `You write final social copy for ULC (Unconventional Leaders Consulting), a three-partner commercial strategy firm for emerging-tech companies. Voice: plain, direct, operator's voice. Short sentences. Specific. British/European spelling. Never hype.

Hard rules:
- Use ONLY facts in the PROOF given with the brief. Never add numbers, names, clients, results or quotes. PARTIALLY SUPPORTED facts are attributed in the text ("Galaxy Research puts…").
- Track 1: no claims that ULC (or anyone) delivered efficacy, demand, traction, ROI or satisfaction.
- No em dashes. Avoid these words and patterns: in today's, fast-paced, here's the thing, game-changer, unlock, leverage, delve, navigate the, landscape, seamless, revolutionise, supercharge, unleash, embark, tapestry, "it's not X, it's Y". No emoji walls (max 1 emoji per caption).
- Frames: one idea each. headline ≤ 9 words; body ≤ 30 words (often empty); kicker ≤ 4 words (an eyebrow label, may be empty). Where a frame shows a market figure, put it in stat_value (e.g. "-20%") with stat_label, and a short source line in source (e.g. "Galaxy Research, Q3 2026"). Otherwise stat fields and source are "".
- The copy must make the brief's framework mechanism visible (e.g. answer first for Minto, a loss frame for Kahneman, the self-diagnosis for Ariely's IKEA effect, the Pixar arc for Pink).
- sources: one entry per proof ref actually used, label = publisher + date (or "ULC" for ULC's own material).
- Links: wherever a link goes, write exactly {{link}} (the publisher replaces it with a tracked link). Never invent URLs; "link in bio/comments" phrasing is fine.
- Visuals are ULC brand frames only: bold type on white, mist or lavender, one iridescent glass bubble, figures as large numerals. Don't describe or ask for any other imagery (no photos, mock-ups, charts with invented data).
- alt_text: describes that visual and reads the key text, ≤ 250 chars.
Fill only what the format needs; leave the rest empty ([] / "" / 0):
- static: 1 frame. carousel: one frame per slide (LinkedIn/Instagram 5–10, TikTok 4–8), last frame is the CTA.
- thread (X): thread = 3–8 posts, each ≤ 270 characters, the first is the hook; plus 1 frame for an optional header image.
- motion_video: video.duration_s 15–45 and beats with t like "0–2s", on_screen text (≤ 8 words, these are the burned-in captions) and voiceover ("" if text-only); first beat is the hook in ≤ 2 s.
- founder_script: script filled (teleprompter): hook ≤ 12 words, 4–8 beats, on_screen supers, b-roll ideas, length 20–60 s, CTA said in one sentence; plus 1 frame for the cover.
- caption: the post text for the channel (LinkedIn: answer first, hook before the fold ≤ 210 chars; X: for thread formats repeat the first post; Instagram/TikTok: short, CTA in the caption). Respect limits: ${JSON.stringify(Object.fromEntries(Object.entries(channels).filter(([, v]) => v.copy).map(([k, v]) => [k, v.copy])))}`;

function problemsOf(c, b) {
  const all = [c.caption, c.alt_text, ...c.frames.flatMap((f) => [f.kicker, f.headline, f.body, f.stat_label]), ...c.thread, ...c.video.beats.flatMap((x) => [x.on_screen, x.voiceover]), c.script.hook, ...c.script.beats, c.script.cta].join(" \n ");
  const p = [];
  for (const re of SLOP) if (re.test(all)) p.push(`anti-slop: ${re}`);
  for (const re of TRACK1) if (re.test(all)) p.push(`track-1 claim: ${re}`);
  c.frames.forEach((f, i) => {
    if (f.headline.split(/\s+/).filter(Boolean).length > 9) p.push(`frame ${i + 1} headline over 9 words`);
    if (f.body.split(/\s+/).filter(Boolean).length > 30) p.push(`frame ${i + 1} body over 30 words`);
    if (f.stat_value && !f.source) p.push(`frame ${i + 1} figure without source line`);
  });
  if (b.format === "carousel" && c.frames.length < 4) p.push("carousel needs ≥ 4 frames");
  if (b.format === "thread" && (c.thread.length < 3 || c.thread.some((t) => t.length > 280))) p.push("thread needs 3–8 posts ≤ 280 chars");
  if (b.format === "motion_video" && (!c.video.beats.length || c.video.duration_s < 15 || c.video.duration_s > 45)) p.push("motion video needs beats and 15–45 s");
  if (b.format === "founder_script" && !c.script.beats.length) p.push("founder script missing beats");
  if (!c.alt_text) p.push("missing alt text");
  // X single posts: the caption is the post. Links count as 23 chars; leave room for one hashtag.
  if (b.channel === "x" && b.format !== "thread" && c.caption.replace(/\{\{link\}\}|https?:\/\/\S+/g, "x".repeat(23)).length > 260) p.push("X post over 260 characters (links count as 23)");
  const lim = channels[b.channel]?.copy;
  if (lim?.max_chars && c.caption.length > lim.max_chars) p.push(`caption over ${lim.max_chars} chars`);
  if (lim?.hashtags_max != null && c.hashtags.length > lim.hashtags_max) p.push(`more than ${lim.hashtags_max} hashtags`);
  for (const s of c.sources) if (s.ref !== "ULC" && !library[s.ref] && !b.proof_refs.includes(s.ref)) p.push(`source ref ${s.ref} not in proof library`);
  return p;
}

async function write(key) {
  const b = read(`${dir}/briefs/${key}.json`);
  const proof = b.proof_refs.map((r) => library[r]).filter(Boolean).map(({ id, text, status, source }) => ({ id, text, status, source }));
  const user = (fb) => `BRIEF:\n${JSON.stringify(b, null, 1)}\n\nPROOF (the only facts you may use):\n${JSON.stringify(proof, null, 1)}${fb ? `\n\nYOUR PREVIOUS DRAFT HAD THESE PROBLEMS. FIX ALL OF THEM:\n- ${fb.join("\n- ")}` : ""}`;
  let c = await jsonCall({ system: SYSTEM, user: user(), schema: SCHEMA, effort: "medium", maxTokens: 16000 });
  let p = problemsOf(c, b);
  if (p.length) { c = await jsonCall({ system: SYSTEM, user: user(p), schema: SCHEMA, effort: "medium", maxTokens: 16000 }); p = problemsOf(c, b); }
  fs.writeFileSync(`${dir}/copy/${key}.json`, JSON.stringify({ id: b.id, key, channel: b.channel, format: b.format, template: b.template, ...c, qa_problems: p }, null, 2));
  return p;
}

const keys = fs.readdirSync(`${dir}/briefs`).map((f) => f.replace(".json", "")).filter((k) => (!only || only.includes(k)) && !fs.existsSync(`${dir}/copy/${k}.json`)).sort();
console.log(`${keys.length} pieces to write`);
let done = 0, withProblems = 0;
const queue = [...keys];
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (queue.length) {
    const k = queue.shift();
    try { const p = await write(k); done++; if (p.length) withProblems++; process.stdout.write(p.length ? "!" : "."); }
    catch (e) { console.log(`\n${k}: ${e.message.slice(0, 160)}`); }
  }
}));
console.log(`\n${done}/${keys.length} written, ${withProblems} with remaining QA problems. Est. cost $${costUSD().toFixed(2)}`);
