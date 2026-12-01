// Deterministic parser for ULC PMF Assessment V7.5 internal output.
// Contract observed from reference/v75_sample_output.md (Pocket, 19 Oct 2026).
// The parser fails loudly if a required section is missing.

export const REQUIRED_SECTIONS = [
  "EXEC",
  "A1", "A2", "A3", "A4", "A5", "A6",
  "B1", "B2", "B3", "B4", "B5", "B6",
  "C1", "C2", "C3", "C4", "C5", "C6", "C7",
  "D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8",
  "E1", "E2", "E3", "E4", "E5", "E6", "E7", "E8",
  "SOURCES",
];

export const E2_PROBES = {
  "customer orientation": "Tell me about the last conversation you had with someone who might pay for this. What did they say, and what did you do afterwards?",
  "commercial mindset": "Walk me through the moment money changes hands. Who pays, for what, and when did that last happen?",
  "adaptability and coachability": "Tell me about a time evidence changed your mind about something important in this business. What did you change?",
  "follow-through and execution": "What did you commit to three months ago, and where is it now?",
  "founder-market fit and access": "How did you come to this problem? Who in this market would take your call this week?",
  "commitment and capacity": "How many hours a week go into this today, and how many months can you keep going as things are?",
  "integrity and transparency": "If a customer asked you what isn't working yet, what would you tell them?",
};

export class ContractError extends Error {
  constructor(missing) {
    super(`V7.5 output contract violated. Missing sections: ${missing.join(", ")}`);
    this.missing = missing;
  }
}

