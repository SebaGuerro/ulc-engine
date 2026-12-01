#!/usr/bin/env node
// Labelled weekly overview sheets for reviewers: one PNG per week, first frame of every piece.
//   node scripts/week_sheets.mjs --client ulc --month 2026-12   →  campaigns/<month>/pack/week-<n>.png
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const args = process.argv.slice(2);
const opt = (n, d = null) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const dir = path.resolve(`clients/${opt("--client")}/campaigns/${opt("--month")}`);
const exe = process.env.CHROME_PATH || `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1234/chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
fs.mkdirSync(`${dir}/pack`, { recursive: true });
const briefs = fs.readdirSync(`${dir}/briefs`).map((f) => JSON.parse(fs.readFileSync(`${dir}/briefs/${f}`, "utf8")));
const order = ["linkedin", "x", "instagram", "tiktok"];
const b = await chromium.launch({ executablePath: exe });
const p = await b.newPage({ viewport: { width: 1800, height: 1000 } });
for (const week of [...new Set(briefs.map((x) => x.week))].sort()) {
  const wb = briefs.filter((x) => x.week === week).sort((a, c) => a.date.localeCompare(c.date) || order.indexOf(a.channel) - order.indexOf(c.channel));
  const days = [...new Set(wb.map((x) => x.date))];
  const cell = (x) => {
    const m = JSON.parse(fs.readFileSync(`${dir}/renders/${x.date}_${x.channel}/manifest.json`, "utf8"));
    const img = m.files.find((f) => /^(frame-01|cover|poster)\.png$/.test(f));
    return `<div class="c"><div class="tag">${x.channel} · ${x.format}${x.persona.startsWith("adjacent") ? ' · <b class="adj">P0 test</b>' : ""}${x.regulated_topic ? ' · <b class="reg">compliance</b>' : ""}</div>
      <div class="im"><img src="file://${dir}/renders/${x.date}_${x.channel}/${img}"></div>
      <div class="fw">${x.framework_primary}${x.framework_secondary !== "none" ? " + " + x.framework_secondary : ""}</div></div>`;
  };
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  body{margin:0;padding:24px;background:#EDEDF2;font:14px/1.3 -apple-system,Helvetica,sans-serif;color:#17202D}
  h1{font-size:22px;margin:0 0 16px}.row{display:grid;grid-template-columns:120px repeat(4,1fr);gap:12px;margin-bottom:14px;align-items:start}
  .d{font-weight:700;padding-top:22px}.d small{display:block;font-weight:600;color:#5D05B8;margin-top:4px}
  .c{background:#fff;border-radius:10px;padding:8px}.im{height:240px;display:flex;align-items:center;justify-content:center;background:#F7F7FC;border-radius:6px;overflow:hidden}
  .im img{max-height:240px;max-width:100%}.tag{font-size:11px;color:#555;margin-bottom:6px}.fw{font-size:11px;color:#5D05B8;margin-top:6px}
  .adj{color:#C6005D}.reg{color:#0D10FF}</style></head><body>
  <h1>Week ${week}: ${days[0]} to ${days.at(-1)}</h1>
  ${days.map((d) => { const dd = wb.filter((x) => x.date === d); return `<div class="row"><div class="d">${d}<small>${dd[0].slot}</small></div>${order.map((ch) => { const x = dd.find((y) => y.channel === ch); return x ? cell(x) : "<div></div>"; }).join("")}</div>`; }).join("")}
  </body></html>`;
  const f = `${dir}/pack/week-${week}.html`;
  fs.writeFileSync(f, html);
  await p.goto(`file://${f}`, { waitUntil: "load" });
  await p.screenshot({ path: `${dir}/pack/week-${week}.png`, fullPage: true });
  fs.unlinkSync(f);
  console.log(`pack/week-${week}.png`);
}
await b.close();
