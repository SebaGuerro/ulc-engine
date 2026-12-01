#!/bin/sh
# Writes ANTHROPIC_API_KEY into ulc-engine/.env without echoing it.
cd "$(dirname "$0")/.." || exit 1
printf "Paste your Anthropic API key (input hidden), then press Enter: "
stty -echo
read -r KEY
stty echo
printf "\n"
case "$KEY" in
  sk-ant-*) ;;
  *) echo "That doesn't look like an Anthropic key (should start with sk-ant-). Nothing saved."; exit 1 ;;
esac
umask 077
printf "ANTHROPIC_API_KEY=%s\nULC_MODEL=claude-opus-5-5\n" "$KEY" > .env
echo "Saved to $(pwd)/.env (permissions: owner only). You can tell Claude it's done."
