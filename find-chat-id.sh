#!/usr/bin/env bash
# Shows your Telegram chat ID. The token stays hidden and is not saved.
# First open your new bot in Telegram, press Start and send it any message.
read -rsp "Paste the bot token (it stays hidden), then press Enter: " T; echo
[[ $T =~ ^[0-9]+:[A-Za-z0-9_-]+$ ]] || { echo "That doesn't look like a bot token."; exit 1; }
printf 'url = "https://api.telegram.org/bot%s/getUpdates"\n' "$T" | curl -sS -m 20 -K - | python3 -c '
import json,sys
d=json.load(sys.stdin)
if not d.get("ok"): sys.exit("Telegram said: "+d.get("description","unknown error"))
c={m["chat"]["id"]:m["chat"].get("first_name") or m["chat"].get("title","") for u in d["result"] for m in [u.get("message") or {}] if m}
print("\n".join(f"Chat ID: {i}  ({n})" for i,n in c.items()) or "No messages yet. Send your bot a message in Telegram, then run this again.")'
