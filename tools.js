// Інструменти картки й обраного (ідеї 1, 5, 6, 7, 9 з 2А.6). Чисті функції без DOM (тести: test/web-tools.test.js).
//   snapOfCard / snapOfRow / changes / changeLines – «що змінилося з мого минулого перегляду» (ідея 6) і в листі (Р-28);
//   checklist – перелік того, що подати, з критеріїв Prozorro (ідея 7);
//   icsCalendar – строки тендера файлом для календаря (ідея 5);
//   calcParticipation – калькулятор доцільності участі (ідея 9);
//   frequentWords – часті слова в назвах схованих тендерів – підказка мінус-слів (ідея 1).
import { formatKyiv, formatMoney, prozorroUrl, langName, plural } from './criteria.js?v=3d551a2c5132';
import { helpKind } from './help.js?v=3d551a2c5132';

const ms = (iso) => (iso ? Date.parse(iso) : NaN);

// --- що змінилося -------------------------------------------------------------------------------------------
const firstAuction = (t) => t.auctionPeriod?.startDate ?? (t.lots ?? []).map((l) => l.auctionPeriod?.startDate).filter(Boolean).sort()[0] ?? null;

/** Знімок ключових полів з повної картки Prozorro. */
export function snapOfCard(t) {
  return { st: t.status ?? null, end: t.tenderPeriod?.endDate ?? null, enq: t.enquiryPeriod?.endDate ?? null,
    val: t.value?.amount ?? null, cur: t.value?.currency ?? null, auc: firstAuction(t) };
}
/** Знімок з рядка результатів пошуку (стисла картка з бази) – без аукціону. */
export function snapOfRow(r) {
  return { st: r.status ?? null, end: r.tender_end ?? null, enq: r.enquiry_end ?? null, val: r.value_amount != null ? Number(r.value_amount) : null, cur: r.value_currency ?? null };
}

/**
 * Що змінилося в тендері після знімка snap, зробленого в момент since.
 * @returns {{fields: {label, was, now}[], docs: {title, url, kind: 'new'|'upd', when}[], questions: number, answers: number, complaints: number, cancellations: number, awards: number, contracts: number, any: boolean}}
 */
export function changes(snap, since, t, { statusName = (s) => s } = {}) {
  const now = snapOfCard(t);
  const fields = [];
  const same = (a, b, kind) => (a == null && b == null) || (kind === 'time' ? ms(a) === ms(b) : kind === 'num' ? Number(a) === Number(b) : a === b);
  const fmtTime = (x) => (x ? formatKyiv(x) : 'не вказано');
  const check = (key, label, kind, fmt) => {
    if (!snap || !(key in snap)) return; // у знімку з рядка аукціону немає
    if (!same(snap[key], now[key], kind)) fields.push({ label, was: fmt(snap[key]), now: fmt(now[key]) });
  };
  check('st', 'Статус', '', (x) => (x ? statusName(x) : 'не вказано'));
  check('end', 'Подання пропозицій до', 'time', fmtTime);
  check('enq', 'Запитання до', 'time', fmtTime);
  check('val', 'Очікувана вартість', 'num', (x) => (x != null ? formatMoney(x, now.cur ?? snap.cur, null) : 'не вказана'));
  check('auc', 'Аукціон', 'time', fmtTime);

  const after = (iso) => ms(iso) > ms(since);
  // документ: перша версія після знімка – новий; пізніша версія наявного – оновлений
  const byId = new Map();
  for (const d of t.documents ?? []) {
    const e = byId.get(d.id) ?? { first: d.datePublished, last: d };
    if (ms(d.datePublished) < ms(e.first)) e.first = d.datePublished;
    if ((d.dateModified ?? '') >= (e.last.dateModified ?? '')) e.last = d;
    byId.set(d.id, e);
  }
  const docs = [];
  for (const { first, last } of byId.values()) {
    if (after(first)) docs.push({ title: last.title || 'документ', url: last.url, kind: 'new', when: last.datePublished });
    else if (after(last.dateModified) || after(last.datePublished)) docs.push({ title: last.title || 'документ', url: last.url, kind: 'upd', when: last.dateModified ?? last.datePublished });
  }
  docs.sort((a, b) => ms(a.when) - ms(b.when));
  const questions = (t.questions ?? []).filter((q) => after(q.date)).length;
  const answers = (t.questions ?? []).filter((q) => q.answer && after(q.dateAnswered)).length;
  const complaints = [...(t.complaints ?? []), ...(t.awards ?? []).flatMap((a) => a.complaints ?? [])].filter((c) => after(c.dateSubmitted ?? c.date)).length;
  const cancellations = (t.cancellations ?? []).filter((c) => after(c.date)).length;
  // рішення замовника щодо пропозицій (кваліфікація): визнано переможцем чи відхилено – без назв учасників
  const awards = (t.awards ?? []).filter((a) => (a.status === 'active' || a.status === 'unsuccessful') && after(a.date)).length;
  const contracts = (t.contracts ?? []).filter((c) => c.status === 'active' && after(c.dateSigned ?? c.date)).length;
  return { fields, docs, questions, answers, complaints, cancellations, awards, contracts,
    any: !!(fields.length || docs.length || questions || answers || complaints || cancellations || awards || contracts) };
}

