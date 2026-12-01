#!/usr/bin/env node
// Local stand-in for Vercel: serves public/ (clean URLs) and routes /api/<name> to api/<name>.js.
//   node scripts/portal_dev.mjs <portal_build dir> [port]
// Uses a local JSON file as the review store and a dev passcode unless PORTAL_PASSCODE is set.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.argv[2] || ".");
const port = Number(process.argv[3] || process.env.PORT || 4321);
process.chdir(root);
process.env.PORTAL_PASSCODE ||= "dev-passcode";
process.env.PORTAL_SECRET ||= "dev-secret-not-for-production";
process.env.PORTAL_DEV_STORE ||= path.join(root, ".dev-store.json");
const TYPES = { ".html": "text/html; charset=utf-8", ".txt": "text/plain", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg" };
const handlers = {};

http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://localhost");
  if (u.pathname.startsWith("/api/")) {
    const name = u.pathname.slice(5).replace(/[^\w-]/g, "");
    const file = path.join(root, "api", `${name}.js`);
    if (!fs.existsSync(file)) { res.statusCode = 404; return res.end("no api"); }
    handlers[name] ||= (await import(file)).default;
    try { return await handlers[name](req, res); } catch (e) { res.statusCode = 500; return res.end(String(e.message)); }
  }
  let p = u.pathname === "/" ? "/index.html" : u.pathname;
  if (!path.extname(p)) p += ".html";
  const f = path.join(root, "public", p);
  if (!f.startsWith(path.join(root, "public")) || !fs.existsSync(f)) { res.statusCode = 404; return res.end("not found"); }
  res.setHeader("Content-Type", TYPES[path.extname(f)] || "application/octet-stream");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  fs.createReadStream(f).pipe(res);
}).listen(port, () => console.log(`Portal dev server: http://localhost:${port}  (passcode: ${process.env.PORTAL_PASSCODE === "dev-passcode" ? "dev-passcode" : "from env"})`));
