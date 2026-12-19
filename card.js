// Повна картка тендера (кроки 2.6–2.7, PLAN.md 7.4–7.5): HTML з відповіді Prozorro.
// Чисті функції без DOM: той самий HTML показує сайт і зберігає файл «HTML» (тести: test/web-card.test.js).
// Усе, що прийшло з Prozorro, екранується (esc); посилання – лише https.
// Розділи – за 7.4; поля, які ми не розпізнали, не губляться: при кожному об’єкті – «Ще поля»,
// а невідомі поля верхнього рівня – у розділі «Інші дані».
// Назви кодів – web/data/codes.json (ProzorroUKR/standards); там, де довідника немає, – наші формулювання (нижче).
import { formatMoney, formatKyiv, timeLeft, methodName, highlightRanges, prozorroUrl, deadline, moneyParts, plural, langName } from './criteria.js?v=3d551a2c5132';
import { HELP, PRICE_ANALYSIS_URL, BI_STREAM_URL, helpKind, helpText, CATALOG_DEADLINE } from './help.js?v=3d551a2c5132';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// --- наші назви (у standards довідників немає) ------------------------------------------------------------
const LOT_STATUS = { active: 'Активний', cancelled: 'Скасований', unsuccessful: 'Не відбувся', complete: 'Завершений' };
const AWARD_STATUS = { pending: 'Розглядається', active: 'Визнано переможцем', unsuccessful: 'Відхилено', cancelled: 'Скасовано' };
const BID_STATUS = { draft: 'Чернетка', pending: 'Розглядається', active: 'Подана', invalid: 'Недійсна',
  'invalid.pre-qualification': 'Недійсна (на прекваліфікації)', unsuccessful: 'Неуспішна', deleted: 'Видалена' };
const QUAL_STATUS = { pending: 'Розглядається', active: 'Допущено', unsuccessful: 'Відхилено', cancelled: 'Скасовано' };
const CANCEL_STATUS = { draft: 'Чернетка', pending: 'Очікує набрання чинності', active: 'Діє', unsuccessful: 'Не відбулося' };
const COMPLAINT_TYPE = { claim: 'Вимога', complaint: 'Скарга' };
const AWARD_CRITERIA = { lowestCost: 'Найнижча ціна', ratedCriteria: 'Ціна з урахуванням інших критеріїв', lifeCycleCost: 'Вартість життєвого циклу' };
const DOC_OF = { tender: 'закупівля', lot: 'лот', item: 'позиція' };
/** Хто відповідає на критерій (поле source у Prozorro). */
const CRIT_SOURCE = { tenderer: 'підтверджує учасник у пропозиції', winner: 'подає переможець', procuringEntity: 'перевіряє замовник' };
/** Для відкритих торгів з особливостями – коли подає переможець (п. 47, 49 Особливостей; звірено в Cowork 07.12.2026). */
const WINNER_OPEN = 'подає переможець після повідомлення про намір укласти договір';

/** Підписи полів для «Ще поля» й «Інші дані»; невідомий ключ показуємо як є. */
const LABELS = {
  title: 'Назва', title_en: 'Назва англійською', title_ru: 'Назва російською', description: 'Опис', description_en: 'Опис англійською',
  status: 'Статус', date: 'Дата', dateCreated: 'Створено', dateModified: 'Змінено', datePublished: 'Опубліковано',
  value: 'Вартість', amount: 'Сума', currency: 'Валюта', valueAddedTaxIncluded: 'З ПДВ', startDate: 'Початок', endDate: 'Кінець',
  name: 'Назва', name_en: 'Назва англійською', identifier: 'Ідентифікатор', scheme: 'Схема', legalName: 'Офіційна назва',
  address: 'Адреса', contactPoint: 'Контактна особа', telephone: 'Телефон', email: 'Пошта', url: 'Посилання', faxNumber: 'Факс',
  streetAddress: 'Вулиця', locality: 'Населений пункт', region: 'Регіон', postalCode: 'Індекс', countryName: 'Країна',
  quantity: 'Кількість', unit: 'Одиниця', code: 'Код', classification: 'Класифікація', additionalClassifications: 'Інші класифікації',
  documents: 'Документи', relatedLot: 'Лот', relatedItem: 'Стосується', period: 'Період', type: 'Тип', id: 'Ідентифікатор',
  contractChangeRationaleTypes: 'Підстави для зміни умов договору', next_check: 'Наступна автоматична перевірка',
  submissionMethod: 'Спосіб подання', features: 'Нецінові критерії', funders: 'Донори', plans: 'Плани закупівлі',
  milestones: 'Етапи', complaintPeriod: 'Період оскарження', qualified: 'Відповідає кваліфікаційним вимогам',
  eligible: 'Відповідає вимогам', percentage: 'Відсоток', duration: 'Тривалість', days: 'Днів', dueDate: 'Строк',
  signerInfo: 'Підписант', legislation: 'Підстава', article: 'Стаття', version: 'Редакція', uri: 'Посилання',
  requirementResponses: 'Відповіді на вимоги', subcontractingDetails: 'Субпідрядники', product: 'Товар з каталогу',
  profile: 'Профіль каталогу', category: 'Категорія каталогу', agreement: 'Угода', agreementID: 'Номер угоди',
  buyers: 'Замовники за договором', kind: 'Вид замовника', scale: 'Розмір', mode: 'Режим', legalName_en: 'Офіційна назва англійською',
  procurementMethodRationale: 'Обґрунтування процедури', procurementMethodDetails: 'Особливості процедури',
  minimalStepPercentage: 'Мінімальний крок, %', fundingKind: 'Джерело фінансування', NBUdiscountRate: 'Облікова ставка НБУ',
  targetClassifications: 'Цільові класифікації', inspector: 'Інспектор', hasEnquiries: 'Були запитання', cause: 'Підстава',
  causeDescription: 'Опис підстави', stage2TenderID: 'Номер другого етапу', reasonType: 'Тип причини', sources: 'Джерела',
};

