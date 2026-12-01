# Runbook: founders in the app (S2)

Status, 19 Nov 2026: built and deployed to the preview, https://ulc-engine-preview.vercel.app.

## How it works
1. **New founder** (Clients → New founder): company, founder, email, country, source. Until the privacy notice is approved, only test founders ("Test data") can be created. The app refuses real ones, the same rule as `intake.mjs`.
2. **Upload documents** (Intake & materials): deck, one-pager, financials. They go straight into private storage (Vercel Blob, Frankfurt). Downloads only work for signed-in partners and team, and each download is logged.
3. **Start the assessment.** This queues a job. The engine worker on Fly.io picks it up within 20 seconds (no Mac needed):
   - it downloads the documents and runs `intake.mjs`;
   - if a required question is still open (the 3–6 month goal), the job stops at **Waiting for founder answers**. The open questions appear under Intake & materials; type the founder's answers and continue;
   - it runs `run_v75.mjs` (V7.5 run 1, the section-E gate on the founder report, the interview brief);
   - it publishes the results: Assessment tab (founder report, internal report), Interview tab (brief), Intake & materials (intake answers, founder message).
4. Nothing reaches the founder automatically. The founder report is marked "not released"; founder access comes with step 3.

## The worker (Fly.io, since 20 Nov 2026)
Runs on Fly.io as app `ulc-engine-worker` (account "personal", next to `agro-cpr-api`), Frankfurt, 1 shared CPU, 512 MB, always on. No public address: it only calls the app.
- **Encrypted volume** `ulc_data` (1 GB) at `/data`: `clients/` (each founder's engine state between runs) and `secret/` (the V7.5 prompt, readable only by the worker user). Neither is ever in the image: `.dockerignore` is an allow-list (`scripts`, `config`, `schemas`, `prompts` minus V7.5).
- **Secrets** (Fly): `ANTHROPIC_API_KEY`, `ENGINE_TOKEN`, `APP_URL`, `ULC_MODEL`, imported from `ulc-engine/.env`.
- **Files:** `deploy/fly/Dockerfile`, `deploy/fly/start.sh`, `deploy/fly/fly.toml`.

| Task | Command (from `ulc-engine/`) |
|---|---|
| Deploy after changing engine scripts | `fly deploy . --config deploy/fly/fly.toml --dockerfile deploy/fly/Dockerfile --remote-only --ha=false` |
| Live logs | `fly logs -a ulc-engine-worker` |
| A job's full log | `fly ssh sftp get /data/clients/<slug>/logs/job_<id>.log -a ulc-engine-worker` |
| Status / restart | `fly status -a ulc-engine-worker` · `fly machine restart <id> -a ulc-engine-worker` |
| New V7.5 prompt version | `fly ssh sftp put prompts/02_pmf_assessment_v7_5.md /data/secret/02_pmf_assessment_v7_5.md -a ulc-engine-worker` (remove the old file first), then restart |
| Rotate the API key or engine token | update `.env` (and Vercel for the token), then `grep -E '^(ANTHROPIC_API_KEY\|ENGINE_TOKEN\|APP_URL\|ULC_MODEL)=' .env \| fly secrets import -a ulc-engine-worker` |
| Out of memory on a huge upload | `fly scale memory 1024 -a ulc-engine-worker` (about +$3/month) |

- Runs one job at a time. If it stops mid-run, the app shows "No sign of life for over 10 minutes": cancel the job and start it again.
- **The Mac worker** (`node scripts/app_worker.mjs`) still works as a backup, but don't run both: each keeps its own `clients/` state, so a founder's answers or files would be split between them.
- Cost per assessment: about $2–4 in Claude usage (see `docs/COSTS.md`). The app shows each job's cost.

## Publishing existing engine results
```
node scripts/publish_to_app.mjs --client <engine slug> [--name "..."] [--flow A|B] [--dry-run]
```
Idempotent: unchanged documents are skipped, changed ones become a new version. What goes up, and who sees it, is defined in `scripts/lib/app_publish.mjs`:
- **Founder can see once released:** founder report, interview summary for the founder.
- **ULC only:** everything else (V7.5 internal report, interview brief, transcript, call brief, weakness map, intake answers, market dossier, campaign calendars, bet reviews).
- **Never uploaded:** raw model outputs, research logs, the V7.5 prompt, and engine-side source materials.

## Access rules (enforced on the server for every page, file and action)
| Role | Sees |
|---|---|
| Partner | Everything, plus the Team page |
| Team | Everything except the Team page |
| Compliance | Only clients they're assigned to, and only "review" documents (campaign pieces, from S3) |
| Founder | Only their own client, and only documents a partner has released (step 3) |

The engine talks to the app with a shared secret (`ENGINE_TOKEN`, in the engine's `.env` and in Vercel). Without it, the engine endpoints answer 404. Rotate it with `sh scripts/set_engine_token.sh`, then redeploy the app.

## Published so far (19 Nov 2026)
- `test-labloop`: 6 documents. `pocket-dryrun` (ULC only): 6. `ulc`: market dossier 2026-11 and the December calendar (11).
