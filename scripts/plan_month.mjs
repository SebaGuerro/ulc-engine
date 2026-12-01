#!/usr/bin/env node
// Agent 05: monthly campaign plan + one brief per piece.
//
//   node scripts/plan_month.mjs --client ulc --month 2026-12 --dossier clients/ulc/market/2026-11 [--skip 2026-12-24,2026-12-25,2026-12-31] [--weeks 1,2]
//        [--review clients/ulc/campaigns/2026-11/results/bet_review.json]   (default: the previous month's bet review, if any)
//
// P6: when the previous month had bets, the plan must cite each one's review verdict in prior_bets (self-check:
// "next month's plan cites last month's bet results"); a missing review is flagged in plan_qa.json.
//
// 1. Proof library = client proof.json + dossier market claims (SUPPORTED / PARTIALLY SUPPORTED, link not broken).
// 2. Calendar = every publishing weekday × channel, slot from config/schedule.json.
// 3. Plan call (big idea, arc, bets). 4. Brief calls per week. 5. Deterministic validation; one repair pass.
// Output: clients/<slug>/campaigns/<month>/{proof_library.json, plan.json, briefs/*.json, calendar.md, plan_qa.json}

import fs from "node:fs";
import { loadEnv, jsonCall, costUSD } from "./lib/llm.mjs";
import { prevMonth } from "./lib/learning.mjs";

const args = process.argv.slice(2);
const opt = (n, d = null) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const slug = opt("--client"), month = opt("--month"), dossierDir = opt("--dossier");
if (!slug || !month || !dossierDir) { console.error("usage: plan_month.mjs --client <slug> --month yyyy-mm --dossier <dir> [--skip dates] [--weeks 1,2]"); process.exit(1); }
const skip = new Set((opt("--skip", "") || "").split(",").filter(Boolean));
const onlyWeeks = opt("--weeks")?.split(",").map(Number);
loadEnv();

const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const schedule = read("config/schedule.json");
const channels = read("config/channels.json");
const frameworks = read("config/frameworks.json");
const mixes = read("config/mixes.json");
const personas = mixes.flow_b_personas;
const context = fs.readFileSync(`clients/${slug}/inputs/${slug}_context.md`, "utf8");
const promptMd = fs.readFileSync("prompts/05_campaign_strategist.md", "utf8");
const out = `clients/${slug}/campaigns/${month}`;
fs.mkdirSync(`${out}/briefs`, { recursive: true });

// ---------- 1. proof library ----------
const dossier = read(`${dossierDir}/dossier.json`);
const brokenOk = (c) => !c.link_status || c.link_status === "ok" || c.link_status.startsWith("blocked");
const marketProof = dossier.claims
  .filter((c) => c.origin === "MARKET" && ["SUPPORTED", "PARTIALLY SUPPORTED"].includes(c.status) && brokenOk(c) && !c.vendor_statement && !c.superseded_by)
  .map((c) => ({ id: c.id, text: c.text, status: c.status, origin: c.origin, source: `${c.publisher} ${c.source_url}`, persona: c.persona, permission: "n/a", attribute: c.status !== "SUPPORTED" }));
const clientProof = read(`clients/${slug}/proof.json`).items;
const library = [...clientProof, ...marketProof];
const libIndex = Object.fromEntries(library.map((p) => [p.id, p]));
fs.writeFileSync(`${out}/proof_library.json`, JSON.stringify(library, null, 2));
const territories = fs.readFileSync(`${dossierDir}/08_content_territories.md`, "utf8");
const delta = fs.existsSync(`${dossierDir}/00_delta.md`) ? fs.readFileSync(`${dossierDir}/00_delta.md`, "utf8") : "";

