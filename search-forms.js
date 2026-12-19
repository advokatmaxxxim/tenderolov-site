// Пошук за словоформами (Пр-1, Пр-2; рішення Максима 08.12.2026) – спільні правила для бази й сайту.
// База будує з них умову пошуку (supabase/migrations/0015_search_forms.sql, search_part_cond), сайт – підсвічування.
// Тест test/search-forms.test.js звіряє, що SQL і цей модуль дають однакові правила й умови для тих самих слів.
//
// Частина запиту (слово після нормалізації, як search_norm: нижній регістр, без апострофів):
// - номер тендера UA-РРРР-ММ-ДД-NNNNNN(-x) – пошук за номером (без останньої літери – будь-яка);
// - 8 цифр (можна з контрольною: 31120000-3) – ЄДРПОУ замовника, точний код ДК 021 або ці цифри в тексті;
// - не лише кирилиця (латиниця, цифри, дефіс) – частина тексту, як було (Р-20);
// - перша частина складного слова (авто, газо, термо, спец…) – початок слова: «авто» знайде «автомобіль»;
// - кирилиця від 5 літер – без відмінкового закінчення: основа від 5 літер – частина слова (знайде й
//   «електрогенератора»), основа з 4 літер – лише цілі форми слова (щоб «крупа» не знаходила «крупний»);
// - кирилиця до 4 літер – лише цілі форми слова з початку слова: «шини» не знайде «машини», «мед» – «медичний»,
//   «сир» – «сировину»; прикметники від самого слова – так («газовий», «мясні», «сирний»);
// - чергування й випадні голосні в останньому складі: папір – паперу, щебінь – щебеню, засоби – засіб,
//   пісок – піску, котел – котла; такі варіанти – лише цілими формами слова, щоб «ремінь» не знайшов «ремонт»,
//   а в коротких словах – без прикметників («стіл» не знайде «столова картопля», «сіль» – «соляна кислота»).
// Фраза чи слово в лапках – точний збіг частини тексту, як було.

/** Символи слова: усе інше – межа слова (пробіл, дефіс, крапка, лапки…). Текст уже в нижньому регістрі. */
export const LETTERS = '0-9a-zа-яёіїєґ';
const VOWELS = 'аяиіїуюоеєыэё';
const CYR = /^[а-яёіїєґ]+$/;

/** Закінчення, які відкидаємо в слові від 5 літер (найдовші перевіряються першими); основа – не коротша за 4 літери. */
export const ENDINGS = ['ами', 'ями', 'ові', 'еві', 'єві', 'ого', 'ому', 'ими', 'іми',
  'ах', 'ях', 'ам', 'ям', 'ів', 'їв', 'ей', 'ом', 'ем', 'єм', 'ою', 'ею', 'єю', 'ий', 'ій', 'ої', 'их', 'іх', 'ім', 'им',
  'а', 'я', 'у', 'ю', 'і', 'ї', 'и', 'е', 'є', 'о', 'ь'];
/** Закінчення іменника для цілих форм слова (і саме слово без закінчення). Без «-ові»: воно збігається з прикметниками
 * («столові яйця», «паперові пакети»), а давальний відмінок у тендерах рідкісний. */
export const NOUN = ['а', 'я', 'и', 'і', 'ї', 'у', 'ю', 'о', 'е', 'є', 'ь', 'ою', 'ею', 'єю', 'ам', 'ям', 'ами', 'ями',
  'ах', 'ях', 'ів', 'їв', 'ей', 'ом', 'ем', 'єм'];
/** Закінчення, після яких слово – напевно прикметник: тоді й основа з 4 літер шукається в прикметникових формах. */
export const ADJ_ONLY = ['ий', 'ій', 'ого', 'ому', 'им', 'ім', 'их', 'іх', 'ими', 'іми', 'ої'];
/** Прикметник від основи: необов’язковий суфікс + закінчення (паперові, щебеневий, дровяні, газовий). */
export const ADJ_SUFFIX = ['ов', 'ев', 'єв', 'ян', 'ин'];
export const ADJ_END = ['ий', 'ій', 'а', 'я', 'е', 'є', 'і', 'ї', 'у', 'ю', 'ого', 'ього', 'ому', 'ьому', 'им', 'ім', 'их', 'іх',
  'ими', 'іми', 'ої', 'ьої', 'ою', 'ьою'];
