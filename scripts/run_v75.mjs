#!/usr/bin/env node
// Agent 02 (Material Analyst): run ULC's V7.5 prompt UNCHANGED for one founder, check the contract,
// gate the founder report, and build the interview brief.
//
//   node scripts/run_v75.mjs --client <slug> [--run 1|2] [--from-file <v75_output.md>] [--no-brief]
//
//   --run 2       after the interview: adds transcript, weakness map and confirmed founder summary as new evidence
//   --from-file   skip the API call and post-process an existing V7.5 output (testing, or a run done elsewhere)
//
// Output (clients/<slug>/analysis/):
//   v75_run_<n>_raw.md            full model output (ULC only)
//   v75_run_<n>.md                internal report (ULC only; contract-checked)
//   v75_founder_report_raw.md     founder-facing part as produced (ULC only)
//   founder_report.md             copy released to the founder, only if the section-E gate passes (run 1)
//   interview_brief.json          via v75_to_interview_brief.mjs (run 1)
// Exit 0 ok · 2 contract failed twice · 4 founder report blocked · 6 prompt slot empty / not ready

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { loadEnv, researchCall } from "./lib/llm.mjs";
import { extract, ContractError } from "./lib/v75.mjs";
import { sectionELeaks } from "./lib/leaks.mjs";
import { imageParts, MAX_SLICES_TOTAL } from "./lib/images.mjs";

const args = process.argv.slice(2);
const opt = (n, d = null) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const flag = (n) => args.includes(n);
const slug = opt("--client"), run = Number(opt("--run", "1")), fromFile = opt("--from-file");
if (!slug || ![1, 2].includes(run)) { console.error("usage: run_v75.mjs --client <slug> [--run 1|2] [--from-file f] [--no-brief]"); process.exit(1); }
loadEnv();

const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const cfg = read("config/flow_a.json");
const dir = `clients/${slug}`;
const an = `${dir}/analysis`;
const stop = (msg) => { console.error(`STOPPED: ${msg}`); process.exit(6); };
const rec = read(`${dir}/founder_record.json`);
const now = new Date().toISOString();

// ---------- 1. preconditions ----------
const gaps = fs.existsSync(`${dir}/intake/gaps.json`) ? read(`${dir}/intake/gaps.json`) : null;
if (!gaps?.ready_for_v75) stop(`intake not ready (Q4 goal must be answered or confirmed by the founder). Re-run intake.mjs with --answers.`);
if (run === 2 && !fs.existsSync(`${dir}/interview/transcript.md`)) stop("run 2 needs interview/transcript.md");

// The V7.5 slot: everything outside HTML comments, verbatim.
const slotRaw = fs.readFileSync("prompts/02_pmf_assessment_v7_5.md", "utf8");
const v75Prompt = slotRaw.replace(/<!--[\s\S]*?-->/g, "").trim();
if (!fromFile && v75Prompt.length < 500) stop("the V7.5 prompt slot (prompts/02_pmf_assessment_v7_5.md) is empty. Paste ULC's V7.5 prompt below the comment, unchanged. Do not substitute.");

