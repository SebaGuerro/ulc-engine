# Privacy notes: draft for legal review

Status: **DRAFT (2026-11-13). Not legal advice.** Prepared so ULC's lawyer can review quickly. Flow A (client founders) must not go live until the privacy notice and consent text are updated. Flow B (ULC's own social content) is not affected.

## 1. Why the current notice must change
The live notice (unconventionalleaders.io/privacy) promises things the engine will not do:

| Current notice says | Engine needs |
|---|---|
| Share only public / non-confidential information | Founders upload confidential decks, strategy docs, data |
| Personal and confidential details are removed before AI tools see them | Material goes to the Claude API as submitted; the interview is personal by nature |
| AI tools: ChatGPT Plus and Claude Pro (consumer plans) | Claude API (commercial terms), a voice provider (e.g. ElevenLabs), possibly OpenAI if V7.5 keeps using it |
| Nothing kept outside the ULC mailbox; no archive | Founder record, transcripts, reports and weakness map in Google Drive; contact in HubSpot |
| Deletion 6 months after a closed enquiry | Needs a retention rule per artifact (below) |
| No recording | Voice interviews are recorded and transcribed (with consent) |

## 2. Controller and scope (assumptions to confirm)
- **Controller:** Sabrina Meissner Art Ventures UG (haftungsbeschränkt), Oberschleissheim, Germany (as on the current notice). *Confirm. If the CH or Dubai entity contracts with founders, it is a (joint) controller too.*
- **Founders in scope:** Germany and Belgium → **GDPR**. Switzerland → **revFADP** (Swiss Federal Act on Data Protection). Dubai → UAE PDPL / DIFC DP Law **only if** the Dubai entity processes founder data. *Confirm.*
- **Supervisory authority:** Bavarian DPA (BayLDA) for a Bavarian UG. *Confirm.*

## 3. Processing activities

| Activity | Data | Lawful basis (GDPR) | Processors | Proposed retention |
|---|---|---|---|---|
| Intake + free assessment | Contact details, answers, uploaded materials | Art. 6(1)(b) steps prior to contract; Art. 6(1)(f) for company enquiries | Google Workspace (Drive, Gmail), Anthropic (Claude API), Cloudflare | 12 months after last contact if no engagement |
| AI interview (text) | Conversation, inferred assessments | Art. 6(1)(b)/(f) | Anthropic | Same as above |
| AI interview (voice) | Voice recording + transcript | **Consent, Art. 6(1)(a)**, separate and withdrawable | Voice provider (e.g. ElevenLabs), Anthropic | Recording: 30 days after transcript QA; transcript as above |
| Internal assessment + weakness map | Evaluations of the founder's business and behaviour | Art. 6(1)(f) legitimate interest (assessing fit) + LIA required | Anthropic, Google | As above; deleted with the record |
| CRM | Contact, stage, source | Art. 6(1)(f) | HubSpot (EU data centre if available) | Until objection or 24 months inactive |
| Client engagement | Everything above + project data | Art. 6(1)(b) contract | All above | Contract term + statutory periods |

## 4. Points that need legal attention
1. **Profiling / evaluation of the founder (E2 dimensions, weakness map).** Not a solely automated decision with legal effect (a ULC partner decides), so Art. 22 GDPR likely does not apply. Still: disclose that ULC evaluates founder fit, run a legitimate-interest assessment, and confirm data-subject access rights cover internal notes (they generally do; access requests could expose the weakness map, so write it professionally).
2. **AI disclosure.** EU AI Act Art. 50: people interacting with an AI system must be told so. The interviewer says it at the start (prompt 03). Confirm wording and that the obligation applies from 2 Aug 2026.
3. **International transfers.** Anthropic, ElevenLabs and HubSpot may process outside the EEA/Switzerland → SCCs / DPF and the Swiss addendum. Check each DPA. Consider EU data residency options where offered.
4. **Confidential materials.** The intake form needs a confidentiality statement (ULC treats material as confidential, uses it only to assess and advise this founder, never in other clients' or ULC's own content) and possibly a light NDA click-through.
5. **Model training.** Confirm Claude API commercial terms (no training on API data by default) and the voice provider's settings; state it in the notice.
6. **Regulated-sector clients.** Marketing content for crypto/finance clients goes through the Compliance queue (one ULC partner). This is marketing law (MiCA marketing communications, financial-promotion rules), separate from privacy.
7. **Social publishing on client accounts.** ULC posts from client company accounts and drafts DM/comment replies; the ULC team sends them. Contract with the client should cover ULC acting on their accounts and handling commenters' data (ULC as processor for the client).

## 5. Draft consent text (intake form)
> ULC uses AI systems, including Anthropic's Claude, to analyse the information and documents you share and to run your follow-up interview. You're welcome to share confidential material: we use it only to assess your business and prepare your review, never in other work. We store it in our Google Workspace and CRM. [Privacy notice]
> ☐ I've read the privacy notice.
> ☐ (Voice interview only) I agree that ULC records and transcribes the voice interview. I can withdraw this at any time.

## 6. Interview opening (already in prompt 03)
"I'm an AI system working for ULC. This conversation stays confidential to ULC…" + recording confirmation in voice mode.
