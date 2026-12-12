// Зв’язок сайту з Supabase: вхід, підписки, обране, налаштування, пошук (кроки 2.1, 2.4).
//
// Вхід (Р-5, як у шахах): кожен, хто відкрив сайт, одразу стає гостем (анонімний акаунт Supabase) і може
// шукати, зберігати підписки й обране. Щоб отримувати листи, гість підтверджує пошту кодом з листа:
// пошта прив’язується до того самого акаунта (updateUser + код типу email_change), тож усе зберігається.
// Якщо ця пошта вже має акаунт (наприклад, з іншого пристрою), людина входить у нього кодом (тип email),
// а підписки й обране гостя переносяться туди; порожній гостьовий акаунт після цього видаляється.
//
// Модуль не знає про DOM: makeCloud(client) отримує клієнт supabase-js (або замінник у тестах).

const SUB_FIELDS = ['name', 'keywords', 'keywords_all', 'minus_words', 'cpv', 'regions', 'method_types', 'value_min', 'value_max',
  'buyers_include', 'buyers_exclude', 'only_open', 'active'];

/** Повідомлення про помилку Supabase зрозумілою мовою. */
/** Підпис вкладки акаунта: гість – «Увійти», з поштою – частина до @ (maxxxim@ukr.net → maxxxim), повна адреса – у підказці. */
export function accountLabel(me) {
  if (!me || me.isGuest) return { text: 'Увійти', title: 'Вхід і налаштування' };
  const local = (me.email ?? '').split('@')[0];
  return local ? { text: local, title: `Акаунт: ${me.email}` } : { text: 'Акаунт', title: 'Акаунт' };
}

export function errorText(e) {
  const m = String(e?.message ?? e ?? '');
  const code = e?.code ?? e?.error_code ?? '';
  if (m === 'card_not_found') return 'Такого тендера в Prozorro немає – можливо, його видалено.';
  if (m === 'card_rate_limited') return 'Забагато карток за короткий час. Зачекайте кілька хвилин.';
  if (m === 'card_unavailable') return 'Prozorro зараз не відповідає. Спробуйте трохи пізніше.';
  if (/limit_reached/.test(m)) {
    const d = e?.details ?? '';
    if (/saved/.test(d)) return 'В обраному вже 500 тендерів – приберіть зайві.';
    if (/hidden/.test(d)) return 'Схованих уже 2000 тендерів – поверніть частину або додайте мінус-слова.';
    return 'Можна мати до 20 підписок – видаліть зайву.';
  }
  if (code === 'over_email_send_rate_limit' || /rate limit|too many/i.test(m)) return 'Забагато запитів коду. Спробуйте трохи пізніше.';
  if (/expired|invalid/i.test(m) && /otp|token|code/i.test(m + code)) return 'Код неправильний або застарів. Перевірте його або надішліть новий.';
  if (code === '57014' || /statement timeout/i.test(m)) return 'Сервер зараз перевантажений і не встиг відповісти. Спробуйте ще раз за хвилину.';
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Немає зв’язку з сервером. Перевірте інтернет і спробуйте ще раз.';
  if (/bad_criteria/.test(m)) return 'Перевірте критерії: ' + (e?.details ?? '');
  return m || 'Невідома помилка.';
}

// Пошукові роботи й перевірки швидкості (Googlebot, Google-InspectionTool, bingbot, AhrefsBot, Applebot, Chrome-Lighthouse…)
// виконують JavaScript, і сайт заводив кожному гостьовий акаунт: на 12.12.2026 з 317 анонімних акаунтів 311 порожні.
// Вираз – як у шахах (7c15ead): «compatible; …bot/agent/…», «…Bot/1.0»; плюс те, що видно в журналі входів Supabase
// за 11–12.12.2026: «…-Google» (PlayStore-Google – робот Google Play; так само Storebot-, AdsBot-, APIs-Google),
// HeadlessChrome і navigator.webdriver (керований браузер: Playwright, Lighthouse, Selenium, скрейпери – ними ж ходять
// наші ручні перевірки; автотестів у браузері, яким потрібен гість, у проєкті немає). Телефони Cubot сюди не потрапляють
// (немає «compatible;» і «Bot/»), застосунок (TenderolovApp/…) і вбудовані браузери Facebook, Instagram, Telegram – теж.
export const isBot = (ua = globalThis.navigator?.userAgent ?? '', webdriver = globalThis.navigator?.webdriver === true) =>
  webdriver || /compatible;[^)]*(?:bot|crawl|spider|agent|indexer|inspection|google-)/i.test(ua)
    || /Chrome-Lighthouse|Applebot\/|[A-Za-z]Bot\/\d|[A-Za-z]-Google\b|HeadlessChrome/.test(ua);

