// Вход в админку по логину и паролю. В секрете лежит только scrypt-хеш: соль:хеш.
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
const kdf = promisify(scrypt), N = { N: 32768, r: 8, p: 1, maxmem: 64 << 20 }, DAY = 86400000, WINDOW = 600000;
const sha = s => createHash('sha256').update(s).digest('hex');

export async function hash(password) { const salt = randomBytes(16); return salt.toString('hex') + ':' + (await kdf(password, salt, 32, N)).toString('hex'); }

export class Auth {
  constructor(stored) { [this.salt, this.want] = stored.split(':').map(h => Buffer.from(h, 'hex')); this.sessions = new Map(); this.fails = []; this.busy = false; }
  // адрес человека до нас не доходит, поэтому потолок попыток общий; запасной вход есть через Teleport
  async enter(login, password) {
    const t = Date.now(); this.fails = this.fails.filter(f => f > t - WINDOW);
    if (this.busy || this.fails.length >= 15) return { bad: 'Слишком много попыток. Подожди десять минут.' };
    this.busy = true; let ok;
    try { ok = timingSafeEqual(await kdf(String(password).slice(0, 200), this.salt, 32, N), this.want) && login === 'admin'; } finally { this.busy = false; }
    if (!ok) { this.fails.push(t); return { bad: 'Логин или пароль не подошли.' }; }
    const token = randomBytes(32).toString('base64url');
    for (const [k, end] of this.sessions) if (end < t) this.sessions.delete(k);
    this.sessions.set(sha(token), t + 7 * DAY); return { token };
  }
  key(req) { const m = /(?:^|;\s*)tea=([\w-]{43})(?:;|$)/.exec(req.headers.cookie || ''); return m && sha(m[1]); }
  valid(req) { return this.sessions.get(this.key(req)) > Date.now(); }
  leave(req) { this.sessions.delete(this.key(req)); }
}
