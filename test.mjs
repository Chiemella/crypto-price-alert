// Checks the alert rules without n8n or the internet. Run: node test.mjs
import { readFileSync } from 'node:fs'; import assert from 'node:assert/strict'; import test from 'node:test';
const read = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const run = (file, items, store, settings = {}) => new Function('$', '$input', '$getWorkflowStaticData', read(file))(
  name => ({ isExecuted: name === 'Run by hand' && !!settings.byHand, first: () => ({ json: { coins: 'bitcoin,solana', limitPercent: 3, ...settings } }) }), { first: () => items[0], all: () => items }, () => store);
const check = (store, btc, sol = 100, s) => run('find-moves.js', [{ json: { bitcoin: { usd: btc, usd_24h_change: 1.2 }, solana: { usd: sol, usd_24h_change: null } } }], store, s);

test('first look sends nothing', () => { const s = {}; assert.equal(check(s, 100).length, 0); assert.equal(s.base.bitcoin, 100); });
test('small move sends nothing', () => { const s = { base: { bitcoin: 100, solana: 100 } }; assert.equal(check(s, 102.9).length, 0); assert.equal(s.base.bitcoin, 100); });
test('big rise sends once, not twice', () => { const s = { base: { bitcoin: 100, solana: 100 } }; const r = check(s, 105); assert.equal(r.length, 1); assert.equal(r[0].json.percent, 5); assert.equal(check(s, 105).length, 0); });
test('exactly the limit sends', () => { assert.equal(check({ base: { bitcoin: 100, solana: 100 } }, 103).length, 1); });
test('big fall sends', () => { assert.equal(check({ base: { bitcoin: 100, solana: 100 } }, 95)[0].json.percent, -5); });
test('slow climb adds up', () => { const s = { base: { bitcoin: 100, solana: 100 } }; assert.equal(check(s, 102).length, 0); assert.equal(check(s, 104).length, 1); });
test('missing or zero price is skipped', () => { const s = { base: { bitcoin: 100, solana: 100 } }; assert.equal(check(s, undefined).length, 0); assert.equal(check(s, 0).length, 0); assert.equal(s.base.bitcoin, 100); });
test('bad limit stops with an error', () => { assert.throws(() => check({}, 100, 100, { limitPercent: 0 })); });
test('two moves make one message', () => {
  const moves = check({ base: { bitcoin: 50000, solana: 100 } }, 47500, 104); const out = run('write-message.js', moves, {});
  assert.equal(out.length, 1); const m = out[0].json.message;
  assert.match(m, /🔴 Bitcoin down 5\.0%: \$50,000 → \$47,500 \(24h: \+1\.2%\)/); assert.match(m, /🟢 Solana up 4\.0%: \$100 → \$104\n/); });
test('run by hand shows prices and saves nothing', () => { const s = { base: { bitcoin: 1 } }; const r = check(s, 50000, 60, { byHand: true });
  assert.equal(r.length, 2); assert.equal(s.base.bitcoin, 1); assert.match(run('write-message.js', r, {})[0].json.message, /^Prices now\n\nBitcoin: \$50,000 \(24h: \+1\.2%\)\nSolana: \$60\n/); });

// Bot replies
const ask = (text, { store = {}, got, type = 'private' } = {}) => {
  const env = json => name => ({ first: () => ({ json: name === 'Message received' ? { message: { text, chat: { id: 5, type } } } : name === 'Settings' ? { coins: 'bitcoin,ethereum,solana', limitPercent: 3 } : json }) });
  const go = (file, json) => new Function('$', '$input', '$getWorkflowStaticData', read(file))(env(json), { first: () => ({ json: got ?? json }) }, () => store);
  const cmd = go('reply-read-command.js')[0]?.json;
  return cmd && { ...cmd, message: go('reply-write.js', cmd)[0].json.message };
};
const feed = { bitcoin: { usd: 47000, usd_24h_change: -1.44 }, ethereum: { usd: 1500.5, usd_24h_change: 2 }, solana: { usd: 59 } };
test('/start welcomes and lists commands', () => { const r = ask('/start'); assert.equal(r.getPrices, false); assert.match(r.message, /Bitcoin, Ethereum and Solana every 15 minutes.*3% or more/s); assert.match(r.message, /\/price/); });
test('/price gives the prices', () => { for (const t of ['/price', '/PRICE@SomeBot', 'price']) { const r = ask(t, { got: feed }); assert.equal(r.getPrices, true); assert.match(r.message, /Bitcoin: \$47,000 \(24h: -1\.4%\)\nEthereum: \$1,500\.5 \(24h: \+2\.0%\)\nSolana: \$59\n/); } });
test('second /price within a minute uses the saved prices', () => { const store = {}; ask('/price', { store, got: feed }); const r = ask('/price', { store }); assert.equal(r.getPrices, false); assert.match(r.message, /\$47,000/); });
test('old saved prices are not reused', () => { const r = ask('/price', { store: { prices: feed, at: Date.now() - 61000 }, got: { error: 'down' } }); assert.equal(r.getPrices, true); assert.match(r.message, /could not get the prices/); });
test('anything else gets help, groups get nothing', () => { assert.match(ask('hello').message, /what I can do/); assert.match(ask(undefined).message, /what I can do/); assert.equal(ask('/price', { type: 'group' }), undefined); });

// AI summary
const facts = '🔴 Solana down 5.0%: $58.90 → $55.96 (24h: -4.2%)\nBitcoin 24h change: -1.4%';
const base = 'Price alert\n\n🔴 Solana down 5.0%\n\nPrices from CoinGecko. Information only, not financial advice.';
const summary = reply => new Function('$', '$input', read('add-summary.js'))(() => ({ first: () => ({ json: { message: base, facts } }) }), { first: () => ({ json: reply }) })[0].json;
const says = content => summary({ choices: [{ message: { content } }] });
test('a good AI sentence is added before the footer', () => { const r = says('Solana fell 5% to $55.96, a bigger move than Bitcoin at -1.4%.'); assert.equal(r.aiUsed, true); assert.match(r.message, /5\.0%\n\nAI summary: Solana fell 5% to \$55\.96.*\n\nPrices from/); });
test('made-up numbers, reasons, predictions and advice are dropped', () => { for (const t of ['Solana fell 7% to $55.96 today.', 'Solana fell 5% because of weak demand.', 'Solana fell 5% and will recover soon.', 'Solana fell 5%, a good time to buy.', 'x'.repeat(400), 'ok']) { const r = says(t); assert.equal(r.aiUsed, false, t); assert.equal(r.message, base); } });
test('an AI error leaves the normal message', () => { for (const r of [{ error: 'timeout' }, {}, { choices: [] }, { choices: [{ message: { content: null } }] }]) assert.equal(summary(r).message, base); });
test('symbols from the AI cannot break the message', () => { assert.match(says('Solana <b> fell 5% & more than Bitcoin.').message, /Solana &lt;b&gt; fell 5% &amp; more/); });
