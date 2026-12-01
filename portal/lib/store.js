// Review storage. Production: Upstash Redis over REST (env set by Vercel's Upstash integration).
// Local dev: a JSON file (PORTAL_DEV_STORE), so the portal can be tested without any account.
import fs from "node:fs";

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const DEV_FILE = process.env.PORTAL_DEV_STORE;

async function redis(cmd) {
  const r = await fetch(URL_, { method: "POST", headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(cmd) });
  if (!r.ok) throw new Error(`store ${r.status}`);
  return (await r.json()).result;
}

export function storeMode() { return URL_ && TOKEN ? "upstash" : DEV_FILE ? "dev-file" : "none"; }

export async function getAll(ns) {
  if (storeMode() === "upstash") {
    const flat = (await redis(["HGETALL", ns])) || [];
    const out = {};
    for (let i = 0; i < flat.length; i += 2) out[flat[i]] = JSON.parse(flat[i + 1]);
    return out;
  }
  if (storeMode() === "dev-file") return fs.existsSync(DEV_FILE) ? (JSON.parse(fs.readFileSync(DEV_FILE, "utf8"))[ns] || {}) : {};
  throw new Error("No review store configured (set KV_REST_API_URL / KV_REST_API_TOKEN).");
}

export async function put(ns, key, value) {
  if (storeMode() === "upstash") return redis(["HSET", ns, key, JSON.stringify(value)]);
  if (storeMode() === "dev-file") {
    const all = fs.existsSync(DEV_FILE) ? JSON.parse(fs.readFileSync(DEV_FILE, "utf8")) : {};
    (all[ns] ||= {})[key] = value;
    fs.writeFileSync(DEV_FILE, JSON.stringify(all, null, 2));
    return 1;
  }
  throw new Error("No review store configured.");
}
