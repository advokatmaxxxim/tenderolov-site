// Вивантаження результатів у таблицю (ідея 3, 2А.6): CSV і Excel (.xlsx) з живими посиланнями
// на Prozorro й картку Тендеролова. Без сторонніх бібліотек: .xlsx – це zip з кількох XML,
// збираємо його тут без стиснення (формат «stored»). Чисті функції без DOM (тести: test/web-export.test.js).
import { KYIV, formatKyiv, methodName, prozorroUrl } from './criteria.js?v=30658663f4a7';

/** Скільки рядків вивантажуємо за раз: 20 запитів по 100 до search_tenders. */
export const EXPORT_MAX = 2000;

export const COLUMNS = [
  { key: 'uaid', title: 'Номер', width: 24 },
  { key: 'title', title: 'Назва', width: 60 },
  { key: 'buyer', title: 'Замовник', width: 40 },
  { key: 'edrpou', title: 'ЄДРПОУ', width: 11 },
  { key: 'region', title: 'Регіон', width: 22 },
  { key: 'amount', title: 'Очікувана вартість', width: 16, type: 'money' },
  { key: 'currency', title: 'Валюта', width: 8 },
  { key: 'vat', title: 'ПДВ', width: 8 },
  { key: 'end', title: 'Подання до (Київ)', width: 17, type: 'date' },
  { key: 'status', title: 'Статус', width: 22 },
  { key: 'method', title: 'Вид процедури', width: 28 },
  { key: 'cpv', title: 'ДК 021', width: 14 },
  { key: 'prozorro', title: 'Prozorro', width: 12, type: 'link' },
  { key: 'card', title: 'Тендеролов', width: 12, type: 'link' },
];

/** Рядки таблиці з результатів пошуку (поля search_tenders). site – адреса сайту для посилання на картку. */
export function exportRows(items, { methods = {}, codes = {}, site = 'https://tenderolov.vn.ua/' } = {}) {
  return items.map((t) => ({
    uaid: t.tender_id ?? '',
    title: t.title ?? '',
    buyer: t.buyer_name ?? '',
    edrpou: t.buyer_edrpou ?? '',
    region: t.buyer_region ?? '',
    amount: t.value_amount != null ? Number(t.value_amount) : null,
    currency: t.value_currency ?? '',
    vat: t.value_amount == null ? '' : t.value_vat_included === true ? 'з ПДВ' : t.value_vat_included === false ? 'без ПДВ' : '',
    end: t.tender_end ?? null,
    status: codes.tenderStatus?.[t.status] ?? t.status ?? '',
    method: methodName(methods, t.method_type),
    cpv: (t.cpv ?? [])[0] ?? '',
    prozorro: t.tender_id ? { url: prozorroUrl(t.tender_id), text: 'відкрити' } : null,
    card: t.id ? { url: `${site.replace(/#.*$/, '')}#/t/${t.id}`, text: 'картка' } : null,
  }));
}

// --- CSV ----------------------------------------------------------------------------------------------------
/** Текст, що починається з = + - @ (або табуляції), Excel виконав би як формулу – додаємо апостроф (OWASP). */
export const safeCell = (s) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);

/** CSV для Excel з українськими налаштуваннями: «;» між полями, кома в числах, BOM, щоб Excel узяв UTF-8. */
export function toCsv(rows, columns = COLUMNS) {
  const cell = (c, v) => {
    if (v == null || v === '') return '';
    let s;
    if (c.type === 'link') s = v.url;
    else if (c.type === 'money') s = String(v).replace('.', ',');
    else if (c.type === 'date') s = formatKyiv(v);
    else s = safeCell(String(v));
    return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.map((c) => c.title).join(';'), ...rows.map((r) => columns.map((c) => cell(c, r[c.key])).join(';'))];
  return '﻿' + lines.join('\r\n') + '\r\n';
}

// --- XLSX ---------------------------------------------------------------------------------------------------
const xml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  // символи, заборонені в XML 1.0 (трапляються в текстах Prozorro), прибираємо
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '');
const colName = (i) => { let s = ''; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };

