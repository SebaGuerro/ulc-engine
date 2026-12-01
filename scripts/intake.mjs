#!/usr/bin/env node
// Agent 01 (Intake Router) + Agent 02 step 1 (material pre-processing) for one founder.
//
//   node scripts/intake.mjs --slug acme --name "Jane Doe" --email jane@acme.io --company Acme --country DE \
//        [--role CEO] [--language en] [--source website|linkedin|instagram|email|referral|other] [--referrer "Filip"] \
//        [--materials <dir>] [--links url1,url2] [--answers answers.json] [--voice-consent yes|no] [--synthetic] [--no-llm]
//
// First run: copies materials into clients/<slug>/inputs/ (untouched), reads them with Claude, pre-fills the
// Step 1 questionnaire (every pre-fill cites a file + page/slide), writes watch-outs for V7.5, and drafts the
// founder message (confirm pre-fills, ask only what is missing).
// Re-run with --answers (founder's replies, {"q4": "...", ...}): merges them with provenance
// asked / prefilled_confirmed / prefilled_corrected. No LLM call unless new materials are given.
//
// Output: clients/<slug>/founder_record.json, analysis/materials_preprocessed.json, intake/founder_message.json, intake/gaps.json
// Exit 0 ready for V7.5 (Q4 answered) · 3 waiting on founder answers · 6 blocked (privacy / usage limit / duplicate)

import fs from "node:fs";
import path from "node:path";
import { loadEnv, jsonCall } from "./lib/llm.mjs";
import { imageParts, MAX_SLICES_TOTAL } from "./lib/images.mjs";

const args = process.argv.slice(2);
const opt = (n, d = null) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const flag = (n) => args.includes(n);
const slug = opt("--slug");
if (!slug || !/^[a-z0-9-]+$/.test(slug)) { console.error("usage: intake.mjs --slug <a-z0-9-> --name .. --email .. --company .. [options]; see header"); process.exit(1); }
loadEnv();

const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const cfg = read("config/flow_a.json");
const mixes = read("config/mixes.json");
const tracks = read("config/tracks.json");
const dir = `clients/${slug}`;
const recPath = `${dir}/founder_record.json`;
const now = new Date().toISOString();
const synthetic = flag("--synthetic");
const block = (msg) => { console.error(`BLOCKED: ${msg}`); process.exit(6); };

// ---------- 1. privacy gate ----------
if (!synthetic && !(cfg.privacy_notice.approved_by_legal && cfg.privacy_notice.version)) {
  block("Flow A is closed for real founders until the rewritten privacy notice is approved (config/flow_a.json → privacy_notice). Use --synthetic for test founders.");
}

// ---------- 2. load or create the record ----------
let rec = fs.existsSync(recPath) ? read(recPath) : null;
const email = (opt("--email") || rec?.contact.email || "").trim().toLowerCase();
if (!rec) {
  for (const k of ["--name", "--email", "--company"]) if (!opt(k)) { console.error(`missing ${k} for a new founder`); process.exit(1); }
}

// dedupe on email across all clients (one record per person)
for (const other of fs.existsSync("clients") ? fs.readdirSync("clients") : []) {
  const p = `clients/${other}/founder_record.json`;
  if (other === slug || !fs.existsSync(p)) continue;
  const o = read(p);
  if (o.contact?.email?.toLowerCase() === email) block(`${email} already has a record at clients/${other}. Re-run with --slug ${other}.`);
}

