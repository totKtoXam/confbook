// Foodbook — заказ ужина в офис. Слой того же сервера, что Переговорка: свои маршруты (/food/…), свои таблицы и
// свой бот (FOOD_BOT_TOKEN, только в личке), а пользователи, доступ по рабочей группе и администраторы — Переговорки.
//
// День: ответственный загружает меню на неделю (Google-таблица по ссылке или файл), сотрудники в часы приёма
// выбирают ужин в Mini App или прямо в сообщении бота, в срок ответственному уходит сводка с файлом xlsx.
// Часы приёма — расписаниями (см. «Расписания приёма»): у каждого свои время, сообщения и дни недели или даты,
// день без расписания — без заказа; заказ на выходные можно принимать, например, в пятницу.
// Настройки (администратор и ответственный): расписания, когда напомнить о загрузке меню; ответственных назначает администратор.
// Об изменениях меню (новое, обновлено, убрано) бот пишет одним сообщением после паузы — см. flushMenuChanges.
'use strict';

const crypto = require('node:crypto');
const fsp = require('node:fs/promises');
const path = require('node:path');
const ExcelJS = require('exceljs');
const core = require('../db');
const fdb = require('./db');
const menu = require('./menu');
const { createBot, esc } = require('../telegram');

const HOOK_PATH = '/food-hook';
const MAX_BODY = 8 * 1024 * 1024; // файл меню в base64
const MAX_FILE = 5 * 1024 * 1024;
const STATIC = {
  '/food/': ['index.html', 'text/html; charset=utf-8'],
  '/food/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/food/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/food/food.css': ['food.css', 'text/css; charset=utf-8'],
  // общие стили Переговорки — отсюда же, чтобы Foodbook работал и на своём адресе (portal…/foodbook/)
  '/food/base.css': ['../styles.css', 'text/css; charset=utf-8'],
};

