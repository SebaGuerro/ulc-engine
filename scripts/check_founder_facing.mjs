#!/usr/bin/env node
// Leak check for founder-facing files.
//   node scripts/check_founder_facing.mjs <file> [--weaknesses interview_brief.json|weakness_map.json]
// <file>: interview_brief.json (checks its founder-facing fields) or any .md/.txt meant for a founder.
// Exit 0 clean, 4 leaks found.
import fs from "node:fs";
import { checkBrief, vocabularyLeaks, weaknessLeaks, sectionELeaks } from "./lib/leaks.mjs";

const [file, ...rest] = process.argv.slice(2);
if (!file) { console.error("usage: check_founder_facing.mjs <file> [--weaknesses <json>]"); process.exit(1); }
const wi = rest.indexOf("--weaknesses");
let weaknesses = [];
if (wi >= 0) {
  const w = JSON.parse(fs.readFileSync(rest[wi + 1], "utf8"));
  weaknesses = w.suspected_weaknesses || (w.items || []).map((i) => ({ id: i.id, text: i.item, evidence: i.evidence_quotes.map((q) => q.quote).join(" ") }));
}

let problems;
if (rest.includes("--v75-founder-report")) {
  // D1: V7.5 founder report is delivered as produced; only internal section-E content is blocked.
  const hits = sectionELeaks(fs.readFileSync(file, "utf8"));
  problems = hits.length ? [{ field: file, kind: "section_e_content", hits }] : [];
} else if (file.endsWith(".json")) {
  problems = checkBrief(JSON.parse(fs.readFileSync(file, "utf8")));
} else {
  const text = fs.readFileSync(file, "utf8");
  problems = [];
  const v = vocabularyLeaks(text);
  if (v.length) problems.push({ field: file, kind: "internal_vocabulary", hits: v });
  const w = weaknessLeaks(text, weaknesses);
  if (w.length) problems.push({ field: file, kind: "weakness_detail", hits: w });
}
if (!problems.length) { console.log(`CLEAN: ${file}`); process.exit(0); }
console.log(`LEAKS in ${file}:`);
for (const p of problems) console.log(`  - ${p.field} [${p.kind}] ${JSON.stringify(p.hits)}`);
process.exit(4);
