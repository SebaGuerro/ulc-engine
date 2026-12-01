# Plan: the ULC Engine app (step 1, the shell)

Status: **approved direction, 18 Nov 2026.** Nothing is built yet.

**Decisions (18 Nov 2026):**
- Host in the existing Vercel project `ulc-review` (team "up-to"). The app is built on *preview* deployments; production stays the current portal until the December review closes (24 Nov), then the app is promoted.
- Later the app moves to a ULC-specific repository and Vercel team. So the app lives in its own git repository from day one, outside OneDrive (`~/ulc-engine-app`, since OneDrive sync made builds slow), with no secrets or confidential files committed; the move is then a push plus a new Vercel link.
- "up-to" needs Pro before founders or clients use the app.

## Where this is going
One web app for everything, separated by client:
- **ULC workspace** (this step): a client list, one page per client, and the review queue.
- **Founder intake** (step 2), started from the website.
- **Founder area** (step 3): report, interview, booking.

ULC itself is one client in the list. The engine scripts stay the "engine room" at first. A small bridge script publishes their results into the app, and the heavy jobs move into the app later.

## What step 1 delivers
1. **Sign-in for the ULC team** with Google accounts, limited to a list of allowed emails. Each person has a role:
   - **Partner:** everything.
   - **Team:** everything except settings.
   - **Compliance:** only the compliance review queue.
   - **Founder:** reserved for step 3; no access to the workspace.
2. **Client list:** name, flow (A client / B ULC), stage (intake → assessed → interviewed → client → G01 → G02), regulated flag, next due date, open review items.
3. **Client page**, with tabs:
   - **Overview:** stage, contacts, timeline of events.
   - **Intake & materials:** answers with where each came from, uploaded files (read-only in step 1).
   - **Assessment:** V7.5 internal report, founder report, interview brief, run 2. Rendered from Markdown, with a "who can see this" label on each document.
   - **Interview:** transcript, founder summary, call brief. Read-only.
   - **Market:** research report and summary.
   - **Campaigns:** one row per month → the **review queue** (today's portal, moved in) → Metricool export status.
4. **Bridge script** `publish_to_app.mjs --client <slug> [--month]`: uploads a client's records, documents and pack from this Mac to the app through a signed admin API. Running it twice uploads nothing new.
5. **Audit log** of decisions, and of who opened a confidential document.

## How it's built (recommendation)

| Part | Choice | Why |
|---|---|---|
| Framework | **Next.js** on Vercel, **EU region (Frankfurt)** | Many pages, sign-in, per-client access checks on the server. Today's portal is only about 560 lines, so porting it is quick |
| Sign-in | Auth.js with Google, email allow-list + roles in the database | No passwords to manage; ULC already uses Google Workspace |
| Database | **Postgres (Neon, EU)** through the Vercel marketplace | Clients, people, stages, documents, campaigns, decisions, audit log. Replaces the Redis store for decisions |
| Files | **Vercel Blob (private)**: materials, reports, renders, videos | Served only through the app after an access check. Copies to Google Drive come later (as decided in P0) |
| Redis (Upstash) | Kept, for rate limits and job status | Already connected |
| Background jobs | Not in step 1. Step 2 picks the queue (V7.5 runs take minutes). Video rendering stays on a worker | Choose with the real V7.5 run times in hand |

## Who can see what (enforced on the server, not just hidden on screen)
- Every database query and file read is limited to one client and checked against the person's role.
- **Visibility label** on each document:
  - `internal`: V7.5 internal report, weakness map, call brief, section E. Partners and team only.
  - `founder`: founder report, interview summary. Visible to the founder in step 3, only after a partner releases it.
  - `review`: campaign pieces.
- Compliance users see only the regulated pieces of the campaigns they are assigned to.
- Same rules as today: `noindex` everywhere, sign-in cookies that scripts can't read, and file links that expire after a few minutes instead of public addresses (except approved media for Metricool, as now).
- Pocket and other confidential material is never shown outside its own client page.

## Timing for the review portal (important)
Reviewers are working in **ulc-review.vercel.app** now; Compliance is due 22 Nov and ULC is due 24 Nov. **Do not move December mid-review.** The shell goes live with the decisions already pulled, and the January pack is the first month reviewed inside the app. The old portal is switched off after that.

## Step 2 preview: intake from the website
- The site (unconventionalleaders.io) is a custom-coded site on Cloudflare. Its "Initial commercial review" form already:
  - takes up to 3 PDFs;
  - uses Cloudflare's bot check;
  - posts to the site's own `/api/submissions`, which emails the submission on.
- **Recommended:** keep the site's form and design. Change `/api/submissions` so it also sends the submission to the app's intake API, server to server, with a shared secret. The app then creates the client and starts the assessment.
- **Alternative:** a "Start your assessment" button linking to the app's own intake page. This needs no changes to the site's code.
- Either way, the form needs the new consent text and the approved privacy notice first.

## Milestones for step 1

| # | Delivers | Done when |
|---|---|---|
| S1 | Project, EU region, database, Google sign-in, roles, empty client list | You and one partner can sign in; someone not on the list cannot |
| S2 | Client pages + document viewer + `publish_to_app.mjs` | ULC, the test founder (LabLoop) and Pocket (internal only) visible, with access rules tested per role |
| S3 | Review queue moved in (two-step order, comments, suggested edits, due dates) + export status | The December decisions show identically; a dry-run January review works end to end |
| S4 | Hardening: audit log, rate limits, access tests per role, backups, domain | Security checklist passes; the old portal can be retired |

## Running cost (estimates; I'll check current prices before you sign up)
- **Vercel Pro:** needed for commercial use (Hobby is non-commercial); per-member pricing.
- **Neon:** free tier to start, then a small monthly plan.
- **Blob storage:** a few euros a month at this volume.

Add these three to the privacy notice's list of recipients (Vercel, Neon, Blob storage). The draft currently names Vercel only for internal tools.

## Decisions needed before S1
1. **Address:** `app.unconventionalleaders.io`, recommended (DNS is on Cloudflare, so it's one CNAME record), or a Vercel address for now.
2. **Who signs in, and with which emails:** the 3 partners, the team, and the compliance partner (still to be named).
3. **Vercel account:** upgrade the "up-to" team to Pro, or create a separate ULC team. Separate is cleaner if ULC is its own business.
4. **For step 2:** who maintains the website's code, and whether I can get access to it (repo or Cloudflare project).
