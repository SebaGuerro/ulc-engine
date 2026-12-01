#!/bin/sh
# Build, audit and deploy the month's approval portal to Vercel.
#   sh scripts/deploy.sh ulc 2026-12
# First time only: see docs/RUNBOOK_P4.md (Vercel login, project link, Upstash store, env vars).
set -e
CLIENT="$1"; MONTH="$2"
[ -z "$CLIENT" ] || [ -z "$MONTH" ] && { echo "usage: sh scripts/deploy.sh <client> <yyyy-mm>"; exit 1; }
cd "$(dirname "$0")/.."
DIR="clients/$CLIENT/campaigns/$MONTH"
BUILD="$(node scripts/lib/paths.mjs "$CLIENT" "$MONTH")"   # outside OneDrive

echo "1/4 Audit (review stage)…"
node scripts/audit_pack.mjs --client "$CLIENT" --month "$MONTH" --stage review >/dev/null || { echo "Audit has blocking problems: see $DIR/pack/audit.json"; exit 7; }

echo "2/4 Build portal…"
node scripts/build_approval_portal.mjs --client "$CLIENT" --month "$MONTH"

echo "3/4 Public media for approved pieces (if any approvals were pulled)…"
if [ -f "$DIR/pack/approvals.json" ]; then node scripts/build_export.mjs --client "$CLIENT" --month "$MONTH" >/dev/null; fi

echo "4/4 Deploy…"
# The Vercel project link lives in $BUILD/.vercel; keep a copy across rebuilds.
LINK="clients/$CLIENT/.vercel-$MONTH"
[ -d "$LINK" ] && cp -R "$LINK" "$BUILD/.vercel"
npx --yes vercel@latest deploy --prod --cwd "$BUILD"
[ -d "$BUILD/.vercel" ] && rm -rf "$LINK" && cp -R "$BUILD/.vercel" "$LINK"
echo "Done. Share the URL and passcode with reviewers."
