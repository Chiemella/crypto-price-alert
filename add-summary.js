// Adds the AI's sentence to the message, but only if it sticks to the numbers. Otherwise the normal message goes out.
const { message, facts } = $('Write message').first().json;
const answer = $input.first().json?.choices?.[0]?.message?.content;
const text = typeof answer === 'string' ? answer.replace(/[*_`#]/g, '').replace(/\s+/g, ' ').trim() : '';
const numbers = s => (s.match(/\d[\d,]*(?:\.\d+)?/g) || []).map(n => n.replace(/,/g, '').replace(/\.$/, ''));
const known = numbers(facts).map(Number);
const isKnown = n => { const places = (n.split('.')[1] || '').length; return known.some(k => k.toFixed(places) === Number(n).toFixed(places)); };
const offTopic = /\b(buy|sell|invest|hold|because|due to|caused|driven by|news|will|expect|predict|forecast|likely|could|should|may|might)\b/i;
const ok = text.length >= 15 && text.length <= 350 && numbers(text).every(isKnown) && !offTopic.test(text);
const safe = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
return [{ json: { message: ok ? message.replace('\n\nPrices from', `\n\nAI summary: ${safe}\n\nPrices from`) : message, aiUsed: ok } }];