const companyKey = (opt("--company") || rec?.contact.company || "").toLowerCase().replace(/[^a-z0-9]/g, "");
if (!rec) {
  // usage limit: 1 free assessment per company per N days
  const limitMs = mixes.free_assessment_limit.days * 864e5;
  for (const other of fs.existsSync("clients") ? fs.readdirSync("clients") : []) {
    const p = `clients/${other}/founder_record.json`;
    if (!fs.existsSync(p)) continue;
    const fa = read(p).free_assessment;
    if (fa?.company_key === companyKey && fa.last_run_at && Date.now() - Date.parse(fa.last_run_at) < limitMs)
      block(`${opt("--company")} had a free assessment on ${fa.last_run_at.slice(0, 10)} (clients/${other}). Offer the ULC call instead.`);
  }
  rec = {
    slug, created_at: now, updated_at: now, flow: "A",
    synthetic: synthetic || undefined,
    contact: { name: opt("--name"), role: opt("--role") || "", email, company: opt("--company"), country: (opt("--country") || "").toUpperCase(), language: opt("--language") || "", handles: {} },
    source_channel: opt("--source", "website"), referrer: opt("--referrer"),
    consent: {
      privacy_notice_version: synthetic ? "synthetic-test" : cfg.privacy_notice.version,
      accepted_at: now, ai_disclosure_shown: true, confidential_materials_ok: true,
      voice_recording: opt("--voice-consent") ? opt("--voice-consent") === "yes" : null,
    },
    intake: { answers: {}, materials: [], links: [], qualification: {} },
    stage: "intake",
    free_assessment: { company_key: companyKey, last_run_at: null },
    interview: { mode: null, booked_for: null, status: "not_offered" },
    artifacts: {}, regulated_category: null, drive_folder_id: null, hubspot_contact_id: null,
    log: [{ at: now, event: `record created from ${opt("--source", "website")}`, by: "intake.mjs" }],
  };
}
const A = rec.intake.answers;
// Name / email are known from the form
A.q12 ??= { value: [rec.contact.name, rec.contact.role].filter(Boolean).join(", "), provenance: "asked" };
A.q13 ??= { value: rec.contact.email, provenance: "asked" };
if (rec.source_channel && !A.q15) A.q15 = { value: rec.referrer ? `${rec.source_channel} (${rec.referrer})` : rec.source_channel, provenance: "asked" };

// ---------- 3. materials ----------
fs.mkdirSync(`${dir}/inputs`, { recursive: true });
fs.mkdirSync(`${dir}/analysis`, { recursive: true });
fs.mkdirSync(`${dir}/intake`, { recursive: true });
const newFiles = [];
const matDir = opt("--materials");
if (matDir) {
  for (const f of fs.readdirSync(matDir).filter((f) => !f.startsWith(".")).sort()) {
    const dest = `${dir}/inputs/${f}`;
    if (rec.intake.materials.some((m) => m.path === `inputs/${f}`)) continue;
    fs.copyFileSync(path.join(matDir, f), dest);
    const ext = path.extname(f).toLowerCase();
    const state = cfg.readable_material.includes(ext) ? "readable" : cfg.ask_for_pdf.includes(ext) ? "ask_for_pdf" : "unsupported";
    rec.intake.materials.push({ path: `inputs/${f}`, kind: "other", received_at: now, state });
    if (state === "readable") newFiles.push(f);
  }
}
for (const u of (opt("--links") || "").split(",").map((s) => s.trim()).filter(Boolean)) {
  if (!rec.intake.links.includes(u)) rec.intake.links.push(u);
  A.q3 ??= { value: u, provenance: "asked" };
}

// ---------- 4. read materials with Claude (only when there is something new) ----------
const Q = cfg.questionnaire;
const SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["language", "preliminary", "regulated_category", "one_liner", "materials", "prefill", "message_to_founder"],
  properties: {
    language: { type: "string", description: "BCP-47 of the founder's own writing; 'en' if unclear" },
    preliminary: { type: "boolean", description: "true when the material is too thin for a full assessment (napkin idea, one photo)" },
    regulated_category: { type: "string", description: `one of ${tracks.regulated_categories.join(", ")}, or "" if none` },
    one_liner: { type: "string" },
    materials: { type: "array", items: { type: "object", additionalProperties: false, required: ["file", "kind", "summary", "claims", "watch_outs"], properties: {
      file: { type: "string" },
      kind: { enum: ["pitch_deck", "whitepaper", "strategy_doc", "napkin_photo", "one_pager", "demo", "other"] },
      summary: { type: "string" },
      claims: { type: "array", items: { type: "object", additionalProperties: false, required: ["text", "ref", "evidence_in_material"], properties: { text: { type: "string" }, ref: { type: "string", description: "page/slide" }, evidence_in_material: { type: "boolean", description: "true only if the material itself shows evidence (data, named customer, document), not just an assertion" } } } },
      watch_outs: { type: "array", items: { type: "string" } },
    } } },
    prefill: { type: "array", items: { type: "object", additionalProperties: false, required: ["q", "value", "material_ref"], properties: { q: { type: "string", description: "q1..q15" }, value: { type: "string" }, material_ref: { type: "string", description: "file name + page/slide" } } } },
    message_to_founder: { type: "string" },
  },
};

