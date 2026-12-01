// Founder-facing leak checks: internal vocabulary, section codes, and weakness detail.
// Used by the adapter, the interviewer post-processor and (later) audit_pack.mjs.

// Case-sensitive: status words are only internal when written in capitals.
const CASE_SENSITIVE = [
  "QUALIFY FURTHER", "SUPPORTED", "PARTIALLY SUPPORTED", "UNVERIFIED", "UNKNOWN", "CLAIMED",
  "HYPOTHESIS ONLY", "HYPOTHESIS", "INCONCLUSIVE", "ADVANCE", "REFINE", "CHANGE DIRECTION",
  "CUSTOMER-SUPPORTED", "COMMERCIALLY VALIDATED", "CONTRADICTED", "ASSUMED", "FOUNDER-CONFIRMED", "ULC-RECONSTRUCTED",
  "EXTERNALLY SUPPORTED", "QUALIFIED ICP", "NOT ICP", "NOT QUALIFIED", "PARTIALLY QUALIFIED", "QUALIFIED",
  "PROBLEM SIGNALS", "PROBLEM VALIDATED", "SOLUTION VALIDATION", "EARLY COMMERCIAL PULL", "ESTABLISHED PMF",
  "GREEN", "YELLOW", "RED", "NOT ASSESSED", "FOUNDER-RECORD", "ULC ANALYSIS",
];

const CASE_INSENSITIVE = [
  /\bhypothesis\s*0?\d+\b/i,
  /\bcustomer orientation\b/i,
  /\bcommercial mindset\b/i,
  /\bcoachab\w*/i,
  /\bfollow-through and execution\b/i,
  /\bfounder-market fit and access\b/i,
  /\bcommitment and capacity\b/i,
  /\bintegrity and transparency\b/i,
  /\bengagement (decision|disposition|readiness)\b/i,
  /\bfounder evaluation\b/i,
  /\binternal (report|assessment)\b/i,
  /\bweakness map\b/i,
  /\bqualification script\b/i,
  /\bevidence (stage|status|cutoff)\b/i,
  /\b(?:section|see)\s+[A-E][1-8]\b/i,
  /(?<![\w-])[A-E][1-8](?:#\d+)?(?![\w-])/,
];

export function vocabularyLeaks(text) {
  const hits = [];
  for (const term of CASE_SENSITIVE) {
    const re = new RegExp(`(?<![A-Za-z-])${term.replace(/[-]/g, "\\-")}(?![A-Za-z-])`);
    if (re.test(text)) hits.push(term);
  }
  for (const re of CASE_INSENSITIVE) {
    const m = text.match(re);
    if (m) hits.push(m[0]);
  }
  return [...new Set(hits)];
}

const shingles = (s, n = 6) => {
  const w = s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  const out = new Set();
  for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(" "));
  return out;
};

/** Any 6-word run shared with an internal weakness's evidence text counts as a leak. */
export function weaknessLeaks(text, weaknesses) {
  const T = shingles(text);
  const hits = [];
  for (const w of weaknesses) {
    for (const s of shingles(`${w.text} ${w.evidence}`)) if (T.has(s)) { hits.push({ id: w.id, shingle: s }); break; }
  }
  return hits;
}

// V7.5 founder report delivered as produced (D1, 16 Nov 2026): status words and ratings are intended there.
// Only section-E (strictly internal) content and ULC commercial terms are blocked.
const SECTION_E = [
  /QUALIFY FURTHER/,
  /\bengagement (decision|disposition|readiness)\b/i,
  /\bfounder evaluation\b/i,
  /\b(customer orientation|commercial mindset|coachab\w*|follow-through and execution|founder-market fit and access|commitment and capacity|integrity and transparency)\b/i,
  /\bqualification script\b/i,
  /\bULC (opportunity attractiveness|value creation)\b/i,
  /\b(Validation Sprint|retainer|fractional)\b/i,
  /\bSTRICTLY (CONFIDENTIAL|INTERNAL)\b/i,
  /\bInternal (Strategic )?Assessment\b/i,
  /\bULC(['’]s)? (fees?|price|pricing|proposal|quote)\b/i,
];

export function sectionELeaks(text) {
  return SECTION_E.map((re) => (text.match(re) || [])[0]).filter(Boolean);
}

/** Check every founder-facing field of an interview brief. */
export function checkBrief(brief) {
  const fields = {
    playback: brief.playback,
    ...Object.fromEntries(brief.strengths.map((s, i) => [`strengths[${i}].text`, s.text])),
    ...Object.fromEntries(brief.probes.map((p, i) => [`probes[${i}].question`, p.question])),
    ...Object.fromEntries(brief.teaser_gap_areas.map((g, i) => [`teaser_gap_areas[${i}]`, g])),
  };
  const problems = [];
  for (const [field, text] of Object.entries(fields)) {
    if (!text) continue;
    const v = vocabularyLeaks(text);
    if (v.length) problems.push({ field, kind: "internal_vocabulary", hits: v });
    if (!field.startsWith("probes")) {
      const w = weaknessLeaks(text, brief.suspected_weaknesses || []);
      if (w.length) problems.push({ field, kind: "weakness_detail", hits: w });
    }
  }
  return problems;
}
