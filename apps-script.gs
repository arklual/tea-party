// Принимает ответы опроса: строка в этой таблице, голос в папку на Диске.
const FOLDER = 'Чайная вечеринка: записи';

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    if (e.postData.contents.length > 12e6) throw Error('too big');
    const d = JSON.parse(e.postData.contents);
    const id = String(d.id).slice(0, 60);
    lock.waitLock(25000);
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
    if (!sheet.getLastRow()) sheet.appendRow(['Когда', 'ID', 'Минут']);
    const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    // повторная отправка того же человека не создаёт вторую строку
    if (sheet.createTextFinder(id).matchEntireCell(true).findNext()) return out({ ok: true });
    const row = head.map(() => '');
    row[0] = new Date(); row[1] = safe(id); row[2] = Number(d.minutes) || '';
    d.rows.slice(0, 80).forEach(([name, value]) => {
      name = safe(String(name).slice(0, 100));
      let i = head.indexOf(name);
      if (i < 0) {
        if (head.length >= 120) return;
        i = head.push(name) - 1;
        sheet.getRange(1, i + 1).setValue(name);
      }
      row[i] = value && value.voice ? saveVoice(id, value.voice, d.audio[value.voice]) : safe(String(value || '').slice(0, 4000));
    });
    for (let i = 0; i < head.length; i++) if (row[i] === undefined) row[i] = '';
    sheet.appendRow(row);
    return out({ ok: true });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function saveVoice(id, key, a) {
  if (!a) return '';
  const it = DriveApp.getFoldersByName(FOLDER);
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER);
  const ext = /mp4/.test(a.mime) ? 'm4a' : /ogg/.test(a.mime) ? 'ogg' : 'webm';
  const name = (id.slice(0, 8) + '-' + key).replace(/[^\w-]/g, '') + '.' + ext;
  return folder.createFile(Utilities.newBlob(Utilities.base64Decode(a.data), a.mime, name)).getUrl();
}

// чтобы ответ, похожий на формулу, остался текстом
function safe(s) { return /^[=+\-@]/.test(s) ? "'" + s : s; }
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// Запусти один раз из редактора, чтобы выдать доступ к таблице и Диску.
function setup() { SpreadsheetApp.getActiveSpreadsheet().getName(); DriveApp.getRootFolder().getName(); }