// ---------- P6: last month's bet review ----------
const pm = prevMonth(month);
const reviewPath = opt("--review", `clients/${slug}/campaigns/${pm}/results/bet_review.json`);
const review = fs.existsSync(reviewPath) ? read(reviewPath) : null;
const prevHadBets = fs.existsSync(`clients/${slug}/campaigns/${pm}/plan.json`) && (read(`clients/${slug}/campaigns/${pm}/plan.json`).bets || []).length > 0;
const priorBlock = review
  ? `\n\nLAST MONTH'S BET REVIEW (${review.month}, as of ${review.as_of}${review.synthetic ? ", SYNTHETIC TEST DATA" : ""}):\n${JSON.stringify({ summary: review.month_summary, carry_forward: review.carry_forward, bets: review.bets.map(({ bet_id, verdict, verdict_reason, learned, next_month }) => ({ bet_id, verdict, verdict_reason, learned, next_month })) })}\n\nIn prior_bets, cover every bet above: its bet_id, its verdict exactly as given, and how this plan uses it (what continues, changes or stops). Bets marked KILL must not return unchanged. New bets should build on what was learned.`
  : "\n\nNo bet review from last month is available: return prior_bets as an empty list.";
const deltaBlock = delta ? `\n\nMARKET CHANGES SINCE LAST MONTH (delta dossier):\n${delta.slice(0, 12000)}` : "";

// ---------- 2. calendar ----------
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const [Y, M] = month.split("-").map(Number);
const days = [];
for (let d = 1; d <= 31; d++) {
  const dt = new Date(Date.UTC(Y, M - 1, d));
  if (dt.getUTCMonth() !== M - 1) break;
  const iso = dt.toISOString().slice(0, 10);
  const slot = schedule.weekly[DAY[dt.getUTCDay()]];
  if (slot && !skip.has(iso)) days.push({ date: iso, dow: DAY[dt.getUTCDay()], slot });
}
const chans = schedule.channels_per_brand.flow_b_ulc;
// ISO-ish week number within the month (Mon-start)
let w = 0, lastDow = 9;
for (const d of days) { const n = DAY.indexOf(d.dow); if (n <= lastDow) w++; lastDow = n; d.week = w; }
const slots = days.flatMap((d) => chans.map((ch) => ({ ...d, channel: ch })));

const TEMPLATES = {
  static: ["stat_card", "myth_reality", "contrarian_take", "founder_pov_quote", "poll_question", "trend_signal", "persona_is_this_you", "cta_invite"],
  carousel: ["framework_carousel", "checklist_selfdiagnosis", "myth_reality_carousel", "persona_is_this_you_carousel"],
  thread: ["x_thread"],
  motion_video: ["motion_kinetic_type", "motion_stat_reveal"],
  founder_script: ["founder_script"],
};
const FORMATS_BY_CHANNEL = { linkedin: ["static", "carousel"], x: ["thread", "static"], instagram: ["carousel", "static", "motion_video", "founder_script"], tiktok: ["motion_video", "founder_script", "carousel"] };

const sysVars = {
  brand: "ULC (Unconventional Leaders Consulting)",
  today: new Date().toISOString().slice(0, 10),
  month_label: new Date(Date.UTC(Y, M - 1, 1)).toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }),
  track: "1",
  track_rule: "no claims of efficacy, demand, traction, ROI or customer satisfaction. BOFU is soft conversion: the free commercial assessment, an interview or office-hours invitation. Facts from PARTIALLY SUPPORTED market items are attributed to their publisher.",
  stop_list: "no benefit-led sales claims without evidence; no demo metrics as traction; no client results without permission; no legal/regulatory advice (education only); no hype.",
  personas: `ICP ${personas.icp.id} '${personas.icp.name}' (${Math.round(personas.icp.share * 100)}%): ${personas.icp.description} BOFU CTA: ${personas.icp.bofu_cta}. Adjacent ${personas.adjacent[0].id} '${personas.adjacent[0].name}' (${Math.round(personas.adjacent[0].share * 100)}%, tag persona "adjacent:${personas.adjacent[0].name}"): ${personas.adjacent[0].description} BOFU CTA: ${personas.adjacent[0].bofu_cta}.`,
  voice: "plain, direct, operator's voice; short sentences; specific; no buzzwords, no hype, no em-dash flourishes; British/European English spelling.",
};
const SYSTEM = promptMd.match(/<!-- PLAN SYSTEM START -->([\s\S]*?)<!-- PLAN SYSTEM END -->/)[1].trim().replace(/\{\{(\w+)\}\}/g, (_, k) => sysVars[k]);
const fwNames = Object.keys(frameworks.frameworks);

