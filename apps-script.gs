// «Чайная вечеринка»: принимает ответы опроса в эту таблицу, расшифровывает голос
// и складывает на Диск по одному файлу Word на человека.
//
// Перед запуском: Настройки проекта → Свойства скрипта → WHISPER_KEY = ключ с console.groq.com
// Потом один раз выполнить setup.

const FOLDER = 'Чайная вечеринка: ответы';
const DOC = 'Документ', VOICE = ' (голос)', TEXT = ' (расшифровка)', MORE = ' (уточнение)';
const FIXED = ['Когда', 'ID', 'Минут', DOC];
const TRIES = 5;
const props = () => PropertiesService.getScriptProperties();

function setup() {
  table();
  folder('voice');
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'processQueue').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('processQueue').timeBased().everyMinutes(5).create();
  const key = props().getProperty('WHISPER_KEY');
  if (!key) return console.log('Папка и таблица готовы. Ключа WHISPER_KEY пока нет: голос будет ждать расшифровки.');
  const r = UrlFetchApp.fetch('https://api.groq.com/openai/v1/models', { headers: { Authorization: 'Bearer ' + key.trim() }, muteHttpExceptions: true });
  console.log(r.getResponseCode() === 200 ? 'Всё готово, ключ работает.' : 'Папка и таблица готовы, но ключ не подошёл: код ' + r.getResponseCode());
}

// ---------- приём ответов ----------

function doGet() { return out({ ok: true, version: 2 }); }

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    if (e.postData.contents.length > 12e6) throw Error('too big');
    const d = JSON.parse(e.postData.contents);
    const id = String(d.id).replace(/[^\w-]/g, '').slice(0, 60);
    if (!id) throw Error('no id');
    lock.waitLock(25000);
    const sheet = table();
    // повторная отправка того же человека не создаёт вторую строку
    if (rowOf(sheet, id)) return out({ ok: true });
    const head = heads(sheet), row = [new Date(), id, Number(d.minutes) || ''];
    d.rows.slice(0, 90).forEach(([name, value]) => {
      name = String(name).slice(0, 100);
      if (FIXED.includes(name)) return;
      const sound = value && value.voice && d.audio[value.voice];
      // ссылку на запись ставит только сам скрипт, текст в этих столбцах не принимаем
      if ((name.endsWith(VOICE) || name.endsWith(TEXT)) && !sound) value = '';
      const i = column(sheet, name, head);
      if (i) row[i - 1] = sound ? saveVoice(id, value.voice, sound) : safe(String(value || '').slice(0, 4000));
      if (sound) column(sheet, name.replace(VOICE, TEXT), head);
    });
    sheet.appendRow(Array.from(row, v => v === undefined ? '' : v));
    return out({ ok: true });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function saveVoice(id, key, a) {
  const ext = /mp4/.test(a.mime) ? 'm4a' : /ogg/.test(a.mime) ? 'ogg' : 'webm';
  const name = (id.slice(0, 8) + '-' + key).replace(/[^\w-]/g, '') + '.' + ext;
  return folder('voice').createFile(Utilities.newBlob(Utilities.base64Decode(a.data), a.mime, name)).getUrl();
}

// ---------- расшифровка и файлы Word, раз в 5 минут ----------

