// Расшифровка голоса по подписке ChatGPT: вход Codex этой машины, как в голосовом вводе harnessly.
// Берёт записи с сервера опроса по одной и возвращает текст. Ключи подписки машину не покидают.
// Адрес распознавания неофициальный: OpenAI может закрыть его в любой момент.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFile } = require('node:child_process');
const { TEA_URL, WORKER_TOKEN, CODEX_HOME = path.join(os.homedir(), '.codex'), TRANSCRIBE = 'https://chatgpt.com/backend-api/transcribe' } = process.env;
const sleep = s => new Promise(r => setTimeout(r, s * 1000));
const api = (what, body) => fetch(`${TEA_URL}/api/worker/${what}`, { method: 'POST', headers: { Authorization: 'Bearer ' + WORKER_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}), signal: AbortSignal.timeout(60000) });

function login() {
  const t = JSON.parse(fs.readFileSync(path.join(CODEX_HOME, 'auth.json'))).tokens;
  const exp = JSON.parse(Buffer.from(t.access_token.split('.')[1], 'base64url')).exp;
  return { key: t.access_token, account: t.account_id, left: exp - Date.now() / 1000 };
}
// ключ обновляет сам Codex, мы только запускаем его, когда срок на исходе
const renew = () => new Promise(r => execFile('codex', ['debug', 'models'], { timeout: 60000 }, e => { if (e) console.error('codex не обновил вход:', e.code || e.message); r(); }));

async function hear(wav) {
  if (login().left < 240) await renew();
  const l = login(), f = new FormData();
  f.set('file', new Blob([wav], { type: 'audio/wav' }), 'audio.wav'); f.set('language', 'ru');
  return fetch(TRANSCRIBE, { method: 'POST', redirect: 'manual', body: f, signal: AbortSignal.timeout(90000), headers: { Authorization: 'Bearer ' + l.key, 'ChatGPT-Account-Id': l.account, 'User-Agent': 'harnessly-voice' } });
}

async function step() { // сколько секунд ждать до следующей записи
  const r = await api('next');
  if (r.status === 204) return 20;
  if (!r.ok) throw Error('сервер опроса ответил ' + r.status);
  const job = await r.json(), t = await hear(Buffer.from(job.wav, 'base64'));
  if (t.ok) {
    const { text } = await t.json(); if (typeof text !== 'string') throw Error('ответ распознавания без текста');
    const d = await api('done', { id: job.id, key: job.key, text }); if (!d.ok) throw Error('не принят текст: ' + d.status);
    console.log('расшифровано', job.id.slice(0, 8), job.key); return 1;
  }
  console.error('распознавание ответило', t.status);
  // лимит, вход или закрытый способ: запись не виновата, она останется в очереди
  if (t.status === 429) return Math.min(Math.max(Number(t.headers.get('retry-after')) || 600, 60), 21600);
  if (t.status === 401) { await renew(); return 300; }
  if ([403, 404, 410].includes(t.status)) return 1800;
  await api('done', { id: job.id, key: job.key, error: String(t.status) }); return 60;
}
(async () => { for (;;) { let s = 60; try { s = await step(); } catch (e) { console.error(e.message); } await sleep(s); } })();
