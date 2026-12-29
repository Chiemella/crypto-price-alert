#!/usr/bin/env bash
# Starts n8n on this computer only. Open http://localhost:5678. Stop it with Ctrl+C.
set -e
cd "$(dirname "$(readlink -f "$0")")"
export N8N_USER_FOLDER="${N8N_USER_FOLDER:-$PWD/data}"      # accounts, keys and workflows live here: never share or upload
export N8N_LISTEN_ADDRESS=127.0.0.1     # not reachable from other devices
export N8N_DIAGNOSTICS_ENABLED=false N8N_PERSONALIZATION_ENABLED=false N8N_ENFORCE_SETTINGS_FILE_PERMISSIONS=true
mkdir -p -m 700 data
if [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)" -lt 24 ]; then
  [ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh" && N="$(nvm which 24 2>/dev/null)" && export PATH="$(dirname "$N"):$PATH" || { echo "This needs Node 24 or newer."; exit 1; }
fi
[ -x node_modules/.bin/n8n ] || { echo "Run npm install first."; exit 1; }
if [ $# -eq 0 ]; then
  node telegram-relay.mjs $$ &    # brings Telegram messages to n8n, stops with it
  node reconnect-replies.mjs &    # runs once, then ends
fi
exec node_modules/.bin/n8n "${@:-start}"
