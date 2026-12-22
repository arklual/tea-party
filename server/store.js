// Хранилище: папка на человека, внутри answer.json и записи голоса.
import fs from 'node:fs';
import path from 'node:path';

const MB = 1 << 20, LIMIT = { answers: 5000, bytes: 2048 * MB, voice: 3 * MB };
const EXT = { webm: 'webm', mp4: 'm4a', ogg: 'ogg' };
export class Refused extends Error { constructor(code, m) { super(m); this.code = code; } }
const need = (ok, m) => { if (!ok) throw new Refused(400, m); };
const str = (v, n) => { need(typeof v === 'string', 'text'); return v.slice(0, n).toWellFormed(); };

export class Store {
  constructor(dir) {
    this.dir = path.join(dir, 'answers'); this.all = new Map(); this.bytes = 0;
    fs.mkdirSync(this.dir, { recursive: true });
    for (const id of fs.readdirSync(this.dir)) {
      if (id.startsWith('.')) { fs.rmSync(path.join(this.dir, id), { recursive: true, force: true }); continue; } // недописанный ответ
      try { const a = JSON.parse(fs.readFileSync(path.join(this.dir, id, 'answer.json'))); this.all.set(id, a); this.bytes += a.bytes; }
      catch (e) { console.error('не читается ответ', id, e.message); }
    }
  }
  add(d) {
    need(d && /^[\w-]{8,60}$/.test(d.id), 'id'); need(Array.isArray(d.rows) && d.rows.length > 0 && d.rows.length <= 90, 'rows');
    if (this.all.has(d.id)) return; // повторная отправка
    if (this.all.size >= LIMIT.answers || this.bytes > LIMIT.bytes) throw new Refused(507, 'full');
    const voices = {}, files = [];
    const rows = d.rows.map(r => {
      need(Array.isArray(r) && r.length === 2, 'row');
      const name = str(r[0], 100).trim(), v = r[1]; need(name, 'name');
      if (typeof v === 'string') return [name, str(v, 4000).trim()];
      need(v && typeof v === 'object', 'value');
      if (Array.isArray(v.pick)) { need(v.pick.length <= 20, 'pick'); return [name, { pick: v.pick.map(o => str(o, 100)) }]; }
      need(/^[A-Za-z]{1,30}$/.test(v.voice) && !voices[v.voice] && files.length < 6, 'voice');
      const a = d.audio && Object.hasOwn(d.audio, v.voice) ? d.audio[v.voice] : null, m = a && /^audio\/(webm|mp4|ogg)\b/.exec(a.mime); need(m && typeof a.data === 'string', 'audio');
      const buf = Buffer.from(a.data, 'base64'); need(buf.length > 0 && buf.length <= LIMIT.voice, 'audio size');
      const file = `${v.voice}.${EXT[m[1]]}`; files.push([file, buf]);
      voices[v.voice] = { file, mime: `audio/${m[1]}`, text: null, tries: 0 };
      return [name, { voice: v.voice }];
    });
    const minutes = Number(d.minutes), a = { id: d.id, at: new Date().toISOString(), minutes: minutes > 0 && minutes < 1e5 ? Math.round(minutes * 10) / 10 : null, rows, voices };
    a.bytes = files.reduce((n, f) => n + f[1].length, JSON.stringify(rows).length);
    const tmp = path.join(this.dir, '.' + a.id); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp);
    for (const [f, b] of files) fs.writeFileSync(path.join(tmp, f), b);
    fs.writeFileSync(path.join(tmp, 'answer.json'), JSON.stringify(a));
    fs.renameSync(tmp, path.join(this.dir, a.id));
    this.all.set(a.id, a); this.bytes += a.bytes;
  }
  save(a) { const f = path.join(this.dir, a.id, 'answer.json'); fs.writeFileSync(f + '.tmp', JSON.stringify(a)); fs.renameSync(f + '.tmp', f); }
  file(a, key) { return path.join(this.dir, a.id, a.voices[key].file); }
  remove(id) { const a = this.all.get(id); if (!a) return; fs.rmSync(path.join(this.dir, id), { recursive: true, force: true }); this.all.delete(id); this.bytes -= a.bytes; }
  waiting() { const w = []; for (const a of this.all.values()) for (const [key, v] of Object.entries(a.voices)) if (v.text === null) w.push([a, key]); return w; }
  list() { return [...this.all.values()].sort((a, b) => a.at < b.at ? 1 : -1); }
}
