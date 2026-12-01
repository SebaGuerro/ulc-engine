#!/usr/bin/env node
// P6 / Agent 07 monthly bet review (Annie Duke: judge the decision, not the outcome).
//
//   node scripts/bet_review.mjs --client ulc --month 2026-12 [--as-of 2026-12-31]
//
// Needs results/metrics.json (scripts/metrics_pull.mjs). For each bet in plan.json:
//   - deterministic: pieces planned/published for the bet, metric snapshots at every date named in its criteria;
//   - Claude: checks the pre-registered kill and scale criteria against those numbers only, gives a verdict,
//     separates decision quality from luck, and says what next month should do;
//   - deterministic validation: every number cited must exist in the metric map with that value; verdicts must
//     follow the criteria; a bet that was not run as designed can only be INSUFFICIENT DATA. One repair pass.
// Output: results/bet_review.json + bet_review.md. Exit 0 ok, 2 validation failed after repair, 3 no metrics.

import fs from "node:fs";
import { loadEnv, jsonCall, costUSD } from "./lib/llm.mjs";
import { cfg as loadCfg, resultsDir, loadPieces, aggregate, criteriaDates } from "./lib/learning.mjs";

const args = process.argv.slice(2);
const opt = (n, d = null) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const slug = opt("--client"), month = opt("--month");
if (!slug || !month) { console.error("usage: bet_review.mjs --client <slug> --month yyyy-mm [--as-of yyyy-mm-dd]"); process.exit(1); }
const cfg = loadCfg();
const dir = resultsDir(slug, month);
if (!fs.existsSync(`${dir}/metrics.json`)) { console.error(`No ${dir}/metrics.json. Run metrics_pull.mjs first.`); process.exit(3); }
loadEnv();

const mx = JSON.parse(fs.readFileSync(`${dir}/metrics.json`, "utf8"));
const { plan, pieces } = loadPieces(slug, month);
const asOf = opt("--as-of", mx.completeness.last_event_date || `${month}-28`);
const full = aggregate({ pieces, events: mx.events, posts: mx.posts }, { until: asOf });

// Metric snapshots: the full period, plus every date the criteria name (events up to that date).
const snapshots = { [`as_of_${asOf}`]: full };
for (const b of plan.bets) for (const d of criteriaDates(`${b.kill_criteria} ${b.scale_criteria}`, month)) {
  if (d <= asOf && !snapshots[`by_${d}`]) snapshots[`by_${d}`] = aggregate({ pieces, events: mx.events, posts: mx.posts }, { until: d });
}
const flat = Object.fromEntries(Object.entries(snapshots).flatMap(([s, m]) => Object.entries(m).map(([k, v]) => [`${s}|${k}`, v])));

const betRun = Object.fromEntries(plan.bets.map((b) => {
  const planned = full[`bet:${b.bet_id}.pieces_planned`] || 0, pub = full[`bet:${b.bet_id}.pieces_published`] || 0;
  return [b.bet_id, { planned, published: pub, share: planned ? +(pub / planned).toFixed(2) : 0, run_as_designed: planned > 0 && pub / planned >= cfg.review.min_published_share }];
}));

const SCHEMA = {
  type: "object", additionalProperties: false, required: ["bets", "month_summary", "carry_forward"],
  properties: {
    month_summary: { type: "string" },
    carry_forward: { type: "array", items: { type: "string" } },
    bets: { type: "array", items: { type: "object", additionalProperties: false,
      required: ["bet_id", "criteria_checks", "verdict", "verdict_reason", "decision_quality", "luck_and_sample", "learned", "next_month"],
      properties: {
        bet_id: { type: "string" },
        criteria_checks: { type: "array", items: { type: "object", additionalProperties: false, required: ["criterion", "condition", "observed", "met"],
          properties: {
            criterion: { type: "string", enum: ["kill", "scale"] },
            condition: { type: "string" },
            observed: { type: "array", items: { type: "object", additionalProperties: false, required: ["key", "value"], properties: { key: { type: "string" }, value: { type: "number" } } } },
            met: { type: "string", enum: ["yes", "no", "cannot tell"] },
          } } },
        verdict: { type: "string", enum: cfg.review.verdicts },
        verdict_reason: { type: "string" },
        decision_quality: { type: "string" },
        luck_and_sample: { type: "string" },
        learned: { type: "string" },
        next_month: { type: "string" },
      } } },
  },
};

