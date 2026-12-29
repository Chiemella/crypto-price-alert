// After n8n starts, switches the replies off and on once, so n8n registers the bot with the relay again.
// Does nothing if the replies are not installed or were switched off on purpose.
import { DatabaseSync } from 'node:sqlite'; import { execFileSync } from 'node:child_process';
import { existsSync, rmSync, writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url';
const ID = 'telegramReplies1', dir = process.env.N8N_USER_FOLDER, marker = `${dir}/.replies-were-on`; // marker: finish the job if the PC stops halfway
const relay = `http://127.0.0.1:${process.env.TELEGRAM_RELAY_PORT || 5690}/health`;
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (test, tries) => { for (let i = 0; i < tries; i++) { try { if (await test()) return true; } catch {} await wait(1000); } return false; };
const ask = sql => { const db = new DatabaseSync(`${dir}/.n8n/database.sqlite`, { readOnly: true }); try { return db.prepare(sql).get(ID); } finally { db.close(); } };
const applied = () => ask('select status from workflow_publication_outbox where workflowId = ? order by id desc limit 1')?.status === 'completed';
const n8n = cmd => execFileSync(fileURLToPath(new URL('./start-n8n.sh', import.meta.url)), [cmd, `--id=${ID}`], { stdio: 'ignore', timeout: 90000, env: { ...process.env, N8N_RUNNERS_BROKER_PORT: '5692' } });
const listening = async () => (await (await fetch(relay)).json()).listening > 0;
try {
  if (!await until(async () => (await fetch(`http://127.0.0.1:${process.env.N8N_PORT || 5678}/healthz`)).ok, 120)) throw 0;
  const on = ask('select active from workflow_entity where id = ?')?.active;
  if (on === undefined || (!on && !existsSync(marker)) || await listening()) process.exit(0);
  writeFileSync(marker, '');
  if (on) { n8n('unpublish:workflow'); await until(applied, 30); }
  n8n('publish:workflow');
  if (!await until(listening, 40)) throw 0;
  rmSync(marker, { force: true });
  console.log('[telegram relay] replies are back on');
} catch { console.log('[telegram relay] could not switch the replies back on. In n8n, switch Telegram Replies off and on'); }