// ---------- 3. plan ----------
const PLAN_SCHEMA = {
  type: "object", additionalProperties: false, required: ["big_idea", "big_idea_why", "weeks", "star_moment", "bets", "prior_bets"],
  properties: {
    big_idea: { type: "string" }, big_idea_why: { type: "string" },
    weeks: { type: "array", items: { type: "object", additionalProperties: false, required: ["week", "sparkline", "theme", "territories", "message"], properties: { week: { type: "integer" }, sparkline: { type: "string", enum: ["what_is", "what_could_be"] }, theme: { type: "string" }, territories: { type: "array", items: { type: "string" } }, message: { type: "string" } } } },
    star_moment: { type: "string" },
    prior_bets: { type: "array", items: { type: "object", additionalProperties: false, required: ["bet_id", "verdict", "how_this_plan_uses_it"], properties: { bet_id: { type: "string" }, verdict: { type: "string" }, how_this_plan_uses_it: { type: "string" } } } },
    bets: { type: "array", items: { type: "object", additionalProperties: false, required: ["bet_id", "hypothesis", "persona", "metric", "expected_range", "kill_criteria", "scale_criteria"], properties: { bet_id: { type: "string" }, hypothesis: { type: "string" }, persona: { type: "string" }, metric: { type: "string" }, expected_range: { type: "string" }, kill_criteria: { type: "string" }, scale_criteria: { type: "string" } } } },
  },
};
const weeksN = Math.max(...days.map((d) => d.week));
let plan;
if (fs.existsSync(`${out}/plan.json`)) plan = read(`${out}/plan.json`);
else {
  process.stdout.write("plan… ");
  plan = await jsonCall({
    system: SYSTEM,
    user: `CLIENT CONTEXT:\n${context}\n\nCONTENT TERRITORIES (from the market dossier):\n${territories}\n\nPROOF LIBRARY (ids you may cite later):\n${JSON.stringify(library.map(({ id, text, status, permission }) => ({ id, text, status, permission })))}\n\nPlan ${sysVars.month_label}: one big idea, ${weeksN} weeks (Duarte sparkline alternating what_is / what_could_be, one STAR moment), and 2–4 bets with pre-registered kill/scale criteria (one bet must test the adjacent persona). Publishing days: ${days.length}; channels: ${chans.join(", ")}; skipped dates: ${[...skip].join(", ") || "none"}.${deltaBlock}${priorBlock}`,
    schema: PLAN_SCHEMA,
  });
  plan.month = month; plan.client = slug; plan.calendar = { days: days.length, channels: chans, pieces: slots.length, skipped: [...skip] };
  fs.writeFileSync(`${out}/plan.json`, JSON.stringify(plan, null, 2));
  console.log(`"${plan.big_idea}"`);
}
// P6 self-check: the plan cites last month's bet results.
const priorProblems = [];
if (prevHadBets && !review) priorProblems.push(`${pm} had bets but no bet review was found (${reviewPath}); run metrics_pull.mjs and bet_review.mjs first`);
if (review) for (const b of review.bets) {
  const p = (plan.prior_bets || []).find((x) => x.bet_id === b.bet_id);
  if (!p) priorProblems.push(`prior bet ${b.bet_id} (${b.verdict}) is not addressed in the plan`);
  else if (p.verdict !== b.verdict) priorProblems.push(`prior bet ${b.bet_id}: plan says ${p.verdict}, review says ${b.verdict}`);
}
for (const x of priorProblems) console.log(`  ! ${x}`);

