# Runbook: P5, the Flow A pilot (one real client founder)

Status, 18 Nov 2026: **prepared, not started.** The V7.5 prompt arrived on 18 Nov and is in the slot. Two inputs are still missing: the approved privacy notice and a pilot founder (section 1).

## 1. What unblocks P5

| # | Needed | From | Where it goes |
|---|---|---|---|
| 1 | ~~V7.5 prompt text~~ **Done 18 Nov 2026** (pasted by Sebastian; gitignored, never deployed) | — | `prompts/02_pmf_assessment_v7_5.md` |
| 2 | **Approved privacy notice** and consent text, published on the site | ULC's lawyer, starting from `docs/PRIVACY_NOTICE_DRAFT.md` | Set `config/flow_a.json → privacy_notice.version` and `approved_by_legal: true` |
| 3 | **Pilot founder** who agrees to take part | A ULC partner | Section 3 |

Until 2 is done, `intake.mjs` refuses real founders (exit 6).

### Answers the prompt itself gave (18 Nov 2026)
- V7.5 writes **both reports in one run**: OUTPUT 1 is the founder report, OUTPUT 2 the internal report. `run_v75.mjs` splits them in either order.
- There are no PROBLEM-VALIDATED / DEMAND-VALIDATED labels. V7.5 uses the claim statuses SUPPORTED, PARTIALLY SUPPORTED, CONTRADICTED, CLAIMED, ASSUMED and UNKNOWN, and the provenance labels up to CUSTOMER-SUPPORTED and COMMERCIALLY VALIDATED. The engine was renamed to match (`config/evidence_labels.json`, `tracks.json`, the claim schema, prompt 05 and the leak checks).
- **D3 / release gates:** V7.5 holds sales-focused social content and product-refinement advice until real customer evidence exists. The client ICP-probe phase already matches this: neutral research and recruitment content only, no traction or benefit claims. Client campaigns must read the internal report's D8 (current permitted stage) before planning.

## 2. The pilot run, step by step

| Step | Command / action | Exit codes |
|---|---|---|
| 1. Intake | `node scripts/intake.mjs --slug <slug> --name "…" --role … --email … --company … --country DE --source referral --referrer "<partner>" --materials <folder> [--links url]` | 0 ready · 3 waiting on founder · 6 blocked |
| 2. Send the founder message | `clients/<slug>/intake/founder_message.json`: confirm pre-filled answers, ask the open ones. Fill in `{{start_now}}` / `{{book}}` | person |
| 3. Founder's replies | Save as `answers.json` (`{"q4": "...", "q1": "ok", ...}`), then `node scripts/intake.mjs --slug <slug> --answers answers.json` | must exit 0 (Q4 confirmed) |
| 4. V7.5 run 1 | `node scripts/run_v75.mjs --client <slug>` → internal report, founder report (section-E gate), interview brief (leak check) | 0 · 2 contract failed twice · 4 founder report blocked |
| 5. Partner check | A partner reads `analysis/v75_run_1.md` and `founder_report.md` before anything goes out (pilot rule, even when the gates pass) | person |
| 6. Deliver the report | Send `analysis/founder_report.md` with the interview offer | person |
| 7. Interview | `node scripts/interview_cli.mjs …` (text; voice is not built yet) → transcript, founder summary, weakness map, call brief | |
| 8. V7.5 run 2 | `node scripts/run_v75.mjs --client <slug> --run 2` → `v75_run_2.md` for the review call | |
| 9. Review call | The partner uses `v75_run_2.md` and `interview/call_brief.md` | person |

Estimated cost per founder: intake about $0.15. A V7.5 run is probably $1–3, with long output and web search; it gets measured on the first real run. The interview costs about $0.50–1.50.

## 3. Choosing the pilot founder
- Already talking to ULC, and willing to give honest feedback on the report and the interview.
- Has real material: a deck or document, not only an idea.
- **Not crypto or trading for the first pilot**, if possible. Those need the Compliance queue as well, which adds a variable; keep regulated founders for pilot 2.
- Based in DE or BE (GDPR), or CH (revFADP). These are covered by the notice draft.
- Tell them: this is a pilot, a ULC partner reads everything before it reaches them, and their material is used only for their assessment.

## 4. Still to build inside P5 (after the first V7.5 run, once its real output is seen)
1. **Client campaigns in ICP-probe mode.** `plan_month.mjs` today plans Flow B only (4 channels, ULC personas). P5 adds:
   - client mode with 1–2 channels chosen from V7.5 D2;
   - 2–3 candidate personas from V7.5;
   - the probe phase from `config/tracks.json` (8–16 pieces, survey or interview CTAs, no traction claims);
   - publishing from the company account, plus repost reminders for the founder.
2. **Founder report formatting.** Branded PDF from `founder_report.md`, using the same render stack as the pack.
3. **Drive and HubSpot.** Copy each founder's folder to Drive, and create or update the HubSpot contact with its stage. Needs the Google Drive connector and a HubSpot private-app token.
4. **Voice interview.** ElevenLabs or a similar provider, with consent. Optional for the pilot; text mode works.

## 5. Tested so far (17 Nov 2026)
- `intake.mjs` on a **synthetic** founder ("LabLoop", fictional 7-slide deck, `clients/test-labloop`):
  - 3 answers pre-filled from the deck, each citing its slide; 9 open questions asked; qualification questions marked optional;
  - watch-outs flagged the vanity waitlist, the unnamed "interested" universities, the top-down TAM and the missing unit economics;
  - the founder's replies merged as confirmed / corrected / asked; Q4 is required before V7.5.
- Privacy gate: a real founder is refused (exit 6). Duplicate-email and 90-day company checks are in place.
- `run_v75.mjs` with the slot empty stops (exit 6).
- Post-processing tested on the Pocket output (`--from-file`):
  - contract OK; internal and founder parts split correctly; the founder report passes the section-E gate;
  - with injected "QUALIFY FURTHER", "Engagement decision" and "ULC fee": blocked (exit 4), and no founder file written;
  - with section E3 removed: contract failure (exit 2).
- A rule for ULC fee, price and proposal lines was added to the section-E check. The Pocket founder report is still clean; unit tests pass.