const intakePrompt = fs.readFileSync("prompts/01_intake_router.md", "utf8");
const analystPrompt = fs.readFileSync("prompts/02_material_analyst.md", "utf8");
const step1 = analystPrompt.slice(analystPrompt.indexOf("1. **Pre-process"), analystPrompt.indexOf("2. **Run V7.5**"));
const SYSTEM = `${intakePrompt}

---
MATERIAL PRE-PROCESSING (Agent 02, step 1). Attach watch-outs V7.5 will see as context, not conclusions:
${step1}

OUTPUT RULES FOR THIS CALL
- Pre-fill a question ONLY when a material answers it; material_ref must name the file and page/slide. Never pre-fill q10, q11, q14 (qualification) or q12, q13 (contact) from material.
- Claims: copy what the material asserts. evidence_in_material = true only if the material itself shows the evidence.
- message_to_founder: in the founder's language, plain and warm, no internal vocabulary (no "hypothesis", "UNKNOWN", "qualify", "weakness"). Structure: one line thanking them; "Here's what we took from your material. Correct anything that's off." with the pre-filled answers as a short list; then ONLY the questions still open (neither answered by the founder nor pre-filled by you), Q4 first; then one line offering the follow-up interview (text or voice, now or booked) with the placeholders {{start_now}} and {{book}}. Never ask budget-related questions as a condition for the assessment.
- If a file was unreadable, say so politely in the message and ask for a PDF.`;

let pre = fs.existsSync(`${dir}/analysis/materials_preprocessed.json`) ? read(`${dir}/analysis/materials_preprocessed.json`) : null;
let message = null;
const askPdf = rec.intake.materials.filter((m) => m.state === "ask_for_pdf").map((m) => path.basename(m.path));
const needCall = !flag("--no-llm") && (newFiles.length > 0 || !pre);

