#!/usr/bin/env node
// V7.5 internal output → interview_brief.json
//
//   node scripts/v75_to_interview_brief.mjs <v75_internal.md> [options]
//     --founder-report <file>  V7.5 founder-facing report (adds dashboard strengths/weaknesses)
//     --goal "<text>"          founder's Q4 goal (from founder_record); required for teaser relevance
//     --language <bcp47>       default: en
//     --out <file>             default: interview_brief.json next to the input
//     --no-llm                 deterministic draft only (llm_pass: false; founder-facing text NOT ready)
//     --check                  contract check only; exit 2 if a section is missing
//
// Deterministic part: parse + contract check + weakness/strength/probe candidates.
// LLM part (Claude API): rewrite founder-facing text in the founder's language, consolidate probes to 8–12
// covering every required source, pick 2–3 teaser gap areas by goal relevance.
// Then: schema-level checks + leak check. One retry with the problems fed back.

import fs from "node:fs";
import path from "node:path";
import { extract, buildDraft, extractFounderReportDashboard, ContractError } from "./lib/v75.mjs";
import { checkBrief } from "./lib/leaks.mjs";
import { loadEnv, jsonCall } from "./lib/llm.mjs";

const args = process.argv.slice(2);
const opt = (name, dflt = null) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const flag = (name) => args.includes(name);
const VALUE_OPTS = new Set(["--founder-report", "--goal", "--language", "--out"]);
const input = args.find((a, i) => !a.startsWith("--") && !VALUE_OPTS.has(args[i - 1]));
if (!input) { console.error("usage: v75_to_interview_brief.mjs <v75_internal.md> [--founder-report f] [--goal g] [--language l] [--out f] [--no-llm] [--check]"); process.exit(1); }

loadEnv();
const raw = fs.readFileSync(input, "utf8");

let x;
try { x = extract(raw); }
catch (e) {
  if (e instanceof ContractError) { console.error(`CONTRACT FAIL: ${e.message}`); process.exit(2); }
  throw e;
}
if (flag("--check")) { console.log(`CONTRACT OK: ${x.meta.company}, ${x.meta.methodology}, cutoff ${x.meta.evidence_cutoff}`); process.exit(0); }

const frPath = opt("--founder-report");
const dashboard = frPath ? extractFounderReportDashboard(fs.readFileSync(frPath, "utf8")) : [];
const draft = buildDraft(x, { dashboard });
const goal = opt("--goal");
const language = opt("--language", "en");
const out = opt("--out", path.join(path.dirname(input), "interview_brief.json"));

// ---------- deterministic skeleton ----------
const brief = {
  meta: {
    company: x.meta.company,
    evidence_cutoff: x.meta.evidence_cutoff,
    methodology: x.meta.methodology,
    generated_at: new Date().toISOString(),
    llm_pass: false,
    founder_goal: goal,
    language,
  },
  playback: x.a1,
  strengths: draft.strengths.map(({ text, evidence, source_section }) => ({ text, evidence, source_section })),
  suspected_weaknesses: draft.weaknesses.map((w) => ({ ...w, goal_relevance: 1 })),
  probes: draft.candidates
    .sort((a, b) => b.decision_value - a.decision_value)
    .slice(0, 12)
    .map((c, i) => ({ id: `P${i + 1}`, question: c.text, intent: c.intent, sources: c.sources, weakness_ids: [], technique: c.sources[0] === "premortem" ? "premortem" : "past_behaviour", decision_value: c.decision_value })),
  teaser_gap_count: 2,
  teaser_gap_areas: [],
  call_brief_seed: {
    e5_offer: x.e5.offer,
    e8_decision: x.e8,
    open_e6_questions: x.e6.map((e) => e.question),
    open_engagement_items: draft.callBriefItems,
    stop_list: x.stop_list,
  },
};

// ---------- validation ----------
function validate(b) {
  const problems = [];
  if (b.probes.length < 8 || b.probes.length > 12) problems.push(`probes: ${b.probes.length} (need 8–12)`);
  const covered = new Set(b.probes.flatMap((p) => p.sources));
  const missing = draft.requiredIds.filter((id) => !covered.has(id));
  if (missing.length) problems.push(`required sources not covered by any probe: ${missing.join(", ")}`);
  const allowedStrengthSources = new Set(draft.strengths.map((s) => s.source_section));
  for (const s of b.strengths) if (!allowedStrengthSources.has(s.source_section)) problems.push(`strength "${s.text}" has source "${s.source_section}" that is not a SUPPORTED/high-confidence/GREEN item`);
  if (b.teaser_gap_areas.length < 2 || b.teaser_gap_areas.length > 3) problems.push(`teaser_gap_areas: ${b.teaser_gap_areas.length} (need 2–3)`);
  if (b.teaser_gap_count !== b.teaser_gap_areas.length) problems.push("teaser_gap_count must equal teaser_gap_areas.length");
  for (const l of checkBrief(b)) problems.push(`leak in ${l.field} (${l.kind}): ${JSON.stringify(l.hits)}`);
  return problems;
}

