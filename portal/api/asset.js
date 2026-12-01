// GET /api/asset?p=<pieceKey>/<file> → a rendered asset. Auth required. Supports HTTP Range (video seeking).
import fs from "node:fs";
import path from "node:path";
import { isAuthed, send } from "../lib/auth.js";

const ROOT = path.join(process.cwd(), "data", "assets");
const TYPES = { ".jpg": "image/jpeg", ".png": "image/png", ".mp4": "video/mp4", ".pdf": "application/pdf", ".txt": "text/plain; charset=utf-8" };

export default function handler(req, res) {
  if (!isAuthed(req)) return send(res, 401, { error: "login" });
  const p = new URL(req.url, "http://x").searchParams.get("p") || "";
  if (!/^[\w-]+\/[\w.-]+$/.test(p)) return send(res, 400, { error: "bad path" });
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file)) return send(res, 404, { error: "not found" });
  const size = fs.statSync(file).size;
  const type = TYPES[path.extname(file)] || "application/octet-stream";
  const headers = { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600" };
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
  if (range) {
    const start = range[1] ? Number(range[1]) : 0;
    const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end || start >= size) { res.statusCode = 416; res.setHeader("Content-Range", `bytes */${size}`); return res.end(); }
    res.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { ...headers, "Content-Length": size });
  fs.createReadStream(file).pipe(res);
}
