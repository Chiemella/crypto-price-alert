// Writes the answer. Never guesses a price: if the feed fails, it says so.
const { chatId, command, getPrices } = $('Read command').first().json;
const settings = $('Settings').first().json;
const coins = settings.coins.split(',').map(c => c.trim()).filter(Boolean);
const name = c => c[0].toUpperCase() + c.slice(1);
const money = n => '$' + n.toLocaleString('en-US', { maximumFractionDigits: n < 1 ? 6 : 2 });
const list = coins.map(name).join(', ').replace(/, ([^,]*)$/, ' and $1');
const commands = '/price - prices right now\n/help - what I can do';
const safety = 'Information only, not financial advice. I never ask for deposits, wallet addresses or passwords.';

let message;
if (command === 'price') {
  const saved = $getWorkflowStaticData('global');
  if (getPrices) {
    const got = $input.first().json;
    if (coins.some(c => got[c]?.usd > 0)) { saved.prices = got; saved.at = Date.now(); } else { delete saved.prices; }
  }
  const lines = coins.filter(c => saved.prices?.[c]?.usd > 0).map(c => {
    const p = saved.prices[c], day = p.usd_24h_change;
    return `${name(c)}: ${money(p.usd)}${typeof day === 'number' ? ` (24h: ${day >= 0 ? '+' : ''}${day.toFixed(1)}%)` : ''}`;
  });
  message = lines.length ? `Prices now\n\n${lines.join('\n')}\n\nPrices from CoinGecko. Information only, not financial advice.` : 'I could not get the prices just now. Please try /price again in a minute.';
} else if (command === 'start') {
  message = `Welcome to Market Move Alerts.\n\nI check ${list} every 15 minutes and flag any move of ${settings.limitPercent}% or more.\n\n${commands}\n\nThis is a demo, so automatic alerts go to its owner only. ${safety}`;
} else {
  message = `Here is what I can do:\n\n${commands}\n\n${safety}`;
}
return [{ json: { chatId, message } }];
