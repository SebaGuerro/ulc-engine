// ULC template system. Pure functions: (frame data, context) → full HTML document.
// Zero hard-coded copy: every word comes from copy/<id>.json. Brand from brands/ulc/tokens.json.
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(".");
const tokens = JSON.parse(fs.readFileSync(`${ROOT}/brands/ulc/tokens.json`, "utf8"));
const C = Object.fromEntries(Object.entries(tokens.color).map(([k, v]) => [k, typeof v === "string" ? v : v.use]));
const G = `linear-gradient(${tokens.gradient.brand.angle_deg}deg, ${tokens.gradient.brand.stops.join(", ")})`;
// Pages are loaded with setContent (about:blank), which cannot read file:// URLs, so assets are inlined as data URIs.
const fontCss = fs.readFileSync(`${ROOT}/brands/ulc/fonts/fonts.css`, "utf8").replace(/url\(([^)]+\.woff2)\)/g, (_, f) => `url(data:font/woff2;base64,${fs.readFileSync(`${ROOT}/brands/ulc/fonts/${f}`).toString("base64")})`);
export const LOGO = `data:image/png;base64,${fs.readFileSync(`${ROOT}/brands/ulc/logo_cropped.png`).toString("base64")}`;

const esc = (s = "") => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\{\{link\}\}/g, "link in bio");

// Soft glass sphere with an iridescent rim (CSS only, sharp at any size, animatable).
const BUBBLE_CSS = `
.bubble{position:absolute;border-radius:50%;pointer-events:none;
  background:
    radial-gradient(circle at 30% 26%, rgba(255,255,255,.95) 0 5%, rgba(255,255,255,0) 16%),
    radial-gradient(circle at 68% 74%, rgba(150,29,252,.16), transparent 52%),
    radial-gradient(circle at 24% 70%, rgba(13,16,255,.10), transparent 40%),
    radial-gradient(circle at 50% 50%, rgba(255,255,255,.10) 0 58%, rgba(229,228,244,.55) 72%, rgba(150,29,252,.22) 86%, rgba(13,16,255,.28) 96%, transparent 100%);
  box-shadow: inset 0 0 0 1px rgba(255,255,255,.7), inset -24px -36px 70px rgba(93,5,184,.16), inset 26px 22px 60px rgba(13,16,255,.10), 0 60px 140px -20px rgba(93,5,184,.20);
}
.bubble::before{content:"";position:absolute;inset:0;border-radius:50%;
  background:conic-gradient(from 200deg, rgba(13,16,255,.55), rgba(150,29,252,.55), rgba(198,0,93,.45), rgba(255,255,255,.9), rgba(120,190,255,.55), rgba(13,16,255,.55));
  -webkit-mask:radial-gradient(farthest-side, transparent calc(100% - 5px), #000 calc(100% - 4px));
  mask:radial-gradient(farthest-side, transparent calc(100% - 5px), #000 calc(100% - 4px)); filter:blur(.6px); opacity:.85}
.bubble::after{content:"";position:absolute;left:18%;top:12%;width:34%;height:18%;border-radius:50%;
  background:radial-gradient(ellipse at center, rgba(255,255,255,.85), rgba(255,255,255,0) 70%);transform:rotate(-28deg)}
`;

