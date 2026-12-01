# What the ULC Engine costs to run

Prices checked 20 Nov 2026, in USD, excluding VAT. "Measured" means taken from a real run's usage line; "estimate" means it has not run for real yet. First real V7.5 run: InviteTrip, 20 Nov 2026 (see section 2).

## 1. Infrastructure (fixed, per month)

| Item | Today (testing) | Production (founders and clients use it) | Notes |
|---|---|---|---|
| Vercel (the app) | $0, Hobby | **$20**, Pro | Hobby is non-commercial only, so Pro is required before founders or clients use the app. $20 covers 1 deploying seat and includes $20 of usage credit. ULC partners and team sign in with Google: they are app users, not Vercel seats. |
| Fly.io worker | **~$3.70** | ~$3.70 | 1 shared CPU, 512 MB, Frankfurt, always on (price after Fly's 1 Oct 2026 RAM increase). 1 GB is ~$6.70 if ever needed. |
| Fly volume (1 GB, encrypted) | $0.15 | $0.15 | Plus a few cents for daily snapshots (charged since Jan 2026). |
| Neon (database) | $0, Free | $0 at first | Free: 100 compute-hours a month per project. Paid (Launch) is usage-based, ~$0.11 per compute-hour; likely a few dollars a month at ULC's volume. |
| Vercel Blob (founder files) | $0 | ~$0 | 1 GB storage and 10 GB transfer included; then $0.023 per GB a month. A founder's upload is ~5–20 MB. |
| Upstash Redis | $0 | $0 | Free tier (rate limits). |
| Domain | existing | existing | `app.unconventionalleaders.io` would be a CNAME on Cloudflare: no extra cost. |
| **Total** | **≈ $4 / month** | **≈ $24–30 / month** | |

The Fly bill for `ulc-engine-worker` arrives together with `agro-cpr-api` (same Fly account) and can be read per app in the Fly dashboard.

## 2. AI cost per founder (variable)

Claude Opus 5.5: $4 per million input tokens, $20 per million output tokens, cache reads $0.20; web search $0.01 per search.

| Step | Cost | Basis |
|---|---|---|
| Intake (read documents, pre-fill answers) | $0.05–0.15 for a PDF deck; **$0.70 measured** for 13 full-page screenshots (44 slices) | InviteTrip, 20 Nov 2026: 92K input / 16K output tokens |
| V7.5 run 1 (founder report + internal report, web search) | **$1–3** with a PDF deck (estimate); **$3.90 per attempt measured** with 44 screenshot slices | InviteTrip, 20 Nov 2026: 655K input / 58K output tokens and 12 searches per attempt, ~10 minutes. The screenshots are re-sent at every search step; caching them is the next saving |
| Interview brief | $0.13 | measured (Pocket) |
| **Free assessment (what "Start the assessment" does)** | **≈ $1.50–3.50** | |
| Follow-up interview (text) | $0.50–1.50 | measured $0.66 (test interview) |
| V7.5 run 2 (for the review call) | $1–3 | estimate |
| **Full founder journey** | **≈ $3–8** | |

Storage and compute per founder are under $0.01.

## 3. Monthly campaign work (for comparison)

ULC's own month (Flow B), measured in November–December 2026:

| Item | Cost |
|---|---|
| Plan + copy for the month | $6.50 |
| Market dossier delta | $2–4 (estimate) |
| Bet reviews (2) | ~$0.70 |
| Rendering | $0 (local) |
| **ULC month** | **≈ $10–11** |

Client campaigns (Flow A, ICP-probe mode) are not built yet. Expect a similar order of magnitude per client per month.

## 4. Example: a month with 20 assessments

Infrastructure $24–30 + 20 × $1.50–3.50 + ULC's month $10–11 ≈ **$65–110 a month**, of which AI is the larger, variable part.

## Sources
- Fly.io pricing and the 2026 update: https://fly.io/docs/about/pricing/ · https://fly.io/pricing-update/
- Vercel Pro: https://vercel.com/docs/plans/pro-plan
- Vercel Blob: https://vercel.com/docs/vercel-blob/usage-and-pricing
- Neon: https://neon.com/pricing
- Claude pricing: https://platform.claude.com/docs/en/about-claude/pricing