/** Зміни одним списком рядків – для листа-добірки (Р-28): без назв документів і учасників, подробиці – у картці. */
export function changeLines(c) {
  const newDocs = c.docs.filter((d) => d.kind === 'new').length;
  const updDocs = c.docs.length - newDocs;
  return [
    ...c.fields.map((f) => `${f.label}: ${f.was} → ${f.now}`),
    c.docs.length > 0 && `Документи: ${[newDocs && `нових – ${newDocs}`, updDocs && `нових версій – ${updDocs}`].filter(Boolean).join(', ')}`,
    c.questions > 0 && `Нові запитання: ${c.questions}`,
    c.answers > 0 && `Нові відповіді замовника: ${c.answers}`,
    c.complaints > 0 && `Нові вимоги чи скарги: ${c.complaints}`,
    c.awards > 0 && `Рішення замовника щодо пропозицій: ${c.awards}`,
    c.contracts > 0 && (c.contracts === 1 ? 'Укладено договір' : `Укладено договорів: ${c.contracts}`),
    c.cancellations > 0 && `Скасування: ${c.cancellations}`,
  ].filter(Boolean);
}

/** Чи змінювався тендер у Prozorro після знімка (за стислою карткою з бази: date_modified). */
export const touchedSince = (row, since) => !!(row?.date_modified && since && ms(row.date_modified) > ms(since));

/**
 * Обрані тендери з позначкою «є зміни» – для лічильника на вкладці «Обране» (прохання Максима 07.12.2026).
 * rows – рядки обраного (tender_id, snap_at, created_at); live – Map id → стисла картка з бази. Тендер, якого вже немає в базі, не рахуємо.
 */
export const changedSaved = (rows, live) => new Set(rows
  .filter((r) => touchedSince(live.get(r.tender_id), r.snap_at ?? r.created_at)).map((r) => r.tender_id));

// --- перелік того, що подати ------------------------------------------------------------------------------------
/** Одиниці, які в критеріях Prozorro бувають англійською. */
const DAY_UNITS = new Set(['day', 'days', 'день', 'дні', 'днів', 'дн.', 'дн']);
const UNITS = { day: 'днів', days: 'днів', month: 'міс.', year: 'років', percent: '%', '%': '%', 'відсоток': '%', 'відсотків': '%' };
const reqKind = (r) => ((r.eligibleEvidences ?? []).some((e) => e.type === 'document') ? 'doc' : 'say');
function expectText(r) {
  const p = [];
  const val = (x) => langName(x) ?? String(x);
  if (r.expectedValue != null && typeof r.expectedValue !== 'boolean') p.push(val(r.expectedValue));
  if (r.expectedValues?.length) p.push((r.expectedValues.length > 1 ? 'одне з: ' : '') + r.expectedValues.map(val).join(', '));
  if (r.minValue != null) p.push(`не менше ${r.minValue}`);
  if (r.maxValue != null) p.push(`не більше ${r.maxValue}`);
  const raw = String(r.unit?.name ?? r.unit?.code ?? '').toLowerCase();
  // дні – з числом у правильній формі («120 днів», «1 день»); одиниця Prozorro «день» сама по собі – у називному відмінку
  const n = Number(r.maxValue ?? r.minValue ?? r.expectedValue);
  const unit = DAY_UNITS.has(raw) && Number.isFinite(n) ? plural(n, 'день', 'дні', 'днів') : UNITS[raw] ?? r.unit?.name ?? '';
  return p.join(', ') + (p.length && unit ? ` ${unit}` : '');
}

