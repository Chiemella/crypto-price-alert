// Puts all the big moves from one check into a single message.
const money = n => '$' + n.toLocaleString('en-US', { maximumFractionDigits: n < 1 ? 6 : 2 });
const items = $input.all();
if (!items.length) return [];
const snapshot = items[0].json.before === undefined; // from a run by hand
const lines = items.map(({ json: m }) => {
  const name = m.coin[0].toUpperCase() + m.coin.slice(1);
  const day = m.day === null ? '' : ` (24h: ${m.day >= 0 ? '+' : ''}${m.day.toFixed(1)}%)`;
  if (snapshot) return `${name}: ${money(m.now)}${day}`;
  return `${m.percent > 0 ? '🟢' : '🔴'} ${name} ${m.percent > 0 ? 'up' : 'down'} ${Math.abs(m.percent).toFixed(1)}%: ${money(m.before)} → ${money(m.now)}${day}`;
});
// Facts for the AI step: these lines, plus the 24h change of every coin so it can compare them.
const all = $('Get prices').first().json;
const days = $('Settings').first().json.coins.split(',').map(c => c.trim()).filter(c => typeof all[c]?.usd_24h_change === 'number')
  .map(c => `${c[0].toUpperCase() + c.slice(1)} 24h change: ${all[c].usd_24h_change >= 0 ? '+' : ''}${all[c].usd_24h_change.toFixed(1)}%`);
const facts = [...lines, ...days].join('\n');
return [{ json: { facts, message: `${snapshot ? 'Prices now' : 'Price alert'}\n\n${lines.join('\n')}\n\nPrices from CoinGecko. Information only, not financial advice.` } }];
