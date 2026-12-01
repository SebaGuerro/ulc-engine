#!/usr/bin/env node
// Builds the month's approval portal as a deployable Vercel project.
//   node scripts/build_approval_portal.mjs --client ulc --month 2026-12 [--flow B]
// Output: ~/ulc-engine-builds/<slug>-<month>/  (outside OneDrive; deploy with scripts/deploy.sh)
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { chromium } from "playwright-core";
import { buildDir } from "./lib/paths.mjs";

const args = process.argv.slice(2);
const opt = (n, d = null) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const slug = opt("--client"), month = opt("--month"), flow = opt("--flow", "B");
const dir = path.resolve(`clients/${slug}/campaigns/${month}`);
const out = buildDir(slug, month); // outside OneDrive, see lib/paths.mjs
const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const EXE = process.env.CHROME_PATH || `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1234/chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;

fs.rmSync(out, { recursive: true, force: true });
for (const d of ["api", "lib", "public", "data/assets"]) fs.mkdirSync(`${out}/${d}`, { recursive: true });
for (const f of fs.readdirSync("portal/api")) fs.copyFileSync(`portal/api/${f}`, `${out}/api/${f}`);
for (const f of fs.readdirSync("portal/lib")) fs.copyFileSync(`portal/lib/${f}`, `${out}/lib/${f}`);

// ---------- pack data ----------
const plan = read(`${dir}/plan.json`);
const schedule = read("config/schedule.json");
const library = Object.fromEntries(read(`${dir}/proof_library.json`).map((p) => [p.id, p]));
const [Y, M] = month.split("-").map(Number);
const ready = new Date(Date.UTC(Y, M - 2, schedule.approval_timeline_days.pack_ready_by_day_of_previous_month));
const plus = (d, n) => new Date(d.getTime() + n * 864e5).toISOString().slice(0, 10);
const t = schedule.approval_timeline_days;
const due = [
  { role: "Compliance (regulated pieces)", date: plus(ready, t.compliance_review) },
  { role: "ULC", date: plus(ready, t.compliance_review + t.ulc_review) },
  ...(flow === "A" ? [{ role: "Founder", date: plus(ready, t.compliance_review + t.ulc_review + t.founder_review) }] : []),
];

const b = await chromium.launch({ executablePath: EXE });
const page = await b.newPage();
async function toJpg(src, dest, width) {
  const tmp = path.join(os.tmpdir(), `ulc-jpg-${process.pid}.html`);
  fs.writeFileSync(tmp, `<body style="margin:0"><img id="i" src="file://${src}" style="width:${width}px;display:block"></body>`);
  await page.setViewportSize({ width, height: 2400 });
  await page.goto(`file://${tmp}`, { waitUntil: "load" });
  await (await page.$("#i")).screenshot({ path: dest, type: "jpeg", quality: 82 });
  fs.unlinkSync(tmp);
}