const SYSTEM = `You run ULC's monthly campaign bet review, following Annie Duke: a bet is judged against the kill and scale criteria written BEFORE launch, decision quality is separated from outcome luck, and nobody "results" (rewards a lucky outcome or punishes an unlucky one).

You get each bet with its pre-registered hypothesis, metric, expected range and kill/scale criteria; whether it was run as designed (share of its planned pieces actually published); and a metric map. Metric keys look like "<snapshot>|<scope>.<event>" or "<snapshot>|<scope>.<event>.qualified":
- snapshots: "as_of_<date>" (whole period so far) and "by_<date>" (events up to a date a criterion names).
- scopes: total, channel:<ch>, week_type:what_is|what_could_be, week:<n>, cta:<assessment|office_hours|course|interview|engagement_only>, piece_persona:<persona of the post>, responder:<persona of the person who responded>, bet:<id>.
- events: reply, dm, assessment_start, assessment_complete, booking_office_hours, booking_interview, course_click, course_signup, waitlist_signup, lead, customer; ".qualified" counts only those a human marked qualified. pieces_planned / pieces_published; context_<metric> are Metricool reach figures (context only, never a success measure).
A key that is absent means zero events of that kind were logged.

Rules:
- criteria_checks: one entry for the kill criterion and one for the scale criterion of every bet. In observed, list the exact metric keys you used and their exact values from the map; never compute a number that is not in the map, except that you may cite a key that is absent with value 0. Use the snapshot that matches the date in the criterion ("by 18 Dec" → by_<yyyy>-12-18). "Qualified P1 replies" means reply/dm events with .qualified from responder:icp.
- met: "yes" / "no", or "cannot tell" when the data needed is missing (e.g. qualification not judged, a measure not tracked).
- verdict: SCALE only if the scale criterion is met; KILL only if the kill criterion is met; INSUFFICIENT DATA if the bet was not run as designed or the criteria cannot be checked; otherwise KEEP TESTING. If both are met, explain and choose the one the evidence supports more strongly.
- decision_quality: was the bet well formed and executed (clear hypothesis, measurable criteria, pieces actually published, tracking in place)? Judge this separately from the result.
- luck_and_sample: how much of the result could be chance. With counts under about 10, say plainly that the result is directional only.
- learned / next_month: concrete, tied to the numbers; next_month says what the January plan should do with this bet (keep, change, drop, re-test with a fix).
- month_summary: 3–5 sentences for the ULC team. carry_forward: 2–5 short items the next plan must act on.
- Plain English, short sentences. No invented facts about the market or the audience.`;

const userMsg = (feedback = "") => [
  `CLIENT: ${slug}   MONTH: ${month}   AS OF: ${asOf}`,
  `DATA COMPLETENESS: ${JSON.stringify(mx.completeness)}`,
  mx.warnings.length ? `DATA WARNINGS:\n- ${mx.warnings.join("\n- ")}` : "",
  `BETS (pre-registered):\n${JSON.stringify(plan.bets.map((b) => ({ ...b, run: betRun[b.bet_id] })), null, 1)}`,
  `METRIC MAP:\n${JSON.stringify(flat)}`,
  feedback ? `YOUR PREVIOUS ANSWER HAD THESE PROBLEMS. Fix all of them:\n- ${feedback}` : "",
].filter(Boolean).join("\n\n");