function processQueue() {
  // свой замок, чтобы долгая расшифровка не задерживала приём новых ответов
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(0)) return;
  try {
    const began = Date.now(), sheet = table();
    if (sheet.getLastRow() < 2) return;
    const all = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getDisplayValues();
    const dates = sheet.getRange(1, 1, all.length, 1).getValues();
    all.forEach((r, i) => { if (i) r[0] = Utilities.formatDate(new Date(dates[i][0]), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm'); });
    const head = all[0], at = head.indexOf(DOC), key = (props().getProperty('WHISPER_KEY') || '').trim();
    for (const row of all.slice(1)) {
      const id = row[1], state = row[at];
      if (!id || /^http/.test(state)) continue;
      if (Date.now() - began > 200000) return;
      try {
        let waiting = false;
        for (let i = 0; i < head.length; i++) {
          if (!head[i].endsWith(VOICE) || !row[i]) continue;
          const name = head[i].replace(VOICE, TEXT), j = head.indexOf(name);
          if (j >= 0 && row[j]) continue;
          if (!key) { waiting = true; continue; }
          const text = transcribe(row[i], key);
          write(sheet, id, name, text);
          if (j >= 0) row[j] = text; else { head.push(name); row[head.length - 1] = text; }
        }
        if (waiting) { if (state !== 'Ждёт ключ') write(sheet, id, DOC, 'Ждёт ключ'); continue; }
        finish(sheet, id, head, row);
      } catch (err) {
        if (err.stop) { write(sheet, id, DOC, err.message); return; }
        const n = (Number((/^Ошибка (\d+)/.exec(state) || [])[1]) || 0) + 1;
        // после пяти неудач отдаём файл без расшифровки, ссылка на запись в нём есть
        if (n >= TRIES) {
          head.forEach((h, i) => { if (h.endsWith(VOICE) && row[i]) { const j = head.indexOf(h.replace(VOICE, TEXT)); if (j >= 0 && !row[j]) row[j] = '[не удалось расшифровать, послушайте запись]'; } });
          try { finish(sheet, id, head, row); continue; } catch (e2) { err = e2; }
        }
        write(sheet, id, DOC, 'Ошибка ' + n + ': ' + String(err.message || err).slice(0, 200));
      }
    }
  } finally {
    lock.releaseLock();
  }
}

function finish(sheet, id, head, row) {
  const name = row[0].replace(':', '-') + ' ' + id.slice(0, 8) + '.docx';
  write(sheet, id, DOC, folder('docs').createFile(docx(name, head, row)).getUrl());
}

function transcribe(url, key) {
  const file = (/\/d\/([\w-]+)/.exec(url) || [])[1];
  const r = UrlFetchApp.fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'post', headers: { Authorization: 'Bearer ' + key }, muteHttpExceptions: true,
    payload: { file: DriveApp.getFileById(file).getBlob(), model: 'whisper-large-v3', language: 'ru', temperature: '0', response_format: 'verbose_json' }
  });
  const code = r.getResponseCode();
  // лимит или ключ: это не вина записи, остановимся и продолжим в следующий раз
  if (code === 429) throw Object.assign(Error('Ждёт: лимит расшифровки'), { stop: true });
  if (code === 401 || code === 403) throw Object.assign(Error('Ключ не подошёл'), { stop: true });
  if (code !== 200) throw Error(code + ' ' + r.getContentText().slice(0, 150));
  const j = JSON.parse(r.getContentText());
  const text = (j.segments ? j.segments.filter(s => !(s.no_speech_prob > .6 && s.avg_logprob < -1)).map(s => s.text).join('') : j.text || '').trim();
  // в тишине Whisper любит дописывать титры из видео
  return !text || /^(субтитры |редактор субтитров|продолжение следует|спасибо за просмотр)/i.test(text) ? '[речи не слышно]' : text;
}

// ---------- файл Word: это архив с XML ----------

