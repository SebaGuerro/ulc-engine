#!/usr/bin/env node
// P6 / Agent 04 monthly refresh: the delta dossier ("what changed, and what it means for next month's campaign").
//
//   node scripts/market_delta.mjs --client ulc --from clients/ulc/market/2026-11 --month 2026-12
//        [--context clients/ulc/inputs/ulc_context.md] [--review clients/ulc/campaigns/2026-12/results/bet_review.json]
//        [--since 2026-11-16] [--max-searches 15] [--max-fetches 8]
//
// Does not redo the dossier. It builds a watch list from the previous dossier (competitors, signals to watch,
// regulatory items, open questions in the content territories, the risk register's signals) plus the bet review's
// carry-forward items, researches only what changed since the previous cutoff, and writes a new dossier folder:
//   the previous claims carried forward (superseded ones marked), new/updated claims added, 00_delta.md,
//   a "new this month" block in 08_content_territories.md, research_log.json (previous + this month).
// Then runs the dossier audit (QA gate 3) on the new folder. Exit = the audit's exit code.

import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { loadEnv, researchCall, jsonCall, costUSD } from "./lib/llm.mjs";

const args = process.argv.slice(2);
const opt = (n, d = null) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const slug = opt("--client"), from = opt("--from"), month = opt("--month");
if (!slug || !from || !month) { console.error("usage: market_delta.mjs --client <slug> --from <prev dossier dir> --month yyyy-mm [--context f] [--review f] [--since yyyy-mm-dd]"); process.exit(1); }
loadEnv();
const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const today = new Date().toISOString().slice(0, 10);
const prev = read(`${from}/dossier.json`);
const since = opt("--since", String(prev.generated_at || "").slice(0, 10));
const outDir = `clients/${slug}/market/${month}`;
if (outDir.replace(/\/$/, "") === from.replace(/\/$/, "")) { console.error("--month must differ from the previous dossier's month"); process.exit(1); }
const contextPath = opt("--context", `clients/${slug}/inputs/${slug}_context.md`);
const context = fs.existsSync(contextPath) ? fs.readFileSync(contextPath, "utf8") : "";
const reviewPath = opt("--review");
const review = reviewPath && fs.existsSync(reviewPath) ? read(reviewPath) : null;
const promptMd = fs.readFileSync("prompts/04_market_intelligence.md", "utf8");
const RESEARCH_SYSTEM = promptMd.match(/<!-- RESEARCH SYSTEM START -->([\s\S]*?)<!-- RESEARCH SYSTEM END -->/)[1].trim().replace("{{today}}", today);

// ---------- watch list ----------
const md = (f) => (fs.existsSync(`${from}/${f}`) ? fs.readFileSync(`${from}/${f}`, "utf8") : "");
const live = prev.claims.filter((c) => !c.superseded_by);
const watch = {
  competitors: live.filter((c) => c.section === "02_competitors" && c.origin === "MARKET").map((c) => ({ id: c.id, text: c.text })),
  regulation_and_enablers: live.filter((c) => ["04_enablers_now", "05_future_enablers"].includes(c.section)).map((c) => ({ id: c.id, text: c.text })),
  funding_and_maturity: live.filter((c) => c.section === "03_maturity").map((c) => ({ id: c.id, text: c.text })),
  risk_signals: (prev.risks || []).map((r) => r.signal_to_watch),
  territories: md("08_content_territories.md").slice(0, 6000),
  campaign_questions: review?.carry_forward || [],
};

const RESEARCH_USER = `CLIENT CONTEXT:\n${context.slice(0, 8000)}\n\n---\nThis is a MONTHLY REFRESH, not a new dossier. The previous dossier's evidence cutoff is ${since}. Find only what CHANGED since ${since}:
1. Competitors and alternatives in the watch list: new offers, pricing changes, closures, new entrants for the same buyers.
2. Regulation and enablers: anything that moved (in force, delayed, consulted on, enforced) per jurisdiction; check each signal to watch.
3. Funding climate and market maturity: newer figures than the ones listed.
4. Content territories: new recurring questions or debates among the personas, in their own words (customer voice, at most 15 words per fragment, with links).
5. Questions raised by last month's campaign results (campaign_questions), if any can be answered from public sources.
For every item you check and find NO change, say so in one line ("no change found: <item>"). Do not restate unchanged facts. Every change needs a source retrieved now, with its publication date; a source published before ${since} is not a change.

WATCH LIST:\n${JSON.stringify(watch, null, 1)}

Write compact research notes now.`;

