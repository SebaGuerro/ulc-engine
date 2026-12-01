#!/usr/bin/env node
// Engine worker for the ULC Engine app. Runs on ULC's Mac (long AI runs never happen inside Vercel).
// Claims one queued job at a time from the app, runs the engine scripts, and publishes the results back.
//
//   node scripts/app_worker.mjs            keep watching (checks every 20 s; stop with Ctrl-C)
//   node scripts/app_worker.mjs --once     run at most one job, then exit
//
// Job "assessment": download the uploaded documents → intake.mjs (+ the answers typed in the app)
//   → exit 3: publish the open questions, job = waiting_answers
//   → exit 0: run_v75.mjs (V7.5 run 1, founder report gate, interview brief) → publish → job = done, stage = assessed
// Exit codes of the scripts are kept on the job. Logs: clients/<slug>/logs/job_<id>.log (local only).
import fs from "node:fs";
import os from "node:os";
import { spawn } from "node:child_process";
import { loadEnv } from "./lib/llm.mjs";
import { api, appUrl, collectDocuments, clientInfo, publish } from "./lib/app_publish.mjs";

loadEnv();
const once = process.argv.includes("--once");
const WORKER = `${os.hostname()}:${process.pid}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Run a script, tee to the log, send a heartbeat every 30 s, stop if the job was cancelled in the app. */
function run(jobId, log, args, step) {
  return new Promise((resolve) => {
    fs.appendFileSync(log, `\n$ node ${args.join(" ")}\n`);
    const child = spawn("node", args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "", cost = 0;
    const onData = (d) => {
      const s = d.toString(); out += s; fs.appendFileSync(log, s);
      for (const m of s.matchAll(/\[usage\].*est\. \$([\d.]+)/g)) cost += Number(m[1]);
    };
    child.stdout.on("data", onData); child.stderr.on("data", onData);
    api("PATCH", `/api/engine/jobs/${jobId}`, { step }).catch(() => {});
    const beat = setInterval(async () => {
      try {
        const r = await api("PATCH", `/api/engine/jobs/${jobId}`, { step });
        if (r?.cancelled) { fs.appendFileSync(log, "\n[cancelled in the app]\n"); child.kill("SIGTERM"); }
      } catch { /* network blip: keep going */ }
    }, 30_000);
    child.on("close", (code) => { clearInterval(beat); resolve({ code: code ?? 1, out, cost }); });
  });
}

const lastLines = (s, n = 6) => s.trim().split("\n").filter((l) => !l.startsWith("[usage]")).slice(-n).join("\n");

async function assessment({ job, client, materials }) {
  const slug = client.slug, dir = `clients/${slug}`;
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) throw new Error(`bad slug ${slug}`);
  fs.mkdirSync(`${dir}/logs`, { recursive: true });
  const log = `${dir}/logs/job_${job.id}.log`;
  const patch = (b) => api("PATCH", `/api/engine/jobs/${job.id}`, b);
  let cost = 0;
  const end = async (status, code, msg, extra = {}) => {
    await patch({ status, exitCode: code, message: msg, costUsd: cost.toFixed(2), ...extra });
    console.log(`  ${status} (exit ${code}, $${cost.toFixed(2)}): ${msg.split("\n")[0]}`);
  };

  // 1. documents (only the ones the engine doesn't have yet)
  await patch({ step: "downloading the documents" });
  const inbox = `${dir}/.app_inbox/${job.id}`;
  fs.mkdirSync(inbox, { recursive: true });
  // "Already known" = registered in the founder record (not merely present in inputs/: a run that failed
  // mid-intake leaves copies there that the record never registered, and those must be passed in again).
  const recPath = `${dir}/founder_record.json`;
  const registered = fs.existsSync(recPath) ? JSON.parse(fs.readFileSync(recPath, "utf8")).intake?.materials || [] : [];
  const existing = new Set(registered.map((m) => m.path.replace(/^inputs\//, ""))
    .filter((f) => fs.existsSync(`${dir}/inputs/${f}`)).map((f) => `${f}:${fs.statSync(`${dir}/inputs/${f}`).size}`));
  let fresh = 0;
  for (const m of materials) {
    const name = (m.filename || m.id).replace(/[^A-Za-z0-9._-]+/g, "_").slice(-120);
    if (existing.has(`${name}:${m.sizeBytes}`)) continue;
    const r = await api("GET", `/api/engine/files/${m.id}`);
    fs.writeFileSync(`${inbox}/${name}`, Buffer.from(await r.arrayBuffer()));
    fresh++;
  }

  // 2. intake
  const p = client.profile || {};
  const a = ["scripts/intake.mjs", "--slug", slug];
  if (!fs.existsSync(`${dir}/founder_record.json`)) {
    a.push("--name", p.name || "", "--email", p.email || "", "--company", p.company || client.name, "--country", client.country || "DE",
      "--language", p.language || "en", "--source", p.source || "other");
    if (p.role) a.push("--role", p.role);
    if (p.referrer) a.push("--referrer", p.referrer);
  }
  if (client.synthetic) a.push("--synthetic");
  if (fresh) a.push("--materials", inbox);
  const answers = job.input?.answers;
  if (answers && Object.keys(answers).length) {
    fs.writeFileSync(`${inbox}/answers.json`, JSON.stringify(answers, null, 2));
    a.push("--answers", `${inbox}/answers.json`);
  }
  const intake = await run(job.id, log, a, "reading the documents and pre-filling the intake");
  cost += intake.cost;
  const info = clientInfo(slug, { slug, name: client.name, flow: "A" });
  if (intake.code === 6) return end("blocked", 6, lastLines(intake.out));
  if (intake.code === 3) {
    await publish(info, collectDocuments(slug));
    return end("waiting_answers", 3, "The documents don't answer every required question. Answer the open questions to continue.");
  }
  if (intake.code !== 0) return end("failed", intake.code, lastLines(intake.out));

  // 3. V7.5 run 1 (+ founder report gate + interview brief)
  const v = await run(job.id, log, ["scripts/run_v75.mjs", "--client", slug], "V7.5 assessment (several minutes)");
  cost += v.cost;
  await patch({ step: "publishing the results" });
  await publish(info, collectDocuments(slug));
  if (v.code === 0) return end("done", 0, "Assessment ready: founder report (not released), internal report and interview brief.", { stage: "assessed" });
  if (v.code === 4) return end("done", 4, "Internal report and interview brief are ready. The founder report was BLOCKED by the section-E check: fix it by hand before anything goes to the founder.", { stage: "assessed" });
  return end(v.code === 6 ? "blocked" : "failed", v.code, lastLines(v.out));
}

console.log(`ULC engine worker ${WORKER} → ${appUrl()}${once ? " (one job)" : ", checking every 20 s"}`);
for (;;) {
  let claim = null;
  try { claim = await api("POST", "/api/engine/jobs/claim", { worker: WORKER }); }
  catch (e) { console.error(`claim failed: ${e.message}`); }
  if (claim) {
    console.log(`${new Date().toISOString()} job ${claim.job.id}: ${claim.job.kind} for ${claim.client.slug}`);
    try {
      if (claim.job.kind === "assessment") await assessment(claim);
      else await api("PATCH", `/api/engine/jobs/${claim.job.id}`, { status: "failed", message: `unknown job kind ${claim.job.kind}` });
    } catch (e) {
      console.error(`  error: ${e.message}`);
      await api("PATCH", `/api/engine/jobs/${claim.job.id}`, { status: "failed", message: `Engine error: ${e.message}`.slice(0, 1000) }).catch(() => {});
    }
    if (once) break;
    continue;
  }
  if (once) { console.log("no queued job"); break; }
  await sleep(20_000);
}