function docx(name, head, row) {
  const x = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const p = (text, style) => '<w:p>' + (style ? '<w:pPr><w:pStyle w:val="' + style + '"/></w:pPr>' : '') +
    x(text).split(/\r?\n/).map((t, i) => '<w:r>' + (i ? '<w:br/>' : '') + '<w:t xml:space="preserve">' + t + '</w:t></w:r>').join('') + '</w:p>';
  const groups = new Map();
  head.forEach((h, i) => {
    const v = (row[i] || '').trim();
    if (FIXED.includes(h) || !v) return;
    const tail = [MORE, VOICE, TEXT].find(t => h.endsWith(t)) || '';
    const base = tail ? h.slice(0, -tail.length) : h;
    if (!groups.has(base)) groups.set(base, []);
    groups.get(base).push([tail, v]);
  });
  const links = [];
  let body = p('Чайная вечеринка', 'Title') + p('Ответ ' + row[1].slice(0, 8) + ', ' + row[0] + (row[2] ? ', ' + row[2] + ' мин' : ''), 'Note');
  groups.forEach((list, base) => {
    body += p(base, 'Heading2');
    list.forEach(([tail, v]) => {
      if (tail === MORE) body += p('Уточнение', 'Note') + p(v);
      else if (tail === TEXT) body += p('Автоматическая расшифровка голоса, возможны ошибки', 'Note') + p(v);
      else if (tail === VOICE) {
        links.push(v);
        body += '<w:p><w:hyperlink r:id="link' + links.length + '"><w:r><w:rPr><w:color w:val="0B5A43"/><w:u w:val="single"/></w:rPr><w:t>Послушать запись</w:t></w:r></w:hyperlink></w:p>';
      } else body += p(v);
    });
  });
  const top = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/';
  const style = (id, title, ppr, rpr) => '<w:style w:type="paragraph" w:styleId="' + id + '"><w:name w:val="' + title + '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr>' + ppr + '</w:pPr><w:rPr>' + rpr + '</w:rPr></w:style>';
  const files = {
    '[Content_Types].xml': top + '<Types xmlns="' + P + 'content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
    '_rels/.rels': top + '<Relationships xmlns="' + P + 'relationships"><Relationship Id="rId1" Type="' + R + '/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/_rels/document.xml.rels': top + '<Relationships xmlns="' + P + 'relationships"><Relationship Id="styles" Type="' + R + '/styles" Target="styles.xml"/>' +
      links.map((u, i) => '<Relationship Id="link' + (i + 1) + '" Type="' + R + '/hyperlink" Target="' + x(u) + '" TargetMode="External"/>').join('') + '</Relationships>',
    'word/styles.xml': top + '<w:styles ' + W + '><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="22"/><w:lang w:val="ru-RU"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>' +
      style('Title', 'Title', '<w:spacing w:after="60"/>', '<w:b/><w:sz w:val="40"/>') +
      style('Heading2', 'heading 2', '<w:keepNext/><w:spacing w:before="240" w:after="40"/><w:outlineLvl w:val="1"/>', '<w:b/><w:color w:val="0B5A43"/><w:sz w:val="22"/>') +
      style('Note', 'Note', '<w:keepNext/><w:spacing w:after="20"/>', '<w:color w:val="6B4A3C"/><w:sz w:val="18"/>') + '</w:styles>',
    'word/document.xml': top + '<w:document ' + W + ' xmlns:r="' + R + '"><w:body>' + body + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>'
  };
  return Utilities.zip(Object.keys(files).map(n => Utilities.newBlob(files[n], 'application/xml', n)), name)
    .setContentType('application/vnd.openxmlformats-officedocument.wordprocessingml.document').setName(name);
}

// ---------- таблица и папки ----------

function table() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  if (!sheet.getLastRow()) { sheet.appendRow(FIXED); sheet.setFrozenRows(1); }
  column(sheet, DOC);
  return sheet;
}

const heads = sheet => sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];

// номер столбца по названию; нового ещё нет: добавляет. head: уже прочитанные заголовки, чтобы не читать их заново
function column(sheet, name, head) {
  head = head || heads(sheet);
  const n = head.length, i = head.indexOf(name);
  if (i >= 0) return i + 1;
  if (n >= 140) return 0;
  // в новой таблице всего 26 столбцов
  if (n + 1 > sheet.getMaxColumns()) sheet.insertColumnsAfter(sheet.getMaxColumns(), 30);
  head.push(name);
  sheet.getRange(1, n + 1).setValue(safe(name));
  return n + 1;
}

function rowOf(sheet, id) {
  const n = sheet.getLastRow();
  if (n < 2) return 0;
  const i = sheet.getRange(2, 2, n - 1, 1).getValues().findIndex(r => String(r[0]) === id);
  return i < 0 ? 0 : i + 2;
}

// строку ищем заново при каждой записи: таблицу могли отсортировать, пока шла расшифровка
function write(sheet, id, name, value) {
  const r = rowOf(sheet, id), c = column(sheet, name);
  if (r && c) sheet.getRange(r, c).setValue(safe(value));
}

function folder(kind) {
  const saved = props().getProperty(kind);
  if (saved) try { const f = DriveApp.getFolderById(saved); if (!f.isTrashed()) return f; } catch (e) { /* удалили: создадим новую */ }
  const f = kind === 'docs' ? DriveApp.createFolder(FOLDER) : folder('docs').createFolder('Записи');
  props().setProperty(kind, f.getId());
  return f;
}

// чтобы ответ, похожий на формулу, остался текстом
function safe(s) { return /^[=+\-@]/.test(s) ? "'" + s : s; }
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