// ============ Время (часовой пояс офиса — как у залов) ============
function localNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: core.ROOM_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date()).map(x => [x.type, x.value]));
  const date = `${p.year}-${p.month}-${p.day}`;
  return { date, min: Number(p.hour) * 60 + Number(p.minute), wd: weekday(date) };
}
const addDays = (ymd, n) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const weekday = ymd => new Date(ymd + 'T00:00:00Z').getUTCDay() || 7;
const mondayOf = ymd => addDays(ymd, 1 - weekday(ymd));
const validDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));
const toMin = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
const fmtMin = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
function fmtDay(ymd) {
  const s = new Date(ymd + 'T00:00:00Z').toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  return s[0].toUpperCase() + s.slice(1);
}
const WD_SHORT = ['', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const WD_ACC = ['', 'понедельник', 'вторник', 'среду', 'четверг', 'пятницу', 'субботу', 'воскресенье'];
const dayMonth = ymd => new Date(ymd + 'T00:00:00Z').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const shortDay = ymd => `${WD_SHORT[weekday(ymd)]}, ${dayMonth(ymd)}`;
// «на сегодня», «на завтра», «на субботу, 28 ноября»
function forDay(ymd, today) {
  if (ymd === today) return 'на сегодня';
  if (ymd === addDays(today, 1)) return 'на завтра';
  return `на ${WD_ACC[weekday(ymd)]}, ${dayMonth(ymd)}`;
}
// «сегодня», «завтра», «в пятницу, 27 ноября»
function onDay(ymd, today) {
  if (ymd === today) return 'сегодня';
  if (ymd === addDays(today, 1)) return 'завтра';
  if (ymd === addDays(today, -1)) return 'вчера';
  return `в ${WD_ACC[weekday(ymd)]}, ${dayMonth(ymd)}`;
}
// дни недели одной строкой: [1,2,3,4,5,7] → «Пн–Пт, Вс»
function daysText(days) {
  const d = [...new Set(days)].sort((a, b) => a - b), out = [];
  for (let i = 0; i < d.length; i++) {
    let j = i;
    while (j + 1 < d.length && d[j + 1] === d[j] + 1) j++;
    out.push(j - i >= 2 ? `${WD_SHORT[d[i]]}–${WD_SHORT[d[j]]}` : d.slice(i, j + 1).map(x => WD_SHORT[x]).join(', '));
    i = j;
  }
  return out.join(', ');
}

// ============ Расписания приёма ============
// Расписание: время приёма, сообщения и к каким дням ужина оно относится — дни недели и/или конкретные даты.
//   { id, name, days: [1..7], dates: ['ГГГГ-ММ-ДД'], closed, open, close, nudge ('' — без напоминания), openNotify, orderOn }
// orderOn — когда принимать заказ: same — в день ужина, prev — накануне, w1…w7 — в ближайший такой день недели до ужина
// (заказ на субботу и воскресенье — в пятницу: w5; если ужин сам в этот день недели — в тот же день).
// День ужина берёт расписание с его датой, иначе — с его днём недели; ни того ни другого или «приём закрыт» — заказа нет.
// Один день недели или одна дата — только в одном расписании (проверяется при сохранении).
const ORDER_ON = ['same', 'prev', 'w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7'];
function orderDateFor(date, sc) {
  if (!sc || sc.orderOn === 'same' || !sc.orderOn) return date;
  if (sc.orderOn === 'prev') return addDays(date, -1);
  return addDays(date, -((weekday(date) - Number(sc.orderOn.slice(1)) + 7) % 7));
}
// как принимают заказ — для подсказок: «в день ужина, с 08:00 до 12:00», «в пятницу, с 08:00 до 12:00»
function ruleText(sc) {
  if (!sc || sc.closed) return 'заказа нет';
  const when = sc.orderOn === 'prev' ? 'накануне' : /^w\d$/.test(sc.orderOn) ? `в ${WD_ACC[Number(sc.orderOn.slice(1))]}` : 'в день ужина';
  return `${when}, с ${sc.open} до ${sc.close}`;
}
function legacySchedule(c) {
  return {
    id: 'main', name: 'Основное', days: [1, 2, 3, 4, 5, 6, 7], dates: [], closed: false,
    open: c.food_open, close: c.food_close, nudge: c.food_nudge || '', openNotify: c.food_open_notify !== '0', orderOn: 'same',
  };
}
// проверка и приведение расписаний из настроек; ошибка — текстом для пользователя
function cleanSchedules(list, today) {
  if (!Array.isArray(list)) throw new Error('Нет списка расписаний');
  if (list.length > 20) throw new Error('Расписаний — не больше 20');
  const byDay = new Map(), byDate = new Map(), ids = new Set();
  return list.map((x, n) => {
    if (!x || typeof x !== 'object') throw new Error('Некорректное расписание');
    const name = String(x.name || '').trim().slice(0, 40) || `Расписание ${n + 1}`;
    let id = /^[a-z0-9]{1,12}$/.test(x.id) && !ids.has(x.id) ? x.id : '';
    while (!id || ids.has(id)) id = crypto.randomBytes(4).toString('hex');
    ids.add(id);
    const days = [...new Set((Array.isArray(x.days) ? x.days : []).map(Number))].filter(d => Number.isInteger(d) && d >= 1 && d <= 7).sort((a, b) => a - b);
    const dates = [...new Set((Array.isArray(x.dates) ? x.dates : []).filter(validDate))].filter(d => d >= addDays(today, -1)).sort();
    if (dates.length > 100) throw new Error(`«${name}»: дат — не больше 100`);
    for (const d of days) {
      if (byDay.has(d)) throw new Error(`${WD_SHORT[d]} — и в «${byDay.get(d)}», и в «${name}». Один день недели — в одном расписании`);
      byDay.set(d, name);
    }
    for (const d of dates) {
      if (byDate.has(d)) throw new Error(`${shortDay(d)} — и в «${byDate.get(d)}», и в «${name}». Одна дата — в одном расписании`);
      byDate.set(d, name);
    }
    const closed = !!x.closed;
    const open = toMin(x.open), close = toMin(x.close), nudge = x.nudge ? toMin(x.nudge) : null;
    if (open == null || close == null || (x.nudge && nudge == null)) throw new Error(`«${name}»: время — в формате ЧЧ:ММ`);
    if (!closed && open >= close) throw new Error(`«${name}»: приём должен закрываться позже, чем открывается`);
    if (!closed && nudge != null && (nudge < open || nudge >= close)) throw new Error(`«${name}»: напоминание — в часы приёма`);
    const orderOn = ORDER_ON.includes(x.orderOn) ? x.orderOn : 'same';
    return { id, name, days, dates, closed, open: fmtMin(open), close: fmtMin(close), nudge: nudge == null ? '' : fmtMin(nudge), openNotify: x.openNotify !== false, orderOn };
  });
}

// ============ Настройки ============
// В таблице settings Переговорки, ключи food_*. Отметки food_sent_* — для каких дней ужина уже отправлено (даты через
// запятую, последние SENT_KEEP; переживают перезапуск). food_open/close/nudge/open_notify — прежнее единое время приёма:
// пока расписаний (food_schedules) не сохраняли, из них собирается одно «Основное» на все дни.
const DEFAULTS = {
  food_open: '08:00', food_close: '12:00', food_nudge: '11:00',
  food_menu_day: '5', food_menu_time: '15:00', food_responsible: '', food_sheet_url: '',
  food_open_notify: '1',
  food_schedules: '', // JSON — расписания приёма
};
const SENT_KEEP = 30;
// «Ужин привезли»: текст уведомления — до READY_MAX символов; недавних текстов — READY_KEEP; отметок по дням — SENT_KEEP
const READY_MAX = 500, READY_KEEP = 8;
const READY_DEFAULT = 'Ужин привезли — можно забирать 🍽';
const SENT = ['food_sent_summary', 'food_sent_nudge', 'food_sent_menu', 'food_sent_open'];
const OPEN_GRACE = 30; // минут после открытия приёма, в которые ещё сообщаем об открытии (сервер перезапустили позже — нет)

// ============ Заказ ============
const mainChoices = items => Object.fromEntries(items.map(i => [i.category, i.options[0]]));
// Выбор из приложения → { категория: блюдо | null }; блюдо — только из меню; хотя бы одно блюдо
function cleanChoices(items, choices) {
  if (!choices || typeof choices !== 'object') return null;
  const out = {};
  for (const i of items) {
    const v = choices[i.category];
    if (v == null || v === '') out[i.category] = null;
    else if (i.options.includes(v)) out[i.category] = v;
    else return null;
  }
  return Object.values(out).some(Boolean) ? out : null;
}
const orderText = (items, choices) => items.map(i => choices && choices[i.category]).filter(Boolean).join(' · ');
// проект (обязателен) и задача (по желанию): свободный текст, пробелы схлопываются
const cleanRef = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const PROJECT_MAX = 100, TASK_MAX = 200;
const refText = o => (o.project ? o.project + (o.task ? ' / ' + o.task : '') : '');
const numText = o => (o.num ? `№ ${o.num}` : '');
const TEAM_MAX = 60, NO_TEAM = 'Без команды';

// ============ Сводка ============
function tally(items, orders) {
  return items.map(i => {
    const n = new Map(i.options.map(o => [o, 0]));
    for (const o of orders) { const v = o.choices[i.category]; if (v) n.set(v, (n.get(v) || 0) + 1); }
    return { category: i.category, dishes: [...n].filter(([, c]) => c > 0).map(([name, count]) => ({ name, count })) };
  });
}

async function summaryData(date) {
  const items = await fdb.getMenu(date);
  const all = await fdb.listOrders(date);
  // заказы — по номеру на день (без номера — в конце, по имени)
  const orders = all.filter(o => !o.skip)
    .sort((a, b) => (!a.num) - (!b.num) || (a.num || 0) - (b.num || 0) || a.name.localeCompare(b.name, 'ru'));
  const skipped = all.filter(o => o.skip);
  const silent = await fdb.silentUsers(date);
  return { date, items: items || [], orders, skipped, silent, totals: tally(items || [], orders), teams: byTeam(items || [], orders) };
}

// Итоги по командам — команда из заказа (на момент заказа); без команды — в конце. Пусто, если команд в заказах нет
function byTeam(items, orders) {
  if (!orders.some(o => o.team)) return [];
  const m = new Map();
  for (const o of orders) { const k = o.team || ''; if (!m.has(k)) m.set(k, []); m.get(k).push(o); }
  return [...m].sort(([a], [b]) => (!a) - (!b) || a.localeCompare(b, 'ru'))
    .map(([team, list]) => ({ team: team || NO_TEAM, none: !team, count: list.length, totals: tally(items, list) }));
}

function summaryMessage(s) {
  const head = `🍽 Ужин · ${fmtDay(s.date)}`;
  const counts = `Заказали <b>${s.orders.length}</b>` + (s.skipped.length ? ` · не будут ${s.skipped.length}` : '') +
    (s.silent.length ? ` · не ответили ${s.silent.length}` : '');
  const totalRows = s.totals.filter(t => t.dishes.length);
  const table = totalRows.length ? `<table bordered compact>${totalRows.map(t =>
    `<tr><th>${esc(t.category)}</th><td>${t.dishes.map(d => `${esc(d.name)} — <b>${d.count}</b>`).join('<br/>')}</td></tr>`).join('')}</table>` : '';
  const people = s.orders.map(o => `${o.num ? numText(o) + ' · ' : ''}<b>${esc(o.name)}</b>${o.team ? ` (${esc(o.team)})` : ''} — ${esc(orderText(s.items, o.choices))}${o.project ? ` · <i>${esc(refText(o))}</i>` : ''}`);
  const teams = (s.teams || []).map(t => `${t.none ? `<i>${esc(t.team)}</i>` : `<b>${esc(t.team)}</b>`} — ${t.count}`);
  const list = items => `<ul>${items.map(x => `<li>${x}</li>`).join('')}</ul>`;
  const rich = `<h3>${esc(head)}</h3><p>${counts}</p>${table || '<p>Заказов нет.</p>'}` +
    (teams.length ? `<details><summary>По командам · ${teams.length}</summary>${list(teams)}</details>` : '') +
    (people.length ? `<details><summary>По сотрудникам · ${people.length}</summary>${list(people)}</details>` : '') +
    (s.skipped.length ? `<details><summary>Не будут ужинать · ${s.skipped.length}</summary>${list(s.skipped.map(o => esc(o.name)))}</details>` : '') +
    (s.silent.length ? `<details><summary>Не ответили · ${s.silent.length}</summary>${list(s.silent.map(u => esc(u.name)))}</details>` : '') +
    (s.orders.length ? '<footer>Файл для поставщика — следующим сообщением</footer>' : '');
  const html = `<b>${esc(head)}</b>\n${counts}\n\n` +
    (totalRows.length ? totalRows.map(t => `<b>${esc(t.category)}</b>\n${t.dishes.map(d => `${esc(d.name)} — ${d.count}`).join('\n')}`).join('\n\n') : 'Заказов нет.') +
    (teams.length ? `\n\n<b>По командам</b>\n${teams.join('\n')}` : '') +
    (people.length ? `\n\n<b>По сотрудникам</b>\n${people.join('\n')}` : '') +
    (s.skipped.length ? `\n\n<b>Не будут ужинать:</b> ${s.skipped.map(o => esc(o.name)).join(', ')}` : '') +
    (s.silent.length ? `\n\n<b>Не ответили:</b> ${s.silent.map(u => esc(u.name)).join(', ')}` : '');
  return { html: html.slice(0, 4000), rich };
}

// Файл для поставщика: «Заказы» — номер заказа, сотрудник, команда, проект, задача и блюдо по каждой категории
// (как «Лист1» в таблице меню), «Итого» — порции, «По командам» — заказы и порции каждой команды
async function summaryXlsx(s) {
  const wb = new ExcelJS.Workbook();
  const bold = row => { row.font = { bold: true }; };
  const ws = wb.addWorksheet('Заказы');
  bold(ws.addRow(['№', 'Сотрудник', 'Команда', 'Проект', 'Задача', ...s.items.map(i => i.category)]));
  for (const o of s.orders) ws.addRow([o.num || '', o.name, o.team || '', o.project || '', o.task || '', ...s.items.map(i => o.choices[i.category] || '')]);
  ws.columns.forEach((c, i) => { c.width = i === 0 ? 6 : i === 1 ? 32 : i === 2 ? 20 : 26; });
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  const ts = wb.addWorksheet('Итого');
  bold(ts.addRow(['Категория', 'Блюдо', 'Порций']));
  for (const t of s.totals) for (const d of t.dishes) ts.addRow([t.category, d.name, d.count]);
  ts.addRow([]);
  bold(ts.addRow(['Всего заказов', '', s.orders.length]));
  ts.columns = [{ width: 18 }, { width: 40 }, { width: 10 }];
  if (s.teams && s.teams.length) {
    const tt = wb.addWorksheet('По командам');
    bold(tt.addRow(['Команда', 'Категория', 'Блюдо', 'Порций']));
    for (const t of s.teams) {
      bold(tt.addRow([t.team, 'Заказов', '', t.count]));
      for (const c of t.totals) for (const d of c.dishes) tt.addRow(['', c.category, d.name, d.count]);
    }
    tt.columns = [{ width: 24 }, { width: 18 }, { width: 40 }, { width: 10 }];
    tt.views = [{ state: 'frozen', ySplit: 1 }];
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function createFood(ctx) {
  // ctx от сервера Переговорки:
  //   token — токен бота Foodbook; appUrl — https-адрес Mini App (…/food/ или свой …/foodbook/) или '';
  //   hookBase — https-адрес Переговорки для вебхука; webhookOn, forcePolling
  //   loginStart(res, @бот), loginPoll(req, res), isPending, onConfirm — вход в браузере кодом через бота Foodbook
  //   guard(req, initToken) → { user } | { status, body } — вход и доступ, как в Переговорке
  //   access(from) → { user } | { denied } — то же для сообщений в боте; canUse(userId) → bool — для рассылок
  //   isAdmin(id), allAdmins(), mainBot() — бот Переговорки (запасной путь, если человек не запускал бота Foodbook)
  const { token, appUrl } = ctx;
  let cfg = { ...DEFAULTS }, sent = {}, bot = null, ticking = false, timer = null, schedules = [];
  // «Ужин привезли»: недавние тексты (новые первыми) и по дням — когда, кто, кому ушло: { date: { at, by, n, of, text } }
  let readyTexts = [], readyLog = {};
  // недавние + текст по умолчанию в конце — чтобы его всегда можно было выбрать
  const readyList = () => (readyTexts.includes(READY_DEFAULT) ? readyTexts : [...readyTexts, READY_DEFAULT]);

  // ответственных может быть несколько: food_responsible — id через запятую (раньше был один id — читается так же)
  const respIds = () => String(cfg.food_responsible || '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0);
  const isManager = u => !!u && (ctx.isAdmin(u.id) || respIds().includes(Number(u.id)));
  const recipients = () => { const r = respIds(); return r.length ? r : ctx.allAdmins(); };
  const respNames = async () => (await Promise.all(respIds().map(id => core.getUser(id)))).filter(Boolean).map(r => r.name);
  const appLink = (q = '') => (appUrl ? appUrl + q : '');

  async function loadCfg() {
    const s = await core.getSettings();
    for (const k of Object.keys(DEFAULTS)) if (s[k] != null) cfg[k] = s[k];
    for (const k of SENT) sent[k] = s[k] || '';
    readSchedules();
    try { readyTexts = s.food_ready_texts ? JSON.parse(s.food_ready_texts).filter(t => typeof t === 'string').slice(0, READY_KEEP) : []; } catch { readyTexts = []; }
    try { readyLog = s.food_ready_log ? JSON.parse(s.food_ready_log) || {} : {}; } catch { readyLog = {}; }
  }
  function readSchedules() {
    schedules = [];
    if (!cfg.food_schedules) return;
    try { schedules = cleanSchedules(JSON.parse(cfg.food_schedules), addDays(localNow().date, -400)); } catch (e) {
      console.error('Foodbook: расписания в настройках не читаются — работает прежнее единое время приёма:', e.message);
      schedules = [legacySchedule(cfg)];
    }
  }
  // расписаний ещё не сохраняли — одно «Основное» из прежних настроек времени (food_open…), на все дни
  const allSchedules = () => (cfg.food_schedules ? schedules : [legacySchedule(cfg)]);
  // расписание дня ужина: с его датой, иначе — с его днём недели
  const scheduleFor = date => { const l = allSchedules(); return l.find(x => x.dates.includes(date)) || l.find(x => x.days.includes(weekday(date))) || null; };
  // отметка «отправлено» — для дня ужина (дат может быть несколько за день: в пятницу — пятница, суббота, воскресенье)
  const wasSent = (key, date) => String(sent[key] || '').split(',').includes(date);
  async function mark(key, date) {
    const list = String(sent[key] || '').split(',').filter(Boolean).filter(d => d !== date);
    list.push(date);
    sent[key] = list.slice(-SENT_KEEP).join(',');
    await core.setSettings({ [key]: sent[key] }, null);
  }

  // Состояние дня ужина: nomenu — меню нет; noorder — в этот день не заказывают (нет расписания или «приём закрыт»);
  // later — день приёма ещё не настал; soon — сегодня, но приём ещё не открылся; open — идёт; closed — закрыт.
  // orderDate — в какой день принимают заказ на этот ужин (open/close — время в тот день).
  async function dayInfo(date, preItems) {
    const items = preItems === undefined ? await fdb.getMenu(date) : preItems;
    const now = localNow();
    const sc = scheduleFor(date);
    const orderDate = orderDateFor(date, sc);
    const info = { date, items, state: 'nomenu', open: sc ? sc.open : '', close: sc ? sc.close : '', orderDate, schedule: sc ? sc.name : '' };
    if (!items) return info;
    if (!sc || sc.closed) return { ...info, state: 'noorder' };
    const open = toMin(sc.open), close = toMin(sc.close);
    info.state = now.date < orderDate ? 'later' : now.date > orderDate ? 'closed' : now.min < open ? 'soon' : now.min < close ? 'open' : 'closed';
    return info;
  }
  // дни ужина, заказ на которые принимают сегодня (с меню и расписанием) — в пятницу это может быть пятница, суббота и воскресенье
  async function orderDays() {
    const now = localNow(), out = [];
    for (const m of await fdb.listMenus(now.date, addDays(now.date, 7))) {
      const d = await dayInfo(m.date, m.items);
      if (d.orderDate === now.date && d.state !== 'noorder') out.push(d);
    }
    return out;
  }
  // часы приёма одной строкой по всем расписаниям: «Пн–Пт — в день ужина, с 08:00 до 12:00; Сб, Вс — в пятницу, …»
  function scheduleText() {
    const parts = allSchedules().filter(x => !x.closed && x.days.length).map(x => `${daysText(x.days)} — ${ruleText(x)}`);
    return parts.length ? parts.join('; ') : 'расписание приёма не задано';
  }

  // ============ Доставка сообщений ============
  // Только ботом Foodbook; человек его не запускал — ботом Переговорки с подсказкой открыть Foodbook.
  // Бота Foodbook нет (FOOD_BOT_TOKEN не задан) — не пишем вовсе: в чат Переговорки сообщения Foodbook не идут.
  async function deliver(userId, html, opts = {}, file = null) {
    if (!bot) return false;
    try {
      await bot.send(userId, html, opts);
      if (file) await bot.sendDocument(userId, file.name, file.buffer, { type: file.type });
      return true;
    } catch (e) { if (e.code !== 403 && e.code !== 400) console.error('Foodbook: сообщение —', e.message); }
    const main = ctx.mainBot();
    if (!main) return false;
    // кнопки Mini App Foodbook из чужого бота не откроются (подпись другого бота) — вместо них ссылка на Foodbook
    const name = bot && bot.username;
    const hint = name ? `Чтобы такие сообщения приходили в Foodbook, откройте @${name} и нажмите «Запустить».` : '';
    try {
      await main.send(userId, html + (hint ? `\n\n${esc(hint)}` : ''), {
        rich: opts.rich && opts.rich + (hint ? `<p>${esc(hint)}</p>` : ''),
        keyboard: name ? [[{ text: 'Открыть Foodbook', url: `https://t.me/${name}` }]] : null,
      });
      if (file) await main.sendDocument(userId, file.name, file.buffer, { type: file.type });
      return true;
    } catch (e) {
      if (e.code !== 403 && e.code !== 400) console.error('Foodbook: сообщение через Переговорку —', e.message);
      return false;
    }
  }

  // дни, заказы на которые администратор менял после автоматической сводки: её стоит отправить заново (до перезапуска)
  const staleSummary = new Set();
  // сотруднику — что администратор сделал с его заказом
  async function tellChanged(uid, date, items, before, after) {
    const when = forDay(date, localNow().date);
    let html, rich;
    if (!after) {
      html = `✖️ <b>Администратор отменил ваш заказ ${esc(when)}</b>`;
      rich = `<h3>✖️ Заказ отменён</h3><p>Администратор отменил ваш заказ ${esc(when)}.</p>`;
    } else if (after.skip) {
      html = `🍽 <b>Администратор отметил: ${esc(when)} вы не ужинаете</b>`;
      rich = `<h3>🍽 Без ужина</h3><p>Администратор отметил, что ${esc(when)} вы не ужинаете.</p>`;
    } else {
      const h = before && !before.skip ? `✏️ Администратор изменил ваш заказ ${when}` : `✅ Администратор заказал вам ужин ${when}`;
      const tl = teamLine(after.team);
      const num = after.num ? `Номер заказа: <b>${after.num}</b>` : '';
      html = `<b>${esc(h)}</b>\n${num ? num + '\n' : ''}${pickLines(items, after.choices)}\n${projLine(after.project, after.task)}${tl ? '\n' + tl : ''}`;
      rich = `<h3>${esc(h)}</h3><p>${esc(fmtDay(date))}${num ? ' · ' + num : ''}</p>${pickTable(items, after.choices)}<p>${projLine(after.project, after.task)}</p>${tl ? `<p>${tl}</p>` : ''}`;
    }
    return deliver(uid, html, { rich, keyboard: [[appUrl && { text: 'Открыть приложение', app: appLink() }]] });
  }

  async function sendSummary(date, to) {
    const s = await summaryData(date);
    const msg = summaryMessage(s);
    const file = s.orders.length ? {
      name: `Ужин ${date}.xlsx`, buffer: await summaryXlsx(s),
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    } : null;
    const kb = [[appUrl && { text: 'Открыть заказы', app: appLink('?tab=orders') }]];
    let ok = 0;
    for (const id of to) if (await deliver(id, msg.html, { rich: msg.rich, keyboard: kb }, file)) ok++;
    return ok;
  }

  // ============ Заказ прямо в сообщении бота ============
  // Сообщение — сама форма: таблица «категория — блюдо» (сразу основное меню), кнопка категории раскрывает замены,
  // «Заказать» сохраняет. Выбор живёт в кнопках: символ на категорию (0 — не нужно, 1 — основное, 2… — замены, base36)
  // и метка меню — кнопка от прежнего меню не запишет чужое блюдо.
  //   fo:<день>                         — форма с текущим заказом (или основным меню)
  //   fo:<день>:<метка>:<выбор>[:<кат>] — форма с выбором, раскрыта категория <кат>
  //   fk:<день>:<метка>:<выбор>         — сохранить; fs:<день> — не буду; fc:<день> — отменить заказ;
  //   fm:<день> — основное (старые сообщения)
  const menuTag = items => crypto.createHash('sha1').update(JSON.stringify(items)).digest('hex').slice(0, 6);
  // проект в кнопке — хеш названия (~<6 hex> в конце); выбрать в боте можно из недавних проектов человека, новый — в приложении
  //   fo:…[:-]~<проект> — «-» вместо категории раскрывает список проектов
  const projHash = p => crypto.createHash('sha1').update(p).digest('hex').slice(0, 6);
  const histProjects = hist => [...new Set(hist.map(h => h.project))];
  const lastTask = (hist, p) => (hist.find(h => h.project === p) || {}).task || '';
  const projLine = (p, t) => (p ? `Проект: <b>${esc(p)}</b>${t ? ` · задача: ${esc(t)}` : ''}` : 'Проект: <i>не выбран</i>');
  const teamLine = (name, need) => (name ? `Команда: <b>${esc(name)}</b>` : need ? 'Команда: <i>не выбрана</i>' : '');
  // команда человека: name — из профиля, need — команды заведены, а он её ещё не выбрал (выбирают в приложении)
  async function teamFor(uid, count = null) {
    const n = count == null ? (await fdb.listTeams()).length : count;
    const fu = await fdb.getFoodUser(uid);
    const name = (fu && fu.team) || '';
    return { name, need: n > 0 && !name };
  }
  const clip = (v, n = 40) => (v.length > n ? v.slice(0, n - 1) + '…' : v);
  const encodeSel = (items, choices) => items.map(i => {
    const v = choices && choices[i.category];
    return (v ? i.options.indexOf(v) + 1 : 0).toString(36);
  }).join('');
  function decodeSel(items, sel) {
    if (typeof sel !== 'string' || sel.length !== items.length) return null;
    const out = {};
    for (let n = 0; n < items.length; n++) {
      const k = parseInt(sel[n], 36);
      if (!(k >= 0 && k <= items[n].options.length)) return null;
      out[items[n].category] = k ? items[n].options[k - 1] : null;
    }
    return out;
  }
  const pickCell = (i, v) => (!v ? '<i>не нужно</i>' : `<b>${esc(v)}</b>` + (v === i.options[0] ? '' : ' <i>· замена</i>'));
  const pickTable = (items, ch) => `<table bordered compact>${items.map(i =>
    `<tr><th>${esc(i.category)}</th><td>${pickCell(i, ch[i.category])}</td></tr>`).join('')}</table>`;
  const pickLines = (items, ch) => items.map(i => {
    const v = ch[i.category];
    return `${esc(i.category)}: ${v ? `<b>${esc(v)}</b>${v === i.options[0] ? '' : ' (замена)'}` : 'не нужно'}`;
  }).join('\n');

  // view: form — выбор (expand — индекс раскрытой категории); done — заказ сохранён; info — приём ещё не открыт
  // hist — что человек указывал раньше (orderHistory); project — выбранный в форме проект (null — из заказа или последний)
  // team — команда из профиля ({ name, need }, teamFor): не выбрана — заказ из бота только в приложении
  function orderCard(day, { view, order = null, choices = null, expand = -1, head = '', hist = [], project = null, team = null }) {
    const items = day.items || [];
    const date = day.date, tag = menuTag(items);
    const appRow = appUrl ? [{ text: 'Открыть приложение', app: appLink() }] : null;
    const today = localNow().date;
    const label = date === today ? 'сегодня' : shortDay(date);
    if (view === 'info') {
      const h = head || `🍽 Меню ${forDay(date, today)}`;
      const when = `Приём заказов — ${day.orderDate === today ? '' : onDay(day.orderDate, today) + ', '}с ${day.open} до ${day.close}.`;
      return {
        html: `<b>${esc(h)}</b>\n${pickLines(items, mainChoices(items))}\n\n${esc(when)}`,
        rich: `<h3>${esc(h)}</h3><p>${esc(fmtDay(date))}</p>${pickTable(items, mainChoices(items))}<p>${esc(when)}</p>` +
          '<footer>Основное меню дня; замены можно будет выбрать, когда откроется приём</footer>',
        keyboard: [appRow],
      };
    }
    if (view === 'done') {
      const skip = order.skip;
      const h = head || (skip ? `🍽 Без ужина · ${label}` : date === today ? '✅ Ужин заказан' : `✅ Ужин заказан · ${label}`);
      const until = `Изменить можно до ${day.close}.`;
      const num = !skip && order.num ? `Номер заказа: <b>${order.num}</b>` : '';
      const tl = teamLine(order.team);
      return {
        html: `<b>${esc(h)}</b>\n${num ? num + '\n' : ''}${skip ? 'Вы отметили, что не будете ужинать.' : pickLines(items, order.choices) + '\n' + projLine(order.project, order.task) + (tl ? '\n' + tl : '')}\n\n${esc(until)}`,
        rich: `<h3>${esc(h)}</h3><p>${esc(fmtDay(date))}${num ? ' · ' + num : ''}</p>` +
          (skip ? '<p>Вы отметили, что не будете ужинать.</p>' : pickTable(items, order.choices) + `<p>${projLine(order.project, order.task)}</p>` + (tl ? `<p>${tl}</p>` : '')) + `<footer>${esc(until)}</footer>`,
        keyboard: [
          skip ? [{ text: 'Всё-таки закажу', data: `fo:${date}`, style: 'primary' }]
            : [{ text: '✏️ Изменить заказ', data: `fo:${date}:${tag}:${encodeSel(items, order.choices)}${order.project ? '~' + projHash(order.project) : ''}` },
              { text: '✖️ Отменить заказ', data: `fc:${date}`, style: 'danger' }],
          appRow,
        ],
      };
    }
    // форма
    const sel = encodeSel(items, choices);
    const editing = order && !order.skip;
    const h = head || (editing ? '✏️ Изменить заказ' : `🍽 Ужин · ${label}`);
    const recent = histProjects(hist).slice(0, 6);
    const proj = project != null ? project : (editing && order.project) || recent[0] || '';
    const task = editing && order.project === proj ? order.task : lastTask(hist, proj);
    const pp = proj ? '~' + projHash(proj) : '';
    const go = (s, c = '') => `fo:${date}:${tag}:${s}${c ? ':' + c : ''}${pp}`;
    const until = `Заказ — до ${day.close}.`;
    let keyboard, footer;
    if (expand === -2 && recent.length) {
      keyboard = [
        ...recent.map(p => [{ text: (p === proj ? '✓ ' : '') + clip(p), data: `fo:${date}:${tag}:${sel}~${projHash(p)}`, ...(p === proj && { style: 'success' }) }]),
        [appUrl && { text: 'Другой — в приложении', app: appLink() }, { text: '← Назад', data: go(sel) }].filter(Boolean),
      ];
      footer = 'Выберите проект. Новый проект или задачу — в приложении';
    } else if (expand >= 0 && items[expand]) {
      const it = items[expand], cur = choices[it.category];
      const set = k => sel.slice(0, expand) + k.toString(36) + sel.slice(expand + 1);
      keyboard = [
        ...it.options.map((o, n) => [{ text: (o === cur ? '✓ ' : '') + o + (n ? '' : ' · основное'), data: go(set(n + 1)), ...(o === cur && { style: 'success' }) }]),
        [{ text: (cur ? '' : '✓ ') + 'Не нужно', data: go(set(0)), ...(!cur && { style: 'success' }) }, { text: '← Назад', data: go(sel) }],
      ];
      footer = `Выберите: ${it.category.toLowerCase()}`;
    } else {
      const cats = items.map((i, n) => ({ text: i.category + ' ▾', data: go(sel, n.toString(36)) }));
      keyboard = [];
      for (let n = 0; n < cats.length; n += 2) keyboard.push(cats.slice(n, n + 2));
      if (recent.length) keyboard.push([{ text: `📁 ${clip(proj || 'Проект', 30)} ▾`, data: go(sel, '-') }]);
      // проекта ещё ни разу не указывали или не выбрана команда — заказ в приложении, там эти поля
      const needTeam = !!(team && team.need);
      const orderBtn = proj && !needTeam ? { text: editing ? 'Сохранить' : 'Заказать', data: `fk:${date}:${tag}:${sel}${pp}`, style: 'success' }
        : appUrl ? { text: 'Заказать в приложении', app: appLink(), style: 'success' }
          : { text: 'Заказать', data: `fk:${date}:${tag}:${sel}${pp}`, style: 'success' };
      keyboard.push([orderBtn,
        editing ? { text: '✖️ Отменить заказ', data: `fc:${date}`, style: 'danger' } : { text: 'Не буду', data: `fs:${date}` }]);
      footer = needTeam ? 'Выберите команду в приложении — один раз, дальше заказывать можно и здесь'
        : proj ? 'Сразу выбрано основное меню. Заменить блюдо — кнопкой категории, проект — кнопкой 📁'
          : 'Укажите проект — при первом заказе в приложении, дальше его можно выбрать здесь';
    }
    const tl = team ? teamLine(team.name, team.need) : '';
    return {
      html: `<b>${esc(h)}</b>\n${pickLines(items, choices)}\n${projLine(proj, task)}${tl ? '\n' + tl : ''}\n\n${esc(until)}`,
      rich: `<h3>${esc(h)}</h3><p>${esc(fmtDay(date))} · ${esc(until)}</p>${pickTable(items, choices)}<p>${projLine(proj, task)}</p>${tl ? `<p>${tl}</p>` : ''}<footer>${esc(footer)}</footer>`,
      keyboard,
    };
  }
  // Карточка дня для человека: приём идёт — форма или его заказ; ещё не открыт — меню; иначе null
  function dayCard(day, order, head, hist = [], team = null) {
    if (!day.items) return null;
    if (day.state === 'soon') return orderCard(day, { view: 'info' });
    if (day.state !== 'open') return null;
    return order ? orderCard(day, { view: 'done', order })
      : orderCard(day, { view: 'form', choices: mainChoices(day.items), head, hist, team });
  }

  // Форма заказа тем, кто ещё ничего не ответил и не отключил уведомления: при открытии приёма и напоминание
  async function sendNudges(date, head = '🍽 Закажите ужин') {
    const day = await dayInfo(date);
    if (!day.items) return 0;
    let ok = 0;
    const teams = (await fdb.listTeams()).length;
    for (const u of await fdb.silentUsers(date, { notifyOnly: true })) {
      if (!(await ctx.canUse(u.id))) continue;
      const m = orderCard(day, { view: 'form', choices: mainChoices(day.items), head, hist: await fdb.orderHistory(u.id), team: await teamFor(u.id, teams) });
      if (bot && await bot.notify(u.id, m.html, { rich: m.rich, keyboard: m.keyboard })) ok++;
    }
    return ok;
  }

  // ============ Рассылка об изменении меню ============
  // Публикация, правка и очистка меню не рассылаются сразу: изменения копятся MENU_SETTLE мс (каждое новое — заново,
  // но не дольше MENU_MAX от первого — правки подряд не откладывают сообщение без конца),
  // потом одно сообщение по итогу. Так «очистил неделю и загрузил заново» или несколько правок подряд — одно сообщение,
  // а вернули как было — ни одного. pending: день → меню до первого изменения (null — меню не было).
  const MENU_SETTLE = Number(process.env.FOOD_MENU_SETTLE_MS) || 90 * 1000;
  const MENU_MAX = 2 * MENU_SETTLE;
  const pending = new Map();
  let settleTimer = null, firstAt = 0;
  function queueMenuChange(before, dates) {
    const today = localNow().date;
    for (const d of dates) if (d >= today && !pending.has(d)) pending.set(d, before.get(d) || null);
    if (!pending.size) return;
    clearTimeout(settleTimer);
    if (!settleTimer) firstAt = Date.now();
    const wait = Math.max(0, Math.min(MENU_SETTLE, firstAt + MENU_MAX - Date.now()));
    console.log(`Foodbook: меню изменено (${dates.join(', ')}), рассылка через ${Math.round(wait / 1000)} с`);
    settleTimer = setTimeout(() => flushMenuChanges()
      .then(n => console.log(`Foodbook: рассылка меню — доставлено ${n}`))
      .catch(e => console.error('Foodbook: рассылка меню —', e.message)), wait);
    settleTimer.unref();
  }

  // через сколько секунд уйдёт сообщение (0 — ничего не ждёт)
  const menuNotifyIn = () => pending.size ? Math.max(1, Math.round(Math.min(MENU_SETTLE, firstAt + MENU_MAX - Date.now()) / 1000)) : 0;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const dishes = items => new Set(items.flatMap(i => i.options));
  // что поменялось в дне: добавленные и убранные блюда; заменили почти всё — просто новое основное меню
  function dayDiff(before, after) {
    const b = dishes(before), a = dishes(after);
    const added = [...a].filter(x => !b.has(x)), removed = [...b].filter(x => !a.has(x));
    if (!added.length && !removed.length) return 'основное: ' + after.map(i => i.options[0]).join(' · ');
    if (added.length + removed.length > Math.max(4, a.size)) return after.map(i => i.options[0]).join(' · ');
    return [added.length && '＋ ' + added.join(', '), removed.length && '− ' + removed.join(', ')].filter(Boolean).join(' · ');
  }

  // Получают все, кто пользуется Foodbook и не выключил уведомления, — и тот, кто менял меню (ответственный видит,
  // что ушло сотрудникам). Итог по накопленным дням: новое (меню не было), изменено, убрано. Убранное меню на будущие дни не рассылаем —
  // заказывают только на сегодня; убрали сегодняшнее — пишем. Сегодня и приём открыт — кнопка заказа; кто уже
  // заказал на сегодня, а меню поменялось, — просьба проверить заказ.
  async function flushMenuChanges() {
    clearTimeout(settleTimer); settleTimer = null;
    const before = new Map(pending);
    pending.clear();
    const now = localNow();
    const dates = [...before.keys()].filter(d => d >= now.date).sort();
    if (!dates.length) return 0;
    const after = new Map((await fdb.listMenus(dates[0], dates[dates.length - 1])).map(d => [d.date, d.items]));
    const days = [];
    for (const date of dates) {
      const b = before.get(date), a = after.get(date) || null;
      if (!b && !a) continue;
      if (b && a && same(a, b)) continue;
      if (!a && date !== now.date) continue;
      days.push({ date, kind: !b ? 'new' : !a ? 'removed' : 'changed', items: a, text: !b ? null : !a ? 'меню убрано' : dayDiff(b, a) });
    }
    if (!days.length) { console.log('Foodbook: меню — по итогу ничего не поменялось, рассылки нет'); return 0; }

    const short = shortDay;
    const span = days.length === 1 ? fmtDay(days[0].date) : `${short(days[0].date)} — ${short(days[days.length - 1].date)}`;
    const mains = d => d.items.map(i => i.options[0]).join(' · ');
    const alts = d => d.items.reduce((n, i) => n + i.options.length - 1, 0);
    const line = d => d.kind === 'new' ? mains(d) : d.text;
    const allNew = days.every(d => d.kind === 'new'), allGone = days.every(d => d.kind === 'removed');
    const [emoji, title] = allNew ? ['📋', 'Новое меню'] : allGone ? ['🗑', 'Меню убрано'] : ['✏️', 'Меню обновлено'];
    const rows = days.map(d => `<tr><th>${esc(short(d.date))}</th><td>${esc(line(d))}` +
      `${d.kind === 'new' && alts(d) ? ` <i>· замен: ${alts(d)}</i>` : ''}${d.kind === 'new' && !allNew ? ' <i>· новое</i>' : ''}</td></tr>`).join('');
    // дни, заказ на которые идёт прямо сейчас, — кнопка заказа; новое меню на такой день — отдельное «приём открыт» не нужно
    const info = new Map();
    for (const d of days) if (d.items) info.set(d.date, await dayInfo(d.date, d.items));
    const openDays = days.filter(d => d.items && info.get(d.date).state === 'open').slice(0, 3);
    for (const d of openDays) if (d.kind === 'new' && !wasSent('food_sent_open', d.date)) await mark('food_sent_open', d.date);
    const ordered = new Map();
    for (const d of openDays) {
      if (d.kind === 'changed') ordered.set(d.date, new Set((await fdb.listOrders(d.date)).filter(o => !o.skip).map(o => o.userId)));
    }
    // когда заказывать — по расписаниям дней в сообщении: одно — одной фразой, разные — по дням
    const groups = new Map();
    for (const d of days.filter(x => x.items)) {
      const sc = scheduleFor(d.date), k = sc && !sc.closed ? sc.id : '-';
      if (!groups.has(k)) groups.set(k, { rule: sc && !sc.closed ? ruleText(sc) : 'заказа нет', wds: [] });
      groups.get(k).wds.push(weekday(d.date));
    }
    const g = [...groups.values()];
    const when = !g.length ? '' : g.length === 1 ? `Заказ — ${g[0].rule}.` : `Заказ: ${g.map(x => `${daysText(x.wds)} — ${x.rule}`).join('; ')}.`;
    const html0 = `${emoji} <b>${esc(title)} · ${esc(span)}</b>\n` +
      days.map(d => `<b>${esc(short(d.date))}</b>: ${esc(line(d))}`).join('\n');
    let ok = 0;
    for (const u of await fdb.notifyUsers()) {
      if (!(await ctx.canUse(u.id))) continue;
      const mineDays = openDays.filter(d => ordered.has(d.date) && ordered.get(d.date).has(u.id));
      const mine = mineDays.length > 0;
      const tail = mine ? `Меню ${forDay(mineDays[0].date, now.date)} изменилось, а вы уже заказали — проверьте заказ.`
        : openDays.length ? `${openDays.length > 1 ? 'Заказать' : 'Заказать ' + forDay(openDays[0].date, now.date)} можно уже сейчас.` : '';
      const rich = `<h3>${emoji} ${esc(title)}</h3><p>${esc(span)}</p><table bordered compact>${rows}</table>` +
        `<footer>${esc(allGone ? (tail || 'Заказать на этот день не получится.') : `${when}${tail ? ' ' + tail : ''}`)}</footer>`;
      const html = html0 + `\n\n${esc(allGone ? 'Заказать на этот день не получится.' : when)}${tail ? '\n' + esc(tail) : ''}`;
      const dayBtns = openDays.map(d => {
        const my = mineDays.includes(d), many = openDays.length > 1;
        return { text: my ? 'Проверить заказ' + (many ? ' · ' + WD_SHORT[weekday(d.date)] : '') : many ? `Заказать · ${short(d.date)}` : `Заказать ${forDay(d.date, now.date)}`,
          data: `fo:${d.date}`, style: my ? 'primary' : 'success' };
      });
      const appBtn = appUrl && { text: 'Всё меню', app: appLink() };
      const keyboard = dayBtns.length > 1 ? [dayBtns, [appBtn]] : [[...dayBtns, appBtn]];
      if (bot && await bot.notify(u.id, html, { rich, keyboard })) ok++;
    }
    return ok;
  }

  async function remindMenu(monday) {
    const text = `Меню на неделю с ${fmtDay(monday).replace(/^[^,]+, /, '')} ещё не загружено.`;
    const how = 'Загрузите его в приложении — по ссылке на Google-таблицу или файлом, — или пришлите файл xlsx/csv сюда, в бот.';
    const kb = [[appUrl && { text: 'Загрузить меню', app: appLink('?tab=menu'), style: 'primary' }]];
    for (const id of recipients()) {
      await deliver(id, `📋 <b>${esc(text)}</b>\n${esc(how)}`, { rich: `<h3>📋 Меню на следующую неделю</h3><p>${esc(text)}</p><p>${esc(how)}</p>`, keyboard: kb });
    }
  }

  // ============ Расписание ============
  // Каждые 30 секунд: напоминание сотрудникам, сводка в срок, напоминание о меню (каждый день, пока меню нет)
  async function tick() {
    if (ticking) return;
    ticking = true;
    try {
      const now = localNow();
      // каждый день ужина, заказ на который принимают сегодня, — своё открытие, напоминание и сводка
      for (const m of await fdb.listMenus(now.date, addDays(now.date, 7))) {
        const date = m.date, sc = scheduleFor(date);
        if (!sc || sc.closed || orderDateFor(date, sc) !== now.date) continue;
        const open = toMin(sc.open), close = toMin(sc.close), nudge = sc.nudge ? toMin(sc.nudge) : null;
        const tail = date === now.date ? '' : ' · ' + shortDay(date);
        // меню дня только что поменяли — сначала уйдёт сообщение об этом (flushMenuChanges), в нём и кнопка заказа
        if (!pending.has(date) && now.min >= open && now.min < close && !wasSent('food_sent_open', date)) {
          await mark('food_sent_open', date);
          if (sc.openNotify && now.min < open + OPEN_GRACE) {
            await sendNudges(date, '🍽 Приём заказов открыт' + tail);
            // напоминание попало на ту же минуту — только что написали, второй раз не пишем
            if (nudge != null && now.min >= nudge) await mark('food_sent_nudge', date);
          }
        }
        if (nudge != null && now.min >= nudge && now.min >= open && now.min < close && !wasSent('food_sent_nudge', date)) {
          await mark('food_sent_nudge', date);
          await sendNudges(date, '🍽 Закажите ужин' + tail);
        }
        if (now.min >= close && !wasSent('food_sent_summary', date)) {
          await mark('food_sent_summary', date);
          await sendSummary(date, recipients());
        }
      }
      const rd = Number(cfg.food_menu_day), rt = toMin(cfg.food_menu_time);
      if (rd >= 1 && rd <= 7 && rt != null && now.min >= rt && !wasSent('food_sent_menu', now.date)) {
        // неделя после последнего «дня напоминания»; напоминаем с этого дня и до её понедельника
        const remindDay = addDays(now.date, -((now.wd - rd + 7) % 7));
        const target = mondayOf(addDays(remindDay, 7));
        if (now.date < target && !(await fdb.listMenus(target, addDays(target, 6))).length) {
          await mark('food_sent_menu', now.date);
          await remindMenu(target);
        }
      }
    } catch (e) { console.error('Foodbook: расписание —', e.message); } finally { ticking = false; }
  }

  // ============ Бот ============
  const managerRow = u => (isManager(u) && appUrl ? [{ text: 'Меню и настройки', app: appLink('?tab=menu') }] : null);
  const draftNote = days => days.map(d => `<li><b>${esc(d.label)}</b>: ${esc(d.items.map(i => i.options[0]).join(' · '))}</li>`).join('');

  async function takeMenu(chatId, u, getDays, source) {
    let days;
    try { days = await getDays(); } catch (e) {
      await bot.notify(chatId, `⚠️ ${esc(e.message)}`, { rich: `<h3>Меню не загружено</h3><p>${esc(e.message)}</p>` });
      return;
    }
    await fdb.setDraft(u.id, days, source);
    const text = `Понял меню на ${days.length} дн. Проверьте его, выберите неделю и опубликуйте — до публикации сотрудники его не видят.`;
    await bot.notify(chatId, `📋 ${esc(text)}`, {
      rich: `<h3>📋 Меню прочитано</h3><ul>${draftNote(days)}</ul><p>${esc(text)}</p>`,
      keyboard: [[appUrl && { text: 'Проверить и опубликовать', app: appLink('?tab=menu&draft=1'), style: 'primary' }]],
    });
  }

  // Без ФИО бот не принимает ни заказ, ни меню: ФИО вводят в приложении (оно общее с Переговоркой)
  function nameCard() {
    const text = 'Сначала укажите ФИО — так вас увидит ответственный в сводке ужина.' + (appUrl ? '' : ' Откройте Foodbook в браузере.');
    return {
      html: `👤 <b>Укажите ФИО</b>\n${esc(text)}`, rich: `<h3>👤 Укажите ФИО</h3><p>${esc(text)}</p>`,
      keyboard: [[appUrl && { text: 'Указать ФИО', app: appLink(), style: 'primary' }]],
    };
  }

  const handlers = {
    async onPrivate(m) {
      if (!m.from || m.from.is_bot) return;
      const a = await ctx.access(m.from);
      if (a.denied) { await bot.notify(m.chat.id, '⛔ ' + esc(a.denied), { rich: `<h3>⛔ Доступ закрыт</h3><p>${esc(a.denied)}</p>` }); return; }
      const u = a.user;
      await fdb.touchFoodUser(u.id);
      if (!u.fullName) { const c = nameCard(); await bot.notify(m.chat.id, c.html, { rich: c.rich, keyboard: c.keyboard }); return; }
      if (m.document) {
        if (!isManager(u)) { await bot.notify(m.chat.id, 'Меню загружает ответственный за ужин.'); return; }
        if (m.document.file_size > MAX_FILE) { await bot.notify(m.chat.id, '⚠️ Файл больше 5 МБ.'); return; }
        await takeMenu(m.chat.id, u, async () => menu.parseFile(await bot.downloadFile(m.document.file_id, MAX_FILE)), m.document.file_name || 'файл');
        return;
      }
      const text = (m.text || '').trim();
      if (isManager(u) && menu.sheetCsvUrl(text)) {
        await takeMenu(m.chat.id, u, () => menu.fetchSheet(text), 'Google-таблица');
        if (text !== cfg.food_sheet_url) { cfg.food_sheet_url = text; await core.setSettings({ food_sheet_url: text }, u.id); }
        return;
      }
      // приём идёт (или сегодня откроется) — по карточке на каждый такой день ужина
      let shown = 0;
      const hist = await fdb.orderHistory(u.id), team = await teamFor(u.id);
      for (const d of await orderDays()) {
        const card = dayCard(d, await fdb.getOrder(d.date, u.id), undefined, hist, team);
        if (!card) continue;
        await bot.notify(m.chat.id, card.html, { rich: card.rich, keyboard: [...card.keyboard, managerRow(u)] });
        shown++;
      }
      if (shown) return;
      const today = localNow().date;
      const day = await dayInfo(today);
      const order = day.items ? await fdb.getOrder(day.date, u.id) : null;
      const why = !day.items ? 'На сегодня меню нет.' : day.state === 'noorder' ? 'Сегодня ужин не заказывают.'
        : day.state === 'later' ? `Заказ на сегодня — ${onDay(day.orderDate, today)}, с ${day.open} до ${day.close}.`
        : `Приём заказов на сегодня закрыт${day.orderDate === today ? ` в ${day.close}` : ''}.` + (order && !order.skip ? ` Ваш заказ: ${orderText(day.items, order.choices)}.` : '');
      const about = `Здесь заказывают ужин в офис в дни, когда есть меню. Приём: ${scheduleText()}. Бот напомнит, если вы ещё не заказали.`;
      await bot.notify(m.chat.id, `🍽 <b>Foodbook</b>\n${esc(why)}\n\n${esc(about)}`, {
        rich: `<h3>🍽 Foodbook</h3><p>${esc(why)}</p><p>${esc(about)}</p>`,
        keyboard: [[appUrl && { text: 'Открыть', app: appLink() }], managerRow(u)],
      });
    },
    async onAction(data, from) {
      const a = await ctx.access(from);
      if (a.denied) return { toast: a.denied, alert: true };
      const u = a.user;
      if (!u.fullName) return { toast: 'Сначала укажите ФИО', ...nameCard() };
      const m = data.match(/^f([omskc]):(\d{4}-\d{2}-\d{2})(?::([0-9a-f]{6}):([0-9a-z]{1,12})(?::([0-9a-z-]))?)?(?:~([0-9a-f]{6}))?$/);
      if (!m) return null;
      const [, act, date, tag, sel, cat, ph] = m;
      const day = await dayInfo(date);
      if (day.state !== 'open') return { toast: closedText(day), alert: true };
      await fdb.touchFoodUser(u.id);
      const order = await fdb.getOrder(day.date, u.id);
      const reply = (c, toast) => ({ ...(toast && { toast }), html: c.html, rich: c.rich, keyboard: c.keyboard });
      // проект из кнопки — по хешу среди тех, что человек уже указывал
      const hist = await fdb.orderHistory(u.id);
      const known = [...new Set([...(order && order.project ? [order.project] : []), ...histProjects(hist)])];
      const project = ph ? known.find(p => projHash(p) === ph) || null : null;
      const team = await teamFor(u.id);
      const card = o => orderCard(day, { hist, project, team, ...o });
      // кнопка от прежнего меню — показываем форму заново
      let choices = tag ? (tag === menuTag(day.items) && decodeSel(day.items, sel)) : null;
      if (tag && !choices) {
        const fresh = order && !order.skip ? order.choices : mainChoices(day.items);
        return reply(card({ view: 'form', order, choices: fresh }), 'Меню обновилось — выберите ещё раз');
      }
      if (act === 'o') {
        if (!choices) choices = order && !order.skip ? order.choices : mainChoices(day.items);
        return reply(card({ view: 'form', order, choices, expand: cat === '-' ? -2 : cat ? parseInt(cat, 36) : -1 }));
      }
      if (act === 'c') {
        await fdb.dropOrder(day.date, u.id);
        return reply(card({ view: 'form', choices: mainChoices(day.items), head: '🍽 Заказ отменён' }),
          order ? 'Заказ отменён' : 'Заказа и не было');
      }
      if (act === 'k' && !(choices && Object.values(choices).some(Boolean))) return { toast: 'Выберите хотя бы одно блюдо', alert: true };
      const skip = act === 's';
      let proj = '', task = '';
      if (!skip) {
        proj = act === 'm' ? (order && order.project) || histProjects(hist)[0] || '' : project || '';
        if (!proj) return { toast: 'Укажите проект — в приложении', alert: true };
        if (team.need) return { toast: 'Выберите команду — в приложении', alert: true };
        task = order && !order.skip && order.project === proj ? order.task : lastTask(hist, proj);
      }
      await fdb.saveOrder(day.date, u.id, skip ? {} : act === 'm' ? mainChoices(day.items) : choices, skip, proj, task, team.name);
      const saved = await fdb.getOrder(day.date, u.id);
      return reply(card({ view: 'done', order: saved }), skip ? 'Отметил: не будете ужинать' : order && !order.skip ? 'Заказ изменён' : 'Заказ принят');
    },
  };

  // ссылки на файл сводки: ключ живёт до перезапуска — старые ссылки после него просто устаревают
  const fileKey = crypto.randomBytes(32);
  const fileSig = (uid, date, exp) => crypto.createHmac('sha256', fileKey).update(`${uid}:${date}:${exp}`).digest('base64url');
  const fileName = date => `Ужин ${date}.xlsx`;
  async function sendFile(res, url) {
    const q = url.searchParams, uid = Number(q.get('u')), date = q.get('d'), exp = Number(q.get('e'));
    const got = Buffer.from(String(q.get('s') || '')), want = Buffer.from(validDate(date) && uid ? fileSig(uid, date, exp) : '');
    const fail = (status, text) => { res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end(text); };
    if (!want.length || got.length !== want.length || !crypto.timingSafeEqual(got, want)) return fail(403, 'Ссылка недействительна');
    if (!(exp > Date.now())) return fail(410, 'Ссылка устарела — нажмите «Скачать» ещё раз');
    if (!isManager({ id: uid }) || !(await ctx.canUse(uid))) return fail(403, 'Нет доступа');
    const buf = await summaryXlsx(await summaryData(date));
    res.writeHead(200, {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="dinner-${date}.xlsx"; filename*=UTF-8''${encodeURIComponent(fileName(date))}`,
      'Content-Length': buf.length, 'Cache-Control': 'no-store',
    });
    res.end(buf);
  }

  const hookSecret = () => crypto.createHmac('sha256', 'foodbook-webhook').update(token).digest('hex').slice(0, 64);

  // ============ HTTP ============
  function send(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  }
  function readBody(req, max = MAX_BODY) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', c => {
        size += c.length;
        if (size > max) { reject(Object.assign(new Error('Слишком большой запрос'), { status: 413 })); req.destroy(); return; }
        chunks.push(c);
      });
      req.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null') || {}); } catch { reject(Object.assign(new Error('Некорректный JSON'), { status: 400 })); }
      });
      req.on('error', reject);
    });
  }
  const bad = msg => Object.assign(new Error(msg), { status: 400 });
  // почему на этот день сейчас не заказать
  function closedText(day) {
    const today = localNow().date;
    if (day.state === 'nomenu') return `Меню ${forDay(day.date, today)} нет`;
    if (day.state === 'noorder') return 'В этот день ужин не заказывают';
    if (day.state === 'soon') return `Приём заказов — с ${day.open}`;
    if (day.state === 'later') return `Заказ ${forDay(day.date, today)} — ${onDay(day.orderDate, today)}, с ${day.open} до ${day.close}`;
    return `Приём заказов ${forDay(day.date, today)} закрыт`;
  }

  function publicCfg(u) {
    return {
      schedules: allSchedules(),
      menuDay: Number(cfg.food_menu_day), menuTime: cfg.food_menu_time, sheetUrl: isManager(u) ? cfg.food_sheet_url : '',
      responsible: respIds(),
    };
  }

  async function api(req, res, url, u) {
    const p = url.pathname.slice('/food/api'.length), method = req.method;
    await fdb.touchFoodUser(u.id);

    if (p === '/state' && method === 'GET') {
      const now = localNow();
      const day = await dayInfo(now.date);
      const order = day.items ? await fdb.getOrder(day.date, u.id) : null;
      // days — сегодняшний ужин и все, заказ на которые принимают сегодня; orders — заказ человека по этим дням
      const days = [day, ...(await orderDays()).filter(d => d.date !== now.date)];
      const orders = {};
      for (const d of days) if (d.items) orders[d.date] = await fdb.getOrder(d.date, u.id);
      const mon = mondayOf(now.date);
      const week = await fdb.listMenus(mon, addDays(mon, 13));
      const fu = await fdb.getFoodUser(u.id);
      const responsibleName = (await respNames()).join(', ');
      return send(res, 200, {
        me: { id: u.id, name: u.name, fullName: !!u.fullName, admin: ctx.isAdmin(u.id), manager: isManager(u), notify: fu ? fu.notify : true,
          teamId: fu ? fu.teamId : null },
        cfg: { ...publicCfg(u), responsibleName }, now, today: day, order, days, orders, week, history: await fdb.orderHistory(u.id),
        teams: (await fdb.listTeams()).map(t => ({ id: t.id, name: t.name })),
        bot: bot ? bot.username : '',
      });
    }

    if (p === '/order' && (method === 'PUT' || method === 'DELETE')) {
      const b = method === 'PUT' ? await readBody(req) : { date: url.searchParams.get('date') };
      if (!validDate(b.date)) throw bad('Нет даты');
      const day = await dayInfo(b.date);
      if (day.state !== 'open') throw bad(closedText(day));
      if (method === 'DELETE') { await fdb.dropOrder(day.date, u.id); return send(res, 200, { order: null }); }
      if (!u.fullName) throw bad('Сначала укажите ФИО');
      const skip = !!b.skip;
      const choices = skip ? {} : cleanChoices(day.items, b.choices);
      if (!choices) throw bad('Выберите хотя бы одно блюдо из меню');
      const project = skip ? '' : cleanRef(b.project, PROJECT_MAX), task = skip ? '' : cleanRef(b.task, TASK_MAX);
      if (!skip && !project) throw bad('Укажите проект');
      const team = skip ? { name: '' } : await teamFor(u.id);
      if (team.need) throw bad('Выберите команду');
      await fdb.saveOrder(day.date, u.id, choices, skip, project, task, team.name);
      return send(res, 200, { order: await fdb.getOrder(day.date, u.id) });
    }

    // ФИО — общее с Переговоркой, обязательно
    if (p === '/name' && method === 'PUT') {
      const b = await readBody(req, 4096);
      const err = await ctx.saveFullName(u.id, b && b.name);
      if (err) throw bad(err);
      const me = await core.getUser(u.id);
      return send(res, 200, { name: me.name, fullName: !!me.fullName });
    }

    if (p === '/me' && method === 'PUT') {
      const b = await readBody(req, 4096);
      if (b.notify !== undefined) await fdb.setFoodNotify(u.id, !!b.notify);
      // команда — из справочника; убрать нельзя, пока команды заведены
      if (b.team !== undefined) {
        const id = Number(b.team) || null;
        if (id) { if (!(await fdb.getTeam(id))) throw bad('Такой команды уже нет — обновите страницу'); }
        else if ((await fdb.listTeams()).length) throw bad('Выберите команду');
        await fdb.setUserTeam(u.id, id);
      }
      const fu = await fdb.getFoodUser(u.id);
      return send(res, 200, { notify: fu ? fu.notify : true, teamId: fu ? fu.teamId : null });
    }

    // «Мои заказы» — по дням, новые сверху; блюда — в порядке категорий меню того дня
    if (p === '/my-orders' && method === 'GET') {
      const before = url.searchParams.get('before');
      if (before && !validDate(before)) throw bad('Некорректная дата');
      const { rows, more } = await fdb.myOrders(u.id, before || null, 30);
      const orders = rows.map(o => {
        const cats = o.items ? o.items.map(i => i.category).filter(c => o.choices[c]) : [];
        for (const c of Object.keys(o.choices)) if (o.choices[c] && !cats.includes(c)) cats.push(c);
        return { date: o.date, skip: o.skip, num: o.num, project: o.project, task: o.task, team: o.team,
          dishes: o.skip ? [] : cats.map(c => ({ category: c, name: o.choices[c] })) };
      });
      return send(res, 200, { orders, more });
    }

    // дальше — ответственный и администраторы
    if (!isManager(u)) return send(res, 403, { error: 'Это могут ответственный за ужин и администраторы' });

    if (p === '/orders' && method === 'GET') {
      const date = url.searchParams.get('date') || localNow().date;
      if (!validDate(date)) throw bad('Некорректная дата');
      const s = await summaryData(date);
      // сводка уходит сама в момент закрытия приёма — кому и ушла ли уже (отметка — только за последний день)
      const names = await respNames();
      const day = await dayInfo(date);
      const auto = { at: day.close, on: day.orderDate, to: names.join(', '), toCount: names.length, sent: wasSent('food_sent_summary', date),
        stale: staleSummary.has(date) };
      const ready = { last: readyLog[date] || null, texts: readyList(), bot: !!bot };
      return send(res, 200, { ...s, day, auto, ready, teamList: (await fdb.listTeams()).map(t => ({ id: t.id, name: t.name })), canEdit: ctx.isAdmin(u.id) });
    }

    // ============ Команды: справочник без списка участников ============
    if (p === '/teams' && method === 'GET') return send(res, 200, { teams: await fdb.listTeams() });
    const tm = p.match(/^\/teams(?:\/(\d+))?$/);
    if (tm && (method === 'POST' || method === 'PUT')) {
      const b = await readBody(req, 4096);
      const id = tm[1] ? Number(tm[1]) : 0;
      if ((method === 'PUT') !== !!id) throw bad('Некорректный запрос');
      const name = cleanRef(b.name, TEAM_MAX + 1);
      if (!name) throw bad('Введите название команды');
      if (name.length > TEAM_MAX) throw bad(`Название — не длиннее ${TEAM_MAX} символов`);
      if (await fdb.teamExists(name, id)) throw bad('Такая команда уже есть');
      if (id) { if (!(await fdb.renameTeam(id, name))) throw bad('Такой команды уже нет'); }
      else {
        if ((await fdb.listTeams()).length >= 200) throw bad('Команд — не больше 200');
        await fdb.addTeam(name);
      }
      return send(res, 200, { teams: await fdb.listTeams() });
    }
    if (tm && tm[1] && method === 'DELETE') {
      if (!(await fdb.deleteTeam(Number(tm[1])))) throw bad('Такой команды уже нет');
      return send(res, 200, { teams: await fdb.listTeams() });
    }

    // ============ Правка заказов администратором: в любой день с меню, и после закрытия приёма ============
    if (p === '/admin/order' && (method === 'PUT' || method === 'DELETE')) {
      if (!ctx.isAdmin(u.id)) return send(res, 403, { error: 'Заказы сотрудников меняет администратор' });
      const b = method === 'PUT' ? await readBody(req) : { date: url.searchParams.get('date'), userId: url.searchParams.get('userId') };
      if (!validDate(b.date)) throw bad('Нет даты');
      const uid = Number(b.userId);
      const who = Number.isInteger(uid) && uid > 0 ? await core.getUser(uid) : null;
      if (!who || who.status === 'blocked') throw bad('Нет такого сотрудника');
      const items = await fdb.getMenu(b.date);
      if (!items) throw bad(`Меню на ${fmtDay(b.date)} нет`);
      const before = await fdb.getOrder(b.date, uid);
      let after = null;
      if (method === 'DELETE') {
        if (!before) throw bad('Заказа и не было');
        await fdb.dropOrder(b.date, uid);
      } else {
        const skip = !!b.skip;
        const choices = skip ? {} : cleanChoices(items, b.choices);
        if (!choices) throw bad('Выберите хотя бы одно блюдо из меню');
        const project = skip ? '' : cleanRef(b.project, PROJECT_MAX), task = skip ? '' : cleanRef(b.task, TASK_MAX);
        if (!skip && !project) throw bad('Укажите проект');
        // команда: выбранная из справочника; не передана — прежняя из заказа или из профиля сотрудника
        let team = '';
        if (!skip) {
          if (b.team !== undefined && b.team !== null && b.team !== '') {
            const t = await fdb.getTeam(Number(b.team));
            if (!t) throw bad('Такой команды уже нет — обновите страницу');
            team = t.name;
          } else team = (before && before.team) || (await teamFor(uid)).name;
          if (!team && (await fdb.listTeams()).length) throw bad('Выберите команду');
        }
        await fdb.touchFoodUser(uid);
        await fdb.saveOrder(b.date, uid, choices, skip, project, task, team);
        after = await fdb.getOrder(b.date, uid);
      }
      const sentAlready = wasSent('food_sent_summary', b.date);
      if (sentAlready) staleSummary.add(b.date);
      if (uid !== u.id) await tellChanged(uid, b.date, items, before, after).catch(e => console.error('Foodbook: о правке заказа —', e.message));
      return send(res, 200, { order: after, summarySent: sentAlready });
    }

    // скачать сводку: подписанная ссылка на 10 минут — её открывает и Telegram (downloadFile), у которого нет cookie
    if (p === '/summary/link' && method === 'POST') {
      const b = await readBody(req, 4096);
      const date = validDate(b.date) ? b.date : localNow().date;
      const exp = Date.now() + 10 * 60 * 1000;
      return send(res, 200, { url: `api/file?d=${date}&u=${u.id}&e=${exp}&s=${fileSig(u.id, date, exp)}`, name: fileName(date) });
    }

    // ============ «Ужин привезли»: уведомление всем, кто заказал на этот день, с его номером и блюдами ============
    if (p === '/ready' && method === 'POST') {
      const b = await readBody(req, 8192);
      if (!validDate(b.date)) throw bad('Нет даты');
      const text = String(b.text || '').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
      if (!text) throw bad('Введите текст уведомления');
      if (text.length > READY_MAX) throw bad(`Текст — не длиннее ${READY_MAX} символов`);
      if (!bot) throw bad('Бот Foodbook не подключён — уведомление не отправить');
      const items = (await fdb.getMenu(b.date)) || [];
      const orders = (await fdb.listOrders(b.date)).filter(o => !o.skip);
      if (!orders.length) throw bad('На этот день никто не заказал');
      // как у других сообщений Foodbook: заголовок, ниже номер заказа и блюда. Короткий текст в одну строку — сам заголовок,
      // длинный — под заголовком «Ужин привезли»
      const short = !text.includes('\n') && text.length <= 80;
      const head = short ? `🔔 ${esc(text)}` : '🔔 Ужин привезли';
      const body = short ? '' : esc(text);
      let n = 0;
      for (const o of orders) {
        const num = o.num ? `Номер заказа: <b>${o.num}</b>` : '';
        const dishes = esc(orderText(items, o.choices));
        const html = `<b>${head}</b>${body ? '\n' + body : ''}\n\n${[num, dishes].filter(Boolean).join('\n')}`;
        const rich = `<h3>${head}</h3>${body ? `<p>${body.replace(/\n/g, '<br/>')}</p>` : ''}${num ? `<p>${num}</p>` : ''}${dishes ? `<p>${dishes}</p>` : ''}`;
        if (await deliver(o.userId, html, { rich }).catch(() => false)) n++;
      }
      const now = localNow();
      readyLog[b.date] = { at: `${String(Math.floor(now.min / 60)).padStart(2, '0')}:${String(now.min % 60).padStart(2, '0')}`, on: now.date, by: u.name, n, of: orders.length, text };
      readyLog = Object.fromEntries(Object.entries(readyLog).sort(([a], [c]) => (a < c ? -1 : 1)).slice(-SENT_KEEP));
      readyTexts = [text, ...readyTexts.filter(t => t !== text)].slice(0, READY_KEEP);
      await core.setSettings({ food_ready_texts: JSON.stringify(readyTexts), food_ready_log: JSON.stringify(readyLog) }, u.id);
      return send(res, 200, { sent: n, of: orders.length, ready: { last: readyLog[b.date], texts: readyList(), bot: true } });
    }

    if (p === '/summary' && method === 'POST') {
      const b = await readBody(req, 4096);
      const date = validDate(b.date) ? b.date : localNow().date;
      // resend — заново тем, кому сводка уходит сама (после правки заказов)
      const to = b.resend ? recipients() : [u.id];
      const ok = await sendSummary(date, to);
      if (!ok) throw bad(!bot ? 'Бот Foodbook не подключён — сводку можно скачать файлом'
        : b.resend ? 'Не получилось отправить: ответственные не запускали бота Foodbook' : 'Не получилось отправить: откройте бота Foodbook и нажмите «Запустить»');
      if (b.resend) staleSummary.delete(date);
      return send(res, 200, { ok: true, sent: ok, of: to.length });
    }

    if (p === '/menu' && method === 'GET') {
      const from = url.searchParams.get('from'), to = url.searchParams.get('to');
      if (!validDate(from) || !validDate(to) || to < from) throw bad('Некорректные даты');
      const end = to <= addDays(from, 41) ? to : addDays(from, 41);
      // orders — сколько заказов (без «не буду») по дням: при правке меню предупреждаем, что заказы уже есть
      return send(res, 200, { days: await fdb.listMenus(from, end), orders: await fdb.countOrders(from, end) });
    }

    if (p === '/menu/parse' && method === 'POST') {
      const b = await readBody(req);
      let days, source;
      if (b.url) {
        days = await menu.fetchSheet(b.url).catch(e => { throw bad(e.message); });
        source = 'Google-таблица';
        if (b.url !== cfg.food_sheet_url) { cfg.food_sheet_url = String(b.url).slice(0, 500); await core.setSettings({ food_sheet_url: cfg.food_sheet_url }, u.id); }
      } else if (b.file) {
        const buf = Buffer.from(String(b.file), 'base64');
        if (buf.length > MAX_FILE) throw bad('Файл больше 5 МБ');
        days = await menu.parseFile(buf).catch(e => { throw bad(e.message); });
        source = String(b.name || 'файл').slice(0, 100);
      } else throw bad('Нужна ссылка на таблицу или файл');
      return send(res, 200, { days, source });
    }

    if (p === '/menu/draft' && method === 'GET') return send(res, 200, { draft: await fdb.getDraft(u.id) });

    if (p === '/menu' && method === 'PUT') {
      const b = await readBody(req);
      if (!Array.isArray(b.days) || !b.days.length || b.days.length > 14) throw bad('Нет дней меню');
      const days = [], today = localNow().date;
      for (const d of b.days) {
        if (!validDate(d && d.date)) throw bad('Некорректная дата в меню');
        // прошедшие дни — история заказов: меню на них не меняется (сегодня — можно)
        if (d.date < today) throw bad(`${fmtDay(d.date)} уже прошёл — меню на прошедшие дни не меняется`);
        if (d.items === null) { days.push({ date: d.date, items: null }); continue; }
        const items = menu.cleanItems(d.items);
        if (!items || !items.length) throw bad(`В меню на ${fmtDay(d.date)} нет блюд`);
        days.push({ date: d.date, items });
      }
      const dates = days.map(d => d.date).sort();
      const had = new Map((await fdb.listMenus(dates[0], dates[dates.length - 1])).map(d => [d.date, d.items]));
      await fdb.saveMenus(days, u.id);
      await fdb.dropDraft(u.id);
      queueMenuChange(had, dates);
      return send(res, 200, { ok: true, saved: days.length, notifyIn: menuNotifyIn() });
    }

    // очистить меню недели: убираются дни с сегодняшнего (прошедшие — история заказов, их не трогаем)
    if (p === '/menu' && method === 'DELETE') {
      const from = url.searchParams.get('from'), to = url.searchParams.get('to');
      if (!validDate(from) || !validDate(to) || to < from || to > addDays(from, 13)) throw bad('Некорректные даты');
      const today = localNow().date;
      const had = new Map((await fdb.listMenus(from > today ? from : today, to)).map(d => [d.date, d.items]));
      if (!had.size) return send(res, 200, { ok: true, removed: 0 });
      const dates = [...had.keys()];
      await fdb.saveMenus(dates.map(date => ({ date, items: null })), u.id);
      queueMenuChange(had, dates);
      return send(res, 200, { ok: true, removed: dates.length });
    }

    if (p === '/settings' && method === 'GET') {
      return send(res, 200, { cfg: publicCfg(u), people: await fdb.listPeople(), canAssign: ctx.isAdmin(u.id), teams: await fdb.listTeams() });
    }

    if (p === '/settings' && method === 'PUT') {
      const b = await readBody(req, 16384);
      const next = {};
      const time = (k, v, allowEmpty = false) => {
        if (v === undefined) return;
        if (allowEmpty && (v === '' || v === null)) { next[k] = ''; return; }
        const m = toMin(v);
        if (m == null) throw bad('Время — в формате ЧЧ:ММ');
        next[k] = fmtMin(m);
      };
      time('food_menu_time', b.menuTime);
      if (b.schedules !== undefined) {
        try { next.food_schedules = JSON.stringify(cleanSchedules(b.schedules, localNow().date)); } catch (e) { throw bad(e.message); }
      }
      if (b.menuDay !== undefined) {
        if (!(Number(b.menuDay) >= 1 && Number(b.menuDay) <= 7)) throw bad('День напоминания — с понедельника по воскресенье');
        next.food_menu_day = String(Number(b.menuDay));
      }
      // ответственные — массив id (одно число или null — как раньше)
      if (b.responsible !== undefined) {
        if (!ctx.isAdmin(u.id)) throw bad('Ответственных назначает администратор');
        const raw = Array.isArray(b.responsible) ? b.responsible : b.responsible === null || b.responsible === '' ? [] : [b.responsible];
        const ids = [...new Set(raw.map(Number))];
        if (ids.length > 20) throw bad('Ответственных — не больше 20');
        for (const id of ids) {
          const r = Number.isInteger(id) && id > 0 ? await core.getUser(id) : null;
          if (!r || r.status !== 'approved') throw bad('Ответственным можно назначить только подтверждённого пользователя');
        }
        next.food_responsible = ids.join(',');
      }
      if (Object.keys(next).length) await core.setSettings(next, u.id);
      // новым ответственным — сообщение
      const before = respIds();
      Object.assign(cfg, next);
      if (next.food_schedules) readSchedules();
      // кому не дошло (бот не подключён или человек не запускал ни бота Foodbook, ни Переговорки) — сообщаем администратору
      const notReached = [];
      for (const id of respIds().filter(id => !before.includes(id))) {
        const text = 'Вас назначили ответственным за ужин: вы загружаете меню и получаете сводку заказов.';
        const ok = await deliver(id, `🍽 ${esc(text)}`, {
          rich: `<h3>🍽 Вы — ответственный за ужин</h3><p>${esc(text)}</p>`,
          keyboard: [[appUrl && { text: 'Меню и настройки', app: appLink('?tab=menu') }]],
        }).catch(() => false);
        if (!ok) notReached.push((await core.getUser(id))?.name || String(id));
      }
      if (notReached.length) return send(res, 200, { cfg: publicCfg(u), notReached, bot: bot ? bot.username : '' });
      return send(res, 200, { cfg: publicCfg(u) });
    }

    send(res, 404, { error: 'Не найдено' });
  }

  async function handle(req, res, url) {
    const p = url.pathname;
    if (p === HOOK_PATH && req.method === 'POST') {
      const got = Buffer.from(String(req.headers['x-telegram-bot-api-secret-token'] || ''));
      const want = Buffer.from(bot && token ? hookSecret() : '');
      if (!want.length || got.length !== want.length || !crypto.timingSafeEqual(got, want)) return send(res, 401, { error: 'Нет доступа' });
      const update = await readBody(req, 1024 * 1024);
      send(res, 200, { ok: true });
      if (update && typeof update === 'object') bot.handleUpdate(update);
      return;
    }
    if (p === '/food') { res.writeHead(301, { Location: 'food/' }); return res.end(); }
    if (p === '/food/api/file' && req.method === 'GET') return sendFile(res, url);
    // вход в браузере (Foodbook на своём адресе, где cookie Переговорки не видна)
    if (p === '/food/api/auth/start' && req.method === 'POST') return ctx.loginStart(res, bot && bot.username);
    if (p === '/food/api/auth/poll' && req.method === 'POST') return ctx.loginPoll(req, res);
    if (p.startsWith('/food/api/')) {
      const g = await ctx.guard(req, token);
      if (!g.user) return send(res, g.status, g.body);
      return api(req, res, url, g.user);
    }
    const file = STATIC[p];
    if (!file || (req.method !== 'GET' && req.method !== 'HEAD')) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Не найдено');
    }
    const body = await fsp.readFile(path.join(__dirname, file[0]));
    res.writeHead(200, { 'Content-Type': file[1], 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  return {
    handles: p => p === HOOK_PATH || p === '/food' || p.startsWith('/food/'),
    handle,
    get bot() { return bot; },
    async start() {
      await fdb.migrate();
      await loadCfg();
      timer = setInterval(tick, 30000);
      timer.unref();
      setTimeout(tick, 5000).unref();
      if (!token) { console.warn('FOOD_BOT_TOKEN не задан: Foodbook работает без бота (без напоминаний и сводки в Telegram)'); return; }
      bot = createBot(token, {
        ...handlers, isPending: ctx.isPending, onConfirm: ctx.onConfirm, // вход на сайт Foodbook через этого бота
        webAppUrl: appUrl, menuButton: 'Ужин', groupCommands: false, updates: ['message', 'callback_query'],
        webhook: ctx.webhookOn && ctx.hookBase ? { url: ctx.hookBase + HOOK_PATH.slice(1), secret: hookSecret() } : null,
        forcePolling: ctx.forcePolling,
      });
      bot.start()
        .then(name => console.log(`Foodbook: бот @${name} подключён`))
        .catch(e => console.error('Foodbook: бот не запустился —', e.message));
    },
    stop() { if (timer) clearInterval(timer); clearTimeout(settleTimer); if (bot) bot.stop(); },
    // для проверок
    _test: { readyState: () => ({ readyTexts, readyLog }), tick, sendSummary, summaryData, summaryMessage, summaryXlsx, cfg: () => cfg, localNow, flushMenuChanges, orderCard, dayInfo, onAction: handlers.onAction,
      setSchedules: list => { schedules = list ? cleanSchedules(list, addDays(localNow().date, -400)) : []; cfg.food_schedules = list ? JSON.stringify(schedules) : ''; },
      schedules: allSchedules, orderDays },
  };
}

module.exports = { createFood, cleanChoices, tally, summaryMessage, summaryXlsx, mondayOf, addDays, toMin };
