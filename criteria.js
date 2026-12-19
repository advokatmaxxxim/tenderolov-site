// Критерії підписки і формати показу – чисті функції без DOM і мережі (тести: test/web-criteria.test.js).
// Ті самі обмеження, що в базі (supabase/migrations/0005_users.sql), щоб помилку було видно ще у формі.
import { highlightRegexps, LETTER_RE } from './search-forms.js?v=3d551a2c5132';

export const LIMITS = Object.freeze({ words: 30, cpv: 50, regions: 30, methods: 20, buyers: 100, name: 100 });

/** Регіони так, як їх пише Prozorro (Р-21: без нормалізації; 26 значень у даних на 05.12.2026). */
export const REGIONS = Object.freeze([
  'м. Київ', 'Вінницька область', 'Волинська область', 'Дніпропетровська область', 'Донецька область',
  'Житомирська область', 'Закарпатська область', 'Запорізька область', 'Івано-Франківська область',
  'Київська область', 'Кіровоградська область', 'Луганська область', 'Львівська область',
  'Миколаївська область', 'Одеська область', 'Полтавська область', 'Рівненська область',
  'Сумська область', 'Тернопільська область', 'Харківська область', 'Херсонська область',
  'Хмельницька область', 'Черкаська область', 'Чернівецька область', 'Чернігівська область',
  'м. Севастополь',
]);

/** Порожні критерії (значення за замовчуванням форми). */
export function emptyCriteria() {
  return { keywords: [], keywords_all: false, minus_words: [], cpv: [], regions: [], method_types: [], value_min: null, value_max: null,
    buyers_include: [], buyers_exclude: [], only_open: true };
}

/**
 * Розбити рядок, який людина ввела в поле ключових слів, на окремі ключові слова.
 * Кома, крапка з комою і новий рядок розділяють слова; фраза чи слово в лапках лишається в лапках – так база
 * знає, що потрібен точний збіг, а не всі форми слова (0015). Повтори (без урахування регістру) відкидаються.
 */
export function parseWords(input) {
  const out = [];
  const seen = new Set();
  const s = String(input ?? '');
  const re = /"([^"]*)"|«([^»]*)»|([^,;\n"«»]+)/g;
  let m;
  while ((m = re.exec(s))) {
    const quoted = m[1] ?? m[2];
    let w = (quoted ?? m[3]).replace(/\s+/g, ' ').trim();
    if (!w) continue;
    if (quoted != null) w = `"${w}"`;
    const key = w.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(w);
  }
  return out;
}

/** Ключові слова назад у рядок для поля вводу. */
export const joinWords = (list) => (list ?? []).join(', ');

/** Коди ДК 021 з тексту: «45230000-8», «4523», «09130000» -> лише цифри 2–8 знаків, без повторів. */
export function parseCpv(input) {
  const out = [];
  for (const m of String(input ?? '').matchAll(/\d{2,8}(?:-\d)?/g)) {
    const code = m[0].split('-')[0];
    if (!out.includes(code)) out.push(code);
  }
  return out;
}

/** ЄДРПОУ з тексту: усі групи по 8 цифр. */
export function parseEdrpou(input) {
  const out = [];
  for (const m of String(input ?? '').matchAll(/(?<!\d)\d{8}(?!\d)/g)) if (!out.includes(m[0])) out.push(m[0]);
  return out;
}

/** Сума з поля вводу: «1 500 000», «1500000,50», «1,5 млн» -> число або null; некоректне -> NaN. */
export function parseAmount(input) {
  let s = String(input ?? '').trim().toLowerCase().replace(/\s| |грн\.?/g, '');
  if (s === '') return null;
  let mul = 1;
  if (/млн$/.test(s)) { mul = 1e6; s = s.replace(/млн$/, ''); } else if (/тис\.?$/.test(s)) { mul = 1e3; s = s.replace(/тис\.?$/, ''); }
  s = s.replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
  return Math.round(Number(s) * mul * 100) / 100;
}

