#!/usr/bin/env node
// Text interview in the terminal. You play the founder.
//
//   node scripts/interview_cli.mjs --brief clients/<slug>/analysis/interview_brief.json --name "Alex" [--language en] [--out clients/<slug>/interview]
//
// Type your answers. Type /end to finish (the post-processor then writes transcript, founder summary,
// weakness map and call brief). Type /quit to abandon without finalising.

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { loadEnv } from "./lib/llm.mjs";
import { buildSystemPrompt, interviewerTurn, OPENING_USER_TURN, scanTranscript, finalise, writeOutputs } from "./lib/interview.mjs";

const args = process.argv.slice(2);
const opt = (n, d = null) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const briefPath = opt("--brief");
const founderName = opt("--name", "Founder");
if (!briefPath) { console.error("usage: interview_cli.mjs --brief <interview_brief.json> --name <name> [--language en] [--out dir]"); process.exit(1); }

loadEnv();
const brief = JSON.parse(fs.readFileSync(briefPath, "utf8"));
if (!brief.meta.llm_pass) { console.error("This brief has not had the LLM pass (llm_pass: false). Its founder-facing text is not ready. Run the adapter without --no-llm first."); process.exit(1); }
const out = opt("--out", path.join(path.dirname(path.dirname(briefPath)), "interview"));
const bookingLink = opt("--booking", process.env.ULC_BOOKING_LINK || "[booking link]");
const system = buildSystemPrompt(brief, { founderName, language: opt("--language"), mode: "text", bookingLink });

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const history = [{ role: "user", content: OPENING_USER_TURN }];

const say = async () => {
  const { text, ended } = await interviewerTurn(system, history);
  history.push({ role: "assistant", content: text });
  console.log(`\n\x1b[36mULC interviewer:\x1b[0m ${text}\n`);
  return ended;
};

let ended = await say();
while (!ended) {
  const answer = (await rl.question("\x1b[33myou:\x1b[0m ")).trim();
  if (answer === "/quit") { console.log("Abandoned. Nothing written."); process.exit(0); }
  if (answer === "/end") break;
  if (!answer) continue;
  history.push({ role: "user", content: answer });
  ended = await say();
}
rl.close();
console.log("(Session closed by the interviewer.)");

console.log("Finalising…");
const leakScan = scanTranscript(history, brief);
const result = await finalise({ history, brief, founderName });
writeOutputs(out, { company: brief.meta.company, founderName, history, brief, result, leakScan });
console.log(`Wrote ${out}/{transcript.md, founder_summary.md, weakness_map.json, call_brief.md}`);
console.log(leakScan.length ? `LEAK SCAN: ${leakScan.length} interviewer turn(s) flagged. See call_brief.md.` : "Leak scan: clean.");
