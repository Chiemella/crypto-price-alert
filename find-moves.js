// Compares each price with the last one we alerted on, so the same move is never sent twice.
// The saved prices only persist when the workflow is switched on (n8n does not keep them for runs by hand).
const settings = $('Settings').first().json;
const limit = Number(settings.limitPercent);
if (!(limit > 0)) throw new Error('limitPercent must be more than 0');
const prices = $input.first().json;
const coins = settings.coins.split(',').map(c => c.trim()).filter(Boolean);

// Run by hand: show the prices right now, and leave the saved ones alone.
if ($('Run by hand').isExecuted) {
  return coins.filter(c => prices[c]?.usd > 0).map(c => ({ json: { coin: c, now: prices[c].usd, day: prices[c].usd_24h_change ?? null } }));
}

const saved = $getWorkflowStaticData('global');
saved.base = saved.base || {};

const moves = [];
for (const coin of coins) {
  const now = prices[coin]?.usd;
  if (typeof now !== 'number' || now <= 0) continue; // missing or bad price: skip, never guess
  const before = saved.base[coin];
  if (before === undefined) { saved.base[coin] = now; continue; } // first look: remember it, no alert
  const percent = (now - before) / before * 100;
  if (Math.abs(percent) >= limit) {
    moves.push({ json: { coin, before, now, percent: Math.round(percent * 100) / 100, day: prices[coin].usd_24h_change ?? null } });
    saved.base[coin] = now;
  }
}
return moves;
