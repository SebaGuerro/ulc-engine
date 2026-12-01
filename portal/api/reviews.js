// GET  /api/reviews            → all review records for this pack
// POST /api/reviews {key, role, by, action, decision?, text?, field?}
//   action "decide"  : decision approved | changes_requested | rejected (+ optional comment text)
//   action "comment" : free comment
//   action "edit"    : suggested replacement text for field (caption | frame:N | thread:N)
// Order is enforced here, not only in the UI: Compliance → ULC → Founder (Flow A).
import fs from "node:fs";
import path from "node:path";
import { isAuthed, readBody, send } from "../lib/auth.js";
import { getAll, put } from "../lib/store.js";

const pack = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "pack.json"), "utf8"));
const NS = `reviews:${pack.client}:${pack.month}`;
const pieces = Object.fromEntries(pack.pieces.map((p) => [p.key, p]));
const ROLES = ["compliance", "ulc", "founder"];
const DECISIONS = ["approved", "changes_requested", "rejected"];
const clean = (s, n) => String(s || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);

export default async function handler(req, res) {
  if (!isAuthed(req)) return send(res, 401, { error: "login" });
  if (req.method === "GET") return send(res, 200, { reviews: await getAll(NS) });
  if (req.method !== "POST") return send(res, 405, { error: "method" });

  const b = await readBody(req).catch(() => null);
  if (!b) return send(res, 400, { error: "bad json" });
  const piece = pieces[b.key];
  const by = clean(b.by, 60);
  if (!piece) return send(res, 400, { error: "unknown piece" });
  if (!ROLES.includes(b.role)) return send(res, 400, { error: "unknown role" });
  if (!by) return send(res, 400, { error: "name required" });
  if (b.role === "founder" && pack.flow !== "A") return send(res, 400, { error: "no founder step in Flow B" });

  const all = await getAll(NS);
  const rec = all[b.key] || { decisions: {}, comments: [], edits: [] };
  const at = new Date().toISOString();

  if (b.action === "decide") {
    if (!DECISIONS.includes(b.decision)) return send(res, 400, { error: "unknown decision" });
    if (b.role === "compliance" && !piece.regulated) return send(res, 400, { error: "not a regulated piece" });
    if (b.role === "ulc" && piece.regulated && b.decision === "approved" && rec.decisions.compliance?.decision !== "approved")
      return send(res, 409, { error: "Compliance must approve this piece first." });
    if (b.role === "founder" && rec.decisions.ulc?.decision !== "approved")
      return send(res, 409, { error: "ULC must approve this piece first." });
    rec.decisions[b.role] = { decision: b.decision, by, at, comment: clean(b.text, 2000) };
    // A changed upstream decision re-opens downstream approvals.
    if (b.role === "compliance" && b.decision !== "approved") delete rec.decisions.ulc;
    if (b.role !== "founder" && b.decision !== "approved") delete rec.decisions.founder;
  } else if (b.action === "comment") {
    const text = clean(b.text, 2000);
    if (!text) return send(res, 400, { error: "empty comment" });
    rec.comments.push({ by, role: b.role, at, text });
  } else if (b.action === "edit") {
    const text = clean(b.text, 3000), field = clean(b.field, 20);
    if (!text || !/^(caption|frame:\d+|thread:\d+)$/.test(field)) return send(res, 400, { error: "bad edit" });
    rec.edits.push({ by, role: b.role, at, field, text });
  } else return send(res, 400, { error: "unknown action" });

  await put(NS, b.key, rec);
  return send(res, 200, { key: b.key, record: rec });
}
