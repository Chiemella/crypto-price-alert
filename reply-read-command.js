// Works out what was asked. Only answers private chats.
const m = $('Message received').first().json.message;
if (!m || m.chat?.type !== 'private') return [];
const word = (m.text || '').trim().split(/[\s@]/)[0].toLowerCase().replace(/^\//, '');
const command = word === 'start' ? 'start' : ['price', 'prices'].includes(word) ? 'price' : 'help';
// Prices are kept for a minute, so many requests cannot use up the free price feed.
const saved = $getWorkflowStaticData('global');
const fresh = !!saved.prices && Date.now() - saved.at < 60000;
return [{ json: { chatId: String(m.chat.id), command, getPrices: command === 'price' && !fresh } }];