function base({ w, h, safe, bg = "white" }) {
  const bgs = {
    white: `#FFFFFF`,
    mist: C.mist,
    lavender: `radial-gradient(120% 90% at 85% 10%, ${C.lavender} 0%, ${C.mist} 55%, #FFFFFF 100%)`,
  };
  const s = Math.min(w, h) / 1080; // scale unit
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${fontCss}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${w}px;height:${h}px;overflow:hidden}
body{font-family:"Plus Jakarta Sans",sans-serif;color:${C.ink};background:${bgs[bg] || bgs.white};-webkit-font-smoothing:antialiased;position:relative}
.frame{position:absolute;inset:0;padding:${safe.top + 96 * s}px ${safe.side + 84 * s}px ${safe.bottom + 96 * s}px;display:flex;flex-direction:column}
${h / w > 1.6 ? ".frame{justify-content:center}" : ""}
.kicker{display:inline-flex;align-self:flex-start;align-items:center;gap:${10 * s}px;padding:${10 * s}px ${20 * s}px;border-radius:999px;background:rgba(255,255,255,.75);box-shadow:inset 0 0 0 1px rgba(23,32,45,.08);font-size:${20 * s}px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:${C.violet}}
.kicker::before{content:"";width:${8 * s}px;height:${8 * s}px;border-radius:50%;background:${G}}
h1{font-weight:800;letter-spacing:-.035em;line-height:1.02}
.g{background:${G};-webkit-background-clip:text;background-clip:text;color:transparent}
.rule{height:${6 * s}px;width:${150 * s}px;border-radius:99px;background:${G};margin:${34 * s}px 0}
.body{font-size:${34 * s}px;line-height:1.38;font-weight:500;color:rgba(23,32,45,.78);max-width:${820 * s}px}
.source{font-size:${19 * s}px;font-weight:500;color:rgba(23,32,45,.55);letter-spacing:.01em}
.source b{font-weight:700;color:rgba(23,32,45,.7)}
.foot{z-index:3;position:absolute;left:${safe.side + 84 * s}px;right:${safe.side + 84 * s}px;bottom:${safe.bottom + 54 * s}px;display:flex;justify-content:space-between;align-items:flex-end;gap:${24 * s}px}
.logo{height:${58 * s}px;mix-blend-mode:multiply;object-fit:contain}
.count{font-size:${20 * s}px;font-weight:700;letter-spacing:.12em;color:rgba(23,32,45,.55);background:rgba(255,255,255,.7);padding:${6 * s}px ${12 * s}px;border-radius:99px}
.pill{display:inline-flex;align-items:center;gap:${18 * s}px;padding:${14 * s}px ${14 * s}px ${14 * s}px ${34 * s}px;border-radius:999px;background:${C.violet};color:#fff;font-size:${30 * s}px;font-weight:700;align-self:flex-start;box-shadow:0 ${24 * s}px ${60 * s}px -${20 * s}px rgba(93,5,184,.55)}
.pill i{width:${56 * s}px;height:${56 * s}px;border-radius:50%;background:rgba(255,255,255,.16);display:flex;align-items:center;justify-content:center;font-style:normal;font-size:${28 * s}px}
.card{background:rgba(255,255,255,.66);border-radius:${36 * s}px;padding:${8 * s}px;box-shadow:inset 0 0 0 1px rgba(23,32,45,.06),0 ${30 * s}px ${80 * s}px -${40 * s}px rgba(93,5,184,.25)}
.card>div{background:#fff;border-radius:${30 * s}px;padding:${40 * s}px ${44 * s}px;box-shadow:inset 0 1px 1px rgba(255,255,255,.9)}
${BUBBLE_CSS}
</style></head><body>`;
}

const bubble = (size, x, y, extra = "") => `<div class="bubble" style="width:${size}px;height:${size}px;left:${x}px;top:${y}px;${extra}"></div>`;

function foot(ctx, s) {
  const counter = ctx.total > 1 ? `<div class="count">${String(ctx.index + 1).padStart(2, "0")} / ${String(ctx.total).padStart(2, "0")}</div>` : "<div></div>";
  return `<div class="foot"><img class="logo" src="${LOGO}">${counter}</div>`;
}

// Headline size from length so text never overflows: fit by character count.
function hSize(text, s, max = 112, min = 54) {
  const n = (text || "").length;
  const size = n < 18 ? max : n < 30 ? max * 0.86 : n < 45 ? max * 0.72 : n < 60 ? max * 0.62 : max * 0.54;
  return Math.max(min, size) * s;
}

// ---------- frame layouts ----------
function cover(f, ctx) {
  const { w, h, s } = ctx;
  return `${base({ ...ctx, bg: "lavender" })}
  ${bubble(600 * s, w - 380 * s, h - 640 * s - ctx.safe.bottom)}
  <div class="frame">
    ${f.kicker ? `<div class="kicker">${esc(f.kicker)}</div>` : ""}
    <h1 class="g" style="font-size:${hSize(f.headline, s, 124)}px;margin-top:${56 * s}px;max-width:${(w > h ? 1000 : 880) * s}px">${esc(f.headline)}</h1>
    <div class="rule"></div>
    ${f.body ? `<div class="body">${esc(f.body)}</div>` : ""}
  </div>${foot(ctx, s)}</body></html>`;
}

function content(f, ctx) {
  const { w, h, s } = ctx;
  return `${base({ ...ctx, bg: ctx.index % 2 ? "white" : "mist" })}
  ${bubble(260 * s, w - 230 * s, 120 * s + ctx.safe.top, "opacity:.9")}
  <div class="frame" style="justify-content:center">
    ${f.kicker ? `<div class="kicker">${esc(f.kicker)}</div>` : ""}
    <h1 style="font-size:${hSize(f.headline, s, 96)}px;margin-top:${36 * s}px;max-width:${880 * s}px">${esc(f.headline)}</h1>
    <div class="rule"></div>
    ${f.body ? `<div class="body">${esc(f.body)}</div>` : ""}
    ${f.source ? `<div class="source" style="margin-top:${36 * s}px">Source: <b>${esc(f.source)}</b></div>` : ""}
  </div>${foot(ctx, s)}</body></html>`;
}

function stat(f, ctx) {
  const { w, h, s } = ctx;
  const v = f.stat_value || "";
  const vs = (v.length <= 4 ? 300 : v.length <= 6 ? 240 : v.length <= 9 ? 180 : 130) * s;
  return `${base({ ...ctx, bg: "white" })}
  ${bubble(460 * s, w - 300 * s, 40 * s + ctx.safe.top, "opacity:.8")}
  <div class="frame" style="justify-content:center">
    ${f.kicker ? `<div class="kicker">${esc(f.kicker)}</div>` : ""}
    <div class="g" style="font-weight:800;letter-spacing:-.05em;line-height:.95;font-size:${vs}px;margin-top:${30 * s}px">${esc(v)}</div>
    <div style="font-size:${30 * s}px;font-weight:600;color:rgba(23,32,45,.62);margin-top:${16 * s}px;max-width:${820 * s}px">${esc(f.stat_label)}</div>
    <div class="rule"></div>
    <h1 style="font-size:${hSize(f.headline, s, 72, 46)}px;max-width:${860 * s}px">${esc(f.headline)}</h1>
    ${f.body ? `<div class="body" style="margin-top:${22 * s}px;font-size:${30 * s}px">${esc(f.body)}</div>` : ""}
    ${f.source ? `<div class="source" style="margin-top:${34 * s}px">Source: <b>${esc(f.source)}</b></div>` : ""}
  </div>${foot(ctx, s)}</body></html>`;
}

function checklistItem(f, ctx) {
  const { w, s } = ctx;
  return `${base({ ...ctx, bg: "mist" })}
  <div class="frame" style="justify-content:center">
    <div class="g" style="font-weight:800;font-size:${150 * s}px;letter-spacing:-.06em;line-height:1">${String(ctx.index).padStart(2, "0")}</div>
    <div class="card" style="margin-top:${24 * s}px"><div>
      ${f.kicker ? `<div class="kicker" style="margin-bottom:${22 * s}px">${esc(f.kicker)}</div>` : ""}
      <h1 style="font-size:${hSize(f.headline, s, 72, 44)}px">${esc(f.headline)}</h1>
      ${f.body ? `<div class="body" style="margin-top:${22 * s}px;font-size:${30 * s}px">${esc(f.body)}</div>` : ""}
    </div></div>
    ${f.source ? `<div class="source" style="margin-top:${30 * s}px">Source: <b>${esc(f.source)}</b></div>` : ""}
  </div>
  ${bubble(200 * s, w - 260 * s, 140 * s + ctx.safe.top)}${foot(ctx, s)}</body></html>`;
}

function myth(f, ctx) {
  const { w, h, s } = ctx;
  const [a, b] = (f.body || "").split(/\s*(?:Reality:|\|)\s*/i);
  return `${base({ ...ctx, bg: "white" })}
  ${bubble(380 * s, w - 300 * s, h - 520 * s - ctx.safe.bottom, "opacity:.8")}
  <div class="frame" style="justify-content:center">
    ${f.kicker ? `<div class="kicker">${esc(f.kicker)}</div>` : ""}
    <div style="margin-top:${40 * s}px;font-size:${24 * s}px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:rgba(23,32,45,.4)">Myth</div>
    <div style="font-size:${46 * s}px;font-weight:600;color:rgba(23,32,45,.42);text-decoration:line-through;text-decoration-thickness:${3 * s}px;text-decoration-color:${C.raspberry};margin-top:${10 * s}px;max-width:${860 * s}px;line-height:1.2">${esc(a || "")}</div>
    <div class="rule"></div>
    <div style="font-size:${24 * s}px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:${C.violet}">Reality</div>
    <h1 style="font-size:${hSize(f.headline, s, 88, 48)}px;margin-top:${12 * s}px;max-width:${880 * s}px">${esc(f.headline)}</h1>
    ${b ? `<div class="body" style="margin-top:${20 * s}px;font-size:${30 * s}px">${esc(b)}</div>` : ""}
    ${f.source ? `<div class="source" style="margin-top:${30 * s}px">Source: <b>${esc(f.source)}</b></div>` : ""}
  </div>${foot(ctx, s)}</body></html>`;
}

function quote(f, ctx) {
  const { w, h, s } = ctx;
  return `${base({ ...ctx, bg: "lavender" })}
  ${bubble(560 * s, w - 380 * s, -180 * s)}
  <div class="frame" style="justify-content:center">
    <div class="g" style="font-weight:800;font-size:${220 * s}px;line-height:.6;height:${120 * s}px">“</div>
    <h1 style="font-size:${hSize(f.headline, s, 92, 50)}px;margin-top:${10 * s}px;max-width:${880 * s}px">${esc(f.headline)}</h1>
    <div class="rule"></div>
    ${f.body ? `<div class="body">${esc(f.body)}</div>` : ""}
    ${f.kicker ? `<div style="margin-top:${30 * s}px;font-size:${24 * s}px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:${C.violet}">${esc(f.kicker)}</div>` : ""}
  </div>${foot(ctx, s)}</body></html>`;
}

function question(f, ctx) {
  const { w, h, s } = ctx;
  return `${base({ ...ctx, bg: "white" })}
  ${bubble(900 * s, (w - 900 * s) / 2, (h - 900 * s) / 2, "opacity:.55")}
  <div class="frame" style="justify-content:center;align-items:center;text-align:center">
    ${f.kicker ? `<div class="kicker" style="align-self:center">${esc(f.kicker)}</div>` : ""}
    <h1 style="font-size:${hSize(f.headline, s, 104, 54)}px;margin-top:${40 * s}px;max-width:${860 * s}px">${esc(f.headline)}</h1>
    <div class="rule" style="margin-left:auto;margin-right:auto"></div>
    ${f.body ? `<div class="body" style="text-align:center">${esc(f.body)}</div>` : ""}
  </div>${foot(ctx, s)}</body></html>`;
}

function cta(f, ctx) {
  const { w, h, s } = ctx;
  return `${base({ ...ctx, bg: "lavender" })}
  ${bubble(560 * s, w - 360 * s, -160 * s + ctx.safe.top)}
  <div class="frame" style="justify-content:center">
    ${f.kicker ? `<div class="kicker">${esc(f.kicker)}</div>` : ""}
    <h1 class="g" style="font-size:${hSize(f.headline, s, 100, 54)}px;margin-top:${36 * s}px;max-width:${860 * s}px">${esc(f.headline)}</h1>
    <div class="rule"></div>
    ${f.body ? `<div class="body" style="margin-bottom:${44 * s}px">${esc(f.body)}</div>` : ""}
    <div class="pill">Free commercial assessment<i>↗</i></div>
  </div>${foot(ctx, s)}</body></html>`;
}

// Horizontal X card (1600×900): text left, bubble right.
function wide(f, ctx) {
  const { w, h, s } = ctx;
  const v = f.stat_value;
  return `${base({ ...ctx, bg: "lavender" })}
  ${bubble(760 * s, w - 640 * s, (h - 760 * s) / 2)}
  <div class="frame" style="justify-content:center;padding-right:${700 * s}px">
    ${f.kicker ? `<div class="kicker">${esc(f.kicker)}</div>` : ""}
    ${v ? `<div class="g" style="font-weight:800;font-size:${(v.length <= 6 ? 190 : 140) * s}px;letter-spacing:-.05em;line-height:1;margin-top:${24 * s}px">${esc(v)}</div><div style="font-size:${26 * s}px;font-weight:600;color:rgba(23,32,45,.6);margin-top:${8 * s}px">${esc(f.stat_label)}</div><div class="rule"></div>` : ""}
    <h1 ${v ? "" : 'class="g"'} style="font-size:${hSize(f.headline, s, v ? 64 : 96, 44)}px;margin-top:${v ? 0 : 30 * s}px">${esc(f.headline)}</h1>
    ${!v ? '<div class="rule"></div>' : ""}
    ${f.body ? `<div class="body" style="font-size:${28 * s}px;margin-top:${v ? 18 * s : 0}px">${esc(f.body)}</div>` : ""}
    ${f.source ? `<div class="source" style="margin-top:${26 * s}px">Source: <b>${esc(f.source)}</b></div>` : ""}
  </div>${foot(ctx, s)}</body></html>`;
}

// A myth is never shown as a plain statement: struck through, grey, labelled.
function mythCover(f, ctx) {
  const { w, h, s } = ctx;
  return `${base({ ...ctx, bg: "white" })}
  ${bubble(520 * s, w - 360 * s, h - 600 * s - ctx.safe.bottom, "opacity:.8")}
  <div class="frame" style="justify-content:center">
    <div class="kicker">${esc(f.kicker || "Myth")}</div>
    <div style="margin-top:${44 * s}px;font-size:${26 * s}px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:${C.raspberry}">Myth</div>
    <h1 style="font-size:${hSize(f.headline, s, 104, 54)}px;margin-top:${12 * s}px;max-width:${880 * s}px;color:rgba(23,32,45,.45);text-decoration:line-through;text-decoration-thickness:${6 * s}px;text-decoration-color:${C.raspberry}">${esc(f.headline)}</h1>
    <div class="rule"></div>
    ${f.body ? `<div class="body">${esc(f.body)}</div>` : `<div class="body">Swipe for what the evidence says.</div>`}
  </div>${foot(ctx, s)}</body></html>`;
}

/** Pick a layout for frame i of a piece. */
export function renderFrame(piece, f, ctx) {
  const last = ctx.index === ctx.total - 1 && ctx.total > 1;
  if (ctx.w > ctx.h) return wide(f, ctx);
  if (last) return cta(f, ctx);
  if (f.stat_value) return stat(f, ctx);
  const t = piece.template;
  if (ctx.index === 0) {
    if (/myth/i.test(f.kicker || "") || (t.startsWith("myth_reality") && !/reality/i.test(f.kicker || ""))) return mythCover(f, ctx);
    if (t === "founder_pov_quote") return quote(f, ctx);
    if (t === "poll_question") return question(f, ctx);
    if (t === "myth_reality" && f.body) return myth(f, ctx);
    if (t === "cta_invite" && ctx.total === 1) return cta(f, ctx);
    return cover(f, ctx);
  }
  if (t === "checklist_selfdiagnosis") return checklistItem(f, ctx);
  if (t.startsWith("myth_reality") && /reality:|\|/i.test(f.body || "")) return myth(f, ctx);
  return content(f, ctx);
}

export { base, bubble, esc, G, C, hSize };
