// Сайт Тендеролова (крок 2.4; дизайн Г – Р-25, крок 2А.7): пошук, підписки з новими тендерами, обране, акаунт і налаштування добірки.
// Одна сторінка; розділ – у адресі після # (#/, #/subs, #/sub/<id>, #/saved, #/hidden, #/account, #/t/<id>, #/unsub/<токен>).
// Ідеї першої версії (2А.6): сховати тендер, «усі слова», вивантаження в Excel/CSV, календар,
// «що змінилося» в обраному, перелік документів з критеріїв, довідки, калькулятор участі, «Аналіз цін».
// Дані й вхід – web/cloud.js, критерії й формати – web/criteria.js (обидва з тестами).
// Тексти з Prozorro (назви, замовники) вставляються лише як текст, не як HTML.
import { SUPABASE_URL, SUPABASE_KEY } from './cloud-config.js?v=3d551a2c5132';
import { makeCloud, errorText, accountLabel } from './cloud.js?v=3d551a2c5132';
import * as C from './criteria.js?v=3d551a2c5132';
import { renderCard, cardDocument, fileName, CARD_CSS, isGoods, clip } from './card.js?v=3d551a2c5132';
import { snapOfCard, snapOfRow, changes, changedSaved, checklist, icsCalendar, calendarEvents, googleCalendarUrl, androidCalendarIntent, calcParticipation, CALC_FIELDS, frequentWords } from './tools.js?v=3d551a2c5132';
import { exportRows, toCsv, toXlsx, exportName, EXPORT_MAX } from './export.js?v=3d551a2c5132';
import { notice, PRICE_ANALYSIS_URL, helpKind } from './help.js?v=3d551a2c5132';
import { shareTargets, withUrl, cardShare, SHARE_TEXT, SITE_URL } from './share.js?v=3d551a2c5132';
import { legalNotice, LEGAL_VERSION, LEGAL_DATE } from './legal.js?v=3d551a2c5132';
import * as N from './native.js?v=3d551a2c5132';
import { cleanTitle, buyerName } from './names.js?v=3d551a2c5132';

const PAGE = 30;
const SORTS = [['date', 'нові'], ['deadline', 'з ближчим строком'], ['value', 'дорожчі']];
const main = document.getElementById('main');

const S = {
  methods: {},
  dk: null, dkByCode: new Map(), dkByPrefix: new Map(), dkFull: new Map(), dkPromise: null,
  saved: new Set(),       // tender_id (id картки) в обраному
  subs: null,             // підписки (null – ще не завантажено)
  fresh: new Map(),       // id підписки -> скільки нових з останнього перегляду
  changed: new Set(),     // id обраних тендерів, змінених у Prozorro після останнього перегляду картки
  draft: loadLocal('draft') ?? C.emptyCriteria(), // критерії форми пошуку
  editing: null,          // підписка, умови якої змінюють у формі пошуку
  sort: 'date',
  words: [],             // ключові слова останнього пошуку – підсвітити в картці
  codes: null,           // назви кодів Prozorro для картки (web/data/codes.json)
  hiddenIds: new Set(),   // id карток, які користувач сховав
  notify: null,           // Android-застосунок: стан нагадувань про строки {want, allowed, canAsk} (null – ще невідомо)
  watch: null,            // Android-застосунок: стан сповіщень про нові тендери за підписками (Пр-6), як notify
};
let cloud;

// --- дрібниці --------------------------------------------------------------------------------------------
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  const later = {};
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked') later[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false && c !== '') el.append(c instanceof Node ? c : String(c));
  Object.assign(el, later);
  return el;
}
/** Значок SVG з набору ICONS (лише наші сталі рядки, не дані з Prozorro). */
const ICONS = {
  star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  out: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  hide: '<path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 8.5 4.2 9.5 6-.5.9-1.6 2.5-3.3 3.8M6.6 7.6C4.6 8.9 3.1 10.8 2.5 12c1 1.8 4.5 6 9.5 6 1.5 0 2.9-.4 4.1-1M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  down: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  share: '<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.2 10.8l7.6-4.1M8.2 13.2l7.6 4.1"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
};
function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  return t.content.firstChild;
}
function debounce(f, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; }
function loadLocal(k) { try { return JSON.parse(localStorage.getItem('tenderolov.' + k)); } catch { return null; } }
function saveLocal(k, v) { try { localStorage.setItem('tenderolov.' + k, JSON.stringify(v)); } catch { /* приватний режим */ } }
const num = (n) => new Intl.NumberFormat('uk-UA').format(n);
const after = (a, b) => (a && b ? Date.parse(a) > Date.parse(b) : false);

let toastTimer;
function toast(msg, { err = false, ms = 3500 } = {}) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = 'toast' + (err ? ' err' : '');
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}
const fail = (e) => toast(errorText(e), { err: true, ms: 7000 });

function highlight(text, words) {
  const s = String(text ?? '');
  const out = [];
  let at = 0;
  for (const [a, b] of C.highlightRanges(s, words)) { out.push(s.slice(at, a), h('mark', null, s.slice(a, b))); at = b; }
  out.push(s.slice(at));
  return out;
}

// --- довідники -------------------------------------------------------------------------------------------
function loadDk() {
  S.dkPromise ??= fetch('data/dk021.json?v=3d551a2c5132').then((r) => r.json()).then((list) => {
    S.dk = list;
    for (const [code, name] of list) {
      S.dkByCode.set(code, name);
      const p = C.cpvPrefix(code);
      if (!S.dkByPrefix.has(p)) { S.dkByPrefix.set(p, name); S.dkFull.set(p, code); }
    }
    return list;
  }).catch((e) => { S.dkPromise = null; throw e; });
  return S.dkPromise;
}
/** Назви кодів Prozorro (статуси, види документів…) – web/data/codes.json, 7,6 КБ. */
const loadCodes = () => fetch('data/codes.json?v=3d551a2c5132').then((r) => r.json()).catch(() => ({}));
const cpvName = (prefix) => S.dkByPrefix.get(prefix) ?? '';
/** Повний код ДК 021 за префіксом фільтра (0913 → 09130000-9); довідник ще не прийшов – префікс. */
const cpvFull = (prefix) => S.dkFull.get(prefix) ?? prefix;

/** Коротко про умови підписки – для списку підписок. */
function summary(c) {
  const p = [];
  if (c.keywords?.length) p.push(c.keywords.join(c.keywords_all ? ' + ' : ', ') + (c.keywords_all && c.keywords.length > 1 ? ' (усі)' : ''));
  if (c.cpv?.length) p.push('ДК 021: ' + c.cpv.join(', '));
  if (c.regions?.length) p.push(c.regions.join(', '));
  if (c.method_types?.length) p.push(c.method_types.map((m) => C.methodName(S.methods, m)).join(', '));
  const lo = c.value_min != null ? Number(c.value_min) : null;
  const hi = c.value_max != null ? Number(c.value_max) : null;
  if (lo != null || hi != null) p.push([lo != null && `від ${num(lo)}`, hi != null && `до ${num(hi)}`].filter(Boolean).join(' ') + ' грн');
  if (c.buyers_include?.length) p.push(`замовники: ${c.buyers_include.length}`);
  if (c.minus_words?.length) p.push('крім: ' + c.minus_words.join(', '));
  if (c.buyers_exclude?.length) p.push(`без замовників: ${c.buyers_exclude.length}`);
  if (c.only_open === false) p.push('разом із завершеними');
  return p.join(' · ');
}

// --- дані користувача ----------------------------------------------------------------------------------------
async function getSubs() {
  if (!S.subs) { S.subs = await cloud.listSubscriptions(); sendWatch(); }
  // є підписки – рядок «Збережіть пошук як підписку…» (Пр-3) більше не потрібен
  if (S.subs.length) { saveLocal('hasSubs', true); document.querySelector('.value-line')?.remove(); }
  return S.subs;
}
async function refreshSaved() {
  // обране й сховані – паралельно: на мобільній мережі кожен запит до бази – це ще й preflight
  const [rows, hidden] = await Promise.all([
    cloud.listSaved().catch(() => null), // помилку покажемо в розділі
    cloud.listHidden().catch(() => null)]); // без лічильника схованих
  if (rows) S.saved = new Set(rows.map((r) => r.tender_id));
  if (hidden) S.hiddenIds = new Set(hidden.map((r) => r.tender_id));
  if (rows) refreshChanged(rows); // не чекаємо: лічильник – не головне
}
/** Скільки обраних тендерів змінилося з останнього перегляду картки – для лічильника на вкладці «Обране». */
async function refreshChanged(rows) {
  const live = await liveRows(rows.map((r) => r.tender_id));
  S.changed = changedSaved(rows, live);
  updateBadge();
  syncDeadlines(live);
}
/** Скільки нових тендерів у кожній підписці – для лічильника на вкладці «Підписки». */
async function refreshFresh() {
  try {
    const subs = await getSubs();
    await Promise.all(subs.map(async (s) => {
      if (!s.last_viewed_at) { S.fresh.delete(s.id); return; }
      const r = await cloud.search(C.toQuery(C.fromSubscription(s), { since: s.last_viewed_at }), { limit: 1 });
      S.fresh.set(s.id, r.total);
    }));
  } catch { /* лічильник – не головне */ }
  updateBadge();
}
/** Лічильники на вкладках: «Підписки» – нові тендери, «Обране» – тендери зі змінами. */
function updateBadge() {
  const put = (tab, n, label) => {
    const el = document.querySelector(`.tabs [data-tab="${tab}"] .count`);
    el.hidden = !n;
    el.textContent = n > 99 ? '99+' : String(n);
    el.setAttribute('aria-label', label);
    el.title = label;
  };
  const fresh = freshCount();
  put('subs', fresh, `${fresh} нових`);
  const changed = changedCount();
  put('saved', changed, `${changed} зі змінами`);
  pushState();
}
const freshCount = () => [...S.fresh.values()].reduce((a, b) => a + b, 0);
const changedCount = () => [...S.changed].filter((id) => S.saved.has(id)).length;
let accountTab = null; // підпис вкладки акаунта для рідної нижньої панелі: {text, title, signed}; null – ще не підписано
function updateAccountTab() {
  const { text, title } = accountLabel(cloud.me());
  const signed = !!cloud.me() && !cloud.me().isGuest;
  document.querySelector('.acc-label').textContent = text;
  const tab = document.querySelector('[data-tab="account"]');
  tab.title = title;
  tab.classList.toggle('signed', signed);
  accountTab = { text, title, signed };
  pushState();
}

// --- рядок тендера і список результатів ------------------------------------------------------------------
/** Зірочка «в обране». snap() – знімок для «що змінилося»; confirmRemove() – чи можна прибрати (галочки, калькулятор). */
function starButton(t, { label = false, snap = null, confirmRemove = null } = {}) {
  const btn = h('button', { class: 'star', type: 'button' }, icon('star'));
  const text = label ? h('span') : null;
  if (text) btn.append(text);
  const set = (on) => {
    if (text) text.textContent = on ? 'В обраному' : 'В обране';
    btn.setAttribute('aria-pressed', String(on));
    btn.title = on ? 'Прибрати з обраного' : 'Додати в обране';
    btn.setAttribute('aria-label', btn.title);
  };
  set(S.saved.has(t.id));
  btn.sync = () => set(S.saved.has(t.id));
  btn.addEventListener('click', async () => {
    const on = !S.saved.has(t.id);
    if (!on && confirmRemove && !confirmRemove()) return;
    btn.disabled = true;
    try {
      if (on) await cloud.addSaved(t, snap?.() ?? null); else await cloud.removeSaved(t.id);
      if (on) S.saved.add(t.id); else S.saved.delete(t.id);
      S.changed.delete(t.id);
      updateBadge();
      set(on);
      laterDeadlines();
      toast(on ? 'Додано в обране' : 'Прибрано з обраного');
    } catch (e) { fail(e); } finally { btn.disabled = false; }
  });
  return btn;
}

/**
 * Увесь рядок (картка результату) відкриває тендер, а не лише назва. Кнопки, посилання й поля працюють як завжди;
 * якщо в рядку виділили текст (щоб скопіювати) – не переходимо. Посилання на назві лишається – для клавіатури й нової вкладки.
 */
function rowOpens(el, href, before) {
  el.classList.add('clickable');
  el.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.target.closest('a, button, input, textarea, select, label, details, summary')) return;
    if (String(window.getSelection?.() ?? '').trim()) return;
    before?.();
    location.hash = href;
  });
  return el;
}

function tenderRow(t, { words = [], isNew = false, showHidden = false, onHidden = null } = {}) {
  const dl = C.deadline(t.tender_end);
  const sum = C.moneyParts(t.value_amount, t.value_currency, t.value_vat_included);
  const cpv = (t.cpv ?? [])[0];
  const cpvName40 = (n) => (n && n.length > 40 ? n.slice(0, 39).trimEnd() + '…' : n);
  const cpvText = cpv ? `${cpv}${S.dkByCode.get(cpv) ? ' ' + cpvName40(S.dkByCode.get(cpv)) : ''}` : '';
  const foot = [t.tender_id, cpvText,
    // дата створення в Prozorro (за нею ж сортування «нові»); first_active_at – це коли тендер побачила наша база:
    // для 6 784 з 17 248 відкритих (13.12.2026) – 05.12, день першого завантаження, а не оголошення
    t.date_created || t.first_active_at ? 'оголошено ' + C.formatKyiv(t.date_created ?? t.first_active_at, { time: false }) : ''].filter(Boolean).join(' · ');
  const status = S.codes?.tenderStatus?.[t.status] ?? t.status;
  // Пр-7: без «ДК 021:2015 … код» на початку назви (крім пошуку за кодом – тоді видно, де він), замовник – звичайним регістром.
  const title = words.some((w) => /\d{8}/.test(w)) ? t.title : cleanTitle(t.title);
  return rowOpens(h('li', { class: `row b-${dl?.band ?? 'none'}` + (isNew ? ' new' : '') + (S.hiddenIds.has(t.id) ? ' is-hidden' : '') },
    h('div', { class: 'r-dead' },
      dl ? [h('span', { class: 'r-left' }, dl.num && h('b', null, dl.num), dl.num ? ' ' : '', dl.unit),
        h('span', { class: 'r-date' }, dl.lastDay ? `до ${dl.lastDay} включно` : `до ${dl.short}`)]
        : h('span', { class: 'r-left' }, 'строку подання немає')),
    h('div', { class: 'r-main' },
      h('div', { class: 'r-meta' },
        status && h('span', { class: 'r-status st-' + String(t.status).replace(/\./g, '-') }, status),
        h('span', null, C.methodName(S.methods, t.method_type)),
        isNew && h('span', { class: 'r-new' }, 'нове'),
        h('span', { class: 'r-hid' }, 'сховано')),
      // однакові назви в різних замовників («Електрична енергія…») – різні посилання: у назві для читачів екрана – і замовник
      // (PageSpeed Insights 19.12.2026, «У однакових посилань одне призначення»); видимий текст – на початку назви
      h('a', { class: 'r-title', href: `#/t/${t.id}`, 'aria-label': [title, buyerName(t.buyer_name)].filter(Boolean).join(' – '),
        onclick: () => { S.words = words; } }, highlight(title, words)),
      h('div', { class: 'r-buyer' }, h('span', null, buyerName(t.buyer_name)), t.buyer_region && h('span', { class: 'r-region' }, t.buyer_region)),
      h('div', { class: 'r-id' }, foot, ' · ', h('a', { href: C.prozorroUrl(t.tender_id), target: '_blank', rel: 'noopener',
        'aria-label': `на Prozorro – ${t.tender_id}` }, 'на Prozorro ↗'))),
    h('div', { class: 'r-sum' }, sum
      ? [h('span', { class: 'r-amount' }, sum.amount), h('span', { class: 'r-cur' }, sum.unit)]
      : h('span', { class: 'r-none' }, 'вартість не вказана')),
    h('div', { class: 'r-act' }, starButton(t, { snap: () => snapOfRow(t) }), hideButton(t, { showHidden, onHidden }))),
  `#/t/${t.id}`, () => { S.words = words; });
}