/**
 * Перелік з критеріїв Prozorro: що підтвердити в пропозиції (source = tenderer) і що подає переможець (winner).
 * Критерії, які перевіряє сам замовник (procuringEntity), не входять. Тендерну документацію – окремим рядком.
 * @returns {{groups: {key, title, items: {id, title, lot, variants, reqs: {title, kind: 'doc'|'say', expect, evidence}[]}[]}[], biddingDocs: {title, url}[], total: number}}
 */
export function checklist(t) {
  const lots = Object.fromEntries((t.lots ?? []).map((l) => [l.id, l.title]));
  const item = (c) => {
    const groups = c.requirementGroups ?? [];
    // кілька груп – варіанти («або … або …»): показуємо першу, кількість варіантів окремо
    const reqs = (groups[0]?.requirements ?? []).filter((r) => r.status !== 'cancelled').map((r) => ({
      title: r.title ?? '', kind: reqKind(r), expect: expectText(r),
      evidence: (r.eligibleEvidences ?? []).map((e) => e.title || e.description).filter(Boolean).join('; '),
    }));
    return { id: c.id, title: c.title ?? '', lot: c.relatesTo === 'lot' ? lots[c.relatedItem] ?? '' : '', variants: groups.length, reqs };
  };
  const pick = (src) => (t.criteria ?? []).filter((c) => c.source === src && c.id && c.status !== 'cancelled').map(item);
  const groups = [
    { key: 'tenderer', title: 'Підтвердити в пропозиції', items: pick('tenderer') },
    // момент подання звірено лише для відкритих торгів з особливостями (Cowork 07.12.2026, А7)
    { key: 'winner', title: helpKind(t.procurementMethodType) === 'open' ? 'Подає переможець – після повідомлення про намір укласти договір' : 'Подає переможець', items: pick('winner') },
  ].filter((g) => g.items.length);
  const last = new Map();
  for (const d of t.documents ?? []) if (d.documentType === 'biddingDocuments') {
    const p = last.get(d.id);
    if (!p || (d.dateModified ?? '') >= (p.dateModified ?? '')) last.set(d.id, d);
  }
  const biddingDocs = [...last.values()].map((d) => ({ title: d.title || 'тендерна документація', url: d.url }));
  return { groups, biddingDocs, total: groups.reduce((a, g) => a + g.items.length, 0) };
}

// --- календар (.ics) ----------------------------------------------------------------------------------------
/** Строки тендера, які беремо з Prozorro як є (самі нічого не рахуємо). */
export function calendarEvents(t, now = Date.now()) {
  const ev = [];
  if (['complete', 'cancelled', 'unsuccessful'].includes(t.status)) return ev;
  const add = (key, iso, title, alarms) => { if (iso && ms(iso) > now) ev.push({ key, at: iso, title, alarms }); };
  if (['active.enquiries', 'active.tendering'].includes(t.status) || !t.status) {
    add('enq', t.enquiryPeriod?.endDate, 'Кінець періоду запитань', ['-P1D']);
    add('tend', t.tenderPeriod?.endDate, 'Кінець подання пропозицій', ['-P3D', '-P1D', '-PT3H']);
    // у спрощеній закупівлі й запиті пропозицій постачальників умови до АМКУ не оскаржують (Cowork 07.12.2026, А5)
    if (!['simple', 'catalog'].includes(helpKind(t.procurementMethodType))) add('compl', t.complaintPeriod?.endDate, 'Кінець оскарження умов закупівлі (за даними Prozorro)', []);
  }
  const auctions = [t.auctionPeriod?.startDate ? [t.auctionPeriod.startDate, ''] : null,
    ...(t.lots ?? []).filter((l) => l.auctionPeriod?.startDate).map((l) => [l.auctionPeriod.startDate, (t.lots.length > 1 ? l.title : '') ?? ''])].filter(Boolean);
  auctions.forEach(([at, lot], i) => add(`auct${i}`, at, `Аукціон${lot ? ` (лот «${lot}»)` : ''}`, ['-PT1H']));
  return ev.sort((a, b) => ms(a.at) - ms(b.at));
}

