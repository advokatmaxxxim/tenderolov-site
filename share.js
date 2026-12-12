// «Розкажіть про Тендеролов» – одне поле з текстом і кнопки месенджерів та соцмереж (за зразком запрошення в «Трофейних шахах»).
// Лише посилання «поділитися», які дають самі сервіси: жодних сторонніх скриптів, лічильників і логотипів.
// Без DOM – тести test/web-share.test.js.

export const SITE_URL = 'https://tenderolov.vn.ua/';

/** Текст за замовчуванням: що це і навіщо, без посилання (посилання додається окремо). */
/** Текст за замовчуванням: що це і навіщо, без посилання. Разом із посиланням – до 200 знаків (межа Viber, див. fitWithUrl). */
export const SHARE_TEXT = 'Раджу Тендеролов – безкоштовний пошук тендерів з Prozorro для постачальників. '
  + 'Задаєте свої товари, послуги й регіони – і щодня отримуєте на пошту нові тендери.';

const enc = encodeURIComponent;
/** Текст разом із посиланням – для месенджерів, де поля посилання немає. */
export const withUrl = (text, url = SITE_URL) => (text.includes(url) ? text : `${text.trim()} ${url}`);

/**
 * Текст із посиланням не довше max знаків: посилання лишається завжди, текст скорочується по слову з «…».
 * Viber через viber://forward бере лише перші 200 знаків (перевірка Максима 06.12.2026: прийшло 199 знаків, посилання відпало).
 */
export function fitWithUrl(text, url = SITE_URL, max = 200) {
  const full = withUrl(text, url);
  if (full.length <= max) return full;
  const t = text.replace(url, '').trim();
  const room = max - url.length - 2; // пробіл і «…»
  let cut = t.slice(0, room);
  const comma = cut.lastIndexOf(', ');
  const sp = cut.lastIndexOf(' ');
  if (comma > room * 0.6) cut = cut.slice(0, comma); // по комі – не посеред переліку
  else if (sp > room * 0.6) cut = cut.slice(0, sp);
  return `${cut.replace(/[\s,.:;–-]+$/, '')}… ${url}`;
}

/**
 * Куди поділитися. kind: msg – месенджер, social – соцмережа. copyFirst – сервіс не бере готовий текст
 * (Facebook показує лише картку посилання), тож текст спершу копіюємо, щоб його можна було вставити.
 */
export function shareTargets(text, url = SITE_URL) {
  const t = text.trim();
  return [
    { id: 'telegram', name: 'Telegram', kind: 'msg', href: `https://t.me/share/url?url=${enc(url)}&text=${enc(t)}` },
    { id: 'viber', name: 'Viber', kind: 'msg', href: `viber://forward?text=${enc(fitWithUrl(t, url, 200))}`, app: true },
    { id: 'whatsapp', name: 'WhatsApp', kind: 'msg', href: `https://wa.me/?text=${enc(withUrl(t, url))}` },
    { id: 'facebook', name: 'Facebook', kind: 'social', href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`, copyFirst: true },
    { id: 'linkedin', name: 'LinkedIn', kind: 'social', href: `https://www.linkedin.com/feed/?shareActive=true&text=${enc(withUrl(t, url))}` },
    { id: 'x', name: 'X', kind: 'social', href: `https://x.com/intent/post?text=${enc(t.length > 230 ? t.slice(0, 229).trimEnd() + '…' : t)}&url=${enc(url)}` },
    { id: 'threads', name: 'Threads', kind: 'social', href: `https://www.threads.net/intent/post?text=${enc(withUrl(t, url))}` },
  ];
}

/** Скоротити по слову до n знаків з «…». */
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1).replace(/\s+\S*$/, '').trimEnd() || s.slice(0, n - 1)}…` : s);

/**
 * «Поділитися» карткою тендера на сайті (у застосунку – рідна кнопка верхньої панелі, Р-33; там же вибір «посилання чи
 * файл HTML» – так і тут). Текст – назва й номер тендера без посилання (посилання – окремо, як просить navigator.share);
 * пошта – тема з номером і назвою; месенджери – ті самі, що в «Розкажіть колегам» (лише ті, що беруть готовий текст).
 */
export function cardShare({ title, tenderID }, url) {
  const name = String(title ?? '').replace(/\s+/g, ' ').trim();
  const text = [cut(name, 200), tenderID].filter(Boolean).join('\n');
  const subject = `Тендер ${tenderID}${name ? `: ${cut(name, 80)}` : ''}`;
  return {
    title: `Тендер ${tenderID}`,
    text,
    url,
    mailto: `mailto:?subject=${enc(subject)}&body=${enc(`${text}\n${url}`)}`,
    targets: shareTargets(text, url).filter((x) => x.kind === 'msg'),
  };
}