/** Після суфікса «н» – лише тверді закінчення (мясні, сирний, водні): «водню» (пероксид водню) – не «вода». */
export const ADJ_HARD = ['ий', 'а', 'е', 'і', 'у', 'ого', 'ому', 'им', 'ім', 'их', 'ими', 'ої', 'ою'];
/** Перші частини складних слів: «автошини», «електроплита», «спецодяг», «газоблок» – як початок слова. */
export const COMPOUND = ['авто', 'електро', 'мото', 'вело', 'фото', 'відео', 'радіо', 'теле', 'термо', 'гідро', 'агро', 'біо',
  'мікро', 'міні', 'напів', 'енерго', 'тепло', 'водо', 'газо', 'бензо', 'спец', 'пожежо', 'сантех'];

const TENDER_ID = /^ua-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{6}(-[a-z])?$/;
const CODE8 = /^[0-9]{8}(-[0-9])?$/;

// Альтернативи: довші першими (однаково для JS і PostgreSQL), без повторів.
const alt = (xs) => [...new Set(xs)].sort((a, b) => b.length - a.length || (a < b ? -1 : a > b ? 1 : 0)).join('|');
const NOT_L = '[^0-9a-zа-яёіїєґ]'; // не літера слова: [^LETTERS]
// Частини виразів рахуються при першому виклику: модуль без обчислень на верхньому рівні вирізається зі збірок,
// яким він не потрібен (функції digest і unsubscribe беруть з web/criteria.js лише формати).
let parts;
const P = () => (parts ??= {
  NOUN_RE: `(${alt(NOUN)})`,
  FORMS_RE: `(${alt(NOUN)}|(${alt(ADJ_SUFFIX)})?(${alt(ADJ_END)})|н(${alt(ADJ_HARD)}))`,
  COMP: alt(COMPOUND),
});

/** Основа слова і відкинуте закінчення ('' – нічого не відкинуто). Лише кириличне слово від 5 літер. */
export function stemInfo(w) {
  if (w.length < 5 || !CYR.test(w)) return { s: w, e: '' };
  for (const e of [...ENDINGS].sort((a, b) => b.length - a.length)) if (w.endsWith(e) && w.length - e.length >= 4) return { s: w.slice(0, -e.length), e };
  return { s: w, e: '' };
}
export const stem = (w) => stemInfo(w).s;

const vowel = (ch) => !!ch && VOWELS.includes(ch);
const cons = (ch) => !!ch && !vowel(ch) && ch !== 'ь' && ch !== 'й';

/**
 * Варіанти основи з чергуванням у кінці (усі шукаються лише цілими формами слова):
 * - слово без закінчення (чи лише без «ь»): і → о (у довгих словах і → е) перед 1–2 приголосними в кінці
 *   (папір → папер, щебін(ь) → щебен, сіл(ь) → сол) і випадний голосний у довгих (пісок → піск, котел → котл, кисен(ь) → кисн);
 * - довге слово з відкинутим закінченням: о, е → і (паперу → папір, засобів → засіб, дороги → доріг)
 *   і вставний голосний перед к, л, р, н, ц (піску → пісок, котла → котел, цукру → цукор, кисню → кисен(ь)).
 */
export function variants(s, e, long) {
  const out = [];
  const bare = e === '' || e === 'ь'; // слово без закінчення (називний відмінок): папір, щебінь, пісок
  if (bare) {
    const a = s.match(new RegExp(`^(.*[^${VOWELS}ь])і([^${VOWELS}ь]{1,2})$`));
    if (a) { out.push(a[1] + 'о' + a[2]); if (long) out.push(a[1] + 'е' + a[2]); }
  }
  if (long && !bare) {
    const r = s.match(new RegExp(`^(.*[^${VOWELS}ь])[ое]([^${VOWELS}ь]{1,2})$`));
    if (r) out.push(r[1] + 'і' + r[2]);
    const n = s.length;
    if ('клрнц'.includes(s[n - 1]) && cons(s[n - 2]) && vowel(s[n - 3])) out.push(s.slice(0, -1) + 'о' + s[n - 1], s.slice(0, -1) + 'е' + s[n - 1]);
  }
  if (long && bare) {
    const f = s.match(new RegExp(`^(.*[^${VOWELS}ь])[ое]([^${VOWELS}ьй])$`));
    if (f && (f[1] + f[2]).length >= 4) out.push(f[1] + f[2]);
  }
  return [...new Set(out)].filter((v) => v !== s && v.length >= 3);
}

