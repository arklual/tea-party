// Два порта в одном процессе: 8080 публичный (опрос, приём ответов, очередь расшифровки), 8081 админка (только через Teleport).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHash, timingSafeEqual } from 'node:crypto';
import { Store, Refused } from './store.js';
import { zip } from './word.js';
import * as admin from './admin.js';
import { Auth } from './auth.js';

const { DATA = '/data', SITE = '/app/site', PORT = 8080, ADMIN_PORT = 8081, WORKER_TOKEN = '', ADMIN_HASH = '' } = process.env;
if (WORKER_TOKEN.length < 32) throw Error('WORKER_TOKEN не задан');
const auth = /^[0-9a-f]{32}:[0-9a-f]{64}$/.test(ADMIN_HASH.trim()) ? new Auth(ADMIN_HASH.trim()) : null;
const store = new Store(DATA), HERE = import.meta.dirname;
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2' };

// файлы опроса читаем при запуске: наружу уходит только то, что в этом списке
const files = new Map();
(function walk(dir, url) { for (const f of fs.readdirSync(dir, { withFileTypes: true })) f.isDirectory() ? walk(path.join(dir, f.name), url + f.name + '/') : files.set(url + f.name, { body: fs.readFileSync(path.join(dir, f.name)), type: TYPES[f.name.split('.').pop()] || 'application/octet-stream' }); })(SITE, '/');
files.set('/', files.get('/index.html'));
const css = { body: fs.readFileSync(path.join(HERE, 'admin.css')), type: TYPES.css };

