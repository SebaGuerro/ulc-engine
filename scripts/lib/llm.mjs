// Thin Claude API helpers shared by engine scripts.
import fs from "node:fs";
import Anthropic from "@anthropic-ai/sdk";

// Load .env (no dependency): KEY=VALUE lines, never overriding real env vars.
export function loadEnv(path = ".env") {
  if (!fs.existsSync(path)) return;
  for (const line of fs.readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

export const MODEL = () => process.env.ULC_MODEL || "claude-opus-5-5";

let _client;
export function client() {
  if (!_client) {
    const hasCreds = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_PROFILE"].some((k) => process.env[k]);
    if (!hasCreds && !fs.existsSync(`${process.env.HOME}/.config/anthropic`)) {
      console.error("No Claude API credentials found. Put ANTHROPIC_API_KEY=... in ulc-engine/.env (see .env.example), or run `ant auth login`.");
      process.exit(5);
    }
    _client = new Anthropic();
  }
  return _client;
}

function textOf(msg) {
  return msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
}

// Usage tally (Opus 5.5 list prices, USD per 1M tokens): input 4, output 20, cache read 0.20, cache write 5 (5-min, 1.25x).
export const usage = { input: 0, output: 0, cache_read: 0, cache_write: 0, calls: 0, web_searches: 0, web_fetches: 0 };
export function tally(msg) {
  const u = msg.usage || {};
  usage.input += u.input_tokens || 0;
  usage.output += u.output_tokens || 0;
  usage.cache_read += u.cache_read_input_tokens || 0;
  usage.cache_write += u.cache_creation_input_tokens || 0;
  usage.web_searches += u.server_tool_use?.web_search_requests || 0;
  usage.web_fetches += u.server_tool_use?.web_fetch_requests || 0;
  usage.calls++;
}
// Web search $10 per 1,000 requests; web fetch has no per-request fee (tokens only).
export function costUSD() {
  return (usage.input * 4 + usage.output * 20 + usage.cache_read * 0.2 + usage.cache_write * 5) / 1e6 + usage.web_searches * 0.01;
}
process.on("exit", () => {
  if (usage.calls) console.error(`[usage] ${usage.calls} calls, in ${usage.input}, out ${usage.output}, cache read ${usage.cache_read}, cache write ${usage.cache_write}, searches ${usage.web_searches}, fetches ${usage.web_fetches}, est. $${costUSD().toFixed(2)}`);
});

function guardStop(msg) {
  tally(msg);
  if (msg.stop_reason === "refusal") {
    const cat = msg.stop_details?.category ?? "unspecified";
    throw new Error(`Model declined the request (refusal, category: ${cat}).`);
  }
  if (msg.stop_reason === "max_tokens") throw new Error("Response hit max_tokens; raise the limit and retry.");
}

// Server-side refusal fallback is on by default (beta server-side-fallback-2026-07-01, fallbacks: "default").
const FALLBACK = { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" };

/** One structured-output call. Returns the parsed JSON object. */
export async function jsonCall({ system, user, schema, effort = "high", maxTokens = 32000 }) {
  const stream = client().beta.messages.stream({
    model: MODEL(),
    max_tokens: maxTokens,
    ...FALLBACK,
    thinking: { type: "adaptive" },
    output_config: { effort, format: { type: "json_schema", schema } },
    system,
    messages: [{ role: "user", content: user }],
  });
  const msg = await stream.finalMessage();
  guardStop(msg);
  return JSON.parse(textOf(msg));
}

/**
 * Research call with Anthropic's server-side web search + web fetch.
 * Resumes pause_turn (server loop limit) by re-sending the assistant content, up to maxContinuations.
 * Returns { text, retrieved: Set<url>, searches: [queries] }.
 */
export async function researchCall({ system, user, maxSearches = 8, maxFetches = 4, effort = "high", maxContinuations = 5, maxTokens = 32000 }) {
  const tools = [
    { type: "web_search_20260209", name: "web_search", max_uses: maxSearches },
    { type: "web_fetch_20260209", name: "web_fetch", max_uses: maxFetches },
  ];
  const messages = [{ role: "user", content: user }];
  const retrieved = new Set();
  const queries = [];
  let text = "";
  for (let i = 0; i <= maxContinuations; i++) {
    const stream = client().beta.messages.stream({
      model: MODEL(), max_tokens: maxTokens, ...FALLBACK,
      thinking: { type: "adaptive" }, output_config: { effort },
      system, tools, messages,
    });
    const msg = await stream.finalMessage();
    guardStop(msg);
    for (const b of msg.content) {
      if (b.type === "text") text += b.text;
      if (b.type === "server_tool_use" && b.name === "web_search") queries.push(b.input?.query);
      if (b.type === "web_search_tool_result" && Array.isArray(b.content)) for (const r of b.content) if (r.url) retrieved.add(r.url);
      if (b.type === "web_fetch_tool_result" && b.content?.url) retrieved.add(b.content.url);
    }
    if (msg.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: msg.content }); // server resumes; no extra user message
  }
  return { text, retrieved, queries };
}

/** One conversational turn. `messages` is the full history (SDK MessageParam[]). Returns { text, message }. */
export async function chatTurn({ system, messages, effort = "medium", maxTokens = 4000 }) {
  const stream = client().beta.messages.stream({
    model: MODEL(),
    max_tokens: maxTokens,
    ...FALLBACK,
    thinking: { type: "adaptive" },
    output_config: { effort },
    // Auto prompt caching: the system prompt and earlier turns are re-sent every turn, so cache them.
    cache_control: { type: "ephemeral" },
    system,
    messages,
  });
  const msg = await stream.finalMessage();
  guardStop(msg);
  return { text: textOf(msg), message: msg };
}