const icsEsc = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** Номер редакції події (RFC 5545, 3.8.7.4): хвилини від 01.01.2026 – кожне наступне завантаження має більший номер. */
const icsSeq = (now) => Math.max(0, Math.floor((now - Date.UTC(2026, 0, 1)) / 60_000));
const icsTime = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
/** Рядки iCalendar не довші за 75 байтів (RFC 5545, 3.1): переносимо, не розриваючи символ UTF-8. */
export function icsFold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = [];
  let cur = '';
  let len = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (len + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; len = 0; }
    cur += ch;
    len += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const shortTitle = (t) => (String(t.title ?? '').length > 90 ? String(t.title).slice(0, 89).trimEnd() + '…' : String(t.title ?? ''));
const eventDesc = (t, e, cardUrl, notice) => [`${t.tenderID ?? ''} – ${t.title ?? ''}`, t.procuringEntity?.name ? `Замовник: ${t.procuringEntity.name}` : '',
  `Строк за Києвом: ${formatKyiv(e.at)}`, `Prozorro: ${prozorroUrl(t.tenderID ?? '')}`, cardUrl ? `Картка: ${cardUrl}` : '', notice].filter(Boolean).join('\n');

/** Посилання «додати в Google Календар» для однієї події (кілька подій одним посиланням Google не приймає).
 * Подія – 30 хвилин від строку; нагадування – як налаштовано в календарі користувача. */
export function googleCalendarUrl(t, e, { cardUrl = '', notice = '' } = {}) {
  const end = new Date(ms(e.at) + 30 * 60_000).toISOString();
  const q = new URLSearchParams({ action: 'TEMPLATE', text: `${e.title}: ${shortTitle(t)}`, dates: `${icsTime(e.at)}/${icsTime(end)}`,
    details: eventDesc(t, e, cardUrl, notice) });
  return `https://calendar.google.com/calendar/render?${q}`;
}

/** Android: посилання intent на вікно нової події календаря (дія INSERT, тип vnd.android.cursor.dir/event,
 * поля title, description, beginTime, endTime – CalendarContract). На сайті НЕ використовуємо: браузер Android зі сторінки
 * такий intent не запускає і відкриває fallback (перевірка Максима 06.12.2026). Для Android-застосунку (8.6): оболонка
 * перехоплює адресу intent: і запускає календар сама. */
export function androidCalendarIntent(t, e, { cardUrl = '', notice = '', fallback = '' } = {}) {
  const enc = encodeURIComponent;
  const begin = ms(e.at);
  return 'intent:#Intent;action=android.intent.action.INSERT;type=vnd.android.cursor.dir/event'
    + `;S.title=${enc(`${e.title}: ${shortTitle(t)}`)};S.description=${enc(eventDesc(t, e, cardUrl, notice))}`
    + `;l.beginTime=${begin};l.endTime=${begin + 30 * 60_000}` + (fallback ? `;S.browser_fallback_url=${enc(fallback)}` : '') + ';end';
}

