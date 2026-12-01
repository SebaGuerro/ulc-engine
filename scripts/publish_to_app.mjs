#!/usr/bin/env node
// Publish one client's finished engine outputs into the ULC Engine app (idempotent: unchanged documents are skipped).
//
//   node scripts/publish_to_app.mjs --client test-labloop [--app-slug test-labloop] [--name "LabLoop"] [--dry-run]
//
// Needs APP_URL (default: the preview) and ENGINE_TOKEN in .env. See scripts/lib/app_publish.mjs for what goes up.
import { loadEnv } from "./lib/llm.mjs";
import { collectDocuments, clientInfo, publish, appUrl } from "./lib/app_publish.mjs";

const args = process.argv.slice(2);
const opt = (n, d = null) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const slug = opt("--client");
if (!slug) { console.error("usage: publish_to_app.mjs --client <engine slug> [--app-slug s] [--name n] [--flow A|B] [--dry-run]"); process.exit(1); }
loadEnv();
const over = {};
if (opt("--app-slug")) over.slug = opt("--app-slug");
if (opt("--name")) over.name = opt("--name");
if (opt("--flow")) over.flow = opt("--flow");
const client = clientInfo(slug, over);
const docs = collectDocuments(slug);
console.log(`${slug} → ${appUrl()} as "${client.slug}" (${client.name}, flow ${client.flow}): ${docs.length} documents`);
for (const d of docs) console.log(`  ${d.visibility.padEnd(8)} ${d.kind.padEnd(18)} ${d.title}`);
if (args.includes("--dry-run")) process.exit(0);
const r = await publish(client, docs);
console.log(`published: ${r.added} new or changed, ${r.unchanged} unchanged`);
