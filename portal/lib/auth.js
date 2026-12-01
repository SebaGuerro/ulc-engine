// Passcode auth. The cookie holds an HMAC of the passcode, never the passcode itself.
// Env: PORTAL_PASSCODE (shared with reviewers), PORTAL_SECRET (random, server-only).
import crypto from "node:crypto";

export const COOKIE = "ulc_portal";

export function token() {
  const pass = process.env.PORTAL_PASSCODE, secret = process.env.PORTAL_SECRET;
  if (!pass || !secret) throw new Error("PORTAL_PASSCODE and PORTAL_SECRET must be set.");
  return crypto.createHmac("sha256", secret).update(pass).digest("hex");
}

export function checkPasscode(given) {
  const a = Buffer.from(String(given || "")), b = Buffer.from(process.env.PORTAL_PASSCODE || "");
  return a.length === b.length && b.length > 0 && crypto.timingSafeEqual(a, b);
}

export function parseCookies(header = "") {
  return Object.fromEntries(header.split(/;\s*/).filter(Boolean).map((c) => { const i = c.indexOf("="); return [c.slice(0, i), decodeURIComponent(c.slice(i + 1))]; }));
}

export function isAuthed(req) {
  const c = parseCookies(req.headers.cookie || "")[COOKIE];
  if (!c) return false;
  const t = token();
  return c.length === t.length && crypto.timingSafeEqual(Buffer.from(c), Buffer.from(t));
}

export function readBody(req) {
  if (req.body && typeof req.body === "object") return Promise.resolve(req.body);
  return new Promise((resolve, reject) => {
    let d = "";
    req.on("data", (x) => { d += x; if (d.length > 1e6) reject(new Error("body too large")); });
    req.on("end", () => { try { resolve(d ? JSON.parse(d) : {}); } catch (e) { reject(e); } });
  });
}

export function send(res, status, obj, headers = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(obj));
}
