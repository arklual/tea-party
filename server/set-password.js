// Читает пароль из переменной PASSWORD и печатает хеш для секрета.
import { hash } from './auth.js';
const p = (process.env.PASSWORD || '').trim();
if (p.length < 12 || /^(admin|password|qwerty|12345)/i.test(p) || new Set(p).size < 6) { console.error('СЛАБЫЙ: нужно от 12 знаков, не начиная с admin, password, qwerty или 12345'); process.exit(1); }
process.stdout.write(await hash(p));