/**
 * Перевірка критеріїв перед збереженням підписки (ті самі правила, що в базі).
 * @returns {string[]} повідомлення українською; порожній список – усе гаразд.
 */
export function validate(c, { name } = {}) {
  const e = [];
  if (name !== undefined) {
    const n = String(name ?? '').trim();
    if (!n) e.push('Дайте підписці назву.');
    else if (n.length > LIMITS.name) e.push(`Назва – до ${LIMITS.name} символів.`);
  }
  const words = (k, label) => {
    const list = c[k] ?? [];
    if (list.length > LIMITS.words) e.push(`${label}: не більше ${LIMITS.words}.`);
    const short = list.filter((w) => w.replace(/"/g, '').trim().length < 2);
    if (short.length) e.push(`${label}: кожне – щонайменше 2 символи.`);
    if (list.some((w) => w.length > 200)) e.push(`${label}: кожне – до 200 символів.`);
  };
  words('keywords', 'Ключові слова');
  words('minus_words', 'Мінус-слова');
  if ((c.cpv ?? []).length > LIMITS.cpv) e.push(`Коди ДК 021: не більше ${LIMITS.cpv}.`);
  if ((c.cpv ?? []).some((x) => !/^\d{2,8}$/.test(x))) e.push('Коди ДК 021 – від 2 до 8 цифр.');
  if ((c.regions ?? []).length > LIMITS.regions) e.push(`Регіони: не більше ${LIMITS.regions}.`);
  if ((c.method_types ?? []).length > LIMITS.methods) e.push(`Види процедур: не більше ${LIMITS.methods}.`);
  for (const k of ['buyers_include', 'buyers_exclude']) {
    if ((c[k] ?? []).length > LIMITS.buyers) e.push(`Замовники: не більше ${LIMITS.buyers}.`);
    if ((c[k] ?? []).some((x) => !/^\d{8}$/.test(x))) e.push('Код ЄДРПОУ – 8 цифр.');
  }
  for (const k of ['value_min', 'value_max']) {
    if (Number.isNaN(c[k])) e.push('Вартість – число, наприклад 150000 або 1,5 млн.');
    else if (c[k] != null && c[k] < 0) e.push('Вартість не може бути від’ємною.');
  }
  if (c.value_min != null && c.value_max != null && !Number.isNaN(c.value_min) && !Number.isNaN(c.value_max) && c.value_min > c.value_max) {
    e.push('Вартість «від» більша за «до».');
  }
  if (name !== undefined && !(c.keywords?.length || c.cpv?.length || c.buyers_include?.length || c.regions?.length)) {
    e.push('Додайте хоча б одне: ключові слова, коди ДК 021, регіон або замовника.');
  }
  return [...new Set(e)];
}

/** Критерії для search_tenders: лише непорожні поля (null і [] не передаємо). */
export function toQuery(c, extra = {}) {
  const q = {};
  for (const [k, v] of Object.entries(c ?? {})) {
    if (v === false) continue; // keywords_all: false – як не вказано; only_open – нижче
    if (Array.isArray(v) ? v.length : v != null && !Number.isNaN(v)) q[k] = v;
  }
  q.only_open = c?.only_open !== false;
  return { ...q, ...extra };
}

/** Підписка з бази -> критерії форми. */
export function fromSubscription(s) {
  const c = emptyCriteria();
  for (const k of Object.keys(c)) if (s?.[k] !== undefined && s[k] !== null) c[k] = k.startsWith('value_') ? Number(s[k]) : s[k];
  return c;
}

// --- формати ---------------------------------------------------------------------------------------

/**
 * Часовий пояс Києва для Intl. «Europe/Kyiv» – назва з tzdata 2022b; старіші рушії її не знають і кидають RangeError
 * «Invalid time zone» (так було у WebView 91 на Android 12 – пошук не показував жодного тендера), а знають лише «Europe/Kiev».
 */
export function pickKyivZone(make = (tz) => new Intl.DateTimeFormat('en-GB', { timeZone: tz })) {
  try { make('Europe/Kyiv'); return 'Europe/Kyiv'; } catch { return 'Europe/Kiev'; }
}
export const KYIV = pickKyivZone();
const CURRENCY = { UAH: 'грн', USD: 'дол. США', EUR: 'євро' };

/** «1 234 567,89 грн з ПДВ»; без суми – «вартість не вказана». */
export function formatMoney(amount, currency, vat) {
  if (amount == null || amount === '') return 'вартість не вказана';
  const n = Number(amount);
  const s = new Intl.NumberFormat('uk-UA', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }).format(n);
  const cur = CURRENCY[currency] ?? currency ?? '';
  const tax = vat === true ? ' з ПДВ' : vat === false ? ' без ПДВ' : '';
  return `${s} ${cur}${tax}`.replace(/\s+/g, ' ').trim();
}

/** Дата й час за Києвом: «21.12.2026, 00:00». */
export function formatKyiv(iso, { time = true } = {}) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const opt = { timeZone: KYIV, day: '2-digit', month: '2-digit', year: 'numeric', ...(time ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}) };
  return new Intl.DateTimeFormat('uk-UA', opt).format(d).replace(/\s?р\.?/, '');
}