const send = (res, code, body = '', head = {}) => { res.writeHead(code, { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body), ...head }); res.end(res.req.method === 'HEAD' ? undefined : body); };
const json = (res, code, o) => send(res, code, JSON.stringify(o), { 'Content-Type': 'application/json' });
const file = (res, f) => send(res, 200, f.body, { 'Content-Type': f.type, 'Cache-Control': /woff2|png|svg/.test(f.type) ? 'public, max-age=86400' : 'no-cache',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" });

let reading = 0;
async function text(req, max) {
  if (Number(req.headers['content-length']) > max) throw new Refused(413, 'too big');
  if (reading >= 4) throw new Refused(503, 'busy');
  reading++;
  try { const c = []; let n = 0; for await (const b of req) { n += b.length; if (n > max) throw new Refused(413, 'too big'); c.push(b); } return Buffer.concat(c).toString(); }
  finally { reading--; }
}
const body = async (req, max) => { const t = await text(req, max); try { return JSON.parse(t); } catch { throw new Refused(400, 'json'); } };
// общий потолок приёма: адрес человека до нас не доходит (перед Caddy стоит TCP-прокси)
const recent = []; const tooMany = () => { const t = Date.now(); while (recent[0] < t - 600000) recent.shift(); return recent.push(t) > 300; };

const sha = s => createHash('sha256').update(s).digest();
const isWorker = req => timingSafeEqual(sha(req.headers.authorization || ''), sha('Bearer ' + WORKER_TOKEN));

// звук разбирает ffmpeg здесь, в поде без сети и без ключей
const wav = f => new Promise((ok, no) => {
  const p = spawn('ffmpeg', ['-v', 'error', '-nostdin', '-protocol_whitelist', 'file,pipe', '-i', f, '-map', '0:a:0', '-t', '150', '-ac', '1', '-ar', '16000', '-f', 'wav', '-'], { timeout: 30000, killSignal: 'SIGKILL' });
  const c = []; let err = ''; p.stdout.on('data', b => c.push(b)); p.stderr.on('data', b => { err = (err + b).slice(-300); }); p.on('error', no); p.on('close', code => code === 0 && c.length ? ok(Buffer.concat(c)) : no(Error('ffmpeg: ' + err)));
});
const FAILED = '[не удалось расшифровать, послушайте запись]', leased = new Map();
const day = { d: '', n: 0 };
async function next() {
  const today = new Date().toISOString().slice(0, 10); if (day.d !== today) { day.d = today; day.n = 0; }
  if (day.n >= 300) return null; // чтобы чужие отправки не съели подписку
  for (const [a, key] of store.waiting()) {
    const lk = a.id + '/' + key; if (leased.get(lk) > Date.now()) continue;
    leased.set(lk, Date.now() + 180000);
    try { const w = await wav(store.file(a, key)); day.n++; return { id: a.id, key, wav: w.toString('base64') }; }
    catch (e) { console.error('звук', lk, e.message); done({ id: a.id, key, error: 'звук' }); }
  }
  return null;
}
function done({ id, key, text, error }) {
  const a = store.all.get(id), v = a && Object.hasOwn(a.voices, key) && a.voices[key]; if (!v || v.text !== null) return;
  if (typeof text === 'string') { const t = text.trim(); v.text = !t || /^(субтитры |редактор субтитров|продолжение следует|спасибо за просмотр)/i.test(t) ? '[речи не слышно]' : t.slice(0, 20000); }
  else if (error && ++v.tries >= 5) v.text = FAILED;
  leased.delete(id + '/' + key); store.save(a);
}

const guard = fn => async (req, res) => {
  try { await fn(req, res, new URL(req.url, 'http://x').pathname); }
  catch (e) { if (!(e instanceof Refused)) console.error(e); if (!res.headersSent) json(res, e.code >= 400 ? e.code : 500, { ok: false, error: e instanceof Refused ? e.message : 'server' }); else res.destroy(); }
};

const pub = http.createServer({ requestTimeout: 120000 }, guard(async (req, res, url) => {
  if (url === '/api/health') return json(res, 200, { ok: true });
  if (url === '/api/answers' && req.method === 'POST') { if (tooMany()) throw new Refused(429, 'slow down'); store.add(await body(req, 14 << 20)); return json(res, 200, { ok: true }); }
  if (url.startsWith('/api/worker/')) {
    if (!isWorker(req)) throw new Refused(401, 'token');
    if (url === '/api/worker/next' && req.method === 'POST') { const j = await next(); return j ? json(res, 200, j) : send(res, 204); }
    if (url === '/api/worker/done' && req.method === 'POST') { done(await body(req, 1 << 20)); return json(res, 200, { ok: true }); }
  }
  if (auth && url === '/admin') return send(res, 308, '', { Location: '/admin/' });
  if (auth && url.startsWith('/admin/')) return signed(req, res, url.slice(6));
  const f = files.get(url);
  if (f && (req.method === 'GET' || req.method === 'HEAD')) return file(res, f);
  send(res, 404, 'Такой страницы нет', { 'Content-Type': 'text/plain; charset=utf-8' });
}));

const CSP = { 'Content-Security-Policy': "default-src 'none'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self'; media-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" };
const attach = n => ({ 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(n)}` });
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const own = req => req.headers['sec-fetch-site'] ? req.headers['sec-fetch-site'] === 'same-origin' : !!req.headers.origin && URL.parse(req.headers.origin)?.host === req.headers.host;
const open = url => url === '/admin.css' || url === '/icon.svg' || url === '/fonts.css' || url.startsWith('/fonts/');

// админка на публичном адресе: сначала пароль, потом те же страницы
async function signed(req, res, url) {
  const html = (code, b) => send(res, code, b, { 'Content-Type': TYPES.html, ...CSP }), cookie = (v, age) => `tea=${v}; Path=/admin/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`;
  if (url === '/login' && req.method === 'POST') {
    if (!own(req)) throw new Refused(403, 'origin');
    const f = new URLSearchParams(await text(req, 2000)), r = await auth.enter(f.get('login')?.trim(), f.get('password')?.trim() ?? '');
    return r.token ? send(res, 303, '', { Location: '/admin/', 'Set-Cookie': cookie(r.token, 604800) }) : html(401, admin.login('/admin', r.bad));
  }
  if (!auth.valid(req) && !open(url)) return req.method === 'GET' && url === '/' ? html(200, admin.login('/admin')) : send(res, 303, '', { Location: '/admin/' });
  if (url === '/logout' && req.method === 'POST') { if (!own(req)) throw new Refused(403, 'origin'); auth.leave(req); return send(res, 303, '', { Location: '/admin/', 'Set-Cookie': cookie('', 0) }); }
  return results(req, res, url, '/admin');
}

async function results(req, res, url, base) {
  const html = b => send(res, 200, b, { 'Content-Type': TYPES.html, ...CSP }); let m;
  if (req.method === 'POST') {
    if (!own(req)) throw new Refused(403, 'origin');
    if (!(m = /^\/r\/([\w-]+)\/delete$/.exec(url))) throw new Refused(404, 'no page');
    store.remove(m[1]); return send(res, 303, '', { Location: base + '/' });
  }
  if (url === '/health') return json(res, 200, { ok: true });
  if (url === '/') return html(admin.home(base, store.list(), store.waiting().filter(([a]) => Date.now() - Date.parse(a.at) > 3600000).length));
  if (url === '/admin.css') return file(res, css);
  if (url === '/icon.svg' || url === '/fonts.css' || url.startsWith('/fonts/')) { const f = files.get(url); if (f) return file(res, f); }
  if (url === '/answers.csv') return send(res, 200, admin.csv(store.list()), { 'Content-Type': 'text/csv; charset=utf-8', ...attach('Чайная вечеринка.csv') });
  if (url === '/all.zip') {
    const list = store.list(), out = [['Все ответы.csv', admin.csv(list)]];
    for (const a of list) { const n = admin.fileName(a); out.push([n + '.docx', admin.word(a)]); for (const v of Object.keys(a.voices)) out.push([`Записи/${n} ${a.voices[v].file}`, fs.readFileSync(store.file(a, v))]); }
    return send(res, 200, zip(out), { 'Content-Type': 'application/zip', ...attach('Чайная вечеринка.zip') });
  }
  if ((m = /^\/r\/([\w-]+)(\.docx)?$/.exec(url)) && store.all.has(m[1])) { const a = store.all.get(m[1]); return m[2] ? send(res, 200, admin.word(a), { 'Content-Type': DOCX, ...attach(admin.fileName(a) + '.docx') }) : html(admin.one(base, a)); }
  if ((m = /^\/audio\/([\w-]+)\/([A-Za-z]+)$/.exec(url)) && store.all.has(m[1]) && Object.hasOwn(store.all.get(m[1]).voices, m[2])) {
    const a = store.all.get(m[1]), b = fs.readFileSync(store.file(a, m[2])), r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ''), h = { 'Content-Type': a.voices[m[2]].mime, 'Accept-Ranges': 'bytes' };
    if (!r || (!r[1] && !r[2])) return send(res, 200, b, h);
    const from = r[1] ? +r[1] : Math.max(0, b.length - r[2]), to = r[1] && r[2] ? Math.min(+r[2], b.length - 1) : b.length - 1; // Safari просит звук частями
    if (from > to) return send(res, 416, '', { 'Content-Range': `bytes */${b.length}` });
    return send(res, 206, b.subarray(from, to + 1), { ...h, 'Content-Range': `bytes ${from}-${to}/${b.length}` });
  }
  send(res, 404, 'Такой страницы нет', { 'Content-Type': 'text/plain; charset=utf-8' });
}
const adm = http.createServer(guard((req, res, url) => results(req, res, url, '')));

pub.listen(PORT); adm.listen(ADMIN_PORT);
console.log(`ответов: ${store.all.size}, ждут расшифровки: ${store.waiting().length}`);
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { pub.close(); adm.close(); setTimeout(() => process.exit(0), 3000).unref(); });