/** Undo the Google-Docs markdown escaping (\*\*, \_, \[, \#...). */
export function normalise(md) {
  return md
    .replace(/\r\n/g, "\n")
    .replace(/\\([*_\[\]#().\-!>|`~+])/g, "$1")
    .replace(/ /g, " ");
}

export function stripMd(s) {
  return s
    .replace(/\*\*/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** Split into sections keyed EXEC, A1..E8, SOURCES (plus top-level letters A..E). */
export function splitSections(md) {
  const lines = md.split("\n");
  const sections = {};
  let title = null;
  let current = null;
  for (const line of lines) {
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      const text = h[2].trim();
      let key = null;
      const code = text.match(/^([A-E])([1-9])\.\s/);
      // Heading depth varies between runs (Pocket: "## A1.", live 18 Nov: "### A1." under "## A."), so match on text only.
      if (/Executive Decision Brief/i.test(text)) key = "EXEC";
      // Wording varies too (Pocket: "Source Register"; InviteTrip 20 Nov: "Sources: evidence register (internal)").
      // Looser names only count as # / ## headings, so a "### Sources" inside a section can't take over.
      else if (/^Source Register/i.test(text) || (h[1].length <= 2 && /^(Sources\b|Evidence Register)/i.test(text))) key = "SOURCES";
      else if (code) key = code[1] + code[2];
      else if (/^[A-E]\.\s/.test(text)) key = text[0];
      if (!title && h[1].length === 1 && !key) { title = text; continue; }
      if (key) { current = key; sections[key] = { heading: text, body: [] }; continue; }
      // sub-headings (###) stay inside the current section
    }
    if (current) sections[current].body.push(line);
  }
  for (const k of Object.keys(sections)) sections[k].body = sections[k].body.join("\n").trim();
  return { title, sections };
}

export function checkContract(sections) {
  const missing = REQUIRED_SECTIONS.filter((k) => !sections[k] || !sections[k].body);
  if (missing.length) throw new ContractError(missing);
}

/** Markdown pipe tables → array of { header: [], rows: [[]] }. Skips the empty first header row Google Docs emits. */
export function parseTables(body) {
  const tables = [];
  let block = [];
  const flush = () => {
    if (block.length) {
      const rows = block
        .map((l) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => stripMd(c)))
        .filter((cells) => !cells.every((c) => /^:?-*:?$/.test(c)));
      if (rows.length) tables.push({ header: rows[0], rows: rows.slice(1) });
      block = [];
    }
  };
  for (const line of body.split("\n")) {
    if (/^\s*\|/.test(line)) block.push(line);
    else if (line.trim() === "") continue;
    else flush();
  }
  flush();
  return tables;
}

export function numberedList(body) {
  const out = [];
  for (const line of body.split("\n")) {
    const m = line.match(/^\s*(\d+)\.\s+(.*)$/);
    if (m) out.push({ n: Number(m[1]), text: m[2].trim() });
  }
  return out;
}

export function bulletList(body) {
  return body.split("\n").map((l) => l.match(/^\s*[-*]\s+(.*)$/)).filter(Boolean).map((m) => stripMd(m[1]));
}

export function boldFields(body) {
  const fields = {};
  for (const line of body.split("\n")) {
    const m = line.match(/^\*\*([^*]+?):\*\*\s*(.*)$/);
    if (m) fields[m[1].trim()] = stripMd(m[2]);
  }
  return fields;
}

const TAXONOMY_RULES = [
  ["regulatory", /regulat|legal|jurisdiction|licen|authori[sz]ation|compliance|supervis/i],
  ["willingness_to_pay", /pay|fee|price|pricing|charge|budget|cost to the customer|accept the full cost/i],
  ["revenue_mechanics", /revenue|income|economics|reconcil|allocat|collect|margin|retained/i],
  ["alternatives_competition", /competit|alternative|substitute|overlap|prefer .* over/i],
  ["icp_buyer", /customer group|segment|buyer|follower|source trader|who .* pay first|qualified/i],
  ["problem_severity", /problem|pain|consequential|severity|friction/i],
  ["delivery_readiness", /execution|production|implementation|settlement|security|prototype|technical|wallet/i],
  ["gtm_access", /access|recruit|acquisition|distribution|reach|channel/i],
  ["capacity_runway", /team time|funds|runway|capacity|hours|resources/i],
  ["founder_behaviour", /founder|coachab|decision you changed|follow-through/i],
  ["scope_sprawl", /multi|several|expansion|combining|venue|liquidity pool|future offerings/i],
];

export function classify(text) {
  for (const [tax, re] of TAXONOMY_RULES) if (re.test(text)) return tax;
  return "icp_buyer";
}

// First prose paragraph; if it is a lead-in ending in ":", keep the block that follows (usually a list).
const firstParagraph = (body) => {
  const blocks = body.split(/\n\s*\n/);
  const i = blocks.findIndex((p) => p.trim() && !p.trim().startsWith("|"));
  if (i < 0) return "";
  let out = blocks[i];
  if (/:\s*$/.test(out.trim()) && blocks[i + 1]?.trim()) out += "\n" + blocks[i + 1];
  return stripMd(out);
};

/** Full deterministic extraction. */
export function extract(rawMd) {
  const md = normalise(rawMd);
  const { title, sections } = splitSections(md);
  checkContract(sections);
  const S = (k) => sections[k].body;

  // Title is "Pocket: Confidential ULC Internal…" or "OUTPUT 2: Confidential ULC internal…" (live 18 Nov) → fall back to the file name line.
  const t = (title || "").replace(/^OUTPUT\s*\d+\s*:\s*/i, "");
  const fromTitle = /internal strategic assessment/i.test(t.split(":")[0]) ? "" : t.split(":")[0].trim();
  const fromFile = (md.match(/File(?: name)?:\**\s*`?([^_`\s]+)_/i) || [])[1] || ""; // "File name:" (Pocket) or "**File:**" (InviteTrip)
  const company = fromTitle || fromFile || "UNKNOWN";
  const cutoff = (md.match(/Evidence cutoff:\W*(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i) || md.match(/Evidence cutoff:\s*([^*\n]+)/) || [])[1]?.trim() || "UNKNOWN";
  const methodology = (md.match(/Methodology\s+(V[\d.]+)/i) || [])[1] || "V7.5";

  const exec = boldFields(S("EXEC"));
  const confidence = stripMd((S("EXEC").split("\n").find((l) => /^Confidence/i.test(l.trim())) || ""));

  // A3 commercial gates
  const gateTable = parseTables(S("A3")).find((t) => t.header.some((h) => /commercial gate/i.test(h)));
  const gates = (gateTable?.rows || []).map(([gate, status, consequence]) => ({ gate, status, consequence }));

  const a5 = numberedList(S("A5")).map((x) => ({ id: `A5#${x.n}`, text: stripMd(x.text) }));
  const a6 = firstParagraph(S("A6"));
  const regulatory = boldFields(S("A3"))["Regulatory constraint"] || "";
  const a1 = firstParagraph(S("A1"));
  const b4 = boldFields(S("B4"));
  const stopTable = parseTables(S("B5")).find((t) => t.header.some((h) => /^STOP$/i.test(h)));
  const stopList = (stopTable?.rows || []).map((r) => r[stopTable.header.findIndex((h) => /^STOP$/i.test(h))]).filter(Boolean);

  const c1Body = S("C1");
  const falsIdx = c1Body.search(/Falsifiable assumptions/i);
  const c1 = falsIdx >= 0 ? numberedList(c1Body.slice(falsIdx)).map((x) => ({ id: `C1#${x.n}`, text: stripMd(x.text) })) : [];

  const e2Table = parseTables(S("E2")).find((t) => t.header.some((h) => /dimension/i.test(h)));
  const e2 = (e2Table?.rows || []).map(([dimension, rating, observation]) => ({ dimension, rating, observation }));
  const e3 = bulletList(S("E3"));
  const e5Table = parseTables(S("E5"))[0];
  const e5Offer = (S("E5").match(/\*\*Conditional primary offer:\s*([^*]+)\*\*/i) || S("E5").match(/offer:\s*\**([^*\n]+)/i) || [])[1]?.trim() || "";
  const e6 = numberedList(S("E6")).map((x) => {
    const q = (x.text.match(/[“"](.+?)[”"]/) || [])[1] || stripMd(x.text);
    const cue = stripMd(x.text.replace(/\*\*[“"].+?[”"]\*\*/, "")).trim();
    return { id: `E6#${x.n}`, question: q, cue };
  });
  const e8 = stripMd((S("E8").match(/^\*\*([^*]+)\*\*/m) || [])[1] || "");

  return {
    meta: { company, evidence_cutoff: cutoff, methodology },
    exec, confidence, a1, gates, a5, a6, regulatory, b4, stop_list: stopList, c1, e2, e3,
    e5: { offer: e5Offer, scope: e5Table?.rows?.map(([item, scope]) => ({ item, scope })) || [] },
    e6, e8,
  };
}

/** Optional: GREEN rows of the V7.5 founder-facing executive dashboard are strength candidates. */
export function extractFounderReportDashboard(rawText) {
  const out = [];
  for (const line of normalise(rawText).split("\n")) {
    if (!line.trim().startsWith("|")) continue;
    const cells = line.replace(/^\|/, "").replace(/\|$/, "").split("|").map(stripMd);
    const rating = (cells[1] || "").match(/^(GREEN|YELLOW|RED)\b/i);
    if (cells.length >= 3 && rating) out.push({ dimension: cells[0], rating: rating[1].toUpperCase(), assessment: cells[1], evidence: cells[2] });
  }
  return out;
}

const words = (s) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 3));
export function similarity(a, b) {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / Math.min(A.size, B.size);
}

