#!/bin/sh
# Creates the shared secret the engine worker uses to talk to the app, and stores it in both places
# (engine .env and the Vercel project, Preview + Production). It is never printed.
#   sh scripts/set_engine_token.sh
cd "$(dirname "$0")/.." || exit 1
APP="$HOME/ulc-engine-app"
TOKEN=$(openssl rand -hex 32)
touch .env && grep -v '^ENGINE_TOKEN=' .env > .env.tmp && mv .env.tmp .env
printf 'ENGINE_TOKEN=%s\n' "$TOKEN" >> .env
grep -q '^APP_URL=' .env || printf 'APP_URL=https://ulc-engine-preview.vercel.app\n' >> .env
cd "$APP" || exit 1
for ENVN in preview production; do
  printf '%s' "$TOKEN" | npx --yes vercel@latest env add ENGINE_TOKEN "$ENVN" "" --sensitive --force --yes >/dev/null 2>&1
done
npx --yes vercel@latest env ls 2>/dev/null | grep -c ENGINE_TOKEN | xargs -I{} echo "ENGINE_TOKEN saved in .env and in Vercel ({} environments)."
