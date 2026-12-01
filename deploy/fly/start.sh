#!/bin/sh
# Volume layout: /data/clients (per-founder engine state), /data/secret (V7.5 prompt, uploaded once by sftp).
set -e
mkdir -p /data/clients /data/secret
chown -R node:node /data/clients
chmod 700 /data/secret
ln -sfn /data/clients /app/clients
if [ -f /data/secret/02_pmf_assessment_v7_5.md ]; then
  cp /data/secret/02_pmf_assessment_v7_5.md /app/prompts/02_pmf_assessment_v7_5.md
  chown node:node /app/prompts/02_pmf_assessment_v7_5.md && chmod 400 /app/prompts/02_pmf_assessment_v7_5.md
else
  echo "WARNING: V7.5 prompt missing on the volume (/data/secret). Intake works; V7.5 runs will stop (exit 6)."
fi
cd /app
exec setpriv --reuid=node --regid=node --init-groups node scripts/app_worker.mjs
