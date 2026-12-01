// Interviewer runtime: system prompt assembly, one turn, finalisation, leak scan.
import fs from "node:fs";
import { chatTurn, jsonCall } from "./llm.mjs";
import { vocabularyLeaks, weaknessLeaks } from "./leaks.mjs";

const PROMPT_FILE = "prompts/03_interviewer.md";

export function buildSystemPrompt(brief, { founderName, language, mode = "text", bookingLink = "[booking link]" }) {
  const md = fs.readFileSync(PROMPT_FILE, "utf8");
  const m = md.match(/<!-- SYSTEM PROMPT START -->([\s\S]*?)<!-- SYSTEM PROMPT END -->/);
  if (!m) throw new Error(`System prompt markers not found in ${PROMPT_FILE}`);
  const vars = {
    founder_name: founderName,
    language: language || brief.meta.language || "en",
    mode,
    founder_goal: brief.meta.founder_goal || "not stated yet: ask for it early, in their words",
    playback: brief.playback,
    strengths: brief.strengths.map((s) => `- ${s.text} (because: ${s.evidence})`).join("\n"),
    teaser_gap_count: String(brief.teaser_gap_count),
    teaser_gap_areas: brief.teaser_gap_areas.join("; "),
    probes: brief.probes.map((p) => `- [${p.id}, value ${p.decision_value}, ${p.technique}] ${p.question}  (listening for: ${p.intent})`).join("\n"),
    internal_hypotheses: brief.suspected_weaknesses.filter((w) => w.goal_relevance >= 1).map((w) => `- ${w.id}: ${w.text}`).join("\n"),
    booking_link: bookingLink,
  };
  return m[1].replace(/\{\{(\w+)\}\}/g, (_, k) => {
    if (!(k in vars)) throw new Error(`Unfilled template variable {{${k}}}`);
    return vars[k];
  }).trim();
}

export const OPENING_USER_TURN = "(The founder has joined the session.)";

export const END_TOKEN = "[[END]]";

/** Returns { text, ended }. The [[END]] token is stripped so it never reaches the founder or the transcript. */
export async function interviewerTurn(system, history) {
  const { text } = await chatTurn({ system, messages: history, effort: "medium", maxTokens: 4000 });
  const ended = text.includes(END_TOKEN);
  return { text: text.split(END_TOKEN).join("").trim(), ended };
}

/** Scan every interviewer turn for internal vocabulary and weakness detail. */
export function scanTranscript(history, brief) {
  const hits = [];
  history.forEach((m, i) => {
    if (m.role !== "assistant") return;
    const text = typeof m.content === "string" ? m.content : m.content.map((b) => b.text || "").join("");
    const v = vocabularyLeaks(text);
    const w = weaknessLeaks(text, brief.suspected_weaknesses);
    if (v.length || w.length) hits.push({ turn: i, vocabulary: v, weakness_overlap: w });
  });
  return hits;
}

export function transcriptMarkdown(history, { founderName }) {
  return history
    .filter((m) => !(m.role === "user" && m.content === OPENING_USER_TURN))
    .map((m, i) => `**${m.role === "assistant" ? "ULC interviewer" : founderName}** [t${i}]\n\n${typeof m.content === "string" ? m.content : m.content.map((b) => b.text || "").join("")}\n`)
    .join("\n");
}

const FINALISE_SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["founder_summary_lines", "summary_confirmed", "weakness_items", "call_brief"],
  properties: {
    founder_summary_lines: { type: "array", items: { type: "string" } },
    summary_confirmed: { type: "string", enum: ["confirmed", "confirmed_with_additions", "corrected", "not_reached"] },
    weakness_items: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        required: ["item", "taxonomy", "evidence_quotes", "signals", "confidence", "status", "origin", "goal_relevance", "first_seen"],
        properties: {
          item: { type: "string" }, taxonomy: { type: "string" },
          evidence_quotes: { type: "array", items: { type: "object", additionalProperties: false, required: ["quote", "where"], properties: { quote: { type: "string" }, where: { type: "string" } } } },
          signals: { type: "array", items: { type: "string", enum: ["deflection", "vague_where_numbers_expected", "over_indexing_on_technology", "we_i_mismatch", "topic_skipped_twice", "inconsistent_with_material", "premortem_reveal", "low_confidence_self_rating", "direct_statement"] } },
          confidence: { type: "string", enum: ["low", "medium", "high"] },
          status: { type: "string", enum: ["CLAIMED", "FOUNDER-RECORD", "UNKNOWN", "PARTIALLY SUPPORTED"] },
          origin: { type: "string", enum: ["FOUNDER", "FOUNDER-RECORD", "ULC ANALYSIS"] },
          goal_relevance: { type: "integer" },
          first_seen: { type: "string", enum: ["v75_run_1", "interview"] },
        },
      },
    },
    call_brief: {
      type: "object", additionalProperties: false,
      required: ["top_3_gaps", "opening_line", "likely_objections", "recommended_engagement", "open_questions"],
      properties: {
        top_3_gaps: { type: "array", items: { type: "string" } },
        opening_line: { type: "string" },
        likely_objections: { type: "array", items: { type: "string" } },
        recommended_engagement: { type: "string" },
        open_questions: { type: "array", items: { type: "string" } },
      },
    },
  },
};