/** Як база (search_like): частина тексту з екрануванням \ % _. */
export const likePattern = (p) => '%' + p.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_') + '%';

/**
 * Правило для однієї частини запиту (null – частину пропущено: коротша за 2 символи). Поля – як у search_part_rule:
 * - tender: ids – номери, як у базі (UA-…-a);
 * - code: code – 8 цифр, cpv – коди ДК з контрольною цифрою, like – шаблон для тексту;
 * - text: like;
 * - prefix: prefix – початок слова (перші частини складних слів), like – шаблон для попереднього відбору;
 * - stem, forms, short: stem – основа, like – основа як частина слова (лише stem), forms – основи цілими формами
 *   (adj – і прикметниковими), nforms – основи лише з закінченнями іменника, bare – закінчення необов’язкове.
 */
export function partRule(x) {
  if (x.length < 2) return null;
  if (TENDER_ID.test(x)) {
    const n = 'UA' + x.slice(2);
    return { kind: 'tender', ids: x.length > 20 ? [n] : Array.from({ length: 26 }, (_, i) => `${n}-${String.fromCharCode(97 + i)}`) };
  }
  if (CODE8.test(x)) {
    const d = x.slice(0, 8);
    return { kind: 'code', code: d, cpv: x.length > 8 ? [x] : Array.from({ length: 10 }, (_, i) => `${d}-${i}`), like: likePattern(x) };
  }
  if (!CYR.test(x)) return { kind: 'text', like: likePattern(x) };
  // перша частина складного слова («авто», «газо», «термо», «спец») – початок будь-якого слова: автомобіль, газоблок
  if (COMPOUND.includes(x)) return { kind: 'prefix', prefix: x, like: likePattern(x) };
  if (x.length >= 5) {
    const { s, e } = stemInfo(x);
    const v = variants(s, e, true);
    if (s.length >= 5) return { kind: 'stem', stem: s, like: likePattern(s), forms: v, nforms: [], adj: true, bare: true };
    // основа з 4 літер: «столи» – лише форми іменника (не «столова картопля»), «мясні», «мийні» – і прикметника;
    // «сталь» без «ь» – «стал»: закінчення обов’язкове
    return { kind: 'forms', stem: s, forms: [s, ...v], nforms: [], adj: s.endsWith('н') || ADJ_ONLY.includes(e), bare: e !== 'ь' };
  }
  const s = x.length === 4 && 'аяиіїуюоеєь'.includes(x[3]) ? x.slice(0, 3) : x;
  // «сіль» без «ь» – «сіл» (родовий від «село»): у такого слова основа без закінчення не шукається;
  // чергування – лише в називному відмінку з кінцевим приголосним: сіль → солі, стіл → столи (а не ліки → «лок»)
  const v = s === x || x.endsWith('ь') ? variants(s, '', false) : [];
  return { kind: 'short', stem: s, forms: [s], nforms: v, adj: true, bare: !x.endsWith('ь') };
}

/** Регулярний вираз правила: sql – для бази (межа слова – символ), js – для підсвічування (межа – lookbehind/lookahead). */
export function partRe(r, js = false) {
  if (r.kind === 'prefix') return js ? `(?<=^|${NOT_L})(${r.prefix})` : `(^|${NOT_L})(${r.prefix})`;
  // частини складних слів – лише для основ від 4 літер: у коротких основ («шин», «лік») попередній фільтр like
  // лишає тисячі рядків, і довгий вираз подвоює час
  const { NOUN_RE, FORMS_RE, COMP } = P();
  const left = r.kind === 'short' ? NOT_L : `${NOT_L}|${COMP}`;
  const one = (words, adj) => {
    const ends = (adj ? FORMS_RE : NOUN_RE) + (r.bare ? '?' : '');
    return js ? `(?<=^|${left})(${alt(words)})${ends}(?=$|${NOT_L})` : `(^|${left})(${alt(words)})${ends}($|${NOT_L})`;
  };
  const out = [];
  if (r.forms?.length) out.push(one(r.forms, r.adj));
  if (r.nforms?.length) out.push(one(r.nforms, false));
  return out.length ? out.join('|') : null;
}