function validate(r) {
  const p = [];
  const ids = new Set(plan.bets.map((b) => b.bet_id));
  for (const id of ids) if (!r.bets.find((b) => b.bet_id === id)) p.push(`bet ${id} is missing`);
  for (const b of r.bets) {
    if (!ids.has(b.bet_id)) { p.push(`unknown bet ${b.bet_id}`); continue; }
    for (const c of ["kill", "scale"]) if (!b.criteria_checks.find((x) => x.criterion === c)) p.push(`${b.bet_id}: no ${c} check`);
    for (const c of b.criteria_checks) for (const o of c.observed) {
      const have = flat[o.key];
      if (have === undefined && o.value !== 0) p.push(`${b.bet_id}: key "${o.key}" is not in the metric map (only allowed with value 0)`);
      else if (have !== undefined && have !== o.value) p.push(`${b.bet_id}: "${o.key}" is ${have}, not ${o.value}`);
      if (have === undefined && !/^(as_of_|by_)\d{4}-\d{2}-\d{2}\|/.test(o.key)) p.push(`${b.bet_id}: key "${o.key}" does not start with a snapshot name`);
    }
    const met = (c) => b.criteria_checks.find((x) => x.criterion === c)?.met;
    if (!betRun[b.bet_id].run_as_designed && b.verdict !== "INSUFFICIENT DATA") p.push(`${b.bet_id}: only ${betRun[b.bet_id].published}/${betRun[b.bet_id].planned} pieces published, so the verdict must be INSUFFICIENT DATA`);
    if (b.verdict === "SCALE" && met("scale") !== "yes") p.push(`${b.bet_id}: SCALE but the scale criterion is not met`);
    if (b.verdict === "KILL" && met("kill") !== "yes") p.push(`${b.bet_id}: KILL but the kill criterion is not met`);
  }
  return p;
}

let r = await jsonCall({ system: SYSTEM, user: userMsg(), schema: SCHEMA, effort: "high", maxTokens: 16000 });
let problems = validate(r);
if (problems.length) {
  console.log(`Repair pass (${problems.length} problems)`);
  r = await jsonCall({ system: SYSTEM, user: userMsg(problems.join("\n- ")), schema: SCHEMA, effort: "high", maxTokens: 16000 });
  problems = validate(r);
}

const result = { client: slug, month, as_of: asOf, generated_at: new Date().toISOString(), synthetic: mx.synthetic, completeness: mx.completeness, bet_run: betRun, ...r, validation_problems: problems };
fs.writeFileSync(`${dir}/bet_review.json`, JSON.stringify(result, null, 2));

const bet = (id) => plan.bets.find((b) => b.bet_id === id);
const md = [
  `# Bet review: ${slug.toUpperCase()} ${month}${mx.synthetic ? " (SYNTHETIC TEST DATA)" : ""}`, "",
  `As of ${asOf}. ${mx.completeness.pieces_published_matched}/${mx.completeness.pieces_planned} pieces matched to Metricool; ${mx.completeness.events} events logged (${mx.completeness.events_without_piece} without a piece).`, "",
  r.month_summary, "",
  "| Bet | Published | Kill met? | Scale met? | Verdict |", "|---|---|---|---|---|",
  ...r.bets.map((b) => `| ${b.bet_id} | ${betRun[b.bet_id].published}/${betRun[b.bet_id].planned} | ${b.criteria_checks.find((c) => c.criterion === "kill")?.met} | ${b.criteria_checks.find((c) => c.criterion === "scale")?.met} | **${b.verdict}** |`), "",
  ...r.bets.flatMap((b) => [
    `## ${b.bet_id}: ${b.verdict}`, "",
    `*Hypothesis:* ${bet(b.bet_id)?.hypothesis}`, "",
    ...b.criteria_checks.map((c) => `- **${c.criterion}** (${c.met}): ${c.condition}  \n  ${c.observed.map((o) => `\`${o.key}\` = ${o.value}`).join("; ") || "no figures"}`), "",
    `**Why this verdict:** ${b.verdict_reason}`, "",
    `**Decision quality:** ${b.decision_quality}`, "",
    `**Luck and sample size:** ${b.luck_and_sample}`, "",
    `**Learned:** ${b.learned}`, "",
    `**Next month:** ${b.next_month}`, "",
  ]),
  "## Carry forward into next month's plan", "", ...r.carry_forward.map((c) => `- ${c}`), "",
  problems.length ? `## Validation problems (not fixed)\n\n- ${problems.join("\n- ")}\n` : "Validation: every cited figure matches the metric map; verdicts follow the criteria.\n",
].join("\n");
fs.writeFileSync(`${dir}/bet_review.md`, md);
console.log(`bet_review: ${r.bets.map((b) => `${b.bet_id} ${b.verdict}`).join(" | ")}`);
console.log(problems.length ? `VALIDATION FAILED: ${problems.join("; ")}` : "Validation OK");
console.log(`[cost] est. $${costUSD().toFixed(2)}`);
process.exit(problems.length ? 2 : 0);
