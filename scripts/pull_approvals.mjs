#!/usr/bin/env node
// Pull reviewers' decisions from the approval portal into the pack.
//   node scripts/pull_approvals.mjs --client ulc --month 2026-12 [--url https://<portal>]
// Env (in .env): PORTAL_URL, PORTAL_PASSCODE. Writes pack/approvals.json (key → {compliance, ulc, founder})
// and pack/reviews_raw.json (full records incl. comments and suggested edits).
import fs from "node:fs";
import { loadEnv } from "./lib/llm.mjs";

const args = process.argv.slice(2);
const opt = (n, d = null) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
loadEnv();
const slug = opt("--client"), month = opt("--month");
const base = (opt("--url") || process.env.PORTAL_URL || "").replace(/\/$/, "");
const pass = process.env.PORTAL_PASSCODE;
if (!base || !pass) { console.error("Set PORTAL_URL and PORTAL_PASSCODE in .env (or pass --url)."); process.exit(1); }
const dir = `clients/${slug}/campaigns/${month}`;

const login = await fetch(`${base}/api/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ passcode: pass }) });
if (!login.ok) { console.error(`Login failed (${login.status}).`); process.exit(2); }
const cookie = login.headers.get("set-cookie").split(";")[0];
const r = await fetch(`${base}/api/reviews`, { headers: { cookie } });
if (!r.ok) { console.error(`Could not read reviews (${r.status}).`); process.exit(3); }
const { reviews } = await r.json();

const approvals = {};
for (const [key, rec] of Object.entries(reviews)) approvals[key] = Object.fromEntries(Object.entries(rec.decisions || {}).map(([role, d]) => [role, d.decision]));
fs.mkdirSync(`${dir}/pack`, { recursive: true });
fs.writeFileSync(`${dir}/pack/approvals.json`, JSON.stringify(approvals, null, 2));
fs.writeFileSync(`${dir}/pack/reviews_raw.json`, JSON.stringify({ pulled_at: new Date().toISOString(), from: base, reviews }, null, 2));
const n = (role, d) => Object.values(approvals).filter((a) => a[role] === d).length;
const edits = Object.values(reviews).reduce((s, x) => s + (x.edits?.length || 0), 0);
console.log(`Pulled ${Object.keys(reviews).length} reviewed pieces. ULC approved ${n("ulc", "approved")}, changes ${n("ulc", "changes_requested")}, rejected ${n("ulc", "rejected")}. Compliance approved ${n("compliance", "approved")}. Suggested edits: ${edits}.`);
