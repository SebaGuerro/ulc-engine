// GET /api/pack → the month's pack (plan + every piece with copy, evidence and asset list). Auth required.
import fs from "node:fs";
import path from "node:path";
import { isAuthed, send } from "../lib/auth.js";

const pack = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "pack.json"), "utf8"));

export default function handler(req, res) {
  if (!isAuthed(req)) return send(res, 401, { error: "login" });
  return send(res, 200, pack);
}