// ---------- LLM pass ----------
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["playback", "strengths", "probes", "teaser_gap_areas", "weakness_relevance"],
  properties: {
    playback: { type: "string" },
    strengths: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["text", "evidence", "source_section"], properties: { text: { type: "string" }, evidence: { type: "string" }, source_section: { type: "string" } } },
    },
    probes: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        required: ["question", "intent", "sources", "weakness_ids", "technique", "decision_value"],
        properties: {
          question: { type: "string" }, intent: { type: "string" },
          sources: { type: "array", items: { type: "string" } },
          weakness_ids: { type: "array", items: { type: "string" } },
          technique: { type: "string", enum: ["voss_label", "calibrated_question", "past_behaviour", "base_rate", "confidence_0_100", "premortem", "what_would_change_mind"] },
          decision_value: { type: "integer" },
        },
      },
    },
    teaser_gap_areas: { type: "array", items: { type: "string" } },
    weakness_relevance: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["id", "goal_relevance"], properties: { id: { type: "string" }, goal_relevance: { type: "integer" } } },
    },
  },
};

const SYSTEM = `You prepare a founder interview brief for ULC, a commercial-strategy consultancy. You receive structured findings extracted from ULC's confidential internal assessment of one founder's business. You write the parts the interviewer will say to the founder, and you consolidate the interview questions.

Founder-facing text (playback, strengths[].text, probes[].question, teaser_gap_areas) is read or heard by the founder. In those fields:
- Write in ${language}, in plain words a founder would use about their own business. Warm, specific, never flattering.
- Never use ULC's internal vocabulary: no capitalised evidence words (SUPPORTED, UNKNOWN, CLAIMED, UNVERIFIED, HYPOTHESIS, QUALIFIED, INCONCLUSIVE, ADVANCE, REFINE), no "Hypothesis 01"-style labels, no section codes like A5 or E2, no colour ratings, no names of founder-evaluation dimensions (customer orientation, commercial mindset, coachability, follow-through, founder-market fit, commitment and capacity, integrity), no "qualify", no "engagement".
- Never describe a weakness, risk or concern, and never reuse wording from the weakness list.

Playback: 3–5 sentences: what they are building, for whom, how it is meant to make money, and why it matters to them. Only facts present in the input. It should read as "you understood me", and invite correction.

Strengths: 2–3 items, chosen only from the strength candidates given. Rewrite the text for the founder; keep evidence and source_section exactly as given.

Probes: produce 8–12 questions. Every id in REQUIRED_SOURCES must appear in at least one probe's sources (merge related candidates into one question and list all their ids). Ask about past behaviour, not opinions ("When did that last happen? What did you do?"). Use calibrated how/what questions, never "why". Include exactly one premortem. Include at least one "how sure are you, 0 to 100" or "what would change your mind" question. Order by decision value (1–5, highest first). intent and weakness_ids are internal: say what the probe is meant to reveal and which weakness ids it tests.

Teaser gap areas: 2–3 short area names (3–8 words each), chosen from the weaknesses most relevant to the founder's goal. Name the area only, with no evidence, judgement or advice, e.g. "How trader rewards line up with follower results". If no goal is given, choose by commercial importance.

weakness_relevance: for every weakness id, 0–3 relevance to the founder's goal.`;

function userPayload(extra = "") {
  return JSON.stringify({
    company: x.meta.company,
    founder_goal: goal || "NOT GIVEN",
    what_the_business_is: x.a1,
    executive_brief: x.exec,
    strength_candidates: draft.strengths,
    weaknesses: draft.weaknesses.map(({ id, text, evidence, taxonomy }) => ({ id, text, evidence, taxonomy })),
    probe_candidates: draft.candidates.map(({ sources, text, intent, decision_value }) => ({ sources, text, intent, decision_value })),
    REQUIRED_SOURCES: draft.requiredIds,
  }, null, 1) + extra;
}

async function llmPass(feedback = "") {
  const r = await jsonCall({ system: SYSTEM, user: userPayload(feedback ? `\n\nYOUR PREVIOUS ATTEMPT HAD THESE PROBLEMS. FIX ALL OF THEM:\n- ${feedback}` : "") , schema: SCHEMA });
  const rel = Object.fromEntries(r.weakness_relevance.map((w) => [w.id, Math.max(0, Math.min(3, w.goal_relevance))]));
  return {
    ...brief,
    meta: { ...brief.meta, llm_pass: true, generated_at: new Date().toISOString() },
    playback: r.playback,
    strengths: r.strengths,
    suspected_weaknesses: brief.suspected_weaknesses.map((w) => ({ ...w, goal_relevance: rel[w.id] ?? 1 })),
    probes: r.probes.map((p, i) => ({ id: `P${i + 1}`, ...p, decision_value: Math.max(1, Math.min(5, p.decision_value)) })),
    teaser_gap_count: r.teaser_gap_areas.length,
    teaser_gap_areas: r.teaser_gap_areas,
  };
}

let final = brief;
let problems;
if (flag("--no-llm")) {
  problems = validate(final);
} else {
  final = await llmPass();
  problems = validate(final);
  if (problems.length) {
    console.error(`First LLM pass: ${problems.length} problem(s); retrying once.`);
    final = await llmPass(problems.join("\n- "));
    problems = validate(final);
  }
}

fs.writeFileSync(out, JSON.stringify(final, null, 2));
const qa = { input, out, llm_pass: final.meta.llm_pass, probes: final.probes.length, required_sources: draft.requiredIds.length, problems };
fs.writeFileSync(out.replace(/\.json$/, ".qa.json"), JSON.stringify(qa, null, 2));
console.log(`${problems.length ? "WROTE WITH PROBLEMS" : "OK"}: ${out}`);
for (const p of problems) console.log(`  - ${p}`);
process.exit(problems.length ? 3 : 0);
