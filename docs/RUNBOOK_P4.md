# Runbook: approval portal and Metricool publishing

## The monthly loop
| Step | Command | Who |
|---|---|---|
| 1. Plan | `node scripts/plan_month.mjs --client ulc --month 2027-01 --dossier clients/ulc/market/<month> --skip <holidays>` | engine |
| 2. Copy | `node scripts/write_copy.mjs --client ulc --month 2027-01` | engine |
| 3. Render | `node scripts/render_pack.mjs --client ulc --month 2027-01` | engine |
| 4. Audit | `node scripts/audit_pack.mjs --client ulc --month 2027-01` (must be 0 blocking) | engine |
| 5. Deploy the portal | `sh scripts/deploy.sh ulc 2027-01` | engine (Vercel login once) |
| 6. Review | Compliance partner (regulated pieces) → ULC, in the portal, by the due dates shown | people |
| 7. Pull decisions | `node scripts/pull_approvals.mjs --client ulc --month 2027-01` | engine |
| 8. Publish gate | `node scripts/audit_pack.mjs --client ulc --month 2027-01 --stage publish` (only approved pieces pass) | engine |
| 9. Export + media | `sh scripts/deploy.sh ulc 2027-01` again: puts approved media at a public, unguessable `/m/<token>/` path, then `pack/export/metricool_*.csv` | engine |
| 10. Import | Metricool → Planning → Calendar → ⋯ → Import CSV, one file at a time (≤ 50 posts). Then do `pack/export/MANUAL_TASKS.md` (X threads, founder videos) | person |

Changes requested in the portal: edit the copy file (`copy/<key>.json`, or apply the reviewer's suggested caption from `pack/reviews_raw.json`), re-render that piece (`render_pack --only <key>`), redeploy. The piece's approval stays as "changes requested" until the reviewer approves it again.

## One-time setup (about 15 minutes, needs your accounts)
1. **Vercel account** (free Hobby is enough). In a terminal: `npx vercel login`.
2. **First deploy**: `sh scripts/deploy.sh ulc 2026-12`. When asked, create a new project (suggested name `ulc-review`). The link is saved for next month.
3. **Storage for decisions**: Vercel dashboard → the project → Storage → Marketplace → **Upstash (Redis)** → create the free database → connect it to the project. This adds `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
4. **Passcode**: Project → Settings → Environment Variables:
   - `PORTAL_PASSCODE`: a long passphrase you share with reviewers (e.g. four random words).
   - `PORTAL_SECRET`: a random string nobody needs to know. Generate it with `openssl rand -hex 32`.
5. Redeploy (`sh scripts/deploy.sh ulc 2026-12`), open the URL, sign in.
6. In `ulc-engine/.env` add `PORTAL_URL=https://<your-project>.vercel.app` and `PORTAL_PASSCODE=<same passcode>` so `pull_approvals` works.
7. **Metricool**: download the import template (Calendar → Import CSV → template) and paste its first line into `config/metricool.json → header_override`. This guarantees the column order matches your account. Set the ULC brand's time zone to Europe/Berlin.

## Security notes
- Everything except the sign-in page is behind the passcode: pack data, images, videos and decisions are served only to a signed-in session (HttpOnly cookie holding an HMAC, never the passcode).
- Order is enforced server-side: ULC cannot approve a regulated piece before Compliance; a changed upstream decision re-opens downstream ones.
- `noindex` on every response; `robots.txt` disallows all.
- Public media exists only for approved pieces, under a random 24-hex path, because Metricool needs public URLs. That content is about to be published anyway.
- Rotate the passcode by changing `PORTAL_PASSCODE` and redeploying; old sessions stop working because the cookie is derived from it.

## Local testing
`node scripts/portal_dev.mjs ~/ulc-engine-builds/ulc-2026-12 4321` → http://localhost:4321, passcode `dev-passcode`, decisions stored in `.dev-store.json` in that folder (excluded from deploys).