/** Build weaknesses + strengths + probe candidates from an extraction. */
const ULC_SALE_ITEM = /\bULC\b|authority to buy|budget and affordability|strategic versus hands-on/i;

export function buildDraft(x, { dashboard = [] } = {}) {
  const weaknesses = [];
  let n = 0;
  const add = (text, evidence, status, source_section) =>
    weaknesses.push({ id: `W${++n}`, text, evidence, status, taxonomy: classify(text + " " + evidence), source_section });

  for (const g of x.gates) if (!/^SUPPORTED\b/.test(g.status)) add(`Commercial gate not met: ${g.gate}`, g.consequence, g.status, "A3");
  if (x.a6) add("Central tension", x.a6, "ULC ANALYSIS", "A6");
  if (x.b4["Strongest contrary evidence"]) add("Strongest contrary evidence", x.b4["Strongest contrary evidence"], "ULC ANALYSIS", "B4");
  for (const c of x.c1) add(`Untested assumption: ${c.text}`, "Listed as falsifiable; no evidence yet", "UNKNOWN", c.id);
  if (x.regulatory) add("Regulatory exposure", x.regulatory, "UNKNOWN", "A3");
  for (const e of x.e3) if (!ULC_SALE_ITEM.test(e)) add(`Unresolved: ${e}`, "Listed in engagement readiness", "UNKNOWN", "E3");
  for (const d of dashboard) if (d.rating !== "GREEN") add(`${d.dimension} (${d.assessment})`, d.evidence, d.rating === "RED" ? "PARTIALLY SUPPORTED" : "UNKNOWN", "Founder report dashboard");
  const callBriefItems = x.e3.filter((e) => ULC_SALE_ITEM.test(e));

  const strengths = [];
  for (const g of x.gates) if (/^SUPPORTED\b/.test(g.status)) strengths.push({ text: g.gate, evidence: g.consequence, source_section: "A3" });
  for (const f of dashboard.filter((d) => d.rating === "GREEN")) strengths.push({ text: f.dimension, evidence: f.evidence, source_section: "Founder report dashboard (GREEN)" });
  const high = (x.confidence.match(/high in ([^,]+?)(,| and moderate|$)/i) || [])[1];
  if (high) strengths.push({ text: `High-confidence observation: ${high.trim()}`, evidence: x.confidence, source_section: "Executive brief confidence statement" });

  const candidates = [];
  for (const a of x.a5) candidates.push({ sources: [a.id], text: a.text, intent: "Founder clarification priority", decision_value: 4, required: true });
  for (const e of x.e6) candidates.push({ sources: [e.id], text: e.question, intent: e.cue, decision_value: /budget|approve/i.test(e.question) ? 2 : 4, required: false });
  for (const d of x.e2) {
    if (!/UNKNOWN/i.test(d.rating)) continue;
    const key = Object.keys(E2_PROBES).find((k) => d.dimension.toLowerCase().startsWith(k.split(" ")[0]));
    candidates.push({ sources: [`E2:${d.dimension}`], text: E2_PROBES[key] || `Tell me about a recent example that shows ${d.dimension.toLowerCase()}.`, intent: `Observe ${d.dimension} through behaviour (${d.observation})`, decision_value: 3, required: true });
  }
  candidates.push({ sources: ["premortem"], text: "Imagine it's twelve months from now and this didn't work. What's the most likely reason?", intent: "Premortem: surfaces weaknesses the founder will not state directly", decision_value: 5, required: true });

  // greedy merge of near-duplicates
  const merged = [];
  for (const c of candidates) {
    const hit = merged.find((m) => similarity(m.text, c.text) >= 0.5);
    if (hit) { hit.sources.push(...c.sources); hit.decision_value = Math.max(hit.decision_value, c.decision_value); hit.required ||= c.required; }
    else merged.push({ ...c, sources: [...c.sources] });
  }
  const requiredIds = candidates.filter((c) => c.required).flatMap((c) => c.sources);
  return { weaknesses, strengths, candidates: merged, requiredIds, callBriefItems };
}