// ---------- 4. briefs ----------
const BRIEF_SCHEMA = {
  type: "object", additionalProperties: false, required: ["briefs"],
  properties: { briefs: { type: "array", items: { type: "object", additionalProperties: false,
    required: ["slot_key", "persona", "territory", "hook", "core_message", "body_outline", "proof_refs", "framework_primary", "framework_secondary", "why", "cta", "format", "template", "bet_id", "alt_text_hint", "regulated_topic"],
    properties: {
      slot_key: { type: "string" }, persona: { type: "string" }, territory: { type: "string" },
      hook: { type: "string" }, core_message: { type: "string" }, body_outline: { type: "array", items: { type: "string" } },
      proof_refs: { type: "array", items: { type: "string" } },
      framework_primary: { type: "string", enum: fwNames }, framework_secondary: { type: "string", enum: [...fwNames, "none"] },
      why: { type: "string" }, cta: { type: "string" },
      format: { type: "string", enum: Object.keys(TEMPLATES) }, template: { type: "string", enum: Object.values(TEMPLATES).flat() },
      bet_id: { type: "string" }, alt_text_hint: { type: "string" }, regulated_topic: { type: "boolean" },
    } } } },
};

const keyOf = (s) => `${s.date}_${s.channel}`;
const briefPath = (k) => `${out}/briefs/${k}.json`;

async function briefWeek(week, feedback = "", only = null) {
  const ws = slots.filter((s) => s.week === week && (!only || only.includes(keyOf(s))));
  const existingHooks = fs.readdirSync(`${out}/briefs`).map((f) => read(`${out}/briefs/${f}`).hook);
  const r = await jsonCall({
    system: SYSTEM,
    user: `MONTH PLAN:\n${JSON.stringify(plan)}\n\nPROOF LIBRARY (cite only these ids; HYPOTHESIS/UNKNOWN only as questions; permission "pending" = do NOT use):\n${JSON.stringify(library.map(({ id, text, status, permission, attribute }) => ({ id, text, status, permission, attribute })))}\n\nFRAMEWORKS (allowed / forbidden mechanics):\n${JSON.stringify(frameworks.frameworks)}\n\nCHANNEL ROLES: ${JSON.stringify(Object.fromEntries(Object.entries(channels).filter(([k]) => chans.includes(k)).map(([k, v]) => [k, v.role])))}\nFORMATS ALLOWED PER CHANNEL: ${JSON.stringify(FORMATS_BY_CHANNEL)}\nTEMPLATES PER FORMAT: ${JSON.stringify(TEMPLATES)}\nVIDEO MIX on instagram+tiktok: ${JSON.stringify(mixes.video_mix_ig_tiktok)}\n\nHOOKS ALREADY USED (do not repeat or paraphrase): ${JSON.stringify(existingHooks)}\n\nWrite one brief for each slot below (week ${week}). slot_key must equal the given key. persona is "icp" or "adjacent:${personas.adjacent[0].name}" (about 1 in 5 pieces adjacent). No framework may be primary on more than ${Math.floor(ws.length * frameworks.rotation.max_primary_share_per_week)} of these ${ws.length} pieces, and use at least ${frameworks.rotation.min_distinct_primaries_per_week} different primaries. TOFU = attention, MOFU = education/mechanism, BOFU = soft conversion to the free assessment (ICP) or low-ticket route (adjacent). Hooks are specific and under 12 words. body_outline: 3–8 short points (carousels: one point per slide; threads: one per post; videos: beats with timings). regulated_topic = true if the piece touches crypto regulation, tokenisation law, investment or financial promotion.\n\nSLOTS:\n${ws.map((s) => `${keyOf(s)} | ${s.dow} | ${s.slot} | ${s.channel}`).join("\n")}${feedback ? `\n\nFIX THESE PROBLEMS:\n${feedback}` : ""}`,
    schema: BRIEF_SCHEMA,
  });
  for (const b of r.briefs) {
    const s = ws.find((x) => keyOf(x) === b.slot_key);
    if (!s) continue;
    fs.writeFileSync(briefPath(b.slot_key), JSON.stringify({ id: `${slug}-${b.slot_key}`, brand: slug, flow: "B", channel: s.channel, date: s.date, slot: s.slot, track: 1, language: "en", week: s.week, ...b }, null, 2));
  }
}