/** Скільки лишилося до строку: «залишилось 3 дні», «залишилось 5 год», «строк минув». */
export function timeLeft(iso, now = Date.now()) {
  if (!iso) return '';
  const ms = new Date(iso).getTime() - now;
  if (Number.isNaN(ms)) return '';
  if (ms <= 0) return 'строк минув';
  const h = Math.floor(ms / 3_600_000);
  if (h < 1) return 'залишилось менше години';
  if (h < 48) return `залишилось ${h} ${plural(h, 'година', 'години', 'годин')}`;
  const d = Math.floor(h / 24);
  return `залишилось ${d} ${plural(d, 'день', 'дні', 'днів')}`;
}

/**
 * Строк для «квитка» (Р-25): band – колір (far – тиждень і більше, week – 3–6 днів, near – до 3 днів, crit – до доби,
 * over – минув); num і unit – велике число й підпис («12» «днів», «21» «година»); short – «21.12, 00:00» без року;
 * lastDay – строк рівно о 00:00 за Києвом означає, що подати можна до кінця попереднього дня («20.12»), інакше ''.
 */
export function deadline(iso, now = Date.now()) {
  const t = new Date(iso ?? '').getTime();
  if (Number.isNaN(t)) return null;
  const h = (t - now) / 3_600_000;
  const band = h <= 0 ? 'over' : h < 24 ? 'crit' : h < 72 ? 'near' : h < 168 ? 'week' : 'far';
  const [date, time] = formatKyiv(iso).split(', ');
  const short = `${date.slice(0, 5)}, ${time}`;
  const lastDay = time === '00:00' ? formatKyiv(new Date(t - 60_000).toISOString(), { time: false }).slice(0, 5) : '';
  if (h <= 0) return { band, num: '', unit: 'строк минув', short, lastDay };
  if (h < 1) return { band, num: '<1', unit: 'години', short, lastDay };
  if (h < 48) { const n = Math.floor(h); return { band, num: String(n), unit: plural(n, 'година', 'години', 'годин'), short, lastDay }; }
  const d = Math.floor(h / 24);
  return { band, num: String(d), unit: plural(d, 'день', 'дні', 'днів'), short, lastDay };
}

/** Сума окремо від підпису – для колонки «Сума»: {amount: «1 234 567,89», unit: «грн з ПДВ»}; без суми – null. */
export function moneyParts(amount, currency, vat) {
  if (amount == null || amount === '') return null;
  const n = Number(amount);
  const s = new Intl.NumberFormat('uk-UA', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }).format(n);
  const tax = vat === true ? 'з ПДВ' : vat === false ? 'без ПДВ' : '';
  return { amount: s, unit: [CURRENCY[currency] ?? currency ?? '', tax].filter(Boolean).join(' ') };
}