// ---------- 2. inputs ----------
async function buildUser(extraNote = "") {
  const content = [];
  let images = 0;
  for (const m of rec.intake.materials.filter((m) => m.state === "readable")) {
    const f = path.basename(m.path), buf = fs.readFileSync(`${dir}/${m.path}`), ext = path.extname(f).toLowerCase();
    if (ext === ".pdf") content.push({ type: "document", title: f, source: { type: "base64", media_type: "application/pdf", data: buf.toString("base64") } });
    else if ([".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(ext)) {
      // same slicing as intake.mjs: tall screenshots become readable parts, never over the API's 8,000 px limit
      for (const p of await imageParts(`${dir}/${m.path}`)) {
        if (++images > MAX_SLICES_TOTAL) break;
        content.push({ type: "text", text: `Image file: ${p.label}` });
        content.push({ type: "image", source: { type: "base64", media_type: p.mediaType, data: p.data } });
      }
    }
    else content.push({ type: "document", title: f, source: { type: "text", media_type: "text/plain", data: buf.toString("utf8") } });
  }
  const pre = fs.existsSync(`${an}/materials_preprocessed.json`) ? read(`${an}/materials_preprocessed.json`) : { materials: [] };
  const Q = cfg.questionnaire;
  const answers = Object.entries(rec.intake.answers)
    .filter(([q]) => !cfg.qualification_questions.includes(q) && !["q12", "q13"].includes(q))
    .map(([q, a]) => `- ${q} ${Q[q]}: ${a.value}  [provenance: ${a.provenance}${a.material_ref ? `, ${a.material_ref}` : ""}]`);
  let text = `COMPANY: ${rec.contact.company}
FOUNDER: ${rec.contact.name}${rec.contact.role ? `, ${rec.contact.role}` : ""} · country ${rec.contact.country || "unknown"} · language ${rec.contact.language || "en"}
EVIDENCE CUTOFF: ${now.slice(0, 10)}
${rec.intake.preliminary ? "MATERIAL IS THIN: produce a preliminary assessment.\n" : ""}
QUESTIONNAIRE ANSWERS (with provenance):
${answers.join("\n")}

LINKS: ${rec.intake.links.join(", ") || "none"}

MATERIAL NOTES (context from pre-processing, not conclusions):
${pre.materials.map((m) => `- ${m.file} (${m.kind}): ${m.summary}\n  Watch-outs: ${m.watch_outs.join(" | ") || "none"}`).join("\n") || "none"}`;
  if (run === 2) {
    const t = fs.readFileSync(`${dir}/interview/transcript.md`, "utf8");
    const s = fs.existsSync(`${dir}/interview/founder_summary.md`) ? fs.readFileSync(`${dir}/interview/founder_summary.md`, "utf8") : "";
    const w = fs.existsSync(`${dir}/interview/weakness_map.json`) ? fs.readFileSync(`${dir}/interview/weakness_map.json`, "utf8") : "";
    const prev = fs.readFileSync(`${an}/v75_run_1.md`, "utf8");
    text += `

RUN 2: NEW EVIDENCE FROM THE FOUNDER INTERVIEW (new evidence cutoff ${now.slice(0, 10)}).
Rules: interview answers move items from UNKNOWN to CLAIMED (origin FOUNDER), or FOUNDER-RECORD if a document was shown; never to SUPPORTED on the founder's word alone. Update E2 founder dimensions from observed behaviour, each with a quoted turn.

PREVIOUS ASSESSMENT (run 1):
${prev}

INTERVIEW TRANSCRIPT:
${t}

FOUNDER-CONFIRMED SUMMARY:
${s}

INTERVIEWER'S WEAKNESS MAP (internal):
${w}`;
  }
  if (extraNote) text += `\n\n${extraNote}`;
  content.push({ type: "text", text });
  return content;
}

// ---------- 3. run (with one contract retry) ----------
// A report title is a heading or a plain line, never a bullet (the live preamble lists both outputs as bullets).
const titleRe = new RegExp(`^(?:#{1,3}\\s+)?(?![*\\-•]\\s).*(${cfg.v75.founder_report_title_pattern}).*$`, "im");
const internalRe = /^(?:#{1,3}\s+)?(?![*\-•]\s).*(Internal Strategic Assessment|Internal Executive Decision Brief).*$/im;
function split(out) {
  // V7.5 writes both reports in one run (OUTPUT 1 founder, OUTPUT 2 internal), in either order.
  const f = out.match(titleRe), i = out.match(internalRe);
  if (f && i && f.index < i.index) return { founder: out.slice(f.index, i.index).trim(), internal: out.slice(i.index).trim() };
  if (f && i) return { internal: out.slice(i.index, f.index).trim(), founder: out.slice(f.index).trim() };
  return { internal: out.trim(), founder: null };
}

let out, parts, x, attempt = 0, err = "";
while (true) {
  attempt++;
  if (fromFile) out = fs.readFileSync(fromFile, "utf8");
  else {
    console.error(`V7.5 run ${run}, attempt ${attempt}…`);
    const r = await researchCall({
      system: v75Prompt,
      user: await buildUser(err ? `YOUR PREVIOUS OUTPUT FAILED THE OUTPUT CONTRACT: ${err}. Produce the complete output with every required section.` : ""),
      maxSearches: cfg.v75.max_searches, maxFetches: cfg.v75.max_fetches, effort: "high", maxTokens: cfg.v75.max_output_tokens,
    });
    out = r.text;
    fs.writeFileSync(`${an}/v75_run_${run}_sources_retrieved.json`, JSON.stringify({ queries: r.queries, retrieved: [...r.retrieved] }, null, 2));
  }
  fs.writeFileSync(`${an}/v75_run_${run}_raw.md`, out);
  parts = split(out);
  try { x = extract(parts.internal); break; }
  catch (e) {
    if (!(e instanceof ContractError)) throw e;
    err = e.message;
    console.error(`CONTRACT FAIL (attempt ${attempt}): ${err}`);
    if (fromFile || attempt >= 2) { rec.log.push({ at: now, event: `V7.5 run ${run} contract failed: ${err}`, by: "run_v75.mjs" }); fs.writeFileSync(`${dir}/founder_record.json`, JSON.stringify(rec, null, 2)); console.error("Alert ULC with the missing sections. Never hand-write a missing section."); process.exit(2); }
  }
}
fs.writeFileSync(`${an}/v75_run_${run}.md`, parts.internal + "\n");
rec.artifacts[`v75_run_${run}`] = `analysis/v75_run_${run}.md`;
console.log(`CONTRACT OK: ${x.meta.company}, ${x.meta.methodology}, cutoff ${x.meta.evidence_cutoff}`);

// ---------- 4. founder report gate (run 1) ----------
let exitCode = 0;
if (run === 1) {
  if (!parts.founder) {
    console.error("No founder-facing report found in the output (title pattern in config/flow_a.json → v75.founder_report_title_pattern). Internal report saved; founder report needs a ULC partner.");
    exitCode = 4;
  } else {
    fs.writeFileSync(`${an}/v75_founder_report_raw.md`, parts.founder + "\n");
    const hits = sectionELeaks(parts.founder);
    if (hits.length) {
      console.error(`FOUNDER REPORT BLOCKED (section-E content): ${JSON.stringify(hits)}. A ULC partner must review before delivery.`);
      fs.rmSync(`${an}/founder_report.md`, { force: true });
      exitCode = 4;
    } else {
      fs.writeFileSync(`${an}/founder_report.md`, parts.founder + "\n");
      rec.artifacts.founder_report = "analysis/founder_report.md";
      console.log("Founder report: section-E gate CLEAN → analysis/founder_report.md");
    }
  }
  rec.free_assessment.last_run_at = now;
  rec.stage = "assessed";

  // ---------- 5. interview brief ----------
  if (!flag("--no-brief")) {
    const goal = rec.intake.answers.q4?.value || "";
    const a = ["scripts/v75_to_interview_brief.mjs", `${an}/v75_run_1.md`, "--goal", goal, "--language", rec.contact.language || "en", "--out", `${an}/interview_brief.json`];
    if (parts.founder) a.push("--founder-report", `${an}/v75_founder_report_raw.md`);
    const r = spawnSync("node", a, { stdio: "inherit" });
    if (r.status === 0) {
      rec.artifacts.interview_brief = "analysis/interview_brief.json";
      const c = spawnSync("node", ["scripts/check_founder_facing.mjs", `${an}/interview_brief.json`], { stdio: "inherit" });
      if (c.status !== 0) exitCode = 4;
    } else { console.error(`interview brief failed (exit ${r.status})`); exitCode ||= r.status; }
  }
} else rec.stage = "reassessed";

rec.log.push({ at: now, event: `V7.5 run ${run} done${fromFile ? " (from file)" : ""}; exit ${exitCode}`, by: "run_v75.mjs" });
rec.updated_at = now;
fs.writeFileSync(`${dir}/founder_record.json`, JSON.stringify(rec, null, 2));
process.exit(exitCode);
