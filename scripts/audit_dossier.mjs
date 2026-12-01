#!/usr/bin/env node
// Dossier audit (QA gate 3).
//   node scripts/audit_dossier.mjs clients/<slug>/market/<yyyy-mm> [--no-http]
// Checks every claim; downgrades statuses that the evidence does not carry (keeps original_status);
// writes audit.json and prints a summary. Exit 0 = no blocking problems, 6 = blocking problems.

import fs from "node:fs";

const [dir, ...rest] = process.argv.slice(2);
if (!dir) { console.error("usage: audit_dossier.mjs <dossier dir> [--no-http]"); process.exit(1); }
const noHttp = rest.includes("--no-http");
const dossier = JSON.parse(fs.readFileSync(`${dir}/dossier.json`, "utf8"));
const log = JSON.parse(fs.readFileSync(`${dir}/research_log.json`, "utf8"));

const norm = (u) => { try { const x = new URL(u); x.hash = ""; return (x.origin + x.pathname).replace(/\/+$/, "").toLowerCase() + x.search; } catch { return u; } };
const retrieved = new Set(Object.values(log).flatMap((s) => s.retrieved_urls || []).map(norm));

// Never in a dossier: other clients' confidential names, ULC deck placeholders.
const FORBIDDEN = [/\bPocket\b/, /pocketfi/i, /\[4×\]/, /\[7\]/, /\bCONFIRM\b/, /\[SECTOR/i, /\[Full name\]/, /\[Company\]/];

const RANK = ["UNKNOWN", "HYPOTHESIS", "UNVERIFIED", "CLAIMED", "PARTIALLY SUPPORTED", "SUPPORTED"];
const downgrade = (c, to, why) => {
  if (RANK.indexOf(c.status) > RANK.indexOf(to)) { c.original_status ??= c.status; c.status = to; c.downgrades = [...(c.downgrades || []), why]; }
};

async function check(url) {
  const ctl = AbortSignal.timeout(12000);
  const headers = { "user-agent": "Mozilla/5.0 (compatible; ulc-engine-audit/0.1)" };
  try {
    let r = await fetch(url, { method: "HEAD", redirect: "follow", signal: ctl, headers });
    if ([403, 405, 501].includes(r.status)) r = await fetch(url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(12000), headers });
    if (r.status < 400) return "ok";
    if ([401, 403, 429, 999].includes(r.status)) return `blocked_${r.status}`; // exists, refuses bots
    return `http_${r.status}`;
  } catch (e) { return `error_${(e.name || "fetch").toLowerCase()}`; }
}

const problems = [];
const httpCache = {};
const urls = [...new Set(dossier.claims.map((c) => c.source_url).filter(Boolean))];
if (!noHttp) {
  const queue = [...urls];
  await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) { const u = queue.shift(); httpCache[u] = await check(u); } }));
}

for (const c of dossier.claims) {
  if (c.origin === "MARKET") {
    if (!c.source_url || !c.publisher || !c.date_accessed) {
      if (c.status !== "HYPOTHESIS") { downgrade(c, "HYPOTHESIS", "MARKET claim without full source"); problems.push({ id: c.id, kind: "missing_source", blocking: false }); }
    } else {
      if (!retrieved.has(norm(c.source_url))) { downgrade(c, "UNVERIFIED", "URL not among pages retrieved during research"); problems.push({ id: c.id, kind: "url_not_retrieved", url: c.source_url, blocking: false }); }
      const h = httpCache[c.source_url];
      c.link_status = h ?? "not_checked";
      if (h && !h.startsWith("ok") && !h.startsWith("blocked")) { downgrade(c, "UNVERIFIED", `link ${h}`); problems.push({ id: c.id, kind: "url_unreachable", url: c.source_url, status: h, blocking: false }); }
    }
  }
  if (c.vendor_statement && c.status === "SUPPORTED") { downgrade(c, "PARTIALLY SUPPORTED", "vendor statement"); }
  // ULC's own synthesis is never evidence: at most HYPOTHESIS. Client self-reports at most CLAIMED.
  if (c.origin === "ULC ANALYSIS") downgrade(c, "HYPOTHESIS", "ULC analysis is not evidence");
  if (c.origin === "FOUNDER") downgrade(c, "CLAIMED", "founder statement");
  if (c.quote && c.quote.split(/\s+/).length > 15) problems.push({ id: c.id, kind: "quote_too_long", blocking: true });
  for (const re of FORBIDDEN) if (re.test(`${c.text} ${c.quote}`)) problems.push({ id: c.id, kind: "forbidden_string", match: String(re), blocking: true });
}

for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".md"))) {
  const t = fs.readFileSync(`${dir}/${f}`, "utf8");
  for (const re of FORBIDDEN) if (re.test(t)) problems.push({ file: f, kind: "forbidden_string", match: String(re), blocking: true });
  if (f.startsWith("07") && !/signal/i.test(t)) problems.push({ file: f, kind: "persona_without_test_signal", blocking: true });
}

const by = (k) => dossier.claims.filter((c) => c[k[0]] === k[1]).length;
const statuses = Object.fromEntries(RANK.map((s) => [s, by(["status", s])]));
const market = dossier.claims.filter((c) => c.origin === "MARKET");
const summary = {
  audited_at: new Date().toISOString(),
  claims: dossier.claims.length,
  by_status: statuses,
  market_claims: market.length,
  market_with_full_source: market.filter((c) => c.source_url && c.publisher && c.date_accessed).length,
  urls_checked: Object.keys(httpCache).length,
  urls_ok: Object.values(httpCache).filter((v) => v === "ok").length,
  urls_bot_blocked: Object.values(httpCache).filter((v) => v.startsWith("blocked")).length,
  urls_broken: Object.values(httpCache).filter((v) => !v.startsWith("ok") && !v.startsWith("blocked")).length,
  downgraded: dossier.claims.filter((c) => c.original_status).length,
  blocking_problems: problems.filter((p) => p.blocking).length,
};
fs.writeFileSync(`${dir}/dossier.json`, JSON.stringify(dossier, null, 2));
fs.writeFileSync(`${dir}/audit.json`, JSON.stringify({ summary, problems }, null, 2));
console.log(JSON.stringify(summary, null, 2));
for (const p of problems.filter((p) => p.blocking)) console.log("BLOCKING:", JSON.stringify(p));
process.exit(summary.blocking_problems ? 6 : 0);
