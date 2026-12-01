#!/usr/bin/env node
// Agent 04: Market Dossier.
//
//   node scripts/market_dossier.mjs --client ulc --context clients/ulc/inputs/ulc_context.md [--month 2026-11] [--only 02,07] [--max-searches 8]
//
// Per section: (1) research call with web search/fetch → notes + set of retrieved URLs,
// (2) structuring call → claims (status/origin/source) + section markdown.
// Then a risk & uncertainty register over all claims. Then run scripts/audit_dossier.mjs.
// Resumable: a section whose notes already exist is not re-researched (delete its entry in research_log.json to redo).

import fs from "node:fs";
import path from "node:path";
import { loadEnv, researchCall, jsonCall, costUSD } from "./lib/llm.mjs";

const args = process.argv.slice(2);
const opt = (n, d = null) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const slug = opt("--client");
const contextPath = opt("--context");
if (!slug || !contextPath) { console.error("usage: market_dossier.mjs --client <slug> --context <file> [--month yyyy-mm] [--only 01,02] [--max-searches n]"); process.exit(1); }
const month = opt("--month", new Date().toISOString().slice(0, 7));
const only = opt("--only")?.split(",");
const maxSearches = Number(opt("--max-searches", 12));
const maxFetches = Number(opt("--max-fetches", 6));
const today = new Date().toISOString().slice(0, 10);
loadEnv();

const outDir = `clients/${slug}/market/${month}`;
fs.mkdirSync(outDir, { recursive: true });
const context = fs.readFileSync(contextPath, "utf8");
const promptMd = fs.readFileSync("prompts/04_market_intelligence.md", "utf8");
const RESEARCH_SYSTEM = promptMd.match(/<!-- RESEARCH SYSTEM START -->([\s\S]*?)<!-- RESEARCH SYSTEM END -->/)[1].trim().replace("{{today}}", today);

const SECTIONS = [
  { id: "01_market_map", title: "Market definition and map",
    brief: "Who buys, who pays, who uses services like the client's, for each persona separately. Market size only with a published source (otherwise 'Unknown — not yet sourced' plus a bottom-up way to estimate it). Include base rates relevant to the buyer's problem (e.g. why startups fail, how many reach revenue), from primary or well-known data sources." },
  { id: "02_competitors", title: "Competitors and alternatives",
    brief: "Direct competitors (same offer for same buyer), indirect (different offer, same problem: accelerators, incubators, venture studios, fractional executives, GTM/growth agencies, PMF consultants, ecosystem grant programmes), free alternatives (courses, books, AI tools, programmes like YC Startup School) and do-nothing. For each: who they target, what they sell, published pricing, signals of traction. Then real customer voice about these alternatives (Reddit, reviews, social): short fragments with links. Note commercially-interested authors. Reserve at least 4 searches for customer voice (e.g. site:reddit.com queries) and fetch at least 2 threads." },
  { id: "03_maturity", title: "Market maturity",
    brief: "Stage and adoption of (a) the client's market (advisory for emerging-tech/Web3/AI ventures) and (b) the buyers' markets (Web3, tokenization, AI startups). Funding climate in the last 24 months with sourced figures. Apply the trend vs. durable-market test: would demand for this service exist without the current hype?" },
  { id: "04_enablers_now", title: "Current enablers",
    brief: "What makes this service possible or needed today: technology (e.g. AI tools changing how validation/research is done, cheaper building), infrastructure, regulation (e.g. MiCA in force, tokenization frameworks in EU/CH/UAE), buyer behaviour. Primary sources for regulation." },
  { id: "05_future_enablers", title: "Future enablers (12–36 months)",
    brief: "What will change demand in the next 12–36 months, each with a concrete signal to watch. Regulatory items per jurisdiction relevant to the client and its buyers: EU, Switzerland, UAE/Dubai, and where buyers are (Germany, Belgium, LATAM, Asia). Label anything speculative." },
  { id: "06_directions", title: "Directions and scenarios",
    brief: "3–4 scenarios for the client's market over 24 months, each with a probability RANGE (e.g. 20–35%), the evidence behind it, and what would change the estimate. Never point estimates. Include a downside scenario." },
  { id: "07_personas", title: "Personas",
    brief: "The primary ICP hypothesis plus every adjacent persona listed in the client context. For each: who exactly, the problem in their own words (sourced customer voice where possible), what they use today, their likely budget and buying process (sourced where possible), where they gather (channels), and the signal that would justify testing them. Reserve at least 4 searches for customer voice (Reddit, X, LinkedIn posts, forums). Explicitly assess the tension between personas named in the client context." },
  { id: "08_content_territories", title: "Content territories",
    brief: "What these personas actually talk about online, in their own words: recurring questions, complaints, myths, debates on LinkedIn, X, Reddit, podcasts. 8–12 territories, each with example phrasings (short, linked) and the unanswered question in it. These feed a 4-channel content calendar (LinkedIn, X, Instagram, TikTok). Use most searches on forums and social posts (site:reddit.com, X, LinkedIn); fetch at least 3 threads." },
];