/** Файл .ics зі строками тендера; null – якщо майбутніх строків немає. */
export function icsCalendar(t, { now = Date.now(), cardUrl = '', notice = '' } = {}) {
  const events = calendarEvents(t, now);
  if (!events.length) return null;
  const title = shortTitle(t);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tenderolov//UK', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const e of events) {
    const desc = eventDesc(t, e, cardUrl, notice);
    // UID сталий, SEQUENCE росте з часом завантаження: повторно завантажений файл оновлює подію, а не дублює її
    lines.push('BEGIN:VEVENT', `UID:${t.id ?? t.tenderID}-${e.key}@tenderolov.vn.ua`, `SEQUENCE:${icsSeq(now)}`, `DTSTAMP:${icsTime(new Date(now).toISOString())}`,
      `DTSTART:${icsTime(e.at)}`, `DTEND:${icsTime(e.at)}`, `SUMMARY:${icsEsc(`${e.title}: ${title}`)}`, `DESCRIPTION:${icsEsc(desc)}`,
      `URL:${prozorroUrl(t.tenderID ?? '')}`, 'TRANSP:TRANSPARENT');
    for (const a of e.alarms) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(e.title)}`, `TRIGGER:${a}`, 'END:VALARM');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(icsFold).join('\r\n') + '\r\n';
}

// --- калькулятор участі -----------------------------------------------------------------------------------------
export const CALC_FIELDS = Object.freeze([
  { key: 'price', label: 'Ваша ціна пропозиції', hint: 'Спочатку підставлено очікувану вартість' },
  { key: 'drop', label: 'Очікуване зниження на аукціоні, %', hint: 'Скільки, на вашу думку, доведеться поступитися', pct: true },
  { key: 'cost', label: 'Собівартість товару, робіт чи послуг' },
  { key: 'delivery', label: 'Доставка й логістика' },
  { key: 'prep', label: 'Підготовка пропозиції', hint: 'Час працівників, переклади, копії, електронний підпис' },
  { key: 'guarantee', label: 'Забезпечення: вартість гарантії', hint: 'Комісія банку чи іншої установи, що видає гарантію; не сама сума забезпечення' },
  { key: 'other', label: 'Інші витрати й податки' },
]);

/** Розрахунок: ціна після зниження, витрати, прибуток, маржа, наскільки ще можна знизити ціну до нуля прибутку. */
export function calcParticipation(v = {}) {
  const n = (k) => (Number.isFinite(Number(v[k])) && v[k] !== '' && v[k] != null ? Number(v[k]) : 0);
  const price = n('price');
  const drop = Math.min(Math.max(n('drop'), 0), 100);
  const final = price * (1 - drop / 100);
  const costs = n('cost') + n('delivery') + n('prep') + n('guarantee') + n('other');
  const profit = final - costs;
  const margin = final > 0 ? (profit / final) * 100 : null;
  const maxDrop = price > 0 ? Math.max(0, (1 - costs / price) * 100) : null; // зниження, за якого прибуток – нуль
  // витрат ще не введено – прибуток не рахуємо: інакше до введення калькулятор показував «Прибуток 100 %» (враження відвідувача 12.12.2026)
  const hasCosts = ['cost', 'delivery', 'prep', 'guarantee', 'other'].some((k) => v[k] !== '' && v[k] != null && Number.isFinite(Number(v[k])));
  return { price, final, costs, profit, margin, maxDrop, ok: price > 0, hasCosts };
}

// --- підказка мінус-слів --------------------------------------------------------------------------------------
const STOP = new Set(['для', 'та', 'або', 'на', 'по', 'під', 'над', 'від', 'до', 'за', 'із', 'з', 'зі', 'у', 'в', 'і', 'й', 'що', 'код', 'дк',
  'закупівля', 'закупівлі', 'послуги', 'послуг', 'товари', 'товарів', 'роботи', 'робіт', 'поставка', 'постачання', 'року', 'рік', 'шт']);
/** Слова, що трапляються в назвах щонайменше min схованих тендерів (кожна назва – один раз): [{word, n}]. */
export function frequentWords(titles, { min = 3, limit = 5 } = {}) {
  const count = new Map();
  for (const t of titles) {
    const words = new Set(String(t ?? '').toLowerCase().replace(/[’'ʼ`]/g, '').match(/[\p{L}]{4,}/gu) ?? []);
    for (const w of words) if (!STOP.has(w)) count.set(w, (count.get(w) ?? 0) + 1);
  }
  return [...count].filter(([, n]) => n >= min).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'uk')).slice(0, limit).map(([word, n]) => ({ word, n }));
}
