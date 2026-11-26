// Foodbook — Mini App заказа ужина. Сотрудник выбирает сегодняшний ужин; ответственный и администраторы ещё видят
// заказы, загружают меню (Google-таблица или файл, с проверкой перед публикацией) и меняют настройки.
(() => {
  'use strict';

  const tg = window.Telegram && window.Telegram.WebApp;
  const inTg = !!(tg && tg.initData);
  const root = document.getElementById('root');
  const params = new URLSearchParams(location.search);

  const ICONS = {
    restaurant: '<path d="M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2v7zm5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4z"/>',
    receipt: '<path d="M19.5 3.5 18 2l-1.5 1.5L15 2l-1.5 1.5L12 2l-1.5 1.5L9 2 7.5 3.5 6 2v14H3v3c0 1.66 1.34 3 3 3h12c1.66 0 3-1.34 3-3V2l-1.5 1.5zM19 19c0 .55-.45 1-1 1s-1-.45-1-1v-3H8V5h11v14zM9 7h6v2H9zm7 0h2v2h-2zm-7 3h6v2H9zm7 0h2v2h-2z"/>',
    menu_book: '<path d="M21 5c-1.11-.35-2.33-.5-3.5-.5-1.95 0-4.05.4-5.5 1.5-1.45-1.1-3.55-1.5-5.5-1.5S2.45 4.9 1 6v14.65c0 .25.25.5.5.5.1 0 .15-.05.25-.05C3.1 20.45 5.05 20 6.5 20c1.95 0 4.05.4 5.5 1.5 1.35-.85 3.8-1.5 5.5-1.5 1.65 0 3.35.3 4.75 1.05.1.05.15.05.25.05.25 0 .5-.25.5-.5V6c-.6-.45-1.25-.75-2-1zm0 13.5c-1.1-.35-2.3-.5-3.5-.5-1.7 0-4.15.65-5.5 1.5V8c1.35-.85 3.8-1.5 5.5-1.5 1.2 0 2.4.15 3.5.5v11.5z"/>',
    tune: '<path d="M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z"/>',
    bell: '<path d="M12 22c1.1 0 2-.9 2-2h-4a2 2 0 0 0 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4a1.5 1.5 0 0 0-3 0v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z"/>',
    bell_off: '<path d="M20 18.69 7.84 6.14 5.27 3.49 4 4.76l2.8 2.8v.01c-.52.99-.8 2.16-.8 3.42v5l-2 2v1h13.73l2 2L21 19.72l-1-1.03zM12 22c1.11 0 2-.89 2-2h-4c0 1.11.89 2 2 2zm6-7.32V11c0-3.08-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68c-.15.03-.29.08-.42.12-.1.03-.2.07-.3.11h-.01c-.01 0-.01 0-.02.01-.23.09-.46.2-.68.31 0 0-.01 0-.01.01L18 14.68z"/>',
    send: '<path d="M2.01 21 23 12 2.01 3 2 10l15 2-15 2z"/>',
    download: '<path d="M5 20h14v-2H5v2zM19 9h-4V3H9v6H5l7 7 7-7z"/>',
    upload: '<path d="M9 16h6v-6h4l-7-7-7 7h4zm-4 2h14v2H5z"/>',
    table: '<path d="M10 10.02h5V21h-5zM17 21h3c1.1 0 2-.9 2-2v-9h-5v11zm3-18H5c-1.1 0-2 .9-2 2v3h19V5c0-1.1-.9-2-2-2zM3 19c0 1.1.9 2 2 2h3V10H3v9z"/>',
    star: '<path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/>',
    star_border: '<path d="M22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.63-7.03L22 9.24zM12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.04 4.38.38-3.32 2.88 1 4.28L12 15.4z"/>',
    close: '<path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>',
    add: '<path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/>',
    delete: '<path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>',
    left: '<path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z"/>',
    right: '<path d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/>',
    check: '<path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/>',
    search: '<path d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/>',
    cancel: '<path d="M12 2C6.47 2 2 6.47 2 12s4.47 10 10 10 10-4.47 10-10S17.53 2 12 2zm5 13.59L15.59 17 12 13.41 8.41 17 7 15.59 10.59 12 7 8.41 8.41 7 12 10.59 15.59 7 17 8.41 13.41 12 17 15.59z"/>',
    edit: '<path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/>',
    info: '<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/>',
    time: '<path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z"/>',
    theme_auto: '<path d="M10.85 12.65h2.3L12 9l-1.15 3.65zM20 8.69V4h-4.69L12 .69 8.69 4H4v4.69L.69 12 4 15.31V20h4.69L12 23.31 15.31 20H20v-4.69L23.31 12 20 8.69zM14.3 16l-.7-2h-3.2l-.7 2H7.8L11 7h2l3.2 9h-1.9z"/>',
    theme_light: '<path d="M12 7c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5zM2 13h2c.55 0 1-.45 1-1s-.45-1-1-1H2c-.55 0-1 .45-1 1s.45 1 1 1zm18 0h2c.55 0 1-.45 1-1s-.45-1-1-1h-2c-.55 0-1 .45-1 1s.45 1 1 1zM11 2v2c0 .55.45 1 1 1s1-.45 1-1V2c0-.55-.45-1-1-1s-1 .45-1 1zm0 18v2c0 .55.45 1 1 1s1-.45 1-1v-2c0-.55-.45-1-1-1s-1 .45-1 1zM5.99 4.58a.996.996 0 0 0-1.41 0 .996.996 0 0 0 0 1.41l1.06 1.06c.39.39 1.03.39 1.41 0s.39-1.03 0-1.41L5.99 4.58zm12.37 12.37a.996.996 0 0 0-1.41 0 .996.996 0 0 0 0 1.41l1.06 1.06c.39.39 1.03.39 1.41 0a.996.996 0 0 0 0-1.41l-1.06-1.06zm1.06-10.96a.996.996 0 0 0 0-1.41.996.996 0 0 0-1.41 0l-1.06 1.06c-.39.39-.39 1.03 0 1.41s1.03.39 1.41 0l1.06-1.06zM7.05 18.36a.996.996 0 0 0 0-1.41.996.996 0 0 0-1.41 0l-1.06 1.06c-.39.39-.39 1.03 0 1.41s1.03.39 1.41 0l1.06-1.06z"/>',
    theme_dark: '<path d="M12 3a9 9 0 1 0 9 9c0-.46-.04-.92-.1-1.36a5.389 5.389 0 0 1-4.4 2.26 5.403 5.403 0 0 1-3.14-9.8c-.44-.06-.9-.1-1.36-.1z"/>',
    expand: '<path d="M16.59 8.59 12 13.17 7.41 8.59 6 10l6 6 6-6z"/>',
    history: '<path d="M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.954 8.954 0 0 0 13 21a9 9 0 0 0 0-18zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z"/>',
    folder: '<path d="M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z"/>',
    task: '<path d="M19 3h-4.18C14.4 1.84 13.3 1 12 1c-1.3 0-2.4.84-2.82 2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm2 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V7h10v2z"/>',
    group: '<path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/>',
    person_add: '<path d="M15 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm-9-2V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 4c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/>',
    refresh: '<path d="M17.65 6.35A7.958 7.958 0 0 0 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0 1 12 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/>',
  };
  const icon = (n, s = 20) => `<svg class="ic" viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true">${ICONS[n]}</svg>`;
  // Логотип: тарелка с галочкой, вилка и нож (как аватар бота — assets/bot-avatar/foodbook-avatar.svg).
  const logo = (s, style = '') => `<svg class="fb-logo" viewBox="0 0 40 40" width="${s}" height="${s}"${style ? ` style="${style}"` : ''} aria-hidden="true">`
    + '<rect class="fb-logo-bg" x="2" y="2" width="36" height="36" rx="11"/><g transform="scale(.0625)"><g fill="#fff" opacity=".6">'
    + '<rect x="140" y="160" width="12" height="90" rx="6"/><rect x="164" y="160" width="12" height="90" rx="6"/><rect x="188" y="160" width="12" height="90" rx="6"/>'
    + '<rect x="140" y="228" width="60" height="44" rx="20"/><rect x="159" y="250" width="22" height="230" rx="11"/>'
    + '<path d="M500 160C468 178 458 240 458 304H500Z"/><rect x="474" y="290" width="22" height="190" rx="11"/></g>'
    + '<circle cx="320" cy="320" r="118" fill="#fff"/><circle class="fb-logo-bg" cx="320" cy="320" r="76"/>'
    + '<path d="M290 322l20 20 38-40" fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/></g></svg>';
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const btnIcon = (act, name, title, extra = '') => `<button class="icon-btn ${extra}" type="button" data-act="${act}" title="${esc(title)}" aria-label="${esc(title)}">${icon(name)}</button>`;

  // ============ Даты ============
  const addDays = (ymd, n) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const weekday = ymd => new Date(ymd + 'T00:00:00Z').getUTCDay() || 7;
  const mondayOf = ymd => addDays(ymd, 1 - weekday(ymd));
  const fmt = (ymd, o) => new Date(ymd + 'T00:00:00Z').toLocaleDateString('ru-RU', { timeZone: 'UTC', ...o });
  const cap = s => s[0].toUpperCase() + s.slice(1);
  const dayLong = ymd => cap(fmt(ymd, { weekday: 'long', day: 'numeric', month: 'long' }));
  const dayShort = ymd => cap(fmt(ymd, { weekday: 'short', day: 'numeric', month: 'short' }));
  // неделя целиком — с понедельника по воскресенье (меню бывает и на выходные)
  function weekLabel(mon) {
    const sun = addDays(mon, 6);
    const a = fmt(mon, { day: 'numeric', month: 'long' }), b = fmt(sun, { day: 'numeric', month: 'long' });
    return mon.slice(5, 7) === sun.slice(5, 7) ? `${fmt(mon, { day: 'numeric' })}–${b}` : `${a} – ${b}`;
  }
  const WEEKDAYS = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];

  // ============ Связь с сервером ============
  async function api(method, url, body) {
    const headers = {};
    if (body) headers['Content-Type'] = 'application/json';
    if (inTg) headers['X-Telegram-Init-Data'] = tg.initData;
    let r;
    try { r = await fetch(url, { method, headers, body: body && JSON.stringify(body), cache: 'no-store' }); } catch { throw new Error('Нет связи с сервером'); }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(data.error || `Ошибка сервера (${r.status})`), { status: r.status, data });
    return data;
  }
  let snackTimer = 0;
  function snack(text, err = false) {
    const el = document.getElementById('snack');
    document.getElementById('snackText').textContent = text;
    el.classList.toggle('err', err);
    el.classList.add('show');
    clearTimeout(snackTimer);
    snackTimer = setTimeout(() => el.classList.remove('show'), err ? 5000 : 2600);
    if (err) haptic('error');
  }
  function haptic(kind = 'selection') {
    try {
      if (!inTg || !tg.HapticFeedback) return;
      if (kind === 'selection') tg.HapticFeedback.selectionChanged();
      else if (kind === 'success' || kind === 'error' || kind === 'warning') tg.HapticFeedback.notificationOccurred(kind);
      else tg.HapticFeedback.impactOccurred(kind);
    } catch { /* старый клиент */ }
  }
  async function busy(btn, fn) {
    if (btn) { btn.disabled = true; btn.classList.add('loading'); }
    try { return await fn(); } catch (e) { snack(e.message, true); return undefined; } finally {
      if (btn && btn.isConnected) { btn.disabled = false; btn.classList.remove('loading'); }
    }
  }

  // ============ Состояние ============
  const S = {
    data: null, tab: 'order', sel: {},
    pj: { project: '', task: '' }, // проект (обязателен) и задача (по желанию) заказа на экране
    editing: null, // дата ужина, заказ на который сейчас меняют («Изменить заказ»); сделанный заказ без этого — только просмотр
    ordersDate: null, orders: null,
    mine: null, // «Мои заказы»: { orders, more }
    settings: null,
    menuWeek: null, menuDays: null, // опубликованное меню выбранной недели
    editor: null, // { monday, days: [{ offset, label, items, on }], source }
    expanded: new Set(), // раскрытые категории на экране заказа
    loadedAt: 0,
    parseErr: '',
  };
  const manager = () => !!(S.data && S.data.me.manager);
  // выбранный на экране заказа ужин: сегодняшний или любой, заказ на который принимают сегодня (в пятницу — и на выходные)
  const today = () => (S.data.days || []).find(d => d.date === S.cur) || S.data.today;
  const curOrder = () => (S.data.orders || {})[today().date] || null;
  const savedChoices = () => { const o = curOrder(); return o && !o.skip ? o.choices : null; };
  const orderTabs = () => (S.data.days || []).filter(d => d.items);
  const mainSel = items => Object.fromEntries(items.map(i => [i.category, i.options[0]]));
  // сравнение по категориям меню: база (jsonb) возвращает ключи в своём порядке
  const same = (a, b) => (today().items || []).every(i => ((a || {})[i.category] || null) === ((b || {})[i.category] || null));

  async function load() {
    S.data = await api('GET', 'api/state');
    S.loadedAt = Date.now();
    S.data.orders = S.data.orders || { [S.data.today.date]: S.data.order };
    // день остаётся прежним, пока он в списке; иначе — первый открытый без заказа, первый открытый, первый с меню
    const tabs = orderTabs();
    if (!tabs.some(d => d.date === S.cur)) {
      const open = tabs.filter(d => d.state === 'open');
      S.cur = (open.find(d => !S.data.orders[d.date]) || open[0] || tabs[0] || S.data.today).date;
    }
    resetSel();
  }
  function resetSel() {
    const t = today();
    S.sel = t.items ? { ...(savedChoices() || mainSel(t.items)) } : {};
    if (t.items) for (const i of t.items) if (!(i.category in S.sel)) S.sel[i.category] = null;
    // проект и задача — из заказа; нового заказа — последние, что человек указывал
    const o = curOrder();
    if (o && !o.skip && o.project) S.pj = { project: o.project, task: o.task || '' };
    else { const p = histProjects()[0] || ''; S.pj = { project: p, task: lastTask(p) }; }
  }
  // что человек указывал в прошлых заказах: пары «проект — задача», недавние первыми
  const hist = () => (S.data && S.data.history) || [];
  const histProjects = () => [...new Set(hist().map(h => h.project))];
  const lastTask = p => (hist().find(h => h.project === p) || {}).task || '';
  const pjChanged = o => !!o && !o.skip && (S.pj.project.trim() !== (o.project || '') || S.pj.task.trim() !== (o.task || ''));

  // ============ Тема ============
  // auto — как в Telegram (в браузере — как в системе); выбор хранится только в этом браузере
  const THEMES = { auto: ['light', 'theme_auto', 'Тема: как в ' + (inTg ? 'Telegram' : 'системе')], light: ['dark', 'theme_light', 'Тема: светлая'], dark: ['auto', 'theme_dark', 'Тема: тёмная'] };
  let themePref = 'auto';
  try { themePref = THEMES[localStorage.getItem('foodbook-theme')] ? localStorage.getItem('foodbook-theme') : 'auto'; } catch { /* хранилище недоступно */ }
  function applyTheme() {
    const el = document.documentElement;
    if (themePref !== 'auto') el.dataset.theme = themePref;
    else if (inTg) el.dataset.theme = tg.colorScheme === 'dark' ? 'dark' : 'light';
    else delete el.dataset.theme;
    // шапка и фон Telegram — под цвет страницы
    if (inTg && tg.isVersionAtLeast && tg.isVersionAtLeast('6.9')) {
      const bg = getComputedStyle(document.body).backgroundColor;
      const hex = '#' + (bg.match(/\d+/g) || []).slice(0, 3).map(n => Number(n).toString(16).padStart(2, '0')).join('');
      try { tg.setHeaderColor(hex); tg.setBackgroundColor(hex); } catch { /* старый клиент */ }
    }
  }
  function nextTheme() {
    themePref = THEMES[themePref][0];
    try { localStorage.setItem('foodbook-theme', themePref); } catch { /* хранилище недоступно */ }
    applyTheme();
    render();
    snack(THEMES[themePref][2]);
  }

  // ============ Шапка и вкладки ============
  const TABS = [['order', 'restaurant', 'Ужин'], ['mine', 'history', 'Мои заказы'], ['orders', 'receipt', 'Заказы'], ['menu', 'menu_book', 'Меню'], ['settings', 'tune', 'Настройки']];
  const tabList = () => (manager() ? TABS : TABS.slice(0, 2));
  function header() {
    const d = S.data;
    const notifyTitle = d.me.notify ? 'Напоминать о заказе — включено' : 'Напоминать о заказе — выключено';
    // на телефоне — шапка сверху, вкладки — нижним меню; на компьютере (≥ 1024 px) — боковая панель (.fb-side)
    return `<aside class="fb-side"><header class="fb-top">
      ${logo(36)}
      <div class="fb-title" title="${esc(d.me.name)}"><b>Foodbook</b><span>${esc(dayLong(d.now.date))}</span></div>
      <div class="fb-acts">${btnIcon('theme', THEMES[themePref][1], THEMES[themePref][2] + ' — нажмите, чтобы сменить')}
      ${btnIcon('notify', d.me.notify ? 'bell' : 'bell_off', notifyTitle, d.me.notify ? 'on' : '')}
      ${btnIcon('reload', 'refresh', 'Обновить')}</div>
    </header>` + (tabList().length > 1 ? `<nav class="fb-tabs">${tabList().map(([id, ic, label]) =>
      `<button class="fb-tab ${S.tab === id ? 'on' : ''}" type="button" data-tab="${id}" title="${label}">${icon(ic, 18)}<span>${label}</span></button>`).join('')}</nav>
      <div class="fb-me" title="Вы вошли как ${esc(d.me.name)}">${esc(d.me.name)}</div>` : '') + '</aside>';
  }
  // компьютер: широкий экран — несколько колонок, неделя меню сеткой; смена ширины окна перерисовывает экран
  const deskMq = matchMedia('(min-width: 1024px)');
  const desk = () => deskMq.matches;

  // ============ Заказ ============
  const toMin = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : 0; };
  const nowMin = () => S.data.now.min + Math.floor((Date.now() - S.loadedAt) / 60000);
  function leftText(m) {
    if (m <= 0) return 'меньше минуты';
    const h = Math.floor(m / 60), r = m % 60;
    return h ? `${h} ч${r ? ` ${r} мин` : ''}` : `${r} мин`;
  }
  const plural = (n, one, few, many) => (n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many);
  // меню дня: категория — подписью, основное блюдо — строкой, замены — плашками под ним
  const dayMenu = items => '<div class="dm">' + items.map(i => `<div class="dm-row"><div class="dm-cat">${esc(i.category)}</div>
    <div class="dm-dish"><div class="dm-main">${esc(i.options[0])}</div>${i.options.length > 1
    ? `<div class="dm-alts">${i.options.slice(1).map(o => `<span>${esc(o)}</span>`).join('')}</div>` : ''}</div></div>`).join('') + '</div>';
  const WD2 = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

  // день словами: «сегодня», «завтра», «в субботу, 28 ноября» / «на сегодня», «на субботу, 28 ноября»
  const WD_ACC = ['понедельник', 'вторник', 'среду', 'четверг', 'пятницу', 'субботу', 'воскресенье'];
  const relDay = ymd => { const n = S.data.now.date; return ymd === n ? 'сегодня' : ymd === addDays(n, 1) ? 'завтра' : ymd === addDays(n, -1) ? 'вчера' : ''; };
  const wdDate = ymd => `${WD_ACC[weekday(ymd) - 1]}, ${fmt(ymd, { day: 'numeric', month: 'long' })}`;
  const onDay = ymd => relDay(ymd) || `в${weekday(ymd) === 2 ? 'о' : ''} ${wdDate(ymd)}`;
  const forDay = ymd => (relDay(ymd) && relDay(ymd) !== 'вчера' ? 'на ' + relDay(ymd) : 'на ' + wdDate(ymd));

  function banner() {
    const t = today(), o = curOrder(), now = S.data.now.date;
    const ordered = o && !o.skip;
    const fd = forDay(t.date), od = onDay(t.date);
    const b = (cls, ic, title, sub = '', end = '') => `<div class="banner ${cls}">${icon(ic)}<div class="grow"><div>${title}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>${end}</div>`;
    // номер заказа на этот день — крупно справа: по нему выдают ужин
    const num = ordered && o.num ? `<div class="ord-num" title="Номер вашего заказа на этот день"><span>№</span><b>${o.num}</b></div>` : '';
    const left = `<span class="dl">${leftText(toMin(t.close) - nowMin())}</span>`;
    if (t.state === 'nomenu') return b('nomenu', 'info', `${cap(fd)} меню нет`, 'Ужин не заказывают. Меню появится здесь, когда его загрузят.');
    if (t.state === 'noorder') return b('nomenu', 'info', `${cap(od)} ужин не заказывают`, 'Меню — ниже.');
    if (t.state === 'later') return b('soon', 'time', `Заказ ${fd} — ${onDay(t.orderDate)}, с ${esc(t.open)} до ${esc(t.close)}`, 'Меню — ниже.');
    if (t.state === 'soon') return b('soon', 'time', `Приём заказов ${fd} — с ${esc(t.open)} до ${esc(t.close)}`, 'Меню — ниже.');
    if (t.state === 'closed') {
      return b('closed', 'time', t.orderDate && t.orderDate !== now ? `Заказ ${fd} принимали ${onDay(t.orderDate)} до ${esc(t.close)}` : `Приём заказов закрыт в ${esc(t.close)}`,
        ordered ? 'Ваш заказ — ниже.' : o && o.skip ? 'Вы отметили, что не будете ужинать.' : t.date === now ? 'Вы сегодня не заказывали.' : `Вы не заказывали ужин ${fd}.`, num);
    }
    if (ordered) return b('ok', 'check', t.date === now ? 'Заказ принят' : `Ужин ${fd} заказан`, `Изменить можно до ${esc(t.close)} · осталось ${left}`, num);
    if (o && o.skip) return b('closed', 'cancel', `Вы не будете ужинать ${od}`, `Передумаете — выберите блюда до ${esc(t.close)}`);
    return b('open', 'time', `Закажите ужин ${fd} до ${esc(t.close)} · осталось ${left}`, 'Основное меню уже отмечено — нажмите «Заказать» или замените блюдо.');
  }

  // несколько ужинов с приёмом сегодня (в пятницу — пятница, суббота, воскресенье) — вкладками по дням
  function dayTabs() {
    const tabs = orderTabs();
    if (tabs.length < 2) return '';
    const cur = today().date;
    return `<div class="dchips" role="tablist" aria-label="День ужина">${tabs.map(d => {
      const o = S.data.orders[d.date], on = d.date === cur;
      const live = d.state === 'open' || d.state === 'soon';
      const what = o ? (o.skip ? ' — не буду ужинать' : ' — заказано') : live ? '' : ' — приём закрыт';
      return `<button class="dchip ${on ? 'on' : ''} ${live || o ? '' : 'none'}" type="button" role="tab" aria-selected="${on}" data-act="oday:${d.date}"
        title="${esc(dayLong(d.date) + what)}"><span>${WD2[weekday(d.date) - 1]}</span><b>${Number(d.date.slice(8))}</b>${o ? `<i class="dchip-ok">${icon(o.skip ? 'cancel' : 'check', 12)}</i>` : ''}</button>`;
    }).join('')}</div>`;
  }

  function orderView() {
    const t = today();
    let html = dayTabs() + banner();
    if (t.items) {
      const saved = savedChoices();
      const open = t.state === 'open' && (!saved || S.editing === t.date);
      const shown = open ? S.sel : saved;
      // «Комплекс» — основное блюдо в каждой категории одним нажатием; «Свой выбор» — раскрывает категории для замен
      // на компьютере варианты всех категорий видны сразу (плашками) — переключатель не нужен
      const flat = open && desk();
      if (open && !flat && t.items.some(i => i.options.length > 1 || t.items.length > 1)) {
        const cx = same(S.sel, mainSel(t.items));
        html += `<div class="cx" role="radiogroup" aria-label="Состав ужина">
          <button class="cx-b ${cx ? 'on' : ''}" type="button" role="radio" aria-checked="${cx}" data-act="cx-on" title="Основное блюдо в каждой категории">${icon('restaurant', 18)}Комплекс</button>
          <button class="cx-b ${cx ? '' : 'on'}" type="button" role="radio" aria-checked="${!cx}" data-act="cx-own" title="Выбрать замены или убрать ненужное">${icon('tune', 18)}Свой выбор</button></div>`;
      }
      for (const it of t.items) {
        const cat = it.category, main = it.options[0];
        // приём закрыт и заказа нет — просто меню дня (основное блюдо), без отметок
        const cur = shown ? shown[cat] : main;
        const can = open || (t.state !== 'open' && it.options.length > 1);
        const exp = can && (flat || S.expanded.has(cat));
        const tag = !shown ? '' : cur == null ? '<span class="cat-tag none">не нужно</span>'
          : cur === main ? (it.options.length > 1 ? '<span class="cat-tag">основное</span>' : '') : '<span class="cat-tag alt">замена</span>';
        const more = it.options.length > 1 ? `${it.options.length - 1} ${plural(it.options.length - 1, 'замена', 'замены', 'замен')}` : open ? 'можно убрать' : '';
        html += `<section class="card cat ${exp ? 'exp' : ''}">
          <button class="cat-head" type="button" ${can && !flat ? `data-expand="${esc(cat)}" aria-expanded="${exp}"` : 'disabled'}>
            <span class="cat-txt"><span class="cat-name">${esc(cat)}</span>
              <span class="cat-pick ${cur == null ? 'none' : ''}">${cur == null ? 'Не нужно' : esc(cur)}</span></span>
            ${tag}${can && !flat ? `<span class="cat-more">${exp ? '' : more}${icon('expand', 20)}</span>` : ''}
          </button>`;
        if (exp) {
          html += '<div class="cat-opts">' + it.options.map((op, n) => `
            <button class="opt ${shown && cur === op ? 'on' : ''}" type="button" data-pick="${esc(cat)}" data-val="${esc(op)}" ${open ? '' : 'disabled'}>
              <span class="mark">${shown && cur === op ? icon('check', 14) : ''}</span><span>${esc(op)}</span>${n === 0 && it.options.length > 1 ? '<span class="tag">основное</span>' : ''}
            </button>`).join('') + (open ? `
            <button class="opt none ${cur == null ? 'on' : ''}" type="button" data-pick="${esc(cat)}" data-val="">
              <span class="mark">${cur == null ? icon('check', 14) : ''}</span><span>Не нужно</span></button>` : '') + '</div>';
        }
        html += '</section>';
      }
      if (open) html += pjFields();
      else if (saved) html += pjView(curOrder());
    }
    return `<div class="ord-grid"><div class="ord-main">${html}${orderBar()}</div><div class="ord-side">${weekCard()}</div></div>`;
  }

  // Проект и задача: поле с выпадающим списком — пустое поле показывает недавние, при вводе — поиск по тому, что
  // человек уже вводил. Новое значение — просто ввести. Меняет только список, без перерисовки экрана (фокус не теряется)
  function pjFields() {
    const f = (field, label, hint, ic, ph, max) => `<div class="pj-f">
      <label for="pj-${field}">${icon(ic, 16)}${label}${hint}</label>
      <div class="pj-box"><input id="pj-${field}" class="field" data-pj="${field}" type="text" role="combobox" aria-expanded="false"
        aria-controls="pjList-${field}" aria-autocomplete="list" autocomplete="off" maxlength="${max}" placeholder="${ph}" value="${esc(S.pj[field])}">
      <ul class="sugg pj-list" id="pjList-${field}" role="listbox" hidden></ul></div></div>`;
    return `<section class="card pj" id="pj">
      ${teamField()}
      ${f('project', 'Проект', '<span class="pj-req" aria-label="обязательно">*</span>', 'folder', 'Название проекта', 100)}
      ${f('task', 'Задача', '<span class="hint">по желанию</span>', 'task', 'Номер или название задачи', 200)}</section>`;
  }
  // команда — в профиле: выбирают один раз, дальше она подставляется в каждый заказ; поле есть, только если команды заведены
  const teams = () => (S.data && S.data.teams) || [];
  const myTeam = () => teams().find(t => t.id === S.data.me.teamId) || null;
  // команды — радиокнопками-плашками; attr — атрибут с id команды для обработчика нажатий
  const teamRadios = (list, cur, attr, id = '') => `<div class="ft-radios"${id ? ` id="${id}"` : ''} role="radiogroup" aria-label="Команда">${list.map(t =>
    `<button type="button" class="ft-radio${t.id === cur ? ' on' : ''}" role="radio" aria-checked="${t.id === cur}" ${attr}="${t.id}"><span class="dot" aria-hidden="true"></span>${esc(t.name)}</button>`).join('')}</div>`;
  function teamField() {
    if (!teams().length) return '';
    const t = myTeam();
    return `<div class="pj-f pj-tf"><div class="pj-lbl">${icon('group', 16)}Команда<span class="pj-req" aria-label="обязательно">*</span>
      <span class="hint">запомнится для следующих заказов</span></div>${teamRadios(teams(), t ? t.id : null, 'data-team-pick', 'pj-team')}</div>`;
  }
  function pjView(o) {
    if (!o) return '';
    return `<section class="card pj-view">${o.team ? `<div>${icon('group', 16)}<span class="muted">Команда</span><b>${esc(o.team)}</b></div>` : ''}
      <div>${icon('folder', 16)}<span class="muted">Проект</span>${o.project ? `<b>${esc(o.project)}</b>` : '<span class="muted">не указан</span>'}</div>
      ${o.task ? `<div>${icon('task', 16)}<span class="muted">Задача</span><span>${esc(o.task)}</span></div>` : ''}</section>`;
  }
  // отметить выбранную команду в группе без перерисовки экрана (введённый проект и фокус не теряются)
  function markRadios(group, id) {
    group.classList.remove('invalid');
    for (const b of group.querySelectorAll('.ft-radio')) {
      const on = Number(b.getAttribute('data-team-pick') || b.getAttribute('data-aot')) === id;
      b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on));
    }
  }
  async function pickTeam(id) {
    const prev = S.data.me.teamId, t = teams().find(x => x.id === id);
    if (!t || prev === id) return;
    S.data.me.teamId = id;
    const g = document.getElementById('pj-team');
    if (g) markRadios(g, id);
    haptic();
    try { const r = await api('PUT', 'api/me', { team: id }); S.data.me.teamId = r.teamId; } catch (e) {
      S.data.me.teamId = prev; snack(e.message, true); if (g) markRadios(g, prev);
    }
  }
  // typed: пользователь печатал — список фильтруется; только открыли поле — все недавние, текущее значение отмечено
  const pj = { field: null, active: -1, list: [], typed: false };
  function pjOptions(field, q) {
    const t = norm(q.trim());
    let list;
    if (field === 'project') list = histProjects().map(v => ({ v, sub: '' }));
    else {
      // задачи выбранного проекта первыми; задачи других проектов — с подписью проекта
      const p = S.pj.project.trim(), seen = new Set();
      list = [];
      for (const h of [...hist().filter(x => x.project === p), ...hist().filter(x => x.project !== p)]) {
        if (!h.task || seen.has(h.task)) continue;
        seen.add(h.task);
        list.push({ v: h.task, sub: h.project === p ? '' : h.project });
      }
      if (!t && list.some(x => !x.sub)) list = list.filter(x => !x.sub);
    }
    return t ? list.filter(x => norm(x.v).includes(t)).slice(0, 20) : list.slice(0, 8);
  }
  // совпадение с введённым — жирным (norm не меняет длину строки)
  function pjMark(v, q) {
    const t = norm(q.trim()), i = t ? norm(v).indexOf(t) : -1;
    return i < 0 ? esc(v) : esc(v.slice(0, i)) + '<b>' + esc(v.slice(i, i + t.length)) + '</b>' + esc(v.slice(i + t.length));
  }
  function pjRender() {
    for (const field of ['project', 'task']) {
      const inp = document.getElementById('pj-' + field), ul = document.getElementById('pjList-' + field);
      if (!inp || !ul) continue;
      const q = pj.field === field && pj.typed ? inp.value : '';
      const list = pj.field === field ? pjOptions(field, q) : [];
      if (pj.field === field) { pj.list = list; pj.active = Math.min(pj.active, list.length - 1); }
      inp.setAttribute('aria-expanded', String(list.length > 0));
      ul.hidden = !list.length;
      if (!list.length) { inp.removeAttribute('aria-activedescendant'); continue; }
      ul.innerHTML = `<li class="pj-h" role="presentation">${q.trim() ? 'Вы уже вводили' : 'Недавние'}</li>` + list.map((x, i) => `
        <li role="option" id="pjo-${field}-${i}" data-pj-pick="${i}" aria-selected="${i === pj.active}" class="${i === pj.active ? 'active' : ''}${!q && x.v === inp.value.trim() ? ' cur' : ''}">
          <span class="pj-v">${pjMark(x.v, q)}</span>${x.sub ? `<span class="pj-sub">${esc(x.sub)}</span>` : ''}</li>`).join('');
      if (pj.active >= 0) { inp.setAttribute('aria-activedescendant', `pjo-${field}-${pj.active}`); ul.querySelector('li.active')?.scrollIntoView({ block: 'nearest' }); }
      else inp.removeAttribute('aria-activedescendant');
    }
  }
  function pjClose() { if (pj.field) { pj.field = null; pj.active = -1; pjRender(); } }
  function pjPick(field, v) {
    S.pj[field] = v;
    const inp = document.getElementById('pj-' + field);
    if (inp) { inp.value = v; inp.classList.remove('invalid'); }
    if (field === 'project') {
      // задача от другого проекта к этому не подходит — подставляем последнюю задачу выбранного проекта
      const own = new Set(hist().filter(h => h.project === v).map(h => h.task));
      if (!S.pj.task || (!own.has(S.pj.task) && hist().some(h => h.task === S.pj.task))) {
        S.pj.task = lastTask(v);
        const ti = document.getElementById('pj-task');
        if (ti) ti.value = S.pj.task;
      }
    }
    haptic();
    pjClose();
    barSync();
    if (field === 'project') document.getElementById('pj-task')?.focus();
  }
  // нижняя панель заказа без перерисовки экрана — после ввода проекта или задачи
  function barSync() {
    const bar = root.querySelector('.fb-order .fb-bar');
    if (bar) bar.outerHTML = orderBar();
  }

  // дальше в меню: следующие дни, каждый раскрывается
  function weekCard() {
    const tabs = new Set(orderTabs().map(d => d.date));
    const days = (S.data.week || []).filter(d => d.date > S.data.now.date && !tabs.has(d.date));
    if (!days.length) return '';
    return `<h3 class="fb-sub">${icon('menu_book', 16)} Дальше в меню</h3><section class="card wk">` + days.map(d => `
      <details class="wk-day"><summary><b>${esc(dayShort(d.date))}</b><span>${esc(d.items.map(i => i.options[0]).join(' · '))}</span>${icon('expand', 18)}</summary>
      ${dayMenu(d.items)}</details>`).join('') + '</section>';
  }

  function orderBar() {
    const t = today(), o = curOrder();
    if (!t.items || t.state !== 'open') return '';
    const saved = savedChoices();
    const changed = !saved || !same(saved, S.sel) || pjChanged(o);
    const any = Object.values(S.sel).some(Boolean);
    const bar = inner => `<div class="fb-bar"><div class="fb-bar-in">${inner}</div></div>`;
    // заказ сделан — просмотр: отменить или «Изменить заказ»; в режиме правки — «Отмена» и «Сохранить изменения»
    if (saved && S.editing !== t.date) {
      return bar(`<button class="btn-tonal" type="button" data-act="unorder" title="Отменить заказ">${icon('delete')}</button>
        <button class="btn-filled" type="button" data-act="edit-order" title="Поменять блюда в заказе">${icon('edit')}Изменить заказ</button>`);
    }
    if (saved) {
      return bar(`<button class="btn-tonal" type="button" data-act="edit-cancel" title="Не менять заказ">${icon('close')}<span>Отмена</span></button>
        <button class="btn-filled" type="button" data-act="order" ${(!changed || !any) ? 'disabled' : ''}>Сохранить изменения</button>`);
    }
    const left = !o ? `<button class="btn-tonal" type="button" data-act="skip" title="Не буду ужинать ${esc(onDay(t.date))}">${icon('cancel')}<span>Не буду</span></button>` : '';
    return bar(`${left}<button class="btn-filled" type="button" data-act="order" ${!any ? 'disabled' : ''}>Заказать</button>`);
  }


  async function saveOrder(btn, body) {
    await busy(btn, async () => {
      const date = today().date;
      const r = await api('PUT', 'api/order', { date, ...body });
      S.editing = null;
      S.data.orders[date] = r.order;
      if (r.order && !r.order.skip && r.order.project) {
        const { project, task } = r.order;
        S.data.history = [{ project, task }, ...hist().filter(h => !(h.project === project && h.task === task))];
      }
      if (date === S.data.today.date) S.data.order = r.order;
      S.expanded.clear();
      haptic('success');
      snack(body.skip ? 'Отметил: не будете ужинать' : r.order && r.order.num ? `Заказ принят · № ${r.order.num}` : 'Заказ принят');
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // ============ Заказы (ответственный) ============
  // ============ Мои заказы: по дням, новые сверху, по месяцам; более ранние — подгрузкой ============
  async function loadMine(more) {
    const list = more && S.mine ? S.mine.orders : [];
    const before = list.length ? list[list.length - 1].date : '';
    const r = await api('GET', 'api/my-orders' + (before ? '?before=' + before : ''));
    S.mine = { orders: [...list, ...r.orders], more: r.more };
  }
  function mineView() {
    const m = S.mine;
    if (!m) return '<div class="fb-center"><span class="spinner"></span></div>';
    if (!m.orders.length) return `<div class="card empty">${icon('history')} Заказов пока нет — закажите ужин на вкладке «Ужин».</div>`;
    const now = S.data.now.date, year = now.slice(0, 4), month = now.slice(0, 7);
    // заказ на день, когда приём ещё открыт, — можно открыть и поменять
    const open = new Set(orderTabs().filter(d => d.state === 'open').map(d => d.date));
    const thisMonth = m.orders.filter(o => !o.skip && o.date.startsWith(month)).length;
    let html = `<div class="stat"><div><b>${thisMonth}</b><span>${plural(thisMonth, 'ужин', 'ужина', 'ужинов')} в ${fmt(now, { month: 'long' }).replace(/ь$/, 'е').replace(/й$/, 'е').replace(/т$/, 'те')}</span></div></div>`;
    let cur = '';
    for (const o of m.orders) {
      const mo = o.date.slice(0, 7);
      if (mo !== cur) {
        if (cur) html += '</section>';
        cur = mo;
        const name = cap(fmt(o.date, { month: 'long' })) + (o.date.slice(0, 4) !== year ? ' ' + o.date.slice(0, 4) : '');
        html += `<section class="card my-month"><h2>${esc(name)}</h2>`;
      }
      const rel = relDay(o.date);
      const head = `<div class="my-h"><b>${esc(dayShort(o.date))}</b>${rel ? `<span class="my-rel">${rel}</span>` : ''}<span class="grow"></span>` +
        (o.num && !o.skip ? `<span class="my-num" title="Номер заказа — по нему выдают ужин">№ ${o.num}</span>` : '') +
        (open.has(o.date) ? btnIcon('mine-open:' + o.date, 'edit', 'Открыть заказ — можно поменять', 'sm') : '') + '</div>';
      const body = o.skip ? '<div class="my-skip">Без ужина</div>'
        : `<div class="my-dishes">${o.dishes.map(d => `<span title="${esc(d.category)}">${esc(d.name)}</span>`).join('')}</div>` +
          (o.project || o.team ? `<div class="my-ref">${o.project ? `<span class="my-pj">${icon('folder', 14)}${esc(o.project + (o.task ? ' / ' + o.task : ''))}</span>` : ''}` +
            `${o.team ? `<span class="my-team" title="Команда">${esc(o.team)}</span>` : ''}</div>` : '');
      html += `<div class="my-row${o.date >= now ? ' ahead' : ''}">${head}${body}</div>`;
    }
    html += '</section>';
    if (m.more) html += `<button class="btn-tonal my-more" type="button" data-act="mine-more">${icon('history', 18)}Показать раньше</button>`;
    return html;
  }

  async function loadOrders() {
    S.orders = await api('GET', 'api/orders?date=' + S.ordersDate);
  }
  function ordersView() {
    const s = S.orders;
    const nav = `<div class="datebar">${btnIcon('day-prev', 'left', 'Предыдущий день')}<b>${esc(dayLong(S.ordersDate))}</b>${btnIcon('day-next', 'right', 'Следующий день')}</div>`;
    if (!s) return nav + '<div class="fb-center"><span class="spinner"></span></div>';
    if (!s.items.length) return nav + '<div class="card empty">На этот день меню нет.</div>';
    const dd = s.day, on = dd.orderDate && dd.orderDate !== S.data.now.date ? ` ${onDay(dd.orderDate)}` : '';
    const st = dd.state === 'noorder' ? 'На этот день заказ не принимают' + (dd.schedule ? ` (расписание «${esc(dd.schedule)}»)` : ' — нет расписания')
      : dd.state === 'open' ? `Приём идёт до ${esc(dd.close)}` : dd.state === 'soon' ? `Приём с ${esc(dd.open)} до ${esc(dd.close)}`
        : dd.state === 'later' ? `Приём${on}, с ${esc(dd.open)} до ${esc(dd.close)}` : `Приём закрыт${on ? ` (был${on})` : ''}`;
    let html = nav + `<div class="ords-grid"><div class="ords-col"><div class="stat"><div><b>${s.orders.length}</b><span>заказали</span></div><div><b>${s.skipped.length}</b><span>не будут</span></div><div><b>${s.silent.length}</b><span>не ответили</span></div></div>`;
    // сводка уходит сама в момент закрытия приёма — показываем кому и когда
    const a = s.auto || {};
    const who = a.to ? `${a.toCount > 1 ? 'ответственным' : 'ответственному'} — ${esc(a.to)}` : 'администраторам';
    const live = dd.state === 'open' || dd.state === 'soon' || dd.state === 'later';
    const note = live ? `${on ? cap(on.trim()) + ' в' : 'В'} ${esc(a.at)} приём закроется, и сводка с файлом сама уйдёт в бот ${who}`
      : a.sent ? `Сводка с файлом ушла в бот ${who}` : st;
    html += `<section class="card"><h2>Итого <span class="spacer"></span>
      ${btnIcon('download-summary', 'download', 'Скачать сводку — файл xlsx')}
      ${btnIcon('send-summary', 'send', 'Прислать сводку с файлом xlsx мне в бот')}</h2>
      <div class="sum-note">${icon(a.sent ? 'check' : 'time', 16)}<span>${note}</span></div>
      ${a.stale ? `<div class="sum-note stale">${icon('info', 16)}<span>Заказы менялись после сводки — отправьте её заново ${who}</span>
        <button class="btn-tonal sm" type="button" data-act="resend-summary" title="Отправить сводку с файлом заново">${icon('send', 18)}<span>Заново</span></button></div>` : ''}`;
    const rows = s.totals.filter(t => t.dishes.length);
    html += rows.length ? `<table class="tot">${rows.map(t => `<tr><th colspan="2">${esc(t.category)}</th></tr>` +
      t.dishes.map(d => `<tr><td>${esc(d.name)}</td><td class="n">${d.count}</td></tr>`).join('')).join('')}</table>` : '<div class="empty">Заказов пока нет.</div>';
    html += '</section>';
    html += readyCard(s);
    // итоги по командам — у каждой число заказов и блюда
    if ((s.teams || []).length) {
      html += `<section class="card"><h2>${icon('group', 16)} По командам · ${s.teams.filter(t => !t.none).length}</h2>` + s.teams.map(t => `<div class="ft-sum">
        <div class="ft-sum-h"><b class="${t.none ? 'muted' : ''}">${esc(t.team)}</b><span class="n">${t.count}</span></div>
        <div class="ft-sum-d">${esc(t.totals.flatMap(c => c.dishes.map(d => `${d.name} ${d.count}`)).join(' · '))}</div></div>`).join('') + '</section>';
    }
    html += '</div><div class="ords-col">';
    // администратор меняет и отменяет заказы, заказывает за сотрудника — в любой день с меню, и после закрытия приёма
    const adm = !!s.canEdit;
    const acts = (id, name, has) => (adm ? `<span class="p-acts">${has
      ? btnIcon('aord-edit:' + id, 'edit', `Изменить заказ: ${name}`, 'sm') + btnIcon('aord-del:' + id, 'delete', `Отменить заказ: ${name}`, 'sm')
      : btnIcon('aord-new:' + id, 'person_add', `Заказать за сотрудника: ${name}`, 'sm')}</span>` : '');
    if (s.orders.length) {
      html += `<section class="card"><h2>По сотрудникам · ${s.orders.length}</h2>` + s.orders.map(o => `<div class="person${adm ? ' has-acts' : ''}"><div class="p-main"><b>${o.num ? `<span class="pnum">№ ${o.num}</span>` : ''}${esc(o.name)}${o.team ? `<span class="pteam">${esc(o.team)}</span>` : ''}</b>
        <span>${personLine(s.items, o.choices)}</span>
        <span class="pl-ref">${icon('folder', 14)}${o.project ? esc(o.project) + (o.task ? ` <span class="muted">· ${esc(o.task)}</span>` : '') : '<span class="muted">проект не указан</span>'}</span></div>${acts(o.userId, o.name, true)}</div>`).join('') + '</section>';
    }
    const plain = list => (adm ? list.map(p => `<div class="person has-acts"><div class="p-main"><b>${esc(p.name)}</b></div>${acts(p.id, p.name, false)}</div>`).join('')
      : `<div class="wk-line">${esc(list.map(p => p.name).join(', '))}</div>`);
    if (s.skipped.length) html += `<section class="card"><h2>Не будут ужинать · ${s.skipped.length}</h2>${plain(s.skipped.map(o => ({ id: o.userId, name: o.name })))}</section>`;
    if (s.silent.length) {
      html += `<section class="card"><h2>Не ответили · ${s.silent.length}</h2>${plain(s.silent)}
        <div class="small muted" style="margin-top:6px">Те, кто хоть раз открывал Foodbook.</div></section>`;
    }
    return html + '</div></div>';
  }

  // ============ «Ужин привезли»: уведомление всем, кто заказал, — свой текст или один из недавних ============
  function readyCard(s) {
    const r = s.ready || {}, n = s.orders.length;
    if (!n) return '';
    const last = r.last;
    const note = !r.bot ? `${icon('info', 16)}<span>Бот Foodbook не подключён — уведомление не отправить</span>`
      : last ? `${icon('check', 16)}<span>Уведомление ушло${last.on && last.on !== S.data.now.date ? ' ' + esc(dayShort(last.on)) : ''} в ${esc(last.at)} · ${last.n} из ${last.of}${last.by ? ` · ${esc(last.by)}` : ''}<q>${esc(last.text)}</q></span>`
        : `${icon('time', 16)}<span>Когда ужин привезут — сообщите ${n} ${plural(n, 'заказавшему', 'заказавшим', 'заказавшим')}: каждому придёт уведомление с его номером и блюдами</span>`;
    return `<section class="card rdy"><h2>${icon('bell', 16)} Ужин привезли<span class="spacer"></span>
      ${r.bot ? btnIcon('ready-open', 'bell', last ? 'Отправить уведомление ещё раз' : 'Сообщить заказавшим, что ужин привезли', 'rdy-btn') : ''}</h2>
      <div class="sum-note${last ? ' rdy-done' : ''}">${note}</div></section>`;
  }
  function openReady() {
    const s = S.orders;
    if (!s || !s.orders.length) return;
    const r = s.ready || {}, texts = r.texts || [], n = s.orders.length, MAX = 500;
    const wrap = document.createElement('div');
    wrap.className = 'layer has-scrim center';
    wrap.innerHTML = `<div class="name-card fb-aord fb-rdy" role="dialog" aria-modal="true" aria-labelledby="rdT">
      <h2 id="rdT">Ужин привезли</h2>
      <p class="sub">${esc(dayLong(S.ordersDate))} · ${n} ${plural(n, 'заказавшему', 'заказавшим', 'заказавшим')}${r.last ? ` · уже отправляли в ${esc(r.last.at)}` : ''}</p>
      <div class="pj-f"><label class="pj-lbl" for="rdText">${icon('bell', 16)}Текст уведомления<span class="hint rd-cnt"></span></label>
        <textarea class="field rd-text" id="rdText" rows="3" maxlength="${MAX}" placeholder="Например: Ужин привезли — можно забирать">${esc(texts[0] || '')}</textarea></div>
      ${texts.length ? `<div class="pj-f"><div class="pj-lbl">${icon('history', 16)}Недавние<span class="hint">нажмите, чтобы подставить</span></div>
        <div class="ao-opts rd-chips">${texts.map((t, i) => `<button type="button" class="ao-opt rd-chip" data-rd="${i}" title="${esc(t)}">${esc(t)}</button>`).join('')}</div></div>` : ''}
      <p class="small muted ao-note">К тексту каждому добавятся его номер заказа и блюда.</p>
      <div class="name-actions"><button type="button" class="btn-text" data-rd-x>Отмена</button>
        <button type="button" class="btn-filled" data-rd-ok>${icon('send', 18)}Отправить</button></div></div>`;
    const ta = wrap.querySelector('#rdText');
    const sync = () => {
      const v = ta.value.trim();
      wrap.querySelectorAll('[data-rd]').forEach(b => { const on = texts[+b.dataset.rd] === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      wrap.querySelector('.rd-cnt').textContent = ta.value.length > MAX - 100 ? `${ta.value.length} / ${MAX}` : '';
    };
    const prev = document.activeElement;
    const close = () => { document.removeEventListener('keydown', onKey, true); wrap.remove(); if (prev && prev.isConnected && prev.focus) prev.focus(); };
    const onKey = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); wrap.querySelector('[data-rd-ok]').click(); }
    };
    const send = async ok => {
      const text = ta.value.trim();
      if (!text) { ta.classList.add('invalid'); ta.focus(); snack('Введите текст уведомления', true); return; }
      await busy(ok, async () => {
        const res = await api('POST', 'api/ready', { date: S.ordersDate, text });
        close();
        haptic('success');
        snack(res.sent < res.of ? `Уведомление отправлено ${res.sent} из ${res.of} — остальным не дошло (бот не запущен)` : `Уведомление отправлено: ${res.of}`, res.sent < res.of);
        if (S.orders === s) s.ready = res.ready;
        render();
      });
    };
    wrap.addEventListener('click', e => {
      const chip = e.target.closest('[data-rd]');
      if (chip) { ta.value = texts[+chip.dataset.rd]; ta.classList.remove('invalid'); sync(); ta.focus(); haptic(); return; }
      if (e.target.closest('[data-rd-x]') || e.target === wrap) { close(); return; }
      const ok = e.target.closest('[data-rd-ok]');
      if (ok) send(ok);
    });
    ta.addEventListener('input', () => { ta.classList.remove('invalid'); sync(); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(wrap);
    sync();
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }

  // ============ Правка заказа администратором ============
  // Окно: блюда по категориям (плашками), проект, задача и команда. Сохранить — заказ сотрудника меняется, ему приходит сообщение
  function personById(id) {
    const s = S.orders;
    const o = s.orders.find(x => x.userId === id) || s.skipped.find(x => x.userId === id);
    if (o) return { id, name: o.name, order: o.skip ? null : o, teamId: o.teamId };
    const u = s.silent.find(x => x.id === id);
    return u ? { id, name: u.name, order: null, teamId: u.teamId } : null;
  }
  function openAdminOrder(id) {
    const s = S.orders, p = personById(id);
    if (!s || !p) return;
    const o = p.order, tl = s.teamList || [];
    const st = {
      ch: o ? { ...o.choices } : Object.fromEntries(s.items.map(i => [i.category, i.options[0]])),
      // команда заказа — по названию; удалённая команда остаётся как была (значение '' — сервер её не трогает)
      team: o ? ((tl.find(t => t.name === o.team) || {}).id || '') : (p.teamId && tl.some(t => t.id === p.teamId) ? p.teamId : ''),
    };
    // команды заказа уже нет в справочнике — показываем её название; не выбрали другую — остаётся она
    const gone = o && o.team && !tl.some(t => t.name === o.team) ? o.team : '';
    const wrap = document.createElement('div');
    wrap.className = 'layer has-scrim center';
    const cats = () => s.items.map((it, ci) => `<div class="ao-cat"><div class="ao-lbl">${esc(it.category)}</div><div class="ao-opts">${
      it.options.map((op, k) => `<button type="button" class="ao-opt${st.ch[it.category] === op ? ' on' : ''}" data-ao="${ci}:${k}" aria-pressed="${st.ch[it.category] === op}">${esc(op)}${k === 0 && it.options.length > 1 ? ' <small>основное</small>' : ''}</button>`).join('')
    }<button type="button" class="ao-opt none${st.ch[it.category] ? '' : ' on'}" data-ao="${ci}:-1" aria-pressed="${!st.ch[it.category]}">Не нужно</button></div></div>`).join('');
    wrap.innerHTML = `<div class="name-card fb-aord" role="dialog" aria-modal="true" aria-labelledby="aoT">
      <h2 id="aoT">${o ? 'Изменить заказ' : 'Заказать за сотрудника'}</h2>
      <p class="sub">${esc(p.name)} · ${esc(dayLong(S.ordersDate))}${o && o.num ? ` · № ${o.num}` : ''}</p>
      <div class="ao-cats">${cats()}</div>
      ${tl.length ? `<div class="pj-f"><div class="pj-lbl">${icon('group', 16)}Команда<span class="pj-req" aria-label="обязательно">*</span>
        ${gone ? `<span class="hint">сейчас: ${esc(gone)} (команды уже нет)</span>` : ''}</div>${teamRadios(tl, st.team, 'data-aot', 'aoTeam')}</div>` : ''}
      <div class="pj-f"><label for="aoProj">${icon('folder', 16)}Проект<span class="pj-req" aria-label="обязательно">*</span></label>
        <input class="field" id="aoProj" type="text" maxlength="100" placeholder="Название проекта" value="${esc(o ? o.project : '')}"></div>
      <div class="pj-f"><label for="aoTask">${icon('task', 16)}Задача<span class="hint">по желанию</span></label>
        <input class="field" id="aoTask" type="text" maxlength="200" placeholder="Номер или название задачи" value="${esc(o ? o.task : '')}"></div>
      <p class="small muted ao-note">Сотруднику придёт сообщение об изменении.${s.auto && s.auto.sent ? ' Сводка уже ушла — после сохранения её можно отправить заново.' : ''}</p>
      <div class="name-actions"><button type="button" class="btn-text" data-ao-x>Отмена</button>
        <button type="button" class="btn-filled" data-ao-ok>${o ? 'Сохранить' : 'Заказать'}</button></div></div>`;
    const prev = document.activeElement;
    const close = () => { closeMenu(); document.removeEventListener('keydown', onKey, true); wrap.remove(); if (prev && prev.isConnected && prev.focus) prev.focus(); };
    const onKey = e => { if (e.key === 'Escape' && !menuEl) { e.preventDefault(); e.stopPropagation(); close(); } };
    wrap.addEventListener('click', async e => {
      const opt = e.target.closest('[data-ao]');
      if (opt) {
        const [ci, k] = opt.dataset.ao.split(':').map(Number), it = s.items[ci];
        st.ch[it.category] = k < 0 ? null : it.options[k];
        wrap.querySelector('.ao-cats').innerHTML = cats();
        haptic();
        return;
      }
      const tr = e.target.closest('[data-aot]');
      if (tr) { st.team = Number(tr.dataset.aot); markRadios(wrap.querySelector('#aoTeam'), st.team); haptic(); return; }
      if (e.target.closest('[data-ao-x]') || e.target === wrap) { close(); return; }
      const ok = e.target.closest('[data-ao-ok]');
      if (!ok) return;
      const project = wrap.querySelector('#aoProj').value.trim(), task = wrap.querySelector('#aoTask').value.trim();
      if (!Object.values(st.ch).some(Boolean)) { snack('Выберите хотя бы одно блюдо', true); return; }
      if (tl.length && !st.team && !gone) { wrap.querySelector('#aoTeam').classList.add('invalid'); snack('Выберите команду', true); return; }
      if (!project) { const pi = wrap.querySelector('#aoProj'); pi.classList.add('invalid'); pi.focus(); snack('Укажите проект', true); return; }
      await busy(ok, async () => {
        const r = await api('PUT', 'api/admin/order', { date: S.ordersDate, userId: p.id, choices: st.ch, project, task, team: st.team || null });
        close();
        haptic('success');
        snack((o ? 'Заказ изменён' : 'Заказ сделан') + (r.order && r.order.num ? ` · № ${r.order.num}` : '') + (r.summarySent ? '. Сводка уже ушла — отправьте её заново' : ''));
        await afterAdminChange(p.id);
      });
    });
    wrap.addEventListener('input', e => e.target.classList.remove('invalid'));
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(wrap);
    (wrap.querySelector('.ao-opt.on') || wrap.querySelector('#aoProj')).focus();
  }
  async function afterAdminChange(id) {
    await loadOrders();
    if (id === S.data.me.id) await load();
    render();
  }
  async function adminCancel(btn, id) {
    const p = personById(id);
    if (!p) return;
    if (!(await confirmBox({ title: 'Отменить заказ?', text: `${p.name} · ${dayLong(S.ordersDate)}. Сотруднику придёт сообщение. Номер заказа больше не выдаётся.`, ok: 'Отменить заказ', danger: true }))) return;
    await busy(btn, async () => {
      const r = await api('DELETE', `api/admin/order?date=${S.ordersDate}&userId=${id}`);
      haptic('success');
      snack('Заказ отменён' + (r.summarySent ? '. Сводка уже ушла — отправьте её заново' : ''));
      await afterAdminChange(id);
    });
  }

  // заказ одной строкой: всё основное — «Основное меню», иначе замены выделены, пропущенное — «без …»
  function personLine(items, ch) {
    const skipped = items.filter(i => !ch[i.category]).map(i => i.category.toLowerCase());
    if (!skipped.length && items.every(i => ch[i.category] === i.options[0])) return '<span class="pl-main">Основное меню</span>';
    const parts = items.filter(i => ch[i.category]).map(i => (ch[i.category] === i.options[0] ? esc(ch[i.category]) : `<b class="pl-alt">${esc(ch[i.category])}</b>`));
    return parts.join(' · ') + (skipped.length ? ` <span class="muted">· без: ${esc(skipped.join(', '))}</span>` : '');
  }

  // ============ Меню (ответственный) ============
  async function loadMenuWeek() {
    const r = await api('GET', `api/menu?from=${S.menuWeek}&to=${addDays(S.menuWeek, 6)}`);
    S.menuDays = r.days; S.menuOrders = r.orders || {};
  }
  const ordersText = n => `${n} ${plural(n, 'заказ', 'заказа', 'заказов')}`;
  const isPast = date => date < S.data.now.date;
  // неделя ещё не прошла целиком — её меню можно править (прошедшие дни в редакторе закрыты)
  const weekOpen = mon => !isPast(addDays(mon, 6));
  // редактор: что уже опубликовано и сколько заказов на неделе, куда ляжет меню
  async function loadEditorWeek() {
    const e = S.editor;
    if (!e) return;
    const mon = e.monday;
    try {
      const r = await api('GET', `api/menu?from=${mon}&to=${addDays(mon, 6)}`);
      if (S.editor !== e || e.monday !== mon) return;
      e.pub = Object.fromEntries(r.days.map(d => [d.date, d.items]));
      e.orders = r.orders || {};
      render();
    } catch { /* без предупреждения — даты сервер всё равно проверит */ }
  }
  const edDate = (e, d) => addDays(e.monday, d.offset);
  const edLive = (e, d) => d.on && !isPast(edDate(e, d));
  const cleanDay = d => d.items.map(i => ({ category: i.category.trim(), options: i.options.map(o => o.trim()).filter(Boolean) })).filter(i => i.category && i.options.length);
  // дни, где уже есть заказы и после публикации меню станет другим
  const changedWithOrders = e => e.days.filter(d => edLive(e, d)).map(d => ({ date: edDate(e, d), items: cleanDay(d) }))
    .filter(d => (e.orders || {})[d.date] && (e.pub || {})[d.date] && JSON.stringify(d.items) !== JSON.stringify(e.pub[d.date]));
  function suggestWeek() {
    const now = S.data.now.date, mon = mondayOf(now);
    const thisWeekHas = (S.data.week || []).some(d => d.date >= mon && d.date <= addDays(mon, 6));
    return weekday(now) <= 2 && !thisWeekHas ? mon : addDays(mon, 7);
  }
  // меню из таблицы → редактор: «День N» → понедельник + N − 1. В редакторе всегда все семь дней недели: дни, которых
  // нет в таблице, — пустые и выключены (включить, добавить категории — и опубликуются)
  function openEditor(days, source, monday) {
    const slots = WEEKDAYS.map((w, n) => ({ offset: n, label: cap(w), on: false, items: [] }));
    for (const d of days) {
      const s = slots[d.day - 1];
      if (!s || s.on) continue;
      Object.assign(s, { label: d.label, on: true, items: d.items.map(i => ({ category: i.category, options: [...i.options] })) });
    }
    S.editor = { monday: monday || suggestWeek(), source, cur: Math.max(0, slots.findIndex(s => s.on)), open: new Set(), days: slots, pub: {}, orders: {} };
    const fresh = slots.findIndex(sl => sl.on && !isPast(addDays(S.editor.monday, sl.offset)));
    if (fresh >= 0) S.editor.cur = fresh;
    S.parseErr = '';
    loadEditorWeek();
  }
  // подтверждение — своё окно в стиле приложения (как в Переговорке), не системное: Отмена / действие; Esc и нажатие
  // мимо — отмена, Enter — действие
  function confirmBox({ title, text, ok, danger = false }) {
    return new Promise(resolve => {
      const wrap = document.createElement('div');
      wrap.className = 'layer has-scrim center';
      wrap.innerHTML = `<div class="name-card fb-confirm" role="alertdialog" aria-modal="true" aria-labelledby="fcT" aria-describedby="fcD">
        <h2 id="fcT">${esc(title)}</h2><p class="sub" id="fcD">${esc(text)}</p>
        <div class="name-actions"><button type="button" class="btn-text" data-fc="0">Отмена</button>
        <button type="button" class="btn-filled${danger ? ' danger' : ''}" data-fc="1">${esc(ok)}</button></div></div>`;
      const prev = document.activeElement;
      const done = yes => {
        document.removeEventListener('keydown', onKey, true);
        wrap.remove();
        if (prev && prev.focus) prev.focus();
        resolve(yes);
      };
      const onKey = e => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
        else if (e.key === 'Enter' && document.activeElement?.dataset.fc !== '0') { e.preventDefault(); done(true); }
      };
      wrap.addEventListener('click', e => {
        const b = e.target.closest('[data-fc]');
        if (b) done(b.dataset.fc === '1');
        else if (e.target === wrap) done(false);
      });
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(wrap);
      wrap.querySelector('[data-fc="1"]').focus();
      haptic('warning');
    });
  }
  // очистить меню недели: прошедшие дни остаются (по ним история заказов)
  async function clearWeek(btn) {
    const now = S.data.now.date, days = (S.menuDays || []).filter(d => d.date >= now);
    if (!days.length) return;
    const past = S.menuDays.length > days.length;
    const today = days.some(d => d.date === now);
    const text = `Меню на ${weekLabel(S.menuWeek)}${past ? ' с сегодняшнего дня' : ''} (${days.length} дн.) уберётся. ` +
      (past ? 'Прошедшие дни останутся. ' : '') +
      (today ? 'Меню на сегодня тоже уберётся — сотрудники получат сообщение, заказать будет нельзя.' : 'Сотрудникам сообщение не придёт.');
    // заказы на убираемые дни остаются в базе, но без меню их не видно и сводка по ним не уйдёт
    const ordered = days.reduce((n, d) => n + ((S.menuOrders || {})[d.date] || 0), 0);
    const warn = ordered ? `\n\nУже есть ${ordersText(ordered)} (${days.filter(d => (S.menuOrders || {})[d.date]).map(d => dayShort(d.date)).join(', ')}). Без меню сотрудники их не увидят, и сводка по ним не уйдёт.` : '';
    if (!(await confirmBox({ title: ordered ? 'Уже есть заказы — очистить меню?' : 'Очистить меню недели?', text: text + warn, ok: 'Очистить', danger: true }))) return;
    await busy(btn, async () => {
      const r = await api('DELETE', `api/menu?from=${S.menuWeek}&to=${addDays(S.menuWeek, 6)}`);
      haptic('success');
      snack(r.removed ? `Меню убрано: ${r.removed} дн.` : 'Убирать нечего');
      S.menuDay = null;
      await load();
      await loadMenuWeek();
      render();
    });
  }
  function editPublished() {
    if (!S.menuDays) return;
    openEditor(S.menuDays.map(d => ({ day: weekday(d.date), label: WEEKDAYS[weekday(d.date) - 1], items: d.items })), 'опубликованное меню', S.menuWeek);
  }

  function menuView() {
    const next = addDays(mondayOf(S.data.now.date), 7);
    const nextMissing = !S.editor && !(S.data.week || []).some(d => d.date >= next);
    let html = (nextMissing ? `<div class="banner open">${icon('info')}<div><div>Меню на ${esc(weekLabel(next))} не загружено</div><div class="sub">Загрузите его ссылкой на Google-таблицу или файлом — сотрудники увидят меню после публикации.</div></div></div>` : '') +
      `<section class="card"><h2>${icon('upload', 16)} Загрузить меню</h2>
      <div class="load-row"><input class="field wide" id="sheetUrl" type="url" inputmode="url" placeholder="Ссылка на Google-таблицу" value="${esc(S.data.cfg.sheetUrl || '')}">
      ${btnIcon('parse-url', 'table', 'Прочитать меню из Google-таблицы')}
      ${btnIcon('pick-file', 'upload', 'Загрузить файл xlsx или csv')}
      <input id="menuFile" type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></div>
      <div class="small muted" style="margin-top:8px">Колонки: День · Категория · Наименование блюда · Вариант. Таблица должна быть открыта по ссылке на чтение — иначе скачайте её файлом. Файл можно прислать и прямо в бот.</div>
      ${S.parseErr ? `<div class="err-text">${esc(S.parseErr)}</div>` : ''}</section>`;
    if (S.editor) return html + editorView();
    const canClear = S.menuDays && S.menuDays.some(d => d.date >= S.data.now.date);
    html += `<section class="card"><h2>Опубликовано<span class="spacer"></span>${canClear ? btnIcon('clear-week', 'delete', 'Очистить меню недели') : ''}${S.menuDays && weekOpen(S.menuWeek) ? btnIcon('edit-published', 'edit', S.menuDays.length ? 'Изменить меню этой недели' : 'Добавить меню на эту неделю') : ''}</h2>
      <div class="week-nav">${btnIcon('mweek-prev', 'left', 'Предыдущая неделя')}<b>${esc(weekLabel(S.menuWeek))}</b>${btnIcon('mweek-next', 'right', 'Следующая неделя')}</div>`;
    if (!S.menuDays) html += '<div class="fb-center" style="min-height:80px"><span class="spinner"></span></div>';
    else if (!S.menuDays.length) html += '<div class="empty">На эту неделю меню не загружено.</div>';
    else {
      // все семь дней; дни без меню — бледные, по нажатию «меню нет»
      const now = S.data.now.date;
      const ds = [0, 1, 2, 3, 4, 5, 6].map(n => addDays(S.menuWeek, n)).map(date => S.menuDays.find(d => d.date === date) || { date, items: null });
      const has = ds.filter(d => d.items);
      const cur = ds.find(d => d.date === S.menuDay) || has.find(d => d.date === now) || has.find(d => d.date > now) || has[0];
      if (desk()) {
        // таблица как в файле меню: День (на все его строки) · Категория · Блюдо · Варианты
        return html + `<div class="wt-wrap"><table class="wt"><thead><tr><th>День</th><th>Категория</th><th>Наименование блюда</th><th>Вариант</th></tr></thead>${ds.map(d => {
          const n = (S.menuOrders || {})[d.date], rows = d.items || [null];
          const day = `<th class="wt-day" scope="rowgroup" rowspan="${rows.length}"><b>${esc(dayShort(d.date))}</b>${d.date === now ? '<span class="cat-tag">сегодня</span>' : ''}${n ? `<div class="muted small">${ordersText(n)}</div>` : ''}</th>`;
          return `<tbody class="${d.items ? '' : 'none'}${d.date === now ? ' today' : ''}${isPast(d.date) ? ' past' : ''}">${rows.map((it, i) => `<tr class="${it && it.options.length > 1 ? 'alt' : ''}">${i ? '' : day}${it
            ? `<td>${esc(it.category)}</td><td>${esc(it.options[0])}</td><td>${it.options.length > 1 ? it.options.slice(1).map(esc).join(', ') : '—'}</td>`
            : '<td class="wt-none" colspan="3">Меню нет</td>'}</tr>`).join('')}</tbody>`; }).join('')}</table></div></section>`;
      }
      html += `<div class="dchips" role="tablist">${ds.map(d => `<button class="dchip ${d === cur ? 'on' : ''} ${d.items ? '' : 'none'}" type="button" role="tab"
        aria-selected="${d === cur}" data-act="mday:${d.date}" title="${esc(dayLong(d.date))}${d.items ? '' : ' — меню нет'}"><span>${WD2[weekday(d.date) - 1]}</span><b>${Number(d.date.slice(8))}</b></button>`).join('')}</div>
        <div class="dm-day">${esc(dayLong(cur.date))}${cur.date === now ? ' · сегодня' : ''}${(S.menuOrders || {})[cur.date] ? ' · ' + ordersText(S.menuOrders[cur.date]) : ''}</div>` +
        (cur.items ? dayMenu(cur.items) : `<div class="empty">На этот день меню нет.${isPast(cur.date) ? '' : ' Добавить — кнопкой ✏️.'}</div>`);
    }
    return html + '</section>';
  }

  function editorView() {
    const e = S.editor;
    const pub = e.pub || {}, orders = e.orders || {};
    const hit = changedWithOrders(e);
    let html = `<section class="card"><h2>${icon('edit', 16)} Проверка перед публикацией<span class="spacer"></span>${btnIcon('ed-cancel', 'close', 'Отменить загрузку')}</h2>
      <div class="small muted" style="margin-bottom:10px">Источник: ${esc(e.source)}. ${desk() ? 'Наименование блюда — основное (оно отмечено у сотрудников заранее), варианты — плашками: текст правится прямо в плашке, × убирает, в «+ вариант» Enter добавляет.' : 'Звёздочка — основное блюдо (оно отмечено у сотрудников заранее).'} Неверно разделённые варианты исправьте прямо здесь.</div>
      <div class="week-nav">${weekOpen(addDays(e.monday, -7)) ? btnIcon('eweek-prev', 'left', 'На неделю раньше') : '<span class="icon-btn" aria-hidden="true"></span>'}<b>Неделя ${esc(weekLabel(e.monday))}</b>${btnIcon('eweek-next', 'right', 'На неделю позже')}</div>` +
      (hit.length ? `<div class="banner warn">${icon('info')}<div><div>Уже есть заказы: ${hit.map(x => `${esc(dayShort(x.date))} — ${ordersText(orders[x.date])}`).join(', ')}</div>
        <div class="sub">Заказы останутся как есть, заказавшим придёт «Меню обновлено» с кнопкой «Проверить заказ». Убранное блюдо останется в их заказе, пока его не поменяют.</div></div></div>` : '');
    if (desk()) return html + editorTable(e) + '</section>';
    // дни — вкладками, на экране один день; категории свёрнуты в строку «название · основное · сколько вариантов»
    const di = Math.min(e.cur || 0, e.days.length - 1);
    html += `<div class="dchips" role="tablist">${e.days.map((d, i) => {
      const date = addDays(e.monday, d.offset), past = isPast(date);
      return `<button class="dchip ${i === di ? 'on' : ''} ${edLive(e, d) ? '' : 'off'} ${past ? 'past' : ''}" type="button" role="tab" aria-selected="${i === di}"
        data-act="ed-day:${i}" title="${esc(d.label)} → ${esc(dayLong(date))}${past ? ' — день прошёл, не меняется' : d.on ? '' : ' — не публикуется'}"><span>${WD2[weekday(date) - 1]}</span><b>${Number(date.slice(8))}</b></button>`;
    }).join('')}</div>`;
    const d = e.days[di], date = addDays(e.monday, d.offset);
    if (isPast(date)) {
      return html + `<div class="ed-day ed-off"><div class="ed-head"><div class="ed-head-t"><b>${esc(dayLong(date))}</b><span>${esc(d.label)}</span></div></div>
        <div class="small muted">День уже прошёл — меню на прошедшие дни не меняется${d.on && d.items.length ? ', этот день не опубликуется' : ''}.</div></div></section>`;
    }
    const dishes = d.items.reduce((n, it) => n + it.options.filter(o => o.trim()).length, 0);
    const allOpen = d.items.length && d.items.every((_, ii) => e.open.has(`${di}:${ii}`));
    html += `<div class="ed-day ${d.on ? '' : 'ed-off'}"><div class="ed-head">
      <input type="checkbox" class="switch" data-ed-on="${di}" ${d.on ? 'checked' : ''} title="Публиковать этот день" aria-label="Публиковать этот день">
      <div class="ed-head-t"><b>${esc(dayLong(date))}</b><span>${esc(d.label)} · ${d.items.length} кат. · ${dishes} блюд${d.on && pub[date] ? ' · <em>заменит опубликованное</em>' : ''}${orders[date] ? ` · <em class="warn">${ordersText(orders[date])}</em>` : ''}</span></div>
      ${d.on && d.items.length ? btnIcon(`ed-all:${di}`, 'expand', allOpen ? 'Свернуть все категории' : 'Развернуть все категории', 'sm' + (allOpen ? ' flip' : '')) : ''}</div>`;
    if (d.on) {
      d.items.forEach((it, ii) => {
        const key = `${di}:${ii}`, open = e.open.has(key), n = it.options.filter(o => o.trim()).length;
        if (!open) {
          html += `<button class="ed-row" type="button" data-act="ed-open:${di}:${ii}" aria-expanded="false" title="Изменить «${esc(it.category || 'Без названия')}»">
            <span class="ed-row-t"><b>${esc(it.category || 'Без названия')}</b><span>${icon('star', 14)}${esc(it.options[0] || '—')}</span></span>
            <span class="ed-row-n">${n}</span>${icon('expand', 20)}</button>`;
          return;
        }
        html += `<div class="ed-cat"><div class="ed-cat-head">
          ${btnIcon(`ed-open:${di}:${ii}`, 'expand', 'Свернуть', 'sm flip')}
          <input class="field" data-ed-cat="${di}:${ii}" value="${esc(it.category)}" aria-label="Категория">
          ${btnIcon(`ed-addopt:${di}:${ii}`, 'add', 'Добавить вариант', 'sm')}${btnIcon(`ed-delcat:${di}:${ii}`, 'delete', 'Убрать категорию', 'sm')}</div>` +
          it.options.map((op, oi) => `<div class="ed-opt">
            ${btnIcon(`ed-main:${di}:${ii}:${oi}`, oi === 0 ? 'star' : 'star_border', oi === 0 ? 'Основное блюдо' : 'Сделать основным', 'sm' + (oi === 0 ? ' is-main' : ''))}
            <input class="field" data-ed-opt="${di}:${ii}:${oi}" value="${esc(op)}" aria-label="Блюдо">
            ${btnIcon(`ed-delopt:${di}:${ii}:${oi}`, 'close', 'Убрать вариант', 'sm')}</div>`).join('') + '</div>';
      });
      html += `<button class="btn-text" type="button" data-act="ed-addcat:${di}">${icon('add', 18)}Категория</button>`;
    } else html += `<div class="small muted">${d.items.length ? 'Этот день не публикуется — включите переключатель, чтобы проверить блюда.'
      : 'Меню на этот день нет. Чтобы добавить — включите переключатель и заполните категории.'}</div>`;
    html += '</div>';
    return html + '</section>';
  }
  // десктоп: та же таблица, что у опубликованного меню, только ячейки — поля ввода; варианты — плашки (каждую можно
  // поправить или убрать) и поле «+ вариант»: Enter или уход из поля добавляет; вставка «А, Б; В» — сразу несколько
  // (запятая перед цифрой — как в «0,300» — не делит, как и при загрузке таблицы)
  const splitAlts = v => v.split(/;|,(?!\d)/).map(x => x.trim()).filter(Boolean);
  const chipSize = v => Math.max(3, v.length + 1);
  function addAlts(t, refocus) {
    const [d, i] = t.dataset.edAdd.split(':').map(Number), add = splitAlts(t.value);
    if (!add.length || !S.editor) return;
    t.value = ''; // после Enter браузер шлёт ещё и change — пустое поле второй раз не добавит
    S.editor.days[d].items[i].options.push(...add);
    render();
    if (refocus) root.querySelector(`[data-ed-add="${d}:${i}"]`)?.focus();
  }
  function editorTable(e) {
    const orders = e.orders || {}, now = S.data.now.date;
    return `<div class="wt-wrap"><table class="wt wt-ed"><thead><tr><th>День</th><th>Категория</th><th>Наименование блюда</th><th>Вариант</th><th aria-label="Действия"></th></tr></thead>${e.days.map((d, di) => {
      const date = edDate(e, d), past = isPast(date), live = d.on && !past;
      const rows = live && d.items.length ? d.items : [null];
      const day = `<th class="wt-day" scope="rowgroup" rowspan="${rows.length}">
        <div class="wt-day-h">${past ? '' : `<input type="checkbox" class="switch sm" data-ed-on="${di}" ${d.on ? 'checked' : ''} title="Публиковать этот день" aria-label="Публиковать ${esc(dayShort(date))}">`}<b>${esc(dayShort(date))}</b></div>
        ${date === now ? '<span class="cat-tag">сегодня</span>' : ''}
        ${orders[date] ? `<div class="small warn-text">${ordersText(orders[date])}</div>` : ''}
        ${live ? `<button class="btn-text sm" type="button" data-act="ed-addcat:${di}" title="Добавить категорию">${icon('add', 16)}Категория</button>` : ''}</th>`;
      const row = (it, ii) => !it
        ? `<td class="wt-none" colspan="4">${past ? 'День прошёл — меню не меняется' + (d.on && d.items.length ? ', не опубликуется' : '') : d.items.length ? 'Не публикуется — включите переключатель' : 'Меню нет — включите переключатель, чтобы добавить'}</td>`
        : `<td><input class="cell" data-ed-cat="${di}:${ii}" value="${esc(it.category)}" placeholder="Категория" aria-label="Категория"></td>
          <td><input class="cell" data-ed-opt="${di}:${ii}:0" value="${esc(it.options[0] || '')}" placeholder="Основное блюдо" aria-label="Основное блюдо"></td>
          <td><div class="vchips">${it.options.map((op, oi) => oi ? `<span class="vchip"><input class="vchip-in" data-ed-opt="${di}:${ii}:${oi}" value="${esc(op)}" size="${chipSize(op)}" aria-label="Вариант"><button class="vchip-x" type="button" data-act="ed-delopt:${di}:${ii}:${oi}" title="Убрать «${esc(op)}»" aria-label="Убрать вариант">${icon('close', 14)}</button></span>` : '').join('')}<input class="vchip-add" data-ed-add="${di}:${ii}" placeholder="+ вариант" aria-label="Добавить вариант"></div></td>
          <td class="wt-act">${btnIcon(`ed-delcat:${di}:${ii}`, 'delete', 'Убрать категорию', 'sm')}</td>`;
      return `<tbody class="${live ? '' : 'none'}${date === now ? ' today' : ''}">${rows.map((it, ii) => `<tr>${ii ? '' : day}${row(it, ii)}</tr>`).join('')}</tbody>`;
    }).join('')}</table></div>`;
  }
  function editorBar() {
    if (!S.editor) return '';
    const n = S.editor.days.filter(d => edLive(S.editor, d)).length;
    return `<div class="fb-bar"><div class="fb-bar-in"><button class="btn-tonal" type="button" data-act="ed-cancel" title="Отменить загрузку">${icon('close')}</button>
      <button class="btn-filled" type="button" data-act="ed-publish" ${n ? '' : 'disabled'}>Опубликовать ${n} дн.</button></div></div>`;
  }

  async function parse(btn, body) {
    await busy(btn, async () => {
      try {
        const r = await api('POST', 'api/menu/parse', body);
        openEditor(r.days, r.source);
        if (body.url) S.data.cfg.sheetUrl = body.url;
        haptic('success');
      } catch (e) { S.parseErr = e.message; haptic('error'); }
      render();
    });
  }
  async function publish(btn) {
    const e = S.editor;
    const days = e.days.filter(d => edLive(e, d)).map(d => ({ date: edDate(e, d), items: cleanDay(d) }));
    const dates = days.map(d => d.date);
    if (new Set(dates).size !== dates.length) { snack('Два дня попадают на одну дату', true); return; }
    const empty = days.find(d => !d.items.length);
    if (empty) { snack(`В меню на ${dayShort(empty.date)} нет блюд`, true); return; }
    const hit = changedWithOrders(e);
    if (hit.length) {
      haptic('warning');
      const ok = await confirmBox({
        title: 'Уже есть заказы',
        text: `${hit.map(x => `${dayLong(x.date)} — ${ordersText(e.orders[x.date])}`).join('\n')}\n\nЗаказы останутся как есть, заказавшим придёт «Меню обновлено» с кнопкой «Проверить заказ». Убранное блюдо останется в их заказе, пока его не поменяют.`,
        ok: 'Всё равно опубликовать',
      });
      if (!ok) return;
    }
    await busy(btn, async () => {
      const r = await api('PUT', 'api/menu', { days });
      S.editor = null;
      S.menuWeek = mondayOf(dates[0]);
      haptic('success');
      snack(`Меню опубликовано: ${days.length} дн.${r.notifyIn ? ` Сообщение сотрудникам — через ${r.notifyIn >= 60 ? Math.round(r.notifyIn / 6) / 10 + ' мин' : r.notifyIn + ' с'}` : ''}`);
      await load();
      await loadMenuWeek();
      render();
    });
  }

  // ============ Настройки ============
  // время — списком через 15 минут в 24-часовом формате: системное поле времени показывает AM/PM по языку браузера
  // как в Переговорке: кнопка-«чип» со значением, по нажатию — список (openMenu) с прокруткой к выбранному
  const TIMES = [];
  for (let m = 0; m < 1440; m += 15) TIMES.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  const MENU_DAYS = WEEKDAYS.map((w, i) => ({ value: String(i + 1), label: 'в ' + (w === 'среда' ? 'среду' : w === 'пятница' ? 'пятницу' : w === 'суббота' ? 'субботу' : w) }));
  // bind — куда записать выбранное в черновике настроек (S.sd): «menuTime» или «open:0» (поле расписания №0)
  function timeSelect(id, value, disabled = false, bind = '') {
    return `<button type="button" class="f-chip f-time" id="${id}" data-menu="time" data-value="${esc(value)}" data-bind="${bind}" aria-haspopup="listbox"
      ${disabled ? 'disabled' : ''}>${esc(value)}</button>`;
  }
  function daySelect(id, value, bind = '') {
    const cur = MENU_DAYS.find(d => d.value === String(value)) || MENU_DAYS[4];
    return `<button type="button" class="f-chip f-sel" id="${id}" data-menu="day" data-value="${cur.value}" data-bind="${bind}" aria-haspopup="listbox">
      <span>${esc(cur.label)}</span>${icon('expand', 18)}</button>`;
  }
  // когда принимают заказ на ужин расписания: в тот же день, накануне или в ближайший такой-то день недели до ужина
  const ORDER_ON = [{ value: 'same', label: 'В день ужина' }, { value: 'prev', label: 'Накануне' },
    ...MENU_DAYS.map(d => ({ value: 'w' + d.value, label: cap(d.label) }))];
  function orderOnSelect(id, value, bind) {
    const cur = ORDER_ON.find(d => d.value === value) || ORDER_ON[0];
    return `<button type="button" class="f-chip f-sel" id="${id}" data-menu="orderon" data-value="${cur.value}" data-bind="${bind}" aria-haspopup="listbox">
      <span>${esc(cur.label)}</span>${icon('expand', 18)}</button>`;
  }
  function sdSet(bind, value) {
    if (!bind || !S.sd) return;
    const [k, i] = bind.split(':');
    if (i === undefined) S.sd[k] = value; else S.sd.list[Number(i)][k] = value;
  }
  let menuEl = null;
  function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
  function openMenu(anchor, items, onPick) {
    closeMenu();
    const sel = anchor.dataset.value;
    const el = menuEl = document.createElement('div');
    el.className = 'menu fb-menu' + (anchor.dataset.menu === 'time' ? ' menu-time' : '');
    el.setAttribute('role', 'listbox');
    el.innerHTML = items.map((it, i) => `<button type="button" class="menu-item${it.value === sel ? ' sel' : ''}" data-i="${i}" role="option"
      aria-selected="${it.value === sel}"><span>${esc(it.label)}</span>${it.value === sel ? icon('check', 18) : ''}</button>`).join('');
    document.body.append(el);
    const r = anchor.getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
    el.style.minWidth = Math.max(r.width, 120) + 'px';
    const w = el.offsetWidth, h = el.offsetHeight;
    let top = r.bottom + 4;
    if (top + h > vh - 8) top = r.top - h - 4 >= 8 ? r.top - h - 4 : Math.max(8, vh - h - 8);
    el.style.left = Math.min(Math.max(8, r.left), vw - w - 8) + 'px';
    el.style.top = top + 'px';
    const cur = el.querySelector('.sel') || el.firstElementChild;
    if (cur) { el.scrollTop = cur.offsetTop - el.clientHeight / 2 + cur.offsetHeight / 2; cur.focus({ preventScroll: true }); }
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-i]');
      if (!b) return;
      closeMenu();
      haptic();
      onPick(items[+b.dataset.i]);
      anchor.focus();
    });
    el.addEventListener('keydown', e => {
      const all = [...el.children], i = all.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); (all[i + (e.key === 'ArrowDown' ? 1 : -1)] || all[i]).focus(); }
      else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeMenu(); anchor.focus(); }
    });
  }
  document.addEventListener('pointerdown', e => { if (menuEl && !menuEl.contains(e.target) && !e.target.closest('[data-menu]')) closeMenu(); });
  addEventListener('resize', closeMenu);
  addEventListener('scroll', e => { if (menuEl && !menuEl.contains(e.target)) closeMenu(); }, true);
  function pickFromMenu(b) {
    if (menuEl) { closeMenu(); return; }
    const done = it => { b.dataset.value = it.value; sdSet(b.dataset.bind, it.value); };
    if (b.dataset.menu === 'time') {
      openMenu(b, TIMES.map(t => ({ value: t, label: t })), it => { done(it); b.textContent = it.label; });
    } else if (b.dataset.menu === 'orderon') {
      openMenu(b, ORDER_ON, it => { done(it); render(); });
    } else {
      openMenu(b, MENU_DAYS, it => { done(it); b.querySelector('span').textContent = it.label; });
    }
  }

  // ============ Расписания приёма ============
  // Черновик S.sd: правки копятся до «Сохранить» и не теряются при перерисовке. Расписание — часы приёма и дни ужина,
  // к которым оно относится (дни недели и/или даты; дата важнее дня недели). День без расписания — заказа нет.
  const sdFrom = c => ({
    menuDay: String(c.menuDay), menuTime: c.menuTime,
    list: (c.schedules || []).map(x => ({ ...x, days: [...x.days], dates: [...x.dates], nudgeOn: !!x.nudge, nudge: x.nudge || '11:00' })),
  });
  const newSchedule = n => ({ id: '', name: `Расписание ${n}`, days: [], dates: [], closed: false, open: '08:00', close: '12:00', nudge: '11:00', nudgeOn: true, openNotify: true, orderOn: 'same' });
  const wdList = days => days.map(d => WD2[d - 1]).join(', ');
  function scheduleCard(x, i) {
    const list = S.sd.list;
    const owner = d => list.find((y, j) => j !== i && y.days.includes(d));
    const sub = !x.days.length && !x.dates.length ? 'Не применено: выберите дни недели или даты'
      : x.closed ? 'Заказа нет' : `${ORDER_ON.find(o => o.value === x.orderOn).label.toLowerCase()}, с ${x.open} до ${x.close}`;
    return `<section class="card sch${x.closed ? ' sch-off' : ''}">
      <div class="sch-head">${icon('time', 18)}<input class="field sch-name" type="text" data-sd="name:${i}" value="${esc(x.name)}" maxlength="40"
        placeholder="Название" aria-label="Название расписания">${btnIcon('sch-del:' + i, 'delete', `Удалить расписание «${x.name}»`)}</div>
      <div class="sch-sub">${esc(sub)}</div>
      <div class="sch-lbl">Дни недели</div>
      <div class="sch-wd" role="group" aria-label="Дни недели">${WD2.map((w, k) => {
        const d = k + 1, on = x.days.includes(d), o = owner(d);
        return `<button type="button" class="sch-day${on ? ' on' : ''}${o ? ' busy' : ''}" data-act="sch-wd:${i}:${d}" aria-pressed="${on}"
          title="${esc(cap(WEEKDAYS[k]) + (o ? ` — сейчас в «${o.name}», нажмите, чтобы перенести сюда` : ''))}">${w}</button>`;
      }).join('')}</div>
      <div class="sch-lbl">Отдельные даты<span class="hint">важнее дней недели: например, праздник или рабочая суббота</span></div>
      <div class="sch-dates">${x.dates.map((dt, k) => `<span class="pchip rp-chip"><span class="pchip-n">${esc(dayShort(dt))}</span>
        <button type="button" data-act="sch-undate:${i}:${k}" title="Убрать ${esc(dayLong(dt))}" aria-label="Убрать ${esc(dayLong(dt))}">${icon('close', 16)}</button></span>`).join('')}
        <input class="field sch-date" type="date" data-sd="date:${i}" min="${S.data.now.date}" title="Добавить дату" aria-label="Добавить дату"></div>
      <div class="row"><label for="scC${i}">Приём закрыт<span class="hint">в эти дни ужин не заказывают</span></label>
        <input type="checkbox" class="switch" id="scC${i}" data-sd="closed:${i}" ${x.closed ? 'checked' : ''}></div>
      ${x.closed ? '' : `<div class="row"><label for="scW${i}">Когда принимать<span class="hint">заказ на выходные — например, в пятницу</span></label>${orderOnSelect('scW' + i, x.orderOn, 'orderOn:' + i)}</div>
      <div class="row"><label for="scO${i}">Открывается</label>${timeSelect('scO' + i, x.open, false, 'open:' + i)}</div>
      <div class="row"><label for="scZ${i}">Закрывается<span class="hint">в это время ответственным уходит сводка</span></label>${timeSelect('scZ' + i, x.close, false, 'close:' + i)}</div>
      <div class="row"><label for="scN${i}">Сообщать об открытии<span class="hint">меню и форма заказа — тем, кто не отключил уведомления</span></label>
        <input type="checkbox" class="switch" id="scN${i}" data-sd="openNotify:${i}" ${x.openNotify ? 'checked' : ''}></div>
      <div class="row"><label for="scR${i}">Напоминать<span class="hint">тем, кто ещё не заказал и не отказался</span></label>
        <input type="checkbox" class="switch" id="scR${i}" data-sd="nudgeOn:${i}" ${x.nudgeOn ? 'checked' : ''}>${timeSelect('scRt' + i, x.nudge, !x.nudgeOn, 'nudge:' + i)}</div>`}
    </section>`;
  }
  function schedulesBlock() {
    const list = S.sd.list;
    const free = [1, 2, 3, 4, 5, 6, 7].filter(d => !list.some(x => x.days.includes(d)));
    return `<h3 class="fb-sub">${icon('time', 16)} Приём заказов</h3>
      <div class="sch-grid">${list.map(scheduleCard).join('')}</div>
      ${free.length ? `<div class="sch-free">${icon('info', 16)}<span>${list.length ? `${esc(wdList(free))} — без расписания: в эти дни ужин не заказывают`
        : 'Расписаний нет — ужин не заказывают ни в какой день'}</span></div>` : ''}
      <button class="btn-tonal sch-addbtn" type="button" data-act="sch-add" title="Добавить расписание приёма">${icon('add')}<span>Расписание</span></button>`;
  }
  function settingsView() {
    const s = S.settings;
    if (!s) return '<div class="fb-center"><span class="spinner"></span></div>';
    const c = s.cfg;
    if (!S.respSel) S.respSel = [...(c.responsible || [])];
    if (!S.sd) S.sd = sdFrom(c);
    const names = S.respSel.map(id => s.people.find(p => p.id === id)).filter(Boolean).map(p => p.name);
    return `${schedulesBlock()}
      <div class="set-grid"><section class="card"><h2>${icon('menu_book', 16)} Загрузка меню</h2>
      <div class="row row-wrap"><label for="sMenuDay">Напомнить ответственному<span class="hint">если меню на следующую неделю ещё нет; дальше — каждый день, пока не загрузят</span></label>
        <span class="row-ctl">${daySelect('sMenuDay', S.sd.menuDay, 'menuDay')}${timeSelect('sMenuTime', S.sd.menuTime, false, 'menuTime')}</span></div>
      </section>
      <section class="card"><h2>${icon('receipt', 16)} Ответственные за ужин</h2>
      ${s.canAssign ? `<div class="rp" id="rp">
          <div class="rp-chips" id="rpChips">${rpChips()}</div>
          <label class="rp-box">${icon('search', 20)}<input id="rpQ" type="text" role="combobox" aria-expanded="false" aria-controls="rpList"
            aria-autocomplete="list" autocomplete="off" placeholder="Добавить: имя или @username" aria-label="Найти сотрудника"></label>
          <ul class="sugg rp-list" id="rpList" role="listbox" aria-multiselectable="true" hidden></ul>
        </div>
        <div class="small muted" style="margin-top:8px">Загружают меню, получают сводку и меняют эти настройки. Назначает администратор.</div>`
        : `<div class="row">${esc(names.length ? names.join(', ') : 'Не назначены — сводку получают администраторы')}</div>`}
      </section>
      ${teamsCard()}
      </div><button class="btn-filled set-save" type="button" data-act="save-settings">${icon('check')}Сохранить</button>`;
  }
  // ============ Команды ============
  // Справочник без участников: сотрудник сам выбирает команду в заказе. Изменения сохраняются сразу, без «Сохранить»
  function teamsCard() {
    const list = S.settings.teams || [];
    return `<section class="card ft-card"><h2>${icon('group', 16)} Команды</h2>
      ${list.length ? `<div class="ft-list">${list.map(t => `<div class="ft-row">
        <input class="field" type="text" data-team-name="${t.id}" value="${esc(t.name)}" maxlength="60" aria-label="Название команды ${esc(t.name)}" title="Изменить название — и Enter">
        <span class="ft-n" title="Выбрали эту команду">${t.members} ${plural(t.members, 'сотрудник', 'сотрудника', 'сотрудников')}</span>
        ${btnIcon('team-del:' + t.id, 'delete', `Удалить команду «${t.name}»`)}</div>`).join('')}</div>`
        : '<div class="small muted">Команд нет — сотрудники заказывают без команды. Добавите первую — выбирать её станет обязательно.</div>'}
      <div class="ft-add"><input class="field" id="teamNew" type="text" maxlength="60" placeholder="Новая команда" aria-label="Название новой команды">
        ${btnIcon('team-add', 'add', 'Добавить команду', 'tonal')}</div>
      <div class="small muted" style="margin-top:8px">Сотрудник выбирает команду при заказе один раз — она запоминается. Сохраняется сразу.</div>
    </section>`;
  }
  async function teamsApply(btn, fn, msg) {
    await busy(btn, async () => {
      const r = await fn();
      S.settings.teams = r.teams;
      S.data.teams = r.teams.map(t => ({ id: t.id, name: t.name }));
      if (S.data.me.teamId && !S.data.teams.some(t => t.id === S.data.me.teamId)) S.data.me.teamId = null;
      haptic('success');
      snack(msg);
      render();
    });
  }
  async function teamAdd(btn) {
    const inp = document.getElementById('teamNew');
    const name = inp ? inp.value.trim().replace(/\s+/g, ' ') : '';
    if (!name) { if (inp) inp.focus(); snack('Введите название команды', true); return; }
    await teamsApply(btn, () => api('POST', 'api/teams', { name }), `Команда «${name}» добавлена`);
    document.getElementById('teamNew')?.focus();
  }
  async function teamRename(inp) {
    const id = Number(inp.dataset.teamName), t = (S.settings.teams || []).find(x => x.id === id);
    const name = inp.value.trim().replace(/\s+/g, ' ');
    if (!t || name === t.name) { if (t) inp.value = t.name; return; }
    if (!name) { inp.value = t.name; snack('Название не может быть пустым', true); return; }
    await teamsApply(null, () => api('PUT', 'api/teams/' + id, { name }), `Команда переименована: «${name}»`);
    // ошибка (например, такое название уже есть) — вернуть прежнее
    const again = root.querySelector(`[data-team-name="${id}"]`);
    if (again && again.value !== ((S.settings.teams || []).find(x => x.id === id) || t).name) again.value = t.name;
  }
  async function teamDel(btn, id) {
    const t = (S.settings.teams || []).find(x => x.id === id);
    if (!t) return;
    const who = t.members ? `${t.members} ${plural(t.members, 'сотрудник', 'сотрудника', 'сотрудников')} выберут команду заново при следующем заказе. ` : '';
    if (!(await confirmBox({ title: `Удалить команду «${t.name}»?`, text: `${who}В сделанных заказах название останется.`, ok: 'Удалить', danger: true }))) return;
    await teamsApply(btn, () => api('DELETE', 'api/teams/' + id), `Команда «${t.name}» удалена`);
  }

  async function saveSettings(btn) {
    const d = S.sd;
    const body = {
      schedules: d.list.map(({ nudgeOn, ...x }) => ({ ...x, nudge: nudgeOn ? x.nudge : '' })),
      menuDay: Number(d.menuDay), menuTime: d.menuTime,
    };
    if (S.settings.canAssign) body.responsible = S.respSel || [];
    await busy(btn, async () => {
      const r = await api('PUT', 'api/settings', body);
      S.settings.cfg = r.cfg;
      S.respSel = null;
      S.sd = null;
      haptic('success');
      if (r.notReached && r.notReached.length) {
        snack(`Сохранено, но ${r.notReached.join(', ')} не получил${r.notReached.length > 1 ? 'и' : ''} сообщение: ` +
          (r.bot ? `пусть откроет @${r.bot} и нажмёт «Запустить»` : 'бот Foodbook не подключён'), true);
      } else snack('Настройки сохранены');
      await load();
      render();
    });
  }

  // ============ Выбор ответственных ============
  // Поле поиска с выпадающим списком: несколько человек, выбранные — метками над полем; меняет только сам блок,
  // без перерисовки экрана (фокус и введённый текст не теряются). Сохраняется кнопкой «Сохранить».
  const norm = s => String(s || '').toLowerCase().replace(/ё/g, 'е');
  const rp = { open: false, active: 0, list: [] };
  function rpChips() {
    const ppl = S.settings.people;
    const sel = (S.respSel || []).map(id => ppl.find(p => p.id === id)).filter(Boolean);
    if (!sel.length) return '<span class="small muted">Не назначены — сводку получают администраторы</span>';
    return sel.map(p => `<span class="pchip rp-chip"><span class="pchip-n">${esc(p.name)}</span>
      <button type="button" data-rp-del="${p.id}" title="Убрать ${esc(p.name)}" aria-label="Убрать ${esc(p.name)}">${icon('close', 16)}</button></span>`).join('');
  }
  function rpRender() {
    const q = document.getElementById('rpQ'), ul = document.getElementById('rpList'), chips = document.getElementById('rpChips');
    if (!q || !ul) return;
    chips.innerHTML = rpChips();
    q.setAttribute('aria-expanded', String(rp.open));
    ul.hidden = !rp.open;
    if (!rp.open) return;
    const t = norm(q.value.trim()).replace(/^@/, '');
    rp.list = S.settings.people.filter(p => !t || norm(p.name).includes(t) || norm(p.username).includes(t));
    rp.active = Math.max(0, Math.min(rp.active, rp.list.length - 1));
    ul.innerHTML = rp.list.length ? rp.list.map((p, i) => {
      const on = S.respSel.includes(p.id);
      return `<li role="option" id="rpo${i}" data-rp-id="${p.id}" aria-selected="${on}" class="${i === rp.active ? 'active' : ''}${on ? ' on' : ''}">
        <div><div class="rp-n">${esc(p.name)}</div>${p.username ? `<div class="rp-u">@${esc(p.username)}</div>` : ''}</div>
        ${on ? icon('check', 20) : ''}</li>`;
    }).join('') : '<li class="rp-empty" aria-disabled="true">Никого не нашли</li>';
    if (rp.list.length) q.setAttribute('aria-activedescendant', 'rpo' + rp.active); else q.removeAttribute('aria-activedescendant');
    const a = ul.querySelector('li.active');
    if (a) a.scrollIntoView({ block: 'nearest' });
  }
  function rpToggle(id) {
    const i = S.respSel.indexOf(id);
    if (i >= 0) S.respSel.splice(i, 1); else S.respSel.push(id);
    haptic();
    rpRender();
  }
  root.addEventListener('focusin', ev => { if (ev.target.id === 'rpQ') { rp.open = true; rpRender(); } });
  root.addEventListener('input', ev => { if (ev.target.id === 'rpQ') { rp.open = true; rp.active = 0; rpRender(); } });
  // варианты в таблице редактора: Enter в «+ вариант» — добавить и остаться в поле; уход из поля — тоже добавить
  root.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' && ev.target.dataset.edAdd) { ev.preventDefault(); addAlts(ev.target, true); }
    // команды: Enter в новой — добавить, в названии — сохранить (через change), Esc — вернуть прежнее
    if (ev.key === 'Enter' && ev.target.id === 'teamNew') { ev.preventDefault(); teamAdd(root.querySelector('[data-act="team-add"]')); }
    if (ev.target.dataset.teamName) {
      if (ev.key === 'Enter') { ev.preventDefault(); ev.target.blur(); }
      if (ev.key === 'Escape') { const t = (S.settings.teams || []).find(x => x.id === Number(ev.target.dataset.teamName)); if (t) ev.target.value = t.name; ev.target.blur(); }
    }
  });
  root.addEventListener('change', ev => { if (ev.target.dataset.teamName) teamRename(ev.target); });
  root.addEventListener('change', ev => { if (ev.target.dataset.edAdd) addAlts(ev.target, false); });
  root.addEventListener('keydown', ev => {
    if (ev.target.id !== 'rpQ') return;
    const k = ev.key;
    if (k === 'ArrowDown' || k === 'ArrowUp') {
      ev.preventDefault();
      if (!rp.open) { rp.open = true; rpRender(); return; }
      rp.active = (rp.active + (k === 'ArrowDown' ? 1 : -1) + rp.list.length) % Math.max(rp.list.length, 1);
      rpRender();
    } else if (k === 'Enter') {
      ev.preventDefault();
      if (rp.open && rp.list[rp.active]) { rpToggle(rp.list[rp.active].id); ev.target.select(); }
    } else if (k === 'Escape') {
      if (rp.open) { ev.preventDefault(); rp.open = false; rpRender(); }
    } else if (k === 'Backspace' && !ev.target.value && S.respSel.length) {
      S.respSel.pop(); rpRender();
    }
  });
  // нажатие в списке не забирает фокус у поля — список остаётся открытым для выбора нескольких
  root.addEventListener('mousedown', ev => { if (ev.target.closest('#rpList')) ev.preventDefault(); });
  root.addEventListener('click', ev => {
    const li = ev.target.closest('[data-rp-id]');
    if (li) { rpToggle(Number(li.dataset.rpId)); return; }
    const del = ev.target.closest('[data-rp-del]');
    if (del) { rpToggle(Number(del.dataset.rpDel)); return; }
  });
  document.addEventListener('pointerdown', ev => {
    if (rp.open && !ev.target.closest('#rp')) { rp.open = false; rpRender(); }
  });

  root.addEventListener('focusin', ev => {
    const f = ev.target.dataset && ev.target.dataset.pj;
    if (f) { pj.field = f; pj.active = -1; pj.typed = false; pjRender(); }
  });
  root.addEventListener('focusout', ev => {
    if (ev.target.dataset && ev.target.dataset.pj && !(ev.relatedTarget && ev.relatedTarget.closest && ev.relatedTarget.closest('#pj'))) pjClose();
  });
  root.addEventListener('input', ev => {
    const f = ev.target.dataset && ev.target.dataset.pj;
    if (!f) return;
    S.pj[f] = ev.target.value;
    ev.target.classList.remove('invalid');
    pj.field = f; pj.active = -1; pj.typed = true;
    pjRender();
    barSync();
  });
  root.addEventListener('keydown', ev => {
    const f = ev.target.dataset && ev.target.dataset.pj;
    if (!f) return;
    const k = ev.key;
    if (k === 'ArrowDown' || k === 'ArrowUp') {
      ev.preventDefault();
      if (pj.field !== f) { pj.field = f; pj.active = -1; pj.typed = false; pjRender(); return; }
      const n = pj.list.length;
      if (!n) return;
      pj.active = k === 'ArrowDown' ? (pj.active + 1) % n : (pj.active <= 0 ? n - 1 : pj.active - 1);
      pjRender();
    } else if (k === 'Enter') {
      ev.preventDefault();
      if (pj.field === f && pj.list[pj.active]) pjPick(f, pj.list[pj.active].v);
      else pjClose();
    } else if (k === 'Escape') {
      if (pj.field) { ev.preventDefault(); pjClose(); }
    }
  });
  // нажатие в списке не забирает фокус у поля
  root.addEventListener('mousedown', ev => { if (ev.target.closest('.pj-list')) ev.preventDefault(); });
  root.addEventListener('click', ev => {
    const li = ev.target.closest('[data-pj-pick]');
    if (li && pj.field) pjPick(pj.field, pj.list[Number(li.dataset.pjPick)].v);
    // список закрыли (Escape, выбор), поле в фокусе — нажатие по полю открывает его снова
    const f = ev.target.dataset && ev.target.dataset.pj;
    if (f && pj.field !== f) { pj.field = f; pj.active = -1; pj.typed = false; pjRender(); }
  });
  document.addEventListener('pointerdown', ev => { if (pj.field && !ev.target.closest('#pj')) pjClose(); });

  // ============ Отрисовка ============
  // ============ ФИО ============
  // Обязательно и общее с Переговоркой: пока его нет, приложение дальше не пускает. Проверка — как на сервере.
  const FIO_WORD = /^\p{L}[\p{L}'’-]*\p{L}$/u;
  function fioError(name) {
    const w = name.split(' ').filter(Boolean);
    if (w.length < 2) return 'Введите фамилию и имя полностью, отчество — если есть';
    if (w.length > 5 || !w.every(x => FIO_WORD.test(x))) return 'ФИО — только буквами и без сокращений, например: Иванов Иван Иванович';
    return '';
  }
  function nameView() {
    const cur = S.data.me.name || '';
    return `<div class="fb-center"><form class="fio-card" data-fio novalidate>
      ${logo(56, 'margin:0 auto')}
      <h2>Укажите ФИО</h2>
      <p>Полностью: фамилия, имя и отчество, если есть. Так вас увидят в сводке ужина и в Переговорке.</p>
      <input class="field wide" id="fio" autocomplete="name" maxlength="80" placeholder="Иванов Иван Иванович" aria-label="ФИО"
        value="${esc(fioError(cur) ? '' : cur)}">
      <div class="fio-err" id="fioErr" role="alert" hidden></div>
      <button class="btn-filled" type="submit">Продолжить</button>
    </form></div>`;
  }
  root.addEventListener('submit', async ev => {
    if (!ev.target.matches('[data-fio]')) return;
    ev.preventDefault();
    const input = root.querySelector('#fio'), out = root.querySelector('#fioErr'), btn = ev.target.querySelector('button');
    const name = input.value.trim().replace(/\s+/g, ' ');
    const show = text => { out.textContent = text; out.hidden = !text; input.setAttribute('aria-invalid', text ? 'true' : 'false'); if (text) input.focus(); };
    const bad = fioError(name);
    if (bad) { show(bad); return; }
    show('');
    btn.disabled = true;
    try {
      const r = await api('PUT', 'api/name', { name });
      S.data.me.name = r.name;
      S.data.me.fullName = r.fullName;
      haptic();
      render();
    } catch (e) { show(e.message); btn.disabled = false; }
  });

  function render() {
    if (!S.data) return;
    closeMenu();
    if (!S.data.me.fullName) { root.innerHTML = nameView(); return; }
    const tab = tabList().some(t => t[0] === S.tab) ? S.tab : 'order';
    let body = '';
    if (tab === 'order') body = orderView();
    else if (tab === 'mine') body = mineView();
    else if (tab === 'orders') body = ordersView();
    else if (tab === 'menu') body = menuView() + editorBar();
    else body = settingsView();
    root.innerHTML = `<div class="fb-shell${tabList().length > 1 ? '' : ' solo'}">${header()}<main class="fb-main fb-${tab}">${body}</main></div>`;
    if (slideIn) { const d = slideIn; slideIn = 0; animateIn(d); }
  }

  // ============ Переход между вкладками: свайп и плавная анимация ============
  const motionOk = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const narrow = () => matchMedia('(max-width: 1023.98px)').matches;
  const tabIds = () => tabList().map(x => x[0]);
  let slideIn = 0; // после смены вкладки: 1 — новая страница въезжает справа, -1 — слева
  // что двигать: содержимое страницы без нижней панели с кнопками (она fixed и внутри transform съехала бы)
  function slideParts() {
    const main = root.querySelector('.fb-main'), out = [];
    const walk = el => {
      for (const c of el.children) {
        if (c.classList.contains('fb-bar')) continue;
        if (c.querySelector('.fb-bar')) walk(c); else out.push(c);
      }
    };
    if (main) walk(main);
    return out;
  }
  function animateIn(dir) {
    if (!motionOk()) return;
    for (const el of slideParts()) {
      el.animate([{ transform: `translateX(${dir * 56}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  }
  // можно ли этот элемент (или его родителя) прокрутить по горизонтали в сторону жеста — тогда это не свайп вкладки
  function scrollsX(el, dx) {
    for (; el && el !== root; el = el.parentElement) {
      if (el.scrollWidth <= el.clientWidth + 1) continue;
      const ox = getComputedStyle(el).overflowX;
      if (ox !== 'auto' && ox !== 'scroll') continue;
      if (dx < 0 ? el.scrollLeft + el.clientWidth < el.scrollWidth - 1 : el.scrollLeft > 0) return true;
    }
    return false;
  }
  // свайп — на телефоне и планшете, где есть вкладки; страница едет за пальцем, у крайних вкладок — упирается
  let sw = null;
  root.addEventListener('touchstart', ev => {
    sw = null;
    if (ev.touches.length !== 1 || !S.data || !S.data.me.fullName || tabList().length < 2 || !narrow()) return;
    const t = ev.touches[0];
    if (t.clientX < 24) return; // край экрана — системный жест «назад»
    if (ev.target.closest('input, textarea, select, [contenteditable], .fb-tabs, .fb-bar')) return;
    sw = { x: t.clientX, y: t.clientY, at: Date.now(), el: ev.target, lock: '', dx: 0, parts: [] };
  }, { passive: true });
  root.addEventListener('touchmove', ev => {
    if (!sw) return;
    const t = ev.touches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y;
    if (!sw.lock) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.3 || scrollsX(sw.el, dx)) { sw = null; return; }
      sw.lock = 'x';
      sw.parts = motionOk() ? slideParts() : [];
      closeMenu();
    }
    const ids = tabIds(), i = ids.indexOf(S.tab);
    const edge = (dx > 0 && i <= 0) || (dx < 0 && i >= ids.length - 1);
    const shift = dx * (edge ? 0.15 : 0.5);
    sw.dx = dx;
    for (const el of sw.parts) {
      el.style.transform = `translateX(${shift}px)`;
      el.style.opacity = String(1 - Math.min(Math.abs(shift) / 320, 0.35));
    }
  }, { passive: true });
  function swipeEnd(cancel) {
    const s = sw; sw = null;
    if (!s || !s.lock) return;
    const ids = tabIds(), i = ids.indexOf(S.tab);
    const fast = Math.abs(s.dx) / Math.max(Date.now() - s.at, 1) > 0.5;
    const j = !cancel && (Math.abs(s.dx) > 80 || (fast && Math.abs(s.dx) > 40)) ? i + (s.dx < 0 ? 1 : -1) : i;
    if (j !== i && j >= 0 && j < ids.length) { haptic(); switchTab(ids[j]); return; }
    // не дотянул — страница плавно возвращается на место
    for (const el of s.parts) {
      const from = el.style.transform, op = el.style.opacity;
      el.style.transform = ''; el.style.opacity = '';
      if (from) el.animate([{ transform: from, opacity: op }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'ease-out' });
    }
  }
  root.addEventListener('touchend', () => swipeEnd(false));
  root.addEventListener('touchcancel', () => swipeEnd(true));
  function message(title, text, link) {
    root.innerHTML = `<div class="fb-center"><div>${logo(56, 'margin:0 auto 12px')}
      <h2 style="margin:0 0 6px">${esc(title)}</h2><p style="max-width:340px;margin:0 auto 14px">${esc(text)}</p>${link || ''}</div></div>`;
  }

  async function switchTab(t) {
    const ids = tabIds();
    slideIn = Math.sign(ids.indexOf(t) - ids.indexOf(S.tab));
    if (slideIn) window.scrollTo(0, 0); // новая страница — с начала
    S.tab = t;
    S.ordersDate = S.ordersDate || S.data.now.date;
    S.menuWeek = S.menuWeek || mondayOf(S.data.now.date);
    if (t === 'orders') S.orders = null;
    if (t === 'mine') S.mine = null;
    render();
    try {
      if (t === 'mine') await loadMine();
      if (t === 'orders') await loadOrders();
      if (t === 'menu' && !S.menuDays) await loadMenuWeek();
      if (t === 'settings') { S.settings = await api('GET', 'api/settings'); S.respSel = null; S.sd = null; }
    } catch (e) { snack(e.message, true); }
    render();
  }

  // ============ События ============
  root.addEventListener('click', async ev => {
    const pick = ev.target.closest('[data-pick]');
    if (pick && !pick.disabled) {
      S.sel[pick.dataset.pick] = pick.dataset.val || null;
      S.expanded.delete(pick.dataset.pick); // выбрал — категория сворачивается
      haptic();
      render();
      return;
    }
    const exp = ev.target.closest('[data-expand]');
    if (exp) {
      const c = exp.dataset.expand;
      if (S.expanded.has(c)) S.expanded.delete(c); else S.expanded.add(c);
      haptic();
      render();
      return;
    }
    const tp = ev.target.closest('[data-team-pick]');
    if (tp) { pickTeam(Number(tp.dataset.teamPick)); return; }
    const mb = ev.target.closest('[data-menu]');
    if (mb && !mb.disabled) { pickFromMenu(mb); return; }
    const tabBtn = ev.target.closest('[data-tab]');
    if (tabBtn) { haptic(); switchTab(tabBtn.dataset.tab); return; }
    const b = ev.target.closest('[data-act]');
    if (!b) return;
    const [act, ...a] = b.dataset.act.split(':');
    const n = a.map(Number);
    const ed = S.editor;
    switch (act) {
      case 'theme': haptic(); nextTheme(); break;
      case 'reload': await busy(b, async () => { await load(); if (S.tab === 'orders') await loadOrders(); if (S.tab === 'menu') await loadMenuWeek(); if (S.tab === 'mine') await loadMine(); render(); }); break;
      case 'notify': await busy(b, async () => { const r = await api('PUT', 'api/me', { notify: !S.data.me.notify }); S.data.me.notify = r.notify; snack(r.notify ? 'Буду напоминать о заказе' : 'Напоминания о заказе выключены'); render(); }); break;
      case 'order': {
        if (teams().length && !myTeam()) {
          const tb = document.getElementById('pj-team');
          if (tb) { tb.classList.add('invalid'); tb.scrollIntoView({ block: 'center', behavior: 'smooth' }); tb.querySelector('.ft-radio')?.focus({ preventScroll: true }); }
          snack('Выберите команду', true); haptic('error');
          break;
        }
        if (!S.pj.project.trim()) {
          const inp = document.getElementById('pj-project');
          if (inp) { inp.classList.add('invalid'); inp.focus(); inp.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
          snack('Укажите проект', true); haptic('error');
          break;
        }
        await saveOrder(b, { choices: S.sel, project: S.pj.project, task: S.pj.task });
        break;
      }
      case 'skip': await saveOrder(b, { skip: true }); break;
      case 'unorder': await busy(b, async () => {
        const date = today().date;
        await api('DELETE', 'api/order?date=' + date);
        S.data.orders[date] = null; S.editing = null; if (date === S.data.today.date) S.data.order = null;
        S.sel = mainSel(today().items); snack('Заказ отменён'); render();
      }); break;
      case 'edit-order': S.editing = today().date; resetSel(); S.expanded.clear(); haptic(); render(); break;
      case 'edit-cancel': S.editing = null; resetSel(); S.expanded.clear(); haptic(); render(); break;
      case 'mine-more': await busy(b, async () => { await loadMine(true); render(); }); break;
      case 'mine-open': S.cur = a.join(':'); S.editing = null; resetSel(); S.expanded.clear(); haptic(); switchTab('order'); break;
      case 'oday': if (a[0] !== S.cur) { S.cur = a[0]; S.editing = null; resetSel(); S.expanded.clear(); haptic(); render(); } break;
      case 'day-prev': case 'day-next':
        S.ordersDate = addDays(S.ordersDate, act === 'day-prev' ? -1 : 1); S.orders = null; render();
        await busy(null, loadOrders); render(); break;
      case 'download-summary': await busy(b, async () => {
        const r = await api('POST', 'api/summary/link', { date: S.ordersDate });
        const href = new URL(r.url, location.href).href;
        // в Telegram — его загрузчиком (Bot API 8.0+), в браузере — обычной ссылкой
        if (inTg && tg.downloadFile && tg.isVersionAtLeast && tg.isVersionAtLeast('8.0')) tg.downloadFile({ url: href, file_name: r.name });
        else { const l = document.createElement('a'); l.href = href; l.download = r.name; document.body.append(l); l.click(); l.remove(); }
      }); break;
      case 'ready-open': openReady(); break;
      case 'send-summary': await busy(b, async () => { await api('POST', 'api/summary', { date: S.ordersDate }); snack('Сводка отправлена вам в бот'); }); break;
      case 'mweek-prev': case 'mweek-next':
        S.menuWeek = addDays(S.menuWeek, act === 'mweek-prev' ? -7 : 7); S.menuDays = null; render();
        await busy(null, loadMenuWeek); render(); break;
      case 'edit-published': editPublished(); render(); break;
      case 'clear-week': await clearWeek(b); break;
      case 'mday': S.menuDay = a[0]; haptic(); render(); break;
      case 'parse-url': {
        const url = document.getElementById('sheetUrl').value.trim();
        if (!url) { snack('Вставьте ссылку на Google-таблицу', true); return; }
        await parse(b, { url }); break;
      }
      case 'pick-file': document.getElementById('menuFile').click(); break;
      case 'ed-cancel': S.editor = null; render(); break;
      case 'eweek-prev': case 'eweek-next':
        if (act === 'eweek-prev' && !weekOpen(addDays(ed.monday, -7))) break;
        ed.monday = addDays(ed.monday, act === 'eweek-prev' ? -7 : 7); ed.pub = {}; ed.orders = {}; render(); loadEditorWeek(); break;
      case 'cx-on': S.sel = mainSel(today().items); S.expanded.clear(); haptic(); render(); break;
      case 'cx-own': for (const i of today().items) if (i.options.length > 1 || today().items.length) S.expanded.add(i.category); haptic(); render(); break;
      case 'ed-day': ed.cur = n[0]; haptic(); render(); break;
      case 'ed-open': { const k = `${n[0]}:${n[1]}`; if (ed.open.has(k)) ed.open.delete(k); else ed.open.add(k); haptic(); render(); break; }
      case 'ed-all': {
        const keys = ed.days[n[0]].items.map((_, i) => `${n[0]}:${i}`);
        const all = keys.every(k => ed.open.has(k));
        keys.forEach(k => (all ? ed.open.delete(k) : ed.open.add(k)));
        render(); break;
      }
      case 'ed-addopt': ed.days[n[0]].items[n[1]].options.push(''); render(); focusLast(`[data-ed-opt^="${n[0]}:${n[1]}:"]`); break;
      case 'ed-delcat': {
        // индексы категорий сдвигаются — раскрытые после удалённой сдвигаем тоже
        ed.days[n[0]].items.splice(n[1], 1);
        ed.open = new Set([...ed.open].flatMap(k => { const [d, i] = k.split(':').map(Number); return d !== n[0] || i < n[1] ? [k] : i > n[1] ? [`${d}:${i - 1}`] : []; }));
        render(); break;
      }
      case 'ed-addcat': ed.days[n[0]].items.push({ category: '', options: [''] }); ed.open.add(`${n[0]}:${ed.days[n[0]].items.length - 1}`); render(); focusLast(`[data-ed-cat^="${n[0]}:"]`); break;
      case 'ed-main': { const o = ed.days[n[0]].items[n[1]].options; o.unshift(...o.splice(n[2], 1)); haptic(); render(); break; }
      case 'ed-delopt': { const it = ed.days[n[0]].items[n[1]]; it.options.splice(n[2], 1); if (!it.options.length) ed.days[n[0]].items.splice(n[1], 1); render(); break; }
      case 'ed-publish': await publish(b); break;
      case 'save-settings': await saveSettings(b); break;
      case 'team-add': await teamAdd(b); break;
      case 'team-del': await teamDel(b, n[0]); break;
      case 'aord-edit': case 'aord-new': openAdminOrder(n[0]); break;
      case 'aord-del': await adminCancel(b, n[0]); break;
      case 'resend-summary': await busy(b, async () => {
        const r = await api('POST', 'api/summary', { date: S.ordersDate, resend: true });
        snack(r.sent < r.of ? `Сводка отправлена заново: ${r.sent} из ${r.of}` : 'Сводка отправлена заново');
        await loadOrders(); render();
      }); break;
      case 'sch-add': S.sd.list.push(newSchedule(S.sd.list.length + 1)); haptic(); render(); focusLast('.sch-name'); break;
      case 'sch-del': {
        const x = S.sd.list[n[0]];
        if ((x.days.length || x.dates.length) && !await confirmBox({ title: 'Удалить расписание?', text: `«${x.name}»${x.days.length ? ' — ' + wdList(x.days) : ''}. Дни без расписания — без заказа. Изменения вступят в силу после «Сохранить».`, ok: 'Удалить', danger: true })) break;
        S.sd.list.splice(n[0], 1); render(); break;
      }
      case 'sch-wd': {
        const x = S.sd.list[n[0]], d = n[1];
        if (x.days.includes(d)) x.days = x.days.filter(v => v !== d);
        else {
          const o = S.sd.list.find(y => y !== x && y.days.includes(d));
          if (o) { o.days = o.days.filter(v => v !== d); snack(`${WD2[d - 1]} перенесён из «${o.name}»`); }
          x.days = [...x.days, d].sort((p, q) => p - q);
        }
        haptic(); render(); break;
      }
      case 'sch-undate': S.sd.list[n[0]].dates.splice(n[1], 1); haptic(); render(); break;
      default: break;
    }
  });
  function focusLast(sel) { const all = root.querySelectorAll(sel); if (all.length) all[all.length - 1].focus(); }

  // правка полей редактора — без перерисовки, чтобы не терять фокус
  root.addEventListener('input', ev => {
    const t = ev.target, ed = S.editor;
    if (t.dataset.edCat && ed) { const [d, i] = t.dataset.edCat.split(':').map(Number); ed.days[d].items[i].category = t.value; }
    if (t.dataset.edOpt && ed) { const [d, i, o] = t.dataset.edOpt.split(':').map(Number); ed.days[d].items[i].options[o] = t.value; }
    if (t.classList.contains('vchip-in')) t.size = chipSize(t.value);
    if (t.dataset.sd && t.dataset.sd.startsWith('name:')) sdSet(t.dataset.sd, t.value);
  });
  root.addEventListener('change', async ev => {
    const t = ev.target;
    if (t.dataset.edOn && S.editor) {
      const di = Number(t.dataset.edOn), d = S.editor.days[di];
      d.on = t.checked;
      // включили пустой день — сразу первая категория, раскрытая для ввода
      if (d.on && !d.items.length) { d.items.push({ category: '', options: [''] }); S.editor.open.add(`${di}:0`); }
      render();
      if (d.on && d.items.length === 1 && !d.items[0].category) focusLast(`[data-ed-cat^="${di}:"]`);
    }
    if (t.dataset.sd && S.sd) {
      const [k, i] = t.dataset.sd.split(':'), x = S.sd.list[Number(i)];
      if (k === 'date') {
        const v = t.value;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
        if (v < S.data.now.date) { snack('Эта дата уже прошла', true); t.value = ''; return; }
        const o = S.sd.list.find(y => y !== x && y.dates.includes(v));
        if (o) { o.dates = o.dates.filter(d => d !== v); snack(`${dayShort(v)} перенесён из «${o.name}»`); }
        if (!x.dates.includes(v)) x.dates = [...x.dates, v].sort();
        render();
      } else if (k !== 'name') { x[k] = t.checked; render(); }
    }
    if (t.id === 'menuFile' && t.files[0]) {
      const f = t.files[0];
      if (f.size > 5 * 1024 * 1024) { snack('Файл больше 5 МБ', true); return; }
      const b64 = await new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result).replace(/^data:[^,]*,/, ''));
        r.onerror = () => rej(new Error('Файл не прочитался'));
        r.readAsDataURL(f);
      }).catch(e => { snack(e.message, true); return null; });
      if (b64) await parse(root.querySelector('[data-act="pick-file"]'), { file: b64, name: f.name });
    }
  });

  // ============ Вход в браузере ============
  // Одноразовый код: кнопка открывает бота Переговорки, человек подтверждает вход, страница опрашивает сервер.
  // Сессия — cookie на адрес Foodbook (работает и на своём адресе …/foodbook/, где cookie Переговорки не видна).
  function browserLogin() {
    message('Foodbook', 'Войдите через Telegram: откроется бот — подтвердите вход кнопкой и возвращайтесь сюда.',
      '<a class="btn-filled" id="fbLogin" target="_blank" rel="noopener" aria-disabled="true" style="text-decoration:none">Войти через Telegram</a>'
      + '<p id="fbWait" hidden style="margin:12px 0 0;opacity:.7">Ждём подтверждения в Telegram…</p>');
    const btn = root.querySelector('#fbLogin');
    const wait = root.querySelector('#fbWait');
    let code = '', poller = 0, refresh = 0;
    async function fresh() {
      code = '';
      btn.setAttribute('aria-disabled', 'true');
      try {
        const r = await api('POST', 'api/auth/start');
        code = r.code;
        btn.href = r.url;
        btn.removeAttribute('aria-disabled');
        clearTimeout(refresh);
        refresh = setTimeout(() => { if (!poller) fresh(); }, r.ttl - 30000);
      } catch (e) { snack(e.message, true); }
    }
    async function poll() {
      try {
        const r = await fetch('api/auth/poll', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }),
        });
        if (r.status === 202) return;
        clearInterval(poller);
        poller = 0;
        if (r.ok) { location.reload(); return; }
        wait.hidden = true;
        snack('Ссылка для входа устарела — нажмите кнопку ещё раз', true);
        fresh();
      } catch { /* сеть моргнула — следующая попытка через пару секунд */ }
    }
    btn.addEventListener('click', e => {
      if (!code) { e.preventDefault(); return; }
      wait.hidden = false;
      clearInterval(poller);
      poller = setInterval(poll, 2000);
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && poller) poll(); });
    fresh();
  }

  // ============ Запуск ============
  async function start() {
    applyTheme();
    if (inTg) {
      tg.ready();
      tg.expand();
      tg.onEvent('themeChanged', applyTheme);
    }
    try { await load(); } catch (e) {
      if (e.status === 401) {
        if (inTg) message('Foodbook', 'Не удалось проверить вход. Закройте и откройте Foodbook заново.');
        else browserLogin();
      } else if (e.status === 403) message('Доступ закрыт', e.message);
      else message('Нет связи', e.message, '<button class="btn-filled" type="button" onclick="location.reload()">Повторить</button>');
      return;
    }
    const want = params.get('tab');
    if (want && tabList().some(t => t[0] === want)) {
      S.tab = want;
      if (want === 'menu' && params.get('draft')) {
        try { const r = await api('GET', 'api/menu/draft'); if (r.draft) openEditor(r.draft.days, r.draft.source); } catch (e) { snack(e.message, true); }
      }
      await switchTab(want);
    } else render();
    // ушли из приложения и вернулись — свежие данные (заказ мог измениться кнопкой в боте)
    document.addEventListener('visibilitychange', async () => {
      if (document.hidden || S.editor) return;
      // в настройках не перерисовываем — несохранённые изменения и открытый список не сбрасываются
      try { await load(); if (S.tab === 'mine') await loadMine(); if (S.tab !== 'settings') render(); } catch { /* офлайн */ }
    });
    // отсчёт до закрытия приёма; время вышло или приём открылся — свежее состояние с сервера
    setInterval(async () => {
      if (!S.data || document.hidden || S.editor) return;
      const t = today();
      const due = [S.data.today, ...(S.data.days || [])].some(d => (d.state === 'open' && nowMin() >= toMin(d.close)) || (d.state === 'soon' && nowMin() >= toMin(d.open)));
      if (due) { try { await load(); if (S.tab !== 'settings') render(); } catch { /* офлайн */ } return; }
      for (const el of root.querySelectorAll('.dl')) el.textContent = leftText(toMin(t.close) - nowMin());
    }, 20000);
  }
  deskMq.addEventListener('change', () => { if (S.data && !menuEl) render(); });
  start();
})();
