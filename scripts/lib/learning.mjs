// P6 learning loop: shared helpers for metrics_pull.mjs, bet_review.mjs and plan_month.mjs.
import fs from "node:fs";

export const cfg = () => JSON.parse(fs.readFileSync("config/learning_loop.json", "utf8"));
export const resultsDir = (slug, month) => `clients/${slug}/campaigns/${month}/results`;
export const prevMonth = (m) => { const [y, mo] = m.split("-").map(Number); const d = new Date(Date.UTC(y, mo - 2, 1)); return d.toISOString().slice(0, 7); };

/** Planned pieces of a month, with the attributes results are grouped by. */
export function loadPieces(slug, month) {
  const dir = `clients/${slug}/campaigns/${month}`;
  const plan = JSON.parse(fs.readFileSync(`${dir}/plan.json`, "utf8"));
  const weekType = Object.fromEntries((plan.weeks || []).map((w) => [w.week, w.sparkline]));
  const ctaRe = Object.entries(cfg().cta_types).map(([k, re]) => [k, new RegExp(re, "i")]);
  const pieces = fs.readdirSync(`${dir}/briefs`).filter((f) => f.endsWith(".json")).sort().map((f) => {
    const b = JSON.parse(fs.readFileSync(`${dir}/briefs/${f}`, "utf8"));
    const cta_types = ctaRe.filter(([, re]) => re.test(b.cta || "")).map(([k]) => k);
    return { piece: b.slot_key, date: b.date, channel: b.channel, week: b.week, week_type: weekType[b.week] || "unknown",
      persona: b.persona, bet_id: b.bet_id, cta_types: cta_types.length ? cta_types : ["engagement_only"], format: b.format };
  });
  return { plan, pieces };
}

/**
 * Flat metric map: "<scope>.<event>" and "<scope>.<event>.qualified" counts, plus piece counts and Metricool context.
 * Scopes: total, channel:<ch>, week_type:<t>, week:<n>, cta:<type>, piece_persona:<p>, responder:<p>, bet:<id>.
 * until (yyyy-mm-dd, inclusive) limits events, not pieces.
 */
export function aggregate({ pieces, events, posts }, { until = null } = {}) {
  const m = {};
  const inc = (k, n = 1) => { m[k] = (m[k] || 0) + n; };
  const byPiece = Object.fromEntries(pieces.map((p) => [p.piece, p]));
  const scopesOfPiece = (p) => [`channel:${p.channel}`, `week_type:${p.week_type}`, `week:${p.week}`, ...p.cta_types.map((c) => `cta:${c}`), `piece_persona:${p.persona}`, `bet:${p.bet_id}`];

  for (const p of pieces) {
    const published = !!posts[p.piece];
    for (const s of ["total", ...scopesOfPiece(p)]) { inc(`${s}.pieces_planned`); if (published) inc(`${s}.pieces_published`); }
    if (published) for (const [k, v] of Object.entries(posts[p.piece].metrics)) if (typeof v === "number") for (const s of ["total", ...scopesOfPiece(p)]) inc(`${s}.context_${k}`, v);
  }
  for (const e of events) {
    if (until && e.date > until) continue;
    const p = byPiece[e.piece];
    const scopes = ["total", `responder:${e.persona || "unknown"}`, ...(p ? scopesOfPiece(p) : e.channel ? [`channel:${e.channel}`] : [])];
    for (const s of [...new Set(scopes)]) { inc(`${s}.${e.type}`); if (e.qualified === "yes") inc(`${s}.${e.type}.qualified`); }
  }
  return Object.fromEntries(Object.entries(m).sort(([a], [b]) => a.localeCompare(b)));
}

/** Dates written in kill/scale criteria ("By 18 Dec", "by 30 December 2026") as yyyy-mm-dd within the campaign's year. */
export function criteriaDates(text, month) {
  const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const [y] = month.split("-").map(Number);
  const out = new Set();
  for (const mm of String(text).matchAll(/\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/gi)) {
    const mo = MON[mm[2].toLowerCase()];
    out.add(`${y}-${String(mo).padStart(2, "0")}-${String(mm[1]).padStart(2, "0")}`);
  }
  return [...out].sort();
}