fs.mkdirSync(outDir, { recursive: true });
const logPath = `${outDir}/research_log.json`;
const log = { ...read(`${from}/research_log.json`), ...(fs.existsSync(logPath) ? read(logPath) : {}) };
const key = `delta_${month}`;
if (!log[key]?.notes) {
  process.stdout.write(`researching changes since ${since}… `);
  const r = await researchCall({ system: RESEARCH_SYSTEM, user: RESEARCH_USER, maxSearches: Number(opt("--max-searches", 15)), maxFetches: Number(opt("--max-fetches", 8)) });
  log[key] = { notes: r.text, retrieved_urls: [...r.retrieved], queries: r.queries, researched_at: new Date().toISOString(), since };
  fs.writeFileSync(logPath, JSON.stringify(log, null, 2));
  console.log(`${r.queries.length} searches, ${r.retrieved.size} pages ($${costUSD().toFixed(2)})`);
} else console.log("delta notes exist; structuring only");

const SECTIONS = ["01_market_map", "02_competitors", "03_maturity", "04_enablers_now", "05_future_enablers", "06_directions", "07_personas", "08_content_territories"];
const SCHEMA = {
  type: "object", additionalProperties: false, required: ["markdown", "changes", "no_change", "new_territories"],
  properties: {
    markdown: { type: "string" },
    no_change: { type: "array", items: { type: "string" } },
    new_territories: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "phrasings", "unanswered_question", "claim_refs"],
      properties: { name: { type: "string" }, phrasings: { type: "array", items: { type: "string" } }, unanswered_question: { type: "string" }, claim_refs: { type: "array", items: { type: "integer" } } } } },
    changes: { type: "array", items: { type: "object", additionalProperties: false,
      required: ["section", "change_type", "replaces_claim_ids", "text", "status", "origin", "source_url", "publisher", "published_date", "date_accessed", "persona", "quote", "commercially_interested_source", "vendor_statement", "implication_for_next_month"],
      properties: {
        section: { type: "string", enum: SECTIONS },
        change_type: { type: "string", enum: ["new", "update", "contradicts"] },
        replaces_claim_ids: { type: "array", items: { type: "string" } },
        text: { type: "string" },
        status: { type: "string", enum: ["SUPPORTED", "PARTIALLY SUPPORTED", "CLAIMED", "UNVERIFIED", "UNKNOWN", "HYPOTHESIS"] },
        origin: { type: "string", enum: ["MARKET", "ULC ANALYSIS"] },
        source_url: { type: "string" }, publisher: { type: "string" }, published_date: { type: "string" }, date_accessed: { type: "string" },
        persona: { type: "string" }, quote: { type: "string" },
        commercially_interested_source: { type: "boolean" }, vendor_statement: { type: "boolean" },
        implication_for_next_month: { type: "string" },
      } } },
  },
};
const SYSTEM = `You turn monthly refresh research notes into the delta report of ULC's market dossier: what changed since ${since}, and what it means for next month's campaign.
changes: one per distinct change found in the notes.
- change_type: "new" (not covered before), "update" (newer figure or status for a previous claim: list it in replaces_claim_ids), "contradicts" (evidence against a previous claim: list it).
- replaces_claim_ids only from the previous claim ids given. Never invent ids.
- MARKET changes need source_url, publisher and published_date exactly as in the notes, and date_accessed ${today}. Only URLs from the retrieved list. No URL → status HYPOTHESIS, source_url "".
- A source published before ${since} is not a change: leave it out.
- Vendor talking about itself: vendor_statement true, status at most PARTIALLY SUPPORTED. quote: customer voice of at most 15 words, or "".
- implication_for_next_month: one or two sentences on what the next campaign should do differently (or "none").
no_change: the watch items checked with no change found, one short line each.
new_territories: only territories that are new in the notes; claim_refs are 1-based indexes into your changes array.
markdown: the delta report for ULC partners. "## What changed since ${since}" with the 3–5 changes that matter most for marketing first, then a table of all changes (section, type, change, status, source), then "## What it means for next month", then "## Checked, no change". Mark each statement's status in brackets. Plain English, short sentences.`;

