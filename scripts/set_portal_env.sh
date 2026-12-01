#!/bin/sh
# Stores the review portal's URL and passcode in ulc-engine/.env (hidden input), for pull_approvals.mjs.
#   sh scripts/set_portal_env.sh https://ulc-review.vercel.app
cd "$(dirname "$0")/.." || exit 1
URL="${1:-https://ulc-review.vercel.app}"
printf "Portal passcode (input hidden), then Enter: "
stty -echo; read -r PASS; stty echo; printf "\n"
[ -z "$PASS" ] && { echo "Empty passcode. Nothing saved."; exit 1; }
umask 077
touch .env
# Replace existing PORTAL_ lines, keep everything else (e.g. ANTHROPIC_API_KEY).
grep -v -E '^PORTAL_(URL|PASSCODE)=' .env > .env.tmp || true
printf "PORTAL_URL=%s\nPORTAL_PASSCODE=%s\n" "$URL" "$PASS" >> .env.tmp
mv .env.tmp .env
# Check it works without printing it.
code=$(curl -s -o /dev/null -w "%{http_code}" -X POST -H "Content-Type: application/json" --data-binary @- "$URL/api/login" <<EOF
{"passcode":"$PASS"}
EOF
)
[ "$code" = "200" ] && echo "Saved to .env and the portal accepted it." || echo "Saved to .env, but the portal answered $code: check the passcode."