/** Час за Києвом як число дати Excel (дні від 30.12.1899): Excel не знає часових поясів. */
export function excelKyiv(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: KYIV, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) / 86_400_000 + 25569;
}

function sheetXml(rows, columns) {
  const links = [];
  const head = `<row r="1">${columns.map((c, i) => `<c r="${colName(i)}1" t="inlineStr" s="1"><is><t>${xml(c.title)}</t></is></c>`).join('')}</row>`;
  const body = rows.map((r, ri) => {
    const n = ri + 2;
    return `<row r="${n}">${columns.map((c, ci) => {
      const ref = `${colName(ci)}${n}`;
      const v = r[c.key];
      if (v == null || v === '') return '';
      if (c.type === 'money') return Number.isFinite(v) ? `<c r="${ref}" s="2"><v>${v}</v></c>` : '';
      if (c.type === 'date') { const x = excelKyiv(v); return x == null ? '' : `<c r="${ref}" s="3"><v>${x}</v></c>`; }
      if (c.type === 'link') { links.push({ ref, url: v.url }); return `<c r="${ref}" t="inlineStr" s="4"><is><t>${xml(v.text)}</t></is></c>`; }
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
    }).join('')}</row>`;
  }).join('');
  const last = `${colName(columns.length - 1)}${rows.length + 1}`;
  const xmlText = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`
    + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    + `<cols>${columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`).join('')}</cols>`
    + `<sheetData>${head}${body}</sheetData><autoFilter ref="A1:${last}"/>`
    + (links.length ? `<hyperlinks>${links.map((l, i) => `<hyperlink ref="${l.ref}" r:id="rId${i + 1}"/>`).join('')}</hyperlinks>` : '')
    + '</worksheet>';
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${links.map((l, i) =>
    `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${xml(l.url)}" TargetMode="External"/>`).join('')}</Relationships>`;
  return { xmlText, rels: links.length ? rels : null };
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="dd.mm.yyyy hh:mm"/></numFmts>
<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><u/><sz val="11"/><color rgb="FF0563C1"/><name val="Calibri"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/** Файл .xlsx (Uint8Array) з одним аркушем «Тендери». */
export function toXlsx(rows, columns = COLUMNS) {
  const { xmlText, rels } = sheetXml(rows, columns);
  const files = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Тендери" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'Тендери'!$A$1:$${colName(columns.length - 1)}$${rows.length + 1}</definedName></definedNames></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES],
    ['xl/worksheets/sheet1.xml', xmlText],
    ...(rels ? [['xl/worksheets/_rels/sheet1.xml.rels', rels]] : []),
  ];
  return zipStore(files.map(([name, text]) => [name, new TextEncoder().encode(text)]));
}

// --- zip без стиснення --------------------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Zip-архів з файлів [назва, байти] без стиснення. Дата файлів – стала (01.01.2026): вміст від неї не залежить. */
export function zipStore(files) {
  const enc = new TextEncoder();
  const DOS_TIME = 0, DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;
  const parts = [];
  const central = [];
  let offset = 0;
  for (const [name, data] of files) {
    const nb = enc.encode(name);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true); // UTF-8 у назвах
    local.setUint16(8, 0, true); local.setUint16(10, DOS_TIME, true); local.setUint16(12, DOS_DATE, true);
    local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true);
    local.setUint16(26, nb.length, true); local.setUint16(28, 0, true);
    parts.push(new Uint8Array(local.buffer), nb, data);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true);
    cd.setUint16(10, 0, true); cd.setUint16(12, DOS_TIME, true); cd.setUint16(14, DOS_DATE, true);
    cd.setUint32(16, crc, true); cd.setUint32(20, data.length, true); cd.setUint32(24, data.length, true);
    cd.setUint16(28, nb.length, true); cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), nb);
    offset += 30 + nb.length + data.length;
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let at = 0;
  for (const p of all) { out.set(p, at); at += p.length; }
  return out;
}

/** Назва файла вивантаження: tenderolov_<що>_<дата>.<ext>. */
export function exportName(what, ext, now = new Date()) {
  const slug = String(what ?? '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'poshuk';
  return `tenderolov_${slug}_${now.toISOString().slice(0, 10)}.${ext}`;
}
