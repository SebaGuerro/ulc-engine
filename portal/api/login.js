// POST {passcode} → sets the session cookie. DELETE → logs out.
import { checkPasscode, token, COOKIE, readBody, send } from "../lib/auth.js";

export default async function handler(req, res) {
  const secure = process.env.VERCEL ? "; Secure" : "";
  if (req.method === "DELETE") return send(res, 200, { ok: true }, { "Set-Cookie": `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}` });
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  const body = await readBody(req).catch(() => ({}));
  if (!checkPasscode(body.passcode)) {
    await new Promise((r) => setTimeout(r, 600)); // slow down guessing
    return send(res, 401, { error: "Wrong passcode" });
  }
  return send(res, 200, { ok: true }, { "Set-Cookie": `${COOKIE}=${token()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 14}${secure}` });
}
