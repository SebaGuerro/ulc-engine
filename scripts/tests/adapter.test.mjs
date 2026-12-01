// node --test scripts/tests/
// Uses the confidential Pocket sample when present (local only); skips otherwise.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { extract, buildDraft, extractFounderReportDashboard, ContractError, normalise, parseTables } from "../lib/v75.mjs";
import { vocabularyLeaks, weaknessLeaks, checkBrief, sectionELeaks } from "../lib/leaks.mjs";

const SAMPLE = "reference/v75_sample_output.md";
const FR = "reference/v75_sample_founder_report.txt";
const have = fs.existsSync(SAMPLE);

test("normalise undoes Google Docs escaping", () => {
  assert.equal(normalise("\\*\\*SUPPORTED\\*\\* \\[x\\]"), "**SUPPORTED** [x]");
});

test("parseTables drops the empty Google Docs header row and the alignment row", () => {
  const t = parseTables("|  |  |\n| :-: | :-: |\n| **A** | **B** |\n| 1 | 2 |");
  assert.deepEqual(t[0].header, ["A", "B"]);
  assert.deepEqual(t[0].rows.at(-1), ["1", "2"]);
});

test("contract: missing section fails loudly", () => {
  assert.throws(() => extract("# X: y\n# Internal Executive Decision Brief\nfoo\n## A1. a\nbar"), ContractError);
});

test("leaks: internal vocabulary is caught, ordinary words are not", () => {
  assert.deepEqual(vocabularyLeaks("We're not sure yet, it's unknown."), []);
  assert.ok(vocabularyLeaks("This is UNKNOWN").includes("UNKNOWN"));
  assert.ok(vocabularyLeaks("Hypothesis 01 is leading").length > 0);
  assert.ok(vocabularyLeaks("Your coachability matters").length > 0);
  assert.ok(vocabularyLeaks("see A5 above").length > 0);
  assert.deepEqual(vocabularyLeaks("We help B2B founders in 2026"), []);
});

test("leaks: six-word overlap with a weakness is caught", () => {
  const w = [{ id: "W1", text: "Central tension", evidence: "copied traders receive fees even when followers lose money" }];
  assert.equal(weaknessLeaks("Note that copied traders receive fees even when followers lose money.", w).length, 1);
  assert.equal(weaknessLeaks("You built a clear trading workflow.", w).length, 0);
});

test("Pocket: contract OK and key fields extracted", { skip: !have && "confidential sample not present" }, () => {
  const x = extract(fs.readFileSync(SAMPLE, "utf8"));
  assert.equal(x.meta.company, "Pocket");
  assert.equal(x.gates.length, 4);
  assert.equal(x.a5.length, 10);
  assert.equal(x.e2.length, 7);
  assert.equal(x.e2.filter((e) => /UNKNOWN/.test(e.rating)).length, 7);
  assert.equal(x.e6.length, 10);
  assert.equal(x.c1.length, 6);
  assert.match(x.e8, /QUALIFY FURTHER/);
  assert.ok(x.stop_list.some((s) => /benefit-led sales campaigns/.test(s)));
});

test("Pocket: strengths only from SUPPORTED / GREEN / high-confidence", { skip: !have && "confidential sample not present" }, () => {
  const x = extract(fs.readFileSync(SAMPLE, "utf8"));
  const dash = fs.existsSync(FR) ? extractFounderReportDashboard(fs.readFileSync(FR, "utf8")) : [];
  const d = buildDraft(x, { dashboard: dash });
  for (const s of d.strengths) assert.match(s.source_section, /A3|GREEN|confidence/);
  assert.ok(!d.strengths.some((s) => /Problem exists|pay to solve/.test(s.text)));
  // every A5 priority and every UNKNOWN E2 dimension is required coverage
  assert.equal(d.requiredIds.filter((i) => i.startsWith("A5#")).length, 10);
  assert.equal(d.requiredIds.filter((i) => i.startsWith("E2:")).length, 7);
  // ULC-sale items go to the call brief, not the weakness list
  assert.ok(d.callBriefItems.some((i) => /Budget/.test(i)));
  assert.ok(!d.weaknesses.some((w) => /Budget and affordability/.test(w.text)));
});

test("D1: V7.5 founder report passes; internal section-E content is blocked", () => {
  assert.deepEqual(sectionELeaks("Customer demand: YELLOW, unknown. HYPOTHESIS ONLY. Hypothesis 01 leads."), []);
  assert.ok(sectionELeaks("ULC engagement disposition: QUALIFY FURTHER").length >= 2);
  assert.ok(sectionELeaks("Adaptability and coachability: UNKNOWN").length > 0);
  assert.ok(sectionELeaks("Conditional primary offer: PMF / Business Validation Sprint").length > 0);
  if (fs.existsSync(FR)) assert.deepEqual(sectionELeaks(fs.readFileSync(FR, "utf8")), []);
  if (have) assert.ok(sectionELeaks(fs.readFileSync(SAMPLE, "utf8")).length > 0);
});

test("checkBrief flags a leaking playback", () => {
  const brief = { playback: "Your evidence stage is HYPOTHESIS ONLY.", strengths: [], probes: [], teaser_gap_areas: [], suspected_weaknesses: [] };
  assert.ok(checkBrief(brief).length > 0);
});
