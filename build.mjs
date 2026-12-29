// Writes workflow.json (the alerts) and replies-workflow.json (the bot's answers). Edit the code files, then run: node build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const code = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const node = (name, type, typeVersion, x, parameters, extra = {}) => ({ id: name.toLowerCase().replace(/[^a-z]+/g, '-'), name, type: 'n8n-nodes-base.' + type, typeVersion, position: [x, 300], parameters, ...extra });
const prompt = 'You describe crypto prices for a Telegram message. Reply with one or two short plain sentences, at most 40 words, comparing the coins. Use only the numbers you are given and copy them exactly. Never give reasons, news, predictions or advice. No headings, lists or emojis.';
const nodes = [
  node('Every 15 minutes', 'scheduleTrigger', 1.2, 0, { rule: { interval: [{ field: 'minutes', minutesInterval: 15 }] } }),
  node('Run by hand', 'manualTrigger', 1, 0, {}),
  node('Settings', 'set', 3.4, 240, { assignments: { assignments: [
    { id: 's1', name: 'coins', type: 'string', value: 'bitcoin,ethereum,solana' },
    { id: 's2', name: 'limitPercent', type: 'number', value: 3 },
    { id: 's3', name: 'priceUrl', type: 'string', value: 'https://api.coingecko.com/api/v3/simple/price' },
    { id: 's4', name: 'chatId', type: 'string', value: '' },
    { id: 's5', name: 'aiUrl', type: 'string', value: 'https://api.groq.com/openai/v1/chat/completions' },
    { id: 's6', name: 'aiModel', type: 'string', value: 'openai/gpt-oss-20b' },
  ] }, options: {} }),
  node('Get prices', 'httpRequest', 4.2, 480, { url: '={{ $json.priceUrl }}', sendQuery: true, queryParameters: { parameters: [
    { name: 'ids', value: '={{ $json.coins }}' }, { name: 'vs_currencies', value: 'usd' }, { name: 'include_24hr_change', value: 'true' }, { name: 'include_last_updated_at', value: 'true' },
  ] }, options: { timeout: 20000 } }, { retryOnFail: true, maxTries: 3, waitBetweenTries: 5000 }),
  node('Find big moves', 'code', 2, 720, { jsCode: code('find-moves.js') }),
  node('Write message', 'code', 2, 960, { jsCode: code('write-message.js') }),
  // If the AI is down, over its limit or has no key, the alert still goes out without a summary.
  node('Ask AI', 'httpRequest', 4.2, 1200, { method: 'POST', url: "={{ $('Settings').first().json.aiUrl }}", authentication: 'predefinedCredentialType', nodeCredentialType: 'groqApi', sendBody: true, specifyBody: 'json', jsonBody: `={{ JSON.stringify({ model: $('Settings').first().json.aiModel, temperature: 0.2, max_completion_tokens: 600, reasoning_effort: 'low', messages: [{ role: 'system', content: ${JSON.stringify(prompt)} }, { role: 'user', content: $json.facts }] }) }}`, options: { timeout: 15000 } }, { onError: 'continueRegularOutput', retryOnFail: true, maxTries: 2, waitBetweenTries: 3000 }),
  node('Add summary', 'code', 2, 1440, { jsCode: code('add-summary.js') }),
  node('Send to Telegram', 'telegram', 1.2, 1680, { resource: 'message', operation: 'sendMessage', chatId: "={{ $('Settings').first().json.chatId }}", text: '={{ $json.message }}', additionalFields: { appendAttribution: false, parse_mode: 'HTML' } }, { retryOnFail: true, maxTries: 3, waitBetweenTries: 5000 }),
];
nodes[1].position = [0, 480];
const to = n => [{ node: n, type: 'main', index: 0 }];
const connections = Object.fromEntries([['Every 15 minutes', 'Settings'], ['Run by hand', 'Settings'], ['Settings', 'Get prices'], ['Get prices', 'Find big moves'], ['Find big moves', 'Write message'], ['Write message', 'Ask AI'], ['Ask AI', 'Add summary'], ['Add summary', 'Send to Telegram']].map(([a, b]) => [a, { main: [to(b)] }]));
writeFileSync(new URL('workflow.json', import.meta.url), JSON.stringify({ id: 'cryptoPriceAlert1', name: 'Crypto Price Alert', nodes, connections, settings: { executionOrder: 'v1' }, active: false }, null, 2) + '\n');

// The replies are a separate workflow, so a problem there cannot stop the alerts.
const replies = [
  node('Message received', 'telegramTrigger', 1.2, 0, { updates: ['message'], additionalFields: {} }, { webhookId: 'market-move-alerts-replies' }),
  node('Settings', 'set', 3.4, 240, { assignments: { assignments: nodes[2].parameters.assignments.assignments.filter(a => ['coins', 'limitPercent', 'priceUrl'].includes(a.name)) }, options: {} }),
  node('Read command', 'code', 2, 480, { jsCode: code('reply-read-command.js') }),
  node('Need new prices?', 'if', 2.2, 720, { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 }, combinator: 'and', conditions: [{ id: 'c1', leftValue: '={{ $json.getPrices }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }] }, options: {} }),
  { ...nodes[3], position: [960, 180], parameters: { ...nodes[3].parameters, url: "={{ $('Settings').first().json.priceUrl }}", queryParameters: { parameters: nodes[3].parameters.queryParameters.parameters.map(p => p.name === 'ids' ? { ...p, value: "={{ $('Settings').first().json.coins }}" } : p) }, options: { timeout: 10000 } }, maxTries: 2, waitBetweenTries: 2000, onError: 'continueRegularOutput' },
  node('Write reply', 'code', 2, 1200, { jsCode: code('reply-write.js') }),
  node('Send reply', 'telegram', 1.2, 1440, { resource: 'message', operation: 'sendMessage', chatId: '={{ $json.chatId }}', text: '={{ $json.message }}', additionalFields: { appendAttribution: false, parse_mode: 'HTML' } }, { retryOnFail: true, maxTries: 3, waitBetweenTries: 2000 }),
];
const replyLinks = { 'Message received': { main: [to('Settings')] }, Settings: { main: [to('Read command')] }, 'Read command': { main: [to('Need new prices?')] }, 'Need new prices?': { main: [to('Get prices'), to('Write reply')] }, 'Get prices': { main: [to('Write reply')] }, 'Write reply': { main: [to('Send reply')] } };
// Successful runs are marked for deletion straight away, so other people's messages are not kept long term.
writeFileSync(new URL('replies-workflow.json', import.meta.url), JSON.stringify({ id: 'telegramReplies1', name: 'Telegram Replies', nodes: replies, connections: replyLinks, settings: { executionOrder: 'v1', saveDataSuccessExecution: 'none' }, active: false }, null, 2) + '\n');