const CLAIM_SCHEMA = {
  type: "object", additionalProperties: false, required: ["markdown", "claims"],
  properties: {
    markdown: { type: "string" },
    claims: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        required: ["text", "status", "origin", "source_url", "publisher", "date_accessed", "persona", "quote", "commercially_interested_source", "vendor_statement"],
        properties: {
          text: { type: "string" },
          status: { type: "string", enum: ["SUPPORTED", "PARTIALLY SUPPORTED", "CLAIMED", "UNVERIFIED", "UNKNOWN", "HYPOTHESIS"] },
          origin: { type: "string", enum: ["FOUNDER", "FOUNDER-RECORD", "MARKET", "ULC ANALYSIS"] },
          source_url: { type: "string" }, publisher: { type: "string" }, date_accessed: { type: "string" },
          persona: { type: "string" }, quote: { type: "string" },
          commercially_interested_source: { type: "boolean" }, vendor_statement: { type: "boolean" },
        },
      },
    },
  },
};

const STRUCTURE_SYSTEM = `You turn research notes into one section of a market dossier for ULC. Be exact about evidence.

Claims: one per distinct factual statement or judgement in the notes.
- status: SUPPORTED (directly backed by a primary or reputable source), PARTIALLY SUPPORTED (backed, but scope/recency/applicability limited, or vendor statement only), CLAIMED (asserted by the client about itself), UNVERIFIED (asserted somewhere, not checked), UNKNOWN (no evidence found), HYPOTHESIS (reasoning to be tested).
- origin: MARKET (external source), FOUNDER-RECORD / FOUNDER (from the client's own material), ULC ANALYSIS (your synthesis).
- MARKET claims need source_url, publisher, date_accessed (${today}) copied exactly from the notes. If the notes give no URL for a MARKET claim, set status HYPOTHESIS and leave source_url "".
- Only use URLs that appear in the notes. Never invent or "fix" a URL.
- Vendor talking about itself: vendor_statement true, status at most PARTIALLY SUPPORTED.
- quote: a customer-voice fragment of at most 15 words, or "". persona: "primary", "adjacent:<short name>" or "all".
- Use "" for any empty string field.

markdown: the readable section for ULC partners (## heading, short paragraphs and tables). Lead with the 3 findings that matter most for ULC's marketing. Mark each statement with its status in brackets, e.g. "[SUPPORTED]", and link sources inline. Unknowns are written as "Unknown — not yet sourced". British-neutral, plain English, no hype.`;

const logPath = `${outDir}/research_log.json`;
const log = fs.existsSync(logPath) ? JSON.parse(fs.readFileSync(logPath, "utf8")) : {};
const saveLog = () => fs.writeFileSync(logPath, JSON.stringify(log, null, 2));

