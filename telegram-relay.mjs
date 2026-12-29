// Lets n8n's Telegram trigger work on a PC that is not open to the internet.
// Telegram normally pushes messages to a public address. This asks Telegram for new messages instead
// and hands them to n8n on the same PC. It keeps the bot token in memory only and never prints it.
import http from 'node:http';
const API = process.env.TELEGRAM_API || 'https://api.telegram.org';
const PORT = Number(process.env.TELEGRAM_RELAY_PORT || 5690);
const parent = Number(process.argv[2]) || 0; // stop when n8n stops
const hooks = new Map(); // token -> { url, secret, allowed, stop }
const wait = ms => new Promise(r => setTimeout(r, ms));
const log = m => console.log(`[telegram relay] ${m}`);
const call = async (token, method, body, ms = 15000) =>
  (await fetch(`${API}/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) })).json();

async function deliver(hook, update) {
  for (let i = 0; i < 5 && !hook.stop; i++) {
    try {
      const r = await fetch(hook.url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': hook.secret || '' }, body: JSON.stringify(update), signal: AbortSignal.timeout(30000) });
      if (r.ok) return;
    } catch {}
    await wait(2000);
  }
  if (!hook.stop) log('n8n did not take a message, so it was skipped');
}

async function poll(token, hook) {
  let offset, down = false;
  while (!hook.stop) {
    try {
      const r = await call(token, 'getUpdates', { offset, timeout: 25, allowed_updates: hook.allowed }, 40000);
      if (!r.ok) throw new Error();
      if (down) { log('connected again'); down = false; }
      for (const u of r.result) {
        if (hook.stop) return;
        await deliver(hook, u);
        if (!hook.stop) offset = u.update_id + 1;
      }
    } catch {
      if (!down && !hook.stop) { log('cannot reach Telegram, trying again every 5 seconds'); down = true; }
      await wait(5000);
    }
  }
}

const stop = token => { const h = hooks.get(token); if (h) h.stop = true; hooks.delete(token); };

http.createServer(async (req, res) => {
  const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  try {
    if (req.url === '/health') return send(200, { ok: true, listening: hooks.size });
    const [, token, method] = req.url.match(/^\/bot([^/]+)\/(\w+)/) || [];
    if (!token) return send(404, { ok: false, error_code: 404, description: 'Not found' });
    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks);
    if (method === 'getWebhookInfo') return send(200, { ok: true, result: { url: hooks.get(token)?.url0 || '', pending_update_count: 0 } });
    if (method === 'deleteWebhook') { stop(token); return send(200, { ok: true, result: true }); }
    if (method === 'setWebhook') {
      const b = JSON.parse(raw), u = new URL(b.url);
      if (!['localhost', '127.0.0.1'].includes(u.hostname)) return send(400, { ok: false, error_code: 400, description: 'Bad Request: the relay only delivers to this PC' });
      const r = await call(token, 'deleteWebhook', { drop_pending_updates: !!b.drop_pending_updates });
      if (!r.ok) return send(r.error_code || 400, r);
      stop(token);
      u.hostname = '127.0.0.1'; // n8n listens here only
      const hook = { url: u.href, url0: b.url, secret: b.secret_token, allowed: b.allowed_updates || [], stop: false };
      hooks.set(token, hook); poll(token, hook); log('listening for messages');
      return send(200, { ok: true, result: true });
    }
    // Everything else, such as sending a message, goes straight to Telegram.
    const r = await fetch(API + req.url, { method: req.method, headers: { 'content-type': req.headers['content-type'] || 'application/json' }, body: raw.length ? raw : undefined, signal: AbortSignal.timeout(60000) });
    res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'application/json' });
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch { if (!res.headersSent) send(502, { ok: false, error_code: 502, description: 'The relay could not reach Telegram' }); else res.end(); }
}).on('error', e => { log(e.code === 'EADDRINUSE' ? `port ${PORT} is already in use` : 'could not start'); process.exit(1); })
  .listen(PORT, '127.0.0.1', () => log(`ready on port ${PORT}`));
if (parent) setInterval(() => { try { process.kill(parent, 0); } catch { process.exit(0); } }, 2000);
