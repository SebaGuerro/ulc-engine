// Bridge to the ULC Engine app: turns a client's engine files into app documents and publishes them.
// Only finished outputs go up. Raw model outputs, research logs, the V7.5 prompt and source materials never do.
// Visibility: "founder" only for the founder report and the founder interview summary (still unreleased until a
// partner releases them in the app); everything else is "internal" (ULC partners and team).
import fs from "node:fs";

export const appUrl = () => (process.env.APP_URL || "https://ulc-engine-preview.vercel.app").replace(/\/$/, "");
const token = () => {
  const t = process.env.ENGINE_TOKEN;
  if (!t) throw new Error("ENGINE_TOKEN missing in .env (run scripts/set_engine_token.sh)");
  return t;
};

export async function api(method, path, body) {
  const r = await fetch(`${appUrl()}${path}`, {
    method, headers: { authorization: `Bearer ${token()}`, ...(body !== undefined && { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (r.status === 204) return null;
  if (!r.ok) throw new Error(`${method} ${path}: HTTP ${r.status} ${(await r.text()).slice(0, 300)}`);
  return (r.headers.get("content-type") || "").includes("json") ? r.json() : r;
}

const readJ = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const has = (p) => fs.existsSync(p);
const QUESTIONS = () => readJ("config/flow_a.json").questionnaire;

// ---------- JSON → readable Markdown ----------
export function briefMd(b) {
  const L = [`# Interview brief: ${b.meta?.company ?? ""}`, "", `Methodology ${b.meta?.methodology ?? "V7.5"} · evidence cutoff ${b.meta?.evidence_cutoff ?? "—"}`, ""];
  if (b.meta?.founder_goal) L.push(`**Founder's goal:** ${b.meta.founder_goal}`, "");
  L.push("## Part 1: what the interviewer says to the founder", "", "### Playback", "", b.playback || "—", "");
  L.push("### Strengths to acknowledge", "", ...(b.strengths?.length ? b.strengths.map((s) => `- ${s.text}${s.source_section ? ` *(${s.source_section})*` : ""}`) : ["- None found strong enough to name."]), "");
  L.push("### Questions (in order)", "");
  for (const p of b.probes || []) L.push(`${p.id}. **${p.question}**`, `   *Why:* ${p.intent}${p.weakness_ids?.length ? ` · covers ${p.weakness_ids.join(", ")}` : ""}${p.technique ? ` · ${p.technique}` : ""}`, "");
  if (b.teaser_gap_areas?.length) L.push("### Areas teased in the founder report", "", ...b.teaser_gap_areas.map((t) => `- ${t}`), "");
  L.push("## Part 2: interviewer only (never shown to the founder)", "", "### Suspected weaknesses", "");
  for (const w of b.suspected_weaknesses || []) L.push(`**${w.id}. ${w.text}** *(${w.status}${w.source_section ? `, ${w.source_section}` : ""})*`, "", w.evidence || "", "");
  const s = b.call_brief_seed || {};
  L.push("### Seed for the review-call brief", "");
  if (s.e8_decision) L.push(`- **Engagement decision (E8):** ${s.e8_decision}`);
  if (s.e5_offer) L.push(`- **Offer (E5):** ${s.e5_offer}`);
  if (s.open_e6_questions?.length) L.push("- **Open questions (E6):**", ...s.open_e6_questions.map((q) => `  - ${q}`));
  return L.join("\n");
}

export function intakeMd(rec) {
  const Q = QUESTIONS();
  const PROV = { asked: "asked", prefilled_from_material: "from the material, not yet confirmed", prefilled_confirmed: "from the material, confirmed", prefilled_corrected: "corrected by the founder" };
  const L = [`# Intake answers: ${rec.contact?.company ?? rec.slug}`, "", `Updated ${String(rec.updated_at || "").slice(0, 10)}. Each answer says where it came from.`, "", "| # | Question | Answer | Source |", "|---|---|---|---|"];
  const cell = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\n+/g, " ");
  for (const [id, q] of Object.entries(Q)) {
    const a = rec.intake?.answers?.[id];
    L.push(`| ${id.slice(1)} | ${cell(q)} | ${cell(a?.value ?? "—")} | ${cell(a ? (PROV[a.provenance] ?? a.provenance) + (a.material_ref ? ` (${a.material_ref})` : "") : "open")} |`);
  }
  if (rec.intake?.one_liner) L.push("", `**One-liner:** ${rec.intake.one_liner}`);
  return L.join("\n");
}

export function openQuestions(slug) {
  const Q = QUESTIONS(), dir = `clients/${slug}`;
  if (!has(`${dir}/intake/gaps.json`)) return [];
  const g = readJ(`${dir}/intake/gaps.json`), rec = readJ(`${dir}/founder_record.json`);
  const optional = new Set(readJ("config/flow_a.json").qualification_questions || []);
  const ids = [...new Set([...(g.missing_mandatory || []), ...(g.open || []), ...(g.unconfirmed_prefills || [])])];
  const required = new Set(g.missing_mandatory || []);
  return ids.filter((id) => Q[id]).map((id) => {
    const a = rec.intake?.answers?.[id];
    const pre = g.unconfirmed_prefills?.includes(id);
    return { id, question: Q[id], optional: optional.has(id), required: required.has(id),
      prefill: pre ? String(a?.value ?? "") || null : null, source: pre ? a?.material_ref || null : null };
  });
}

const weaknessMd = (w) => [`# Weakness map: ${w.company ?? ""}`, "", ...(w.items || []).flatMap((i) => [
  `**${i.id}.** ${i.item}${i.taxonomy ? ` *(${i.taxonomy})*` : ""}${i.status ? ` · **${i.status}**` : ""}`,
  ...(i.evidence_quotes || []).map((q) => `> ${q.quote}${q.where ? ` (${q.where})` : ""}`), ""])].join("\n");

// ---------- what a client publishes ----------
export function collectDocuments(slug) {
  const dir = `clients/${slug}`, docs = [];
  const md = (kind, title, path, visibility = "internal") => { if (has(path)) docs.push({ kind, title, visibility, body: fs.readFileSync(path, "utf8"), sourcePath: path }); };
  const gen = (kind, title, path, fn, visibility = "internal") => { if (has(path)) docs.push({ kind, title, visibility, body: fn(readJ(path)), sourcePath: path }); };

  // Flow A: intake, assessment, interview
  gen("intake_answers", "Intake answers", `${dir}/founder_record.json`, intakeMd);
  gen("founder_message", "Founder message (draft to send)", `${dir}/intake/founder_message.json`, (m) => `# Founder message (draft)\n\nChannel: ${m.channel} · language: ${m.language}\n\n${m.message}`);
  if (has(`${dir}/intake/gaps.json`) && has(`${dir}/founder_record.json`)) docs.push({ kind: "open_questions", title: "Open intake questions", visibility: "internal", format: "json", body: JSON.stringify(openQuestions(slug), null, 1), sourcePath: `${dir}/intake/gaps.json` });
  md("founder_report", "Founder report", `${dir}/analysis/founder_report.md`, "founder");
  md("v75_internal", "V7.5 assessment, run 1 (ULC only)", `${dir}/analysis/v75_run_1.md`);
  md("v75_run_2", "V7.5 assessment, run 2 after the interview (ULC only)", `${dir}/analysis/v75_run_2.md`);
  gen("interview_brief", "Interview brief", `${dir}/analysis/interview_brief.json`, briefMd);
  md("transcript", "Interview transcript", `${dir}/interview/transcript.md`);
  md("founder_summary", "Interview summary for the founder", `${dir}/interview/founder_summary.md`, "founder");
  md("call_brief", "Review-call brief (ULC only)", `${dir}/interview/call_brief.md`);
  gen("weakness_map", "Weakness map after the interview", `${dir}/interview/weakness_map.json`, weaknessMd);

  // Market dossier: latest month
  const mk = `${dir}/market`;
  if (has(mk)) {
    const month = fs.readdirSync(mk).filter((m) => /^\d{4}-\d{2}$/.test(m)).sort().at(-1);
    if (month) {
      md("market_summary", `Market dossier ${month}: summary`, `${mk}/${month}/00_summary.md`);
      md("market_delta", `Market dossier ${month}: what changed`, `${mk}/${month}/00_delta.md`);
      for (const f of fs.readdirSync(`${mk}/${month}`).filter((f) => /^0[1-9]_.*\.md$/.test(f)).sort()) {
        const name = f.replace(/^\d\d_/, "").replace(/\.md$/, "").replaceAll("_", " ");
        md("market_section", `Market ${month}: ${f.slice(0, 2)} ${name}`, `${mk}/${month}/${f}`);
      }
    }
  }
  // Campaigns: each month's calendar and bet review
  const cp = `${dir}/campaigns`;
  if (has(cp)) for (const m of fs.readdirSync(cp).filter((m) => /^\d{4}-\d{2}$/.test(m)).sort()) {
    md("campaign_calendar", `Campaign ${m}: calendar and bets`, `${cp}/${m}/calendar.md`);
    md("bet_review", `Campaign ${m}: bet review`, `${cp}/${m}/results/bet_review.md`);
  }
  return docs;
}

export function clientInfo(slug, overrides = {}) {
  const rp = `clients/${slug}/founder_record.json`;
  const rec = has(rp) ? readJ(rp) : null;
  return {
    slug, name: rec?.contact?.company ?? slug, flow: rec ? "A" : "B", country: rec?.contact?.country ?? null,
    synthetic: !!rec?.synthetic, regulatedCategory: rec?.regulated_category ?? null, ...overrides,
  };
}

/** Publish in batches (the app accepts about 4 MB per request). */
export async function publish(client, docs) {
  let added = 0, unchanged = 0, batch = [], size = 0;
  const flush = async () => { const r = await api("POST", "/api/engine/publish", { client, documents: batch }); added += r.added; unchanged += r.unchanged; batch = []; size = 0; };
  for (const d of docs) { if (size + d.body.length > 3_000_000 && batch.length) await flush(); batch.push(d); size += d.body.length; }
  await flush();
  return { added, unchanged };
}