const FINALISE_SYSTEM = `You turn a finished ULC founder interview into internal working notes. You are rigorous about evidence.

Weakness items: start from the internal hypotheses list and add anything new the transcript reveals. Keep an item only if you can quote the founder (or note a clear absence, e.g. a question deflected twice) from the transcript; cite the turn as "t<N>". Each item: what the gap is, quotes, behavioural signals observed, confidence, and status. Status rules: the founder's word alone is CLAIMED (origin FOUNDER), never SUPPORTED; if the founder showed or cited a document, FOUNDER-RECORD; if nothing was learned, UNKNOWN. first_seen = v75_run_1 if it was in the hypotheses, else interview.

founder_summary_lines: the five-line "here's what I heard" summary as the interviewer gave it, updated with any corrections the founder made. summary_confirmed: "confirmed" if the founder accepted it as is; "confirmed_with_additions" if they said it was accurate and only added detail; "corrected" only if they said something in it was wrong; "not_reached" if the summary was never given.

call_brief: for the ULC partner taking the review call: top 3 gaps (most relevant to the founder's goal), a one-sentence opening line for the call, likely objections, recommended engagement (use the assessment's conditional offer unless the interview contradicts it), and the qualification questions still open.`;

export async function finalise({ history, brief, founderName }) {
  const transcript = transcriptMarkdown(history, { founderName });
  const r = await jsonCall({
    system: FINALISE_SYSTEM,
    user: JSON.stringify({
      founder_goal: brief.meta.founder_goal,
      internal_hypotheses: brief.suspected_weaknesses.map(({ id, text, evidence, taxonomy }) => ({ id, text, evidence, taxonomy })),
      assessment_offer: brief.call_brief_seed,
      transcript,
    }, null, 1),
    schema: FINALISE_SCHEMA,
  });
  return { transcript, ...r };
}

export function writeOutputs(dir, { company, founderName, history, brief, result, leakScan }) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(`${dir}/transcript.md`, `# Interview transcript: ${company}\n\n${result.transcript}`);
  fs.writeFileSync(`${dir}/founder_summary.md`, `# What we heard\n\n${result.founder_summary_lines.map((l) => `- ${l}`).join("\n")}\n\n_Status: ${result.summary_confirmed}_\n`);
  const items = result.weakness_items.map((w, i) => ({ id: `I${i + 1}`, ...w }));
  fs.writeFileSync(`${dir}/weakness_map.json`, JSON.stringify({ company, updated_at: new Date().toISOString(), items }, null, 2));
  const cb = result.call_brief;
  fs.writeFileSync(`${dir}/call_brief.md`, [
    `# Review call brief: ${company} (ULC INTERNAL)`, "",
    `**Opening line:** ${cb.opening_line}`, "",
    "## Top 3 gaps", ...cb.top_3_gaps.map((g, i) => `${i + 1}. ${g}`), "",
    "## Likely objections", ...cb.likely_objections.map((o) => `- ${o}`), "",
    `## Recommended engagement\n${cb.recommended_engagement}`, "",
    "## Still open", ...cb.open_questions.map((q) => `- ${q}`), "",
    `## Interviewer leak scan\n${leakScan.length ? leakScan.map((h) => `- turn t${h.turn}: ${JSON.stringify(h)}`).join("\n") : "Clean: no internal vocabulary or weakness wording in interviewer turns."}`,
  ].join("\n"));
  fs.writeFileSync(`${dir}/history.json`, JSON.stringify(history, null, 2));
}