for (let wk = 1; wk <= weeksN; wk++) {
  if (onlyWeeks && !onlyWeeks.includes(wk)) continue;
  const todo = slots.filter((s) => s.week === wk && !fs.existsSync(briefPath(keyOf(s))));
  if (!todo.length) { console.log(`week ${wk}: briefs exist`); continue; }
  process.stdout.write(`week ${wk}: ${todo.length} briefs… `);
  await briefWeek(wk, "", todo.map(keyOf));
  console.log(`done ($${costUSD().toFixed(2)})`);
}

// ---------- 5. validation ----------
const TRACK1_FORBIDDEN = [/\bcustomers? love\b/i, /\bproven\b/i, /\bguarantee/i, /\bROI\b/, /\b\d+x (more|faster|revenue)/i, /\bclients? (grew|increased|doubled|tripled)/i, /\bresults? in \d/i, /\bwe (helped|got) .{0,40}(revenue|customers|growth)/i];
function validate() {
  const briefs = slots.filter((s) => fs.existsSync(briefPath(keyOf(s)))).map((s) => read(briefPath(keyOf(s))));
  const problems = [];
  const missing = slots.filter((s) => !fs.existsSync(briefPath(keyOf(s)))).map(keyOf);
  if (missing.length) problems.push({ kind: "missing_slots", keys: missing });
  for (const b of briefs) {
    const add = (kind, detail) => problems.push({ key: `${b.date}_${b.channel}`, week: b.week, kind, detail });
    if (!FORMATS_BY_CHANNEL[b.channel].includes(b.format)) add("format_not_allowed_on_channel", b.format);
    if (!TEMPLATES[b.format].includes(b.template)) add("template_format_mismatch", `${b.format}/${b.template}`);
    for (const r of b.proof_refs) {
      const p = libIndex[r];
      if (!p) add("unknown_proof_ref", r);
      else if (p.permission === "pending") add("proof_without_permission", r);
    }
    const text = [b.hook, b.core_message, ...b.body_outline, b.cta].join(" ");
    for (const re of TRACK1_FORBIDDEN) if (re.test(text)) add("track1_forbidden_claim", String(re));
    if (b.slot === "BOFU" && !/assessment|office hours|interview|course|traction lab|call/i.test(b.cta)) add("bofu_without_soft_cta", b.cta);
    if (!b.why || b.why.length < 10) add("missing_why", "");
    if (b.persona !== "icp" && b.persona !== `adjacent:${personas.adjacent[0].name}`) add("bad_persona_tag", b.persona);
  }
  // rotation per week
  for (let wk = 1; wk <= weeksN; wk++) {
    const wb = briefs.filter((b) => b.week === wk);
    const cnt = {};
    wb.forEach((b) => (cnt[b.framework_primary] = (cnt[b.framework_primary] || 0) + 1));
    const cap = Math.floor(wb.length * frameworks.rotation.max_primary_share_per_week);
    for (const [f, n] of Object.entries(cnt)) if (n > cap) problems.push({ week: wk, kind: "framework_overused", detail: `${f} ${n}/${wb.length} (cap ${cap})` });
    if (Object.keys(cnt).length < frameworks.rotation.min_distinct_primaries_per_week && wb.length) problems.push({ week: wk, kind: "too_few_frameworks", detail: Object.keys(cnt).length });
  }
  // duplicate hooks (normalised)
  const norm = (h) => h.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
  const seen = {};
  for (const b of briefs) { const n = norm(b.hook); if (seen[n]) problems.push({ key: `${b.date}_${b.channel}`, week: b.week, kind: "duplicate_hook", detail: b.hook }); seen[n] = true; }
  // persona share
  const adj = briefs.filter((b) => b.persona.startsWith("adjacent")).length / (briefs.length || 1);
  if (Math.abs(adj - personas.adjacent[0].share) > 0.07) problems.push({ kind: "persona_share_off", detail: `adjacent ${(adj * 100).toFixed(0)}% vs target ${personas.adjacent[0].share * 100}%` });
  return { briefs, problems };
}