/** «Сховати – не цікаво» (ідея 1). Звичайно рядок згортається до «Сховано · Повернути»; коли сховані показано
 * (showHidden) – рядок лишається, позначений червоним, а кнопка повертає. onHidden(+1|-1) – для лічильника над списком. */
function hideButton(t, { showHidden = false, onHidden = null } = {}) {
  const btn = h('button', { class: 'star hide-btn', type: 'button' }, icon('hide'));
  const set = () => {
    const on = S.hiddenIds.has(t.id);
    btn.title = on ? 'Сховано – повернути в пошук' : 'Сховати – не цікаво';
    btn.setAttribute('aria-label', btn.title);
    btn.setAttribute('aria-pressed', String(on));
  };
  set();
  btn.addEventListener('click', async () => {
    const li = btn.closest('li');
    btn.disabled = true;
    try {
      if (S.hiddenIds.has(t.id)) {
        await cloud.unhide(t.id);
        S.hiddenIds.delete(t.id); onHidden?.(-1);
        li.classList.remove('is-hidden'); set();
        toast('Повернуто: тендер знову видно в пошуку.');
        return;
      }
      await cloud.hide(t);
      S.hiddenIds.add(t.id); onHidden?.(1); set();
      if (!loadLocal('hideHint')) {
        saveLocal('hideHint', 1);
        toast('Сховано – тендер більше не з’явиться в пошуку й листах. Повернути можна тут або в «Обране» → «Сховані».', { ms: 8000 });
      }
      if (showHidden) { li.classList.add('is-hidden'); return; }
      const kids = [...li.childNodes];
      const cls = li.className;
      li.className = 'row-hidden';
      li.replaceChildren(h('span', null, 'Сховано: ', h('b', null, t.title)), h('button', { class: 'btn link', type: 'button', onclick: async () => {
        try { await cloud.unhide(t.id); S.hiddenIds.delete(t.id); onHidden?.(-1); set(); li.className = cls; li.replaceChildren(...kids); } catch (err) { fail(err); }
      } }, 'Повернути'));
    } catch (err) { fail(err); } finally { btn.disabled = false; }
  });
  return btn;
}

/** Вивантажити всі результати (до EXPORT_MAX) у файл: kind – xlsx або csv (ідея 3). */
async function exportResults(criteria, name, kind, btn) {
  btn.disabled = true;
  toast('Готую файл…', { ms: 30_000 });
  try {
    const items = [];
    for (let offset = 0; offset < EXPORT_MAX; offset += 100) {
      const r = await cloud.search(criteria, { sort: S.sort, limit: 100, offset });
      items.push(...r.items);
      if (offset + 100 >= r.total || !r.items.length) break;
    }
    const rows = exportRows(items, { methods: S.methods, codes: S.codes ?? {}, site: N.siteUrl() });
    if (kind === 'csv') download(exportName(name, 'csv'), toCsv(rows), 'text/csv;charset=utf-8');
    else download(exportName(name, 'xlsx'), toXlsx(rows), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    toast(items.length >= EXPORT_MAX ? `Вивантажено перші ${num(EXPORT_MAX)} – звузьте умови, щоб отримати всі.`
      : `Вивантажено ${num(items.length)} ${C.plural(items.length, 'тендер', 'тендери', 'тендерів')}.`, { ms: 5000 });
  } catch (e) { fail(e); } finally { btn.disabled = false; }
}
function exportMenu(getCriteria, name) {
  const menu = h('details', { class: 'menu' }, h('summary', { class: 'btn' }, icon('down'), 'Вивантажити'));
  const item = (kind, label, hint) => h('button', { type: 'button', onclick: (e) => { menu.open = false; exportResults(getCriteria(), name, kind, e.currentTarget); } },
    label, h('small', null, hint));
  menu.append(h('div', { class: 'menu-list' }, item('xlsx', 'Excel (.xlsx)', 'з посиланнями, фільтрами'), item('csv', 'CSV', 'для Google Таблиць і обліку')));
  return menu;
}

function totalHead(el, n, open, hiddenLine = null) {
  el.replaceChildren(h('strong', { class: 'r-count' }, num(n)), ' ', h('span', { class: 'r-what' }, C.plural(n, 'тендер', 'тендери', 'тендерів')),
    h('span', { class: 'r-sub' }, open ? 'де ще можна подати пропозицію' : 'разом із завершеними'), hiddenLine);
}

/** Результати пошуку зі сортуванням і «Показати ще». newSince – позначити нові після цієї дати. */
function resultList({ criteria: base, words = [], newSince = null, onLoaded = null, onTotal = null, onReady = null, name = 'poshuk', empty = null }) {
  const total = h('p', { class: 'total', 'aria-live': 'polite' }, 'Шукаю…');
  // сховані: під кількістю – «сховано N · показати»; показані – позначені червоним серед результатів
  let showHidden = false;
  let criteria = base;
  let hiddenN = 0;
  const hiddenLine = h('span', { class: 'r-hidden-line' });
  const drawHidden = () => {
    hiddenLine.replaceChildren();
    if (hiddenN <= 0 && !showHidden) return;
    hiddenLine.append(showHidden ? `серед них сховано: ${num(hiddenN)} · ` : `ще сховано: ${num(hiddenN)} · `,
      h('button', { class: 'btn link', type: 'button', onclick: () => {
        showHidden = !showHidden;
        criteria = showHidden ? { ...base, show_hidden: true } : base;
        seq++; offset = 0; total.textContent = 'Шукаю…'; page();
      } }, showHidden ? 'не показувати' : 'показати'));
  };
  const onHidden = (d) => { hiddenN = Math.max(0, hiddenN + d); drawHidden(); };
  async function countHidden(shown) {
    if (!S.hiddenIds.size) { hiddenN = 0; return; }
    try {
      const all = showHidden ? shown : (await cloud.search({ ...base, show_hidden: true }, { limit: 1 })).total;
      const visible = showHidden ? (await cloud.search(base, { limit: 1 })).total : shown;
      hiddenN = all - visible;
    } catch { hiddenN = 0; }
  }
  const sortSel = h('select', null, SORTS.map(([v, l]) => h('option', { value: v }, l)));
  sortSel.value = S.sort;
  // поки перша сторінка не прийшла – список займає місце (інакше підвал і розмітка стрибають, CLS)
  const list = h('ol', { class: 'rows wait' });
  const more = h('button', { class: 'btn more-btn', type: 'button', hidden: true }, 'Показати ще');
  let offset = 0;
  let seq = 0;
  async function page() {
    const my = seq;
    more.disabled = true;
    try {
      const r = await cloud.search(criteria, { sort: S.sort, limit: PAGE, offset });
      if (my !== seq) return;
      if (offset === 0) {
        await countHidden(r.total);
        if (my !== seq) return;
        drawHidden();
        totalHead(total, r.total, criteria.only_open !== false, hiddenLine);
        onTotal?.(r.total);
        list.replaceChildren();
        list.classList.remove('wait');
        onLoaded?.(r);
      }
      if (!r.total) list.append(h('li', { class: empty ? 'empty empty-rich' : 'empty' }, empty ? empty() : 'Нічого не знайдено. Спробуйте інше слово або менше умов.'));
      list.append(...r.items.map((t) => tenderRow(t, { words, isNew: after(t.first_active_at, newSince), showHidden, onHidden })));
      offset += r.items.length;
      more.hidden = offset >= r.total || !r.items.length;
      if (offset === r.items.length) { onReady?.(); onReady = null; }
    } catch (e) {
      if (my !== seq) return;
      total.textContent = 'Не вдалося знайти';
      onReady?.(); onReady = null;
      fail(e);
    } finally { more.disabled = false; }
  }
  sortSel.addEventListener('change', () => { S.sort = sortSel.value; seq++; offset = 0; total.textContent = 'Шукаю…'; page(); });
  more.addEventListener('click', page);
  page();
  return h('section', { class: 'results', 'aria-label': 'Результати' },
    h('div', { class: 'res-head' }, total, h('div', { class: 'res-tools' }, h('label', { class: 'r-sort' }, 'Спершу ', sortSel), exportMenu(() => criteria, name))), list, more);
}

// --- форма критеріїв ---------------------------------------------------------------------------------------
function field(label, control, hint, id) {
  if (id) control.id = id;
  return h('div', { class: 'field' }, h('label', id ? { for: id } : null, label), control, hint && h('div', { class: 'hint' }, hint));
}

function wordsInput(c, key, onChange, placeholder) {
  const input = h('input', { type: 'text', value: C.joinWords(c[key]), placeholder, autocomplete: 'off', spellcheck: 'false' });
  input.addEventListener('input', () => { c[key] = C.parseWords(input.value); onChange(); });
  input.addEventListener('change', () => { input.value = C.joinWords(c[key]); });
  return input;
}

function listInput(c, key, parse, onChange, placeholder) {
  const input = h('input', { type: 'text', inputmode: 'numeric', value: (c[key] ?? []).join(', '), placeholder, autocomplete: 'off' });
  input.addEventListener('input', () => { c[key] = parse(input.value); onChange(); });
  input.addEventListener('change', () => { input.value = c[key].join(', '); });
  return input;
}

function amountInput(c, key, onChange, placeholder) {
  const input = h('input', { type: 'text', inputmode: 'decimal', value: c[key] != null ? num(c[key]) : '', placeholder, autocomplete: 'off' });
  input.addEventListener('input', () => { c[key] = C.parseAmount(input.value); onChange(); });
  return input;
}

function cpvPicker(c, onChange) {
  const chips = h('div', { class: 'chips' });
  const input = h('input', { type: 'search', placeholder: 'код або назва: 0913, дизельне паливо', autocomplete: 'off', id: 'f-cpv' });
  const list = h('ul', { class: 'suggest', hidden: true });
  const draw = () => chips.replaceChildren(...c.cpv.map((code) => h('span', { class: 'chip' },
    h('span', { title: `${cpvFull(code)}${cpvName(code) ? ' ' + cpvName(code) : ''} – разом із вкладеними кодами` }, cpvFull(code), cpvName(code) && ` – ${cpvName(code)}`),
    h('button', { type: 'button', 'aria-label': `Прибрати код ${code}`, onclick: () => { c.cpv = c.cpv.filter((x) => x !== code); draw(); onChange(); } }, '×'))));
  const add = (code) => {
    if (!c.cpv.includes(code)) {
      if (c.cpv.length >= C.LIMITS.cpv) { toast(`Не більше ${C.LIMITS.cpv} кодів.`, { err: true }); return; }
      c.cpv = [...c.cpv, code];
    }
    input.value = '';
    list.hidden = true;
    draw();
    onChange();
    input.focus();
  };
  const suggest = debounce(async () => {
    let dk;
    try { dk = await loadDk(); } catch (e) { fail(e); return; }
    const found = C.searchCpv(dk, input.value, 40);
    list.replaceChildren(...found.map(([code, name]) => h('li', null,
      h('button', { type: 'button', onclick: () => add(C.cpvPrefix(code)) }, h('code', null, code), name))));
    list.hidden = !found.length;
    cur = -1;
  }, 150);
  input.addEventListener('input', suggest);
  input.addEventListener('focus', () => loadDk().catch(() => {}));
  // стрілки ↑↓ – вибір у підказках, Enter – додати вибраний (без вибору – перший), Esc – закрити
  const opts = () => [...list.querySelectorAll('button')];
  const mark = (i) => opts().forEach((b, j) => b.classList.toggle('on', j === i));
  let cur = -1;
  input.addEventListener('input', () => { cur = -1; });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { list.hidden = true; cur = -1; return; }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !list.hidden) {
      e.preventDefault();
      const n = opts().length;
      if (!n) return;
      cur = e.key === 'ArrowDown' ? (cur + 1) % n : (cur <= 0 ? n - 1 : cur - 1);
      mark(cur);
      opts()[cur].scrollIntoView({ block: 'nearest' });
      return;
    }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (cur >= 0 && !list.hidden) { opts()[cur]?.click(); cur = -1; return; }
    if (/^[\d\s,;-]+$/.test(input.value)) C.parseCpv(input.value).forEach(add);
    else list.querySelector('button')?.click();
  });
  draw();
  loadDk().then(draw).catch(() => {});
  return h('div', { class: 'field' },
    h('label', { for: 'f-cpv' }, 'Коди ДК 021 (CPV)'), chips, input, list,
    h('div', { class: 'hint' }, 'Код охоплює і всі вкладені: «0913» – уся група «Нафта і дистиляти».'));
}

function checkList(label, all, chosen, onToggle, emptyText) {
  const sum = h('summary');
  const drawSum = () => { sum.textContent = chosen().length ? chosen().map((v) => all.find((a) => a.id === v)?.name ?? v).join(', ') : emptyText; };
  const items = all.map((a) => h('label', { class: 'check' },
    h('input', { type: 'checkbox', checked: chosen().includes(a.id), onchange: (e) => { onToggle(a.id, e.target.checked); drawSum(); } }), a.name));
  drawSum();
  return h('div', { class: 'field' }, h('span', { class: 'label' }, label), h('details', { class: 'pick' }, sum, h('div', { class: 'pick-list' }, items)));
}

