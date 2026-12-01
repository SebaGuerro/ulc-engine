# P6 runbook: the learning loop

Every month, the loop answers three questions before the next plan is written:
1. **What happened?** Results pull: each post's Metricool figures, plus the leads log.
2. **Which bets worked?** Bet review: each bet is checked against the kill and scale criteria it was given before launch (Annie Duke: judge the decision, not the outcome).
3. **What changed in the market?** Delta dossier: a refresh of the previous dossier, not a redo.

Next month's plan has to cite each of last month's bets, using the verdicts from the review. `plan_qa.json` flags any gap.

## Monthly timeline (example: December results → January plan)

| When | Step | Command | Cost |
|---|---|---|---|
| From day 1 of the month | Log replies, DMs, assessment starts, bookings and sign-ups in `results/events.csv` | `node scripts/metrics_pull.mjs --client ulc --month 2026-12 --init` (once) | $0 |
| About day 15 | Export Metricool per-post analytics for each network into `results/` | Manual export (see the README in `results/`) | $0 |
| About day 15 | Pull results | `node scripts/metrics_pull.mjs --client ulc --month 2026-12` | $0 |
| About day 15 | Bet review (interim, before the next plan) | `node scripts/bet_review.mjs --client ulc --month 2026-12` | ~$0.35 |
| About day 15 | Delta dossier | `node scripts/market_delta.mjs --client ulc --from clients/ulc/market/2026-11 --month 2026-12 --review clients/ulc/campaigns/2026-12/results/bet_review.json` | ~$3–5 (15 searches) |
| By day 18 | Next month's plan (reads the review and the delta automatically) | `node scripts/plan_month.mjs --client ulc --month 2027-01 --dossier clients/ulc/market/2026-12` | ~$6.50 incl. copy |
| After month end | Final review of the full month (for the record and the next plan) | rerun `metrics_pull` + `bet_review` | ~$0.35 |

The pack has to be ready by day 20, which is before the month ends. So the January plan uses an **interim** review, with data to about day 15. The final review after month end feeds February.

## The leads log (`results/events.csv`)

- One row per event that came from a post. Columns: `date, type, piece, channel, persona, qualified, contact_ref, source, note`.
- `piece` is the post id carried in the link's `utm_content`, for example `2026-12-03_linkedin`. For replies and DMs, it's the post they reacted to. Leave it empty if unknown; the event still counts for its channel.
- `qualified`: a person judges each reply or DM against the persona definition. Unjudged rows count as "unknown", and the review will not SCALE on them.
- **Privacy:** `contact_ref` is the CRM id only. Rows with an email, @handle or phone number are refused, and the pull stops (exit 6).
- Later the app fills this log automatically: website form submissions with their UTM fields, and bookings. **To confirm with the website:** the unconventionalleaders.io form must keep `utm_content` when someone starts the assessment, otherwise starts can't be traced to a post.

## What the checks guarantee

- **Every figure in the review comes from the computed table.** Each one is checked against the metric map; a mismatch triggers a repair pass, then exit 2.
- **SCALE needs its scale criterion met. KILL needs its kill criterion met.**
- **A bet with under 60% of its planned posts published is INSUFFICIENT DATA**, whatever the numbers say. It wasn't run as designed.
- **Reach and impressions are context only**, never a success measure.
- **Delta dossier:** every new market claim needs a source actually retrieved during the refresh, otherwise it drops to HYPOTHESIS. A source published before the previous cutoff is discarded. Replaced claims are marked `superseded_by` and leave the proof library. The dossier audit (QA gate 3) then runs on the new folder.

## Matching Metricool rows to posts

- LinkedIn and X posts carry the tagged link in the text: matched by `utm_content`.
- Instagram and TikTok posts have no link (the link is in the bio): matched by date and network. There is one post per network per day.
- Metricool's export headers were not verified against a real export. If a column isn't picked up, add its header to `metricool_header_aliases` in `config/learning_loop.json`. A row that matches no planned post is listed in `metrics.json` under `unmatched_posts`.
