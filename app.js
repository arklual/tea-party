(() => {
  const app = document.getElementById('app'), KEY = 'tea-party-1', MAX_SEC = 120;
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2);
  const fresh = () => ({ i: -1, A: {}, order: shuffle([...BRANDS]), asked: {}, none: {}, id: uid(), began: 0 });
  let S = { ...fresh(), ...load() };
  let voices = {}, rec = null, asking = false, busy = false, error = '', timer = 0;
  const canRecord = !!(window.MediaRecorder && navigator.mediaDevices?.getUserMedia);
  const list = () => steps(S.A, S.order);

  // фон темнеет, пока чай заваривается
  const mix = (a, b, t) => '#' + [1, 3, 5].map(k => Math.round(parseInt(a.substr(k, 2), 16) * (1 - t) + parseInt(b.substr(k, 2), 16) * t).toString(16).padStart(2, '0')).join('');
  function brew(p) {
    const c = ['#ffd34d', '#f9a834', '#dc6320', '#9c2f12'], x = Math.min(.999, Math.max(0, p)) * 3, n = Math.floor(x);
    const col = mix(c[n], c[n + 1], x - n), r = document.documentElement.style;
    r.setProperty('--brew', col); r.setProperty('--deep', mix(col, '#7a1d08', .28));
    document.querySelector('meta[name=theme-color]').content = col;
  }

  const has = p => {
    const v = S.A[p.key];
    if (p.t === 'one') return p.opts.includes(v);
    if (p.t === 'many') return !!(v && v.length);
    if (p.t === 'story') return !!voices[p.key] || (v || '').trim().length > 2 || !!S.none[p.key];
    return !!(v || '').trim();
  };
  const done = st => st.parts.every(p => p.req === false || has(p) || (p.key === 'role' && (S.A.roleOwn || '').trim()));

  const mic = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a4 4 0 0 0 4-4V6a4 4 0 0 0-8 0v5a4 4 0 0 0 4 4zm7-4a7 7 0 0 1-6 6.9V22h-2v-4.100A7 7 0 0 1 5 11h2a5 5 0 0 0 10 0z"/></svg>';
  const lab = (p, f) => p.label ? `<label class="lab" for="${f}">${p.label}</label>` : '';
  function partHTML(p, st, n) {
    const v = S.A[p.key], f = 'f' + n, name = esc(p.label || st.title);
    if (p.t === 'one' || p.t === 'many') {
      const sel = p.t === 'one' ? [v] : v || [];
      const full = p.max && sel.length >= p.max;
      return `<div class="part" role="group" aria-label="${name}">${p.label ? `<div class="lab">${p.label}</div>` : ''}<div class="opts${p.cols ? ' c' : ''}">${p.opts.map((o, k) => {
        const t = o.replace(/^!/, ''), on = sel.includes(t);
        return `<button type="button" data-p="${n}" data-o="${k}" aria-pressed="${on}"${full && !on ? ' disabled' : ''}>${esc(t)}</button>`; }).join('')}</div></div>`;
    }
    if (p.t === 'text') {
      const a = `id="${f}" data-t="${esc(p.key)}" aria-label="${name}" maxlength="600" placeholder="${esc(p.ph || '')}"`;
      return `<div class="part">${lab(p, f)}${p.big ? `<textarea class="mid" ${a}>${esc(v || '')}</textarea>` : `<input ${a} value="${esc(v || '')}" autocomplete="off">`}</div>`;
    }
    const vo = voices[p.key], on = rec && rec.key === p.key;
    return `<div class="part">${lab(p, f)}
      <ul class="hints">${p.hints.map(h => `<li>${h}</li>`).join('')}</ul>
      <textarea id="${f}" data-t="${p.key}" aria-label="${name}" maxlength="3000" placeholder="Пиши как другу, с подробностями">${esc(v || '')}</textarea>
      ${canRecord ? `<div class="voice">${vo ? `<audio controls src="${vo.url}"></audio><button type="button" class="quiet" data-del="${p.key}">Удалить запись</button>`
        : `<button type="button" class="mic${on ? ' on' : ''}" data-rec="${p.key}">${mic}<span>${on ? 'Остановить 0:00' : 'Рассказать голосом'}</span></button><span class="note">До двух минут. Запись услышит только команда опроса.</span>`}</div>` : ''}
      ${S.asked[p.key] ? `<div class="follow"><label class="lab" for="${f}b">${p.follow}</label><textarea class="mid" id="${f}b" data-t="${p.key}+" maxlength="1500">${esc(S.A[p.key + '+'] || '')}</textarea></div>` : ''}</div>`;
  }

  function render(enter) {
    clearTimeout(timer);
    if (S.result) return end();
    if (S.i < 0) return start();
    const L = list(); S.i = Math.min(S.i, L.length - 1);
    const st = L[S.i], last = S.i === L.length - 1;
    brew((S.i + 1) / L.length);
    if (S.stop) {
      app.innerHTML = `<div class="tagwrap"><div class="string"></div><div class="tag enter"><div class="hole"></div><h2 tabindex="-1">Спасибо, что заглянул(а)!</h2><p class="sub">В опросе участвуют люди от 18 лет. Ответы не отправлены.</p><div class="foot"><button class="main" data-a="unstop">Исправить возраст</button></div></div></div>`;
      return;
    }
    const story = st.parts.find(p => p.t === 'story');
    const traits = st.guest && S.A['g:' + st.guest];
    app.innerHTML = `<div class="tagwrap"><div class="string"></div><div class="tag${enter ? ' enter' : ''}"><div class="hole"></div>
      <div class="top">${st.lock ? '' : '<button type="button" class="quiet" data-a="back">Назад</button>'}<progress max="${L.length}" value="${S.i + 1}" aria-label="Чай заваривается"></progress></div>
      ${st.guest ? guestArt(traits && traits[traits.length - 1]) : ''}
      <h2 tabindex="-1">${esc(st.title)}</h2>${st.sub ? `<p class="sub">${st.sub}</p>` : ''}
      ${st.parts.map((p, n) => partHTML(p, st, n)).join('')}
      <div class="foot"><p class="err" role="alert"${error ? '' : ' hidden'}>${error}</p>
        <button type="button" class="main" data-a="next">${last ? 'Отправить и узнать, какой я гость' : 'Дальше'}</button>
        ${story ? `<button type="button" class="quiet" data-a="none">${story.none || 'Не могу вспомнить'}</button>` : ''}</div></div></div>`;
    sync();
    if (enter) { scrollTo(0, 0); app.querySelector('h2').focus({ preventScroll: true }); }
  }
  // состояние кнопки меняем без перерисовки, чтобы не терять курсор в поле
  function sync() {
    const L = list(), st = L[S.i], b = app.querySelector('[data-a=next]'); if (!b || !st) return;
    b.disabled = busy || !!rec || !done(st);
    const back = app.querySelector('[data-a=back]'); if (back) back.disabled = busy;
    if (busy) b.textContent = 'Отправляем…';
    else if (st.parts.some(p => p.skip)) b.textContent = st.parts.some(has) ? 'Дальше' : 'Пропустить';
    const none = app.querySelector('[data-a=none]'), sp = st.parts.find(p => p.t === 'story');
    if (none && sp) none.hidden = busy || !!rec || !!voices[sp.key] || (S.A[sp.key] || '').trim().length > 2;
  }

  function start() {
    brew(0);
    app.innerHTML = `<div class="start">${glassArt()}<div>
      <h1>Чайная вечеринка</h1>
      <p>Вспомни, что и почему ты пьёшь, познакомься с гостями и узнай, какой гость ты. В конце будет рецепт под твой вкус.</p>
      ${window.ENDPOINT ? '' : '<div class="trial">Пробная версия: ответы пока не сохраняются.</div>'}
      <button class="main" data-a="start">${S.began ? 'Продолжить' : 'Войти'}</button>
      <small>6–8 минут, от 18 лет. Подойдёт, даже если чай ты не любишь. Отвечать можно текстом или голосом.</small>
      <details><summary>Что будет с ответами</summary>Это учебный опрос студентов ЦУ, участие добровольное. Имя и контакты не нужны, не называй их и в записи. Ответы и голосовые записи получит команда опроса, когда ты нажмёшь «Отправить». Черновик текста хранится только в твоём браузере. Нажимая «Рассказать голосом», ты соглашаешься на запись.</details></div></div>`;
  }

  function end() {
    brew(1);
    const [t, trait, text] = TYPES[S.result.type], [rn, rt] = RECIPES[S.result.temp][S.result.taste];
    app.innerHTML = `<div class="tagwrap end"><div class="string"></div><div class="tag enter"><div class="hole"></div>
      <p class="who">На чайной вечеринке ты</p>${guestArt(trait)}<h1 tabindex="-1">${t}</h1><p class="desc">${text}</p>
      <section class="recipe"><p>Твой рецепт</p><h3>${rn}</h3><p>${rt}</p></section>
      <div class="part">${S.result.sent ? '<p>Спасибо! Ответы у нас.</p>' : '<p><b>Это пробная версия, ответы никуда не отправлены.</b></p><button class="quiet" data-a="copy">Скопировать мои ответы</button>'}</div>
      <div class="foot"><button class="main" data-a="share">Позвать друзей</button><button class="quiet" data-a="again">Пройти заново</button></div></div></div>`;
    scrollTo(0, 0);
  }

  function collect() {
    const rows = [['Марки показаны в порядке', S.order.join(', ')]];
    for (const st of list()) for (const p of st.parts) {
      const n = p.name || p.label, v = S.A[p.key];
      if (p.t === 'story') {
        rows.push([n, (v || '').trim() || (S.none[p.key] && !voices[p.key] ? `[${p.none || 'Не могу вспомнить'}]` : '')]);
        rows.push([n + ' (уточнение)', S.asked[p.key] ? (S.A[p.key + '+'] || '').trim() : '']);
        rows.push([n + ' (голос)', voices[p.key] ? { voice: p.key } : '']);
      } else rows.push([n, Array.isArray(v) ? v.join(', ') : p.t === 'one' && !p.opts.includes(v) ? '' : (v || '').trim()]);
    }
    return rows;
  }

  async function submit() {
    busy = true; error = ''; sync();
    try {
      if (window.ENDPOINT) {
        const audio = {};
        for (const [k, v] of Object.entries(voices)) audio[k] = { mime: v.blob.type, data: await b64(v.blob) };
        // text/plain, чтобы браузер не слал предварительный запрос: Apps Script его не понимает
        const r = await fetch(window.ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ id: S.id, minutes: Math.round((Date.now() - S.began) / 6000) / 10, rows: collect(), audio }) });
        const j = await r.json(); if (!j.ok) throw Error(j.error);
      }
      const type = /^Да/.test(S.A.repeat) ? 'try' : S.A.mood;
      S.result = { type, temp: S.A.temp, taste: S.A.taste, sent: !!window.ENDPOINT };
      busy = false; save(); render(1);
    } catch (e) {
      console.error(e); busy = false;
      error = 'Не получилось отправить. Ответы на месте: проверь интернет и нажми ещё раз.'; render();
    }
  }
  const b64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });

  function go(d) { stopRec(); error = ''; S.i += d; save(); render(1); }
  function next() {
    const L = list(), st = L[S.i]; if (busy || rec || !done(st)) return;
    if (S.A.age === 'Меньше 18') { S.stop = true; return render(1); }
    const p = st.parts.find(p => p.t === 'story');
    if (p && !S.none[p.key] && !voices[p.key] && !S.asked[p.key] && (S.A[p.key] || '').trim().length < 80) {
      S.asked[p.key] = true; save(); render();
      const f = app.querySelector('.follow'); f.scrollIntoView({ block: 'center' }); return f.querySelector('textarea').focus({ preventScroll: true });
    }
    S.i === L.length - 1 ? submit() : go(1);
  }

  async function toggleRec(key) {
    if (rec) return stopRec();
    if (asking) return;
    asking = true;
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { error = 'Микрофон недоступен. Разреши доступ в браузере или ответь текстом.'; return render(); }
    finally { asking = false; }
    if (rec || !list()[S.i]?.parts.some(p => p.key === key)) return stream.getTracks().forEach(t => t.stop());
    error = '';
    const m = new MediaRecorder(stream, { audioBitsPerSecond: 32000 }), chunks = [], t0 = Date.now();
    const me = rec = { key, m, tick: 0 };
    m.ondataavailable = e => e.data.size && chunks.push(e.data);
    m.onstop = () => {
      clearInterval(me.tick); stream.getTracks().forEach(t => t.stop());
      const blob = new Blob(chunks, { type: m.mimeType || 'audio/webm' });
      if (blob.size) { voices[key] = { blob, url: URL.createObjectURL(blob) }; delete S.none[key]; }
      if (rec === me) rec = null;
      render();
    };
    m.start(1000); render();
    me.tick = setInterval(() => {
      const s = Math.floor((Date.now() - t0) / 1000), el = app.querySelector('.mic.on span');
      if (el) el.textContent = `Остановить ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      if (s >= MAX_SEC) stopRec();
    }, 250);
  }
  function stopRec() { if (rec && rec.m.state !== 'inactive') rec.m.stop(); }

  function pick(n, k) {
    const st = list()[S.i], p = st.parts[n], raw = p.opts[k], o = raw.replace(/^!/, '');
    if (p.t === 'one') S.A[p.key] = o;
    else {
      let v = S.A[p.key] || [];
      const solo = p.opts.filter(x => x[0] === '!').map(x => x.slice(1));
      v = v.includes(o) ? v.filter(x => x !== o) : raw[0] === '!' ? [o] : [...v.filter(x => !solo.includes(x)), o];
      S.A[p.key] = v;
    }
    save(); render();
    app.querySelector(`[data-p="${n}"][data-o="${k}"]`)?.focus({ preventScroll: true });
    if (p.t === 'one' && st.parts.length === 1 && list()[S.i].parts.length === 1) timer = setTimeout(next, 260);
  }

  async function copy(text, b, ok) {
    try { await navigator.clipboard.writeText(text); b.textContent = ok; } catch { b.textContent = 'Не удалось скопировать'; }
  }
  app.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || b.disabled || busy) return;
    const d = b.dataset;
    if (d.p) return rec || pick(+d.p, +d.o);
    if (d.rec) return toggleRec(d.rec);
    if (d.del) { URL.revokeObjectURL(voices[d.del].url); delete voices[d.del]; return render(); }
    if (d.a === 'start') { S.began ||= Date.now(); S.i = Math.max(0, S.at || 0); save(); render(1); }
    if (d.a === 'back') { S.i === 0 ? (S.at = 0, go(-1)) : go(-1); }
    if (d.a === 'next') next();
    if (d.a === 'none') { const p = list()[S.i].parts.find(p => p.t === 'story'); S.none[p.key] = true; if (!done(list()[S.i])) { delete S.none[p.key]; error = 'Сначала отметь варианты выше.'; return render(); } next(); }
    if (d.a === 'unstop') { S.stop = false; delete S.A.age; save(); render(1); }
    if (d.a === 'again') { voices = {}; S = fresh(); save(); render(); scrollTo(0, 0); }
    if (d.a === 'copy') copy(collect().map(([k, v]) => `${k}: ${v && v.voice ? '[запись]' : v}`).join('\n'), b, 'Скопировано');
    if (d.a === 'share') {
      const url = location.origin + location.pathname;
      if (navigator.share) navigator.share({ title: document.title, url }).catch(() => {});
      else copy(url, b, 'Ссылка скопирована');
    }
  });
  app.addEventListener('input', e => {
    const k = e.target.dataset.t; if (!k) return;
    S.A[k] = e.target.value; delete S.none[k]; save(); sync();
  });
  // голос не переживает перезагрузку: возвращаемся к вопросу, который остался без ответа
  if (S.i > 0 && !S.result) { const k = list().slice(0, S.i).findIndex(st => !done(st)); if (k >= 0) S.i = k; }
  render();
})();