/** Літерал SQL – як format('%L') у PostgreSQL: зі зворотною скісною – у формі E'…' з подвоєними \. */
const q = (s) => (s.includes('\\') ? `E'${s.replace(/\\/g, '\\\\').replace(/'/g, "''")}'` : `'${s.replace(/'/g, "''")}'`);
const arr = (xs) => q(`{${xs.join(',')}}`); // текстовий масив з простих значень (цифри, літери, дефіс)

/** Умова SQL для частини – дослівно та, яку будує search_part_cond у базі (тест відповідності). */
export function partSql(x) {
  const r = partRule(x);
  if (!r) return null;
  if (r.kind === 'tender') return r.ids.length === 1 ? `(t.tender_id = ${q(r.ids[0])})` : `(t.tender_id = any (${arr(r.ids)}::text[]))`;
  // три умови через індекси: ЄДРПОУ (btree), код ДК (gin за масивом cpv), цифри в тексті (триграми)
  if (r.kind === 'code') return `(t.buyer_edrpou = ${q(r.code)} or t.cpv && ${arr(r.cpv)}::text[] or t.search_text like ${q(r.like)})`;
  if (r.kind === 'prefix') return `(t.search_text like ${q(r.like)} and pg_catalog.textregexeq(t.search_text, ${q(partRe(r))}))`;
  // регулярний вираз – лише після «містить основу» (like іде через індекс триграм і лишає десятки рядків):
  // без цього індекс для складного виразу майже не звужує пошук, і вираз перевіряється на тисячах рядків;
  // textregexeq замість оператора ~: вираз не йде в індекс (планувальник недооцінює його в сотні разів), а лише
  // перевіряє рядки, які вже відібрали умови like
  const c = [];
  if (r.like) c.push(`t.search_text like ${q(r.like)}`);
  const words = [...(r.forms ?? []), ...(r.nforms ?? [])];
  if (words.length) c.push(`(${words.map((f) => `t.search_text like ${q(likePattern(f))}`).join(' or ')}) and pg_catalog.textregexeq(t.search_text, ${q(partRe(r))})`);
  return `(${c.map((y) => (c.length > 1 && y.includes(' and ') ? `(${y})` : y)).join(' or ')})`;
}

/** Нормалізація – як search_norm у базі. */
export const normWord = (w) => String(w ?? '').toLowerCase().replace(/['’ʼ‘`´]/g, '').replace(/\s+/g, ' ').trim();

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Що підсвічувати для ключових слів: список RegExp (глобальних) для нормалізованого тексту.
 * Збіг підсвічується від свого початку до кінця слова (слово «бензину» – повністю, хоча збіглася основа «бензин»).
 */
export function highlightRegexps(keywords) {
  const out = [];
  for (const k of keywords ?? []) {
    const w = normWord(k);
    if (/^".*"$/.test(w)) { const p = w.slice(1, -1).trim(); if (p.length >= 2) out.push(new RegExp(escapeRe(p), 'g')); continue; }
    for (const p of w.replace(/"/g, '').split(' ')) {
      const r = partRule(p);
      if (!r || r.kind === 'tender') continue;
      if (r.kind === 'stem') out.push(new RegExp(escapeRe(r.stem), 'g'));
      else if (r.kind === 'code' || r.kind === 'text') out.push(new RegExp(escapeRe(p), 'g'));
      const re = partRe(r, true);
      if (re) out.push(new RegExp(re, 'g'));
    }
  }
  return out;
}

/** Літера слова (для розширення підсвічування до кінця слова): [LETTERS]. */
export const LETTER_RE = /[0-9a-zа-яёіїєґ]/;
