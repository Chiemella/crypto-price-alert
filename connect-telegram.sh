#!/usr/bin/env bash
# Connects your Telegram bot to the alerts and the replies, and sends one test message.
# Start n8n first with ./start-n8n.sh, which also starts the relay the replies need.
# The token stays hidden. It is saved only inside n8n, which encrypts it.
cd "$(dirname "$(readlink -f "$0")")"
API="${TELEGRAM_API:-https://api.telegram.org}"
export N8N_RUNNERS_BROKER_PORT=5692   # so it does not clash with the n8n already running
RELAY="http://127.0.0.1:${TELEGRAM_RELAY_PORT:-5690}"
curl -sf -m 5 "$RELAY/health" > /dev/null || { echo "The Telegram relay is not running. Start n8n with ./start-n8n.sh first."; exit 1; }
T=""; W=$(mktemp -d); chmod 700 "$W"; trap 'rm -rf "$W"' EXIT
read -rsp "Paste your NEW bot token (nothing will show), then press Enter: " T; echo
T="${T//[[:space:]]/}"
[[ $T =~ ^[0-9]+:[A-Za-z0-9_-]{30,}$ ]] || { echo "That doesn't look like a full bot token. Nothing was changed."; exit 1; }
printf 'url = "%s/bot%s/getMe"\n' "$API" "$T" | curl -sS -m 20 -K - | grep -q '"ok": *true' || { echo "Telegram did not accept that token. Nothing was changed."; exit 1; }
echo "1/3 Token accepted by Telegram."
umask 077
TOKEN="$T" API="$RELAY" python3 -c 'import json,os;print(json.dumps([{"id":"tgPriceAlert0001","name":"Price alert bot","type":"telegramApi","data":{"accessToken":os.environ["TOKEN"],"baseUrl":os.environ["API"]}}]))' > "$W/c.json"; unset T
./start-n8n.sh import:credentials --input="$W/c.json" > "$W/log" 2>&1 || { echo "n8n could not save the token."; tail -3 "$W/log"; exit 1; }
rm -f "$W/c.json"
./start-n8n.sh export:workflow --id=cryptoPriceAlert1 --output="$W/w.json" > "$W/log" 2>&1 && python3 - "$W/w.json" <<'P' && ./start-n8n.sh import:workflow --separate --input="$W/in" > "$W/log" 2>&1 || { echo "Could not update the workflow."; tail -3 "$W/log"; exit 1; }
import json,os,sys
d=os.path.join(os.path.dirname(sys.argv[1]),'in'); os.mkdir(d)
w=json.load(open(sys.argv[1])); w=w[0] if isinstance(w,list) else w
for name,f in (('alerts',w),('replies',json.load(open('replies-workflow.json')))):
    for n in f['nodes']:
        if n['type'] in ('n8n-nodes-base.telegram','n8n-nodes-base.telegramTrigger'): n['credentials']={'telegramApi':{'id':'tgPriceAlert0001','name':'Price alert bot'}}
    json.dump(f,open(os.path.join(d,name+'.json'),'w'))
P
echo "2/3 Saved in n8n and connected to the workflow."
./start-n8n.sh execute --id=cryptoPriceAlert1 --rawOutput > "$W/run" 2>&1
if grep -q '"message_id"' "$W/run"; then echo "3/3 Test message sent. Check Telegram for 'Prices now'."
  # Importing switches the workflow off, so switch it on again.
  for id in cryptoPriceAlert1 telegramReplies1; do ./start-n8n.sh publish:workflow --id=$id > "$W/log" 2>&1 || { echo "Could not switch on $id. Switch it on in n8n."; exit 1; }; done
  echo "Alerts and replies are switched on. Send your bot /price in about 10 seconds."
else echo "The test message did not go out:"; grep -oiE 'chat not found|unauthorized|bot was blocked[^"]*|bad request[^"]{0,80}|ECONN[A-Z]+|ETIMEDOUT' "$W/run" | sort -u | head -3; exit 1; fi
