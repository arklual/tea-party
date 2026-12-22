// Файлы Word и архивы без внешних библиотек.
import { crc32, deflateRawSync } from 'node:zlib';

export function zip(files) { // [[имя, строка или Buffer]]
  const parts = [], dir = []; let at = 0;
  for (const [name, body] of files) {
    const raw = Buffer.from(body), n = Buffer.from(name), z = deflateRawSync(raw), h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8);
    h.writeUInt16LE(0x21, 12); h.writeUInt32LE(crc32(raw), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 30); c.writeUInt32LE(at, 42);
    parts.push(h, n, z); dir.push(c, n); at += 30 + n.length + z.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, d, e]);
}

export function docx(title, note, groups) { // groups: [[вопрос, [[подпись, текст]]]]
  const x = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').toWellFormed().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const p = (text, style) => '<w:p>' + (style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : '') +
    x(text).split(/\r?\n/).map((t, i) => `<w:r>${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${t}</w:t></w:r>`).join('') + '</w:p>';
  const body = p(title, 'Title') + p(note, 'Note') + groups.map(([q, list]) => p(q, 'Heading2') + list.map(([l, t]) => (l ? p(l, 'Note') : '') + p(t)).join('')).join('');
  const top = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/', T = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
  const style = (id, name, ppr, rpr) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
  return zip([
    ['[Content_Types].xml', `${top}<Types xmlns="${P}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${T}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${T}styles+xml"/></Types>`],
    ['_rels/.rels', `${top}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`],
    ['word/_rels/document.xml.rels', `${top}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ['word/styles.xml', `${top}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="22"/><w:lang w:val="ru-RU"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>` +
      style('Title', 'Title', '<w:spacing w:after="60"/>', '<w:b/><w:sz w:val="40"/>') + style('Heading2', 'heading 2', '<w:keepNext/><w:spacing w:before="240" w:after="40"/><w:outlineLvl w:val="1"/>', '<w:b/><w:color w:val="0B5A43"/><w:sz w:val="22"/>') +
      style('Note', 'Note', '<w:keepNext/><w:spacing w:after="20"/>', '<w:color w:val="6B4A3C"/><w:sz w:val="18"/>') + '</w:styles>'],
    ['word/document.xml', `${top}<w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`]
  ]);
}
