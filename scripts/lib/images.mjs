// Prepares uploaded images for the model. Full-page screenshots are often 4,000–11,000 px tall:
// the API refuses any side over 8,000 px, and the model shrinks every image to ~1,568 px on its long side,
// so a tall page would arrive ~300 px wide and unreadable. We scale to ≤ MAX_W wide and cut it into
// slices ≤ SLICE_H tall (top to bottom). Uses sharp, so it runs the same on the Mac and on the Fly worker.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const MAX_W = 1200, SLICE_H = 1500, MAX_BYTES = 3_500_000;
export const MAX_SLICES_TOTAL = 80; // the API allows 100 images per request; keep room for PDFs and text

const mediaType = (f) => ({ ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif" })[path.extname(f).toLowerCase()];

/** Returns [{ label, mediaType, data(base64) }] for one image file: one entry if it is small, else its slices. */
export async function imageParts(file) {
  const name = path.basename(file);
  const input = fs.readFileSync(file);
  const meta = await sharp(input).metadata();
  const w0 = meta.width, h0 = meta.pageHeight || meta.height; // animated GIF: first frame only
  if (w0 <= MAX_W && h0 <= SLICE_H && input.length <= MAX_BYTES && !meta.pages)
    return [{ label: name, mediaType: mediaType(file), data: input.toString("base64") }];

  // normalise once: first frame, upright, at most MAX_W wide
  const scaled = await sharp(input, { pages: 1 }).rotate().resize({ width: Math.min(w0, MAX_W), withoutEnlargement: true }).png().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = scaled.info;
  const n = Math.ceil(h / SLICE_H), parts = [];
  for (let i = 0; i < n; i++) {
    const top = i * SLICE_H, sh = Math.min(SLICE_H, h - top);
    const region = sharp(scaled.data).extract({ left: 0, top, width: w, height: sh });
    let buf = await region.clone().png().toBuffer(), type = "image/png";
    if (buf.length > MAX_BYTES) { buf = await region.clone().jpeg({ quality: 80 }).toBuffer(); type = "image/jpeg"; } // photo-heavy slice
    parts.push({ label: n > 1 ? `${name} (part ${i + 1} of ${n}, top to bottom)` : name, mediaType: type, data: buf.toString("base64") });
  }
  return parts;
}
