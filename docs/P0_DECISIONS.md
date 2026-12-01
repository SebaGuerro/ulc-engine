# P0 — Decisions before the build starts

Status: **partly decided (2026-11-13), see §0.** Nothing past P0 has been built.

## 0. Decisions made (2026-11-13)

| Topic | Decision | What changes in the build |
|---|---|---|
| C1 Client content timing | **G01 → G02: ICP-evaluation content only.** Once the exact ICP is known (after G02), full campaigns run | New phase "ICP probe": a small set of pieces per candidate persona/ICP variant, built to measure which segment responds (replies, survey and interview sign-ups → Step 6 evidence). No awareness campaign at volume before G02. Track 2 still needs G02 + the V7.5 C6 gate. *My reading of your answer; correct me if wrong* |
| C2 Channels (clients) | **1–2 channels per client**, as the doc says, chosen on evidence (V7.5 D2) | Client volume ≈ 20–40 pieces/month, not 85. The cadence (Mon/Fri TOFU, Tue/Thu MOFU, Wed BOFU) stays per channel |
| Flow B (ULC) channels | **All 4**: LinkedIn, X, Instagram, TikTok | ULC ≈ 85 pieces/month; ULC is the showcase |
| C3 Founder interview | **Every assessed founder** | Agent 03 is part of the free assessment |
| C4 Founder report | **Name the 2–3 gap areas only**, tied to the founder's goal; no evidence, no advice | Founder report and teaser use area names (e.g. "willingness to pay is unproven"); detail stays for the call |
| Workspace / CRM | **Google Drive + HubSpot** | Step 4 "WHERE?" resolved |
| Design skills | **Use installed taste skills** (design-taste-frontend, high-end-visual-design, brandkit, dataviz, stop-slop, humanizer) | No new installs |
| Defaults | Adjacent personas **20%**; IG/TikTok mix **50/30/20** (carousel/motion/founder-filmed); non-response **hold**; free assessment **1 per company per 90 days** | Written into `config/` at P1 |

### Second round of answers (2026-11-13)

