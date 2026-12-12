// Режим Android-застосунку (етап 4, тека android/): сайт відкрито у вбудованому WebView із файлів, що лежать
// у самому застосунку. Рідна частина дописує до User-Agent позначку TenderolovApp/<версія> (<код>) і дає місток
// TenderolovAndroid.postMessage (лише вбудованим сторінкам). Тут – усе, що сайт робить у застосунку інакше, ніж
// у браузері; у браузері цей модуль нічого не змінює.
import { SITE_URL } from './share.js?v=30658663f4a7';

export const inApp = /\bTenderolovApp\//.test(globalThis.navigator?.userAgent ?? '');
/** Версія застосунку з User-Agent: «1.0.0 (3)» – назва і код версії; поза застосунком – ''. */
export const appVersion = ((globalThis.navigator?.userAgent ?? '').match(/\bTenderolovApp\/(\S+) \((\d+)\)/) ?? []).slice(1).join(' (')
  + (inApp ? ')' : '');

// Друк у застосунку: системне «Зберегти як PDF» друкує без полів (PDF Максима 07.12.2026 – текст від самого краю аркуша),
// а чи враховує WebView поля з CSS @page за полів від Android, не перевірено. Тому в застосунку @page – без полів, а поля
// дає відступ <main> з box-decoration-break: clone (повторюється на кожній сторінці; style.css, html.in-app).
if (inApp && globalThis.document?.documentElement) {
  document.documentElement.classList.add('in-app');
  const st = document.createElement('style');
  st.textContent = '@page{margin:0}';
  document.head.append(st);
}

const bridge = () => (inApp ? globalThis.TenderolovAndroid : null);
export const available = () => typeof bridge()?.postMessage === 'function';

/**
 * Повідомлення рідній частині: {t: 'ready' | 'save' | 'print' | 'share' | 'copy' | 'open' | 'state' | 'refreshed' |
 * 'share-card' | 'deadlines' | 'notify' | 'notify-get' | 'notify-settings' | 'subs' | 'watch' | 'watch-get', ...}.
 * false – моста немає.
 */
export function send(msg) {
  if (!available()) return false;
  try { bridge().postMessage(JSON.stringify(msg)); return true; } catch { return false; }
}

/**
 * Обробники, які викликає рідна частина (MainActivity, через evaluateJavascript):
 * back() – кнопка «Назад» (true – сайт сам повернувся чи закрив меню); go(hash) – нижня панель розділів;
 * action(id) – дія з верхньої панелі; refresh() – «потягнути, щоб оновити»; native(подія) – відповіді рідної частини.
 */
export function handle(handlers) {
  globalThis.__tenderolov = { ...(globalThis.__tenderolov || {}), ...handlers };
}

// --- події від рідної частини: {t: 'notify', ...} – стан нагадувань, {t: 'watch', ...} – сповіщень про нові тендери ---
const listeners = new Map();
/** Підписатися на подію рідної частини за типом (t). */
export function on(type, fn) { listeners.set(type, fn); }
handle({ native(ev) { try { listeners.get(ev?.t)?.(ev); } catch { /* помилка обробника не має ламати місток */ } return true; } });

// --- рідні панелі (Р-33): верхня – назва, «Назад», «Вперед», дії; нижня – розділи з лічильниками ---------
let lastState = '';
/**
 * Стан екрана для рідних панелей: {view, tab, top, title, subtitle, actions: [{id, title, icon?, more?}], counts,
 * account: {text, title, signed} | null (підпис вкладки акаунта, як на сайті: перша частина пошти чи «Увійти»), refresh}.
 * Надсилаємо, лише коли щось змінилося.
 */
export function state(s) {
  const json = JSON.stringify({ t: 'state', ...s });
  if (json === lastState || !available()) return false;
  try { bridge().postMessage(json); lastState = json; return true; } catch { return false; }
}

/** «Поділитися» карткою: рідне вікно вибору – посиланням (text) чи файлом HTML (name, html). */
export const shareCard = ({ text, name, html }) => send({ t: 'share-card', text, name, html });

// --- нагадування про строки обраних (Р-33): локальні сповіщення телефона ---------------------------------
/** Строки обраних тендерів: [{id, uaid, title, status, tenderEnd, enquiryEnd}] (мілісекунди UTC, 0 – немає). */
export const deadlines = (items) => send({ t: 'deadlines', items });
/** Увімкнути чи вимкнути нагадування (увімкнення може спитати дозвіл на сповіщення). */
export const notify = (on) => send({ t: 'notify', on });
/** Попросити стан нагадувань: відповідь – подія {t: 'notify', want, allowed, canAsk}. */
export const notifyGet = () => send({ t: 'notify-get' });
/** Відкрити налаштування сповіщень Тендеролова в телефоні. */
export const notifySettings = () => send({ t: 'notify-settings' });

// --- нові тендери за підписками (Пр-6): застосунок сам перевіряє підписки раз на 3 години -------------------
/** Підписки з умовами пошуку: [{id, name, q, seen}] (q – як для search_tenders; seen – останній перегляд, мс UTC). */
export const watchSubs = (items) => send({ t: 'subs', items });
/** Увімкнути чи вимкнути сповіщення про нові тендери (увімкнення може спитати дозвіл на сповіщення). */
export const watch = (on) => send({ t: 'watch', on });
/** Попросити стан: відповідь – подія {t: 'watch', want, allowed, canAsk}. */
export const watchGet = () => send({ t: 'watch-get' });

/**
 * Адреса розділу сайту для того, що йде назовні (календар, Excel, листи): у застосунку сторінка живе на
 * https://appassets.androidplatform.net, а посилання мають вести на справжній сайт (він же відкриє застосунок).
 */
export function siteUrl(hash = '') {
  const base = inApp ? SITE_URL : `${location.origin}${location.pathname}`;
  return base + hash;
}

/** Файл → data: URL для передачі в рідне «Зберегти як». */
function toDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** Зберегти файл: у застосунку – системне «Зберегти як» (людина обирає теку); true – передано застосунку. */
export async function saveFile(name, data, type) {
  if (!available()) return false;
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  return send({ t: 'save', name, mime: type, data: await toDataUrl(blob) });
}

/** Друк і «Зберегти як PDF» – системне вікно друку Android (window.print у WebView нічого не робить). */
export const print = (name) => send({ t: 'print', name });
/** Системне меню «Поділитися» (navigator.share у WebView немає). */
export const share = (text) => send({ t: 'share', text });
/** Буфер обміну – рідним способом. */
export const copy = (text) => send({ t: 'copy', text });