const pieces = [];
let bytes = 0;
for (const key of fs.readdirSync(`${dir}/briefs`).map((f) => f.replace(".json", "")).sort()) {
  const br = read(`${dir}/briefs/${key}.json`), c = read(`${dir}/copy/${key}.json`), m = read(`${dir}/renders/${key}/manifest.json`);
  const src = `${dir}/renders/${key}`, dst = `${out}/data/assets/${key}`;
  fs.mkdirSync(dst, { recursive: true });
  const pngs = m.files.filter((f) => /^frame-\d+\.png$/.test(f));
  const lead = pngs[0] || (m.files.includes("cover.png") ? "cover.png" : "poster.png");
  await toJpg(`${src}/${lead}`, `${dst}/thumb.jpg`, 420);
  const images = [];
  for (const f of pngs.length ? pngs : [lead]) { const j = f.replace(".png", ".jpg"); await toJpg(`${src}/${f}`, `${dst}/${j}`, 900); images.push(j); }
  let video = null;
  if (fs.existsSync(`${src}/video.mp4`)) { fs.copyFileSync(`${src}/video.mp4`, `${dst}/video.mp4`); video = "video.mp4"; }
  const docs = [];
  if (fs.existsSync(`${src}/carousel.pdf`)) { fs.copyFileSync(`${src}/carousel.pdf`, `${dst}/carousel.pdf`); docs.push({ file: "carousel.pdf", label: "LinkedIn PDF" }); }
  if (fs.existsSync(`${src}/teleprompter.pdf`)) { fs.copyFileSync(`${src}/teleprompter.pdf`, `${dst}/teleprompter.pdf`); docs.push({ file: "teleprompter.pdf", label: "Teleprompter script" }); }
  for (const f of fs.readdirSync(dst)) bytes += fs.statSync(`${dst}/${f}`).size;
  const proof = br.proof_refs.map((r) => library[r]).filter(Boolean).map((p) => {
    const url = (p.source.match(/https?:\/\/\S+/) || [])[0] || "";
    return { id: p.id, text: p.text, status: p.status, publisher: url ? p.source.replace(url, "").trim() : "", url, source: url ? "" : p.source };
  });
  const sc = c.script.beats.length ? [`Hook: ${c.script.hook}`, ...c.script.beats.map((x, i) => `${i + 1}. ${x}`), `CTA: ${c.script.cta}`, `Length: ${c.script.length_s}s`].join("\n") : "";
  pieces.push({
    key, date: br.date, week: br.week, slot: br.slot, channel: br.channel, format: br.format, template: br.template, persona: br.persona, track: br.track,
    regulated: !!br.regulated_topic, hook: br.hook, core_message: br.core_message, framework_primary: br.framework_primary, framework_secondary: br.framework_secondary,
    why: br.why, cta: br.cta, bet_id: br.bet_id, proof, caption: c.caption.replace(/\{\{link\}\}/g, "[tracked link]"), hashtags: c.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`)),
    thread: c.thread.map((x) => x.replace(/\{\{link\}\}/g, "[tracked link]")), alt_text: c.alt_text, script: sc, thumb: "thumb.jpg", images, video, docs,
  });
  process.stdout.write(".");
}
await b.close();

const month_label = new Date(Date.UTC(Y, M - 1, 1)).toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const noIds = (s) => String(s || "").replace(/\s*\[(?:[A-Z]{1,2}-?[\w-]*|\d{2}-\d{2})(?:,\s*(?:[A-Z]{1,2}-?[\w-]*|\d{2}-\d{2}))*\]/g, "");
const pack = { client: slug, brand: slug === "ulc" ? "ULC" : slug, month, month_label, flow, built_at: new Date().toISOString(), plan: { big_idea: plan.big_idea, big_idea_why: noIds(plan.big_idea_why), star_moment: noIds(plan.star_moment), bets: plan.bets.map((b) => ({ ...b, hypothesis: noIds(b.hypothesis) })), weeks: plan.weeks.map((w) => ({ ...w, message: noIds(w.message) })) }, due, pieces };
fs.writeFileSync(`${out}/data/pack.json`, JSON.stringify(pack));

// ---------- static pages ----------
const fontCss = fs.readFileSync("brands/ulc/fonts/fonts.css", "utf8").replace(/url\(([^)]+\.woff2)\)/g, (_, f) => `url(data:font/woff2;base64,${fs.readFileSync(`brands/ulc/fonts/${f}`).toString("base64")})`);
const logo = `data:image/png;base64,${fs.readFileSync("brands/ulc/logo_cropped.png").toString("base64")}`;
const roles = [["ulc", "ULC"], ["compliance", "Compliance partner"], ...(flow === "A" ? [["founder", "Founder"]] : [])];
const fill = (s) => s.replace("/*FONTS*/", fontCss).replaceAll("/*LOGO*/", logo).replace("/*PACKLABEL*/", `${pack.brand} content for ${month_label}`).replace("/*ROLE_OPTIONS*/", roles.map(([v, l]) => `<option value="${v}">${l}</option>`).join(""));
fs.writeFileSync(`${out}/public/index.html`, fill(fs.readFileSync("portal/public/index.html", "utf8")));
fs.writeFileSync(`${out}/public/login.html`, fill(fs.readFileSync("portal/public/login.html", "utf8")));
fs.writeFileSync(`${out}/public/robots.txt`, "User-agent: *\nDisallow: /\n");

fs.writeFileSync(`${out}/package.json`, JSON.stringify({ name: `review-${slug}-${month}`, private: true, type: "module", engines: { node: ">=20" } }, null, 2));
fs.writeFileSync(`${out}/vercel.json`, JSON.stringify({
  $schema: "https://openapi.vercel.sh/vercel.json",
  outputDirectory: "public",
  cleanUrls: true,
  // Each function bundles only what it reads: assets are large, so only api/asset.js carries them.
  functions: {
    "api/asset.js": { includeFiles: "{data/assets,lib}/**", maxDuration: 30 },
    "api/pack.js": { includeFiles: "{data/pack.json,lib/**}", maxDuration: 10 },
    "api/reviews.js": { includeFiles: "{data/pack.json,lib/**}", maxDuration: 10 },
    "api/login.js": { includeFiles: "lib/**", maxDuration: 10 },
  },
  headers: [{ source: "/(.*)", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }, { key: "Referrer-Policy", value: "no-referrer" }, { key: "X-Frame-Options", value: "DENY" }] }],
}, null, 2));
fs.writeFileSync(`${out}/.vercelignore`, ".dev-store.json\n");
console.log(`\nBuilt ${out}: ${pieces.length} pieces, ${(bytes / 1e6).toFixed(1)} MB of assets, due: ${due.map((d) => `${d.role} ${d.date}`).join("; ")}`);