/** Коди мов у критеріях Prozorro («мова документів пропозиції» тощо; ISO 639-2) – назвою; інше – null. */
const LANGS = { ukr: 'українська', eng: 'англійська', deu: 'німецька', ger: 'німецька', fra: 'французька', fre: 'французька', pol: 'польська' };
export const langName = (code) => LANGS[String(code ?? '').trim().toLowerCase()] ?? null;

export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}

/**
 * Назви, що відрізняються від довідника Prozorro: «Запит (ціни) пропозицій» у Порядку формування та використання
 * електронного каталогу (постанова КМУ № 822, п. 56–57) називається «запит пропозицій постачальників» (Cowork 07.12.2026, 0.2);
 * без «(електронний каталог)» – рішення Максима 07.12.2026: інших видів з такою назвою в довіднику немає.
 */
export const METHOD_LABELS = Object.freeze({ priceQuotation: 'Запит пропозицій постачальників' });
/** Назва виду процедури: METHOD_LABELS, інакше довідник Prozorro (web/data/methods.json); невідомий – код як є. */
export const methodName = (methods, type) => METHOD_LABELS[type] ?? methods?.[type]?.name ?? type ?? '';

/** Види процедур для вибору у формі: лише ті, що можуть бути в базі (не «limited»). */
export function selectableMethods(methods) {
  return Object.entries(methods ?? {})
    .filter(([, v]) => v.method !== 'limited')
    .map(([k]) => ({ id: k, name: methodName(methods, k) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'uk'));
}

/** Пошук у ДК 021 ([[код, назва]]): за початком коду або за словами назви; не більше limit. */
export function searchCpv(list, query, limit = 30) {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return [];
  const digits = q.replace(/[^\d]/g, '');
  if (/^\d[\d\s-]*$/.test(q)) return list.filter(([code]) => code.startsWith(digits)).slice(0, limit);
  const words = q.split(/\s+/).filter((w) => w.length >= 2);
  if (!words.length) return [];
  return list.filter(([, name]) => { const n = name.toLowerCase(); return words.every((w) => n.includes(w)); }).slice(0, limit);
}

/** Код для збереження з коду довідника: «45230000-8» -> «4523» (хвостові нулі – «будь-який підкод»). */
export function cpvPrefix(code) {
  const d = String(code ?? '').split('-')[0].replace(/\D/g, '').slice(0, 8);
  const t = d.replace(/0+$/, '');
  return t.length >= 2 ? t : d.slice(0, 2);
}

/** Посилання на тендер на prozorro.gov.ua за номером UA-…. */
export const prozorroUrl = (tenderId) => `https://prozorro.gov.ua/tender/${encodeURIComponent(tenderId)}`;

/** Приклади запитів для нового відвідувача (Пр-9). */
export const EXAMPLES = Object.freeze(['генератор', 'паливо', 'ремонт доріг']);

/** Адреса пошти – та сама перевірка, що в cloud.requestCode. */
export const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s ?? '').trim());