| Q | Answer | Consequence / note |
|---|---|---|
| 1 V7.5 prompt | Link given = Drive doc `1Leixntz…` | **Resolved 18 Nov 2026:** prompt pasted into `prompts/02_pmf_assessment_v7_5.md`. Before that: That doc has one tab containing the *Pocket output*, not the prompt. The instructions that produced it are still needed (the doc's owner is Filip; the "Master Prompt" file holds only a URL) |
| 1c Compliance | **One ULC partner reviews; built as a dedicated approval dashboard** | The approval portal gets a separate *Compliance* queue: regulated pieces need the named partner's sign-off before the ULC/founder steps. **Which partner?** |
| 4 Entities / jurisdictions | ULC has 3 companies: CH, DE, Dubai. Founders are in CH, DE, BE | The site's privacy notice names **Sabrina Meissner Art Ventures UG (DE)** as controller, so I assume the DE entity is the controller. Scope: **GDPR (DE, BE) + Swiss revFADP**; UAE law only if the Dubai entity processes founder data |
| 9 Flow B | **English**; a new **ULC business account** per platform | ULC accounts still need creating on LinkedIn (page), X, Instagram (professional), TikTok (business) |
| 8 Publishing accounts | Each client company has a **business account**; **founders repost** | The scheduler connects company accounts only. Founder reposts are manual: the engine sends each founder a repost reminder with a suggested comment. No personal credentials are held |
| 11 Budget | **Not defined** | Working assumption: **cap ~€500/month** of tools, excluding LLM usage over plan. Team = 3 partners (from the site), which likely keeps Remotion on its free tier (verify the licence before P3) |
| 12 Comments / DMs | **ULC team** | The agent drafts replies; the ULC team sends them |
| 2 Brand | Kit = the same Drive folder | Folder holds PNGs only: **no vector logos**. Plan: trace to SVG at P1, ULC confirms |
| 2b Edge Socials | — (inferred) | It is the **Edge Video AI** client case: the site already shows "0 → 40k monthly clicks, Jan–Jul 2025". The *earnings* half ($0–80) is not public, so it can't be used without Edge's permission |
| 14 Site + programmes | https://unconventionalleaders.io/ ; programmes folder `1MPDYD6x…` | Programmes = Course 1 PMF, Course 2 MVP + Business Model, Course 3 Sales101 (PDFs, ~10 MB each) → ingest at P2 for the ULC dossier |

### Findings from the live site that change the build
1. **Testimonials are real and named** (Joe Ward/Edge Video AI, Will Wright/Wealth & Loyalty, Anton Kulibyakin/Antoxcoin, Juana Attieh/AMLOK, Zahid Ali/Pink3), as are three case studies (Edge Video AI, Pink3, Murano Group). The build prompt's "placeholder testimonials" warning came from an older HTML. Flow B may use them **if ULC confirms they are permissioned for social use**. Logged as `SUPPORTED / FOUNDER-RECORD` with the site as source.
2. **The privacy notice contradicts the engine.** It promises: only non-confidential material; personal data stripped before any AI tool; AI = ChatGPT Plus and Claude Pro; nothing stored outside the mailbox; deletion after 6 months. The engine needs: confidential pitch decks, AI interviews with voice recording, the Claude API, ElevenLabs, Drive records, HubSpot. **The notice and consent text must be rewritten before Flow A goes live** (draft in `PRIVACY_NOTES.md` at P1, for legal review). Flow B (ULC's own content) is not blocked by this.
3. **The site already has an intake form** ("Initial commercial review": name, email, project, up to 3 PDFs). Agent 01 can extend this form rather than replace it.
4. **Site font is Inter** on dark navy text (`rgb(23,32,45)`). That differs again from the build prompt's fallback tokens (IBM Plex Mono, deep greens). The brand kit still wins; the P1 checkpoint will list kit vs. site differences.

## 1. What I found

| Source | Where | State |
|---|---|---|
| ULC Journey – AUTOMATION | Drive doc `1xhYBQym…` → copied to `reference/ULC_Journey_AUTOMATION.md` | Read in full |
| V7.5 prompt | Drive `ULC_PMF_Assessment_Agent_Master_Prompt_V7.5.md` | **Holds only a URL (`getrampy.com`), not the prompt.** Blocks P1 runtime |
| Pocket V7.5 sample (CONFIDENTIAL) | Drive doc `1Leixntz…` → `reference/v75_sample_output.md` (gitignored) | Read; the contract matches, see §2 |
| Brand kit | Drive folder "ULC Graphics et al" | 8 PNGs + Edge Socials sheet are listed. Not downloaded yet (P1) |
| ULC Positioning Deck (Filip), Qualification & Sales Script, ULC 2.0 / Next Steps, Lineage Foundation diagnosis, SmartSentinels PMF assessment | Drive | Found, not read. Probably useful for Flow B and the adapter tests. **Confirm whether they're in scope** |
| `ULC Site (shareable).html`, LONG deck `.pptx`, `ULC 2.pdf`, Web3 Business Building Program PDF, `NICKY_INVESTOR_DASHBOARD_BUILD_PROMPT.md` | — | **Not found** locally or in Drive (only `.key` versions of the deck, as Google Docs). Please share them |

### V7.5 output contract: verified against the Pocket sample
All sections the parser expects are present: Executive Decision Brief, A1–A6, B1–B6, C1–C7, D1–D8, E1–E8, Source Register.
Notes for the adapter:
- B5 is titled "Resource allocation" but contains the STOP / CONTINUE / START table.
- The sales-content release gate is in **C6**, as the build prompt says.
- D3 states the five-post structure and withholds the posts before validation.
- All seven E2 dimensions are `UNKNOWN` in the sample, so the brief gets 7 behaviour probes. Combined with the A5 priorities and E6 questions, deduplication is needed to stay within 8–12.
- Markdown tables escape bold as `\*\*`. The parser must normalise this.
- `PROBLEM-VALIDATED` / `DEMAND-VALIDATED` **don't appear in this sample** (the sample never reached validation). Please confirm they are V7.5's exact labels.

## 2. Conflicts between the build prompt and the AUTOMATION doc (the prompt says to ask)

| # | Build prompt | AUTOMATION doc | My recommendation |
|---|---|---|---|
| C1 | Client Track 1 content starts in **month 1 after G01**, before validation | Step 10 note: Market Presence workstream "should already have started **after Gate G02**" | Let Track 1 start after G01, but only as awareness + BOFU recruitment for Step 6, which helps validation. Update the doc to match. **Your call** |
| C2 | **4 channels** for every client | Step 10 §4: "Prioritize **1–2 channels**" based on where the ICP actually is | Keep 4 as the default surface. Let evidence cut each channel to a reduced cadence (ties to Q1d) |
| C3 | An AI interview sits between the assessment and the review call | Steps 2→3 go straight from report delivery to the proposal; no interview | Insert the interview. The second V7.5 run feeds Step 3. Confirm it is wanted for every lead or only for qualified ones (cost) |
| C4 | Founder Report: no weakness detail; "N gaps" teaser | Step 2: Founder Report = "Independent diagnosis of strengths, **weaknesses**, opportunities and commercial gaps" | The founder report names the 2–3 gap *areas* tied to their goal, with no evidence or advice; detail stays for the call. Confirm how much is revealed |

## 3. Stack recommendation (prices are estimates; I'll verify them before you commit)

| Layer | Recommend | Alternative | Est. monthly | Why |
|---|---|---|---|---|
| Orchestration | n8n Cloud (start) → self-host later if residency requires it | Make | €20–60 | Code nodes, webhooks, can be self-hosted in the EU |
| LLM | Claude API (Opus 5.5 for V7.5 / dossier; Sonnet 5.5 for briefs and copy) | — | €100–400, volume-driven | Long context for founder materials |
| Booking | Cal.com | Calendly | €0–15 | API + embeddable picker |
| Voice interview | ElevenLabs Conversational AI with Claude as the LLM | Vapi / Retell | usage-based, ~€0.10–0.30/min | EU options, transcript export, ES/PT/EN |
| Text interview | Site chat widget (Claude API) + the same engine behind a link | Typeform | in LLM cost | Adaptive follow-ups |
| Workspace | **Google Drive**, since ULC already lives there (resolves Step 4 "WHERE?") | Supabase (data) + Drive (docs) | €0 | The team already uses it; permissions are understood |
| CRM | HubSpot Free → Starter | Attio | €0–50 | Stages from Step 10 §9; a marketing connector exists |
| Scheduler | Metricool | Buffer / Publer | €20–60 | Multi-brand, all 4 channels, analytics export. Its approval API is limited, so we build our own approval portal |
| Rendering | Vite/React templates + Playwright stills + Remotion video | Playwright + ffmpeg | Remotion company licence may apply (team size) | Batch from JSON |
| Approval portal | Vercel static + passcode (Nicky pattern) | Scheduler's built-in approval | €0–20 | Per-piece comments, two-step approval |

**Rough total, excluding people: €200–700/month** for ULC plus a few clients.

## 4. Local environment

- Installed: node 24, npm, python 3.9, git.
- Missing: **ffmpeg, vercel CLI, gh**. I'll install them when needed, with your OK.
- **Design skills.** Present: `dataviz`, `stop-slop`, `humanizer`, `brandkit`, `design-taste-frontend`, `high-end-visual-design`, `gpt-taste`, `minimalist-ui`, `artifact-design`.
- **Not installed:** `ui-ux-pro-max`, `brand`, `design-system`, `ui-styling`. Options: install them, or substitute the taste skills above (my recommendation, since they cover the same ground).

## 5. Open questions (build prompt §9 + new)

1. **V7.5 prompt text.** The Drive file holds only a URL. Please send the actual prompt. *Blocks P1 runtime.*
1b. Founder Report: produced by V7.5, or derived by Agent 02? (See C4.)
1c. Compliance reviewer for regulated sectors, and which jurisdictions? (The first sample client is in a regulated sector, so this matters right away.)
1d. May the strategist drop a channel, or only reduce its cadence? (See C2.)
2. Brand kit: confirm the fonts and hex values (I'll read them from the scheme image at P1 and show you). Are vector logos available? Should the website follow the kit?
2b. Edge Socials sheet: what is it, and may it be used anonymised?
3. Workspace = Google Drive? CRM = HubSpot?
4. ULC legal entity, data controller and seat; the main founder jurisdictions (EU / BR / UK / US?).
5. Share of pieces for adjacent-persona tests. Suggest **20%**.
6. IG/TikTok mix: suggest **50% carousels/stills, 30% motion, 20% founder-filmed**.
7. Founder non-response: suggest **hold, never auto-publish**.
8. Publish from founders' own accounts via scheduler connections? Who holds the credentials?
9. Flow B language(s) and which ULC accounts publish.
10. Free-assessment usage limits (e.g. 1 per company per 90 days).
11. Monthly tooling budget cap; ULC team size (affects the Remotion licence).
12. Who answers comments and DMs on client accounts?
13. **New:** the conflicts C1–C4 in §2.
14. **New:** are the extra Drive docs (Positioning Deck, Sales Script, ULC 2.0, Lineage, SmartSentinels) in scope? Please share the missing site HTML, PDFs and the Nicky build prompt.
