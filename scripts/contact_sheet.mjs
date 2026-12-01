#!/usr/bin/env node
// Contact sheet for visual review: node scripts/contact_sheet.mjs out.png [--cols 4] img1.png img2.png …
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const args = process.argv.slice(2);
const ci = args.indexOf("--cols");
const cols = ci >= 0 ? Number(args.splice(ci, 2)[1]) : 4;
const [out, ...imgs] = args;
const exe = process.env.CHROME_PATH || `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1234/chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
const html = path.resolve(out.replace(/\.png$/, ".html"));
fs.writeFileSync(html, `<body style="margin:0;background:#9a9a9a;display:grid;grid-template-columns:repeat(${cols},1fr);gap:8px;padding:8px">${imgs.map((i) => `<img src="file://${path.resolve(i)}" style="width:100%;display:block">`).join("")}</body>`);
const b = await chromium.launch({ executablePath: exe });
const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
await p.goto(`file://${html}`, { waitUntil: "load" });
await p.screenshot({ path: out, fullPage: true });
await b.close();
fs.unlinkSync(html);