/** Умови, крім ключових слів, – фішками під полем пошуку (щоб на телефоні не займати екран самими фільтрами, 2А.3). */
function condChips(c) {
  const out = [];
  if (c.keywords_all && c.keywords.length > 1) out.push('усі слова');
  if (c.cpv.length) out.push('ДК 021: ' + (c.cpv.length > 3 ? `${c.cpv.slice(0, 3).join(', ')} і ще ${c.cpv.length - 3}` : c.cpv.join(', ')));
  out.push(!c.regions.length ? 'уся Україна' : c.regions.length > 2 ? `${c.regions.length} регіонів` : c.regions.join(', '));
  const lo = c.value_min, hi = c.value_max;
  out.push(lo == null && hi == null ? 'будь-яка сума' : [lo != null && `від ${num(lo)}`, hi != null && `до ${num(hi)}`].filter(Boolean).join(' ') + ' грн');
  if (c.method_types.length) out.push(`видів процедури: ${c.method_types.length}`);
  if (c.minus_words.length) out.push('крім: ' + c.minus_words.join(', '));
  if (c.buyers_include.length) out.push(`замовники: ${c.buyers_include.length}`);
  if (c.buyers_exclude.length) out.push(`без замовників: ${c.buyers_exclude.length}`);
  out.push(c.only_open === false ? 'разом із завершеними' : 'лише відкриті');
  return out;
}

/** Умови пошуку без ключових слів: ДК 021, регіони, сума; рідше потрібні – у «Ще умови». */
function criteriaForm(c, onChange) {
  const toggle = (key) => (id, on) => {
    c[key] = on ? [...new Set([...c[key], id])] : c[key].filter((x) => x !== id);
    onChange();
  };
  const advancedSet = c.minus_words.length || c.method_types.length || c.buyers_include.length || c.buyers_exclude.length || c.only_open === false;
  const openOnly = h('input', { type: 'checkbox', checked: c.only_open !== false });
  openOnly.addEventListener('change', () => { c.only_open = openOnly.checked; onChange(); });
  return h('div', { class: 'q-cond-body' },
    cpvPicker(c, onChange),
    checkList('Регіон замовника або поставки', C.REGIONS.map((r) => ({ id: r, name: r })), () => c.regions, toggle('regions'), 'Уся Україна'),
    h('div', { class: 'row2' },
      field('Вартість від, грн', amountInput(c, 'value_min', onChange, 'напр. 100 тис.'), null, 'f-vmin'),
      field('до, грн', amountInput(c, 'value_max', onChange, 'напр. 1,5 млн'), null, 'f-vmax')),
    h('p', { class: 'hint', style: 'margin-top:-.5rem' }, 'Очікувана вартість, як її вказав замовник (з ПДВ чи без). Тендери в іноземній валюті цей фільтр не відсіює.'),
    h('details', { class: 'more', open: !!advancedSet },
      h('summary', null, 'Ще умови'),
      h('div', { style: 'margin-top:.8rem' },
        field('Мінус-слова', wordsInput(c, 'minus_words', onChange, 'оренда, послуги з ремонту'),
          'Тендер з будь-яким із цих слів не показувати.', 'f-minus'),
        checkList('Вид процедури', C.selectableMethods(S.methods), () => c.method_types, toggle('method_types'), 'Усі види'),
        h('div', { class: 'row2' },
          field('Лише ці замовники', listInput(c, 'buyers_include', C.parseEdrpou, onChange, 'ЄДРПОУ через кому'), null, 'f-bin'),
          field('Крім цих замовників', listInput(c, 'buyers_exclude', C.parseEdrpou, onChange, 'ЄДРПОУ через кому'), null, 'f-bex')),
        h('label', { class: 'check' }, openOnly, 'Лише ті, де ще можна подати пропозицію'))));
}