// --- дрібні формати --------------------------------------------------------------------------------------
/** Назва закупівлі, довша за це (знаків), – дрібнішим шрифтом і згорнута; посилання на лот – до LOT_REF знаків. */
export const LONG_TITLE = 200;
/** Опис, довший за це (знаків), згорнуто до 6 рядків із «Показати все» (Пр-8). */
export const LONG_DESC = 400;
const LOT_REF = 100;
/** Обрізати до n знаків по межі слова, з «…». */
export function clip(s, n) {
  const str = String(s ?? '').trim();
  if (str.length <= n) return str;
  const cut = str.slice(0, n);
  const sp = cut.lastIndexOf(' ');
  return `${(sp > n * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,.;:–-]+$/u, '')}…`;
}
const isIso = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s);
const when = (iso) => (iso ? esc(formatKyiv(iso)) : '');
const money = (v) => (v && v.amount != null ? esc(formatMoney(v.amount, v.currency, v.valueAddedTaxIncluded)) : '');
const num = (n) => esc(new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 3 }).format(n));
function period(p) {
  if (!p || (!p.startDate && !p.endDate)) return '';
  return [p.startDate && `з ${when(p.startDate)}`, p.endDate && `до ${when(p.endDate)}`].filter(Boolean).join(' ');
}
function addr(a) {
  if (!a) return '';
  return esc([a.postalCode, a.countryName && a.countryName !== 'Україна' ? a.countryName : '', a.region, a.locality, a.streetAddress]
    .filter(Boolean).filter((x, i, all) => all.indexOf(x) === i).join(', '));
}
function link(url, text) {
  if (typeof url !== 'string' || !/^https:\/\/[^\s"'<>]+$/.test(url)) return esc(text ?? url ?? '');
  return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text ?? url)}</a>`;
}
const code = (dict, k) => esc(dict?.[k] ?? k ?? '');
const DAYS = { working: ['робочий день', 'робочі дні', 'робочих днів'], banking: ['банківський день', 'банківські дні', 'банківських днів'],
  calendar: ['календарний день', 'календарні дні', 'календарних днів'] };
/** «20 банківських днів»; невідомий вид днів – з довідника, як є. */
const days = (n, type, C) => (DAYS[type] ? `${num(n)} ${plural(Number(n), ...DAYS[type])}` : `${num(n)} ${code(C.dayType, type)} дн.`);
const ddmm = (iso) => esc(formatKyiv(iso, { time: false }).slice(0, 5));

// --- будівельні блоки ----------------------------------------------------------------------------------------
const row = (label, html) => (html !== '' && html != null ? `<tr><th>${esc(label)}</th><td>${html}</td></tr>` : '');
const kv = (...rows) => { const r = rows.join(''); return r ? `<table class="c-kv">${r}</table>` : ''; };
function section(id, title, body, count) {
  if (!body) return '';
  return { id, title, count, html: `<section class="c-sec" id="c-${id}"><h2>${esc(title)}${count ? ` <span class="c-n">${count}</span>` : ''}</h2>${body}</section>` };
}

/** Службові поля Prozorro, яких не показуємо в «Ще поля» й «Інші дані» (враження відвідувача 12.12.2026): next_check –
 * розклад внутрішньої перевірки ЦБД; signerInfo – IBAN, ПІБ і посада підписанта договору, відвідувачу не потрібні. */
const HIDDEN = new Set(['next_check', 'signerInfo', 'owner']);
/** Внутрішній ідентифікатор Prozorro (32 шістнадцяткові знаки) – людині нічого не каже. */
const RAW_ID = /^[0-9a-f]{32}$/;

/** Будь-яке значення JSON як HTML (для невідомих полів). */
export function gen(v, depth = 0) {
  if (v == null || v === '') return '';
  if (typeof v === 'string' && RAW_ID.test(v)) return '';
  if (typeof v === 'boolean') return v ? 'так' : 'ні';
  if (typeof v === 'number') return num(v);
  if (typeof v === 'string') return isIso(v) ? when(v) : /^https:\/\//.test(v) ? link(v) : esc(v);
  if (depth > 8) return esc(JSON.stringify(v));
  if (Array.isArray(v)) {
    if (!v.length) return '';
    if (v.every((x) => x == null || typeof x !== 'object')) return v.map((x) => gen(x, depth + 1)).filter(Boolean).join(', ');
    const items = v.slice(0, 200).map((x) => `<li>${gen(x, depth + 1)}</li>`).join('');
    return `<ol class="c-gen">${items}${v.length > 200 ? `<li>… ще ${v.length - 200}</li>` : ''}</ol>`;
  }
  const keys = Object.keys(v);
  if ('amount' in v && 'currency' in v && keys.every((k) => ['amount', 'currency', 'valueAddedTaxIncluded'].includes(k))) return money(v);
  if (keys.length && keys.every((k) => k === 'startDate' || k === 'endDate')) return period(v);
  const rows = keys.filter((k) => !HIDDEN.has(k)).map((k) => { const h = gen(v[k], depth + 1); return h ? `<dt>${esc(LABELS[k] ?? k)}</dt><dd>${h}</dd>` : ''; }).join('');
  return rows ? `<dl class="c-gen">${rows}</dl>` : '';
}

/** Поля об’єкта, яких немає в known, – згорнутим блоком «Ще поля». */
function rest(obj, known, label = 'Ще поля') {
  if (!obj || typeof obj !== 'object') return '';
  const left = Object.fromEntries(Object.entries(obj).filter(([k, x]) => !known.includes(k) && !HIDDEN.has(k) && x != null && x !== '' && !(Array.isArray(x) && !x.length)));
  const h = Object.keys(left).length ? gen(left) : '';
  return h ? `<details class="c-rest"><summary>${esc(label)}</summary>${h}</details>` : '';
}

// --- частини картки ------------------------------------------------------------------------------------------
const ORG_KNOWN = ['name', 'identifier', 'address', 'contactPoint', 'kind', 'scale'];
/** Телефон посиланням tel: (на телефоні – одразу дзвінок); у полі буває кілька номерів через кому – кожен окремо. */
function telLink(v) {
  if (!v) return '';
  return String(v).split(/\s*[,;]\s*/).map((x) => {
    const d = x.replace(/[^\d+]/g, '');
    return d.replace(/\D/g, '').length >= 9 ? `<a href="tel:${esc(d)}">${esc(x)}</a>` : esc(x);
  }).join(', ');
}

function org(o, C, { full = true } = {}) {
  if (!o) return '';
  const id = o.identifier;
  const cp = o.contactPoint;
  return kv(
    row('Назва', esc(o.name)),
    row(id?.scheme === 'UA-EDR' || !id?.scheme ? 'Код ЄДРПОУ' : `Код (${id.scheme})`, esc(id?.id)),
    full ? row('Вид замовника', o.kind ? code(C.buyerKind, o.kind) : '') : '',
    row('Розмір', o.scale ? code(C.scale, o.scale) : ''),
    full ? row('Адреса', addr(o.address)) : '',
    full && cp ? row('Контакти', [esc(cp.name), telLink(cp.telephone), cp.email ? `<a href="mailto:${esc(cp.email)}">${esc(cp.email)}</a>` : '', cp.url ? link(cp.url) : '']
      .filter(Boolean).join(', ')) : '',
  ) + (full ? rest(o, ORG_KNOWN) : '');
}

// подія оплати після «N днів після …» – у родовому відмінку (у довіднику Prozorro – називний: «поставка товару»)
const AFTER = { executionOfWorks: 'виконання робіт', deliveryOfGoods: 'поставки товару', submittingServices: 'надання послуг',
  signingTheContract: 'підписання договору', submissionDateOfApplications: 'подання заявки', submittingPayment: 'здійснення оплати',
  dateOfInvoicing: 'виставлення рахунку', endDateOfTheReportingPeriod: 'закінчення звітного періоду', anotherEvent: 'іншої події' };

// опис документа, який майданчик заповнює контрольними сумами («SHA1:…;SHA2-384:…;Antivirus: …») – не показуємо (є в JSON)
const HASHES = /^\s*(sha-?\d+|md5)\s*[:=]|antivirus\s*:/i;
const DOC_KNOWN = ['id', 'title', 'documentType', 'url', 'datePublished', 'dateModified', 'format', 'hash', 'author', 'language', 'documentOf', 'relatedItem', 'confidentiality', 'confidentialityRationale', 'description', 'title_en', 'title_ru'];
function docs(list, C, lotTitle = {}) {
  if (!list?.length) return '';
  // у Prozorro кожна нова версія документа – окремий запис з тим самим id: показуємо останню
  const last = new Map();
  for (const d of list) { const prev = last.get(d.id); if (!prev || (d.dateModified ?? '') >= (prev.dateModified ?? '')) last.set(d.id, d); }
  const items = [...last.values()].sort((a, b) => String(a.datePublished ?? '').localeCompare(String(b.datePublished ?? ''))).map((d) => {
    const meta = [d.documentType ? code(C.documentType, d.documentType) : '',
      d.documentOf && d.documentOf !== 'tender' ? `${esc(DOC_OF[d.documentOf] ?? d.documentOf)}${d.documentOf === 'lot' && lotTitle[d.relatedItem] ? ` «${esc(clip(lotTitle[d.relatedItem], LOT_REF))}»` : ''}` : '',
      d.datePublished ? when(d.datePublished) : '', d.confidentiality === 'buyerOnly' ? 'конфіденційний' : ''].filter(Boolean).join(' · ');
    const name = d.title || 'документ';
    const a = d.url ? link(d.url, name) : `${esc(name)} <span class="c-meta">(файл недоступний)</span>`;
    return `<li>${a}${meta ? ` <span class="c-meta">${meta}</span>` : ''}${d.description ? `<div class="c-meta${HASHES.test(d.description) ? ' c-hash' : ''}">${esc(d.description)}</div>` : ''}${rest(d, DOC_KNOWN)}</li>`;
  }).join('');
  return `<ul class="c-docs">${items}</ul>`;
}
const docsBlock = (list, C, lots) => (list?.length ? `<details class="c-sub"><summary>Документи (${new Set(list.map((d) => d.id)).size})</summary>${docs(list, C, lots)}</details>` : '');

const COMPLAINT_KNOWN = ['id', 'complaintID', 'title', 'description', 'status', 'type', 'date', 'dateSubmitted', 'dateAnswered', 'dateDecision', 'resolution', 'resolutionType', 'tendererAction', 'documents', 'author', 'decision', 'rejectReason', 'relatedLot'];
function complaintsList(list, C, lots, where) {
  return list.map((c) => `<article class="c-item"><h3>${esc(COMPLAINT_TYPE[c.type] ?? 'Звернення')}${c.complaintID ? ` ${esc(c.complaintID)}` : ''}${c.title ? `: ${esc(c.title)}` : ''}</h3>${kv(
    row('Стосується', esc(where(c))),
    row('Статус', c.status ? code(C.complaintStatus, c.status) : ''),
    row('Подано', when(c.dateSubmitted ?? c.date)),
    row('Скаржник', esc(c.author?.name)),
    row('Суть', esc(c.description)),
    row('Відповідь замовника', esc(c.resolution)),
    row('Дата відповіді', when(c.dateAnswered)),
    row('Вжиті заходи', esc(c.tendererAction)),
    row('Рішення', esc(c.decision)),
  )}${docsBlock(c.documents, C, lots)}${rest(c, COMPLAINT_KNOWN)}</article>`).join('');
}

const reqVal = (x) => (typeof x === 'string' && langName(x) ? esc(langName(x)) : gen(x));
function requirementText(r) {
  const parts = [];
  if (r.expectedValue != null) parts.push(`очікується: ${reqVal(r.expectedValue)}`);
  if (r.expectedValues?.length) parts.push(`${r.expectedValues.length > 1 ? 'одне з: ' : 'очікується: '}${r.expectedValues.map(reqVal).join(', ')}`);
  if (r.minValue != null) parts.push(`не менше ${gen(r.minValue)}`);
  if (r.maxValue != null) parts.push(`не більше ${gen(r.maxValue)}`);
  // одиниця з довідника Prozorro – у називному відмінку («день»), тож окремо, а не «120 день»
  if (r.unit?.name) parts.push(`одиниця – ${esc(r.unit.name)}`);
  return parts.join(', ');
}

/** Підстави для зміни договору: {код: {title_uk, description_uk, ...}} -> згорнутий список українською. */
function changeTypes(v) {
  if (!v || typeof v !== 'object') return '';
  const list = Object.entries(v).map(([k, x]) => `<li>${esc(x?.title_uk ?? k)}${x?.description_uk ? `<div class="c-meta">${esc(x.description_uk)}</div>` : ''}</li>`);
  return list.length ? `<details class="c-sub"><summary>${list.length} ${list.length === 1 ? 'підстава' : list.length < 5 ? 'підстави' : 'підстав'}</summary><ul class="c-docs">${list.join('')}</ul></details>` : '';
}

// --- головна функція -----------------------------------------------------------------------------------------
/**
 * HTML повної картки.
 * @param {object} t – data з відповіді Prozorro
 * @param {object} ctx – {codes, methods, dk: Map(код -> назва), words: ключові слова для підсвічування, fetchedAt}
 * @returns {{title: string, toc: {id, title}[], html: string}}
 */
export function renderCard(t, { codes: C = {}, methods = {}, dk = new Map(), words = [], fetchedAt = null, now = Date.now() } = {}) {
  const hl = (s) => {
    const str = String(s ?? '');
    let out = '';
    let at = 0;
    for (const [a, b] of highlightRanges(str, words)) { out += esc(str.slice(at, a)) + `<mark>${esc(str.slice(a, b))}</mark>`; at = b; }
    return out + esc(str.slice(at));
  };
  const lots = Object.fromEntries((t.lots ?? []).map((l) => [l.id, l.title]));
  const lotNo = Object.fromEntries((t.lots ?? []).map((l, n) => [l.id, n + 1]));
  // «Лот 2 «Бензин А-95»»: номер, як у розділі «Лоти», і назва до LOT_REF знаків. Назву, що збігається з назвою
  // закупівлі, не повторюємо: у Prozorro вона буває на тисячі знаків (UA-2026-12-07-016299-a – 2265 знаків, 07.12.2026)
  const lotName = (id) => (id && lotNo[id]
    ? `Лот ${lotNo[id]}${lots[id] && lots[id] !== t.title ? ` «${clip(lots[id], LOT_REF)}»` : ''}` : '');
  const cpv = (c) => (c ? `${esc(c.id)}${c.description || dk.get(c.id) ? ` ${esc(c.description || dk.get(c.id))}` : ''}` : '');
  const used = new Set(['title', 'id', 'tenderID', 'status', 'procurementMethodType', 'procurementMethod', 'mainProcurementCategory', 'value',
    'guarantee', 'minimalStep', 'awardCriteria', 'noticePublicationDate', 'date', 'dateCreated', 'dateModified', 'description', 'owner',
    'submissionMethod', 'plans', 'contractTemplateName', 'procuringEntity', 'enquiryPeriod', 'tenderPeriod', 'auctionPeriod',
    'complaintPeriod', 'awardPeriod', 'qualificationPeriod', 'items', 'lots', 'milestones', 'criteria', 'documents', 'questions',
    'complaints', 'bids', 'qualifications', 'awards', 'contracts', 'cancellations', 'agreement', 'agreements', 'funders', 'contractChangeRationaleTypes']);
  const S = [];

  // загальне
  S.push(section('general', 'Загальне', kv(
    row('Номер', esc(t.tenderID)),
    row('Статус', code(C.tenderStatus, t.status)),
    row('Вид процедури', esc(methodName(methods, t.procurementMethodType))),
    row('Предмет', t.mainProcurementCategory ? code(C.category, t.mainProcurementCategory) : ''),
    row('Очікувана вартість', money(t.value)),
    row('Мінімальний крок аукціону', money(t.minimalStep)),
    row('Забезпечення пропозиції', money(t.guarantee)),
    row('Критерій вибору', t.awardCriteria ? esc(AWARD_CRITERIA[t.awardCriteria] ?? t.awardCriteria) : ''),
    row('Оголошено', when(t.noticePublicationDate ?? t.date)),
    row('Опис', t.description && t.description.replace(/[\s,]/g, '')
      ? (t.description.length > LONG_DESC
        ? `<details class="c-tl c-dsc"><summary><div class="c-dtext">${hl(t.description)}</div><span class="c-more"><span class="m-open">Показати все ▾</span><span class="m-close">Згорнути ▴</span></span></summary></details>`
        : hl(t.description))
      : ''),
    row('Шаблон договору', esc(t.contractTemplateName)),
    row('Підстави для зміни умов договору', changeTypes(t.contractChangeRationaleTypes)),
    row('Майданчик', esc(t.owner)),
    row('План закупівлі (ідентифікатор)', esc((t.plans ?? []).map((p) => p.id).join(', '))),
    row('Угода (рамкова)', esc(t.agreement?.id)),
    row('Ідентифікатор картки', esc(t.id)),
  ) + (t.funders?.length ? `<h3>Донори</h3>${t.funders.map((f) => org(f, C)).join('')}` : '')));

  // замовник
  S.push(section('buyer', 'Замовник', org(t.procuringEntity, C)));

  // строки
  const lotList = t.lots ?? [];
  const auctions = lotList.length === 1 && t.auctionPeriod?.startDate ? []
    : lotList.map((l, n) => (l.auctionPeriod?.startDate ? row(lotList.length > 1 ? `Аукціон, лот ${n + 1}` : 'Аукціон', period(l.auctionPeriod)) : ''));
  const left = t.tenderPeriod?.endDate ? ` <span class="c-meta">(${esc(timeLeft(t.tenderPeriod.endDate, now))})</span>` : '';
  S.push(section('dates', 'Строки', kv(
    row('Період уточнень', period(t.enquiryPeriod)),
    row('Відповіді на запитання – до', when(t.enquiryPeriod?.clarificationsUntil)),
    row('Подання пропозицій', period(t.tenderPeriod) + left),
    row('Аукціон', period(t.auctionPeriod)),
    ...auctions,
    row('Оскарження умов', period(t.complaintPeriod)),
    row('Кваліфікація', period(t.qualificationPeriod)),
    row('Визначення переможця', period(t.awardPeriod)),
  )));

  // предмет закупівлі
  const ITEM_KNOWN = ['id', 'description', 'classification', 'additionalClassifications', 'quantity', 'unit', 'deliveryAddress', 'deliveryDate', 'relatedLot'];
  // однакове в усіх позиціях (код ДК 021, місце й строк поставки, лот) – один раз над переліком, а не в кожній позиції:
  // у великих закупівлях це десятки однакових рядків (UA-2026-12-07-016299-a: 17 позицій з тією самою адресою)
  const itemList = t.items ?? [];
  const ITEM_ROWS = [
    ['Лот', (i) => ((t.lots ?? []).length > 1 ? esc(lotName(i.relatedLot)) : '')],
    ['ДК 021', (i) => cpv(i.classification)],
    ['Інші коди', (i) => (i.additionalClassifications ?? []).map((c) => `${esc(c.scheme)} ${esc(c.id)} ${esc(c.description)}`).join('; ')],
    ['Кількість', (i) => (i.quantity != null ? `${num(i.quantity)} ${esc(i.unit?.name ?? i.unit?.code ?? '')}` : '')],
    ['Ціна за одиницю', (i) => money(i.unit?.value)],
    ['Місце поставки', (i) => addr(i.deliveryAddress)],
    ['Строк поставки', (i) => period(i.deliveryDate)],
  ];
  const SHARABLE = new Set(['Лот', 'ДК 021', 'Місце поставки', 'Строк поставки']);
  const shared = new Set(itemList.length > 2 ? ITEM_ROWS.filter(([label, f]) => SHARABLE.has(label) && f(itemList[0])
    && itemList.every((i) => f(i) === f(itemList[0]))).map(([label]) => label) : []);
  const common = shared.size ? `<div class="c-common"><p class="c-meta">Однакове для всіх позицій:</p>${kv(...ITEM_ROWS.filter(([label]) => shared.has(label))
    .map(([label, f]) => row(label, f(itemList[0]))))}</div>` : '';
  S.push(section('items', 'Предмет закупівлі', common + itemList.map((i, n) => `<article class="c-item"><h3>${n + 1}. ${hl(i.description)}</h3>${kv(
    ...ITEM_ROWS.filter(([label]) => !shared.has(label)).map(([label, f]) => row(label, f(i))),
  )}${rest(i, ITEM_KNOWN)}</article>`).join(''), itemList.length > 1 ? itemList.length : 0));

  // лоти
  const LOT_KNOWN = ['id', 'title', 'description', 'status', 'value', 'minimalStep', 'guarantee', 'auctionPeriod', 'auctionUrl', 'date'];
  if ((t.lots ?? []).length) {
    S.push(section('lots', 'Лоти', t.lots.map((l, n) => `<article class="c-item"><h3>Лот ${n + 1}${l.title && l.title !== t.title ? `: ${hl(l.title)}` : ''}</h3>${kv(
      row('Статус', esc(LOT_STATUS[l.status] ?? l.status)),
      row('Опис', l.description ? hl(l.description) : ''),
      row('Очікувана вартість', money(l.value)),
      row('Мінімальний крок', money(l.minimalStep)),
      row('Забезпечення', money(l.guarantee)),
      row('Аукціон', period(l.auctionPeriod)),
      row('Сторінка аукціону', l.auctionUrl ? link(l.auctionUrl, 'відкрити') : ''),
    )}${rest(l, LOT_KNOWN)}</article>`).join(''), t.lots.length));
  }

  // умови оплати
  const MS_KNOWN = ['id', 'title', 'code', 'type', 'percentage', 'duration', 'description', 'relatedLot', 'sequenceNumber'];
  const ms = (t.milestones ?? []).slice().sort((a, b) => (a.sequenceNumber ?? 0) - (b.sequenceNumber ?? 0));
  if (ms.length) {
    S.push(section('payment', 'Умови оплати', `<table class="c-grid"><thead><tr><th>Подія</th><th>Вид</th><th>Частка</th><th>Строк</th>${Object.keys(lots).length ? '<th>Лот</th>' : ''}</tr></thead><tbody>${
      ms.map((m) => `<tr><td data-l="Подія">${code(C.milestoneTitle, m.title)}${m.description ? `<div class="c-meta">${esc(m.description)}</div>` : ''}</td><td data-l="Вид">${code(C.milestoneCode, m.code)}</td><td data-l="Частка">${m.percentage != null ? `${num(m.percentage)}%` : ''}</td><td data-l="Строк">${m.duration ? days(m.duration.days, m.duration.type, C) : ''}</td>${Object.keys(lots).length ? `<td data-l="Лот">${esc(lotName(m.relatedLot))}</td>` : ''}</tr>${rest(m, MS_KNOWN) ? `<tr><td colspan="5">${rest(m, MS_KNOWN)}</td></tr>` : ''}`).join('')
    }</tbody></table>`));
  }

  // критерії й вимоги
  const CR_KNOWN = ['id', 'title', 'description', 'source', 'relatesTo', 'relatedItem', 'classification', 'legislation', 'requirementGroups'];
  if ((t.criteria ?? []).length) {
    S.push(section('criteria', 'Критерії й вимоги', t.criteria.map((c) => {
      const groups = (c.requirementGroups ?? []).map((g, gi, all) => `${all.length > 1 ? `<div class="c-meta">Варіант ${gi + 1}${g.description ? `: ${esc(g.description)}` : ''}</div>` : ''}<ul>${
        (g.requirements ?? []).map((r) => `<li>${esc(r.title)}${requirementText(r) ? ` <span class="c-meta">– ${requirementText(r)}</span>` : ''}${r.description ? `<div class="c-meta">${esc(r.description)}</div>` : ''}</li>`).join('')}</ul>`).join('');
      const law = (c.legislation ?? []).map((l) => [l.identifier?.legalName ?? l.identifier?.id, l.article && `ст. ${l.article}`].filter(Boolean).map(esc).join(', ')).filter(Boolean).join('; ');
      const src = c.source === 'winner' && helpKind(t.procurementMethodType) === 'open' ? WINNER_OPEN : CRIT_SOURCE[c.source];
      const who = src ? ` <span class="c-meta">– ${esc(src)}</span>` : '';
      return `<details class="c-crit"><summary>${esc(c.title)}${c.relatesTo === 'lot' && lotNo[c.relatedItem] ? ` <span class="c-meta">(${esc(lotName(c.relatedItem))})</span>` : ''}${who}</summary>${
        c.description ? `<p>${esc(c.description)}</p>` : ''}${law ? `<p class="c-meta">Підстава: ${law}</p>` : ''}${groups}${rest(c, CR_KNOWN)}</details>`;
    }).join(''), t.criteria.length));
  }

  // документи
  S.push(section('docs', 'Документи', docs(t.documents, C, lots), new Set((t.documents ?? []).map((d) => d.id)).size));

  // запитання й відповіді
  const Q_KNOWN = ['id', 'title', 'description', 'date', 'answer', 'dateAnswered', 'questionOf', 'relatedItem', 'author'];
  if ((t.questions ?? []).length) {
    S.push(section('questions', 'Запитання й відповіді', t.questions.map((q) => `<article class="c-item"><h3>${esc(q.title)}</h3>${kv(
      row('Дата', when(q.date)),
      row('Стосується', q.questionOf === 'lot' ? esc(lotName(q.relatedItem)) : ''),
      row('Запитання', esc(q.description)),
      row('Відповідь', q.answer ? esc(q.answer) : '<span class="c-meta">ще немає</span>'),
      row('Дата відповіді', when(q.dateAnswered)),
    )}${rest(q, Q_KNOWN)}</article>`).join(''), t.questions.length));
  }

  // вимоги і скарги – з усієї картки
  const allComplaints = [
    ...(t.complaints ?? []).map((c) => [c, () => (c.relatedLot ? lotName(c.relatedLot) : 'умови закупівлі')]),
    ...(t.awards ?? []).flatMap((a) => (a.complaints ?? []).map((c) => [c, () => `рішення щодо ${a.suppliers?.[0]?.name ?? 'учасника'}`])),
    ...(t.qualifications ?? []).flatMap((q) => (q.complaints ?? []).map((c) => [c, () => 'кваліфікація учасника'])),
    ...(t.cancellations ?? []).flatMap((x) => (x.complaints ?? []).map((c) => [c, () => 'скасування'])),
  ];
  if (allComplaints.length) {
    const where = new Map(allComplaints);
    S.push(section('complaints', 'Вимоги і скарги', complaintsList(allComplaints.map(([c]) => c), C, lots, (c) => where.get(c)()), allComplaints.length));
  }

  // пропозиції
  const BID_KNOWN = ['id', 'tenderers', 'value', 'initialValue', 'lotValues', 'status', 'date', 'submissionDate', 'documents', 'eligibilityDocuments', 'financialDocuments', 'qualificationDocuments'];
  if ((t.bids ?? []).length) {
    S.push(section('bids', 'Пропозиції', t.bids.map((b) => {
      const prices = b.lotValues?.length
        ? b.lotValues.map((lv) => `${lotName(lv.relatedLot) ? `${esc(lotName(lv.relatedLot))}: ` : ''}${money(lv.value)}${lv.initialValue && lv.initialValue.amount !== lv.value?.amount ? ` <span class="c-meta">(початкова ${money(lv.initialValue)})</span>` : ''}`).join('<br>')
        : `${money(b.value)}${b.initialValue && b.initialValue.amount !== b.value?.amount ? ` <span class="c-meta">(початкова ${money(b.initialValue)})</span>` : ''}`;
      const allDocs = [...(b.documents ?? []), ...(b.eligibilityDocuments ?? []), ...(b.financialDocuments ?? []), ...(b.qualificationDocuments ?? [])];
      return `<article class="c-item"><h3>${esc((b.tenderers ?? []).map((x) => x.name).join(', ') || 'Учасник')}</h3>${kv(
        row('Код', esc((b.tenderers ?? []).map((x) => x.identifier?.id).filter(Boolean).join(', '))),
        row('Розмір', esc((b.tenderers ?? []).map((x) => C.scale?.[x.scale] ?? x.scale).filter(Boolean).join(', '))),
        row('Ціна', prices),
        row('Статус', esc(BID_STATUS[b.status] ?? b.status ?? '')),
        row('Подано', when(b.submissionDate ?? b.date)),
      )}${docsBlock(allDocs, C, lots)}${rest(b, BID_KNOWN)}${(b.tenderers ?? []).map((x) => rest(x, ['name', 'identifier', 'scale'], 'Адреса й контакти учасника')).join('')}</article>`;
    }).join(''), t.bids.length));
  }

  // кваліфікація (прекваліфікація)
  const QU_KNOWN = ['id', 'bidID', 'lotID', 'status', 'date', 'documents', 'complaints', 'qualified', 'eligible'];
  const bidName = (id) => (t.bids ?? []).find((b) => b.id === id)?.tenderers?.map((x) => x.name).join(', ') ?? '';
  if ((t.qualifications ?? []).length) {
    S.push(section('qualifications', 'Кваліфікація', t.qualifications.map((q) => `<article class="c-item"><h3>${esc(bidName(q.bidID) || 'Учасник')}</h3>${kv(
      row('Лот', esc(lotName(q.lotID))),
      row('Рішення', esc(QUAL_STATUS[q.status] ?? q.status ?? '')),
      row('Дата', when(q.date)),
    )}${docsBlock(q.documents, C, lots)}${rest(q, QU_KNOWN)}</article>`).join(''), t.qualifications.length));
  }

  // переможець
  const AW_KNOWN = ['id', 'bid_id', 'lotID', 'status', 'date', 'value', 'suppliers', 'documents', 'complaintPeriod', 'complaints', 'qualified', 'eligible', 'period'];
  if ((t.awards ?? []).length) {
    S.push(section('awards', 'Визначення переможця', t.awards.map((a) => `<article class="c-item${a.status === 'active' ? ' c-win' : ''}"><h3>${esc((a.suppliers ?? []).map((s) => s.name).join(', ') || 'Учасник')}</h3>${kv(
      row('Рішення', esc(AWARD_STATUS[a.status] ?? a.status ?? '')),
      row('Лот', esc(lotName(a.lotID))),
      row('Ціна', money(a.value)),
      row('Код', esc((a.suppliers ?? []).map((s) => s.identifier?.id).filter(Boolean).join(', '))),
      row('Дата рішення', when(a.date)),
      row('Оскарження', period(a.complaintPeriod)),
    )}${docsBlock(a.documents, C, lots)}${(a.suppliers ?? []).map((s) => rest(s, ['name', 'identifier'], 'Адреса й контакти переможця')).join('')}${rest(a, AW_KNOWN)}</article>`).join(''), t.awards.length));
  }

  // договір
  const CO_KNOWN = ['id', 'contractID', 'awardID', 'status', 'date', 'dateSigned', 'value', 'title', 'description', 'period', 'documents', 'suppliers'];
  if ((t.contracts ?? []).length) {
    const supplierOf = (c) => (t.awards ?? []).find((a) => a.id === c.awardID)?.suppliers?.map((s) => s.name).join(', ') ?? '';
    S.push(section('contracts', 'Договір', t.contracts.map((c) => `<article class="c-item"><h3>${esc(c.title || 'Договір')}${c.contractID ? ` <span class="c-meta">${esc(c.contractID)}</span>` : ''}</h3>${kv(
      row('Статус', code(C.contractStatus, c.status)),
      row('Постачальник', esc(supplierOf(c))),
      row('Ціна', money(c.value)),
      row('Підписано', when(c.dateSigned)),
      row('Строк дії', period(c.period)),
      row('Опис', esc(c.description)),
      row('Дата', when(c.date)),
    )}${docsBlock(c.documents, C, lots)}${rest(c, CO_KNOWN)}</article>`).join(''), t.contracts.length));
  }

  // рамкові угоди
  if ((t.agreements ?? []).length) {
    S.push(section('agreements', 'Рамкова угода', t.agreements.map((a) => `<article class="c-item">${gen(a)}</article>`).join('')));
  }

  // скасування
  const CA_KNOWN = ['id', 'reason', 'reasonType', 'status', 'date', 'cancellationOf', 'relatedLot', 'documents', 'complaints'];
  if ((t.cancellations ?? []).length) {
    S.push(section('cancellations', 'Скасування', t.cancellations.map((c) => `<article class="c-item"><h3>${c.cancellationOf === 'lot' ? esc(lotName(c.relatedLot) || 'Лот') : 'Закупівля'}</h3>${kv(
      row('Підстава', c.reasonType ? code(C.cancellationReason, c.reasonType) : ''),
      row('Причина', esc(c.reason)),
      row('Стан', esc(CANCEL_STATUS[c.status] ?? c.status ?? '')),
      row('Дата', when(c.date)),
    )}${docsBlock(c.documents, C, lots)}${rest(c, CA_KNOWN)}</article>`).join(''), t.cancellations.length));
  }

  // коротка довідка (ідея 8): лише теми, що стосуються цього тендера
  const topics = helpTopics(t, now);
  const kind = helpKind(t.procurementMethodType);
  const paras = (k) => (k === 'deadline' && kind === 'catalog' ? [CATALOG_DEADLINE, ...helpText(k, kind)] : helpText(k, kind));
  if (topics.length) {
    const extra = { buyer: `<p>${link(prozorroUrl(t.tenderID ?? ''), 'Тендер на Prozorro')} · ${link(BI_STREAM_URL, 'BI Prozorro: «Індекс замовника» та інша аналітика')}</p>`,
      price: `<p>${link(PRICE_ANALYSIS_URL, 'Аналіз цін у BI Prozorro')}</p>` };
    S.push(section('help', 'Коротка довідка', `${topics.map((k) => `<details class="c-help" id="h-${k}"><summary>${esc(HELP[k].title)}</summary>${
      paras(k).map((x) => `<p>${esc(x)}</p>`).join('')}${extra[k] ?? ''}</details>`).join('')}<p class="c-meta">Довідка загальна; умови саме цього тендера – у його документації.</p>`));
  }

  // інші дані – усе, що не потрапило в розділи
  const other = Object.fromEntries(Object.entries(t).filter(([k]) => !used.has(k)));
  // buyers – замовники за договором: здебільшого той самий замовник, що й procuringEntity; інакше – лише назви з кодом
  if (Array.isArray(other.buyers)) {
    const own = t.procuringEntity?.identifier?.id;
    const others = other.buyers.filter((b) => b?.identifier?.id !== own);
    other.buyers = others.length ? others.map((b) => [b.name ?? b.identifier?.legalName, b.identifier?.id && `ЄДРПОУ ${b.identifier.id}`].filter(Boolean).join(', ')) : null;
  }
  const otherHtml = gen(other);
  if (otherHtml) S.push(section('other', 'Інші дані', `<p class="c-meta">Поля Prozorro, які не ввійшли в розділи вище.</p>${otherHtml}`));

  const sections = S.filter(Boolean);
  const toc = sections.map((x) => ({ id: `c-${x.id}`, title: x.title, count: x.count || 0 }));
  const nav = `<nav class="c-toc" aria-label="Розділи картки">${toc.map((x) => `<a href="#${x.id}" data-sec="${x.id}">${esc(x.title)}${x.count ? ` <small>${x.count}</small>` : ''}</a>`).join('')}</nav>`;
  const foot = `<footer class="c-foot"><a href="${esc(prozorroUrl(t.tenderID ?? ''))}" target="_blank" rel="noopener noreferrer">Відкрити на prozorro.gov.ua</a><span>Дані Prozorro станом на ${when(fetchedAt ?? t.dateModified)} (за Києвом)</span></footer>`;
  return { title: String(t.title ?? ''), toc, html: `<div class="card">${cardHead(t, { C, methods, hl, now })}${nav}${sections.map((x) => x.html).join('')}${foot}</div>` };
}

/** Етапи закупівлі для смуги під фактами: [{label, state: done|now|'', when}]; для процедур без подання пропозицій
 * (звіт, переговорна), скасованих і неуспішних – порожньо (статус і так видно вгорі). */
export function stages(t, now = Date.now()) {
  if (!t.tenderPeriod?.endDate || ['cancelled', 'unsuccessful'].includes(t.status) || String(t.status).startsWith('draft')) return [];
  const auction = t.auctionPeriod?.startDate ?? (t.lots ?? []).map((l) => l.auctionPeriod?.startDate).filter(Boolean).sort()[0];
  const preq = !!t.qualificationPeriod || String(t.status).startsWith('active.pre-qualification');
  const dl = deadline(t.tenderPeriod.endDate, now);
  const list = [
    { key: 'ann', label: 'Оголошено', when: ddmm(t.noticePublicationDate ?? t.tenderPeriod.startDate ?? t.date) },
    { key: 'tend', label: 'Подання пропозицій', when: dl.lastDay ? `до ${esc(dl.lastDay)} включно` : `до ${esc(dl.short)}` },
    preq && { key: 'preq', label: 'Прекваліфікація', when: t.qualificationPeriod?.startDate ? ddmm(t.qualificationPeriod.startDate) : '' },
    (auction || t.status === 'active.auction') && { key: 'auct', label: 'Аукціон', when: auction ? esc(formatKyiv(auction).replace(/\.\d{4}/, '')) : '' },
    { key: 'award', label: 'Визначення переможця', when: t.awardPeriod?.startDate ? ddmm(t.awardPeriod.startDate) : '' },
    { key: 'contract', label: 'Договір', when: t.contracts?.[0]?.dateSigned ? ddmm(t.contracts[0].dateSigned) : '' },
  ].filter(Boolean);
  const AT = { 'active.enquiries': 'tend', 'active.tendering': 'tend', 'active.pre-qualification': 'preq', 'active.pre-qualification.stand-still': 'preq',
    'active.auction': 'auct', 'active.qualification': 'award', 'active.qualification.stand-still': 'award', 'active.awarded': 'contract' };
  const at = t.status === 'complete' ? list.length : list.findIndex((x) => x.key === AT[t.status]);
  if (at < 0) return [];
  return list.map((x, i) => ({ ...x, state: i < at ? 'done' : i === at ? 'now' : '' }));
}

/** Товари за кодом ДК 021: розділи 03–44 і 48 (45 – роботи, 50–98 – послуги). */
export const isGoods = (t) => (t.mainProcurementCategory ? t.mainProcurementCategory === 'goods'
  : (t.items ?? []).some((i) => { const d = Number(String(i.classification?.id ?? '').slice(0, 2)); return (d >= 3 && d <= 44) || d === 48; }));

/**
 * Теми довідки, що стосуються тендера (порядок – як у картці). Залежать від виду процедури (helpKind): у запиті пропозицій
 * постачальників немає запитань, забезпечення пропозиції й оскарження, а довідка про аукціон пояснює, що його немає;
 * у спрощеній закупівлі довідка про оскарження – завжди (умови не оскаржують до АМКУ, і періоду в Prozorro немає).
 */
export function helpTopics(t, now = Date.now()) {
  const kind = helpKind(t.procurementMethodType);
  const open = ['active.enquiries', 'active.tendering'].includes(t.status);
  const step = t.minimalStep ?? (t.lots?.length === 1 ? t.lots[0].minimalStep : null);
  const auction = t.auctionPeriod?.startDate || (t.lots ?? []).some((l) => l.auctionPeriod?.startDate);
  return [
    t.tenderPeriod?.endDate && 'deadline',
    open && kind !== 'catalog' && t.enquiryPeriod?.endDate && 'enquiry',
    kind !== 'catalog' && guaranteeOf(t) && 'guarantee',
    step?.amount != null && 'step',
    (auction || kind === 'catalog') && 'auction',
    (t.criteria ?? []).length && 'criteria',
    (kind === 'simple' || (kind !== 'catalog' && t.complaintPeriod?.endDate)) && 'complaint',
    'method',
    'buyer',
    isGoods(t) && 'price',
  ].filter(Boolean);
}
/** Забезпечення пропозиції: тендера або (якщо лот один) лота; нуль – немає. */
const guaranteeOf = (t) => { const g = t.guarantee ?? (t.lots?.length === 1 ? t.lots[0].guarantee : null); return g?.amount > 0 ? g : null; };
/** Кнопка «?» біля підпису факту – відкриває довідку (на сайті й у збереженому файлі – посилання на розділ). */
const q = (k) => `<a class="c-q" href="#h-${k}" data-help="${k}" title="Довідка: ${esc(HELP[k].title)}" aria-label="Довідка: ${esc(HELP[k].title)}">?</a>`;

/** Шапка картки: вид, назва, номер, замовник; факти (сума, квиток строку, запитання, крок, оплата); етапи. */
function cardHead(t, { C, methods, hl, now }) {
  const pe = t.procuringEntity ?? {};
  // підпис перед кожною позначкою: етап (status), процедура (procurementMethodType), предмет (mainProcurementCategory)
  const k = (label, body) => `<span class="c-k"><span class="c-kl">${label}</span>${body}</span>`;
  // значення – плашками того ж кольору, що й етап (зелені, поки подають пропозиції)
  const pill = `c-status st-${esc(String(t.status ?? '').replace(/\./g, '-'))}`;
  const kind = [k('Етап', `<span class="${pill}">${code(C.tenderStatus, t.status)}</span>`),
    k('Процедура', `<span class="${pill}">${esc(methodName(methods, t.procurementMethodType))}</span>`),
    t.mainProcurementCategory ? k('Предмет', `<span class="${pill}">${code(C.category, t.mainProcurementCategory)}</span>`) : ''].join('');
  const kindOf = helpKind(t.procurementMethodType);
  const topics = helpTopics(t, now);
  // «?» – лише якщо довідка на цю тему в картці є
  const fact = (cls, label, body, help) => `<div class="c-fact${cls ? ' ' + cls : ''}"><span class="c-lab">${esc(label)}${help && topics.includes(help) ? q(help) : ''}</span>${body}</div>`;
  const facts = [];
  const sum = t.value && moneyParts(t.value.amount, t.value.currency, t.value.valueAddedTaxIncluded);
  facts.push(fact('f-sum', 'Очікувана вартість', sum ? `<span class="c-val c-big val-num">${esc(sum.amount)}</span><span class="c-unit">${esc(sum.unit)}</span>` : '<span class="c-val">не вказана</span>'));
  const end = t.tenderPeriod?.endDate;
  const dl = deadline(end, now);
  if (dl) {
    facts.push(fact(`c-dead b-${dl.band}`, 'Пропозиції до', `<span class="c-num">${dl.num ? `<b>${esc(dl.num)}</b> ` : ''}${esc(dl.unit)}</span>`
      + `<span class="c-val">${when(end)}</span>${dl.lastDay && dl.band !== 'over' ? `<span class="c-unit">останній день – ${esc(dl.lastDay)}</span>` : ''}`, 'deadline'));
  }
  const enq = t.enquiryPeriod?.endDate;
  if (enq && kindOf !== 'catalog' && ['active.enquiries', 'active.tendering'].includes(t.status)) {
    const e = deadline(enq, now);
    facts.push(fact('', 'Запитання до', `<span class="c-val">${when(enq)}</span>${e?.band === 'over' ? '<span class="c-unit">строк минув</span>' : e?.lastDay ? `<span class="c-unit">останній день – ${esc(e.lastDay)}</span>` : ''}`, 'enquiry'));
  }
  const g = guaranteeOf(t);
  if (g) {
    const gp = moneyParts(g.amount, g.currency, null);
    facts.push(fact('', 'Забезпечення', `<span class="c-val val-num">${esc(gp.amount)}</span><span class="c-unit">${esc(gp.unit)}</span>`, 'guarantee'));
  }
  const step = t.minimalStep ?? (t.lots?.length === 1 ? t.lots[0].minimalStep : null);
  const base = t.minimalStep ? t.value : t.lots?.[0]?.value;
  if (step?.amount != null) {
    const sp = moneyParts(step.amount, step.currency, null);
    const pct = base?.amount ? ` · ${String((step.amount / base.amount * 100).toFixed(1)).replace('.', ',')} %` : '';
    facts.push(fact('', 'Мінімальний крок', `<span class="c-val val-num">${esc(sp.amount)}</span><span class="c-unit">${esc(sp.unit)}${pct}</span>`, 'step'));
  }
  const ms = (t.milestones ?? []).filter((m) => m.type !== 'delivery').sort((a, b) => (a.sequenceNumber ?? 0) - (b.sequenceNumber ?? 0))[0];
  if (ms) {
    facts.push(fact('', 'Оплата', `<span class="c-val">${code(C.milestoneCode, ms.code)}${ms.percentage != null ? ` ${num(ms.percentage)} %` : ''}</span>`
      + (ms.duration ? `<span class="c-unit">${days(ms.duration.days, ms.duration.type, C)}${ms.title ? ` після ${AFTER[ms.title] ?? code(C.milestoneTitle, ms.title)}` : ''}</span>` : '')));
  }
  // «Документи: N →» – під строками, бо на телефоні розділ документів далеко внизу, а зміст прокручується вбік (Пр-8)
  const nDocs = new Set((t.documents ?? []).map((d) => d.id)).size;
  const docJump = nDocs ? `<p class="c-docjump"><a href="#c-docs" data-sec="c-docs">Документи: ${nDocs} →</a></p>` : '';
  const st = stages(t, now);
  const strip = st.length ? `<ol class="c-stages">${st.map((x) => `<li class="${x.state}${x.state === 'now' && x.key === 'tend' && dl ? ` b-${dl.band}` : ''}"><span>${esc(x.label)}</span>${x.when ? `<small>${x.when}</small>` : ''}</li>`).join('')}</ol>` : '';
  return `<header class="c-head">
<div class="c-kind">${kind}</div>
${String(t.title ?? '').length > LONG_TITLE
    ? `<details class="c-tl"><summary><h1 class="c-long">${hl(t.title)}</h1><span class="c-more"><span class="m-open">Уся назва ▾</span><span class="m-close">Згорнути ▴</span></span></summary></details>`
    : `<h1>${hl(t.title)}</h1>`}
<div class="c-ids"><span class="c-id">${esc(t.tenderID)}</span> <a class="c-ext" href="${esc(prozorroUrl(t.tenderID ?? ''))}" target="_blank" rel="noopener noreferrer">Prozorro ↗</a></div>
${pe.name ? `<p class="c-buyer"><span class="c-lab">Замовник</span> ${esc(pe.name)}${pe.identifier?.id ? ` <span class="c-edr">ЄДРПОУ ${esc(pe.identifier.id)}</span>` : ''}${pe.address?.locality ? ` <span class="c-edr">${esc(pe.address.locality)}</span>` : ''}</p>` : ''}
</header>
<div class="c-facts">${facts.join('')}</div>
${strip}${docJump}`;
}

/** Назва файла: «UA-…_коротка-назва.ext» (PLAN.md 7.5). */
export function fileName(t, ext) {
  const words = String(t.title ?? '').replace(/[^\p{L}\p{N}\s-]+/gu, ' ').trim().split(/\s+/).filter(Boolean);
  let short = '';
  for (const w of words) { if ((short + '-' + w).length > 41) break; short = short ? `${short}-${w}` : w; }
  if (!short && words[0]) short = words[0].slice(0, 40);
  return `${t.tenderID ?? t.id ?? 'tender'}${short ? '_' + short : ''}.${ext}`;
}

/** Стилі картки (дизайн Г, Р-25): однакові на сайті й у збереженому файлі. На сайті беруть кольори й шрифти сайту
 * (зокрема темну тему), у файлі – запасні значення після коми: світла тема й системні шрифти. */
export const CARD_CSS = `
.card{--c-ink:var(--ink,#111110);--c-muted:var(--muted,#5b5b56);--c-hair:var(--hair,#e3e3dd);--c-bg:var(--bg,#fff);--c-on:#111110;
--c-panel:#f3f3ee;--c-yellow:#ffd23f;--c-green:#7ed957;--c-orange:#ff9f1c;--c-tomato:#ff5a36;--c-over:#d6d6d0;
--c-serif:var(--f-serif,Georgia,"Times New Roman",serif);--c-title:var(--f-title,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif);--c-mono:var(--f-num,ui-monospace,Menlo,monospace);
color:var(--c-ink);font:15px/1.45 var(--f-ui,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif)}
.card a{color:inherit;text-decoration-thickness:2px;text-decoration-color:var(--c-orange);text-underline-offset:.2em}
.card h1{font:600 2.1rem/1.15 var(--c-serif);letter-spacing:-.01em;margin:.5rem 0 .55rem;overflow-wrap:anywhere}
.card h1.c-long{font-size:1.3rem;line-height:1.3}
.c-tl{margin:.5rem 0 .55rem}.c-tl>summary{list-style:none;cursor:pointer}.c-tl>summary::-webkit-details-marker{display:none}.c-tl h1{margin:0 0 .25rem}
.c-tl:not([open]) h1{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:5;overflow:hidden}
.c-more{font:400 .82rem var(--c-mono);text-decoration:underline;text-decoration-color:var(--c-orange);text-decoration-thickness:2px;text-underline-offset:.2em}
.c-tl[open] .m-open,.c-tl:not([open]) .m-close{display:none}
.c-dsc{margin:0}.c-dsc:not([open]) .c-dtext{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:6;overflow:hidden}.c-dsc .c-more{display:inline-block;margin-top:.2rem}
.c-docjump{margin:.2rem 0 1.2rem}.c-docjump a{font-weight:600;text-decoration-color:var(--c-orange);text-decoration-thickness:2px;text-underline-offset:.2em}
.card h2{font:600 1.4rem/1.2 var(--c-serif);margin:0 0 .5rem;border-bottom:2px solid var(--c-ink);padding-bottom:.35rem}
.card h3{font-size:1rem;margin:0 0 .4rem;overflow-wrap:anywhere}
.c-kind{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem 1rem;font:400 .72rem var(--c-mono);text-transform:uppercase;letter-spacing:.06em;color:var(--c-muted)}
.c-k{display:inline-flex;align-items:center;gap:.4rem}.c-kl{text-transform:none;letter-spacing:0;font:400 .8rem var(--f-ui,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif);color:var(--c-muted)}
.c-status{background:var(--c-over);color:var(--c-on);border-radius:999px;padding:.15rem .65rem}
.c-status.st-active-tendering{background:var(--c-green)}.c-status.st-active-enquiries{background:var(--c-yellow)}
.c-ids{font:400 .95rem var(--c-mono)}
.c-buyer{margin:.5rem 0 0}.c-edr{color:var(--c-muted);font-size:.9rem;margin-left:.4rem;white-space:nowrap}
.c-lab{display:block;font:400 .68rem var(--c-mono);text-transform:uppercase;letter-spacing:.12em;color:var(--c-muted);margin-bottom:.15rem}
.c-buyer .c-lab{display:inline;margin-right:.4rem}
.c-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:.75rem;margin:1.4rem 0}
.c-fact{display:flex;flex-direction:column;gap:.1rem;min-width:0;border:2px solid var(--c-ink);border-radius:18px;padding:.85rem 1rem}
.c-val{font-weight:600;overflow-wrap:anywhere}.c-val.val-num{white-space:nowrap;overflow-wrap:normal}.c-unit{font-size:.8rem;color:var(--c-muted)}
.f-sum{background:var(--c-panel);border-color:var(--c-panel);color:var(--c-on)}.f-sum .c-lab,.f-sum .c-unit{color:#5b5b56}
.c-big{font:700 1.7rem/1.1 var(--c-title);letter-spacing:-.015em}
.c-dead{background:var(--c-over);border-color:var(--c-on);color:var(--c-on)}.c-dead .c-lab,.c-dead .c-unit{color:var(--c-on)}
.c-dead.b-far{background:var(--c-green)}.c-dead.b-week{background:var(--c-yellow)}.c-dead.b-near{background:var(--c-orange)}.c-dead.b-crit{background:var(--c-tomato)}
.c-num{display:block;font-size:.95rem;margin:.1rem 0 .3rem}.c-num b{font:700 2.2rem/1 var(--c-title);letter-spacing:-.02em}
.c-stages{list-style:none;display:flex;gap:.5rem;padding:0;margin:0 0 1.4rem;counter-reset:st}
.c-stages li{flex:1;min-width:0;display:flex;flex-direction:column;counter-increment:st;font-size:.86rem;color:var(--c-muted)}
.c-stages li::before{content:"";display:block;height:8px;border-radius:999px;background:var(--c-hair);margin-bottom:.5rem}
.c-stages li span::before{content:counter(st,decimal-leading-zero) " ";font:400 .72rem var(--c-mono)}
.c-stages small{font:.72rem var(--c-mono)}
.c-stages .done{color:var(--c-ink)}.c-stages .done::before{background:var(--c-ink)}
.c-stages .now{color:var(--c-ink);font-weight:600}.c-stages .now::before{background:var(--c-yellow)}
.c-stages .now.b-far::before{background:var(--c-green)}.c-stages .now.b-near::before{background:var(--c-orange)}.c-stages .now.b-crit::before{background:var(--c-tomato)}
.c-toc{display:flex;flex-wrap:wrap;gap:.4rem;margin:0 0 1.6rem}
.c-toc a{border:1.5px solid var(--c-hair);border-radius:999px;padding:.25rem .75rem;font-size:.88rem;text-decoration:none;white-space:nowrap}
.c-toc a:hover{border-color:var(--c-ink)}
.c-toc small{font:600 .68rem/1.4 var(--c-title);background:var(--c-ink);color:var(--c-bg);border-radius:999px;padding:0 .4rem;margin-left:.15rem}
.c-sec{margin-bottom:1.8rem;break-inside:auto}
.c-n{font:600 .72rem/1.4 var(--c-title);background:var(--c-ink);color:var(--c-bg);border-radius:999px;padding:.05rem .45rem;vertical-align:middle}
.c-kv{border-collapse:collapse;width:100%;table-layout:fixed}.c-kv th,.c-kv td{text-align:left;vertical-align:top;padding:.4rem .5rem .4rem 0;border-top:1px solid var(--c-hair)}
.c-kv tr:first-child th,.c-kv tr:first-child td{border-top:0}
.c-kv th{font:400 .7rem/1.9 var(--c-mono);text-transform:uppercase;letter-spacing:.06em;color:var(--c-muted);width:32%;overflow-wrap:anywhere}
.c-kv td{overflow-wrap:anywhere;white-space:pre-line}
.c-grid{border-collapse:collapse;width:100%;font-size:.92rem}.c-grid th,.c-grid td{border-bottom:1px solid var(--c-hair);padding:.45rem .5rem .45rem 0;text-align:left;vertical-align:top}
.c-grid th{font:400 .7rem var(--c-mono);text-transform:uppercase;letter-spacing:.06em;color:var(--c-muted);border-bottom:2px solid var(--c-ink)}
.c-grid td{overflow-wrap:break-word}
/* вузький екран: рядок таблиці – окремий блок із підписами (інакше таблиця ширша за екран і сторінка ковзає вбік) */
@media (max-width:600px){.c-grid thead{display:none}.c-grid,.c-grid tbody,.c-grid tr,.c-grid td{display:block;width:auto}
.c-grid tr{border-bottom:1px solid var(--c-hair);padding:.5rem 0}.c-grid td{border:0;padding:.12rem 0}.c-grid td:empty{display:none}
.c-grid td[data-l]::before{content:attr(data-l);display:inline-block;min-width:5.2rem;margin-right:.4rem;font:400 .68rem var(--c-mono);text-transform:uppercase;letter-spacing:.06em;color:var(--c-muted)}}
.c-common{border-left:4px solid var(--c-yellow);padding:.1rem 0 .1rem .8rem;margin:0 0 .8rem}.c-common .c-meta{margin:0 0 .2rem}
.c-item{border-top:1px solid var(--c-hair);padding:.8rem 0 .3rem}.c-sec h2+.c-item,.c-sec>.c-item:first-of-type{border-top:0}
.c-win{border-left:6px solid var(--c-green)!important;padding-left:.9rem!important}
.c-meta{color:var(--c-muted);font-size:.85rem}
.c-hash{display:none}.c-docs{margin:0;padding-left:1.2rem}.c-docs li{margin:.4rem 0;overflow-wrap:anywhere}
.c-crit{border-top:1px solid var(--c-hair);padding:.45rem 0}.c-crit summary{cursor:pointer}.c-crit ul{margin:.3rem 0;padding-left:1.2rem}
.c-sub,.c-rest{margin:.35rem 0}.c-sub summary,.c-rest summary{cursor:pointer;font-size:.88rem;font-weight:600}
.c-gen{margin:.2rem 0;padding-left:1.1rem;font-size:.9rem}dl.c-gen{display:grid;grid-template-columns:max-content 1fr;gap:.15rem .7rem;padding-left:0}
dl.c-gen dt{color:var(--c-muted)}dl.c-gen dd{margin:0;overflow-wrap:anywhere}
.card mark{background:linear-gradient(transparent 55%,#ffe066 55%);color:inherit}
.c-q{display:inline-grid;place-items:center;width:1.15rem;height:1.15rem;margin-left:.35rem;border:1.5px solid currentColor;border-radius:50%;font:600 .68rem/1 var(--c-title);text-decoration:none!important;letter-spacing:0;vertical-align:1px}
.c-ext{font:400 .82rem var(--c-mono);margin-left:.6rem;white-space:nowrap}
.c-help{border-top:1px solid var(--c-hair);padding:.45rem 0}.c-help summary{cursor:pointer;font-weight:600}.c-help p{margin:.4rem 0;max-width:46rem}
.c-foot{display:flex;flex-wrap:wrap;gap:.4rem 1.2rem;justify-content:space-between;color:var(--c-muted);font-size:.88rem;padding:.6rem 0 1rem;border-top:2px solid var(--c-ink)}
@media (max-width:719px){.card h1{font-size:1.6rem}.card h1.c-long{font-size:1.1rem}.c-facts{grid-template-columns:1fr 1fr;gap:.6rem}.f-sum,.c-dead{grid-column:span 2}.c-fact{border-radius:16px;padding:.75rem .85rem}
.c-stages{overflow-x:auto}.c-stages li{min-width:6rem}dl.c-gen{grid-template-columns:1fr}
.c-kv,.c-kv tbody,.c-kv tr,.c-kv th,.c-kv td{display:block;width:auto}.c-kv tr{border-top:1px solid var(--c-hair);padding:.45rem 0}.c-kv tr:first-child{border-top:0}.c-kv th,.c-kv td{border:0;padding:0}.c-kv th{line-height:1.6}
.c-toc{flex-wrap:nowrap;overflow-x:auto;padding-bottom:.3rem}}
@media print{#c-help,.c-q,.c-more,.c-hash,.c-docjump{display:none!important}.c-foot{break-before:avoid}.card{font-size:10.5pt}
.c-tl:not([open]) h1,.c-dsc:not([open]) .c-dtext{display:block;-webkit-line-clamp:none;overflow:visible}.card h1{font-size:18pt}.card h1.c-long{font-size:11pt;line-height:1.35}
.card h2{font-size:14pt;break-after:avoid}.card h3{break-after:avoid}.c-sec{margin-bottom:1rem}.c-item{padding:.4rem 0 .1rem;break-inside:avoid}
.c-kv th,.c-kv td{padding:.15rem .5rem .15rem 0}.c-kv th{line-height:1.5;width:30%}.c-facts{gap:.5rem;margin:1rem 0}.c-fact{padding:.55rem .7rem}.c-big{font-size:1.5rem}.card{--c-ink:#111110;--c-muted:#5b5b56;--c-hair:#d0d0ca;--c-bg:#fff;color:#111110}.c-toc{display:none}.c-fact,.c-stages li::before{-webkit-print-color-adjust:exact;print-color-adjust:exact}
details.c-crit,details.c-sub,details.c-rest{display:block}details>summary{list-style:none}.c-rest{display:none!important}.card a{color:inherit}}
`;

/** Самодостатній HTML-файл картки (відкривається без інтернету). */
export function cardDocument(card, t) {
  return `<!doctype html>
<html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(t.tenderID)} – ${esc(clip(card.title, 120))}</title>
<style>:root{color-scheme:light}body{margin:0;background:#fff;color:#111110}main{max-width:960px;margin:0 auto;padding:1.2rem}${CARD_CSS}</style>
</head><body><main>${card.html}<p class="c-meta" style="font:13px system-ui;color:#5b5b56">Збережено з Тендеролова (tenderolov.vn.ua). Тендеролов – незалежний сервіс: не державний і не пов’язаний з адміністратором Prozorro; перевіряйте умови на prozorro.gov.ua.</p></main></body></html>
`;
}