const prevIds = new Set(prev.claims.map((c) => c.id));
const retrieved = new Set(log[key].retrieved_urls);
process.stdout.write("structuring… ");
let st = await jsonCall({
  system: SYSTEM,
  user: `PREVIOUS CLAIM IDS AND TEXT (for replaces_claim_ids):\n${JSON.stringify(live.map(({ id, text }) => ({ id, text })))}\n\nRESEARCH NOTES:\n${log[key].notes}\n\nURLS ACTUALLY RETRIEVED:\n${[...retrieved].join("\n")}`,
  schema: SCHEMA,
});
// Deterministic guards (the audit re-checks links and statuses afterwards).
for (const c of st.changes) {
  c.replaces_claim_ids = c.replaces_claim_ids.filter((id) => prevIds.has(id));
  if (c.origin === "MARKET" && (!c.source_url || !retrieved.has(c.source_url))) { c.status = "HYPOTHESIS"; c.downgrades = ["source not retrieved during the refresh"]; }
  if (c.published_date && /^\d{4}-\d{2}-\d{2}$/.test(c.published_date) && c.published_date < since) c.stale = true;
}
st.changes = st.changes.filter((c) => !c.stale);
console.log(`${st.changes.length} changes, ${st.no_change.length} checked without change.`);

// ---------- new dossier folder ----------
for (const f of fs.readdirSync(from).filter((f) => /^\d\d_.*\.md$/.test(f))) fs.copyFileSync(`${from}/${f}`, `${outDir}/${f}`);
const tag = month.replace("-", "");
const newClaims = st.changes.map((c, i) => ({ id: `D${tag}-${String(i + 1).padStart(2, "0")}`, ...c, delta_month: month }));
const supersededBy = {};
for (const c of newClaims) if (c.change_type !== "new") for (const id of c.replaces_claim_ids) supersededBy[id] = c.id;
const carried = prev.claims.map((c) => (supersededBy[c.id] && !c.superseded_by ? { ...c, superseded_by: supersededBy[c.id] } : c));
const dossier = { ...prev, month, generated_at: new Date().toISOString(), refreshed_from: from, delta_since: since, claims: [...carried, ...newClaims] };
fs.writeFileSync(`${outDir}/dossier.json`, JSON.stringify(dossier, null, 2));
fs.writeFileSync(`${outDir}/00_delta.md`, `# Market dossier refresh: ${slug.toUpperCase()} ${month}\n\nRefreshed from \`${from}\`. Evidence cutoff moved from ${since} to ${today}.\n\n${st.markdown.trim()}\n`);
if (st.new_territories.length) {
  const block = ["", `## New this month (${month})`, "", ...st.new_territories.flatMap((t) => [
    `### ${t.name}`, ...t.phrasings.map((p) => `- "${p}"`),
    `- Unanswered question: ${t.unanswered_question}`,
    `- Evidence: ${t.claim_refs.map((n) => newClaims[n - 1]?.id).filter(Boolean).join(", ") || "none"}`, ""])].join("\n");
  fs.appendFileSync(`${outDir}/08_content_territories.md`, block);
}
console.log(`Wrote ${outDir}: ${carried.length} carried (${Object.keys(supersededBy).length} superseded), ${newClaims.length} new. Est. cost $${costUSD().toFixed(2)}`);

const a = spawnSync("node", ["scripts/audit_dossier.mjs", outDir], { stdio: "inherit" });
process.exit(a.status ?? 1);