if (needCall) {
  const content = [];
  let imageCount = 0;
  const skippedImages = new Set();
  for (const f of rec.intake.materials.filter((m) => m.state === "readable").map((m) => path.basename(m.path))) {
    const buf = fs.readFileSync(`${dir}/inputs/${f}`);
    const ext = path.extname(f).toLowerCase();
    if (ext === ".pdf") content.push({ type: "document", title: f, source: { type: "base64", media_type: "application/pdf", data: buf.toString("base64") } });
    else if ([".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(ext)) {
      for (const p of await imageParts(`${dir}/inputs/${f}`)) {
        if (++imageCount > MAX_SLICES_TOTAL) { skippedImages.add(f); continue; }
        content.push({ type: "text", text: `Image file: ${p.label}` });
        content.push({ type: "image", source: { type: "base64", media_type: p.mediaType, data: p.data } });
      }
    } else content.push({ type: "document", title: f, source: { type: "text", media_type: "text/plain", data: buf.toString("utf8") } });
  }
  const answered = Object.entries(A).filter(([, a]) => a.provenance !== "prefilled_from_material").map(([q, a]) => `${q}: ${a.value}`);
  content.push({ type: "text", text: `FOUNDER: ${rec.contact.name} (${rec.contact.role || "role unknown"}), ${rec.contact.company}, country ${rec.contact.country || "?"}. Came in via ${rec.source_channel}.
LINKS GIVEN: ${rec.intake.links.join(", ") || "none"}
FILES WE COULD NOT READ (ask for a PDF): ${askPdf.join(", ") || "none"}${skippedImages.size ? `
IMAGES NOT SHOWN (too many image pages in one go; ask for these as one PDF): ${[...skippedImages].join(", ")}` : ""}
QUESTIONNAIRE:
${Object.entries(Q).map(([q, t]) => `${q}. ${t}`).join("\n")}
ALREADY ANSWERED BY THE FOUNDER:
${answered.join("\n") || "none"}
${rec.contact.language ? `Founder language: ${rec.contact.language}.` : ""}
Read every material above and return the JSON.` });
  pre = await jsonCall({ system: SYSTEM, user: content, schema: SCHEMA, effort: "high", maxTokens: 24000 });

  // deterministic guards on the model output
  const files = new Set(rec.intake.materials.map((m) => path.basename(m.path)));
  const never = new Set(["q10", "q11", "q12", "q13", "q14"]);
  const dropped = [];
  pre.prefill = pre.prefill.filter((p) => {
    const ok = Q[p.q] && !never.has(p.q) && [...files].some((f) => p.material_ref.includes(f));
    if (!ok) dropped.push(p);
    return ok;
  });
  pre.dropped_prefill = dropped;
  for (const m of pre.materials) {
    const rm = rec.intake.materials.find((x) => path.basename(x.path) === m.file);
    if (rm) rm.kind = m.kind;
  }
  for (const p of pre.prefill) if (!A[p.q]) A[p.q] = { value: p.value, provenance: "prefilled_from_material", material_ref: p.material_ref };
  rec.contact.language ||= pre.language;
  rec.regulated_category = pre.regulated_category || null;
  rec.intake.preliminary = pre.preliminary;
  rec.intake.one_liner = pre.one_liner;
  message = pre.message_to_founder;
  fs.writeFileSync(`${dir}/analysis/materials_preprocessed.json`, JSON.stringify({ ...pre, built_at: now }, null, 2));
  rec.log.push({ at: now, event: `read ${files.size} material(s); pre-filled ${pre.prefill.length} answer(s)${dropped.length ? `; dropped ${dropped.length} unsupported pre-fill(s)` : ""}`, by: "intake.mjs" });
}

// ---------- 5. founder replies ----------
if (opt("--answers")) {
  const replies = read(opt("--answers"));
  for (const [q, v] of Object.entries(replies)) {
    if (!Q[q]) { console.error(`ignoring unknown question ${q}`); continue; }
    const prev = A[q];
    if (prev?.provenance === "prefilled_from_material") {
      const same = String(v).trim() === "" || String(v).trim().toLowerCase() === "ok" || String(v).trim() === String(prev.value).trim().slice(0, 4000);
      A[q] = same ? { ...prev, provenance: "prefilled_confirmed" } : { value: v, provenance: "prefilled_corrected", material_ref: prev.material_ref };
    } else A[q] = { value: v, provenance: "asked" };
  }
  rec.log.push({ at: now, event: `founder answered ${Object.keys(replies).join(", ")}`, by: "intake.mjs" });
}
for (const q of cfg.qualification_questions) if (A[q]) rec.intake.qualification[q] = A[q].value;

// ---------- 6. gaps + readiness ----------
const open = Object.keys(Q).filter((q) => !A[q] || String(A[q].value).trim() === "");
const unconfirmed = Object.entries(A).filter(([, a]) => a.provenance === "prefilled_from_material").map(([q]) => q);
// Q4 (goal) must come from the founder: a pre-fill counts only once confirmed or corrected.
const missingMandatory = cfg.mandatory_before_assessment.filter((q) => open.includes(q) || unconfirmed.includes(q));
const ready = missingMandatory.length === 0 && rec.intake.materials.length + rec.intake.links.length > 0;
fs.writeFileSync(`${dir}/intake/gaps.json`, JSON.stringify({ open, unconfirmed_prefills: unconfirmed, missing_mandatory: missingMandatory, ask_for_pdf: askPdf, ready_for_v75: ready }, null, 2));
if (message) fs.writeFileSync(`${dir}/intake/founder_message.json`, JSON.stringify({ channel: rec.source_channel, language: rec.contact.language, message, links: { start_now: "{{start_now}}", book: "{{book}}" }, human_send: ["linkedin", "instagram"].includes(rec.source_channel) }, null, 2));

if (ready && rec.interview.status === "not_offered") rec.interview.status = "offered";
rec.updated_at = now;
fs.writeFileSync(recPath, JSON.stringify(rec, null, 2));

console.log(JSON.stringify({ record: recPath, language: rec.contact.language, regulated_category: rec.regulated_category, materials: rec.intake.materials.map((m) => `${path.basename(m.path)} (${m.kind}, ${m.state})`), prefilled: Object.entries(A).filter(([, a]) => a.provenance.startsWith("prefilled")).map(([q, a]) => `${q} ${a.provenance}`), open, ready_for_v75: ready }, null, 2));
process.exit(ready ? 0 : 3);