let { briefs, problems } = validate();
const fixable = problems.filter((p) => p.key && p.week);
if (fixable.length) {
  console.log(`repair pass: ${fixable.length} piece-level problems`);
  const byWeek = {};
  for (const p of fixable) (byWeek[p.week] ||= []).push(p);
  for (const [wk, ps] of Object.entries(byWeek)) {
    const keys = [...new Set(ps.map((p) => p.key))];
    keys.forEach((k) => fs.unlinkSync(briefPath(k)));
    await briefWeek(Number(wk), ps.map((p) => `${p.key}: ${p.kind} ${p.detail}`).join("\n"), keys);
  }
  ({ briefs, problems } = validate());
}

// ---------- calendar.md ----------
const lines = [`# ${slug.toUpperCase()} content calendar: ${sysVars.month_label}`, "", `**Big idea:** ${plan.big_idea}`, "", plan.big_idea_why, "", "## Weeks", ...plan.weeks.map((w) => `- **W${w.week} (${w.sparkline.replace("_", " ")})**: ${w.theme}. ${w.message}`), "", `**STAR moment:** ${plan.star_moment}`, "", ...((plan.prior_bets || []).length ? ["## Last month's bets", "| Bet | Verdict | How this plan uses it |", "|---|---|---|", ...plan.prior_bets.map((b) => `| ${b.bet_id} | ${b.verdict} | ${b.how_this_plan_uses_it} |`), ""] : []), "## Bets", "| Bet | Hypothesis | Persona | Metric | Expected | Kill | Scale |", "|---|---|---|---|---|---|---|", ...plan.bets.map((b) => `| ${b.bet_id} | ${b.hypothesis} | ${b.persona} | ${b.metric} | ${b.expected_range} | ${b.kill_criteria} | ${b.scale_criteria} |`), "", "## Calendar", "| Date | Slot | Channel | Format | Persona | Hook | Framework |", "|---|---|---|---|---|---|---|"];
for (const b of briefs.sort((a, b) => (a.date + a.channel).localeCompare(b.date + b.channel))) lines.push(`| ${b.date} | ${b.slot} | ${b.channel} | ${b.format} | ${b.persona.replace("adjacent:", "adj:")} | ${b.hook.replace(/\|/g, "/")} | ${b.framework_primary}${b.framework_secondary !== "none" ? ` + ${b.framework_secondary}` : ""} |`);
fs.writeFileSync(`${out}/calendar.md`, lines.join("\n") + "\n");
const fwCount = {}; briefs.forEach((b) => (fwCount[b.framework_primary] = (fwCount[b.framework_primary] || 0) + 1));
const fmtCount = {}; briefs.forEach((b) => (fmtCount[`${b.channel}:${b.format}`] = (fmtCount[`${b.channel}:${b.format}`] || 0) + 1));
fs.writeFileSync(`${out}/plan_qa.json`, JSON.stringify({ pieces: briefs.length, expected: slots.length, adjacent_share: +(briefs.filter((b) => b.persona.startsWith("adjacent")).length / briefs.length).toFixed(2), regulated: briefs.filter((b) => b.regulated_topic).length, frameworks: fwCount, formats: fmtCount, problems, prior_bets_review: review ? reviewPath : null, prior_bets_problems: priorProblems }, null, 2));
console.log(`\n${briefs.length}/${slots.length} briefs. ${problems.length} problems remaining. Est. cost $${costUSD().toFixed(2)}. See ${out}/plan_qa.json and calendar.md`);
