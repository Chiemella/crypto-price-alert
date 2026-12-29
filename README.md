# Crypto Price Alert

An n8n workflow that watches Bitcoin, Ethereum and Solana and sends one clear Telegram message when a price moves 3% or more. A short AI summary explains the numbers, and code checks it before it goes out.

![The workflow in n8n](images/workflow.png)

**[Watch the 60-second demo](market-move-alerts-demo.mp4)** (captions, no sound)

Information only: it never trades, takes deposits or asks for wallet addresses.

## What it does
- Checks prices every 15 minutes, and never sends the same move twice.
- Puts all the moves in one message instead of several.
- Leaves out an AI summary that has a number it wasn't given, or that uses words for reasons, predictions or advice.
- Still sends the alert if the AI is down, over its limit or not set up.
- Answers `/start`, `/price` and `/help` in Telegram.

## How it works
1. **Every 15 minutes** starts a check. **Run by hand** sends the prices right now.
2. **Settings** holds the coins, the limit and your chat ID.
3. **Get prices** asks CoinGecko's free price feed, and tries again if it fails.
4. **Find big moves** compares each price with the last alert.
5. **Write message** puts all the moves in one message.
6. **Ask AI** sends only those numbers to a model on Groq's free plan.
7. **Add summary** checks the answer and adds it if it passes.
8. **Send to Telegram** sends it.

The bot's answers are a second workflow, `replies-workflow.json`, so a problem there cannot stop the alerts. Prices are kept for a minute, so many requests cannot use up the free feed.

**Why there is a relay:** Telegram pushes messages to a public address, and n8n here runs on a computer that has none. `telegram-relay.mjs` asks Telegram for new messages and hands them to n8n on the same computer. On a public n8n server you don't need it: use the default Telegram address in the credential.

## Set up
You need Linux, Node 24, Python 3, curl and a bot from [@BotFather](https://t.me/BotFather).

1. Run `npm install`. n8n is large, so this takes a while.
2. Run `./start-n8n.sh import:workflow --input="$PWD/workflow.json"`.
3. Run `./start-n8n.sh`, leave it open, and create your login at http://localhost:5678.
4. Send your bot a message, run `./find-chat-id.sh`, and put the number in **Crypto Price Alert > Settings > chatId**.
5. Run `./connect-telegram.sh` and paste your bot token. It connects both workflows, sends a test message and switches them on.
6. For the AI summary, run `./connect-groq.sh` and paste a free Groq key.

Tokens and keys are typed into a hidden prompt and saved only in n8n, which encrypts them.

## Tests
`node test.mjs` checks the alert rules, the bot's answers and the AI checks. It needs no internet and no accounts.

To change a rule, edit the `.js` file, run the tests, then run `node build.mjs` to write the workflows again.

## Known limits
- The first check only saves prices, so alerts start from the next one.
- Alerts and replies work only while n8n is running. After a restart, replies take about a minute to come back.
- The AI check looks at numbers and certain words. It cannot catch every mistake.
