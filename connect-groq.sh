#!/usr/bin/env bash
# Adds your free Groq key to n8n, puts the AI step in the live alert workflow and sends one test message.
# The key stays hidden. It is saved only inside n8n, which encrypts it.
cd "$(dirname "$(readlink -f "$0")")"
AI="${GROQ_API:-https://api.groq.com/openai/v1}"
export N8N_RUNNERS_BROKER_PORT=5692   # so it does not clash with the n8n already running
K=""; W=$(mktemp -d); chmod 700 "$W"; trap 'rm -rf "$W"' EXIT
read -rsp "Paste your Groq key (nothing will show), then press Enter: " K; echo
K="${K//[[:space:]]/}"
[[ $K =~ ^gsk_[A-Za-z0-9]{20,}$ ]] || { echo "That doesn't look like a Groq key (they start with gsk_). Nothing was changed."; exit 1; }
printf 'url = "%s/models"\nheader = "Authorization: Bearer %s"\n' "$AI" "$K" | curl -sS -m 20 -K - | grep -q '"data"' || { echo "Groq did not accept that key. Nothing was changed."; exit 1; }
echo "1/3 Key accepted by Groq."
umask 077
KEY="$K" python3 -c 'import json,os;print(json.dumps([{"id":"groqPriceAlert01","name":"Groq (free)","type":"groqApi","data":{"apiKey":os.environ["KEY"]}}]))' > "$W/c.json"; unset K
./start-n8n.sh import:credentials --input="$W/c.json" > "$W/log" 2>&1 || { echo "n8n could not save the key."; tail -3 "$W/log"; exit 1; }
rm -f "$W/c.json"
./start-n8n.sh export:workflow --id=cryptoPriceAlert1 --output="$W/w.json" > "$W/log" 2>&1 && python3 - "$W/w.json" <<'P' && ./start-n8n.sh import:workflow --input="$W/w.json" > "$W/log" 2>&1 || { echo "Could not update the workflow."; tail -3 "$W/log"; exit 1; }
import json,os,sys
live=json.load(open(sys.argv[1])); live=live[0] if isinstance(live,list) else live
new=json.load(open('workflow.json'))
old={n['name']:n for n in live['nodes']}
mine={a['name']:a['value'] for a in old['Settings']['parameters']['assignments']['assignments']}  # keep the chat ID and any changes
if os.environ.get('GROQ_API'): mine['aiUrl']=os.environ['GROQ_API']+'/chat/completions'
for n in new['nodes']:
    if n['name'] in old and old[n['name']].get('credentials'): n['credentials']=old[n['name']]['credentials']
    if n['name']=='Ask AI': n['credentials']={'groqApi':{'id':'groqPriceAlert01','name':'Groq (free)'}}
    if n['name']=='Settings':
        for a in n['parameters']['assignments']['assignments']: a['value']=mine.get(a['name'],a['value'])
live['nodes'],live['connections']=new['nodes'],new['connections']
json.dump(live,open(sys.argv[1],'w'))
P
echo "2/3 Saved in n8n and added to the alerts."
./start-n8n.sh execute --id=cryptoPriceAlert1 --rawOutput > "$W/run" 2>&1
./start-n8n.sh publish:workflow --id=cryptoPriceAlert1 > "$W/log" 2>&1 || { echo "Could not switch the alerts back on. Switch Crypto Price Alert on in n8n."; exit 1; }
if ! grep -q '"message_id"' "$W/run"; then echo "Alerts are on, but the test message did not go out. Tell Claude."; exit 1; fi
if grep -q '"aiUsed": *true' "$W/run"; then echo "3/3 Test message sent with an AI summary. Check Telegram. Alerts are on."
else echo "3/3 Test message sent, but without an AI summary this time. Alerts are on. Tell Claude."; fi