/** Номер тендера серед ключових слів (UA-РРРР-ММ-ДД-NNNNNN, з літерою чи без) – як у Prozorro, з «-a», якщо літеру не ввели. */
export function tenderIdOf(keywords) {
  for (const k of keywords ?? []) {
    for (const p of String(k).replace(/"/g, ' ').split(/\s+/)) {
      const m = /^ua-(\d{4}-\d{2}-\d{2}-\d{6})(-[a-z])?$/i.exec(p);
      if (m) return `UA-${m[1]}${(m[2] ?? '-a').toLowerCase()}`;
    }
  }
  return null;
}

// Поширені в запитах російські слова – українською, як пише Prozorro (Пр-9).
const RU_UK = Object.freeze({
  щебень: 'щебінь', песок: 'пісок', уголь: 'вугілля', топливо: 'паливо', дизельное: 'дизельне', бумага: 'папір', сахар: 'цукор',
  хлеб: 'хліб', мясо: 'м’ясо', овощи: 'овочі', фрукты: 'фрукти', мебель: 'меблі', компьютер: 'комп’ютер', компьютеры: 'комп’ютери',
  лекарства: 'ліки', медикаменты: 'медикаменти', строительство: 'будівництво', строительные: 'будівельні', услуги: 'послуги',
  охрана: 'охорона', уборка: 'прибирання', питание: 'харчування', продукты: 'продукти', канцтовары: 'канцтовари', запчасти: 'запчастини',
  краска: 'фарба', одежда: 'одяг', обувь: 'взуття', спецодежда: 'спецодяг', оборудование: 'обладнання', электроэнергия: 'електроенергія',
  вывоз: 'вивезення', мусор: 'сміття', мусора: 'сміття', отходов: 'відходів', кирпич: 'цегла', доски: 'дошки', древесина: 'деревина',
  яйца: 'яйця', картофель: 'картопля', мука: 'борошно', соль: 'сіль', автомобиль: 'автомобіль', автомобили: 'автомобілі',
  текущий: 'поточний', капитальный: 'капітальний', медицинские: 'медичні', изделия: 'вироби', средства: 'засоби', моющие: 'мийні',
  дорог: 'доріг', стройматериалы: 'будматеріали', питьевая: 'питна',
});
const RU_LETTERS = { ы: 'и', Ы: 'И', э: 'е', Э: 'Е', ъ: '’', Ъ: '’', ё: 'е', Ё: 'Е' };

/** Ключові слова, схожі на російське написання: [{from, to}] – як їх, імовірно, написано в Prozorro. */
export function ukrainianHint(keywords) {
  const out = [];
  for (const k of keywords ?? []) {
    const to = String(k).split(/(\s+|")/).map((w) => RU_UK[w.toLowerCase()] ?? w.replace(/[ыЫэЭъЪёЁ]/g, (ch) => RU_LETTERS[ch])).join('');
    if (to !== k) out.push({ from: k, to });
  }
  return out;
}
// Сторінок тендерів на DoZorro більше немає: dozorro.org/tender/<номер> – «Не знайдено» (перевірка Максима 06.12.2026),
// тож посилання на DoZorro не даємо; аналітика замовника – BI Prozorro (web/help.js).

const APOS = /['’ʼ‘`´]/g;

/**
 * Де в тексті підсвітити ключові слова: [[початок, кінець), ...] за зростанням, без перетинів.
 * Ті самі правила, що в пошуку бази (web/search-forms.js, 0015): без урахування регістру й апострофів, слово – у своїх
 * формах (бензину → бензин, бензиновий), фраза в лапках – ціла; частини коротші за 2 символи не підсвічуються.
 * Збіг підсвічується до кінця слова: «генератор» у «електрогенератора» – «генератора».
 */
export function highlightRanges(text, keywords) {
  const s = String(text ?? '');
  let norm = '';
  const map = [];
  for (let i = 0; i < s.length; i++) {
    if (APOS.test(s[i])) { APOS.lastIndex = 0; continue; }
    APOS.lastIndex = 0;
    const low = s[i].toLowerCase();
    norm += low.length === 1 ? low : s[i];
    map.push(i);
  }
  const ranges = [];
  for (const re of highlightRegexps(keywords)) {
    for (const m of norm.matchAll(re)) {
      if (!m[0]) continue;
      let end = m.index + m[0].length;
      while (end < norm.length && LETTER_RE.test(norm[end])) end++;
      ranges.push([map[m.index], map[end - 1] + 1]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const out = [];
  for (const r of ranges) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]); else out.push([...r]);
  }
  return out;
}