export function makeCloud(sb, { now = () => new Date(), fetch: fetchFn = (...a) => globalThis.fetch(...a), cardUrl = null, bot = isBot(),
  sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)) } = {}) {
  // fetch – обгорткою: від’єднаний window.fetch у браузері кидає «Illegal invocation»
  let user = null;     // {id, isGuest, email}
  let pending = null;  // {email, type, guest?: {token, subs, saved}} – куди і яким способом надіслано код
  let fresh = false;   // гостя створено в цьому start() – даних у нього ще немає
  const listeners = [];
  const changed = () => listeners.forEach((f) => { try { f(user); } catch { /* слухач зламався */ } });
  const toUser = (u) => (u ? { id: u.id, isGuest: !!u.is_anonymous, email: u.email || null } : null);
  const must = ({ data, error }) => { if (error) throw error; return data; };
  // робот без акаунта: своїх рядків у нього немає, а запит до таблиць користувача від ролі anon дав би лише помилку в консолі
  const guestless = () => bot && !user;
  /** Усі рядки запиту сторінками: API віддає не більше 1000 рядків за раз (max_rows проєкту), а схованих буває до 2000. */
  const PAGE = 1000;
  async function allRows(make) {
    const out = [];
    for (let from = 0; ; from += PAGE) {
      const part = must(await make().range(from, from + PAGE - 1));
      out.push(...part);
      if (part.length < PAGE) return out;
    }
  }

  async function start() {
    let { data: { session } } = await sb.auth.getSession();
    if (!session && bot) {
      fresh = true; // роботу гість не потрібен: пошук і картки доступні без акаунта, обраного й підписок у нього немає
    } else if (!session) {
      const r = await sb.auth.signInAnonymously();
      if (r.error) throw r.error;
      session = r.data.session;
      fresh = true; // щойно створений гість: обраного й схованих у нього ще немає – сайт не чекає на ці запити
    }
    user = toUser(session?.user);
    sb.auth.onAuthStateChange((_ev, s) => {
      const next = toUser(s?.user);
      if (next?.id === user?.id && next?.email === user?.email && next?.isGuest === user?.isGuest) return;
      user = next;
      changed();
    });
    changed();
    return user;
  }

  // --- вхід кодом з пошти ------------------------------------------------------------------------------
  /** Надіслати код. Повертає {sentTo, mode: 'link'|'login'}; помилка – виняток з errorText. */
  async function requestCode(email) {
    email = String(email ?? '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Перевірте адресу пошти.');
    if (user?.isGuest) {
      const r = await sb.auth.updateUser({ email });
      if (!r.error) { pending = { email, type: 'email_change' }; return { sentTo: email, mode: 'link' }; }
      if (!/already|exists|registered/i.test(r.error.message ?? '')) throw r.error;
      // пошта вже має акаунт: запам’ятати дані гостя, щоб після входу перенести їх туди
      const [{ data: { session } }, subs, saved, hidden] = await Promise.all([sb.auth.getSession(), listSubscriptions(), listSaved(), listHidden()]);
      pending = { email, type: 'email', guest: { token: session?.access_token ?? null, subs, saved, hidden } };
    } else {
      pending = { email, type: 'email' };
    }
    const r = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    if (r.error) { pending = null; throw r.error; }
    return { sentTo: email, mode: 'login' };
  }

  /** Ввести код з листа. Повертає {moved: {subs, saved, skipped}} – що перенесено від гостя. */
  async function verifyCode(code) {
    code = String(code ?? '').replace(/\s+/g, '');
    if (!pending) throw new Error('Спершу введіть пошту й отримайте код.');
    if (!/^\d{6,10}$/.test(code)) throw new Error('Код – це цифри з листа.');
    const r = await sb.auth.verifyOtp({ email: pending.email, token: code, type: pending.type });
    if (r.error) throw r.error;
    const guest = pending.guest;
    pending = null;
    user = toUser(r.data?.user ?? r.data?.session?.user) ?? user;
    changed();
    const moved = guest ? await moveGuestData(guest) : { subs: 0, saved: 0, skipped: 0 };
    return { moved };
  }
  const pendingEmail = () => pending?.email ?? null;
  /** Передумали: ввести іншу пошту. */
  const cancelCode = () => { pending = null; };

  async function moveGuestData(guest) {
    const res = { subs: 0, saved: 0, skipped: 0 };
    const have = new Set((await listSubscriptions()).map((s) => s.name.trim().toLowerCase()));
    for (const s of guest.subs ?? []) {
      if (have.has(s.name.trim().toLowerCase())) { res.skipped++; continue; }
      try { await saveSubscription(pick(s)); res.subs++; } catch { res.skipped++; }
    }
    if (guest.saved?.length) {
      const rows = guest.saved.map(({ tender_id, tender_uaid, title, note, snap, snap_at, checks, calc }) =>
        ({ tender_id, tender_uaid, title, note, snap, snap_at, checks, calc }));
      const r = await sb.from('saved').upsert(rows, { onConflict: 'user_id,tender_id', ignoreDuplicates: true }).select('tender_id');
      if (!r.error) res.saved = r.data?.length ?? 0; else res.skipped += rows.length;
    }
    if (guest.hidden?.length) {
      const rows = guest.hidden.map(({ tender_id, tender_uaid, title }) => ({ tender_id, tender_uaid, title }));
      await sb.from('hidden').upsert(rows, { onConflict: 'user_id,tender_id', ignoreDuplicates: true }).select('tender_id');
    }
    // гостьовий акаунт більше не потрібен: його ще дійсний токен дозволяє видалити саме його
    if (guest.token) await deleteWithToken(guest.token).catch(() => {});
    return res;
  }
  async function deleteWithToken(token) {
    const url = String(sb.supabaseUrl ?? '').replace(/\/+$/, '');
    const key = sb.supabaseKey;
    if (!url || !key || typeof fetchFn !== 'function') return;
    await fetchFn(`${url}/rest/v1/rpc/delete_my_account`, {
      method: 'POST', headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}',
    });
  }

  async function signOut() {
    await sb.auth.signOut().catch(() => {});
    const r = await sb.auth.signInAnonymously();
    user = toUser(r.data?.session?.user);
    changed();
  }
  async function deleteAccount() {
    must(await sb.rpc('delete_my_account'));
    await sb.auth.signOut({ scope: 'local' }).catch(() => {});
    const r = await sb.auth.signInAnonymously();
    user = toUser(r.data?.session?.user);
    changed();
  }

  // --- пошук ------------------------------------------------------------------------------------------
  // Пошук інколи не вкладається в обмеження часу запиту (statement timeout: 3 с без акаунта – так тепер шукають роботи,
  // 8 с для гостя): процесор безкоштовного тарифу спільний, і той самий запит займає то 15 мс, то 3 с (12.12.2026, РЗ-17).
  // Повтор за секунду зазвичай уже швидкий (06:40:28 – 500 через 3,6 с, 06:40:34 – 0,9 с), тож один повтор – і лише на тайм-аут.
  async function search(criteria, { sort = 'date', limit = 50, offset = 0 } = {}) {
    const args = { p_criteria: criteria, p_sort: sort, p_limit: limit, p_offset: offset };
    let r = await sb.rpc('search_tenders', args);
    if (r.error && (r.error.code === '57014' || /statement timeout/i.test(r.error.message ?? ''))) {
      await sleep(1000);
      r = await sb.rpc('search_tenders', args);
    }
    return must(r);
  }

  /** Відписка з листа-добірки за токеном (без входу): ставить паузу добірки. true – відписано, false – токен невідомий. */
  async function unsubscribe(token) {
    return must(await sb.rpc('unsubscribe', { p_token: token })) === true;
  }

  // --- повна картка (Edge Function card, крок 2.5) ------------------------------------------------------
  /** Картка з Prozorro: {text – відповідь як є (для «JSON»), data, fetchedAt}. */
  async function card(id) {
    const { data: { session } } = await sb.auth.getSession();
    const base = cardUrl ?? `${String(sb.supabaseUrl ?? '').replace(/\/+$/, '')}/functions/v1/card`;
    const r = await fetchFn(`${base}?id=${encodeURIComponent(id)}`, {
      headers: { apikey: sb.supabaseKey, Authorization: `Bearer ${session?.access_token ?? sb.supabaseKey}` },
    });
    if (r.status === 404 || r.status === 400) throw new Error('card_not_found');
    if (r.status === 429) throw new Error('card_rate_limited');
    if (!r.ok) throw new Error('card_unavailable');
    const text = await r.text();
    return { text, data: JSON.parse(text).data, fetchedAt: r.headers.get('x-fetched-at') ?? now().toISOString() };
  }

  // --- підписки -----------------------------------------------------------------------------------------
  const pick = (s) => Object.fromEntries(SUB_FIELDS.filter((k) => s[k] !== undefined).map((k) => [k, s[k]]));
  async function listSubscriptions() {
    if (guestless()) return [];
    return must(await sb.from('subscriptions').select('*').order('created_at'));
  }
  /** Створити (без id) або змінити (з id) підписку. Повертає збережений рядок. */
  async function saveSubscription(s) {
    const row = pick(s);
    const q = s.id ? sb.from('subscriptions').update(row).eq('id', s.id) : sb.from('subscriptions').insert(row);
    return must(await q.select().single());
  }
  async function deleteSubscription(id) { must(await sb.from('subscriptions').delete().eq('id', id)); }
  async function markViewed(id) {
    must(await sb.from('subscriptions').update({ last_viewed_at: now().toISOString() }).eq('id', id));
  }

  // --- обране -------------------------------------------------------------------------------------------
  async function listSaved() { if (guestless()) return []; return must(await sb.from('saved').select('*').order('created_at', { ascending: false })); }
  /** Додати в обране; snap – знімок ключових полів для «що змінилося» (web/watch.js). */
  async function addSaved(t, snap = null) {
    must(await sb.from('saved').upsert({ tender_id: t.id, tender_uaid: t.tender_id ?? null, title: t.title ?? null,
      ...(snap ? { snap, snap_at: now().toISOString() } : {}) }, { onConflict: 'user_id,tender_id', ignoreDuplicates: true }));
  }
  /** Змінити рядок обраного: snap, checks, calc (поля 0009). */
  async function updateSaved(tenderId, patch) {
    const row = {};
    for (const k of ['snap', 'checks', 'calc']) if (patch[k] !== undefined) row[k] = patch[k];
    if (row.snap !== undefined) row.snap_at = now().toISOString();
    must(await sb.from('saved').update(row).eq('tender_id', tenderId));
  }
  /** Стислі картки обраних тендерів, які ще є в базі (для квитка строку й позначки змін). */
  async function savedTenders(ids) {
    if (!ids.length) return [];
    return must(await sb.from('tenders').select('id,tender_id,title,status,method_type,value_amount,value_currency,value_vat_included,tender_end,enquiry_end,date_modified')
      .in('id', ids));
  }

  // --- сховані («не цікаво», ідея 1) ----------------------------------------------------------------------
  async function listHidden() { if (guestless()) return []; return allRows(() => sb.from('hidden').select('*').order('created_at', { ascending: false }).order('tender_id')); }
  async function hide(t) {
    must(await sb.from('hidden').upsert({ tender_id: t.id, tender_uaid: t.tender_id ?? null, title: t.title ?? null },
      { onConflict: 'user_id,tender_id', ignoreDuplicates: true }));
  }
  async function unhide(tenderId) { must(await sb.from('hidden').delete().eq('tender_id', tenderId)); }
  async function getSaved(tenderId) { if (guestless()) return null; return must(await sb.from('saved').select('*').eq('tender_id', tenderId).maybeSingle()); }
  async function isHidden(tenderId) { if (guestless()) return false; return !!must(await sb.from('hidden').select('tender_id').eq('tender_id', tenderId).maybeSingle()); }
  async function removeSaved(tenderId) { must(await sb.from('saved').delete().eq('tender_id', tenderId)); }
  async function setNote(tenderId, note) {
    must(await sb.from('saved').update({ note: String(note ?? '').slice(0, 2000) || null }).eq('tender_id', tenderId));
  }

  // --- налаштування добірки ---------------------------------------------------------------------------------
  const PROFILE_DEFAULTS = { digest_hour: 8, digest_weekends: true, send_empty: false, paused: false };
  async function getProfile() {
    if (guestless()) return { ...PROFILE_DEFAULTS };
    const data = must(await sb.from('profiles').select('*').maybeSingle());
    return { ...PROFILE_DEFAULTS, ...(data ?? {}) };
  }
  async function saveProfile(p) {
    const row = { id: user.id };
    for (const k of Object.keys(PROFILE_DEFAULTS)) if (p[k] !== undefined) row[k] = p[k];
    return must(await sb.from('profiles').upsert(row).select().single());
  }

  /**
   * Усе, що сервер знає про користувача, одним об’єктом (налаштування → «Вивантажити мої дані»): без обмеження кількості
   * рядків – право на доступ до всіх своїх даних (Закон № 2297-VI, ст. 8; Cowork 07.12.2026, В1). deliveries – журнал листів.
   */
  async function exportData() {
    const [profile, subscriptions, saved, hidden, deliveries] = await Promise.all([
      sb.from('profiles').select('*').maybeSingle().then(must),
      allRows(() => sb.from('subscriptions').select('*').order('created_at').order('id')),
      allRows(() => sb.from('saved').select('*').order('created_at').order('tender_id')),
      allRows(() => sb.from('hidden').select('*').order('created_at').order('tender_id')),
      allRows(() => sb.from('deliveries').select('*').order('day').order('id'))]);
    return { exportedAt: now().toISOString(), account: { ...user }, profile, subscriptions, saved, hidden, deliveries };
  }

  return {
    start, me: () => user, fresh: () => fresh, onChange: (f) => listeners.push(f),
    requestCode, verifyCode, pendingEmail, cancelCode, signOut, deleteAccount,
    search, card, unsubscribe, listSubscriptions, saveSubscription, deleteSubscription, markViewed,
    listSaved, getSaved, addSaved, removeSaved, setNote, updateSaved, savedTenders, listHidden, isHidden, hide, unhide,
    getProfile, saveProfile, exportData,
  };
}