// --- розділ «Пошук» -----------------------------------------------------------------------------------------
function searchView() {
  const ed = S.editing;
  const c = S.draft;
  const results = h('div', { id: 'results' });
  const jump = h('a', { class: 'jump', href: '#results', onclick: (e) => { e.preventDefault(); results.scrollIntoView({ behavior: 'smooth' }); } });
  const errors = h('ul', { class: 'errors' });
  const nameInput = h('input', { type: 'text', maxlength: C.LIMITS.name, value: ed?.name ?? '', placeholder: 'Наприклад: Паливо по Київщині', id: 'f-name' });
  const nameBox = h('div', { class: 'field', hidden: !ed }, h('label', { for: 'f-name' }, 'Назва підписки'), nameInput);
  const saveBtn = h('button', { class: 'btn primary', type: 'button' }, ed ? 'Зберегти зміни' : 'Зберегти як підписку');
  // Пр-4: гість вказує пошту для щоденного листа тут же, під назвою підписки, і вводить код з листа, не йдучи в «Увійти»
  const guest = !ed && !!cloud.me()?.isGuest;
  const mailInput = h('input', { type: 'email', id: 'f-sub-email', autocomplete: 'email', placeholder: 'name@example.com', value: cloud.pendingEmail() ?? '' });
  const mailBox = guest ? h('div', { class: 'field mail-box', hidden: true },
    h('label', { for: 'f-sub-email' }, 'Пошта для щоденного листа'), mailInput,
    h('div', { class: 'hint' }, 'Нові тендери за підпискою – одним листом щодня, коли вони є. Можна не вказувати: підписка працюватиме на сайті. Вказуючи пошту, ви приймаєте ',
      h('a', { href: 'terms.html' }, 'Умови користування'), ' і ', h('a', { href: 'privacy.html' }, 'Політику конфіденційності'), '.')) : null;
  /** Після збереження: код з листа – у тій самій формі. sent – відповідь cloud.requestCode. */
  const codeStep = (saved, sent) => {
    const code = h('input', { type: 'text', id: 'f-sub-code', class: 'code-input', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 12, placeholder: '••••••••' });
    const ok = h('button', { class: 'btn primary', type: 'button' }, 'Підтвердити');
    ok.addEventListener('click', async () => {
      ok.disabled = true;
      try {
        await cloud.verifyCode(code.value);
        S.subs = null;
        S.fresh.clear();
        await refreshSaved();
        toast('Пошту підтверджено – нові тендери за підписками приходитимуть щодня.', { ms: 6000 });
        refreshFresh();
        // пошта вже мала акаунт: підписку перенесено туди з новим номером – тому до списку підписок
        location.hash = sent.mode === 'login' ? '#/subs' : `#/sub/${saved.id}`;
      } catch (e) { fail(e); ok.disabled = false; }
    });
    code.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ok.click(); } });
    nameBox.hidden = true;
    saveBtn.hidden = true;
    mailBox.replaceChildren(
      h('p', { class: 'mail-sent' }, h('b', null, 'Підписку збережено. '), 'Код надіслано на ', h('b', null, sent.sentTo), ' – лист може йти кілька хвилин, перевірте й «Спам».'),
      h('label', { for: 'f-sub-code' }, 'Код з листа'), code,
      h('div', { class: 'actions' }, ok,
        h('button', { class: 'btn', type: 'button', onclick: async () => {
          try { await cloud.requestCode(sent.sentTo); toast('Новий код надіслано.'); } catch (e) { fail(e); }
        } }, 'Надіслати ще раз'),
        h('button', { class: 'btn link', type: 'button', onclick: () => {
          toast('Код можна ввести пізніше в розділі «Увійти».', { ms: 6000 });
          location.hash = `#/sub/${saved.id}`;
        } }, 'Пізніше')));
    code.focus();
  };
  const chips = h('ul', { class: 'q-chips', 'aria-label': 'Умови пошуку' });
  const drawChips = () => chips.replaceChildren(...condChips(c).map((x) => h('li', { title: x }, x)));

  let updSeq = 0; // відповідь старішого пошуку не має переписати лічильник новішого
  const update = () => {
    const my = ++updSeq;
    drawChips();
    const errs = C.validate(c);
    errors.replaceChildren(...errs.map((e) => h('li', null, e)));
    if (!ed) saveLocal('draft', c);
    if (errs.length) { busy(false); return; }
    // попередній список лишається видно (приглушеним), доки не прийде перша сторінка нового – без порожнього екрана
    const old = [...results.children];
    const el = resultList({ criteria: C.toQuery(c), words: c.keywords, name: ed?.name ?? c.keywords[0]?.replace(/"/g, '') ?? 'poshuk', empty,
      onTotal: (n) => { if (my === updSeq) jump.textContent = `↓ ${num(n)} ${C.plural(n, 'тендер', 'тендери', 'тендерів')}`; },
      onReady: () => {
        if (my !== updSeq) { el.remove(); return; }
        for (const o of old) o.remove();
        el.hidden = false;
        busy(false);
      } });
    if (old.length) { el.hidden = true; busy(true); results.append(el); } else results.replaceChildren(el);
  };
  const busy = (on) => { results.classList.toggle('busy', on); if (on) results.setAttribute('aria-busy', 'true'); else results.removeAttribute('aria-busy'); };
  const later = debounce(update, 600);
  const changed = () => { drawChips(); if (results.firstElementChild) busy(true); later(); };

  saveBtn.addEventListener('click', async () => {
    if (nameBox.hidden) {
      nameBox.hidden = false;
      if (mailBox) mailBox.hidden = false;
      nameInput.value ||= c.keywords[0]?.replace(/"/g, '') ?? (c.cpv[0] ? cpvName(c.cpv[0]) : '') ?? '';
      saveBtn.textContent = 'Зберегти підписку';
      nameInput.focus();
      return;
    }
    const mail = mailBox ? mailInput.value.trim() : '';
    const errs = C.validate(c, { name: nameInput.value });
    if (mail && !C.isEmail(mail)) errs.push('Перевірте адресу пошти.');
    errors.replaceChildren(...errs.map((e) => h('li', null, e)));
    if (errs.length) return;
    saveBtn.disabled = true;
    try {
      const saved = await cloud.saveSubscription({ ...(ed ? { id: ed.id } : {}), ...c, name: nameInput.value.trim() });
      S.subs = null;
      S.editing = null;
      saveLocal('hasSubs', true);
      if (ed) S.draft = loadLocal('draft') ?? C.emptyCriteria();
      if (mail) {
        try { codeStep(saved, await cloud.requestCode(mail)); return; } catch (e) {
          toast(`Підписку збережено, але код не надіслано: ${errorText(e)} Спробуйте ще раз у розділі «Увійти».`, { err: true, ms: 9000 });
          location.hash = `#/sub/${saved.id}`;
          return;
        }
      }
      toast(guest
        ? 'Підписку збережено. Щоб отримувати нові тендери листом, підтвердіть пошту в розділі «Увійти».'
        : 'Підписку збережено.', { ms: 6000 });
      location.hash = `#/sub/${saved.id}`;
    } catch (e) { fail(e); } finally { saveBtn.disabled = false; }
  });

  // Пр-3: чим Тендеролов кращий за пошук на Prozorro – для нового відвідувача, доки немає підписки чи рядок не закрили
  const valueLine = !ed && !loadLocal('valueLine') && !loadLocal('hasSubs') ? h('p', { class: 'notice value-line' },
    h('span', null, 'Збережіть пошук як підписку – і нові тендери щодня приходитимуть на пошту. Безкоштовно.'),
    h('button', { class: 'x', type: 'button', title: 'Закрити', 'aria-label': 'Закрити', onclick: () => { saveLocal('valueLine', 'closed'); valueLine.remove(); } }, '×')) : null;
  const head = ed
    ? [h('a', { class: 'back', href: '#/subs' }, '← Підписки'), h('h1', null, `Умови підписки «${ed.name}»`)]
    : [h('h1', { class: 'sr' }, 'Пошук тендерів Prozorro'), valueLine];
  const extra = ed
    ? h('button', { class: 'btn', type: 'button', onclick: () => { S.editing = null; S.draft = loadLocal('draft') ?? C.emptyCriteria(); location.hash = '#/subs'; } }, 'Скасувати')
    : h('button', { class: 'btn link', type: 'button', onclick: () => { S.draft = C.emptyCriteria(); saveLocal('draft', S.draft); render(); } }, 'Очистити');

  const allBox = h('input', { type: 'checkbox', checked: !!c.keywords_all, onchange: (e) => { c.keywords_all = e.target.checked; changed(); } });
  const allWords = h('label', { class: 'check q-all' }, allBox, 'Мають бути всі слова чи фрази, перелічені через кому');
  const kw = wordsInput(c, 'keywords', changed, 'генератор, бензин');
  kw.id = 'f-kw';
  kw.className = 'q-words';
  kw.setAttribute('enterkeyhint', 'search');
  const mobile = () => !matchMedia('(min-width: 1000px)').matches;
  /** Шукати інші слова (приклад, підказка порожнього результату): поле, фішки й результати. */
  const searchFor = (words) => {
    c.keywords = words;
    kw.value = C.joinWords(words);
    if (examples) examples.hidden = words.length > 0;
    update();
    if (mobile()) results.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  // Пр-9: приклади запитів для нового відвідувача – доки поле порожнє
  const examples = !ed && !loadLocal('hasSubs') ? h('p', { class: 'q-examples', hidden: c.keywords.length > 0 }, 'Наприклад: ',
    ...C.EXAMPLES.flatMap((x, i) => [i ? ', ' : '', h('button', { class: 'btn link', type: 'button', onclick: () => searchFor([x]) }, x)])) : null;
  kw.addEventListener('input', () => { if (examples) examples.hidden = c.keywords.length > 0; });

  /** Пр-9: порожній результат – чому могло не знайтися і що змінити одним натиском. */
  const relaunch = () => { if (!ed) saveLocal('draft', c); render(); };
  const empty = () => {
    const tips = [];
    const id = C.tenderIdOf(c.keywords);
    if (id) {
      tips.push(h('li', null, `Тендера ${id} немає ${c.only_open !== false ? 'серед відкритих ' : ''}у Тендеролові: тут конкурентні закупівлі, де ще можна подати пропозицію або подання завершилося не більше ніж 14 днів тому. `,
        h('a', { href: C.prozorroUrl(id), target: '_blank', rel: 'noopener' }, 'Відкрити на Prozorro ↗')));
    }
    const ua = C.ukrainianHint(c.keywords);
    if (ua.length) {
      const fixed = c.keywords.map((k) => ua.find((s) => s.from === k)?.to ?? k);
      tips.push(h('li', null, 'Prozorro пише українською. ',
        h('button', { class: 'btn link', type: 'button', onclick: () => searchFor(fixed) }, `Шукати «${ua.map((s) => s.to.replace(/"/g, '')).join(', ')}»`)));
    }
    if (c.only_open !== false) {
      tips.push(h('li', null, 'Шукали лише ті, де ще можна подати пропозицію. ',
        h('button', { class: 'btn link', type: 'button', onclick: () => { c.only_open = false; relaunch(); } }, 'Шукати й серед завершених')));
    }
    if (c.keywords_all && c.keywords.length > 1) {
      tips.push(h('li', null, 'Зараз мають збігтися всі слова. ',
        h('button', { class: 'btn link', type: 'button', onclick: () => { c.keywords_all = false; relaunch(); } }, 'Досить будь-якого')));
    }
    // вузький код ДК – запропонувати ширший (на рівень вище: 091341 → 09134 → 0913 …)
    const narrow = c.cpv.filter((p) => p.length > 2);
    if (narrow.length) {
      const wider = [...new Set(c.cpv.map((p) => (p.length > 2 ? p.slice(0, -1) : p)))];
      tips.push(h('li', null, `Код ДК ${narrow.map(cpvFull).join(', ')} вузький. `,
        h('button', { class: 'btn link', type: 'button', onclick: () => { c.cpv = wider; relaunch(); } },
          `Шукати ширше: ${wider.map((p) => cpvFull(p) + (cpvName(p) ? ` – ${cpvName(p)}` : '')).join('; ')}`)));
    }
    tips.push(h('li', null, 'Спробуйте інше слово чи коротший запит, менше умов або мінус-слів.'));
    return [h('p', { class: 'empty-title' }, 'Нічого не знайдено.'), h('ul', { class: 'empty-tips' }, ...tips)];
  };
  // на ПК умови розгорнуто одразу; на телефоні – згорнуто до фішок, якщо не редагуємо підписку
  const cond = h('details', { class: 'q-cond', open: !!ed || matchMedia('(min-width: 1000px)').matches },
    h('summary', null, 'Умови'), criteriaForm(c, changed));
  chips.addEventListener('click', () => { cond.open = true; cond.querySelector('summary').focus(); });

  // явний пошук (Enter чи лупа) на телефоні: сховати клавіатуру й показати результати – форма займає весь перший екран
  const submit = (e) => {
    e.preventDefault();
    update();
    if (!matchMedia('(min-width: 1000px)').matches) { kw.blur(); results.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  };
  const form = h('form', { class: 'query', onsubmit: submit },
    h('label', { class: 'q-label', for: 'f-kw' }, 'Шукаю'),
    h('div', { class: 'q-field' }, kw, h('button', { class: 'q-go', type: 'submit', 'aria-label': 'Шукати' }, icon('search'))),
    examples,
    h('p', { class: 'hint q-hint' }, 'Шукаємо всі форми слова: «генератор» знайде й «генераторів». Через кому – будь-яке зі слів, через пробіл – усі. Фразу чи точне написання беріть у лапки.'),
    allWords, chips, cond, errors, nameBox, mailBox, h('div', { class: 'actions' }, saveBtn, extra, jump));
  update();
  return h('div', null, head, h('div', { class: 'search-grid' }, form, results));
}

// --- розділ «Підписки» ------------------------------------------------------------------------------------
function editSub(s) {
  S.editing = s;
  S.draft = C.fromSubscription(s);
  location.hash = '#/';
  if (route().view === 'search') render(); // уже на «Пошуку» – hashchange не спрацює
}

async function deleteSub(s) {
  if (!confirm(`Видалити підписку «${s.name}»?`)) return;
  try {
    await cloud.deleteSubscription(s.id);
    S.subs = S.subs?.filter((x) => x.id !== s.id) ?? null;
    S.fresh.delete(s.id);
    sendWatch();
    updateBadge();
    toast('Підписку видалено.');
    if (route().view === 'subs') render(); else location.hash = '#/subs';
  } catch (e) { fail(e); }
}

function subCard(s) {
  const counts = h('div', { class: 'sub-counts' }, '…');
  const q = C.toQuery(C.fromSubscription(s));
  Promise.all([
    cloud.search(q, { limit: 1 }),
    s.last_viewed_at ? cloud.search({ ...q, since: s.last_viewed_at }, { limit: 1 }) : null,
  ]).then(([all, fresh]) => {
    if (fresh) { S.fresh.set(s.id, fresh.total); updateBadge(); }
    counts.replaceChildren(
      fresh && fresh.total ? h('span', { class: 'n-new' }, `${num(fresh.total)} ${C.plural(fresh.total, 'новий', 'нові', 'нових')}`) : '',
      h('span', { class: 'n-all' }, `${num(all.total)} ${q.only_open ? 'відкритих' : 'усього'}`));
  }).catch(() => counts.replaceChildren(''));
  const active = h('input', { type: 'checkbox', checked: s.active });
  active.addEventListener('change', async () => {
    try {
      const r = await cloud.saveSubscription({ id: s.id, active: active.checked });
      Object.assign(s, r);
      card.classList.toggle('off', !s.active);
      toast(s.active ? 'Підписка знову в листі-добірці.' : 'Підписку не включатимемо в лист.');
    } catch (e) { active.checked = s.active; fail(e); }
  });
  const card = h('div', { class: 'panel sub' + (s.active ? '' : ' off') },
    h('a', { class: 'sub-name', href: `#/sub/${s.id}` }, s.name), counts,
    h('div', { class: 'sub-sum' }, summary(s)),
    h('div', { class: 'actions' },
      h('a', { class: 'btn', href: `#/sub/${s.id}` }, 'Відкрити'),
      h('button', { class: 'btn', type: 'button', onclick: () => editSub(s) }, 'Змінити умови'),
      h('label', { class: 'check' }, active, 'У листі-добірці'),
      h('button', { class: 'btn link', type: 'button', onclick: () => deleteSub(s) }, 'Видалити')));
  return card;
}

async function subsView() {
  const subs = await getSubs();
  const out = [h('h1', null, 'Підписки')];
  if (cloud.me()?.isGuest && subs.length) {
    out.push(h('div', { class: 'notice' }, 'Нові тендери за підписками можна отримувати листом щодня – для цього ',
      h('a', { href: '#/account' }, 'підтвердьте пошту'), '.'));
  }
  if (subs.length) out.push(watchBox('prompt'));
  if (!subs.length) {
    out.push(h('div', { class: 'panel empty' }, 'Підписок ще немає. ', h('a', { href: '#/' }, 'Знайдіть тендери'),
      ' і збережіть умови як підписку – тут буде видно, скільки нових тендерів з’явилося з вашого останнього перегляду.'));
  }
  out.push(...subs.map(subCard));
  if (subs.length) out.push(h('p', { class: 'hint' }, `Можна мати до 20 підписок; зараз ${subs.length}.`));
  return h('div', { class: 'narrow' }, out);
}

/**
 * Підписки за посиланням немає. Найчастіше – посилання з листа на іншу пошту (лист «Ще N – на сайті»), а відкрито інший
 * акаунт: назвати поточний і підказати, як увійти під потрібною поштою (рішення Максима, 08.12.2026).
 */
function noSub() {
  const me = cloud.me();
  const signed = !!me && !me.isGuest;
  const local = signed ? (me.email ?? '').split('@')[0] : '';
  const text = signed
    ? `У цьому акаунті${local ? ` (${local})` : ''} такої підписки немає – можливо, її видалено. Якщо лист надіслано на іншу пошту, увійдіть під нею.`
    : 'Такої підписки тут немає – можливо, її видалено. Якщо посилання з листа, увійдіть під поштою, на яку його надіслано.';
  return h('div', null, h('a', { class: 'back', href: '#/subs' }, '← Підписки'),
    h('p', { class: 'empty' }, text),
    h('p', { style: 'text-align:center' }, h('a', { class: 'btn', href: '#/account' }, signed ? 'До акаунта (вийти й увійти іншою поштою)' : 'Увійти')));
}
async function subView(id) {
  const s = (await getSubs()).find((x) => x.id === id);
  if (!s) return noSub();
  const since = s.last_viewed_at;
  const c = C.fromSubscription(s);
  const list = resultList({
    criteria: C.toQuery(c), words: c.keywords, newSince: since, name: s.name,
    onLoaded: () => {
      cloud.markViewed(s.id).then(() => {
        s.last_viewed_at = new Date().toISOString();
        S.fresh.set(s.id, 0);
        updateBadge();
        sendWatch(); // застосунок прибере сповіщення про цю підписку: нове вже переглянуто
      }).catch(() => {});
    },
  });
  return h('div', { class: 'narrow' },
    h('a', { class: 'back', href: '#/subs' }, '← Підписки'),
    h('h1', null, s.name),
    h('div', { class: 'panel' },
      h('div', { class: 'sub-sum' }, summary(s)),
      h('p', { class: 'hint' }, since
        ? `Позначка «нове» – тендери, оголошені після вашого попереднього перегляду (${C.formatKyiv(since)}).`
        : 'Перший перегляд: далі тут будуть позначені нові тендери.'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn', type: 'button', onclick: () => editSub(s) }, 'Змінити умови'),
        h('button', { class: 'btn link', type: 'button', onclick: () => deleteSub(s) }, 'Видалити'))),
    list);
}

// --- розділ «Обране» і «Сховані» -----------------------------------------------------------------------
function savedTabs(cur, nSaved, nHidden) {
  const tab = (key, href, label, n) => h('a', { href, class: 'subtab', 'aria-current': cur === key ? 'page' : null }, label, n != null && h('small', null, num(n)));
  return h('nav', { class: 'subtabs', 'aria-label': 'Обране й сховане' }, tab('saved', '#/saved', 'Обране', nSaved), tab('hidden', '#/hidden', 'Сховані', nHidden));
}

/** Стислі картки обраних, що ще є в базі (тендери прибираються через 14 днів після строку), – частинами по 100. */
async function liveRows(ids) {
  const out = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    try { for (const r of await cloud.savedTenders(ids.slice(i, i + 100))) out.set(r.id, r); } catch { out.partial = true; /* без квитків – не біда */ }
  }
  return out;
}

/** Після «Прибрати» / «Повернути»: лічильник у вкладці – за рядками, що лишились; останній прибрано – екран заново (порожній стан). */
function afterRemove(tabs, i, rowSel) {
  const left = main.querySelectorAll(rowSel).length;
  const small = tabs.querySelectorAll('.subtab')[i]?.querySelector('small');
  if (small) small.textContent = num(left);
  if (!left) render();
}

async function savedView() {
  const [rows, hidden] = await Promise.all([cloud.listSaved(), cloud.listHidden().catch(() => [])]);
  S.saved = new Set(rows.map((r) => r.tender_id));
  S.hiddenCount = hidden.length;
  const live = await liveRows(rows.map((r) => r.tender_id));
  S.changed = changedSaved(rows, live);
  updateBadge();
  syncDeadlines(live);
  const tabs = savedTabs('saved', rows.length, hidden.length);
  const out = [h('h1', null, 'Обране'), tabs];
  if (rows.length) out.push(remindersBox('prompt'));
  if (!rows.length) out.push(h('div', { class: 'panel empty' }, 'Тут будуть тендери, позначені зірочкою в результатах пошуку чи в картці тендера. За ними ми стежимо: про зміни повідомимо в щоденному листі.'));
  else {
    out.push(h('p', { class: 'hint' }, 'Позначка «є зміни» – тендер оновлено в Prozorro після вашого останнього перегляду картки; що саме змінилося, видно в картці.'));
    // Р-28: обране – це стеження; про зміни повідомляє щоденний лист (лише з підтвердженою поштою)
    out.push(h('p', { class: 'hint' }, cloud.me()?.isGuest
      ? ['Увійдіть з поштою – і про зміни в обраних тендерах (новий етап, строки, документи, запитання, рішення замовника) ми повідомлятимемо в щоденному листі. ', h('a', { href: '#/account' }, 'Увійти')]
      : 'Про зміни в обраних тендерах (новий етап, строки, документи, запитання, рішення замовника) повідомляємо в щоденному листі – у годину, обрану в налаштуваннях акаунта.'));
  }
  for (const r of rows) {
    const t = live.get(r.tender_id);
    const dl = t ? C.deadline(t.tender_end) : null;
    const touched = S.changed.has(r.tender_id);
    const note = h('textarea', { 'aria-label': 'Нотатка', placeholder: 'Нотатка для себе', maxlength: 2000, value: r.note ?? '' });
    note.addEventListener('change', async () => {
      try { await cloud.setNote(r.tender_id, note.value); toast('Нотатку збережено.'); } catch (e) { fail(e); }
    });
    const status = t ? S.codes?.tenderStatus?.[t.status] ?? t.status : '';
    const card = h('div', { class: `saved-row b-${dl?.band ?? 'none'}` },
      h('div', { class: 'r-meta' },
        dl && h('span', { class: 'r-tick' }, dl.num ? `${dl.num} ${dl.unit}` : dl.unit, dl.lastDay ? ` · до ${dl.lastDay} включно` : ` · до ${dl.short}`),
        status && h('span', { class: 'r-status st-' + String(t.status).replace(/\./g, '-') }, status),
        touched && h('span', { class: 'r-new' }, 'є зміни'),
        (r.checks?.length || 0) > 0 && h('span', null, `перелік: ${r.checks.length} ✓`)),
      h('a', { class: 'r-title', href: `#/t/${r.tender_id}`, 'aria-label': [cleanTitle(r.title), r.tender_uaid].filter(Boolean).join(' – ') || r.tender_id,
        onclick: () => { S.words = []; } }, cleanTitle(r.title) || r.tender_uaid || r.tender_id),
      h('div', { class: 'r-id' }, [r.tender_uaid, `додано ${C.formatKyiv(r.created_at, { time: false })}`,
        r.snap_at && `переглянуто ${C.formatKyiv(r.snap_at)}`].filter(Boolean).join(' · ')),
      h('div', { class: 'note' }, note),
      h('div', { class: 'actions', style: 'margin-top:.4rem' },
        h('button', { class: 'btn link', type: 'button', onclick: async () => {
          if ((r.checks?.length || r.calc) && !confirm('Прибрати з обраного? Галочки переліку й цифри калькулятора теж буде видалено.')) return;
          try { await cloud.removeSaved(r.tender_id); S.saved.delete(r.tender_id); S.changed.delete(r.tender_id); updateBadge(); laterDeadlines(); card.remove(); afterRemove(tabs, 0, '.saved-row'); toast('Прибрано з обраного.'); } catch (e) { fail(e); }
        } }, 'Прибрати')));
    out.push(rowOpens(card, `#/t/${r.tender_id}`, () => { S.words = []; }));
  }
  return h('div', { class: 'narrow' }, out);
}

async function hiddenView() {
  const [rows, saved] = await Promise.all([cloud.listHidden(), cloud.listSaved().catch(() => [])]);
  S.hiddenCount = rows.length;
  S.hiddenIds = new Set(rows.map((r) => r.tender_id));
  const tabs = savedTabs('hidden', saved.length, rows.length);
  const out = [h('h1', null, 'Сховані'), tabs, h('p', { class: 'hint' }, notice('hide'))];
  // підказка: слова, що часто трапляються в назвах схованих, – можна зробити мінус-словами пошуку
  const often = frequentWords(rows.map((r) => r.title));
  if (often.length) {
    out.push(h('div', { class: 'notice' }, h('p', { style: 'margin:0 0 .5rem' }, 'Ви часто ховаєте тендери з цими словами. Додати їх до мінус-слів пошуку?'),
      h('div', { class: 'actions' }, often.map(({ word, n }) => h('button', { class: 'btn', type: 'button', onclick: () => {
        const d = S.draft;
        if (!d.minus_words.includes(word)) d.minus_words = [...d.minus_words, word];
        saveLocal('draft', d);
        toast(`«${word}» додано до мінус-слів пошуку. Для підписки – змініть її умови.`, { ms: 6000 });
        location.hash = '#/';
      } }, `«${word}» · ${n}`)))));
  }
  if (!rows.length) out.push(h('div', { class: 'panel empty' }, 'Сховати тендер можна кнопкою з перекресленим оком у результатах пошуку – він більше не з’являтиметься ні в пошуку, ні в підписках.'));
  const list = h('ul', { class: 'hidden-list' }, rows.map((r) => {
    const li = h('li', null,
      h('a', { href: `#/t/${r.tender_id}` }, cleanTitle(r.title) || r.tender_uaid || r.tender_id),
      h('span', { class: 'r-id' }, [r.tender_uaid, `сховано ${C.formatKyiv(r.created_at, { time: false })}`].filter(Boolean).join(' · ')),
      h('button', { class: 'btn link', type: 'button', onclick: async () => {
        try { await cloud.unhide(r.tender_id); li.remove(); S.hiddenCount--; S.hiddenIds.delete(r.tender_id); afterRemove(tabs, 1, '.hidden-list li'); toast('Повернуто: тендер знову видно в пошуку.'); } catch (e) { fail(e); }
      } }, 'Повернути'));
    return li;
  }));
  out.push(list);
  return h('div', { class: 'narrow' }, out);
}

// --- розділ «Акаунт» ---------------------------------------------------------------------------------------
function emailPanel() {
  const panel = h('div', { class: 'panel' });
  const draw = () => {
    const pending = cloud.pendingEmail();
    if (!pending) {
      const email = h('input', { type: 'email', id: 'f-email', autocomplete: 'email', placeholder: 'name@example.com', required: true });
      const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Надіслати код');
      panel.replaceChildren(h('h2', null, 'Пошта для добірки'),
        h('p', null, 'Зараз ви гість: пошук, підписки й обране працюють і так. Підтвердьте пошту, щоб щодня отримувати нові тендери листом і бачити свої підписки на інших пристроях.'),
        h('form', { onsubmit: async (e) => {
          e.preventDefault();
          btn.disabled = true;
          try { await cloud.requestCode(email.value); draw(); } catch (err) { fail(err); } finally { btn.disabled = false; }
        } }, field('Ваша пошта', email, 'Надішлемо код з цифр. Якщо цю пошту вже підтверджено на іншому пристрої, ви ввійдете в той акаунт, а підписки й обране звідси перейдуть туди.'), h('div', { class: 'actions' }, btn),
          h('p', { class: 'hint' }, 'Продовжуючи вхід, ви приймаєте ', h('a', { href: 'terms.html' }, 'Умови користування'), ' і ', h('a', { href: 'privacy.html' }, 'Політику конфіденційності'), '.')));
      return;
    }
    const code = h('input', { type: 'text', id: 'f-code', class: 'code-input', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 12, placeholder: '••••••••' });
    const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Підтвердити');
    panel.replaceChildren(h('h2', null, 'Введіть код з листа'),
      h('p', null, 'Код надіслано на ', h('b', null, pending), '. Лист може йти кілька хвилин – перевірте й «Спам».'),
      h('form', { onsubmit: async (e) => {
        e.preventDefault();
        btn.disabled = true;
        try {
          const { moved } = await cloud.verifyCode(code.value);
          S.subs = null;
          S.fresh.clear();
          await refreshSaved();
          const m = moved.subs || moved.saved ? ` Перенесено: підписок – ${moved.subs}, в обране – ${moved.saved}.` : '';
          toast('Пошту підтверджено.' + m, { ms: 6000 });
          refreshFresh();
          render();
        } catch (err) { fail(err); btn.disabled = false; }
      } }, field('Код', code), h('div', { class: 'actions' }, btn,
        h('button', { class: 'btn', type: 'button', onclick: async () => {
          try { await cloud.requestCode(pending); toast('Новий код надіслано.'); } catch (err) { fail(err); }
        } }, 'Надіслати ще раз'),
        h('button', { class: 'btn link', type: 'button', onclick: () => { cloud.cancelCode(); draw(); } }, 'Інша пошта'))));
    code.focus();
  };
  draw();
  return panel;
}

async function digestPanel(me) {
  const p = await cloud.getProfile();
  const save = async (patch) => {
    try { Object.assign(p, await cloud.saveProfile(patch)); toast('Збережено.'); } catch (e) { fail(e); }
  };
  const hour = h('select', { id: 'f-hour' }, Array.from({ length: 24 }, (_, i) => h('option', { value: String(i) }, `${String(i).padStart(2, '0')}:00`)));
  hour.value = String(p.digest_hour);
  hour.addEventListener('change', () => save({ digest_hour: Number(hour.value) }));
  const box = (key, label) => h('label', { class: 'check' },
    h('input', { type: 'checkbox', checked: !!p[key], onchange: (e) => save({ [key]: e.target.checked }) }), label);
  return h('div', { class: 'panel' },
    h('h2', null, 'Лист-добірка'),
    me?.isGuest && h('p', { class: 'hint' }, 'Почне надходити після підтвердження пошти.'),
    h('p', null, 'Один лист на день з новими тендерами за всіма підписками.'),
    h('div', { class: 'field', style: 'max-width:16rem' }, h('label', { for: 'f-hour' }, 'Година (за Києвом)'), hour),
    box('digest_weekends', 'Надсилати й у суботу та неділю'),
    box('send_empty', 'Надсилати лист, навіть коли нових тендерів немає'),
    box('paused', 'Призупинити добірку'));
}

function dataPanel(me) {
  return h('div', { class: 'panel' },
    h('h2', null, 'Мої дані'),
    h('div', { class: 'actions' },
      h('button', { class: 'btn', type: 'button', onclick: async () => {
        try {
          const data = await cloud.exportData();
          download(`tenderolov-dani-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), 'application/json');
        } catch (e) { fail(e); }
      } }, 'Вивантажити (JSON)'),
      !me?.isGuest && h('button', { class: 'btn', type: 'button', onclick: async () => {
        await cloud.signOut();
        resetUserState();
        toast('Ви вийшли. Ваші підписки збережено в акаунті – увійдіть кодом з пошти, щоб їх побачити.', { ms: 6000 });
        render();
      } }, 'Вийти'),
      h('button', { class: 'btn danger', type: 'button', onclick: async () => {
        if (!confirm('Видалити акаунт разом з усіма підписками, обраним і налаштуваннями? Це не можна скасувати.')) return;
        try {
          await cloud.deleteAccount();
          resetUserState();
          toast('Акаунт і всі дані видалено.');
          render();
        } catch (e) { fail(e); }
      } }, me?.isGuest ? 'Видалити мої дані' : 'Видалити акаунт')));
}

async function accountView() {
  const me = cloud.me();
  return h('div', { class: 'narrow' },
    h('h1', null, me?.isGuest ? 'Вхід і налаштування' : 'Акаунт'),
    me?.isGuest ? emailPanel() : h('div', { class: 'panel' },
      h('div', { class: 'kv' }, h('span', null, 'Пошта'), h('b', null, me?.email ?? '')),
      h('p', { class: 'hint' }, 'Добірка приходить на цю адресу.')),
    await digestPanel(me),
    watchBox('panel'),
    remindersBox('panel'),
    installPanel(),
    sharePanel(),
    dataPanel(me),
    N.inApp && h('p', { class: 'hint' }, `Версія застосунку ${N.appVersion}`));
}

/** Скопіювати текст: буфер обміну, а де його немає – виділений текст у полі. */
async function copyText(text, field = null) {
  if (N.copy(text)) return true; // Android-застосунок
  try { await navigator.clipboard.writeText(text); return true; } catch { /* нижче – запасний спосіб */ }
  if (field) { field.focus(); field.select(); try { if (document.execCommand('copy')) return true; } catch { /* старий спосіб недоступний */ } }
  return false;
}

/** «Розкажіть колегам»: одне поле з текстом і кнопки месенджерів та соцмереж (share.js). */
function sharePanel() {
  const text = h('textarea', { id: 'f-share', rows: 4, maxlength: 600 }, SHARE_TEXT);
  // висота – за текстом, щоб усе було видно без прокручування (і на вузькому телефоні, і після правок)
  const fit = () => { if (!text.isConnected) return; text.style.height = 'auto'; text.style.height = `${text.scrollHeight + 4}px`; };
  text.addEventListener('input', fit);
  if (typeof ResizeObserver === 'function') new ResizeObserver(fit).observe(text);
  text.value = SHARE_TEXT;
  const row = h('div', { class: 'share-row' });
  const draw = () => {
    row.replaceChildren(...[...shareTargets(text.value || SHARE_TEXT).map((x) => h('a', {
      class: `btn share-${x.kind}`, href: x.href, ...(x.app ? {} : { target: '_blank', rel: 'noopener' }),
      onclick: x.copyFirst ? () => { copyText(withUrl(text.value || SHARE_TEXT), text).then((ok) => ok && toast(`Текст скопійовано – вставте його в допис ${x.name}.`, { ms: 6000 })); } : null,
    }, x.name)),
    h('button', { class: 'btn', type: 'button', onclick: async () => {
      const ok = await copyText(withUrl(text.value || SHARE_TEXT), text);
      toast(ok ? 'Скопійовано – вставте в будь-який месенджер, лист чи допис.' : 'Не вдалося скопіювати – виділіть текст у полі вручну.', { err: !ok });
    } }, icon('copy'), 'Скопіювати'),
    navigator.share ? h('button', { class: 'btn', type: 'button', onclick: async () => {
      try { await navigator.share({ title: 'Тендеролов', text: text.value || SHARE_TEXT, url: SITE_URL }); } catch { /* меню закрили */ }
    } }, icon('share'), 'Інше…')
    : N.available() ? h('button', { class: 'btn', type: 'button', onclick: () => N.share(withUrl(text.value || SHARE_TEXT)) }, icon('share'), 'Інше…') : null].filter(Boolean));
  };
  text.addEventListener('input', debounce(draw, 300));
  draw();
  return h('div', { class: 'panel share-panel' },
    h('h2', null, 'Розкажіть колегам про Тендеролов'),
    h('p', { class: 'hint' }, 'Тендеролов безкоштовний. Якщо він вам корисний – поділіться з тими, хто теж шукає тендери. Текст можна змінити.'),
    h('div', { class: 'field' }, h('label', { for: 'f-share' }, 'Повідомлення'), text),
    row,
    h('p', { class: 'hint' }, 'Посилання на сайт додається автоматично. Telegram, Viber й інші застосунки на телефоні відкриються, якщо вони встановлені.'));
}

/** Встановити сайт як застосунок: кнопка, де браузер це дозволяє, і короткі кроки для iPhone та Android. */
let installEvent = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; });
function installPanel() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (standalone || N.inApp) return null;
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  const steps = ios
    ? h('ol', { class: 'install-steps' }, h('li', null, 'Відкрийте сайт у Safari.'), h('li', null, 'Натисніть «Поділитися» – квадрат зі стрілкою вгору.'),
      h('li', null, 'Оберіть «На початковий екран» і натисніть «Додати».'))
    : android
      ? h('ol', { class: 'install-steps' }, h('li', null, 'Відкрийте меню браузера – три крапки чи три риски.'),
        h('li', null, 'Оберіть «Додати на головний екран» або «Установити застосунок» (у Samsung Internet – «Додати сторінку до» → «Головний екран»).'))
      : h('p', { class: 'hint' }, 'У Chrome чи Edge – значок установлення праворуч в адресному рядку або меню браузера → «Установити Тендеролов».');
  const btn = installEvent && h('button', { class: 'btn', type: 'button', onclick: async () => {
    const ev = installEvent; installEvent = null; btn.remove();
    ev.prompt();
    try { const r = await ev.userChoice; if (r.outcome === 'accepted') toast('Тендеролов додано – шукайте значок серед застосунків.'); } catch { /* браузер не повідомив */ }
  } }, 'Встановити');
  return h('div', { class: 'panel' },
    h('h2', null, ios ? 'Тендеролов на iPhone' : android ? 'Тендеролов на телефоні' : 'Тендеролов як застосунок'),
    h('p', null, 'Додайте сайт на початковий екран – він відкриватиметься окремим вікном, як застосунок, без адресного рядка.'),
    btn, !btn && steps);
}

function resetUserState() {
  S.subs = null;
  // вийшли чи видалили акаунт – застосунок більше не перевіряє ці підписки
  if (N.inApp && S.watch?.want && N.watchSubs([])) lastWatch = '[]';
  S.saved = new Set();
  S.fresh.clear();
  S.changed.clear();
  S.editing = null;
  updateBadge();
  updateAccountTab();
  N.deadlines([]); // Android-застосунок: обраного немає – нагадувань теж
}

// --- повна картка (#/t/<id>) ------------------------------------------------------------------------------
function download(name, text, type) {
  // Android-застосунок: системне «Зберегти як» (у WebView посилання download не працює)
  if (N.available()) { N.saveFile(name, text, type).catch(() => toast('Не вдалося зберегти файл.', { err: true })); return; }
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** «Що змінилося з мого минулого перегляду» (ідея 6): панель над карткою; знімок оновлюється після показу. */
function changesPanel(saved, t, fetchedAt) {
  if (!saved?.snap || !saved.snap_at) return null;
  const c = changes(saved.snap, saved.snap_at, t, { statusName: (x) => S.codes?.tenderStatus?.[x] ?? x });
  const since = C.formatKyiv(saved.snap_at);
  if (!c.any) return h('p', { class: 'hint changes-none' }, `Змін з вашого попереднього перегляду (${since}) немає.`);
  const items = [
    ...c.fields.map((f) => h('li', null, h('b', null, f.label), ': ', h('s', null, f.was), ' → ', h('span', { class: 'ch-now' }, f.now))),
    c.docs.length > 0 && h('li', null, h('b', null, `Документи (${c.docs.length})`), ': ',
      c.docs.flatMap((d, i) => [i ? ', ' : '', /^https:\/\//.test(d.url ?? '') ? h('a', { href: d.url, target: '_blank', rel: 'noopener noreferrer' }, d.title) : d.title,
        ` (${d.kind === 'new' ? 'новий' : 'нова версія'})`])),
    c.questions > 0 && h('li', null, h('b', null, 'Нові запитання'), `: ${c.questions}`),
    c.answers > 0 && h('li', null, h('b', null, 'Нові відповіді замовника'), `: ${c.answers}`),
    c.complaints > 0 && h('li', null, h('b', null, 'Нові вимоги чи скарги'), `: ${c.complaints}`),
    c.awards > 0 && h('li', null, h('b', null, 'Рішення замовника щодо пропозицій'), `: ${c.awards}`),
    c.contracts > 0 && h('li', null, h('b', null, c.contracts === 1 ? 'Укладено договір' : 'Укладено договорів'), c.contracts === 1 ? '' : `: ${c.contracts}`),
    c.cancellations > 0 && h('li', null, h('b', null, 'Скасування'), `: ${c.cancellations}`),
  ];
  return h('section', { class: 'panel changes', 'aria-label': 'Що змінилося' },
    h('h2', null, 'Що змінилося'), h('ul', null, items), h('p', { class: 'hint' }, notice('changes', since)));
}

/** Перелік того, що подати, з критеріїв (ідея 7); галочки – у saved.checks. */
function checklistPanel(t, ctx) {
  const cl = checklist(t);
  if (!cl.total) return null;
  const done = new Set(ctx.saved?.checks ?? []);
  const sum = h('summary', null);
  const drawSum = () => sum.replaceChildren(h('span', { class: 'tool-t' }, 'Що подати – перелік з критеріїв'), h('span', { class: 'tool-n' }, `${done.size} з ${cl.total}`));
  const save = debounce(async () => {
    try {
      await ctx.ensureSaved('галочки');
      await cloud.updateSaved(t.id, { checks: [...done] });
      if (ctx.saved) ctx.saved.checks = [...done];
    } catch (e) { fail(e); }
  }, 500);
  drawSum();
  const body = h('div', { class: 'tool-body' },
    h('p', { class: 'hint tool-note' }, notice('checklist'), helpKind(t.procurementMethodType) === 'open' && cl.groups.some((g) => g.key === 'winner') ? ` ${notice('checklistWinner')}` : ''),
    cl.biddingDocs.length > 0 && h('p', null, 'Тендерна документація: ', cl.biddingDocs.flatMap((d, i) => [i ? ', ' : '',
      /^https:\/\//.test(d.url ?? '') ? h('a', { href: d.url, target: '_blank', rel: 'noopener noreferrer' }, d.title) : d.title])),
    cl.groups.map((g) => h('div', { class: 'chk-group' }, h('h3', null, g.title), h('ul', { class: 'chk' }, g.items.map((it) => {
      const box = h('input', { type: 'checkbox', checked: done.has(it.id), onchange: (e) => { if (e.target.checked) done.add(it.id); else done.delete(it.id); drawSum(); save(); } });
      return h('li', null, h('label', { class: 'check' }, box, h('span', null, h('b', null, it.title), it.lot && h('span', { class: 'hint' }, ` – лот «${it.lot}»`),
        it.variants > 1 && h('span', { class: 'hint' }, ` – ${it.variants} варіанти, нижче перший`))),
      it.reqs.length ? h('ul', { class: 'chk-reqs' }, it.reqs.map((r) => h('li', null,
        h('span', { class: `chk-kind k-${r.kind}` }, r.kind === 'doc' ? 'документ' : 'відповідь'), r.title,
        r.expect && h('span', { class: 'hint' }, ` – ${r.expect}`), r.evidence && h('div', { class: 'hint' }, r.evidence)))) : '');
    })))));
  return h('details', { class: 'panel tool' }, sum, body);
}

/** Калькулятор доцільності участі (ідея 9); цифри – у saved.calc. Посилання на «Аналіз цін» (ідея 15) – для товарів. */
function calcPanel(t, ctx) {
  const v = { price: t.value?.amount ?? '', ...(ctx.saved?.calc ?? {}) };
  // у запиті пропозицій постачальників немає аукціону й забезпечення пропозиції – цих полів не показуємо й не рахуємо
  const skip = helpKind(t.procurementMethodType) === 'catalog' ? ['drop', 'guarantee'] : [];
  const used = () => (skip.length ? { ...v, ...Object.fromEntries(skip.map((k) => [k, 0])) } : v);
  const out = h('div', { class: 'calc-out', 'aria-live': 'polite' });
  const money = (x) => new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 }).format(x) + ' ' + (t.value?.currency === 'UAH' || !t.value?.currency ? 'грн' : t.value.currency);
  const draw = () => {
    const r = calcParticipation(used());
    if (!r.ok) { out.replaceChildren(h('p', { class: 'hint' }, 'Вкажіть ціну пропозиції.')); return; }
    if (!r.hasCosts) {
      out.replaceChildren(h('div', { class: 'calc-kv' }, h('span', null, 'Ціна після зниження'), h('b', null, money(r.final))),
        h('p', { class: 'hint' }, 'Вкажіть собівартість та інші витрати – і калькулятор покаже прибуток чи збиток.'));
      return;
    }
    out.replaceChildren(
      h('div', { class: 'calc-kv' }, h('span', null, 'Ціна після зниження'), h('b', null, money(r.final))),
      h('div', { class: 'calc-kv' }, h('span', null, 'Витрати разом'), h('b', null, money(r.costs))),
      h('div', { class: `calc-kv calc-res ${r.profit >= 0 ? 'pos' : 'neg'}` }, h('span', null, r.profit >= 0 ? 'Прибуток' : 'Збиток'),
        h('b', null, money(Math.abs(r.profit)) + (r.margin != null ? ` · ${String(r.margin.toFixed(1)).replace('.', ',')} %` : ''))),
      r.maxDrop != null && h('p', { class: 'hint' }, `Без збитку ціну можна знизити на ${String(r.maxDrop.toFixed(1)).replace('.', ',')} % від вашої ціни пропозиції.`));
  };
  const save = debounce(async () => {
    try {
      await ctx.ensureSaved('цифри калькулятора');
      const calc = Object.fromEntries(CALC_FIELDS.map((f) => [f.key, v[f.key] === '' || v[f.key] == null ? null : Number(v[f.key])]).filter(([, x]) => x != null && Number.isFinite(x)));
      await cloud.updateSaved(t.id, { calc });
      if (ctx.saved) ctx.saved.calc = calc;
    } catch (e) { fail(e); }
  }, 900);
  const fields = CALC_FIELDS.filter((f) => !skip.includes(f.key)).map((f) => {
    const input = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value: v[f.key] !== '' && v[f.key] != null ? (f.pct ? String(v[f.key]) : num(v[f.key])) : '' });
    input.addEventListener('input', () => { const x = C.parseAmount(input.value); v[f.key] = input.value.trim() === '' || Number.isNaN(x) ? '' : x; draw(); save(); });
    return field(f.label, input, f.hint, `calc-${f.key}`);
  });
  draw();
  return h('details', { class: 'panel tool' },
    h('summary', null, h('span', { class: 'tool-t' }, 'Калькулятор участі')),
    h('div', { class: 'tool-body' },
      h('div', { class: 'calc' }, h('div', { class: 'calc-in' }, fields), out),
      isGoods(t) && h('p', null, 'Орієнтир ринкової ціни для товарів з каталогу – ', h('a', { href: PRICE_ANALYSIS_URL, target: '_blank', rel: 'noopener' }, 'Аналіз цін у BI Prozorro ↗'), '.'),
      h('p', { class: 'hint tool-note' }, notice('calc'))));
}

async function cardView(id) {
  if (!/^[0-9a-f]{32}$/.test(id)) throw new Error('card_not_found');
  if (!document.getElementById('card-css')) document.head.append(h('style', { id: 'card-css' }, CARD_CSS));
  const [res, codes, , saved, hiddenRow] = await Promise.all([
    cloud.card(id),
    S.codes ?? loadCodes(),
    loadDk().catch(() => null),
    cloud.getSaved(id).catch(() => null),
    cloud.isHidden(id).catch(() => false),
  ]);
  S.codes = codes;
  const t = res.data;
  S.cardTitle = { id, text: cleanTitle(t.title) || t.tenderID || '' };
  if (saved) S.saved.add(id); else S.saved.delete(id);
  const card = renderCard(t, { codes, methods: S.methods, dk: S.dkByCode, words: S.words, fetchedAt: res.fetchedAt });
  const body = h('div');
  body.innerHTML = card.html; // увесь текст з Prozorro екрановано в renderCard (тести: test/web-card.test.js)
  // Android: сховище Prozorro віддає документи з неправильним типом, і Chrome дописує до назви «.zip» чи « (3)»
  // (перевірка Максима 07.12.2026) – підказка, як повернути файлу нормальну назву
  const docsSec = body.querySelector('#c-docs h2');
  if (docsSec && /Android/i.test(navigator.userAgent ?? '')) {
    docsSec.after(h('p', { class: 'hint doc-hint' }, 'Якщо телефон зберіг файл з дивним закінченням (наприклад, «.docx (3)» чи «.docx.zip»), перейменуйте його в «Моїх файлах»: усе після .docx, .xlsx чи .pdf приберіть – тоді файл відкриється звичайно.'));
  }
  body.addEventListener('click', (e) => {
    const help = e.target.closest('a[data-help]');
    if (help) {
      e.preventDefault();
      const d = document.getElementById(`h-${help.dataset.help}`);
      if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      return;
    }
    const a = e.target.closest('a[data-sec]');
    if (!a) return;
    e.preventDefault(); // зміст картки – без зміни адреси (#/t/...)
    document.getElementById(a.dataset.sec)?.scrollIntoView({ behavior: 'smooth' });
  });
  const row = { id: t.id, tender_id: t.tenderID, title: t.title };
  const ctx = { saved };
  const star = starButton(row, { label: true, snap: () => snapOfCard(t),
    confirmRemove: () => !(ctx.saved?.checks?.length || ctx.saved?.calc) || confirm('Прибрати з обраного? Галочки переліку й цифри калькулятора теж буде видалено.') });
  /** Галочки й калькулятор зберігаються в обраному: якщо тендера там ще немає – додати. */
  ctx.ensureSaved = async (what) => {
    if (S.saved.has(t.id)) return;
    await cloud.addSaved(row, snapOfCard(t));
    S.saved.add(t.id);
    ctx.saved = { tender_id: t.id, checks: [], calc: null, snap: snapOfCard(t), snap_at: new Date().toISOString() };
    star.sync();
    pushState();
    laterDeadlines();
    toast(`Додано в обране – там зберігаються ${what}.`, { ms: 5000 });
  };
  const pdf = () => {
    if (N.print(fileName(t, 'pdf').replace(/\.pdf$/, ''))) return; // Android-застосунок: системне вікно друку
    const was = document.title;
    document.title = fileName(t, 'pdf').replace(/\.pdf$/, ''); // браузер бере назву файла PDF із заголовка
    window.addEventListener('afterprint', () => { document.title = was; }, { once: true });
    window.print();
  };
  let hidden = !!hiddenRow;
  const hideBtn = h('button', { class: 'btn', type: 'button' });
  const banner = h('div', { class: 'hidden-banner', role: 'status' });
  const drawHide = () => { hideBtn.replaceChildren(icon('hide'), h('span', { class: 'lbl' }, hidden ? 'Сховано · повернути' : 'Сховати'));
    hideBtn.classList.toggle('is-hidden', hidden);
    hideBtn.setAttribute('aria-label', hidden ? 'Сховано – повернути' : 'Сховати'); hideBtn.title = hidden ? 'Знову показувати в пошуку й підписках' : 'Не показувати в пошуку й підписках';
    banner.hidden = !hidden;
    banner.replaceChildren(h('span', null, 'Тендер сховано – його не видно в пошуку й підписках.'),
      h('button', { class: 'btn link', type: 'button', onclick: () => hideBtn.click() }, 'Повернути')); };
  drawHide();
  hideBtn.addEventListener('click', async () => {
    hideBtn.disabled = true;
    try {
      if (hidden) await cloud.unhide(t.id); else await cloud.hide(row);
      hidden = !hidden;
      if (hidden) S.hiddenIds.add(t.id); else S.hiddenIds.delete(t.id);
      drawHide();
      toast(hidden ? 'Сховано: тендер не з’являтиметься в пошуку й підписках.' : 'Повернуто: тендер знову видно в пошуку.');
    } catch (e) { fail(e); } finally { hideBtn.disabled = false; }
  });
  const ics = icsCalendar(t, { cardUrl: N.siteUrl(`#/t/${t.id}`), notice: notice('calendar', C.formatKyiv(res.fetchedAt)) });
  const save = h('details', { class: 'menu' }, h('summary', { class: 'btn', 'aria-label': 'Зберегти' }, icon('down'), h('span', { class: 'lbl' }, 'Зберегти')),
    h('div', { class: 'menu-list' },
      // підказка – лише в браузері: у застосунку системне вікно друку саме пропонує «Зберегти як PDF»
      // (і підказка, ще видима на екрані, потрапляла в PDF – перевірка Максима 07.12.2026; у друці її ховає й style.css)
      h('button', { type: 'button', onclick: () => { save.open = false; if (N.inApp) { pdf(); return; }
        toast('У вікні друку замість назви принтера оберіть «Зберегти як PDF».', { ms: 8000 }); setTimeout(pdf, 400); } },
        'PDF', h('small', null, N.inApp ? 'системне вікно друку, «Зберегти як PDF»' : 'у вікні друку замість назви принтера оберіть «Зберегти як PDF»')),
      h('button', { type: 'button', onclick: () => { save.open = false; pdf(); } }, 'Надрукувати', h('small', null, 'на принтері')),
      h('button', { type: 'button', onclick: () => { save.open = false; download(fileName(t, 'html'), cardDocument(card, t), 'text/html;charset=utf-8'); } }, 'HTML', h('small', null, 'один файл, відкривається без інтернету')),
      h('button', { type: 'button', onclick: () => { save.open = false; download(fileName(t, 'json'), res.text, 'application/json'); } }, 'JSON', h('small', null, 'відповідь Prozorro без змін'))));
  // «У календар»: Google Календар – окреме посилання на кожен строк; файл .ics – усі строки разом (Outlook, Apple, інші)
  const cardUrl = N.siteUrl(`#/t/${t.id}`);
  const calNote = notice('calendar', C.formatKyiv(res.fetchedAt));
  // Телефон (Android, iPhone) – спершу файл .ics: його відкриває застосунок календаря. Посилання intent на вікно нової події
  // браузер Android зі сторінки не запускає (відкриває запасну адресу – перевірка Максима 06.12.2026), тому його не ставимо.
  // ПК – Google Календар у браузері. Файл .ics – скрізь.
  const ua = navigator.userAgent;
  const android = /Android/i.test(ua);
  const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const close = () => { calMenu.open = false; };
  const icsBtn = (label, hint) => h('button', { type: 'button', onclick: () => { close(); download(fileName(t, 'ics'), ics, 'text/calendar;charset=utf-8');
    toast('Файл календаря збережено – відкрийте його, щоб додати строки в календар.', { ms: 6000 }); } }, label, h('small', null, hint));
  const evs = calendarEvents(t);
  const phoneLinks = () => evs.map((e) => h('a', { href: androidCalendarIntent(t, e, { cardUrl, notice: calNote, fallback: googleCalendarUrl(t, e, { cardUrl, notice: calNote }) }), onclick: close },
    e.title, h('small', null, C.formatKyiv(e.at))));
  const gLinks = () => evs.map((e) => h('a', { href: googleCalendarUrl(t, e, { cardUrl, notice: calNote }), target: '_blank', rel: 'noopener', onclick: close },
    e.title, h('small', null, C.formatKyiv(e.at))));
  const calMenu = ics && h('details', { class: 'menu' },
    h('summary', { class: 'btn', 'aria-label': 'У календар', title: calNote }, icon('cal'), h('span', { class: 'lbl' }, 'У календар')),
    h('div', { class: 'menu-list' },
      N.inApp ? [h('p', { class: 'menu-head' }, 'Календар телефона'), phoneLinks(),
        h('p', { class: 'menu-head' }, 'Файлом'), icsBtn('Усі строки (.ics)', 'для Outlook та інших календарів')]
      : android ? [h('p', { class: 'menu-head' }, 'Календар телефона'), icsBtn('Усі строки', 'відкрийте завантажений файл і оберіть застосунок календаря'),
        h('p', { class: 'menu-head' }, 'Google Календар'), gLinks()]
      : ios ? [h('p', { class: 'menu-head' }, 'Календар iPhone'), icsBtn('Усі строки', 'відкрийте файл і натисніть «Додати все»'),
        h('p', { class: 'menu-head' }, 'Google Календар'), gLinks()]
      : [h('p', { class: 'menu-head' }, 'Google Календар'), gLinks()],
      !ios && !android && [h('p', { class: 'menu-head' }, 'Інший календар'), icsBtn('Файл .ics – усі строки', 'Outlook, Apple Календар та інші; з нагадуваннями')]));
  // «Поділитися» – лише на сайті (у застосунку – рідна кнопка верхньої панелі): як у застосунку, посиланням на картку або
  // файлом HTML. Де є системне меню «Поділитися» (телефон, Windows) – воно; де немає – месенджери, пошта й копіювання.
  const sh = cardShare(t, cardUrl);
  const shareMenu = h('details', { class: 'menu share-menu' });
  const closeShare = () => { shareMenu.open = false; };
  const copyLink = async () => {
    closeShare();
    toast(await copyText(cardUrl) ? 'Посилання на картку скопійовано.' : `Не вдалося скопіювати – посилання: ${cardUrl}`, { ms: 6000 });
  };
  const shareFile = async () => {
    closeShare();
    const html = cardDocument(card, t);
    const file = typeof File === 'function' ? new File([html], fileName(t, 'html'), { type: 'text/html' }) : null;
    let canFile = false;
    try { canFile = !!(file && navigator.canShare?.({ files: [file] })); } catch { /* браузер не ділиться файлами */ }
    if (canFile) {
      try { await navigator.share({ files: [file], title: sh.title, text: sh.text }); return; } catch (e) { if (e?.name === 'AbortError') return; }
    }
    download(fileName(t, 'html'), html, 'text/html;charset=utf-8');
    toast('Файл картки збережено – надішліть його вкладенням (відкривається без інтернету).', { ms: 7000 });
  };
  shareMenu.append(
    h('summary', { class: 'btn', 'aria-label': 'Поділитися', title: 'Поділитися карткою' }, icon('share'), h('span', { class: 'lbl' }, 'Поділитися')),
    h('div', { class: 'menu-list' },
      h('p', { class: 'menu-head' }, 'Посилання на картку'),
      navigator.share
        ? h('button', { type: 'button', onclick: () => { closeShare(); navigator.share({ title: sh.title, text: sh.text, url: sh.url }).catch(() => { /* меню закрили */ }); } },
          'Поділитися…', h('small', null, 'месенджери, пошта – меню пристрою'))
        : [...sh.targets.map((x) => h('a', { href: x.href, onclick: closeShare, ...(x.app ? {} : { target: '_blank', rel: 'noopener' }) }, x.name)),
          h('a', { href: sh.mailto, onclick: closeShare }, 'Пошта', h('small', null, 'новий лист із посиланням'))],
      h('button', { type: 'button', onclick: copyLink }, 'Копіювати посилання', h('small', null, 'вставте в лист чи месенджер')),
      h('p', { class: 'menu-head' }, 'Файлом'),
      h('button', { type: 'button', onclick: shareFile }, 'Файл картки (HTML)', h('small', null, 'відкривається без інтернету'))));
  const actions = h('div', { class: 'actions card-actions' },
    // на телефоні – лише стрілка (підпис ховає .card-actions .lbl), щоб усі дії, з «Поділитися», вмістилися в один рядок
    h('button', { class: 'btn back-btn', type: 'button', 'aria-label': 'Назад', onclick: () => (history.length > 1 ? history.back() : (location.hash = '#/')) },
      '←', h('span', { class: 'lbl' }, ' Назад')),
    // у застосунку «В обране» і збереження – у рідній верхній панелі (Р-33); «Сховати» й «У календар» – тут, з підписом
    // (календар – важлива дія, у «⋮» його не помічали – Максим 18.12.2026)
    !N.inApp && star, hideBtn, calMenu,
    !N.inApp && save,
    !N.inApp && shareMenu,
    h('a', { class: 'btn ext', href: C.prozorroUrl(t.tenderID), target: '_blank', rel: 'noopener' }, 'Prozorro', icon('out')));

  // інструменти – між шапкою картки й змістом
  const tools = h('div', { class: 'tools' }, checklistPanel(t, ctx), calcPanel(t, ctx));
  body.querySelector('.c-toc')?.before(tools);
  const ch = changesPanel(saved, t, res.fetchedAt);
  // знімок для наступного разу: зміни вже показано
  if (saved) {
    cloud.updateSaved(t.id, { snap: snapOfCard(t) }).catch(() => {});
    S.changed.delete(t.id); // зміни показано – лічильник на вкладці «Обране» зменшується
    updateBadge();
  }
  // Android-застосунок: ті самі дії – у рідній верхній панелі (Р-33); «Поділитися» – посиланням або файлом HTML
  cardTools = {
    id: t.id, uaid: t.tenderID,
    list: () => [
      { id: 'share', title: 'Поділитися', icon: 'share' },
      S.saved.has(t.id) ? { id: 'star', title: 'Прибрати з обраного', icon: 'star_on' } : { id: 'star', title: 'Додати в обране', icon: 'star' },
      { id: 'pdf', title: 'PDF або друк', more: true },
      { id: 'html', title: 'Зберегти як HTML', more: true },
      calMenu && { id: 'calendar', title: 'У календар', more: true },
      { id: 'prozorro', title: 'Відкрити на prozorro.gov.ua', more: true },
    ].filter(Boolean),
    run(what) {
      if (what === 'share') N.shareCard({ text: `${clip(t.title, 200)}\n${t.tenderID}\n${cardUrl}`, name: fileName(t, 'html'), html: cardDocument(card, t) });
      else if (what === 'star') star.click();
      else if (what === 'pdf') pdf();
      else if (what === 'html') download(fileName(t, 'html'), cardDocument(card, t), 'text/html;charset=utf-8');
      else if (what === 'calendar' && calMenu) {
        calMenu.open = true;
        calMenu.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      else if (what === 'prozorro') N.send({ t: 'open', url: C.prozorroUrl(t.tenderID) });
    },
  };
  // застосунок: решта дій – у рідному меню «⋮» угорі; підказка під рядком дій, доки її не закрили (Максим 18.12.2026)
  let moreHint = null;
  if (N.inApp && !loadLocal('moreHintSeen')) {
    moreHint = h('p', { class: 'more-hint' },
      h('span', null, 'Більше дій – у меню ', h('b', null, '⋮'), ' угорі праворуч: зберегти в PDF чи HTML, надрукувати, відкрити на Prozorro. Поділитися й додати в обране – значками поруч.'),
      h('button', { class: 'btn link', type: 'button', 'aria-label': 'Закрити підказку', onclick: () => { saveLocal('moreHintSeen', true); moreHint.remove(); } }, 'Зрозуміло'));
  }
  return h('div', { class: 'narrow card-page' }, actions, moreHint, banner, ch, body);
}

// --- відписка з листа (#/unsub/<токен>): посилання «Відписатися» внизу листа-добірки ------------------------
// Лише за натисканням кнопки: деякі поштові сервіси самі відкривають посилання з листа для перевірки.
async function unsubView(token) {
  const ok = /^[0-9a-f]{64}$/.test(token);
  const box = h('div', { class: 'panel' });
  const done = (text) => box.replaceChildren(h('h2', null, 'Готово'), h('p', null, text),
    h('p', null, 'Повернути лист можна будь-коли: ', h('a', { href: '#/account' }, 'Акаунт'), ' → «Лист-добірка» → зняти «Призупинити добірку».'));
  if (!ok) box.append(h('h2', null, 'Посилання неповне'), h('p', null, 'Скопіюйте посилання з листа повністю або призупиніть добірку в ', h('a', { href: '#/account' }, 'акаунті'), '.'));
  else box.append(h('h2', null, 'Відписатися від листа-добірки?'),
    h('p', null, 'Щоденні листи з новими тендерами більше не надходитимуть. Підписки й обране лишаться на сайті.'),
    h('div', { class: 'actions' }, h('button', { class: 'btn primary', type: 'button', onclick: async (e) => {
      e.currentTarget.disabled = true;
      try {
        done(await cloud.unsubscribe(token) ? 'Лист-добірку призупинено.' : 'Посилання вже не діє – можливо, акаунт видалено. Якщо листи надходять і далі, призупиніть їх в акаунті.');
      } catch (err) { e.currentTarget.disabled = false; fail(err); }
    } }, 'Відписатися')));
  return h('div', { class: 'narrow' }, box);
}

// --- маршрути ---------------------------------------------------------------------------------------------
const VIEWS = { search: searchView, subs: subsView, sub: subView, saved: savedView, hidden: hiddenView, account: accountView, t: cardView, unsub: unsubView };
function route() {
  const [, a = '', b = ''] = location.hash.match(/^#\/?([^/]*)\/?(.*)$/) ?? [];
  return { view: VIEWS[a] ? a : 'search', arg: decodeURIComponent(b) };
}
let renderSeq = 0;
const BASE_TITLE = document.title;
const VIEW_TITLES = { subs: 'Підписки', sub: 'Підписка', saved: 'Обране', hidden: 'Сховані', account: 'Акаунт', unsub: 'Відписка від листа' };
/** Назва вкладки браузера: на картці – назва тендера (видно в історії й закладках), на інших – розділ. */
function pageTitle(view, arg) {
  const name = view === 't' ? (S.cardTitle?.id === arg ? S.cardTitle.text : '') : VIEW_TITLES[view];
  return name ? `${name.length > 90 ? name.slice(0, 89) + '…' : name} – Тендеролов` : BASE_TITLE;
}
async function render() {
  const my = ++renderSeq;
  const { view, arg } = route();
  const tab = view === 'sub' ? 'subs' : view === 'hidden' ? 'saved' : view === 't' || view === 'unsub' ? '' : view;
  for (const a of document.querySelectorAll('.tabs a')) {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  if (view !== 'search' && S.editing) { S.editing = null; S.draft = loadLocal('draft') ?? C.emptyCriteria(); }
  pushState(); // рідні панелі – одразу (розділ і «Назад»); дії картки – коли картку завантажено
  const slow = setTimeout(() => { if (my === renderSeq) main.replaceChildren(h('p', { class: 'loading' }, 'Завантаження…')); }, 200);
  try {
    const el = await VIEWS[view](arg);
    if (my !== renderSeq) return;
    main.replaceChildren(el);
    document.title = pageTitle(view, arg);
  } catch (e) {
    if (my !== renderSeq) return;
    main.replaceChildren(h('div', { class: 'panel' }, h('p', null, errorText(e)),
      h('button', { class: 'btn', type: 'button', onclick: render }, 'Спробувати ще раз')));
  } finally { clearTimeout(slow); if (my === renderSeq) pushState(); }
}

// --- Android-застосунок: рідні панелі й нагадування (Р-33; web/native.js → MainActivity) ------------------------
/** Розділи нижньої панелі; решта екранів – вкладені (у верхній панелі – «Назад»). */
const TOP_VIEWS = new Set(['search', 'subs', 'saved', 'account']);
const tabOf = (view) => (view === 'sub' ? 'subs' : view === 'hidden' ? 'saved' : view === 't' || view === 'unsub' ? '' : view);
let cardTools = null; // дії відкритої картки для верхньої панелі: {id, uaid, list(), run(id)}
/** Стан екрана для рідних панелей: розділ, назва, «Назад», дії картки, лічильники, підпис вкладки акаунта. */
function pushState() {
  if (!N.inApp) return;
  const { view, arg } = route();
  const editing = view === 'search' && !!S.editing;
  const card = view === 't' && cardTools?.id === arg ? cardTools : null;
  const title = view === 'sub' ? (S.subs?.find((x) => x.id === arg)?.name ?? 'Підписка')
    : view === 'hidden' ? 'Сховані'
      : view === 't' ? 'Тендер'
        : view === 'unsub' ? 'Відписка від листа'
          : editing ? 'Умови підписки' : 'Тендеролов';
  N.state({
    view, tab: tabOf(view), top: TOP_VIEWS.has(view) && !editing, title, subtitle: card?.uaid ?? '',
    actions: card ? card.list() : [],
    counts: { subs: freshCount(), saved: changedCount() },
    account: accountTab,
    refresh: view !== 'unsub',
  });
}

/** «Потягнути, щоб оновити» і «Оновити» в меню: підписки, обране й поточний розділ – заново з бази. */
let refreshing = null;
function refreshAll() {
  refreshing ??= (async () => {
    try {
      if (!cloud) { await boot(); return; }
      S.subs = null;
      await refreshSaved();
      await render();
      refreshFresh();
    } catch { /* помилку покаже сам розділ */ } finally { refreshing = null; N.send({ t: 'refreshed' }); }
  })();
  return refreshing;
}

/** Строки обраних тендерів – рідній частині для нагадувань. live – стислі картки з бази (liveRows). */
async function syncDeadlines(live = null) {
  if (!N.inApp || !cloud) return;
  const ids = [...S.saved];
  const rows = live ?? await liveRows(ids);
  if (rows.partial) return; // частину строків не отримали – краще лишити попередній список, ніж загубити нагадування
  N.deadlines(ids.map((id) => rows.get(id)).filter(Boolean).map((r) => ({
    id: r.id, uaid: r.tender_id ?? '', title: clip(r.title ?? '', 300), status: r.status ?? '',
    tenderEnd: Date.parse(r.tender_end ?? '') || 0, enquiryEnd: Date.parse(r.enquiry_end ?? '') || 0,
  })));
}
const laterDeadlines = debounce(() => syncDeadlines().catch(() => {}), 1500);

/** Нагадування: панель в «Акаунті» (kind 'panel') чи пропозиція в «Обраному» ('prompt'); лише в застосунку. */
function remindersBox(kind) {
  if (!N.inApp) return null;
  const el = h('div', { 'data-reminders': kind });
  drawReminders(el);
  return el;
}
const settingsBtn = () => h('button', { class: 'btn', type: 'button', onclick: () => N.notifySettings() }, 'Відкрити налаштування');
function drawReminders(el) {
  const n = S.notify;
  const put = (...kids) => el.replaceChildren(...kids.flat(Infinity).filter((k) => k != null && k !== false && k !== ''));
  if (el.dataset.reminders === 'prompt') {
    // у «Обраному» – пропозиція увімкнути (доки людина не відмовилась) або підказка, що сповіщення вимкнено в телефоні
    const off = !n || (n.want && n.allowed) || (!n.want && loadLocal('remindOffer') === 'no');
    el.className = off ? '' : 'notice';
    put(off ? [] : n.want
      ? [h('p', { style: 'margin:0 0 .5rem' }, 'Нагадування про строки увімкнено, але сповіщення Тендеролова вимкнено в налаштуваннях телефона.'), settingsBtn()]
      : [h('p', { style: 'margin:0 0 .5rem' }, 'Телефон може нагадати про строки цих тендерів – за добу і за 3 години до кінця подання пропозицій.'),
        h('div', { class: 'actions' },
          h('button', { class: 'btn primary', type: 'button', onclick: () => N.notify(true) }, 'Нагадувати'),
          h('button', { class: 'btn link', type: 'button', onclick: () => { saveLocal('remindOffer', 'no'); drawReminders(el); } }, 'Не треба'))]);
    return;
  }
  const box = h('input', { type: 'checkbox', checked: !!n?.want, disabled: !n, onchange: (e) => { e.target.disabled = true; N.notify(e.target.checked); } });
  el.className = 'panel';
  put(
    h('h2', null, 'Нагадування про строки'),
    h('p', null, 'Телефон нагадає про строки тендерів з «Обраного»: за добу і за 3 години до кінця подання пропозицій і за добу до кінця періоду уточнень. Натисніть на нагадування – відкриється картка тендера.'),
    h('label', { class: 'check' }, box, 'Нагадувати на цьому телефоні'),
    n?.want && !n.allowed && h('div', { class: 'notice' }, h('p', { style: 'margin:0 0 .5rem' }, 'Сповіщення Тендеролова вимкнено в налаштуваннях телефона – нагадування не з’являться.'), settingsBtn()),
    h('p', { class: 'hint' }, 'Перед нагадуванням застосунок звіряє строк з базою Тендеролова (вона оновлюється з Prozorro щогодини): якщо замовник продовжив строк, нагадає про новий. Перелік строків зберігається лише на телефоні і лише поки нагадування ввімкнено.'));
}
N.on('notify', (ev) => {
  const was = S.notify;
  S.notify = { want: !!ev.want, allowed: !!ev.allowed, canAsk: !!ev.canAsk };
  if (S.notify.want && !was?.want) syncDeadlines().catch(() => {}); // щойно ввімкнено (чи застосунок запущено з увімкненими) – строки обраних
  if (ev.result === 'denied') toast('Без дозволу на сповіщення телефон не зможе нагадати про строки.', { ms: 6000 });
  else if (was && !was.want && S.notify.want) toast(S.notify.allowed ? 'Нагадування про строки увімкнено.' : 'Нагадування увімкнено, але сповіщення вимкнено в налаштуваннях телефона.', { ms: 5000 });
  for (const el of document.querySelectorAll('[data-reminders]')) drawReminders(el);
});

// --- нові тендери за підписками (Пр-6): застосунок сам перевіряє підписки, сторінка лише передає умови ------------
let lastWatch = '';
/**
 * Підписки з умовами – рідній частині: лише в застосунку і лише коли сповіщення ввімкнено; той самий перелік удруге не
 * надсилаємо. seen – останній перегляд (з нього рахується «нове», як лічильник на вкладці); не переглядали – створення.
 */
function sendWatch() {
  if (!N.inApp || !S.watch?.want || !S.subs) return;
  const items = S.subs.map((s) => ({
    id: s.id, name: s.name, q: C.toQuery(C.fromSubscription(s)), seen: Date.parse(s.last_viewed_at ?? s.created_at ?? '') || 0,
  }));
  const json = JSON.stringify(items);
  if (json !== lastWatch && N.watchSubs(items)) lastWatch = json;
}

/** Сповіщення про нові тендери: панель в «Акаунті» (kind 'panel') чи пропозиція в «Підписках» ('prompt'); лише в застосунку. */
function watchBox(kind) {
  if (!N.inApp) return null;
  const el = h('div', { 'data-watch': kind });
  drawWatch(el);
  return el;
}
function drawWatch(el) {
  const n = S.watch;
  const put = (...kids) => el.replaceChildren(...kids.flat(Infinity).filter((k) => k != null && k !== false && k !== ''));
  if (el.dataset.watch === 'prompt') {
    const off = !n || (n.want && n.allowed) || (!n.want && loadLocal('watchOffer') === 'no');
    el.className = off ? '' : 'notice';
    put(off ? [] : n.want
      ? [h('p', { style: 'margin:0 0 .5rem' }, 'Сповіщення про нові тендери увімкнено, але сповіщення Тендеролова вимкнено в налаштуваннях телефона.'), settingsBtn()]
      : [h('p', { style: 'margin:0 0 .5rem' }, 'Телефон може сам повідомляти про нові тендери за цими підписками – приблизно раз на 3 години, не чекаючи листа.'),
        h('div', { class: 'actions' },
          h('button', { class: 'btn primary', type: 'button', onclick: () => N.watch(true) }, 'Повідомляти'),
          h('button', { class: 'btn link', type: 'button', onclick: () => { saveLocal('watchOffer', 'no'); drawWatch(el); } }, 'Не треба'))]);
    return;
  }
  const box = h('input', { type: 'checkbox', checked: !!n?.want, disabled: !n, onchange: (e) => { e.target.disabled = true; N.watch(e.target.checked); } });
  el.className = 'panel';
  put(
    h('h2', null, 'Нові тендери за підписками'),
    h('p', null, 'Телефон повідомить, коли за вашими підписками з’являться нові тендери: застосунок перевіряє їх приблизно раз на 3 години. Натисніть на сповіщення – відкриється підписка, де нові тендери позначено «нове».'),
    h('label', { class: 'check' }, box, 'Повідомляти на цьому телефоні'),
    n?.want && !n.allowed && h('div', { class: 'notice' }, h('p', { style: 'margin:0 0 .5rem' }, 'Сповіщення Тендеролова вимкнено в налаштуваннях телефона – повідомлень не буде.'), settingsBtn()),
    n?.want && S.subs && !S.subs.length && h('p', { class: 'hint' }, 'Підписок поки немає: сповіщення почнуться, щойно ви збережете пошук як підписку.'),
    h('p', { class: 'hint' }, 'Для перевірки застосунок надсилає до бази Тендеролова лише умови підписок – без адреси пошти й даних акаунта, тому рахує й сховані вами тендери. Перелік підписок зберігається лише на телефоні і лише поки сповіщення ввімкнено. Уночі (з 22:00 до 8:00) сповіщення приходять без звуку.'));
}
N.on('watch', (ev) => {
  const was = S.watch;
  S.watch = { want: !!ev.want, allowed: !!ev.allowed, canAsk: !!ev.canAsk };
  if (S.watch.want && !was?.want && cloud) {
    // щойно ввімкнено (чи застосунок запущено з увімкненими): застосунок міг стерти перелік – надіслати знову
    lastWatch = '';
    getSubs().then(sendWatch).catch(() => {});
  }
  if (ev.result === 'denied') toast('Без дозволу на сповіщення телефон не зможе повідомити про нові тендери.', { ms: 6000 });
  else if (was && !was.want && S.watch.want) {
    toast(S.watch.allowed ? 'Сповіщення про нові тендери увімкнено.' : 'Сповіщення увімкнено, але їх вимкнено в налаштуваннях телефона.', { ms: 5000 });
  }
  for (const el of document.querySelectorAll('[data-watch]')) drawWatch(el);
});

/** Смуга про правові документи (П-12): показуємо, доки на цьому пристрої не натиснули «Зрозуміло»; нова редакція – знову. */
function legalBar() {
  const kind = legalNotice(loadLocal('legal'));
  if (!kind || document.querySelector('.legal-bar')) return;
  const docs = [h('a', { href: 'terms.html' }, 'Умови користування'), ' і ', h('a', { href: 'privacy.html' }, 'Політику конфіденційності')];
  const bar = h('div', { class: 'legal-bar', role: 'note' },
    h('p', null, ...(kind === 'updated'
      ? ['Ми оновили ', ...docs, ` (редакція від ${LEGAL_DATE}). Продовжуючи користуватися Тендероловом, ви приймаєте нову редакцію.`]
      : ['Користуючись Тендероловом, ви приймаєте ', ...docs, ` (редакція від ${LEGAL_DATE}).`])),
    h('button', { class: 'btn', type: 'button', onclick: () => { saveLocal('legal', LEGAL_VERSION); bar.remove(); } }, 'Зрозуміло'));
  document.body.append(bar);
  // місце внизу сторінки під смугою: інакше вона закриває кінець списку й футер
  const room = () => document.documentElement.style.setProperty('--legal-h', bar.isConnected ? `${bar.offsetHeight + 16}px` : '0px');
  room();
  if (globalThis.ResizeObserver) new ResizeObserver(room).observe(bar);
  bar.querySelector('button').addEventListener('click', room);
}

async function boot() {
  legalBar();
  if (!globalThis.supabase?.createClient) {
    main.replaceChildren(h('p', { class: 'empty' }, 'Не вдалося завантажити сайт. Оновіть сторінку.'));
    return;
  }
  // без мережі (сайт відкрито з початкового екрана, оболонка – з кешу sw.js): пояснити й чекати на мережу
  if (navigator.onLine === false) {
    main.replaceChildren(h('div', { class: 'panel' }, h('h2', null, 'Немає інтернету'),
      h('p', null, 'Тендеролов покаже тендери, щойно з’явиться зв’язок. Збережені на пристрої файли (PDF, HTML, календар) відкриваються й без мережі.')));
    window.addEventListener('online', () => boot(), { once: true });
    return;
  }
  const sb = globalThis.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  // на локальному сервері (node web/dev-server.mjs) картка йде через його проксі, якщо не додано ?card=live
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !/[?&]card=live/.test(location.search);
  cloud = makeCloud(sb, local ? { cardUrl: `${location.origin}/dev/card` } : {});
  try {
    [S.methods, S.codes] = await Promise.all([
      fetch('data/methods.json?v=3d551a2c5132').then((r) => r.json()).catch(() => ({})),
      loadCodes(),
      cloud.start(),
    ]);
  } catch (e) {
    main.replaceChildren(h('div', { class: 'panel' }, h('p', null, errorText(e)),
      h('button', { class: 'btn', type: 'button', onclick: boot }, 'Спробувати ще раз')));
    return;
  }
  updateAccountTab();
  cloud.onChange(() => { updateAccountTab(); refreshSaved(); });
  window.addEventListener('hashchange', () => { render(); main.focus({ preventScroll: true }); window.scrollTo(0, 0); });
  if (!cloud.fresh()) await refreshSaved(); // перший візит: у нового гостя обраного немає – одразу до результатів
  render();
  refreshFresh();
  loadDk().catch(() => {});
  // робота як застосунок (PWA): sw.js є лише в зібраному сайті (scripts/build-site.mjs); на локальному сервері не реєструємо
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !N.inApp) navigator.serviceWorker.register('sw.js').catch(() => {});
  N.send({ t: 'ready' }); // Android-застосунок: прибрати прелоад
  N.notifyGet(); // і стан нагадувань про строки
  N.watchGet(); // і сповіщень про нові тендери
}

// меню (details.menu): відкрите не має вилазити за край екрана (на телефоні меню календаря на сайті – на 47 px за лівим краєм,
// перевірка 18.12.2026) – зсунути всередину; закрите – повернути типове положення
document.addEventListener('toggle', (e) => {
  const m = e.target;
  if (!(m instanceof HTMLDetailsElement) || !m.classList.contains('menu')) return;
  const list = m.querySelector('.menu-list');
  if (!list) return;
  list.style.transform = '';
  if (!m.open) return;
  const r = list.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  const dx = r.left < 8 ? 8 - r.left : r.right > vw - 8 ? vw - 8 - r.right : 0;
  if (dx) list.style.transform = `translateX(${Math.round(dx)}px)`;
}, true);

// меню (details.menu): закривати кліком поза ним і клавішею Esc; відкрите одне за раз
document.addEventListener('click', (e) => {
  for (const m of document.querySelectorAll('details.menu[open]')) if (!m.contains(e.target)) m.open = false;
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  for (const m of document.querySelectorAll('details.menu[open]')) { m.open = false; m.querySelector('summary')?.focus(); }
});

// Android-застосунок, кнопка «Назад»: спершу закрити відкрите меню, потім – до попереднього розділу;
// на головній (пошук) – false, і застосунок спитає, чи вийти
N.handle({
  back() {
    const open = document.querySelectorAll('details.menu[open]');
    if (open.length) { for (const m of open) m.open = false; return true; }
    // «Умови підписки» (редагування на сторінці пошуку, адреса та сама – #/): назад до підписок, а не вихід
    if (S.editing && route().view === 'search') {
      if (history.length > 1) history.back(); else { S.editing = null; S.draft = loadLocal('draft') ?? C.emptyCriteria(); location.hash = '#/subs'; }
      return true;
    }
    if (!location.hash || location.hash === '#' || location.hash === '#/') return false;
    if (history.length > 1) history.back(); else location.hash = '#/';
    return true;
  },
  // нижня панель розділів: повторне натискання на відкритий розділ – угору сторінки
  go(hash) {
    for (const m of document.querySelectorAll('details.menu[open]')) m.open = false;
    const cur = !location.hash || location.hash === '#' ? '#/' : location.hash;
    if (cur === hash) window.scrollTo({ top: 0, behavior: 'smooth' }); else location.hash = hash;
    return true;
  },
  // дія верхньої панелі (картка тендера)
  action(id) {
    if (route().view === 't' && cardTools?.id === route().arg) cardTools.run(id);
    return true;
  },
  refresh() { refreshAll(); return true; },
});

boot();
