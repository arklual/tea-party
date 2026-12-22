// Страницы админки. Вход проверяет Teleport, сюда доходят только вошедшие.
import { docx } from './word.js';

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const when = at => new Date(at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const stamp = at => new Date(at).toLocaleString('sv-SE', { timeZone: 'Europe/Moscow' }).slice(0, 16).replace(':', '-');
const show = v => typeof v === 'string' ? v : v.pick ? v.pick.join(', ') : '';
const get = (a, name) => { const r = a.rows.find(r => r[0] === name); return r ? show(r[1]) : ''; };
const words = (n, a, b, c) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? b : c}`;
const heard = v => v.text === null ? 'Ещё не расшифровано' : v.text;

export const fileName = a => `${stamp(a.at)} ${a.id.slice(0, 8)}`;

// вопросы с ответами; история, уточнение и голос собраны под одним заголовком
function groups(a) {
  const m = new Map();
  for (const [name, v] of a.rows) {
    const t = /^(.*) \((уточнение|голос)\)$/.exec(name), base = t ? t[1] : name, text = show(v);
    if (!text && !v.voice) continue;
    if (!m.has(base)) m.set(base, []);
    m.get(base).push({ label: t && t[2] === 'уточнение' ? 'Уточнение' : '', text, voice: v.voice });
  }
  return [...m];
}

export const word = a => docx('Чайная вечеринка', `Ответ ${a.id.slice(0, 8)}, ${stamp(a.at).replace(/-(\d\d)$/, ':$1')}${a.minutes ? `, ${String(a.minutes).replace('.', ',')} мин` : ''}`,
  groups(a).map(([q, list]) => [q, list.map(p => p.voice ? [`Расшифровка записи ${a.voices[p.voice].file}, возможны ошибки`, heard(a.voices[p.voice])] : [p.label, p.text])]));

export function csv(list) {
  const cols = [], cell = s => { s = String(s ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  for (const a of list) a.rows.forEach(([n], i) => { if (!cols.includes(n)) { const prev = i ? cols.indexOf(a.rows[i - 1][0]) : -1; cols.splice(prev + 1, 0, n); } });
  const rows = list.map(a => { const m = new Map(a.rows); return [stamp(a.at), a.id.slice(0, 8), a.minutes, ...cols.map(c => { const v = m.get(c); return v === undefined ? '' : v.voice ? heard(a.voices[v.voice]) : show(v); })]; });
  return '\ufeff' + [['Когда', 'Ответ', 'Минут', ...cols.map(c => c.replace('(голос)', '(расшифровка голоса)'))], ...rows].map(r => r.map(cell).join(';')).join('\r\n');
}

const page = (base, title, body) => `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><link rel="icon" href="${base}/icon.svg"><link rel="stylesheet" href="${base}/fonts.css"><link rel="stylesheet" href="${base}/admin.css"></head><body>${body}</body></html>`;

export function home(base, list, stuck) {
  const voices = list.reduce((n, a) => n + Object.keys(a.voices).length, 0);
  const mins = list.map(a => a.minutes).filter(Boolean).sort((a, b) => a - b), mid = mins[mins.length >> 1];
  const q = new Map();
  for (const a of list) for (const [n, v] of a.rows) if (v.pick && v.pick.length) { if (!q.has(n)) q.set(n, { all: 0, m: new Map() }); const s = q.get(n); s.all++; for (const o of v.pick) s.m.set(o, (s.m.get(o) || 0) + 1); }
  return page(base, 'Ответы: Чайная вечеринка', `<header><h1>Чайная вечеринка</h1>
    <p>${list.length ? `${words(list.length, 'ответ', 'ответа', 'ответов')}, ${words(voices, 'голосовая запись', 'голосовые записи', 'голосовых записей')}${mid ? `. Обычно проходят за ${String(mid).replace('.', ',')} мин` : ''}` : 'Ответов пока нет. Они появятся здесь сразу после отправки.'}</p>
    ${list.length ? `<nav><a class="btn" href="${base}/all.zip">Скачать всё: Word и записи</a><a class="btn alt" href="${base}/answers.csv">Таблица для Excel</a>${base ? `<form method="post" action="${base}/logout"><button class="btn alt">Выйти</button></form>` : ''}</nav>` : ''}</header>
    ${stuck ? `<p class="warn">${words(stuck, 'запись ждёт', 'записи ждут', 'записей ждут')} расшифровки больше часа. Записи целы, но служба распознавания не отвечает: напишите тому, кто следит за сервером.</p>` : ''}
    ${list.length ? `<main><section><h2>Все ответы</h2><table><thead><tr><th>Когда</th><th>Кто</th><th>Последний напиток</th><th>Голос</th><th></th></tr></thead><tbody>${list.map(a => {
      const v = Object.values(a.voices), w = v.filter(x => x.text === null).length;
      return `<tr><td><a href="${base}/r/${a.id}">${when(a.at)}</a></td><td>${esc([get(a, 'Возраст'), get(a, 'Занятие').toLowerCase()].filter(Boolean).join(', '))}</td><td>${esc(get(a, 'Последний напиток'))}</td><td>${v.length ? v.length + (w ? ', ждёт расшифровки' : '') : 'Нет'}</td><td><a href="${base}/r/${a.id}.docx">Word</a></td></tr>`; }).join('')}</tbody></table></section>
    <section><h2>Сводка по кнопкам</h2><div class="sum">${[...q].map(([n, s]) => `<div><h3>${esc(n)}</h3><p>${words(s.all, 'человек ответил', 'человека ответили', 'человек ответили')}</p><ul>${[...s.m].sort((a, b) => b[1] - a[1]).map(([o, c]) => `<li><span>${esc(o)}</span><b>${c}</b><i style="width:${Math.round(c / s.all * 100)}%"></i></li>`).join('')}</ul></div>`).join('')}</div></section></main>` : ''}`);
}

export const one = (base, a) => page(base, 'Ответ ' + a.id.slice(0, 8), `<header><p><a href="${base}/">Все ответы</a></p><h1>Ответ ${a.id.slice(0, 8)}</h1><p>${when(a.at)}${a.minutes ? `, ${String(a.minutes).replace('.', ',')} мин` : ''}</p><nav><a class="btn" href="${base}/r/${a.id}.docx">Скачать Word</a></nav></header>
  <main class="one"><dl>${groups(a).map(([q, list]) => `<dt>${esc(q)}</dt>${list.map(p => p.voice
    ? `<dd><audio controls preload="none" src="${base}/audio/${a.id}/${p.voice}"></audio><small>Автоматическая расшифровка, возможны ошибки</small>${esc(heard(a.voices[p.voice]))}</dd>`
    : `<dd>${p.label ? `<small>${p.label}</small>` : ''}${esc(p.text)}</dd>`).join('')}`).join('')}</dl>
  <details><summary>Удалить этот ответ</summary><form method="post" action="${base}/r/${a.id}/delete"><p>Ответ и записи удалятся навсегда.</p><button>Удалить навсегда</button></form></details></main>`);

export const login = (base, bad) => page(base, 'Вход: Чайная вечеринка', `<main class="login"><h1>Ответы опроса</h1><form method="post" action="${base}/login">
  <label for="u">Логин</label><input id="u" name="login" autocomplete="username" autocapitalize="none" required>
  <label for="p">Пароль</label><input id="p" name="password" type="password" autocomplete="current-password" required>
  ${bad ? `<p role="alert">${bad}</p>` : ''}<button class="btn">Войти</button></form></main>`);