async function runSection(s) {
  if (!log[s.id]?.notes) {
    process.stdout.write(`${s.id}: researching… `);
    const r = await researchCall({
      system: RESEARCH_SYSTEM,
      user: `CLIENT CONTEXT (the client's own material; treat as CLAIMED unless it cites a public source):\n\n${context}\n\n---\nSECTION: ${s.title}\nWHAT TO FIND: ${s.brief}\n\nWrite your research notes now.`,
      maxSearches, maxFetches,
    });
    log[s.id] = { notes: r.text, retrieved_urls: [...r.retrieved], queries: r.queries, researched_at: new Date().toISOString() };
    saveLog();
    process.stdout.write(`${r.queries.length} searches, ${r.retrieved.size} pages. `);
  } else process.stdout.write(`${s.id}: notes exist. `);

  process.stdout.write("structuring… ");
  const st = await jsonCall({
    system: STRUCTURE_SYSTEM,
    user: `SECTION: ${s.title}\n\nRESEARCH NOTES:\n${log[s.id].notes}\n\nURLS ACTUALLY RETRIEVED DURING RESEARCH:\n${log[s.id].retrieved_urls.join("\n")}`,
    schema: CLAIM_SCHEMA,
  });
  fs.writeFileSync(`${outDir}/${s.id}.md`, st.markdown.trim() + "\n");
  const claims = st.claims.map((c, i) => ({ id: `${s.id.slice(0, 2)}-${String(i + 1).padStart(2, "0")}`, section: s.id, ...c }));
  console.log(`${claims.length} claims. (running cost $${costUSD().toFixed(2)})`);
  return claims;
}

const RISK_SCHEMA = {
  type: "object", additionalProperties: false, required: ["markdown", "risks"],
  properties: {
    markdown: { type: "string" },
    risks: { type: "array", items: { type: "object", additionalProperties: false,
      required: ["risk", "likelihood_range", "impact", "evidence_claim_ids", "signal_to_watch", "what_would_change_it"],
      properties: { risk: { type: "string" }, likelihood_range: { type: "string" }, impact: { type: "string", enum: ["low", "medium", "high"] },
        evidence_claim_ids: { type: "array", items: { type: "string" } }, signal_to_watch: { type: "string" }, what_would_change_it: { type: "string" } } } },
  },
};

const sections = SECTIONS.filter((s) => !only || only.some((o) => s.id.startsWith(o)));
const dossierPath = `${outDir}/dossier.json`;
const prev = fs.existsSync(dossierPath) ? JSON.parse(fs.readFileSync(dossierPath, "utf8")) : { claims: [] };
let claims = prev.claims.filter((c) => !sections.some((s) => s.id === c.section));
for (const s of sections) claims.push(...await runSection(s)); // sequential: keeps rate limits and costs visible

process.stdout.write("09_risk_register: ");
const risk = await jsonCall({
  system: `You build the risk and uncertainty register for a market dossier. Use only the claims given. Each risk: likelihood as a RANGE (e.g. "20–40%"), impact, the claim ids it rests on, a signal to watch, and what would change the estimate. 6–10 risks, most decision-relevant first, including risks to the client's own positioning and persona choice. markdown: a readable table for ULC partners.`,
  user: JSON.stringify(claims.map(({ id, text, status, persona }) => ({ id, text, status, persona }))),
  schema: RISK_SCHEMA,
});
fs.writeFileSync(`${outDir}/09_risk_register.md`, risk.markdown.trim() + "\n");
console.log(`${risk.risks.length} risks.`);

const dossier = { client: slug, month, generated_at: new Date().toISOString(), model: process.env.ULC_MODEL || "claude-opus-5-5", hypothesis_source: contextPath, claims, risks: risk.risks };
fs.writeFileSync(dossierPath, JSON.stringify(dossier, null, 2));
console.log(`\nWrote ${outDir}/ (${claims.length} claims). Est. cost this run $${costUSD().toFixed(2)}. Next: node scripts/audit_dossier.mjs ${outDir}`);
