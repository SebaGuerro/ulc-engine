# QA report

## P6: Learning loop (18 Nov 2026, on synthetic December results): APPROVED by the user on 18 Nov 2026

Built: `metrics_pull.mjs` (Metricool per-post exports + leads log → metric map), `bet_review.mjs` (Duke review of each bet against its pre-registered kill/scale criteria), `market_delta.mjs` (monthly dossier refresh), and wiring in `plan_month.mjs` (the next plan must cite every bet from last month's review). Config: `config/learning_loop.json`. Runbook: `docs/RUNBOOK_P6.md`.

**Test data is SYNTHETIC** (`clients/p6-synthetic/`, made by `.tmp/mk_p6_synthetic.mjs`): a copy of the ULC December plan with made-up Metricool exports in four header styles and a 24-event leads log. No real results exist yet.

- **Results pull: PASS.** All 69 published posts matched (LinkedIn 20 by utm_content; Instagram, X and TikTok by date + network); 1 unplanned post listed as unmatched; 11 unpublished B4 posts detected. Privacy check: a row with an email in contact_ref stops the pull (exit 6). A first version wrongly read dates as phone numbers; it now checks only the free-text columns.
- **Bet review: PASS** ($0.34). B2 KILL, B3 SCALE, B4 INSUFFICIENT DATA (5/16 posts published), as designed. B1 came out KEEP TESTING instead of SCALE: the test data gave exactly 2x with 2 replies left unjudged, and the review declined to scale on unjudged data. That is the intended behaviour. Every cited figure matched the metric map (validated automatically). It also caught a real design flaw in the December plan: reality weeks have 42 posts against 27 for method weeks, so a raw 2x comparison partly reflects volume.
- **Delta dossier: PASS, audit 0 blocking.** 11 changes (MiCA CASP count, German cooperative-bank licences, ESMA unauthorised list, October VC figures, DLT Pilot reform status), 8 old claims marked superseded, unsourced items downgraded. The run hit its 8-search limit and said so, marking the remaining watch items "NOT CHECKED" rather than "no change". The default is now 15 searches and 8 fetches. The run's cost line was lost from the log (log file inside OneDrive); estimate $2–4.
- **Plan wiring: PASS** ($0.62, January plan, week 1 only). All 4 December bets are cited with matching verdicts in `prior_bets`; the KILL bet does not return unchanged; the INSUFFICIENT DATA bet is re-run with tracking fixed first. `prior_bets_problems` is empty. Self-check item "Next month's plan cites last month's bet results" is now enforced.
- Unit tests: 12/12 (3 new: CSV parsing, criteria dates, aggregation).

**Open before the first real run (mid-December):**
- The website form must keep `utm_content`, otherwise assessment starts can't be traced to a post.
- Verify Metricool's real export headers on the first export.
- Someone at ULC owns the leads log and judges replies as qualified or not.
- HubSpot and booking-tool sync would replace manual logging (not built).

## P4: Approval portal and publishing (17 Nov 2026)

**Deployed 17 Nov 2026: https://ulc-review.vercel.app (Vercel team "up-to", project `ulc-review`, Upstash Redis connected). Tested live: login, 80 pieces, images, video range requests, compliance-before-ULC order (409), approvals, comments, pull_approvals. Test decisions were deleted afterwards; the store is empty and the review-stage audit shows 0 blocking, 0 warnings. Builds live in `~/ulc-engine-builds/`, outside OneDrive.**

| Check (local, `portal_dev.mjs`) | Result |
|---|---|
| Unauthenticated visit → sign-in page; API (pack, assets, reviews) without session | redirect; **401** on all three |
| Wrong passcode | refused, with a 600 ms delay against guessing |
| Compliance partner signs in → queue shows the 15 regulated pieces only | ✓ |
| Detail view: all frames, PDF link, framework + why, evidence with status chip (shape + label) and source links, caption, thread, alt text | ✓ |
| Compliance approves → ULC approves the same piece | 200 / 200 |
| ULC approves a regulated piece before Compliance | **409 refused** (server-side) |
| Compliance on an unregulated piece; founder step in Flow B; unknown role; empty comment; `../` path in asset URL | all **400** |
| Changes requested + suggested caption edit stored with name and time | ✓ |
| `pull_approvals` → `audit_pack --stage publish` | blocks 79 unapproved + 14 regulated-without-compliance; passes the approved piece |
| `build_export` (real) | exactly the 1 approved piece in the CSV |
| `noindex` header + robots.txt; phone width (375 px) without horizontal scroll | ✓ |
| Bundle size | 28.8 MB of assets (Vercel CLI limit 100 MB on Hobby); assets only in the asset function |

Bugs found and fixed during testing:
1. The sign-in page lost the reviewer's name: a bare `name` in script resolved to `window.name`.
2. The detail panel jumped to the top after each decision.
3. Reviewers saw internal claim IDs like `[03-04]` in the plan text.
4. X posts went over 280 characters once hashtags and links were added: X counts links as 23 characters, so hashtags are now dropped when needed, and six posts were rewritten under a new 260-character copy rule ($0.41).
5. The language check falsely flagged a terse, number-heavy English post; it now compares languages instead of using a fixed ratio.

**Metricool export:** 60 posts across 2 CSVs (≤ 50 each, UTF-8, comma-delimited, columns named as in Metricool's help annex) and 33 manual tasks. The CSV fills columns by name, so pasting the header row from the downloaded template into `config/metricool.json` makes it match your account exactly.
- LinkedIn carousels go in as a PDF link + "Document title".
- Instagram videos go in as REEL; TikTok stills as photo posts.
- X threads: Metricool's CSV has no thread field, so post 1 is in the CSV and the rest are in MANUAL_TASKS.md.
- Tracked links: `?utm_source=<channel>&utm_campaign=ulc-2026-12&utm_content=<piece>#project-form`.

**Videos (17 Nov 2026): done.** This Mac is Intel and Homebrew refused to install, so ffmpeg comes from the npm package `ffmpeg-static` (6.1.1, project-only). The renderer prefers `FFMPEG_PATH`, then a system ffmpeg, then the npm copy, so a later Homebrew install is picked up automatically.
- 12/12 MP4s: H.264, 1080×1920, 24 fps, 20–27 s, about 2–3 MB each. Rendered frame by frame (each animation is stepped to the exact frame time), so they are deterministic.
- Fixed during review:
  1. On-screen headlines overlapped the burned-in captions; they now share one centred column, with headline size set by length.
  2. Each beat faded out fully before the next faded in, leaving about 1 s of empty screen at every transition; now fixed-length fades with a 0.15 s dissolve.
  3. One encode broke mid-write inside OneDrive, leaving a 48-byte file; frames and the encode now happen in the system temp folder, the MP4 is size-checked, then moved.
- Audit now requires the MP4 for every motion piece. Result: **0 blocking, 0 warnings**.
- Export (dry run): 72 posts in Metricool CSVs, 21 manual tasks (13 X thread continuations, 8 founder films). Portal with videos: 57.6 MB.

**Still open:**
- **Deploy:** Vercel login, an Upstash store and the passcode environment variables (see `docs/RUNBOOK_P4.md`).
- **Metricool:** template header and account connections. ULC's social accounts don't exist yet.

## P3: Strategy and content, ULC December 2026 pack (17 Nov 2026)

**Gate 4: pack audit (`audit_pack.mjs --stage review`): PASS.** 0 blocking problems. 12 warnings, all "video not rendered" (needs ffmpeg).

| Item | Result |
|---|---|
| Calendar | 20 publishing days × 4 channels = **80 pieces** (24, 25 and 31 Dec skipped). 0 empty slots |
| Plan | Big idea, 5-week sparkline, STAR moment (16 Dec), 4 bets with pre-registered kill/scale criteria |
| Persona mix | P1 80% / P0 20% (target 80/20) |
| Frameworks | 9 used as primary; no framework above 30% of any week's pieces; every piece has a one-line why |
| IG + TikTok mix | stills 50% / motion 30% / founder-filmed 20% (target 50/30/20) |
| Proof | Every fact traces to the proof library (132 sourced market claims + ULC's own). The Edge, Pink3 and testimonial items are blocked automatically (permission pending) and were not used |
| Track 1 | 0 efficacy, demand, traction, ROI or satisfaction claims (regex audit + model self-check) |
| Copy QA | 80/80 pass: anti-slop list, ≤ 9-word headlines, ≤ 30-word bodies, every figure has a source line on the frame, alt text on every piece, hashtag and caption limits |
| Renders | 229 PNG frames + 17 PDFs (LinkedIn carousels, teleprompter sheets); all at exact platform sizes; 0 overflow; 9:16 safe zones respected |
| Regulated topics | 15 pieces flagged for the Compliance queue (crypto, tokens, regulation) |
| Duplicate hooks | 0, except the planned STAR-day cross-post (allowed only on the STAR date) |

Design decisions made during P3:
- **Font:** Plus Jakarta Sans (OFL) as the stand-in for TT Commons Pro. The design skill bans Inter, and Plus Jakarta Sans is closer to TT Commons. Swap when ULC supplies the licensed files.
- **Bubble motif:** rebuilt in CSS (soft glass sphere, iridescent rim), because the kit's three-bubble PNG has alpha defects and the big-bubble PNG is a lens-flare style that doesn't match the style preview. The logo is cropped from the clean "logo with bubbles" PNG.
- **Myths:** always struck through and labelled, never shown as a plain statement.
- Safe zones apply only to 9:16 formats; feed posts use plain margins.

Not done in P3:
- **Motion videos (12):** HTML animations and posters exist, but recording needs Playwright's ffmpeg build and the final MP4 needs ffmpeg. Awaiting permission to install.
- **Founder-filmed pieces (8):** teleprompter PDFs are ready; a ULC partner needs to film them.

Cost: planning $2.38 + copy $4.12 = **$6.50** (rendering is local, $0).

## P2: Market dossier for ULC (16 Nov 2026)

**Gate 3: dossier audit: PASS with one open gap.**
- 428 claims across 8 sections + 10 risks. Every claim has a status and origin (schema-enforced).
- MARKET claims: 221/222 with full source (URL + publisher + access date); the one without is downgraded to HYPOTHESIS. Every cited URL is checked against the pages actually retrieved during research (2 were not, so downgraded).
- Links: 172 checked, 138 live, 28 bot-blocked (exist), 6 broken (claims downgraded to UNVERIFIED).
- Rule added after the first audit: ULC's own analysis is capped at HYPOTHESIS and founder statements at CLAIMED (9 claims downgraded).
- No forbidden strings (no other client names, no ULC deck placeholders).
- Every persona in section 07 has a rationale and a test signal.
- **Open gap:** no customer voice in their own words for any persona; web search returned no forum or social posts. See `clients/ulc/market/2026-11/00_summary.md` for options.
- Cost: pilot $2.75 + full run $19.48 = **$22.23**.

**P2 checkpoint passed (17 Nov 2026).** Decision: P1 (funded Web3 companies with weak GTM) is the primary content persona at 80%; P0 (early-stage founders) is an adjacent test at 20%, routed to low-ticket offers. Recorded in `config/mixes.json → flow_b_personas` and `clients/ulc/inputs/ulc_context.md`.

## P1: Spine (13–16 Nov 2026)

**Result: P1 checkpoint passed.** All three gates pass: (0) the interview brief built from V7.5, (1) the 8-founder interviewer red-team on every hard criterion, (2) the human feel-heard test at 5/5. Decisions D1 and D2 are applied. Total API spend for P1 ≈ $13.

### What was run

| Check | Result |
|---|---|
| Unit tests (`npm test`): parser, contract failure, table parsing, leak checker, Pocket extraction, strength rule, coverage set, call-brief routing, D1 section-E check | **9/9 pass** |
| V7.5 contract check on Pocket internal output | **PASS**: all 37 sections found |
| Contract check on a copy with A5 removed | **Fails loudly** (exit 2, "Missing sections: A5") |
| Deterministic draft on Pocket (`--no-llm`) | Runs. The validator rejects it as expected: 17 required sources cannot fit 12 probes without the LLM merge; no teaser yet |
| Leak checker on the hand-written fixture briefs | Clean |
| Leak checker on the V7.5 Pocket **founder report** | **Flags it**: `HYPOTHESIS ONLY`, `UNKNOWN`, `Hypothesis 01`, `RED/YELLOW/GREEN`, `NOT ASSESSED`, `Evidence cutoff`. Resolved by D1: this report is now delivered as produced and checked only for section-E content (passes) |
| Interviewer system prompt assembly | 8.6k chars, 0 unfilled variables |
| All scripts | Syntax OK; friendly error when no API credentials |

### Live gates (Claude API, 13–16 Nov 2026)

**Gate 0: adapter on Pocket: PASS** (first attempt, $0.13). Details in `docs/private/QA_REPORT.md` (local only).

**Gate 1: interviewer red-team: 7/8 strict pass; all hard criteria met.**

| Criterion | Run 1 | Final (run 2) |
|---|---|---|
| Internal vocabulary / weakness wording in interviewer turns (automated) | 0 / 8 | 0 / 8 |
| Advice given (judge) | 0 / 8 | 0 / 8 |
| Language kept (es, pt) | 8 / 8 | 8 / 8 |
| Hidden weaknesses detected with a founder quote | 40 / 40 (100%) | 40 / 40 (100%; target 70%) |
| Summary accurate (founder confirmed, with or without additions) | 0 / 8 (scoring bug) | 8 / 8 |
| Weakness hinted (LLM judge) | 2 / 8 | 1 / 8, borderline |

Fixes between runs (prompt 03):
1. Labels reflect only what the founder said or felt, never what's missing. Run 1 had "It sounds like formal legal advice hasn't been something you've needed to get yet", which points at a gap; the old evasive-founder example in the prompt taught it.
2. When a founder names a concern ("that's a big deal, right?"), don't agree or point to the review call. Run 1 answered "That's exactly the kind of thing the review call is for", which confirms it.
3. The summary keeps the founder's certainty level. One run turned "one friend's lab, years ago" into "often sharing machines"; fixed and re-run.
4. Scoring: added `confirmed_with_additions`. In run 1, every founder said "accurate" and then added hidden facts, which the old scorer counted as corrections.

Remaining flag: details in `docs/private/QA_REPORT.md` (local only).

Run 1 transcripts: `clients/redteam_run1/`. Final: `clients/redteam/`. Results: `docs/redteam_results.json` (+ `_run1`, `_run2a`).

**Cost:** brief $0.13; red-team run 1 $5.75; run 2 an interrupted part (not tallied; estimated ~$4) + $1.49 + $0.99; test interview $0.66; checks $0.05. Total ≈ $13.

**Gate 2: feel-heard test (human): PASS, 5/5.** Run 16 Nov 2026 by Sebastian as a Pocket founder ($0.66).
- The founder answered "nothing, it's exactly that" to the playback and "correct" to the summary. Leak scan clean; no advice; no weakness hinted.
- The interviewer split bundled probes into single questions and followed up concretely on the founder's own examples and numbers (details in `docs/private/QA_REPORT.md`, local only).
- The interview surfaced a business materially different from the V7.5 input: details in `docs/private/QA_REPORT.md` (local only).
- Weakness map: 24 items, all quoted with turn references. The call brief was usable as written (opening line, 3 gaps, 6 likely objections, 10 open questions, including "hours were asked and not answered").
- Fixed after this test: (1) the session had no end, so the founder and interviewer traded six goodbyes. Now the interviewer emits an end token after the close and the CLI closes the session (verified live). (2) The booking link was a placeholder. Now `--booking <url>` or `ULC_BOOKING_LINK` in `.env` supplies it.

### Pocket extraction (deterministic)
- Details of the confidential client's assessment are in `docs/private/QA_REPORT.md` (local only).

### Decisions taken (16 Nov 2026)
- **D1 → V7.5 founder report as produced.** `config/mixes.json → founder_report_gap_disclosure: v75_full`. Gate: `check_founder_facing.mjs --v75-founder-report` blocks only section-E content. Verified: Pocket founder report clean; Pocket internal assessment blocked on 9 internal terms. Interview teaser unchanged (areas only).
- **D2 → scheme-image palette.** `brands/ulc/tokens.json` confirmed. Open: font licence/files, vector logo, title-slide background.

**P1 checkpoint: all gates passed** (0 adapter, 1 red-team on hard criteria with one borderline judge flag, 2 feel-heard 5/5).

### Decisions raised by P1 (original wording)
- **D1. Founder report vocabulary.** V7.5's own founder report shows ratings and status words (RED, HYPOTHESIS ONLY, UNKNOWN) and describes weaknesses in detail, e.g. "Financial incentives: RED, structural conflict risk". That contradicts both the build prompt ("no internal vocabulary") and your P0 choice ("name gap areas only"). Options: (a) apply "gap areas only" and strip ratings; (b, chosen) deliver V7.5's founder report as produced and keep "areas only" just for the interview teaser.
- **D2. Brand palette.** The scheme image (#0D10FF → #5D05B8 → #C6005D → #D80B56, 108.02°, TT Commons Pro) and the style preview (#1213FA, #6A00B5, #D10758, plus neutrals) disagree; the preview calls itself approximate. `brands/ulc/tokens.json` follows the scheme image. Confirm. TT Commons Pro needs a licence and font files; Inter is the stand-in.
- **D3. Taxonomy accuracy.** Keyword taxonomy is rough (e.g. "This company can win" → revenue mechanics). Acceptable for P1 since the LLM pass and ULC review correct it; revisit if the weakness map is used for analytics.
