// Сервер «Переговорки»: страница, API броней в PostgreSQL, вход через Telegram, живые обновления.
// Нужен Node.js 18+. Запуск: npm install && node server.js [порт]
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

// .env рядом с сервером; переменные окружения важнее
try {
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
} catch { /* .env необязателен */ }

const db = require('./db');
const { verifyInitData, createBot, checkToken, esc } = require('./telegram');
const { parseBookingText } = require('./booking-text');
const RichText = require('./richtext');
const gmeet = require('./gmeet');
const { createFood } = require('./food');

// ============ Настройки ============
const PORT = Number(process.env.PORT) || Number(process.argv[2]) || 5180;
const HOST = process.env.HOST || '0.0.0.0';
const BOT_TOKEN = process.env.BOT_TOKEN || ''; // без токена вход выключен и API открыт всем
// Публичный адрес приложения, со слешем в конце. Mini App и кнопки в боте работают только по https.
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/*$/, '/');
const WEBAPP_URL = PUBLIC_URL.startsWith('https://') ? PUBLIC_URL : '';
const MAX_BODY = 64 * 1024;
const LOGIN_TTL = 10 * 60 * 1000;
const REMIND_MIN = [0, 5, 10, 15, 30, 60]; // за сколько минут напоминать о встрече; 0 — не напоминать
const COOKIE = 'cb_sid';
// под префиксом (portal.devexpert.kz/confbook/) cookie не должна уходить соседним приложениям
const COOKIE_PATH = /^https?:\/\//.test(PUBLIC_URL) ? new URL(PUBLIC_URL).pathname : '/';
// Свой адрес Foodbook (portal.devexpert.kz/foodbook/), если nginx отдаёт его отдельно от Переговорки; иначе — <PUBLIC_URL>food/
const FOOD_URL = (process.env.FOOD_PUBLIC_URL || '').replace(/\/*$/, '/');

const COLORS = ['tomato', 'flamingo', 'tangerine', 'banana', 'sage', 'basil', 'peacock', 'blueberry', 'lavender', 'grape', 'graphite'];
const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/richtext.js': ['richtext.js', 'text/javascript; charset=utf-8'],
  // ссылка «Privacy policy» на экране согласия Google (Google Meet)
  '/privacy': ['privacy.html', 'text/html; charset=utf-8'],
};

// ============ Валидация ============
const str = (v, max) => String(v ?? '').trim().slice(0, max);

// ФИО одной строкой: минимум фамилия и имя, слова — буквы (дефис и апостроф внутри), без сокращений вроде «И.»
const FIO_WORD = /^\p{L}[\p{L}'’-]*\p{L}$/u;
function fioError(name) {
  const w = name.split(' ').filter(Boolean);
  if (w.length < 2) return 'Введите фамилию и имя полностью, отчество — если есть';
  if (w.length > 5 || !w.every(x => FIO_WORD.test(x))) return 'ФИО — только буквами и без сокращений, например: Иванов Иван Иванович';
  return '';
}

function normUrl(raw) {
  let s = str(raw, 2000);
  if (!s) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.href;
  } catch { return null; }
}

function validDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function parsePerson(p) {
  if (!p || typeof p !== 'object') return null;
  const out = { name: str(p.name, 120), email: str(p.email, 200) };
  if (Number.isInteger(p.id)) out.id = p.id;
  return out.name || out.email || out.id ? out : null;
}

// Место брони: id зала (или { id }), 'online' или null — онлайн-созвон; не указано — прежнее (у новой брони — первый зал).
// Возвращает [ошибка] или [null, место]
function parseRoom(room) {
  if (room === undefined || room === null || room === 'online') return [null, room];
  const id = Number(room?.id ?? room);
  return Number.isInteger(id) && id > 0 ? [null, id] : ['Некорректный зал'];
}

// возвращает [ошибка] или [null, бронь]
function parseEvent(id, b) {
  if (!b || typeof b !== 'object') return ['Пустой запрос'];
  const title = str(b.title, 200);
  if (!title) return ['Укажите тему встречи'];
  const date = String(b.date || '');
  if (!validDate(date)) return ['Некорректная дата'];
  const start = Number(b.start), end = Number(b.end);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 1440) return ['Некорректное время'];
  if (end <= start) return ['Окончание должно быть позже начала'];
  const links = [];
  for (const raw of Array.isArray(b.links) ? b.links.slice(0, 20) : []) {
    const u = normUrl(raw);
    if (u === null) return [`Некорректная ссылка: ${str(raw, 100)}`];
    if (u && !links.includes(u)) links.push(u);
  }
  const participants = (Array.isArray(b.participants) ? b.participants.slice(0, 200) : []).map(parsePerson).filter(Boolean);
  const [rerr, room] = parseRoom(b.room);
  if (rerr) return [rerr];
  // команды — teamIds (по порядку); по-старому — teamId: одна или null; не указаны — прежние
  const rawTeams = Array.isArray(b.teamIds) ? b.teamIds
    : b.teamId === undefined ? undefined : b.teamId === null || b.teamId === '' ? [] : [b.teamId];
  const teamIds = rawTeams && [...new Set(rawTeams.map(Number))];
  if (teamIds && (teamIds.length > 20 || !teamIds.every(id => Number.isInteger(id) && id > 0))) return ['Некорректная команда'];
  // описание с оформлением (descriptionHtml) — очищаем, простой текст выводим из него; без него — только текст
  let description = str(b.description, 5000), descriptionHtml;
  if (typeof b.descriptionHtml === 'string') {
    const r = RichText.sanitize(b.descriptionHtml);
    if (r.error) return [r.error];
    description = r.text.trim().slice(0, 5000);
    descriptionHtml = r.html;
  }
  return [null, {
    id, title, date, start, end, room,
    description, descriptionHtml,
    links, participants,
    author: parsePerson(b.author),
    teamIds,
    color: COLORS.includes(b.color) ? b.color : 'peacock',
    // галочка «Google Meet»; не прислали (старое приложение, бот) — у новой брони нет, у прежней остаётся как была
    meet: typeof b.meet === 'boolean' ? b.meet : undefined,
    // открытый созвон (по ссылке без стука) и напоминание подключиться — так же: не прислали — без изменений
    meetOpen: typeof b.meetOpen === 'boolean' ? b.meetOpen : undefined,
    // кого форма показывала при открытии: убрать можно только их (не прислали — старое приложение: всех, кого нет в списке)
    seen: Array.isArray(b.seen) ? b.seen.filter(Number.isInteger).slice(0, 500) : undefined,
    meetNudge: typeof b.meetNudge === 'boolean' ? b.meetNudge : undefined,
  }];
}

// Повтор новой брони: раз в 1–26 недель (every) по выбранным дням недели (1 — пн … 7 — вс);
// rule: 'weekdays' — пн–пт каждую неделю, 'daily' — каждый день. До даты, не дольше полугода и не больше 60 встреч.
// Первая встреча — ближайший выбранный день, начиная с даты брони.
const SERIES_MAX = 60, SERIES_DAYS = 183, EVERY_MAX = 26, WEEKDAYS = [1, 2, 3, 4, 5], ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];
const isoDay = ymd => new Date(ymd + 'T00:00:00Z').getUTCDay() || 7;
function seriesDates(date, every, days, until) {
  const out = [], from = Date.parse(date), end = Date.parse(until);
  for (let w = from - (isoDay(date) - 1) * 864e5; w <= end && out.length < SERIES_MAX; w += 7 * every * 864e5) {
    for (const d of days) {
      const t = w + (d - 1) * 864e5;
      if (t >= from && t <= end && out.length < SERIES_MAX) out.push(new Date(t).toISOString().slice(0, 10));
    }
  }
  return out;
}
function parseRepeat(r, date) {
  if (!r) return [null, null];
  const until = String(r.until || '');
  const wd = r.rule === 'weekdays', daily = r.rule === 'daily';
  if ((r.rule && !wd && !daily && r.rule !== 'weekly') || !validDate(until)) return ['Некорректный повтор'];
  const every = wd || daily ? 1 : r.every === undefined ? 1 : r.every;
  if (!Number.isInteger(every) || every < 1 || every > EVERY_MAX) return [`Повторять можно раз в 1–${EVERY_MAX} недель`];
  const raw = wd ? WEEKDAYS : daily ? ALL_DAYS : r.days === undefined ? [isoDay(date)] : r.days;
  if (!Array.isArray(raw) || raw.some(d => !Number.isInteger(d) || d < 1 || d > 7)) return ['Некорректные дни недели'];
  const days = [...new Set(raw)].sort((a, b) => a - b);
  if (!days.length) return ['Выберите дни недели'];
  if ((Date.parse(until) - Date.parse(date)) / 864e5 > SERIES_DAYS) return ['Повторять можно не дольше полугода'];
  const dates = seriesDates(date, every, days, until);
  if (dates.length < 2) return ['С таким повтором выходит одна встреча — продлите срок или уберите повтор'];
  return [null, { every, days, until, dates }];
}

// ============ Права ============
// Главные администраторы — по id Telegram (через запятую); по умолчанию — владелец приложения.
// Остальных администраторов назначает главный: они могут всё, кроме назначения и снятия администраторов,
// а заблокировать администратора не может никто.
const ADMIN_IDS = (process.env.ADMIN_TG_IDS || '757051459').split(',').map(s => Number(s.trim())).filter(Boolean);
let appointed = new Set(); // назначенные администраторы, из базы
// Администратор может переключиться в профиле на обычного пользователя (asUser): тогда его права администратора
// не действуют — ни в приложении, ни в боте, — и задачи администратора (модерация, отчёты) ему не приходят, пока он
// не вернётся. Его по-прежнему нельзя заблокировать, а вернуться он может в любой момент
let asUser = new Set(); // администраторы в режиме обычного пользователя, из базы
const isRoot = id => ADMIN_IDS.includes(Number(id));
const realAdmin = id => isRoot(id) || appointed.has(Number(id));
const isAdmin = id => realAdmin(id) && !asUser.has(Number(id));
// кому идут задачи администратора; если все переключились на обычного пользователя — всё равно всем
const allAdmins = () => {
  const all = [...new Set([...ADMIN_IDS, ...appointed])], on = all.filter(id => !asUser.has(id));
  return on.length ? on : all;
};
// роли других людей (список пользователей в администрировании) — настоящие, независимо от их режима
const withRoles = u => ({ ...u, admin: realAdmin(u.id), root: isRoot(u.id) });
// свои права: canAdmin — может включить режим администратора
const setRoles = u => Object.assign(u, { admin: isAdmin(u.id), root: isRoot(u.id) && isAdmin(u.id), canAdmin: realAdmin(u.id) });

// Менять и отменять бронь могут автор, тот, кто бронировал, и администратор (онлайн-созвон — без администратора:
// он его не видит). Без входа (нет токена) — все.
const canEdit = (u, ev) => !u || (u.admin && !!ev.room) || ev.createdBy?.id === u.id || ev.author?.userId === u.id;
// Владелец брони — автор или тот, кто бронировал; администратор чужую бронь может и отменить сам, и попросить отменить
const isOwner = (u, ev) => !!u && (ev.createdBy?.id === u.id || ev.author?.userId === u.id);
// Кому решать по брони: автору и тому, кто бронировал; если их нет в Telegram — администраторам
function ownersOf(ev) {
  const ids = [...new Set([ev.createdBy?.id, ev.author?.userId].filter(Boolean))];
  return ids.length ? ids : allAdmins();
}
// Детали брони — тема, описание, ссылки, команда, цвет, чужие просьбы об отмене — видны участникам, автору,
// тому, кто бронировал, и администратору; остальным — только время, автор и участники. Без входа — всем.
// Онлайн-созвон (без зала) — только участникам, автору и тому, кто бронировал; остальным его не видно вовсе.
const canSee = (userId, ev) => !AUTH() || (!!userId && ((isAdmin(userId) && !!ev.room) || isOwner({ id: Number(userId) }, ev)
  || ev.participants.some(p => Number(p.tg) === Number(userId))));
const visible = (userId, ev) => !!ev.room || canSee(userId, ev);
const placeName = ev => (ev.room ? ev.room.name : 'Онлайн');
const viewFor = (userId, ev) => (canSee(userId, ev) ? ev : {
  ...ev, title: '', description: '', descriptionHtml: '', links: [], meet: false, meetOpen: false, meetNudge: false, teams: [], team: '', teamId: null, color: '', hidden: true,
  requests: (ev.requests || []).filter(r => Number(r.by) === Number(userId)),
});
// Команды: скрытую видят владелец, участники и администратор. Состав публичной меняет любой (убрать другого — владелец
// и администратор), закрытой и скрытой — владелец и администратор; они же переименовывают, меняют тип и владельца, удаляют.
const TEAM_KINDS = ['public', 'closed', 'hidden'];
const inTeam = (userId, t) => t.members.some(m => m.tg === Number(userId));
const teamVisible = (userId, t) => t.kind !== 'hidden' || (!!userId && (isAdmin(userId) || t.owner?.id === Number(userId) || inTeam(userId, t)));
const teamManager = (userId, t) => !!userId && (isAdmin(userId) || t.owner?.id === Number(userId));
// менеджер команды (или владелец, администратор) меняет состав
const teamStaff = (userId, t) => teamManager(userId, t) || t.members.some(m => m.tg === Number(userId) && m.manager);
// Подтверждение вводом: регистр, лишние пробелы и @ не важны
// «Все» собирается из участников группы: её не переименовать и не удалить, состав — только исключить или вернуть
const ALL_FIXED = 'Команда «Все» собирается сама из участников группы в Telegram — здесь можно только исключить человека или вернуть';
const same = (a, b) => String(a ?? '').trim().replace(/\s+/g, ' ').replace(/^@/, '').toLowerCase()
  === String(b ?? '').trim().replace(/\s+/g, ' ').replace(/^@/, '').toLowerCase();
// Что ввести, чтобы заблокировать пользователя: @username, а если его нет — имя
const blockWord = u => (u.username ? '@' + u.username : u.name);

// ============ Настройки администратора ============
// Хранятся в таблице settings; токен бота из настроек важнее BOT_TOKEN из .env
let settings = {};
let botToken = '';
const AUTH = () => !!botToken;

// ============ Доступ только участникам группы ============
// Когда администратор включил переключатель, Переговоркой пользуются только участники группы из настроек:
// участник проходит без модерации, остальных не пускают. Главных администраторов пускают всегда.
// Состав группы спрашиваем у Telegram и помним 10 минут (отказ — минуту, чтобы только что вступивший не ждал);
// если бот — администратор группы, Telegram сам сообщает о вступлении и выходе, и доступ меняется сразу.
const NOT_MEMBER_TEXT = 'Переговорка доступна только участникам рабочей группы в Telegram.';
const NOT_MEMBER = { error: NOT_MEMBER_TEXT, blocked: true };
const LEFT_GROUP_TEXT = 'Вас нет в рабочей группе Telegram, поэтому доступ к Переговорке закрыт. Вернётесь в группу — доступ откроется сам.';
// Почему закрыт доступ: заблокировал администратор или проверка группы
// ждал проверки и доступ не по группе: вернувшись в группу, снова попадёт на проверку, а не сразу в Переговорку
const PENDING_LEFT_TEXT = 'Вас нет в рабочей группе Telegram, поэтому заявка на доступ к Переговорке закрыта. Вступите в группу — заявка снова попадёт на проверку администратору.';
const leftText = u => (u.blockedFrom === 'pending' && !gateOn() ? PENDING_LEFT_TEXT : LEFT_GROUP_TEXT);
const blockedText = u => (u.byGroup ? leftText(u) : 'Доступ к Переговорке закрыт администратором.');
// сообщение бота о закрытом доступе: обычное и оформленное
const closedMsg = text => ['⛔ ' + text, { rich: RICH.head('⛔ Доступ закрыт') + RICH.p(text) }];
const blockedBody = u => ({ error: u.byGroup ? leftText(u) : BLOCKED.error, blocked: true });
const gateOn = () => settings.group_access === '1' && !!settings.group_chat_id && !!bot;
const members = new Map(); // id -> { ok, exp }
const isMemberStatus = m => ['creator', 'administrator', 'member'].includes(m.status) || (m.status === 'restricted' && m.is_member);
// чат из Telegram — тот, что указан в настройках: по числовому id или по @имени публичной группы
const sameChat = (chat, id) => !!id && (String(chat.id) === id || (!!chat.username && '@' + chat.username.toLowerCase() === id.toLowerCase()));
const isGroupChat = chat => sameChat(chat, settings.group_chat_id);

// Спрашивает Telegram, состоит ли человек в группе chatId: true / false / null — Telegram не ответил
async function chatMember(chatId, userId) {
  try {
    return isMemberStatus(await bot.request('getChatMember', { chat_id: chatId, user_id: userId }));
  } catch (e) {
    // 400 — человека в группе нет (или он там никогда не был); остальное — сеть
    if (e.code === 400) return false;
    console.error('Telegram: проверка участника группы —', e.message);
    return null;
  }
}

// То же для рабочей группы — с памятью: участника помним 10 минут, отказ — минуту
async function groupMember(userId) {
  const ok = await chatMember(settings.group_chat_id, userId);
  if (ok !== null) members.set(userId, { ok, exp: Date.now() + (ok ? 10 : 1) * 60000 });
  return ok;
}

async function inGroup(userId, fallback) {
  const hit = members.get(userId);
  if (hit && hit.exp > Date.now()) return hit.ok;
  const ok = await groupMember(userId);
  // Telegram не ответил — решаем по прошлому ответу
  return ok ?? (hit ? hit.ok : fallback);
}

async function hasAccess(u) {
  if (!gateOn() || isRoot(u.id)) return true;
  const ok = await inGroup(u.id, u.status === 'approved');
  if (ok && u.status === 'pending') {
    await db.setUserStatus(u.id, 'approved', null);
    u.status = 'approved';
    broadcast({ type: 'users' });
  }
  return ok;
}

// ============ Вход через Telegram ============
// код входа живёт 10 минут; после подтверждения в боте браузер забирает по нему сессию
const logins = new Map(); // код -> { exp, userId }
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of logins) if (v.exp < now) logins.delete(k);
}, 60000).unref();

// Вход любым способом: заводит пользователя, новичка показывает администраторам
async function touchUser(from) {
  const r = await db.upsertTgUser(from);
  // заблокированный проверкой группы вернулся в неё — не ждём следующей проверки
  if (r.status === 'blocked' && r.byGroup && sweepOn() && await inGroup(r.id, false)) {
    r.status = await reopenAccess(r.id, 'login', r.name) || r.status;
    r.byGroup = false;
  }
  if (r.created) {
    if (realAdmin(r.id)) await db.setUserStatus(r.id, 'approved', r.id);
    // при доступе по группе модерации нет: участника подтвердит проверка группы
    else if (!gateOn()) moderate(r.id).catch(e => console.error('Модерация:', e.message));
    broadcast({ type: 'directory' });
    broadcast({ type: 'users' });
  }
  return r;
}

let bot = null;
// блокировка из бота: администратор нажал «Заблокировать» и должен прислать @username
const groupSeen = new Map(); // id писавшего в группе -> до какого времени его не перепроверять
const teamSeen = new Map(); // 'чат:id' писавшего в группе команды -> до какого времени его не перепроверять
const pendingBlock = new Map(); // id администратора -> { userId, exp }

const botHandlers = {
  // куда входят по коду: «Переговорку» или «Foodbook»; '' — кода нет или он устарел
  isPending: code => { const l = logins.get(code); return l && l.exp > Date.now() && !l.userId ? l.app || 'Переговорку' : ''; },
  async onConfirm(code, from) {
    const l = logins.get(code);
    if (!l || l.exp < Date.now() || l.userId) return null;
    const r = await touchUser(from);
    if (r.status === 'blocked') return { denied: '⛔ ' + blockedText(r) };
    const me = await db.getUser(r.id);
    if (!(await hasAccess(me))) return { denied: '⛔ ' + NOT_MEMBER_TEXT };
    l.userId = r.id;
    return { name: me.name };
  },
  async onAction(data, from) {
    const me = await db.getUser(from.id);
    if (!me) return { toast: 'Сначала откройте Переговорку', alert: true };
    if (me.status === 'blocked') return { toast: me.byGroup ? 'Вас нет в рабочей группе — доступ закрыт' : 'Доступ закрыт администратором', alert: true };
    if (!(await hasAccess(me))) return { toast: NOT_MEMBER_TEXT, alert: true };
    me.admin = isAdmin(me.id);
    let m;
    if ((m = data.match(/^rsvp:([\w-]{1,64}):([yn])$/))) return botRsvp(me, m[1], m[2] === 'y' ? 'accepted' : 'declined');
    if ((m = data.match(/^rsvps:([\w-]{1,64}):([yn])$/))) return botSeriesRsvp(me, m[1], m[2] === 'y' ? 'accepted' : 'declined');
    if ((m = data.match(/^my:([\w-]{1,61})$/))) return botMyAnswer(me, m[1]);
    if ((m = data.match(/^mj:([\w-]{1,61})$/))) return botMeetJoined(me, m[1]);
    if ((m = data.match(/^gr:([\w-]{1,59}):([yn])$/))) return botGroupRsvp(me, m[1], m[2] === 'y' ? 'accepted' : 'declined');
    if ((m = data.match(/^cr:(\d+):([ar])$/))) return botDecide(me, Number(m[1]), m[2] === 'a');
    if ((m = data.match(/^mod:(\d+):(ok|block|keep)$/))) return botModerate(me, Number(m[1]), m[2]);
    if ((m = data.match(/^tb:(\w{1,32}):([yn])$/))) return textDraftDecide(me, m[1], m[2] === 'y');
    if ((m = data.match(/^tc([yn]?):([\w-]{1,60})$/))) return textCancel(me, m[2], m[1]);
    return null;
  },
  // в чате с участниками приходят и вступление, и выход: доступ меняется сразу, без ожидания проверки
  async onMember(cm) {
    if (!cm.new_chat_member.user.is_bot) {
      await teamChatEvent(cm.chat, cm.new_chat_member.user, isMemberStatus(cm.new_chat_member) ? 'join' : 'leave')
        .catch(e => console.error('Состав команды по группе:', e.message));
    }
    if (!isGroupChat(cm.chat)) return;
    const id = cm.new_chat_member.user.id, ok = isMemberStatus(cm.new_chat_member);
    members.set(id, { ok, exp: Date.now() + 10 * 60000 });
    if (!ok) groupSeen.delete(id);
    // вступившего запоминаем в справочнике: его можно звать на встречи, даже если он ещё не входил
    if (!cm.new_chat_member.user.is_bot) {
      await db.markGroupMember(cm.new_chat_member.user, ok);
      broadcast({ type: 'directory' });
    }
    if (!ok && gateOn() && !isRoot(id)) kick(id, NOT_MEMBER_TEXT);
    if (ok && sweepOn()) {
      const u = await db.getUser(id);
      if (u?.status === 'blocked' && u.byGroup) await reopenAccess(id, 'join', u.name);
    }
  },
  // Кто пишет в группе — скорее всего, её участник: запоминаем его в участниках вместе с Telegram id, дальше его ведёт сверка.
  // Писать могут и не участники (обсуждение канала), поэтому членство всё равно спрашиваем у Telegram.
  // Заблокированного проверкой разблокируем сразу. Одного человека — не чаще раза в сутки, а не на каждое сообщение.
  async onGroupMessage(msg) {
    const u = msg.from;
    if (!u || u.is_bot) return;
    // группа команды, чей состав ведёт группа: написавшего — в команду, тоже не чаще раза в сутки
    const key = msg.chat.id + ':' + u.id;
    if ((teamSeen.get(key) || 0) <= Date.now()) {
      teamSeen.set(key, Date.now() + 24 * 3600000);
      await teamChatEvent(msg.chat, u, 'message').catch(e => console.error('Состав команды по группе:', e.message));
    }
    if (!isGroupChat(msg.chat) || (groupSeen.get(u.id) || 0) > Date.now()) return;
    groupSeen.set(u.id, Date.now() + 24 * 3600000);
    if (await groupMember(u.id) !== true) { groupSeen.delete(u.id); return; }
    if (await db.markGroupMember(u, true)) broadcast({ type: 'directory' });
    if (sweepOn()) {
      const me = await db.getUser(u.id);
      if (me?.status === 'blocked' && me.byGroup) await reopenAccess(u.id, 'message', me.name);
    }
  },
  async onText(msg) {
    if (!msg.from || msg.from.is_bot) return false;
    if (msg.chat.type !== 'private') return isGroupChat(msg.chat) && textBooking(msg);
    const u = await db.getUser(msg.from.id);
    if (u?.status === 'blocked' && u.byGroup && sweepOn()) Object.assign(u, await touchUser(msg.from));
    if (u && u.status === 'blocked') {
      await bot.notify(msg.chat.id, ...closedMsg(blockedText(u)));
      return true;
    }
    const p = pendingBlock.get(msg.from.id);
    if (!p || p.exp < Date.now() || !isAdmin(msg.from.id)) return textBooking(msg);
    const target = await db.getUser(p.userId);
    if (!target) { pendingBlock.delete(msg.from.id); return false; }
    if (!same(msg.text, blockWord(target))) {
      const again = `Чтобы заблокировать, отправьте <code>${esc(blockWord(target))}</code> — или нажмите «Не блокировать».`;
      await bot.notify(msg.chat.id, `Не совпадает. ${again}`, { rich: RICH.head('Не совпадает') + RICH.p(again) });
      return true;
    }
    pendingBlock.delete(msg.from.id);
    const n = await doBlock(target.id, msg.from.id);
    const cancelled = n ? `Отменено броней: ${n}.` : 'Будущих броней у него не было.';
    await bot.notify(msg.chat.id, `⛔ <b>${esc(target.name)}</b> заблокирован. ${cancelled}`, {
      rich: RICH.head(`⛔ ${personRich(target.name, target.id)} заблокирован`) + RICH.p(cancelled),
    });
    return true;
  },
};

// ============ Бронь сообщением ============
// «Бронь / 05.11.2025 / 17:00-18:30 / тема» в личке боту или в группе из настроек. По умолчанию бот бронирует сразу
// и отвечает кнопкой «Отменить бронь»; если администратор включил подтверждение — сначала показывает, что понял.
const TEXT_FORMAT = '<code>Бронь\n05.11.2025\n17:00-18:30\nТема — необязательно</code>';
const drafts = new Map(); // ключ -> { userId, ev, chatId, exp } — брони, ждущие подтверждения кнопкой
setInterval(() => { const now = Date.now(); for (const [k, v] of drafts) if (v.exp < now) drafts.delete(k); }, 60000).unref();

function localNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: db.ROOM_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}

// «Напомнить» о встрече: с какого времени до начала можно и как часто одному человеку
const NUDGE_BEFORE = 15, NUDGE_EVERY = 5 * 60000;
const nudged = new Map(); // id брони:id пользователя -> когда напомнили
setInterval(() => { const t = Date.now(); for (const [k, v] of nudged) if (t - v > NUDGE_EVERY) nudged.delete(k); }, 60000).unref();

const textBookedKeyboard = ev => [[{ text: 'Отменить бронь', data: `tc:${ev.id}`, style: 'danger' }], openRow(ev)];
const bookedRich = ev => evRich(ev, { head: '✅ Забронировано' });
const textFormatRich = () => '<pre>Бронь\n05.11.2025\n17:00-18:30\nТема — необязательно</pre>' +
  RICH.list(['дата — числом или словом: сегодня, завтра, послезавтра;', 'тема — с новой строки, её можно не писать.']);

async function textBooking(msg) {
  const p = parseBookingText(msg.text, localNow());
  if (!p) return false;
  const reply = (html, keyboard, rich) => bot.notify(msg.chat.id, html, {
    keyboard, rich, replyTo: msg.message_id, threadId: msg.is_topic_message ? msg.message_thread_id : undefined,
  });
  const r = await touchUser(msg.from);
  const me = await db.getUser(r.id);
  const closed = text => { const [html, o] = closedMsg(text); return reply(html, undefined, o.rich); };
  if (me.status === 'blocked') { await closed(blockedText(me)); return true; }
  if (!(await hasAccess(me))) { await closed(NOT_MEMBER_TEXT); return true; }
  if (p.error) {
    await reply(`⚠️ ${esc(p.error)}\n\nФормат:\n${TEXT_FORMAT}`, undefined,
      RICH.head(`⚠️ ${esc(p.error)}`) + RICH.p('Целиком — так:') + textFormatRich());
    return true;
  }
  const ev = {
    id: crypto.randomUUID(), title: p.title || `Бронь — ${me.name}`, date: p.date, start: p.start, end: p.end,
    description: '', descriptionHtml: '', links: [], participants: [], author: me.person ? { id: me.person.id } : null,
    team: '', color: 'peacock',
  };
  if (settings.text_confirm === '1') {
    const key = crypto.randomBytes(8).toString('hex');
    drafts.set(key, { userId: me.id, ev, chatId: msg.chat.id, exp: Date.now() + LOGIN_TTL });
    const draft = { ...ev, author: null, participants: [] };
    await reply(`Забронировать?\n\n${eventLines(draft)}`,
      [[{ text: 'Забронировать', data: `tb:${key}:y`, style: 'success' }, { text: 'Отмена', data: `tb:${key}:n` }]],
      evRich(draft, { head: 'Забронировать?' }));
    return true;
  }
  const res = await bookFromText(me, ev, msg.chat);
  await reply(res.html, res.keyboard, res.rich);
  return true;
}

async function bookFromText(me, ev, chat) {
  me.admin = isAdmin(me.id);
  const r = await db.saveBooking(ev, me.id);
  if (r.conflict) {
    const c = r.conflict, who = c.author?.name || c.createdBy?.name, seen = canSee(me.id, c);
    const again = 'Выберите другое время и отправьте сообщение ещё раз.';
    return {
      html: `⛔ Зал занят: ${seen ? `<b>${esc(c.title)}</b>, ` : ''}${fmtMin(c.start)}–${fmtMin(c.end)}` + (who ? ` (${esc(who)})` : '') +
        `\n\n${again}`,
      rich: RICH.head('⛔ Зал занят') + RICH.table([
        ['Занято', `${tgTime(c.date, c.start, fmtMin(c.start))}–${tgTime(c.date, c.end, fmtMin(c.end))}` + (seen ? ` · ${esc(c.title)}` : '')],
        who && ['Кем', esc(who)],
      ]) + RICH.p(again),
      keyboard: [openRow(c)],
    };
  }
  broadcastEvent(r.event);
  broadcast({ type: 'directory' });
  notifySaved(r.event, r.notify, me);
  // в группу, где забронировали, бот уже ответил — второе сообщение туда не нужно
  if (!isGroupChat(chat)) notifyGroup('created', r.event, me);
  return { ok: true, html: `✅ Забронировано\n\n${eventLines(r.event)}`, rich: bookedRich(r.event), keyboard: textBookedKeyboard(r.event) };
}

const notCreated = (html, toast) => ({ toast, html, rich: RICH.head('Бронь не создана') + RICH.p(html.replace(/^Бронь не создана[.:]\s*/, '')) });
async function textDraftDecide(me, key, yes) {
  const d = drafts.get(key);
  if (!d) return notCreated('Бронь не создана: черновик устарел.', 'Черновик устарел — отправьте сообщение ещё раз');
  if (d.userId !== me.id) return { toast: 'Подтвердить может только тот, кто бронирует', alert: true };
  drafts.delete(key);
  if (!yes) return notCreated('Бронь не создана.', 'Бронь не создана');
  const res = await bookFromText(me, d.ev, { id: d.chatId });
  return { toast: res.ok ? 'Забронировано' : 'Зал занят', ...res };
}

// «Отменить бронь» под ответом бота: сначала переспрашиваем, потом отменяем
async function textCancel(me, id, step) {
  const ev = await db.getBooking(id);
  const gone = { toast: 'Бронь уже отменена', keyboard: [], rich: RICH.head('🚫 Бронь уже отменена') };
  if (!ev || ev.deleted) return gone;
  if (!canEdit(me, ev)) return { toast: 'Отменить бронь могут автор, тот, кто бронировал, и администратор', alert: true };
  if (step === 'n') return { keyboard: textBookedKeyboard(ev), rich: bookedRich(ev) };
  if (step !== 'y') {
    return {
      keyboard: [[{ text: 'Да, отменить', data: `tcy:${id}`, style: 'danger' }, { text: 'Нет', data: `tcn:${id}` }]],
      rich: bookedRich(ev) + RICH.p('<b>Отменить бронь?</b>'),
    };
  }
  const r = await db.cancelBooking(id, me.id, 'отменено в Telegram');
  if (!r) return gone;
  afterCancel(r.event, r.notify, me, '');
  return {
    toast: 'Бронь отменена', html: `🚫 Бронь отменена\n\n${eventLines(r.event)}\n\nОтменил: ${esc(me.name)}`,
    rich: evRich(r.event, { head: '🚫 Бронь отменена', strike: true, footer: `Отменил: ${esc(me.name)}` }),
  };
}

// Вебхук: на https-адресе Telegram сам присылает обновления на <PUBLIC_URL>tg-hook с секретом в заголовке.
// Секрет выводится из токена — не меняется между перезапусками и не хранится отдельно. BOT_WEBHOOK=off — опрос.
const WEBHOOK_PATH = '/tg-hook';
const webhookOn = () => !!WEBAPP_URL && process.env.BOT_WEBHOOK !== 'off';
const webhookSecret = token => crypto.createHmac('sha256', 'confbook-webhook').update(token).digest('hex').slice(0, 64);

function startBot(token) {
  if (bot) bot.stop();
  bot = token ? createBot(token, {
    ...botHandlers, webAppUrl: WEBAPP_URL, appName: process.env.BOT_APP_NAME || '',
    webhook: webhookOn() ? { url: WEBAPP_URL + WEBHOOK_PATH.slice(1), secret: webhookSecret(token) } : null,
    forcePolling: process.env.BOT_WEBHOOK === 'off',
  }) : null;
  if (!bot) return Promise.resolve();
  return bot.start()
    .then(name => console.log(`Telegram: бот @${name} подключён`))
    .catch(e => console.error('Telegram: бот не запустился —', e.message));
}

// ============ Сообщения бота ============
const fmtMin = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
function fmtDay(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const s = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  return s[0].toUpperCase() + s.slice(1);
}
// «до какой даты» у «эта и следующие»: не раньше этой встречи; null — до конца серии, undefined — некорректная
const parseUntil = (v, date) => (v == null ? null : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= date ? v : undefined);
// «20 декабря»
const fmtDate = ymd => new Date(ymd + 'T00:00:00Z').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const WD_DAT = ['', 'понедельникам', 'вторникам', 'средам', 'четвергам', 'пятницам', 'субботам', 'воскресеньям'];
const WD_ABBR = ['', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
// «каждую неделю по средам», «каждые 2 недели по пн и чт», «по будням», «каждый день»
function ruleText(s) {
  if (s.every === 1 && s.days.length === 7) return 'каждый день';
  if (s.every === 1 && s.days.join() === WEEKDAYS.join()) return 'по будням';
  const on = s.days.length === 1 ? WD_DAT[s.days[0]] : s.days.map(d => WD_ABBR[d]).join(', ').replace(/, ([^,]+)$/, ' и $1');
  return `${s.every > 1 ? `каждые ${s.every} ${plural(s.every, 'неделю', 'недели', 'недель')}` : 'каждую неделю'} по ${on}`;
}
const seriesText = s => `Повторяется ${ruleText(s)} до ${fmtDate(s.until)}`;
function plural(n, one, few, many) {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
}
const eventUrl = ev => `${WEBAPP_URL}?event=${encodeURIComponent(ev.id)}`;
// start — параметр для t.me/<бот>?startapp=…: так кнопка в группе открывает Mini App, а не браузер
const startParam = (kind, v) => (/^[\w-]{1,60}$/.test(v) ? `${kind}_${v}` : undefined);
const openRow = ev => (WEBAPP_URL ? [{ text: 'Открыть в календаре', app: eventUrl(ev), start: startParam('e', ev.id) }] : null);
// первая ссылка на созвон (Meet, Zoom, Teams, Телемост, Jitsi) — кнопкой «Подключиться»
function confLink(ev) {
  for (const u of ev.links || []) {
    let h;
    try { h = new URL(u).hostname.replace(/^www\./, ''); } catch { continue; }
    const name = h === 'meet.google.com' ? 'Google Meet' : h === 'zoom.us' || h.endsWith('.zoom.us') ? 'Zoom'
      : h.startsWith('teams.') ? 'Microsoft Teams' : h.startsWith('telemost.yandex') ? 'Яндекс Телемост'
        : h.includes('jitsi') || h === 'meet.jit.si' ? 'Jitsi' : '';
    if (name) return { url: u, name };
  }
  return null;
}
// Google Meet брони — не ссылкой: кнопка открывает Переговорку, та проверяет участника и выдаёт ссылку на созвон
const meetRow = ev => (ev.meet && WEBAPP_URL
  ? [{ text: 'Подключиться · Google Meet', app: `${WEBAPP_URL}?meet=${encodeURIComponent(ev.id)}`, start: startParam('m', ev.id), style: 'primary' }]
  : null);
const joinRow = ev => {
  const c = confLink(ev);
  return meetRow(ev) || (c ? [{ text: `Подключиться · ${c.name}`, url: c.url, style: 'primary' }] : null);
};
// в напоминаниях — и просто первая ссылка, если она не на известный сервис созвонов
const joinAnyRow = ev => joinRow(ev) || (ev.links[0] ? [{ text: 'Подключиться', url: ev.links[0], style: 'primary' }] : null);

// full = false — для тех, кому детали не видны (группа, не участники): только время, автор и участники
function eventLines(ev, full = true) {
  const lines = [full ? `<b>${esc(ev.title)}</b>` : '<b>Занято</b>', `${fmtDay(ev.date)} · ${fmtMin(ev.start)}–${fmtMin(ev.end)}`,
    ev.room ? esc(ev.room.name) : '💻 Онлайн'];
  if (ev.series) lines.splice(2, 0, `🔁 ${seriesText(ev.series)}`);
  const meta = [
    ev.author && `Автор: ${esc(ev.author.name || ev.author.email)}`,
    full && ev.team && `${ev.teams.length > 1 ? 'Команды' : 'Команда'}: ${esc(ev.team)}`,
    ev.participants.length && `Участников: ${ev.participants.length}`,
  ].filter(Boolean);
  if (meta.length) lines.push(meta.join(' · '));
  if (full && ev.links[0]) lines.push(`<a href="${esc(ev.links[0])}">${esc(ev.links[0])}</a>`);
  return lines.join('\n');
}

// ============ Оформленные сообщения (Rich HTML) ============
// Бот пишет оформленными сообщениями: заголовок, тема, детали таблицей, время — <tg-time> (Telegram показывает его
// в часовом поясе читателя), участники и длинное описание — раскрывашкой, кнопки — внутри сообщения (их дописывает
// telegram.js). Обычный html у каждого сообщения — запасной: его бот шлёт, если Telegram оформленное не принял.
const RICH = {
  head: s => `<h3>${s}</h3>`,
  title: (s, strike = false) => `<p><b>${strike ? `<s>${esc(s)}</s>` : esc(s)}</b></p>`,
  p: s => (s ? `<p>${s.replace(/\n/g, '<br/>')}</p>` : ''),
  table: rows => {
    const r = rows.filter(Boolean);
    return r.length ? `<table bordered compact>${r.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table>` : '';
  },
  quote: (s, cite) => `<blockquote>${s.replace(/\n/g, '<br/>')}${cite ? `<cite>${cite}</cite>` : ''}</blockquote>`,
  list: items => (items.length ? `<ul>${items.map(i => `<li>${i}</li>`).join('')}</ul>` : ''),
  footer: s => (s ? `<footer>${s}</footer>` : ''),
};
// Обычное сообщение — оформленным: первый абзац — заголовок, остальные — абзацы (для коротких служебных сообщений)
const richOf = html => {
  const [head, ...rest] = html.trim().split(/\n{2,}/);
  return RICH.head(head.replace(/\n/g, ' ')) + rest.map(RICH.p).join('');
};
// unix-время начала минуты min дня date в часовом поясе залов
function unixAt(date, min) {
  const [y, m, d] = date.split('-').map(Number);
  const wall = Date.UTC(y, m - 1, d) / 1000 + min * 60;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: db.ROOM_TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(wall * 1000)).map(x => [x.type, Number(x.value)]));
  return wall - (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) / 1000 - wall);
}
// Время — нашим текстом по-русски («ср, 18 ноября · 11:30»), без format: с ним Telegram пишет дату сам, на языке
// приложения («Wednesday November 18 11:30 AM»), а «через 5 минут» после начала встречи становится «1 hour ago».
// Тег оставляем: по нажатию Telegram покажет это время в часовом поясе читателя
const tgTime = (date, min, text) => `<tg-time unix="${unixAt(date, min)}">${esc(text)}</tg-time>`;
const whenRich = w => `${tgTime(w.date, w.start, `${fmtDay(w.date)} · ${fmtMin(w.start)}`)}–${tgTime(w.date, w.end, fmtMin(w.end))}`;
const slotStrike = w => `<s>${esc(slotText(w))}</s>`;
// человек — упоминанием, если известен его Telegram
const personRich = (name, tg) => (Number(tg) > 0 ? `<a href="tg://user?id=${Number(tg)}">${esc(name)}</a>` : esc(name));
const MARK = { accepted: '✅', declined: '❌' };
const PEOPLE_MAX = 40;

// Строки таблицы о встрече. full = false — детали скрыты («Занято»): только время, зал, автор и число участников.
// was — прежнее время (перенос), strike — встречи больше нет, people — участники будут списком ниже, без строки с числом
function evRows(ev, { full = true, was = null, strike = false, people = false } = {}) {
  const c = full && confLink(ev);
  return [
    was && ['Было', slotStrike(was)],
    [was ? 'Стало' : 'Когда', strike ? slotStrike(ev) : whenRich(ev)],
    ev.series && !strike && ['Повтор', `🔁 ${esc(ruleText(ev.series))} до ${esc(fmtDate(ev.series.until))}`],
    ['Где', ev.room ? esc(ev.room.name) : '💻 Онлайн'],
    ev.author && ['Автор', full ? personRich(ev.author.name || ev.author.email, ev.author.userId) : esc(ev.author.name || ev.author.email)],
    full && ev.team && [ev.teams.length > 1 ? 'Команды' : 'Команда', esc(ev.team)],
    !strike && (full && ev.meet ? ['Созвон', `Google Meet${ev.meetOpen ? ' · открытый' : ''} — кнопкой «Подключиться»`]
      : c ? ['Созвон', `<a href="${esc(c.url)}">${esc(c.name)}</a>`]
      : full && ev.links[0] && ['Ссылка', `<a href="${esc(ev.links[0])}">${esc(ev.links[0].replace(/^https?:\/\//, '').slice(0, 40))}</a>`]),
    !(people && full) && ev.participants.length && ['Участников', String(ev.participants.length)],
  ];
}
// Участники с ответами — раскрывашкой; viewer — Telegram id читателя: он — «Вы»
function peopleRich(ev, viewer, open = false) {
  const ps = ev.participants;
  if (!ps.length) return '';
  const n = s => ps.filter(p => (MARK[p.status] ? p.status : 'pending') === s).length;
  const counts = [['✅', n('accepted')], ['❌', n('declined')], ['❔', n('pending')]].filter(x => x[1]).map(x => x.join(' ')).join(' · ');
  const items = ps.slice(0, PEOPLE_MAX).map(p => `${MARK[p.status] || '❔'} ` +
    (viewer && Number(p.tg) === Number(viewer) ? 'Вы' : personRich(p.name || p.email, p.tg)) + (ev.author && p.id === ev.author.id ? ' — автор' : ''));
  if (ps.length > PEOPLE_MAX) items.push(`и ещё ${ps.length - PEOPLE_MAX}`);
  return `<details${open ? ' open' : ''}><summary>Участники · ${ps.length} — ${counts}</summary>${RICH.list(items)}</details>`;
}
// Описание: короткое — как есть, длинное — раскрывашкой с началом текста в заголовке
const DESC_SHORT = 280;
function descRich(ev) {
  const text = (ev.description || '').trim();
  if (!text) return '';
  const body = ev.descriptionHtml || RichText.fromText(text);
  if (text.length <= DESC_SHORT) return body;
  return `<details><summary>📝 ${esc(text.replace(/\s+/g, ' ').slice(0, 70).trimEnd())}…</summary>${body}</details>`;
}
// Сообщение о встрече: заголовок, тема, таблица, [участники], [описание], абзацы, подпись
function evRich(ev, { head, full = true, was = null, strike = false, people = false, viewer = 0, open = false, desc = false, rows = [], paras = [], footer = '' }) {
  return RICH.head(head) + RICH.title(full ? ev.title : 'Занято', strike) +
    RICH.table([...evRows(ev, { full, was, strike, people }), ...rows]) +
    (people && full ? peopleRich(ev, viewer, open) : '') + (desc && full ? descRich(ev) : '') +
    paras.filter(Boolean).join('') + RICH.footer(footer);
}

// Сообщение с описанием встречи после деталей: { html, rich }. rich — оформленное (sendRichMessage, Rich HTML),
// html — обычное, если Telegram оформленное не примет: описание в нём без заголовков и списков (пунктами), длинное
// обрезано — у обычного сообщения предел 4096 знаков. Описания нет — только html.
const DESC_MAX = 1500;
const hasDesc = ev => !!(ev.description || '').trim();
const richParas = html => html.trim().split(/\n{2,}/).filter(Boolean).map(p => `<p>${p.replace(/\n/g, '<br/>')}</p>`).join('');
function descMsg(ev, before, after = '') {
  const text = (ev.description || '').trim();
  if (!text) return { html: before + after };
  const legacy = ev.descriptionHtml ? RichText.sanitize(ev.descriptionHtml).legacy : '';
  const plain = legacy && legacy.length <= DESC_MAX * 1.5 ? legacy
    : esc(text.length > DESC_MAX ? text.slice(0, DESC_MAX).trimEnd() + '…' : text);
  return {
    html: `${before}\n\n${plain}${after}`,
    rich: richParas(before) + (ev.descriptionHtml || RichText.fromText(text)) + richParas(after),
  };
}

// Кнопки ответа на приглашение: пока не ответил — «Приду» и «Не приду», ответил — только передумать.
// all — ответ сразу на все встречи серии (в приглашении на повторяющуюся встречу)
function rsvpKeyboard(ev, status = 'pending', all = false) {
  const data = a => (all && ev.series ? `rsvps:${ev.series.id}:${a}` : `rsvp:${ev.id}:${a}`);
  if (data('y').length > 64) return [openRow(ev)];
  const yes = { text: status === 'declined' ? 'Всё-таки приду' : 'Приду', data: data('y'), style: 'success' };
  const no = { text: status === 'accepted' ? 'Всё-таки не приду' : 'Не приду', data: data('n'), style: 'danger' };
  return [status === 'accepted' ? [no] : status === 'declined' ? [yes] : [yes, no], joinRow(ev), openRow(ev)];
}
// Приглашение после ответа — то же сообщение: ответ в заголовке, участники раскрыты.
// n — сколько встреч серии отмечено (ответ сразу на все)
function rsvpRich(ev, viewer, status, n = 0) {
  const head = (status === 'accepted' ? '✅ Вы придёте' : '❌ Вы не придёте') + (n ? ' на повторяющуюся встречу' : ' на встречу');
  return evRich(ev, {
    head, people: true, viewer, open: true,
    footer: (n ? `Ответ — на ${n} ${plural(n, 'встречу', 'встречи', 'встреч')} · ` : '') + 'ответ можно поменять до начала',
  });
}

// ============ Уведомления людям ============
// Всегда — в ленту «Уведомления» в приложении, в Telegram — если человек не выключил сообщения бота
// (force — важное, например смена роли: в Telegram в любом случае). n: { kind, title, event, note } для ленты.
// Возвращает тех, кому сообщение дошло в Telegram. Ошибки не мешают основному действию.
const snap = (ev, full = true) => ({ id: ev.id, title: full ? ev.title : 'Занято', date: ev.date, start: ev.start, end: ev.end });
async function inform(userIds, n, html, { force = false, ...opts } = {}) {
  const ids = [...new Set(userIds.map(Number))].filter(Boolean);
  if (!ids.length) return [];
  let tg = [];
  try {
    const on = await db.addNotifications(ids, n);
    tg = force ? ids : on;
    for (const id of ids) sendTo(id, { type: 'notifications' });
  } catch (e) { console.error('Лента уведомлений:', e.message); }
  if (!bot) return [];
  const sent = await Promise.all(tg.map(id => bot.notify(id, html, opts).then(ok => (ok ? id : 0))));
  return sent.filter(Boolean);
}
const informLater = (...a) => inform(...a).catch(e => console.error('Уведомление:', e.message));

// Новым участникам — приглашение с кнопками ответа, тем, у кого встречу перенесли, — просьба ответить заново.
// all — сохранили сразу несколько встреч серии: одно сообщение, ответ — на все. Ошибки отправки не мешают сохранению.
// Описание встречи — в приглашении тем, кто включил это в своих настройках (в просьбе ответить после переноса — нет).
// was — прежнее время (перенос одной встречи): в сообщении о переносе оно зачёркнуто рядом с новым.
function notifySaved(ev, list, by, all = false, was = null) {
  if (!list.length) return;
  (hasDesc(ev) ? db.showDescUsers(list.map(n => n.tgId)) : Promise.resolve(new Set()))
    .catch(e => { console.error('Описание в приглашениях:', e.message); return new Set(); })
    .then(withDesc => sendSaved(ev, list, by, all, withDesc, was));
}
function sendSaved(ev, list, by, all, withDesc, was) {
  const tail = by ? `\n\nОт: ${esc(by.name)}` : '';
  const many = all && ev.series;
  for (const n of list) {
    const moved = n.kind === 'moved';
    const why = n.team ? `\n\nВы в команде «${esc(n.team)}» — она идёт на эту встречу` : tail;
    const title = moved ? (many ? 'Повторяющуюся встречу перенесли — вы придёте?' : 'Встречу перенесли — вы придёте?')
      : n.author ? (many ? 'Вас указали автором повторяющейся встречи' : 'Вас указали автором встречи')
        : many ? 'Вас пригласили на повторяющуюся встречу' : 'Вас пригласили на встречу';
    const desc = !moved && withDesc.has(Number(n.tgId));
    const m = descMsg(desc ? ev : { ...ev, description: '' }, `${moved ? '🕑' : '📅'} ${title}\n\n${eventLines(ev)}`, why);
    const rich = evRich(ev, {
      head: `${moved ? '🕑' : '📅'} ${title}`, was: moved && !many ? was : null, people: true, viewer: n.tgId, desc,
      footer: n.team ? `Вы в команде «${esc(n.team)}» — она идёт на эту встречу`
        : by ? `${moved ? 'Перенёс' : n.author ? 'Указал' : 'Пригласил'}: ${personRich(by.name, by.id)}` : '',
    });
    informLater([n.tgId], { kind: moved ? 'moved' : 'invited', title, event: snap(ev),
      note: n.team ? `Вы в команде «${n.team}»` : by ? `От: ${by.name}` : '' },
      m.html, { keyboard: n.rsvp ? rsvpKeyboard(ev, 'pending', many) : [joinRow(ev), openRow(ev)], rich });
  }
}

// ============ Пауза перед сообщением о сохранении ============
// Бронь часто правят несколько раз подряд: перетащили, потом растянули. Пишем не сразу, а через NOTIFY_DELAY_MS
// после последней правки — одним сообщением с итоговым временем: подвинутая новая встреча — одна «Новая встреча»;
// вернули на прежнее время — о переносе молчим, а участникам возвращаем прежние ответы; новую отменили до сообщения — молчим.
// Пауза живёт в памяти: если сервер перезапустить в эти секунды, сообщение не уйдёт.
const NOTIFY_DELAY = Number(process.env.NOTIFY_DELAY_MS ?? 30000);
const pendingSaves = new Map(); // id брони (у «этой и следующих» — первой из них) → накопленное за паузу
const RANK = { invited: 1, moved: 2, created: 3 };
// kind — что писать в группы (created | moved | invited | null), notify и mention — как у notifySaved и notifyGroup
function notifyLater(id, { old, kind, notify, mention, by, all = false }) {
  const q = pendingSaves.get(id) || {
    kind: null, notify: new Map(), mention: new Map(), all: false,
    was: old && { date: old.date, start: old.start, end: old.end, room: old.room?.id ?? null, status: old.participants.map(p => [p.id, p.status]) },
  };
  clearTimeout(q.timer);
  if (kind && RANK[kind] > (RANK[q.kind] || 0)) q.kind = kind;
  for (const n of notify) {
    const p = q.notify.get(n.tgId);
    // приглашение ещё не ушло — после переноса это то же приглашение, только с новым временем
    q.notify.set(n.tgId, p?.kind === 'invite' ? { ...p, rsvp: p.rsvp || n.rsvp } : n);
  }
  for (const m of mention) q.mention.set(`${m.email}|${m.tgId}`, m);
  q.by = by;
  q.all ||= all;
  q.timer = setTimeout(() => flushSave(id).catch(e => console.error('Сообщение о сохранении:', e.message)), NOTIFY_DELAY);
  pendingSaves.set(id, q);
}
async function flushSave(id) {
  const q = pendingSaves.get(id);
  pendingSaves.delete(id);
  let ev = q && await db.getBooking(id);
  if (!ev || ev.deleted) return;
  let kind = q.kind, list = [...q.notify.values()];
  const w = q.was;
  if (kind === 'moved' && !q.all && w && ev.date === w.date && ev.start === w.start && ev.end === w.end && (ev.room?.id ?? null) === w.room) {
    if (await db.restoreRsvp(id, w.status)) broadcastEvent(ev = await db.getBooking(id));
    kind = q.mention.size ? 'invited' : null;
    list = list.filter(n => n.kind !== 'moved');
  }
  // кого за паузу убрали из встречи — не пишем; кто уже ответил в приложении — не переспрашиваем
  const status = new Map(ev.participants.filter(p => p.tg).map(p => [Number(p.tg), p.status]));
  list = list.filter(n => (n.kind === 'moved' ? status.get(n.tgId) === 'pending'
    : status.has(n.tgId) || (n.author && ev.author?.userId === n.tgId)));
  const was = !q.all && w && (w.date !== ev.date || w.start !== ev.start || w.end !== ev.end) ? w : null;
  notifySaved(ev, list, q.by, q.all, was);
  if (kind) notifyGroup(kind, ev, q.by, '', [...q.mention.values()], was);
}
// Бронь отменили: накопленное о ней больше не отправляем
function dropPending(id) {
  const q = pendingSaves.get(id);
  if (q) { clearTimeout(q.timer); pendingSaves.delete(id); }
  return q;
}

function notifyCancelled(ev, ids, by, reason) {
  const html = `🚫 Встречу отменили\n\n${eventLines(ev)}` +
    (reason ? `\n\nПричина: ${esc(reason)}` : '') + (by ? `\nОтменил: ${esc(by.name)}` : '');
  informLater(ids, {
    kind: 'cancelled', title: 'Встречу отменили', event: snap(ev),
    note: [reason && `Причина: ${reason}`, by && `Отменил: ${by.name}`].filter(Boolean).join(' · '),
  }, html, {
    rich: evRich(ev, { head: '🚫 Встречу отменили', strike: true, rows: [reason && ['Причина', esc(reason)]],
      footer: by ? `Отменил: ${personRich(by.name, by.id)}` : '' }),
  });
}

// Упоминание в группе того, кто ещё не запускал бота: по @username, иначе ссылкой на Telegram id
const mentionHtml = p => (p.email.startsWith('@') ? esc(p.email) : `<a href="tg://user?id=${p.tgId}">${esc(p.name || 'участник')}</a>`);
const START_BOT = 'Чтобы отвечать «Приду / Не приду» и получать приглашения лично, откройте бота и нажмите «Запустить».';

// Уведомление в группу (и тему), если администратор её указал, — о бронях залов. kind: created | moved | cancelled | invited;
// mention — позванные, кто ещё не запускал бота: их бот упоминает, даже если уведомления в группу выключены.
// У команд брони может быть своя группа: туда — о новой, перенесённой и отменённой встрече, и залов, и онлайн-созвонов
// (вдобавок к общей группе);
// в одну и ту же группу и тему одно сообщение уходит один раз
function notifyGroup(kind, ev, by, reason, mention = [], was = null) {
  if (!bot) return;
  const who = mention.map(mentionHtml).join(', ');
  const head = { created: '📅 Новая встреча', moved: '🕑 Встречу перенесли', cancelled: '🚫 Встречу отменили' }[kind];
  // в общей группе детали брони скрыты («Занято»), в группе команды — с темой и ссылкой: это встреча этой команды
  const tail = (reason ? `\n\nПричина: ${esc(reason)}` : '') + (by ? `\n${kind === 'cancelled' ? 'Отменил' : 'Забронировал'}: ${esc(by.name)}` : '') +
    (who ? `\n\n👋 ${who} — вас позвали на эту встречу. ${START_BOT}` : '');
  // описание — только в сообщении о новой встрече в группу команды, если команда его показывает
  const fullMsg = (detail = false, desc = false) => ({
    ...descMsg(desc ? ev : { ...ev, description: '' }, `${head}\n\n${eventLines(ev, detail)}`, tail),
    rich: evRich(ev, {
      head, full: detail, was: kind === 'moved' ? was : null, strike: kind === 'cancelled', desc,
      rows: [reason && ['Причина', esc(reason)]],
      paras: [who && RICH.quote(`👋 ${who} — вас позвали на эту встречу. ${START_BOT}`)],
      footer: by ? `${{ cancelled: 'Отменил', moved: 'Перенёс' }[kind] || 'Забронировал'}: ${esc(by.name)}` : '',
    }),
  });
  // team — группа команды: встреча её, участники — её состав, поэтому там отвечают прямо из сообщения.
  // В общей группе детали скрыты («Занято») — кнопок ответа нет, участники отвечают в личном приглашении
  const keyboardFor = team => [
    team && kind !== 'cancelled' && groupRsvpRow(ev),
    // позванным — сразу кнопка на созвон
    kind !== 'cancelled' && who && joinRow(ev),
    kind !== 'cancelled' && openRow(ev),
    who && bot.username && [{ text: 'Открыть бота', url: `https://t.me/${bot.username}` }],
  ].filter(Boolean);
  const sent = new Set();
  const post = (chatId, topicId, html, rich, team = false) => {
    const key = `${String(chatId).toLowerCase()}|${Number(topicId) || ''}`;
    if (sent.has(key)) return;
    sent.add(key);
    const keyboard = keyboardFor(team);
    bot.notify(chatId, html, { threadId: Number(topicId) || undefined, keyboard: keyboard.length ? keyboard : undefined, rich });
  };
  // онлайн-созвон видят только его участники — в общую группу о нём не пишем, в группу команды — пишем: это встреча команды
  if (settings.group_chat_id && ev.room) {
    const full = settings.group_notify === '1' && kind !== 'invited';
    if (full) { const m = fullMsg(); post(settings.group_chat_id, settings.group_topic_id, m.html, m.rich); }
    else if (mention.length) {
      post(settings.group_chat_id, settings.group_topic_id,
        `👋 ${who}, вас позвали на встречу\n\n${eventLines(ev, false)}` + (by ? `\nПозвал: ${esc(by.name)}` : '') + `\n\n${START_BOT}`,
        RICH.head('👋 Вас позвали на встречу') + RICH.p(who) + RICH.table(evRows(ev, { full: false })) + RICH.quote(START_BOT) +
        RICH.footer(by ? `Позвал: ${esc(by.name)}` : ''));
    }
  }
  if (kind === 'invited' || !ev.teams?.length) return;
  db.teamChats(ev.teams.map(t => t.id))
    .then(list => {
      for (const t of list) {
        const m = fullMsg(true, kind === 'created' && t.desc);
        post(t.chatId, t.topicId, m.html, m.rich, true);
      }
    })
    .catch(e => console.error('Группы команд:', e.message));
}

const slotText = q => `${fmtDay(q.date)} · ${fmtMin(q.start)}–${fmtMin(q.end)}`;
// Просьба отменить или перенести бронь (kind: cancel | move); у переноса может быть предложенное время
function requestText(req, ev) {
  const move = req.kind === 'move';
  return `${move ? '🕑 Просят перенести бронь' : '🙏 Просят отменить бронь'}\n\n${eventLines(ev)}\n\nПросит: <b>${esc(req.byName)}</b>` +
    (move && req.date ? `\nПредлагает: ${slotText(req)}` : '') + `\nПричина: ${esc(req.reason)}`;
}
// То же оформленным: что просят, причина — цитатой за подписью просившего; done — итог после решения
// (просьба перенести, которую оставили, — предложенное время зачёркнуто; отменённая бронь — зачёркнута)
function requestRich(req, ev, done = '', { kept = false, cancelled = false } = {}) {
  const move = req.kind === 'move';
  const head = done ? (move ? '🕑 Просили перенести бронь' : '🙏 Просили отменить бронь')
    : move ? '🕑 Просят перенести бронь' : '🙏 Просят отменить бронь';
  return evRich(ev, {
    head, strike: cancelled,
    rows: [move && req.date && [kept ? 'Предлагали' : 'Предлагают', kept ? slotStrike(req) : `<b>${whenRich(req)}</b>`]],
    paras: [RICH.quote(esc(req.reason), `— ${personRich(req.byName, req.by)}`), done && RICH.p(`<b>${done}</b>`)],
  });
}
// «Отменить бронь» или «Перенести на …» (если предложили время), «Оставить» и «Открыть в календаре»
function requestKeyboard(req, ev) {
  const yes = req.kind !== 'move' ? 'Отменить бронь'
    : req.date && `Перенести на ${req.date === ev.date ? '' : fmtDate(req.date) + ', '}${fmtMin(req.start)}`;
  return [[yes && { text: yes, data: `cr:${req.id}:a`, style: req.kind !== 'move' ? 'danger' : 'primary' },
    { text: 'Оставить', data: `cr:${req.id}:r` }].filter(Boolean), openRow(ev)]
    .filter(Boolean);
}

// Бронь перенесли — просьбы перенести её выполнены: просившим пишем новое время, а прежнее, если оно ещё впереди
// и теперь свободно, предлагаем занять
function movedOnRequest(done, events, by) {
  const now = localNow();
  for (const q of done) {
    const ev = events.find(e => e.id === q.bookingId);
    if (!ev) continue;
    const full = canSee(q.by, ev), w = q.was;
    const overlap = w.date === ev.date && w.start < ev.end && ev.start < w.end && w.room === (ev.room?.id ?? null);
    // прежнее время онлайн-созвона зал не занимало — предлагать нечего
    const free = !!w.room && !overlap && (w.date > now.date || (w.date === now.date && w.start > now.min));
    informLater([q.by], {
      kind: 'request-done', title: 'Бронь перенесли по вашей просьбе', event: snap(ev, full),
      note: `Было: ${slotText(w)}${by ? ` · Решение: ${by.name}` : ''}`,
    }, `✅ Бронь перенесли по вашей просьбе\n\n${eventLines(ev, full)}\n\nБыло: ${slotText(w)}` +
      (by ? `\nРешение: ${esc(by.name)}` : '') + (free ? '\nПрежнее время теперь свободно.' : ''),
    {
      keyboard: free && WEBAPP_URL ? [[{ text: 'Забронировать прежнее время', app: bookUrl(w), style: 'primary' }]] : undefined,
      rich: evRich(ev, { head: '✅ Бронь перенесли по вашей просьбе', full, was: w, paras: [free && RICH.p('Прежнее время теперь свободно.')],
        footer: by ? `Решение: ${personRich(by.name, by.id)}` : '' }),
    });
  }
}
// тем, кто просил перенести, хватает сообщения о просьбе — обычное «перенесли» им не шлём
const exceptAsked = (notify, done) => notify.filter(x => !done.some(q => q.by === x.tgId));

// Отменённую бронь убираем у всех и сообщаем участникам и группе; more — остальные отменённые встречи серии,
// о них отдельно не пишем
function afterCancel(ev, notify, by, reason, more = []) {
  for (const e of [ev, ...more]) broadcast({ type: 'delete', id: e.id });
  // о сохранении ещё не написали: новую встречу никто не видел — молчим; приглашённым за паузу об отмене не пишем
  const q = dropPending(ev.id);
  more.forEach(e => dropPending(e.id));
  if (q?.kind !== 'created') {
    notifyCancelled(ev, q ? notify.filter(id => q.notify.get(Number(id))?.kind !== 'invite') : notify, by, reason);
    notifyGroup('cancelled', ev, by, reason);
  }
  freedLater();
}

// ============ «Сообщить, если освободится» ============
// После отмены или переноса брони: чьё ожидаемое время теперь целиком свободно — тому пишем (один раз)
// с кнопкой, открывающей новую бронь на это время
// w.room — зал или его id
const bookUrl = w => `${WEBAPP_URL}?book=${w.date}_${w.start}_${w.end}${w.room ? '_' + (w.room.id ?? w.room) : ''}`;
async function notifyFreed() {
  for (const w of await db.takeFreedWatches()) {
    sendTo(w.userId, { type: 'watches' });
    informLater([w.userId], {
      kind: 'freed', title: 'Зал освободился', event: { id: '', title: w.room.name, date: w.date, start: w.start, end: w.end, room: w.room },
      note: 'Вы просили сообщить. Время пока свободно — успейте забронировать',
    }, `🟢 Зал освободился\n\n<b>${esc(w.room.name)}</b>\n${fmtDay(w.date)} · ${fmtMin(w.start)}–${fmtMin(w.end)}\n\n` +
      'Вы просили сообщить. Время пока свободно — успейте забронировать.',
    {
      keyboard: WEBAPP_URL ? [[{ text: 'Забронировать', app: bookUrl(w), style: 'primary' }]] : undefined,
      rich: RICH.head('🟢 Зал освободился') + RICH.title(w.room.name) + RICH.table([['Когда', whenRich(w)]]) +
        RICH.p('Вы просили сообщить. Время пока свободно — успейте забронировать.'),
    });
  }
}
const freedLater = () => notifyFreed().catch(e => console.error('Ожидания:', e.message));

// Решение по просьбе отменить или перенести — из приложения или кнопкой в боте. Возвращает { error } или { event }.
// approve у просьбы перенести — перенести на предложенное время.
async function decideRequest(me, id, approve) {
  const req = await db.getCancelRequest(id);
  if (!req) return { status: 404, error: 'Просьба не найдена' };
  const ev = await db.getBooking(req.bookingId);
  if (!canEdit(me, ev)) return { status: 403, error: 'Решать могут автор брони, тот, кто бронировал, и администратор' };
  if (req.by === me.id) return { status: 403, error: 'По своей просьбе решает владелец брони' };
  const move = req.kind === 'move';
  if (approve && move && req.status === 'pending') {
    if (!req.date) return { status: 400, error: 'Время не предложено — перенесите бронь сами', req, event: ev };
    const now = localNow();
    if (req.date < now.date || (req.date === now.date && req.start <= now.min)) {
      return { status: 400, error: 'Предложенное время уже прошло — перенесите бронь сами', req, event: ev };
    }
  }
  const r = await db.decideCancelRequest(id, me.id, approve);
  if (!r || r.stale) return { status: 409, error: 'По этой просьбе уже решили', stale: true, req, event: ev };
  if (r.conflict) {
    return { status: 409, error: `Предложенное время уже занято: ${fmtMin(r.conflict.start)}–${fmtMin(r.conflict.end)}`, req, event: ev };
  }
  const full = canSee(req.by, r.event);
  if (approve && move) {
    const sv = r.saved;
    broadcastEvent(sv.event);
    broadcast({ type: 'directory' });
    notifyLater(sv.event.id, { old: ev, kind: 'moved', notify: exceptAsked(sv.notify, sv.moveDone), mention: sv.mention, by: me });
    freedLater();
    movedOnRequest(sv.moveDone, [sv.event], me);
  } else if (approve) {
    afterCancel(r.event, r.notify, me, `по просьбе ${req.byName}: ${req.reason}`);
    informLater([req.by], { kind: 'request-done', title: 'Бронь отменили по вашей просьбе', event: snap(r.event, full), note: `Решение: ${me.name}` },
      `✅ Бронь отменили по вашей просьбе\n\n${eventLines(r.event, full)}\n\nРешение: ${esc(me.name)}`,
      { rich: evRich(r.event, { head: '✅ Бронь отменили по вашей просьбе', full, strike: true, footer: `Решение: ${personRich(me.name, me.id)}` }) });
  } else {
    broadcastEvent(r.event);
    const head = move ? 'Бронь оставили на прежнем времени' : 'Бронь оставили';
    informLater([req.by], {
      kind: 'request-done', title: head, event: snap(r.event, full), note: `Ваша просьба: ${req.reason} · Решение: ${me.name}`,
    }, `${head}\n\n${eventLines(r.event, full)}\n\nВаша просьба: ${esc(req.reason)}\nРешение: ${esc(me.name)}`, {
      rich: evRich(r.event, {
        head, full, rows: [move && req.date && ['Предлагали', slotStrike(req)]],
        paras: [RICH.quote(esc(req.reason), '— ваша просьба')], footer: `Решение: ${personRich(me.name, me.id)}`,
      }),
    });
  }
  return { req, event: r.event };
}

async function botDecide(me, id, approve) {
  const r = await decideRequest(me, id, approve);
  if (!r.req) return { toast: r.error, alert: true };
  // занято или время прошло — сообщение с кнопками остаётся, можно оставить бронь или перенести её в приложении
  if (r.error && !r.stale) return { toast: r.error, alert: true };
  const text = requestText(r.req, r.event);
  if (r.error) {
    return { toast: r.error, html: text + '\n\nПо просьбе уже решили.', rich: requestRich(r.req, r.event, 'По просьбе уже решили'),
      keyboard: [openRow(r.event)].filter(Boolean) };
  }
  const move = r.req.kind === 'move';
  const done = approve ? (move ? '✅ Вы перенесли бронь' : '✅ Вы отменили бронь') : move ? 'Вы оставили бронь на прежнем времени' : 'Вы оставили бронь';
  return {
    toast: approve ? (move ? 'Бронь перенесена' : 'Бронь отменена') : 'Бронь оставлена',
    html: text + (approve ? (move ? '\n\n✅ Вы перенесли бронь.' : '\n\n✅ Вы отменили бронь.') : '\n\nВы оставили бронь.'),
    rich: requestRich(r.req, r.event, done, { kept: !approve, cancelled: approve && !move }),
    keyboard: approve && !move ? undefined : [openRow(r.event)].filter(Boolean),
  };
}

// Напоминания перед встречей: раз в минуту берём тех, кому пора, — каждый выбирает в меню, за сколько минут
async function sendReminders() {
  if (!bot?.id) return;
  const due = await db.takeDueReminders();
  const events = new Map();
  for (const r of due) {
    if (!events.has(r.bookingId)) events.set(r.bookingId, await db.getBooking(r.bookingId));
    const ev = events.get(r.bookingId), full = canSee(r.userId, ev);
    const me = ev.participants.find(p => Number(p.tg) === Number(r.userId));
    const pending = me && (me.status || 'pending') === 'pending';
    bot.notify(r.userId, `⏰ Через ${r.leftMin} мин начнётся встреча\n\n${eventLines(ev, full)}`, {
      keyboard: pending ? rsvpKeyboard(ev) : [full && joinAnyRow(ev), openRow(ev)],
      rich: evRich(ev, {
        head: `⏰ Встреча ${tgTime(ev.date, ev.start, `через ${r.leftMin} мин`)}`, full,
        rows: [me && ['Ваш ответ', { accepted: '✅ Приду', declined: '❌ Не приду' }[me.status] || '❔ Ещё не ответили']],
        footer: `Напоминаю за ${r.leftMin} мин — поменять можно в меню профиля`,
      }),
    });
  }
}
// и в группы команд встречи — у команды в настройках группы «Напоминать в группе за …»
async function sendTeamReminders() {
  if (!bot?.id) return;
  const events = new Map();
  for (const r of await db.takeDueTeamReminders()) {
    if (!events.has(r.bookingId)) events.set(r.bookingId, await db.getBooking(r.bookingId));
    const ev = events.get(r.bookingId);
    if (!ev || ev.deleted) continue;
    bot.notify(r.chatId, `⏰ Через ${r.leftMin} мин начнётся встреча\n\n${eventLines(ev)}`, {
      threadId: Number(r.topicId) || undefined,
      keyboard: [groupRsvpRow(ev), joinAnyRow(ev), openRow(ev)].filter(Boolean),
      rich: evRich(ev, { head: `⏰ Встреча ${tgTime(ev.date, ev.start, `через ${r.leftMin} мин`)}`, people: true }),
    });
  }
}
setInterval(() => {
  sendReminders().catch(e => console.error('Напоминания:', e.message));
  sendTeamReminders().catch(e => console.error('Напоминания в группы команд:', e.message));
}, 60000).unref();

// Тот же ответ ещё раз (нажали кнопку повторно) — ничего не делаем: ни рассылки, ни сообщения автору
async function rsvp(me, bookingId, answer) {
  const r = await db.setRsvp(bookingId, me.id, answer);
  if (!r) return null;
  const ev = r.event;
  if (!r.changed) return ev;
  broadcastEvent(ev);
  if (answer === 'declined') {
    informLater(ownersOf(ev).filter(id => id !== me.id), { kind: 'declined', title: `${me.name} не придёт на встречу`, event: snap(ev) },
      `❌ <b>${esc(me.name)}</b> не придёт на встречу\n\n${eventLines(ev)}`, {
        keyboard: [openRow(ev)],
        rich: evRich(ev, { head: `❌ ${personRich(me.name, me.id)} не придёт`, rows: [['Ответы', answersText(ev)]] }),
      });
  }
  return ev;
}
// «✅ 3 · ❌ 1 · ❔ 2»
const answersText = ev => [['✅', 'accepted'], ['❌', 'declined'], ['❔', 'pending']]
  .map(([m, s]) => [m, ev.participants.filter(p => (MARK[p.status] ? p.status : 'pending') === s).length])
  .filter(x => x[1]).map(x => x.join(' ')).join(' · ') || '—';
// оформленное сообщение, у которого кнопок больше нет: встреча недоступна
const goneRich = text => RICH.head('Встреча недоступна') + RICH.p(text);

async function botRsvp(me, bookingId, answer) {
  const ev = await rsvp(me, bookingId, answer);
  const gone = 'Вы больше не участник этой встречи или её отменили';
  if (!ev) return { toast: gone, alert: true, keyboard: [], rich: goneRich(gone) };
  return {
    toast: answer === 'accepted' ? 'Отметили: придёте' : 'Отметили: не придёте',
    keyboard: rsvpKeyboard(ev, answer), rich: rsvpRich(ev, me.id, answer),
  };
}

// Ответ на приглашение на повторяющуюся встречу — сразу на все её встречи, которые ещё впереди
async function botSeriesRsvp(me, seriesId, answer) {
  const { events: evs, changed } = await db.setSeriesRsvp(seriesId, me.id, answer);
  const gone = 'Вы больше не участник этих встреч или их отменили';
  if (!evs.length) return { toast: gone, alert: true, keyboard: [], rich: goneRich(gone) };
  const ev = evs[0], n = `${evs.length} ${plural(evs.length, 'встреча', 'встречи', 'встреч')}`;
  if (changed) evs.forEach(e => broadcastEvent(e));
  if (changed && answer === 'declined') {
    const k = `${changed} ${plural(changed, 'встреча', 'встречи', 'встреч')}`;
    informLater(ownersOf(ev).filter(id => id !== me.id), { kind: 'declined', title: `${me.name} не придёт на повторяющуюся встречу`, event: snap(ev), note: k },
      `❌ <b>${esc(me.name)}</b> не придёт на повторяющуюся встречу (${k})\n\n${eventLines(ev)}`, {
        keyboard: [openRow(ev)],
        rich: evRich(ev, { head: `❌ ${personRich(me.name, me.id)} не придёт на повторяющуюся встречу`, rows: [['Пропустит', k]] }),
      });
  }
  return {
    toast: `${answer === 'accepted' ? 'Отметили: придёте' : 'Отметили: не придёте'} — ${n}`,
    keyboard: rsvpKeyboard(ev, answer, true), rich: rsvpRich(ev, me.id, answer, evs.length),
  };
}

// «Приду» / «Не приду» под сообщением о встрече в группе команды: отвечает тот, кто нажал, — ответ сохраняется,
// ему всплывашка, сообщение в группе не меняется (оно одно на всех). Не участнику — что его нет в списке.
const groupRsvpRow = ev => (ev.participants.length && `gr:${ev.id}:y`.length <= 64
  ? [{ text: 'Приду', data: `gr:${ev.id}:y`, style: 'success' }, { text: 'Не приду', data: `gr:${ev.id}:n`, style: 'danger' }] : null);
async function botGroupRsvp(me, id, answer) {
  const ev = await rsvp(me, id, answer);
  if (ev) return { toast: answer === 'accepted' ? '✅ Отметили: вы придёте' : '❌ Отметили: вы не придёте' };
  const cur = await db.getBooking(id);
  if (!cur || cur.deleted) return { toast: 'Встречу отменили', alert: true };
  return { toast: 'Вас нет среди участников этой встречи — позвать вас может её автор', alert: true };
}
// «Мой ответ» — кнопка прежних сообщений в группе: показываем ответ всплывашкой
async function botMyAnswer(me, id) {
  const ev = await db.getBooking(id);
  if (!ev || ev.deleted) return { toast: 'Встречу отменили', alert: true };
  const p = ev.participants.find(x => Number(x.tg) === me.id);
  if (!p) return { toast: 'Вас нет среди участников этой встречи — позвать вас может её автор', alert: true };
  const status = MARK[p.status] ? p.status : 'pending';
  return { toast: { pending: '❔ Вы ещё не ответили', accepted: '✅ Вы придёте', declined: '❌ Вы не придёте' }[status] +
    ' — ответить можно в личке с ботом или в календаре', alert: true };
}

// ============ Модерация ============
function moderationText(u) {
  return `👤 Новый пользователь\n\n<b>${esc(u.name)}</b>` + (u.username ? ` · @${esc(u.username)}` : '') +
    `\nid: <code>${u.id}</code>\n\nДоступ у него уже есть. Подтвердите или заблокируйте — при блокировке все его будущие брони отменятся.`;
}
// то же оформленным; done — итог (подтвердили, заблокировали) вместо вопроса
function moderationRich(u, done = '') {
  return RICH.head('👤 Новый пользователь') + RICH.table([
    ['Имя', personRich(u.name, u.id)],
    ['Telegram', (u.username ? `@${esc(u.username)} · ` : '') + `<code>${u.id}</code>`],
  ]) + (done ? RICH.p(`<b>${done}</b>`)
    : RICH.p('Доступ у него уже есть. Подтвердите или заблокируйте — при блокировке все его будущие брони отменятся.'));
}
const adminRow = () => (WEBAPP_URL ? [{ text: 'Все пользователи', app: `${WEBAPP_URL}?admin=users` }] : null);
const moderationKeyboard = u => [[
  { text: 'Подтвердить', data: `mod:${u.id}:ok`, style: 'success' },
  { text: 'Заблокировать', data: `mod:${u.id}:block`, style: 'danger' },
], adminRow()];

async function moderate(userId) {
  if (!bot) return;
  const u = await db.getUser(userId);
  for (const id of allAdmins()) bot.notify(id, moderationText(u), { keyboard: moderationKeyboard(u), rich: moderationRich(u) });
}

async function botModerate(me, userId, action) {
  if (!me.admin) return { toast: 'Только для администратора', alert: true };
  const u = await db.getUser(userId);
  if (!u) return { toast: 'Пользователь не найден', alert: true };
  const text = moderationText(u);
  const decided = x => ({ html: text + statusLine(x), rich: moderationRich(x, statusLine(x).trim().replace(/\.$/, '')) });
  if (action === 'keep') {
    pendingBlock.delete(me.id);
    return u.status === 'pending' ? { html: text, rich: moderationRich(u), keyboard: moderationKeyboard(u) } : { ...decided(u), keyboard: [adminRow()] };
  }
  if (u.status !== 'pending' && action === 'ok') return { toast: 'Уже решено', ...decided(u), keyboard: [adminRow()] };
  if (action === 'ok') {
    await db.setUserStatus(u.id, 'approved', me.id);
    broadcast({ type: 'users' });
    return { toast: 'Подтверждён', html: text + '\n\n✅ Подтверждён.', rich: moderationRich(u, `✅ Подтвердил: ${esc(me.name)}`), keyboard: [adminRow()] };
  }
  if (u.status === 'blocked') return { toast: 'Уже заблокирован', ...decided(u), keyboard: [adminRow()] };
  if (realAdmin(u.id)) return { toast: 'Администратора заблокировать нельзя', alert: true };
  pendingBlock.set(me.id, { userId: u.id, exp: Date.now() + LOGIN_TTL });
  const ask = `Чтобы заблокировать, отправьте сюда <code>${esc(blockWord(u))}</code>.`;
  return {
    html: text + `\n\n${ask}`,
    rich: moderationRich(u) + RICH.quote(ask),
    keyboard: [[{ text: 'Не блокировать', data: `mod:${u.id}:keep` }]],
  };
}
const statusLine = u => ({ approved: '\n\n✅ Подтверждён.', blocked: '\n\n⛔ Заблокирован.' }[u.status] || '');

// Блокировка: сессии отзываются, открытые вкладки закрываются, будущие брони отменяются. Возвращает число отменённых броней.
// by = null, opts.byGroup — заблокировала проверка группы.
async function doBlock(userId, by, opts = {}) {
  const reason = opts.reason || 'пользователь заблокирован';
  const cancelled = await db.blockUser(userId, by, { ...opts, reason });
  if (!cancelled) return 0;
  const admin = by ? await db.getUser(by) : null;
  for (const c of cancelled) afterCancel(c.event, c.notify, admin, reason);
  kick(userId, opts.byGroup ? opts.text || LEFT_GROUP_TEXT : undefined);
  broadcast({ type: 'users' });
  return cancelled.length;
}

// Удаление насовсем: брони отменяются, как при блокировке, открытые вкладки закрываются, пользователь стирается.
// Зайдёт снова — появится новым пользователем (при модерации — на проверке). Возвращает число отменённых броней.
const DELETED_TEXT = 'Ваш пользователь в Переговорке удалён администратором.';
async function doDelete(userId, admin) {
  const reason = 'пользователь удалён';
  const cancelled = await db.deleteUser(userId, admin.id, reason);
  if (!cancelled) return 0;
  for (const c of cancelled) afterCancel(c.event, c.notify, admin, reason);
  kick(userId, DELETED_TEXT);
  members.delete(userId);
  broadcast({ type: 'users' });
  broadcast({ type: 'directory' });
  return cancelled.length;
}

// ============ Проверка участников группы ============
// Если администратор включил: с заданной периодичностью (по умолчанию раз в 30 минут) всех подтверждённых
// и ждущих проверки сверяем с группой. Кого нет — блокируем с отменой будущих броней, вернувшихся — разблокируем:
// подтверждённый снова подтверждён, ждавший проверки снова ждёт её (при доступе по группе — подтверждён). Администраторов не трогаем.
// Telegram не отдаёт ботам список участников, поэтому спрашиваем про каждого по очереди.
// Итог последней проверки лежит в настройках: перезапуск сервера расписание не сбивает.
// Каждая проверка пишется в журнал (group_checks) — администратор смотрит его в админке.
const SWEEP_STEPS = [10, 15, 30, 60, 120, 360, 720, 1440]; // минуты, из чего выбирает администратор
const sweepEvery = () => (SWEEP_STEPS.includes(Number(settings.group_sweep_every)) ? Number(settings.group_sweep_every) : 30);
const LEFT_GROUP = 'вышел из рабочей группы';
// «Бот не видит группу» чаще всего — сбой связи с Telegram на одной проверке: сообщаем, только когда неудач подряд столько
const BLIND_NOTIFY_AFTER = 3;
const sweepOn = () => settings.group_sweep === '1' && !!settings.group_chat_id && !!bot;
const lastSweep = () => { try { return JSON.parse(settings.group_sweep_last || 'null'); } catch { return null; } };
let sweeping = null;

// Запускает проверку, если пора, или сразу (force — администратор by нажал «Сверить»).
// Идущую вторую не запускает — возвращает её же.
function sweepGroup(force = false, by = null) {
  if (!sweeping && sweepOn() && (force || Date.now() - (lastSweep()?.at || 0) >= sweepEvery() * 60000)) {
    sweeping = runSweep(force, by).finally(() => { sweeping = null; });
  }
  return sweeping || Promise.resolve(lastSweep());
}

async function runSweep(manual, by) {
  const res = { at: Date.now(), checked: 0, blocked: [], unblocked: [], skipped: [], cancelled: 0, failed: 0, error: '',
    blind: 0, people: { checked: 0, added: [], removed: [] } };
  const results = [];
  const before = lastSweep();
  const st = await botGroupStatus();
  if (!['creator', 'administrator', 'member', 'restricted'].includes(st)) {
    res.error = 'Бот не видит группу — никого не проверил';
    res.blind = (before?.blind || 0) + 1; // сколько проверок подряд бот не видит группу
  } else {
    const gone = [], marks = []; // marks — кому поменять отметку «участник группы» в справочнике
    let active = 0;
    const pause = () => new Promise(r => setTimeout(r, 50)); // не упираемся в лимиты Telegram
    for (const u of await db.listGroupCheck()) {
      const ok = await groupMember(u.id);
      results.push({ id: u.id, name: u.name, ok });
      await pause();
      if (ok === null) { res.failed++; continue; }
      res.checked++;
      if (u.personId && ok !== u.inGroup) marks.push({ id: u.personId, name: u.name, ok });
      if (u.status === 'approved') active++;
      if (ok && u.status === 'blocked') { if (await reopenAccess(u.id)) res.unblocked.push(u.name); }
      else if (!ok && u.status !== 'blocked') (realAdmin(u.id) ? res.skipped : gone).push(u);
    }
    // справочник: кто не входил в Переговорку, но его Telegram id известен — вступал в группу или был удалён
    for (const p of await db.listPeopleCheck()) {
      const ok = await groupMember(p.tgId);
      results.push({ id: p.tgId, name: p.name, ok, person: true });
      await pause();
      if (ok === null) { res.failed++; continue; }
      res.people.checked++;
      if (ok !== p.inGroup) marks.push({ id: p.id, name: p.name, ok });
    }
    res.skipped = res.skipped.map(u => u.name);
    // половины подтверждённых нет в группе — скорее ошибка в id группы, чем массовый уход.
    // Ждущих проверки не считаем: среди них чужих много, это нормально
    const left = gone.filter(u => u.status === 'approved').length;
    if (left >= 3 && left * 2 > active) {
      res.error = `Не нашёл в группе ${left} из ${active} — похоже на ошибку в id группы. Никого не заблокировал.`;
    } else {
      for (const u of gone) {
        const text = leftText({ blockedFrom: u.status });
        const n = await doBlock(u.id, null, { byGroup: true, reason: LEFT_GROUP, text });
        res.cancelled += n;
        res.blocked.push(u.status === 'pending' ? `${u.name} (ждал(а) проверки)` : u.name);
        const more = n ? `\nВаши будущие брони отменены: ${n}.` : '';
        bot.notify(u.id, '⛔ ' + text + more, { rich: closedMsg(text + more)[1].rich });
      }
      for (const m of marks) {
        await db.setInGroup(m.id, m.ok);
        res.people[m.ok ? 'added' : 'removed'].push(m.name);
      }
      if (marks.length) broadcast({ type: 'directory' });
    }
  }
  await db.setSettings({ group_sweep_last: JSON.stringify(res) }, null);
  settings.group_sweep_last = JSON.stringify(res);
  await db.addGroupCheck({ ...res, kind: manual ? 'manual' : 'auto', by, results, ms: Date.now() - res.at })
    .catch(e => console.error('Журнал проверки группы:', e.message));
  if (res.blocked.length || res.unblocked.length) broadcast({ type: 'users' });
  // администраторам — только если что-то поменялось или появилась новая ошибка;
  // «не видит группу» — один раз, на BLIND_NOTIFY_AFTER-й неудаче подряд
  const newError = res.blind ? res.blind === BLIND_NOTIFY_AFTER : res.error && res.error !== before?.error;
  if (res.blocked.length || res.unblocked.length || newError) {
    const html = ['🚪 <b>Проверка рабочей группы</b>',
      res.blocked.length && `Заблокированы — нет в группе: ${esc(res.blocked.join(', '))}` +
        (res.cancelled ? `\nОтменено их будущих броней: ${res.cancelled}` : ''),
      res.unblocked.length && `Вернулись в группу, доступ открыт: ${esc(res.unblocked.join(', '))}`,
      res.error && `⚠️ ${esc(res.error)}`,
    ].filter(Boolean).join('\n\n');
    const rich = RICH.head('🚪 Проверка рабочей группы') +
      (res.blocked.length ? '<h4>Заблокированы — нет в группе</h4>' + RICH.list(res.blocked.map(esc)) +
        (res.cancelled ? RICH.p(`<i>Отменено их будущих броней: ${res.cancelled}</i>`) : '') : '') +
      (res.unblocked.length ? '<h4>Вернулись в группу — доступ открыт</h4>' + RICH.list(res.unblocked.map(esc)) : '') +
      (res.error ? `<aside>⚠️ ${esc(res.error)}</aside>` : '');
    for (const id of allAdmins()) bot.notify(id, html, { keyboard: [adminRow()], rich });
  }
  return res;
}

// Снимает блокировку, которую поставила проверка группы. kind — почему не дождались сверки:
// join — Telegram сообщил о вступлении, login — человек зашёл, и бот проверил его сам, message — написал в группе;
// такое тоже пишем в журнал
// Возвращает новый статус ('approved' или снова 'pending') или null, если блокировки уже нет.
async function reopenAccess(userId, kind, name) {
  const status = await db.reopenGroupBlock(userId, !gateOn());
  if (!status) return null;
  if (kind) {
    db.addGroupCheck({ kind, checked: 1, unblocked: [name], results: [{ id: userId, name, ok: true }] })
      .catch(e => console.error('Журнал проверки группы:', e.message));
  }
  broadcast({ type: 'users' });
  bot?.notify(userId, status === 'pending'
    ? '✅ Вы снова в рабочей группе — заявка на доступ к Переговорке снова ждёт проверки администратора.'
    : '✅ Вы снова в рабочей группе — доступ к Переговорке открыт.');
  return status;
}

setInterval(() => sweepGroup().catch(e => console.error('Проверка группы:', e.message)), 60000).unref();

// ============ Состав команды по её группе ============
// Владелец или администратор включает у команды «Состав — по группе». Тогда с той же периодичностью, что и сверка
// рабочей группы, всех участников команды, чей Telegram id известен, сверяем с группой команды: кого там нет — убираем
// из команды (владельца — никогда). Вступившего в группу и написавшего в ней бот добавляет в команду сам, вышедшего — убирает.
// Вступление и выход Telegram присылает, только если бот — администратор группы; без этого работают сверка и сообщения.
// Каждая сверка и каждое изменение пишутся в общий журнал сверок с названием команды; владельцу бот присылает итог.
const BOT_SEES = ['creator', 'administrator', 'member', 'restricted'];
const teamBusy = new Map(); // id команды -> идущая сверка
const teamErrors = new Map(); // id команды -> последняя ошибка: одну и ту же владельцу не повторяем
const teamBlind = new Map(); // id команды -> сколько сверок подряд бот не видит её группу

function sweepTeam(t, manual = false, by = null) {
  if (!teamBusy.has(t.id)) teamBusy.set(t.id, runTeamSweep(t, manual, by).finally(() => teamBusy.delete(t.id)));
  return teamBusy.get(t.id);
}

async function runTeamSweep(t, manual, by) {
  const res = { at: Date.now(), checked: 0, failed: 0, error: '', team: t.name, teamId: t.id, people: { checked: 0, added: [], removed: [] } };
  const results = [];
  if (!BOT_SEES.includes(await botGroupStatus(t.chatId))) {
    res.error = 'Бот не видит группу команды — никого не проверил';
    teamBlind.set(t.id, (teamBlind.get(t.id) || 0) + 1);
  } else {
    teamBlind.delete(t.id);
    const gone = [];
    for (const m of t.members) {
      if (!m.tg || m.tg === t.ownerId) continue;
      const ok = await chatMember(t.chatId, m.tg);
      results.push({ id: m.tg, name: m.name, ok });
      await new Promise(r => setTimeout(r, 50)); // не упираемся в лимиты Telegram
      if (ok === null) { res.failed++; continue; }
      res.checked++;
      if (!ok) gone.push(m);
    }
    // большинства нет в группе — скорее ошибка в id группы, чем массовый уход
    if (gone.length >= 3 && gone.length * 2 > res.checked) {
      res.error = `Не нашёл в группе ${gone.length} из ${res.checked} — похоже на ошибку в id группы. Никого не убрал.`;
    } else if (gone.length) {
      await db.removeTeamMember(t.id, gone.map(m => m.id));
      res.people.removed = gone.map(m => m.name);
      broadcast({ type: 'teams' });
    }
  }
  res.people.checked = res.checked;
  await db.addGroupCheck({ ...res, kind: manual ? 'manual' : 'auto', by, results, ms: Date.now() - res.at })
    .catch(e => console.error('Журнал проверки группы:', e.message));
  // владельцу — если кого-то убрали или появилась новая ошибка; сверку, которую он запустил сам, он видит в приложении;
  // «не видит группу» — один раз, на BLIND_NOTIFY_AFTER-й неудаче подряд
  const blind = teamBlind.get(t.id) || 0;
  const newError = blind ? blind === BLIND_NOTIFY_AFTER : res.error && res.error !== teamErrors.get(t.id);
  teamErrors.set(t.id, res.error);
  if (t.ownerId && by !== t.ownerId && (res.people.removed.length || newError)) {
    bot.notify(t.ownerId, [`👥 <b>Состав команды «${esc(t.name)}» по её группе</b>`,
      res.people.removed.length && `Убраны из команды — нет в группе: ${esc(res.people.removed.join(', '))}`,
      res.error && `⚠️ ${esc(res.error)}`].filter(Boolean).join('\n\n'), {
      rich: RICH.head(`👥 Состав команды «${esc(t.name)}»`) + RICH.p('<i>Сверил с её группой в Telegram.</i>') +
        (res.people.removed.length ? '<h4>Убраны из команды — нет в группе</h4>' + RICH.list(res.people.removed.map(esc)) : '') +
        (res.error ? `<aside>⚠️ ${esc(res.error)}</aside>` : ''),
    });
  }
  return res;
}

// Плановая сверка всех команд с составом по группе; когда была последняя — в настройках, перезапуск расписание не сбивает
let teamsSweeping = null;
function sweepTeams() {
  if (teamsSweeping || !bot || Date.now() - (Number(settings.team_sweep_at) || 0) < sweepEvery() * 60000) return teamsSweeping;
  teamsSweeping = (async () => {
    const at = Date.now();
    for (const t of await db.syncTeams()) await sweepTeam(t).catch(e => console.error(`Сверка команды «${t.name}»:`, e.message));
    await db.setSettings({ team_sweep_at: String(at) }, null);
    settings.team_sweep_at = String(at);
  })().finally(() => { teamsSweeping = null; });
  return teamsSweeping;
}
setInterval(() => sweepTeams()?.catch(e => console.error('Сверка команд:', e.message)), 60000).unref();

// Человек вступил в группу команды, вышел из неё или написал в ней (kind: join | leave | message)
async function teamChatEvent(chat, u, kind) {
  if (!bot) return;
  const teams = (await db.syncTeams()).filter(t => sameChat(chat, t.chatId));
  if (!teams.length) return;
  // писать могут и не участники (обсуждение канала) — членство спрашиваем у Telegram
  if (kind === 'message' && await chatMember(chat.id, u.id) !== true) return;
  let changed = false;
  for (const t of teams) {
    const name = kind === 'leave' ? await db.removeTeamMemberTg(t.id, u.id) : await db.addTeamMemberTg(t.id, u);
    if (!name) continue;
    changed = true;
    db.addGroupCheck({ kind, team: t.name, teamId: t.id, checked: 1, results: [{ id: u.id, name, ok: kind !== 'leave' }],
      people: { checked: 1, added: kind === 'leave' ? [] : [name], removed: kind === 'leave' ? [name] : [] } })
      .catch(e => console.error('Журнал проверки группы:', e.message));
  }
  if (changed) { broadcast({ type: 'teams' }); broadcast({ type: 'directory' }); }
}

// Закрывает человеку открытые вкладки: они покажут экран «доступ закрыт» с этим текстом
function kick(userId, error) {
  for (const [k, v] of initCache) if (v.id === userId) initCache.delete(k);
  for (const [res, id] of clients) {
    if (id === userId) { res.write(`data: ${JSON.stringify({ type: 'blocked', error })}\n\n`); res.end(); clients.delete(res); }
  }
}

// ============ Сессии ============
// initData из Mini App проверяется на каждый запрос — кэшируем результат на 5 минут.
// token — бот, из которого открыт Mini App: Переговорка или Foodbook (у каждого своя подпись)
const initCache = new Map();
async function userFromInitData(initData, token = botToken) {
  const key = token.split(':')[0] + '|' + initData;
  const hit = initCache.get(key);
  if (hit && hit.exp > Date.now()) return db.getUser(hit.id);
  const u = verifyInitData(token, initData);
  if (!u) return null;
  await touchUser(u);
  if (initCache.size > 1000) initCache.clear();
  initCache.set(key, { id: u.id, exp: Date.now() + 5 * 60000 });
  return db.getUser(u.id);
}

function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function setSessionCookie(req, res, token, maxAge, cookiePath = COOKIE_PATH) {
  const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader('Set-Cookie',
    `${COOKIE}=${token}; Path=${cookiePath}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`);
}

async function currentUser(req, token = botToken) {
  const init = req.headers['x-telegram-init-data'];
  const sid = cookies(req)[COOKIE];
  const u = init ? await userFromInitData(String(init), token) : sid ? await db.sessionUser(sid) : null;
  if (u) setRoles(u);
  return u;
}

// ============ Живые обновления (SSE) ============
const clients = new Map(); // поток -> id пользователя
function broadcast(msg) {
  const line = `data: ${JSON.stringify(msg)}\n\n`;
  for (const res of clients.keys()) res.write(line);
  // состав команды мог измениться (в том числе «Все» — по рабочей группе): будущие брони команды — вслед за ним
  if (msg.type === 'teams' || msg.type === 'directory') syncTeamBookings();
}

// ============ Брони команды следуют за её составом ============
// Состав команд помним в памяти и после каждого изменения сравниваем: вступивших добавляем в ещё не начавшиеся брони
// с этой командой (с приглашением), ушедших убираем — если они там через команду, а не добавлены вручную.
// После запуска сервера состав только запоминается: что поменялось, пока он стоял, брони не трогает.
let teamSnap = null; // id команды -> Set(id людей), уже учтённый в бронях
// сразу, без паузы: команду создали и тут же в неё вступили — первый состав должен запомниться до вступления
let teamBusyBookings = null, teamAgain = false;
function syncTeamBookings() {
  if (teamBusyBookings) { teamAgain = true; return teamBusyBookings; }
  teamBusyBookings = (async () => {
    do { teamAgain = false; await runTeamBookings(); } while (teamAgain);
  })().catch(e => console.error('Брони команд:', e.message)).finally(() => { teamBusyBookings = null; });
  return teamBusyBookings;
}
async function runTeamBookings() {
  const now = await db.teamMembership();
  if (!teamSnap) { teamSnap = new Map([...now].map(([id, ids]) => [id, new Set(ids)])); return; }
  for (const id of [...teamSnap.keys()]) if (!now.has(id)) teamSnap.delete(id);
  for (const [id, ids] of now) {
    const cur = new Set(ids), was = teamSnap.get(id);
    if (!was) { teamSnap.set(id, cur); continue; } // новая команда
    const added = ids.filter(x => !was.has(x)), removed = [...was].filter(x => !cur.has(x));
    if (added.length || removed.length) {
      const changes = await db.applyTeamChange(id, added, removed);
      if (changes.length) await teamBookingsChanged(id, changes);
    }
    teamSnap.set(id, cur);
  }
}
// Разослать изменения броней: вступившим — приглашение, ушедшим — что их убрали; серия — одним сообщением
async function teamBookingsChanged(teamId, changes) {
  const team = await db.getTeam(teamId);
  const tg = await db.tgOfPeople([...new Set(changes.flatMap(c => [...c.added, ...c.removed]))]);
  const invites = new Map(), gone = new Map(); // серия или бронь -> { ev, n, users }
  const put = (m, ev, userId) => {
    const key = ev.series?.id || ev.id;
    const x = m.get(key) || { ev, n: 0, users: new Set() };
    if (!m.has(key)) m.set(key, x);
    x.users.add(userId);
    x.n++;
  };
  for (const ch of changes) {
    const ev = await db.getBooking(ch.id);
    if (!ev || ev.deleted) continue;
    // у убранных бронь пропадает из календаря, если её детали им больше не видны
    const old = { ...ev, participants: [...ev.participants, ...ch.removed.map(id => ({ id, tg: tg.get(id) || null }))] };
    broadcastEvent(ev, old);
    for (const id of ch.added) if (tg.has(id)) put(invites, ev, tg.get(id));
    for (const id of ch.removed) if (tg.has(id)) put(gone, ev, tg.get(id));
  }
  const name = team?.name || '';
  for (const { ev, n, users } of invites.values()) {
    notifySaved(ev, [...users].map(tgId => ({ tgId, kind: 'invite', rsvp: ev.author?.userId !== tgId, team: name })), null, n > 1);
  }
  for (const { ev, n, users } of gone.values()) {
    const many = n > 1 && ev.series;
    const title = many ? 'Вас убрали из повторяющейся встречи' : 'Вас убрали из встречи';
    informLater([...users], { kind: 'removed', title, event: snap(ev), note: `Вы больше не в команде «${name}»` },
      `➖ ${title}\n\n${eventLines(ev)}\n\nВы больше не в команде «${esc(name)}»${many ? ' — убрали из всех её следующих встреч' : ''}`,
      { rich: evRich(ev, { head: `➖ ${title}`, footer: `Вы больше не в команде «${esc(name)}»${many ? ' — убрали из всех её следующих встреч' : ''}` }) });
  }
}
setInterval(() => syncTeamBookings(), 60000).unref();
// бронь — каждой вкладке в том виде, в каком её видно этому пользователю. Онлайн-созвон тем, кому его не видно,
// не шлём вовсе, а у кого он был виден до изменения (old) — например, его убрали из участников, — убираем
function broadcastEvent(ev, old) {
  for (const [res, id] of clients) {
    const msg = visible(id, ev) ? { type: 'put', event: viewFor(id, ev) } : old && visible(id, old) ? { type: 'delete', id: ev.id } : null;
    if (msg) res.write(`data: ${JSON.stringify(msg)}\n\n`);
  }
}
// только открытым вкладкам одного пользователя
function sendTo(userId, msg) {
  const line = `data: ${JSON.stringify(msg)}\n\n`;
  for (const [res, id] of clients) if (id === userId) res.write(line);
}
setInterval(() => { for (const res of clients.keys()) res.write(': ping\n\n'); }, 25000).unref();

// ============ Foodbook ============
// Заказ ужина (food/) — слой этого же сервера со своим ботом. Пользователи, доступ по рабочей группе и администраторы —
// Переговорки: кого не пускает она, того не пускает и Foodbook.
let food = null;
const forFood = text => text.replace(/Переговорк[аеиуой]+/g, 'Foodbook');
function foodContext() {
  return {
    token: process.env.FOOD_BOT_TOKEN || process.env.DEVEX_FOODBOOK_BOT_TOKEN || '',
    appUrl: FOOD_URL.startsWith('https://') ? FOOD_URL : WEBAPP_URL ? WEBAPP_URL + 'food/' : '',
    hookBase: WEBAPP_URL, // вебхук бота Foodbook — на адресе Переговорки (<PUBLIC_URL>food-hook)
    webhookOn: webhookOn(), forcePolling: process.env.BOT_WEBHOOK === 'off',
    isAdmin, allAdmins, mainBot: () => bot,
    // запрос из приложения Foodbook: Mini App (подпись его бота) или cookie Переговорки
    async guard(req, initToken) {
      if (!AUTH()) return { status: 503, body: { error: 'Вход через Telegram не настроен' } };
      const user = await currentUser(req, initToken || '-');
      if (!user) return { status: 401, body: { error: 'Откройте Foodbook в Telegram или войдите в Переговорку', auth: true } };
      if (user.status === 'blocked') { const b = blockedBody(user); return { status: 403, body: { ...b, error: forFood(b.error) } }; }
      if (!(await hasAccess(user))) return { status: 403, body: { error: forFood(NOT_MEMBER_TEXT), blocked: true } };
      return { user };
    },
    // вход в браузере кодом через бота Foodbook (нет его — через бота Переговорки); cookie — на адрес Foodbook
    loginStart: (res, via) => loginStart(res, 'Foodbook', via),
    loginPoll: (req, res) => loginPoll(req, res, foodCookiePath(req)),
    saveFullName, // (userId, ФИО) → '' | текст ошибки
    isPending: code => botHandlers.isPending(code),
    onConfirm: (code, from) => botHandlers.onConfirm(code, from),
    // сообщение боту Foodbook
    async access(from) {
      const r = await touchUser(from);
      if (r.status === 'blocked') return { denied: forFood(blockedText(r)) };
      const user = await db.getUser(r.id);
      if (!(await hasAccess(user))) return { denied: forFood(NOT_MEMBER_TEXT) };
      return { user: setRoles(user) };
    },
    // можно ли писать человеку от Foodbook (напоминания)
    async canUse(userId) {
      const u = await db.getUser(userId);
      return !!u && u.status !== 'blocked' && await hasAccess(u);
    },
  };
}

// ============ HTTP ============
function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('Слишком большой запрос'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null')); }
      catch { reject(Object.assign(new Error('Некорректный JSON'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

const BLOCKED = { error: 'Доступ закрыт администратором', blocked: true };

// Вход по одноразовому коду: сайт берёт код, человек подтверждает его в боте (via — @имя бота Foodbook, иначе
// бот Переговорки), сайт опрашивает сервер
function loginStart(res, app, via = '') {
  const name = via || (bot && bot.username);
  if (!name) return send(res, 503, { error: 'Вход через Telegram не настроен' });
  const code = crypto.randomBytes(16).toString('base64url');
  logins.set(code, { exp: Date.now() + LOGIN_TTL, userId: null, app });
  return send(res, 200, { code, url: `https://t.me/${name}?start=login_${code}`, bot: name, ttl: LOGIN_TTL });
}

async function loginPoll(req, res, cookiePath) {
  const { code } = (await readBody(req)) || {};
  const l = logins.get(String(code || ''));
  if (!l || l.exp < Date.now()) return send(res, 410, { error: 'Ссылка для входа устарела' });
  if (!l.userId) return send(res, 202, { pending: true });
  logins.delete(code);
  const s = await db.createSession(l.userId);
  setSessionCookie(req, res, s.token, s.maxAge, cookiePath);
  return send(res, 200, { user: setRoles(await db.getUser(l.userId)) });
}

// ФИО — общее для Переговорки и Foodbook: '' — сохранено, иначе текст ошибки
async function saveFullName(userId, raw) {
  const name = str(raw, 80).replace(/\s+/g, ' ');
  const err = fioError(name);
  if (err) return err;
  await db.setDisplayName(userId, name);
  initCache.clear();
  broadcast({ type: 'names' });
  return '';
}

// Foodbook на своём адресе: nginx передаёт его префикс (X-Forwarded-Prefix: /foodbook/) — cookie нужна там;
// под Переговоркой (…/confbook/food/) хватает её cookie
function foodCookiePath(req) {
  const p = String(req.headers['x-forwarded-prefix'] || '');
  return /^\/[\w-]+(\/[\w-]+)*\/$/.test(p) ? p : COOKIE_PATH;
}

async function handleAuth(req, res, url) {
  if (url.pathname === '/api/auth/start' && req.method === 'POST') return loginStart(res);
  if (url.pathname === '/api/auth/poll' && req.method === 'POST') return loginPoll(req, res, COOKIE_PATH);
  if (url.pathname === '/api/auth/webapp' && req.method === 'POST') {
    const { initData } = (await readBody(req)) || {};
    const u = verifyInitData(botToken, String(initData || ''));
    if (!u) return send(res, 401, { error: 'Не удалось проверить данные Telegram' });
    const r = await touchUser(u);
    if (r.status === 'blocked') return send(res, 403, blockedBody(r));
    if (!(await hasAccess(await db.getUser(u.id)))) return send(res, 403, NOT_MEMBER);
    const s = await db.createSession(u.id);
    setSessionCookie(req, res, s.token, s.maxAge);
    return send(res, 200, { user: setRoles(await db.getUser(u.id)) });
  }
  if (url.pathname === '/api/auth/logout' && req.method === 'POST') {
    const sid = cookies(req)[COOKIE];
    if (sid) await db.revokeSession(sid);
    res.setHeader('Set-Cookie', `${COOKIE}=; Path=${COOKIE_PATH}; HttpOnly; SameSite=Lax; Max-Age=0`);
    return send(res, 200, { ok: true });
  }
  send(res, 404, { error: 'Не найдено' });
}

const maskToken = t => (t ? t.split(':')[0] + ':…' + t.slice(-4) : '');
// Кто бот в группе: administrator | member | left | '' (группа не указана или Telegram не ответил)
async function botGroupStatus(chatId = settings.group_chat_id) {
  if (!bot?.id || !chatId) return '';
  try { return (await bot.request('getChatMember', { chat_id: chatId, user_id: bot.id })).status; } catch { return 'left'; }
}

async function adminSettings() {
  return {
    bot: bot?.username || '', botToken: maskToken(botToken), tokenFromEnv: !settings.bot_token && !!BOT_TOKEN,
    groupChatId: settings.group_chat_id || '', groupTopicId: settings.group_topic_id || '',
    groupNotify: settings.group_notify === '1', groupAccess: settings.group_access === '1',
    textConfirm: settings.text_confirm === '1', botInGroup: await botGroupStatus(),
    groupSweep: settings.group_sweep === '1', sweepEvery: sweepEvery(), sweepSteps: SWEEP_STEPS, sweepLast: lastSweep(), sweeping: !!sweeping,
    groupPeople: await db.countGroupPeople(),
    google: googleSettings(),
  };
}

// ============ Google Meet ============
// Администратор вводит Client ID и секрет веб-клиента OAuth (Google Cloud), жмёт «Подключить Google» и входит
// аккаунтом компании: от его имени Переговорка создаёт встречи. Секрет и токен наружу не отдаются.
// Адрес возврата — его же вписывают в клиенте OAuth в Google Cloud («Authorized redirect URIs»)
const GOOGLE_REDIRECT = /^https?:\/\//.test(PUBLIC_URL) ? PUBLIC_URL + 'google/callback' : '';
const MEET_BEFORE = 15; // за сколько минут до начала можно подключиться к созвону
const googleCfg = () => (settings.google_client_id && settings.google_client_secret && settings.google_refresh_token
  ? { clientId: settings.google_client_id, clientSecret: settings.google_client_secret, refreshToken: settings.google_refresh_token }
  : null);
const googleSettings = () => ({
  clientId: settings.google_client_id || '', secretSet: !!settings.google_client_secret,
  connected: !!googleCfg(), account: settings.google_email || '', error: settings.google_error || '', redirect: GOOGLE_REDIRECT,
});
const googleLogins = new Map(); // state → { userId, verifier, exp }: вход Google, начатый администратором
const normEmail = v => {
  const s = str(v, 200).toLowerCase();
  return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(s) ? s : null;
};
// Ошибка доступа к Google: запоминаем для настроек и один раз сообщаем администраторам
async function googleFailed(e) {
  if (!e.auth || settings.google_error) return;
  await db.setSettings({ google_error: e.message }, null);
  settings = await db.getSettings();
  informLater(allAdmins(), { kind: 'role', title: 'Google Meet отключился', note: e.message },
    `⚠️ Google Meet в Переговорке отключился: ${esc(e.message)}.\n\nПодключите Google заново: Администрирование → Настройки.`,
    { force: true, rich: RICH.head('⚠️ Google Meet отключился') + RICH.p(esc(e.message)) +
      RICH.p('<i>Подключите Google заново: «Администрирование» → «Настройки» → «Google Meet».</i>') });
}

// Встреча Google брони: создаём один раз (одновременные нажатия ждут одного создания).
// Автор и тот, кто бронировал, — соорганизаторы: могут впускать тех, кто без адреса
const meetLocks = new Map();
function ensureMeet(cfg, ev) {
  if (!meetLocks.has(ev.id)) {
    meetLocks.set(ev.id, (async () => {
      const have = await db.getMeet(ev.id);
      if (have) return have;
      const s = await gmeet.createSpace(cfg, !!ev.meetOpen);
      const m = await db.setMeet(ev.id, s.space, s.uri, !!ev.meetOpen);
      const known = await db.googleEmails([ev.author?.userId, ev.createdBy?.id]);
      const hosts = new Set([...known.values(), normEmail(ev.author?.email)].filter(Boolean));
      for (const email of hosts) await addMeetMember(cfg, ev.id, m.space, email, true).catch(e => console.error('Google Meet:', e.message));
      return m;
    })().finally(() => meetLocks.delete(ev.id)));
  }
  return meetLocks.get(ev.id);
}
// Добавить адрес во встречу (один раз). Возвращает true, если он соорганизатор
async function addMeetMember(cfg, bookingId, space, email, cohost) {
  const have = (await db.meetMembers(bookingId)).get(email);
  if (have === true || (have === false && !cohost)) return have;
  const granted = await gmeet.addMember(cfg, space, email, cohost);
  await db.addMeetMember(bookingId, email, granted);
  return granted;
}
// Встреча Google открыта или закрыта, как в брони: переключили уже после того, как её создали
async function syncMeetAccess(cfg, ev, m) {
  const open = !!ev.meetOpen;
  if (!m || m.open === open) return m;
  await gmeet.setAccess(cfg, m.space, open);
  await db.setMeetOpen(ev.id, open);
  return { ...m, open };
}
// после сохранения брони — не задерживая ответ
function meetAccessLater(events) {
  const cfg = googleCfg();
  if (!cfg) return;
  for (const ev of events.filter(e => e.meet)) {
    db.getMeet(ev.id).then(m => syncMeetAccess(cfg, ev, m)).catch(e => {
      console.error('Google Meet, доступ к встрече:', e.message);
      if (e instanceof gmeet.GoogleError) googleFailed(e).catch(() => {});
    });
  }
}
// Брони закончились или отменены — завершаем их созвоны у всех
async function endMeets() {
  const cfg = googleCfg();
  if (!cfg) return;
  for (const m of await db.takeDueMeetEnds()) {
    await gmeet.endConference(cfg, m.space).catch(e => { console.error('Google Meet, завершить созвон:', e.message); googleFailed(e); });
  }
}
// Встреча идёт уже 3 минуты, а участник так и не нажал «Подключиться» — напоминаем в личке (один раз; в брони можно выключить)
async function sendMeetNudges() {
  if (!bot?.id || !googleCfg()) return;
  const events = new Map();
  for (const r of await db.takeDueMeetNudges()) {
    if (!events.has(r.bookingId)) events.set(r.bookingId, await db.getBooking(r.bookingId));
    const ev = events.get(r.bookingId);
    if (!ev || ev.deleted || !canSee(r.userId, ev)) continue;
    bot.notify(r.userId, `📞 Встреча уже идёт, а вы ещё не подключились\n\n${eventLines(ev)}`, {
      keyboard: meetNudgeKeyboard(ev, true),
      rich: evRich(ev, { head: '📞 Встреча уже идёт — вы ещё не подключились', footer: 'Напоминание включено в брони — выключить его можно там же' }),
    });
  }
}
const meetNudgeKeyboard = (ev, ask) => [meetRow(ev), ask && [{ text: 'Уже подключился', data: `mj:${ev.id}` }], openRow(ev)].filter(Boolean);
// «Уже подключился» в напоминании: отмечаем и убираем кнопку
async function botMeetJoined(me, id) {
  const ev = await db.getBooking(id);
  if (!ev || ev.deleted) return { toast: 'Встречу отменили', alert: true, keyboard: [] };
  if (!canSee(me.id, ev)) return { toast: 'Вас нет среди участников этой встречи', alert: true, keyboard: [] };
  await db.meetNudgeJoined(id, me.id);
  return {
    toast: 'Отметили — больше не напомню',
    html: `✅ Вы подключились к встрече\n\n${eventLines(ev)}`, keyboard: meetNudgeKeyboard(ev, false),
    rich: evRich(ev, { head: '✅ Вы подключились к встрече' }),
  };
}
setInterval(() => {
  endMeets().catch(e => console.error('Google Meet:', e.message));
  sendMeetNudges().catch(e => console.error('Google Meet, напоминание подключиться:', e.message));
}, 60000).unref();

// Возврат из входа Google (во внешнем браузере — cookie Переговорки там может не быть, поэтому проверяем по state)
async function googleCallback(req, res, url) {
  const page = (title, text) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><body style="font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 16px">
<h2>${esc(title)}</h2><p>${esc(text)}</p></body>`);
  };
  const state = url.searchParams.get('state') || '';
  const login = googleLogins.get(state);
  googleLogins.delete(state);
  if (!login || login.exp < Date.now()) return page('Ссылка устарела', 'Нажмите «Подключить Google» в настройках Переговорки ещё раз.');
  const user = await db.getUser(login.userId);
  if (!user || !isAdmin(user.id)) return page('Нет доступа', 'Подключить Google может только администратор Переговорки.');
  if (url.searchParams.get('error')) return page('Google не подключён', 'Вход в Google отменён. Можно попробовать ещё раз из настроек.');
  try {
    const r = await gmeet.authFinish({
      clientId: settings.google_client_id, clientSecret: settings.google_client_secret, redirectUri: GOOGLE_REDIRECT,
      code: url.searchParams.get('code') || '', verifier: login.verifier,
    });
    const old = settings.google_refresh_token;
    await db.setSettings({ google_refresh_token: r.refreshToken, google_email: r.email, google_error: '' }, user.id);
    settings = await db.getSettings();
    if (old && old !== r.refreshToken) gmeet.revoke(old);
    sendTo(user.id, { type: 'google' });
    return page('Google подключён', `Встречи Google Meet будут создаваться от имени ${r.email || 'этого аккаунта'}. Окно можно закрыть и вернуться в Переговорку.`);
  } catch (e) {
    return page('Google не подключён', e.message);
  }
}

async function handleAdmin(req, res, url, user) {
  if (!user || !user.admin) return send(res, 403, { error: 'Только для администратора' });

  if (url.pathname === '/api/admin/users' && req.method === 'GET') {
    const users = await db.listUsers();
    return send(res, 200, { users: users.map(withRoles) });
  }

  const m = url.pathname.match(/^\/api\/admin\/users\/(\d{1,20})$/);
  if (m && req.method === 'POST') {
    const { action, confirm } = (await readBody(req)) || {};
    const target = await db.getUser(Number(m[1]));
    if (!target) return send(res, 404, { error: 'Пользователь не найден' });
    let cancelled = 0;
    if (action === 'approve' || action === 'unblock') {
      await db.setUserStatus(target.id, 'approved', user.id);
      broadcast({ type: 'users' });
    } else if (action === 'make-admin' || action === 'drop-admin') {
      if (!user.root) return send(res, 403, { error: 'Назначать администраторов может только главный администратор' });
      if (isRoot(target.id)) return send(res, 400, { error: 'Главный администратор задан на сервере' });
      const on = action === 'make-admin';
      if (on && target.status === 'blocked') return send(res, 400, { error: 'Сначала разблокируйте пользователя' });
      await db.setAppointed(target.id, on);
      if (on) appointed.add(target.id); else appointed.delete(target.id);
      // снятого — без режима обычного пользователя: назначат снова — сразу администратор
      if (!on && asUser.delete(target.id)) await db.setAsUser(target.id, false);
      if (on && target.status === 'pending') await db.setUserStatus(target.id, 'approved', user.id);
      // о смене роли — в любом случае, даже если человек выключил сообщения бота
      informLater([target.id], on
        ? { kind: 'role', title: `${user.name} назначил вас администратором`, note: 'Модерация пользователей, настройки бота и группы, любые брони — в меню «Администрирование».' }
        : { kind: 'role', title: 'Вы больше не администратор', note: `Права снял: ${user.name}` },
      on ? `🛡 ${esc(user.name)} назначил вас администратором Переговорки: модерация пользователей, настройки бота и группы, любые брони.`
        : `Вы больше не администратор Переговорки. Права снял: ${esc(user.name)}.`,
      { keyboard: on ? [adminRow()] : undefined, force: true,
        rich: on
          ? RICH.head('🛡 Вы теперь администратор') + RICH.p(`Назначил ${personRich(user.name, user.id)}. Что стало доступно:`) +
            RICH.list(['модерация пользователей;', 'настройки бота и группы;', 'любые брони.']) +
            RICH.p('<i>Всё это — в меню «Администрирование». Режим администратора можно выключить в профиле.</i>')
          : RICH.head('Вы больше не администратор') + RICH.footer(`Права снял: ${personRich(user.name, user.id)}`) });
      broadcast({ type: 'users' });
      broadcast({ type: 'role', id: target.id });
    } else if (action === 'block') {
      if (realAdmin(target.id)) {
        return send(res, 400, { error: user.root ? 'Сначала снимите с него права администратора' : 'Администратора заблокировать нельзя' });
      }
      if (!same(confirm, blockWord(target))) return send(res, 400, { error: `Введите ${blockWord(target)}, чтобы подтвердить` });
      cancelled = await doBlock(target.id, user.id);
    } else if (action === 'delete') {
      if (realAdmin(target.id)) {
        return send(res, 400, { error: user.root ? 'Сначала снимите с него права администратора' : 'Администратора удалить нельзя' });
      }
      if (!same(confirm, blockWord(target))) return send(res, 400, { error: `Введите ${blockWord(target)}, чтобы подтвердить` });
      cancelled = await doDelete(target.id, user);
    } else return send(res, 400, { error: 'Неизвестное действие' });
    const users = await db.listUsers();
    return send(res, 200, { users: users.map(withRoles), cancelled });
  }

  // Залы: добавить { name }, переименовать или скрыть { name?, hidden? }. Скрытый зал не выбрать для новых броней.
  if (url.pathname === '/api/admin/rooms' && req.method === 'GET') return send(res, 200, { rooms: await db.listRooms() });
  if (url.pathname === '/api/admin/rooms' && req.method === 'POST') {
    const name = str(((await readBody(req)) || {}).name, 60);
    if (!name) return send(res, 400, { error: 'Укажите название зала' });
    if (/^онлайн$/i.test(name)) return send(res, 400, { error: '«Онлайн» — не зал: онлайн-созвоны есть всегда' });
    const r = await db.addRoom(name);
    if (r.exists) return send(res, 409, { error: 'Зал с таким названием уже есть — возможно, скрытый' });
    broadcast({ type: 'rooms' });
    return send(res, 201, { rooms: await db.listRooms() });
  }
  const rm = url.pathname.match(/^\/api\/admin\/rooms\/(\d{1,10})$/);
  if (rm && req.method === 'PUT') {
    const b = (await readBody(req)) || {};
    const name = b.name === undefined ? undefined : str(b.name, 60);
    if (name !== undefined && !name) return send(res, 400, { error: 'Укажите название зала' });
    if (name && /^онлайн$/i.test(name)) return send(res, 400, { error: '«Онлайн» — не зал: онлайн-созвоны есть всегда' });
    if (b.hidden !== undefined && typeof b.hidden !== 'boolean') return send(res, 400, { error: 'hidden — true или false' });
    const r = await db.updateRoom(Number(rm[1]), { name, hidden: b.hidden });
    if (r.gone) return send(res, 404, { error: 'Зал не найден' });
    if (r.exists) return send(res, 409, { error: 'Зал с таким названием уже есть' });
    if (r.last) return send(res, 400, { error: 'Последний открытый зал скрыть нельзя' });
    broadcast({ type: 'rooms' });
    // название зала — в бронях: обновляем их у всех
    if (name) for (const e of (await db.listBookings()).filter(e => e.room?.id === Number(rm[1]))) broadcastEvent(e);
    return send(res, 200, { rooms: await db.listRooms() });
  }

  if (url.pathname === '/api/admin/settings' && req.method === 'GET') return send(res, 200, await adminSettings());

  if (url.pathname === '/api/admin/settings' && req.method === 'PUT') {
    // меняются только присланные поля: рабочую группу настраивают в команде «Все», бронь сообщением — в настройках
    const body = (await readBody(req)) || {};
    const cur = { groupChatId: settings.group_chat_id || '', groupTopicId: settings.group_topic_id || '', groupNotify: settings.group_notify === '1',
      groupAccess: settings.group_access === '1', textConfirm: settings.text_confirm === '1', groupSweep: settings.group_sweep === '1' };
    const b = { ...cur, ...Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)) };
    // сохраняют только бронь сообщением — группу не перепроверяем
    const groupPart = ['groupChatId', 'groupTopicId', 'groupNotify', 'groupAccess', 'groupSweep', 'sweepEvery'].some(k => body[k] !== undefined);
    const chatId = str(b.groupChatId, 64), topicId = chatId ? str(b.groupTopicId, 20) : '';
    if (chatId && !/^(-?\d{5,20}|@\w{4,64})$/.test(chatId)) {
      return send(res, 400, { error: 'id группы — число вида -1001234567890 (или @имя публичной группы)', field: 'chat' });
    }
    if (topicId && !/^\d{1,12}$/.test(topicId)) return send(res, 400, { error: 'id темы — положительное число', field: 'topic' });
    const every = b.sweepEvery === undefined ? sweepEvery() : Number(b.sweepEvery);
    if (!SWEEP_STEPS.includes(every)) return send(res, 400, { error: 'Периодичность сверки — одно из значений списка', field: 'every' });
    if (groupPart && (b.groupNotify || b.groupAccess || b.groupSweep) && !chatId) return send(res, 400, { error: 'Укажите id группы', field: 'chat' });
    // доступ и проверку по группе включаем, только если бот видит группу, а сам администратор в ней есть — иначе он себя запрёт
    if (groupPart && (b.groupAccess || b.groupSweep) && bot) {
      const st = await botGroupStatus(chatId);
      if (st === 'left' || st === 'kicked') return send(res, 400, { error: 'Бот не видит эту группу — добавьте его туда', field: 'chat' });
      if (b.groupAccess && !user.root) {
        let me = null;
        try { me = await bot.request('getChatMember', { chat_id: chatId, user_id: user.id }); } catch { /* нет в группе */ }
        if (!me || !isMemberStatus(me)) return send(res, 400, { error: 'Вас самого нет в этой группе — после включения вы потеряете доступ' });
      }
    }
    await db.setSettings({
      group_chat_id: chatId, group_topic_id: topicId, group_notify: b.groupNotify ? '1' : '0',
      group_access: b.groupAccess ? '1' : '0', text_confirm: b.textConfirm ? '1' : '0', group_sweep: b.groupSweep ? '1' : '0',
      group_sweep_every: String(every),
    }, user.id);
    settings = await db.getSettings();
    members.clear();
    return send(res, 200, await adminSettings());
  }

  // Список участников группы для подсказок: @username или ссылки t.me через запятую, пробел или с новой строки
  if (url.pathname === '/api/admin/group-people' && req.method === 'POST') {
    const text = str(((await readBody(req)) || {}).text, 20000);
    const names = [], invalid = [];
    for (const raw of text.split(/[\s,;]+/).filter(Boolean)) {
      const u = raw.replace(/^(https?:\/\/)?(t\.me|telegram\.me)\//i, '').replace(/^@/, '');
      if (/^[a-z]\w{3,31}$/i.test(u)) { if (!names.some(x => x.toLowerCase() === u.toLowerCase())) names.push(u); }
      else invalid.push(raw);
    }
    if (!names.length) return send(res, 400, { error: 'Не нашёл ни одного @username', invalid });
    if (names.length > 1000) return send(res, 400, { error: 'За раз — не больше 1000 человек' });
    const r = await db.importGroupPeople(names);
    broadcast({ type: 'directory' });
    return send(res, 200, { ...r, invalid, total: await db.countGroupPeople(), people: await db.listGroupPeople() });
  }

  if (url.pathname === '/api/admin/group-people' && req.method === 'GET') {
    return send(res, 200, { people: await db.listGroupPeople() });
  }

  const gp = url.pathname.match(/^\/api\/admin\/group-people\/(\d{1,10})$/);
  if (gp && req.method === 'DELETE') {
    if (!(await db.removeGroupPerson(Number(gp[1])))) return send(res, 404, { error: 'Такого участника в списке нет' });
    broadcast({ type: 'directory' });
    return send(res, 200, { people: await db.listGroupPeople() });
  }

  if (url.pathname === '/api/admin/group-sweep' && req.method === 'POST') {
    if (!sweepOn()) return send(res, 400, { error: 'Сначала включите проверку и сохраните настройки' });
    await sweepGroup(true, user?.id);
    return send(res, 200, await adminSettings());
  }

  if (url.pathname === '/api/admin/group-checks' && req.method === 'GET') {
    return send(res, 200, await db.listGroupChecks({
      before: Number(url.searchParams.get('before')) || 0, changes: url.searchParams.get('changes') === '1',
    }));
  }

  if (url.pathname === '/api/admin/group-test' && req.method === 'POST') {
    if (!bot) return send(res, 400, { error: 'Бот не подключён' });
    if (!settings.group_chat_id) return send(res, 400, { error: 'Сначала сохраните id группы' });
    try {
      await bot.send(settings.group_chat_id, `✅ Переговорка: уведомления о встречах будут приходить сюда.\nПроверил: ${esc(user.name)}`,
        { threadId: Number(settings.group_topic_id) || undefined,
          rich: RICH.head('✅ Группа подключена') + RICH.p('Сюда будут приходить новые встречи, переносы и отмены — без тем и участников.') +
            RICH.footer(`Проверил(а) ${personRich(user.name, user.id)}`) });
    } catch (e) {
      return send(res, 400, { error: `Telegram не принял сообщение: ${e.message.replace(/^sendMessage: /, '')}. Бот добавлен в группу?` });
    }
    return send(res, 200, { ok: true });
  }

  // Google Meet: клиент OAuth { clientId, clientSecret? } (секрет можно не присылать — остаётся прежний),
  // подключить (ссылка на вход Google) и отключить
  if (url.pathname === '/api/admin/google' && req.method === 'PUT') {
    const b = (await readBody(req)) || {};
    const clientId = str(b.clientId, 200), secret = str(b.clientSecret, 200);
    if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
      return send(res, 400, { error: 'Client ID выглядит так: 1234…-abc….apps.googleusercontent.com', field: 'id' });
    }
    if (!secret && !settings.google_client_secret) return send(res, 400, { error: 'Укажите секрет клиента', field: 'secret' });
    if (secret && !/^[\w-]{10,100}$/.test(secret)) return send(res, 400, { error: 'Секрет клиента выглядит так: GOCSPX-…', field: 'secret' });
    const changed = clientId !== settings.google_client_id;
    // другой клиент — прежний вход Google к нему не подходит
    if (changed && settings.google_refresh_token) gmeet.revoke(settings.google_refresh_token);
    await db.setSettings({
      google_client_id: clientId, ...(secret && { google_client_secret: secret }),
      ...(changed && { google_refresh_token: '', google_email: '', google_error: '' }),
    }, user.id);
    settings = await db.getSettings();
    return send(res, 200, await adminSettings());
  }
  if (url.pathname === '/api/admin/google/connect' && req.method === 'POST') {
    if (!GOOGLE_REDIRECT) return send(res, 400, { error: 'Не задан PUBLIC_URL — Google некуда вернуть после входа' });
    if (!settings.google_client_id || !settings.google_client_secret) return send(res, 400, { error: 'Сначала сохраните Client ID и секрет' });
    const a = gmeet.authStart({ clientId: settings.google_client_id, redirectUri: GOOGLE_REDIRECT });
    for (const [k, v] of googleLogins) if (v.exp < Date.now()) googleLogins.delete(k);
    googleLogins.set(a.state, { userId: user.id, verifier: a.verifier, exp: Date.now() + LOGIN_TTL });
    return send(res, 200, { url: a.url });
  }
  if (url.pathname === '/api/admin/google/disconnect' && req.method === 'POST') {
    gmeet.revoke(settings.google_refresh_token);
    await db.setSettings({ google_refresh_token: '', google_email: '', google_error: '' }, user.id);
    settings = await db.getSettings();
    return send(res, 200, await adminSettings());
  }

  if (url.pathname === '/api/admin/bot-token' && req.method === 'POST') {
    const token = str(((await readBody(req)) || {}).token, 200);
    if (!/^\d{5,15}:[\w-]{30,}$/.test(token)) return send(res, 400, { error: 'Токен выглядит так: 123456789:AA…, его выдаёт @BotFather' });
    let name;
    try { name = await checkToken(token); } catch { return send(res, 400, { error: 'Telegram не принял токен' }); }
    await db.setSettings({ bot_token: token }, user.id);
    settings = await db.getSettings();
    botToken = token;
    initCache.clear();
    await startBot(botToken);
    return send(res, 200, { ...(await adminSettings()), bot: name });
  }

  send(res, 404, { error: 'Не найдено' });
}

async function handleApi(req, res, url) {
  if (url.pathname.startsWith('/api/auth/')) return handleAuth(req, res, url);

  let user = null;
  if (AUTH()) {
    user = await currentUser(req);
    if (!user) return send(res, 401, { error: 'Войдите через Telegram', auth: true });
    if (user.status === 'blocked') return send(res, 403, blockedBody(user));
    if (!(await hasAccess(user))) return send(res, 403, NOT_MEMBER);
  }

  if (url.pathname.startsWith('/api/admin/')) return handleAdmin(req, res, url, user);

  if (url.pathname === '/api/notifications' && req.method === 'GET') {
    if (!user) return send(res, 200, { items: [], more: false, unread: 0 });
    return send(res, 200, await db.listNotifications(user.id, Number(url.searchParams.get('before')) || 0));
  }
  if (url.pathname === '/api/notifications/read' && req.method === 'POST') {
    const upTo = Number(((await readBody(req)) || {}).upTo);
    if (user && upTo > 0) await db.readNotifications(user.id, upTo);
    if (user) sendTo(user.id, { type: 'notifications' });
    return send(res, 200, { ok: true });
  }

  if (url.pathname === '/api/me' && req.method === 'GET') {
    // продлеваем cookie, чтобы вход не слетал, пока человек пользуется приложением
    const sid = cookies(req)[COOKIE];
    if (sid && user) setSessionCookie(req, res, sid, db.SESSION_DAYS * 86400);
    return send(res, 200, { user, auth: AUTH(), googleMeet: !!googleCfg(), ...(user?.admin && { pendingUsers: await db.countPendingUsers() }) });
  }

  // имя, под которым человека видно в бронях (спрашивается при первом входе), и уведомления в Telegram
  if (url.pathname === '/api/me' && req.method === 'PUT') {
    if (!user) return send(res, 400, { error: 'Вход через Telegram выключен' });
    const body = (await readBody(req)) || {};
    if (typeof body.notify === 'boolean') await db.setNotify(user.id, body.notify);
    if (typeof body.showDesc === 'boolean') await db.setShowDesc(user.id, body.showDesc);
    // Google-адрес для созвонов Google Meet ('' — убрать)
    if (body.googleEmail !== undefined) {
      const email = body.googleEmail === '' ? '' : normEmail(body.googleEmail);
      if (email === null) return send(res, 400, { error: 'Некорректный адрес Google', field: 'googleEmail' });
      await db.setGoogleEmail(user.id, email);
    }
    if (body.remindMin !== undefined) {
      if (!REMIND_MIN.includes(body.remindMin)) return send(res, 400, { error: 'Напоминание — за 0, 5, 10, 15, 30 или 60 минут' });
      await db.setRemind(user.id, body.remindMin);
    }
    if (body.defaultRoom !== undefined) {
      const id = body.defaultRoom;
      if ((id !== null && !(Number.isInteger(id) && id > 0)) || !(await db.setDefaultRoom(user.id, id))) {
        return send(res, 400, { error: 'Такого зала нет или он скрыт' });
      }
    }
    if (body.name !== undefined) {
      const err = await saveFullName(user.id, body.name);
      if (err) return send(res, 400, { error: err, field: 'name' });
    }
    // режим: администратор или обычный пользователь — запоминается, действует во всех вкладках и в боте
    if (typeof body.asUser === 'boolean' && body.asUser !== asUser.has(user.id)) {
      if (!realAdmin(user.id)) return send(res, 403, { error: 'Только для администратора' });
      await db.setAsUser(user.id, body.asUser);
      if (body.asUser) asUser.add(user.id); else asUser.delete(user.id);
      sendTo(user.id, { type: 'role', id: user.id });
    }
    const fresh = setRoles(await db.getUser(user.id));
    return send(res, 200, { user: fresh, ...(fresh.admin && { pendingUsers: await db.countPendingUsers() }) });
  }

  if (url.pathname === '/api/events' && req.method === 'GET') {
    return send(res, 200, { events: (await db.listBookings()).filter(e => visible(user?.id, e)).map(e => viewFor(user?.id, e)) });
  }

  // Команды, которые видно этому человеку: создать { name, kind }, изменить { name?, kind?, ownerId? }, удалить,
  // добавить людей { people }, вступить в публичную, убрать человека (себя — выйти)
  // видимые команды; favorite — в избранном у этого пользователя
  const myTeams = async () => {
    const favs = user ? await db.listFavoriteTeams(user.id) : [];
    // группу команды видят только те, кто может её менять; synced — всем: состав ведёт группа, люди меняются сами
    return (await db.listTeams()).filter(t => teamVisible(user?.id, t))
      .map(t => ({ ...t, favorite: favs.includes(t.id), synced: !!t.chat?.sync,
        chat: !teamManager(user?.id, t) ? undefined : t.chat && { ...t.chat, every: sweepEvery() } }));
  };
  if (url.pathname === '/api/teams' && req.method === 'GET') {
    return send(res, 200, { teams: await myTeams() });
  }
  if (url.pathname.startsWith('/api/teams')) {
    if (!user) return send(res, 400, { error: 'Вход через Telegram выключен' });
    const teamsReply = async status => send(res, status, { teams: await myTeams() });
    const parseTeam = b => {
      const name = b.name === undefined ? undefined : str(b.name, 60).replace(/\s+/g, ' ');
      if (name !== undefined && !name) return ['Укажите название команды'];
      if (b.kind !== undefined && !TEAM_KINDS.includes(b.kind)) return ['Тип команды — public, closed или hidden'];
      return [null, { name, kind: b.kind }];
    };
    if (url.pathname === '/api/teams' && req.method === 'POST') {
      const [terr, t] = parseTeam((await readBody(req)) || {});
      if (terr || !t.name) return send(res, 400, { error: terr || 'Укажите название команды' });
      const r = await db.addTeam(t.name, t.kind || 'public', user.id);
      if (r.exists) return send(res, 409, { error: 'Команда с таким названием уже есть' });
      broadcast({ type: 'teams' });
      return send(res, 201, { team: r.team, teams: await myTeams() });
    }
    const tm = url.pathname.match(/^\/api\/teams\/(\d{1,10})(?:\/(members|join|favorite|chat|sweep|checks)(?:\/(\d{1,10}))?)?$/);
    if (!tm) return send(res, 404, { error: 'Не найдено' });
    const team = await db.getTeam(Number(tm[1]));
    if (!team || !teamVisible(user.id, team)) return send(res, 404, { error: 'Команда не найдена' });
    const [, , sub, personId] = tm;
    // в избранное — любую видимую команду, и «Все» тоже; только для себя, остальные не узнают
    if (sub === 'favorite' && !personId && req.method === 'PUT') {
      const b = (await readBody(req)) || {};
      if (typeof b.on !== 'boolean') return send(res, 400, { error: 'Укажите on: true или false' });
      await db.setTeamFavorite(user.id, team.id, b.on);
      return teamsReply(200);
    }
    if (team.kind === 'all' && !(sub === 'members' && !personId && req.method === 'PATCH')) return send(res, 400, { error: ALL_FIXED });
    // своя группа (и тема) команды для уведомлений о её бронях; пустой chatId — без своей группы.
    // Новую группу проверяем сообщением: не дошло — не сохраняем
    // проверочное сообщение в группу команды: при смене группы и по кнопке «Проверить группу»
    const chatTest = async (chatId, topicId, text, rich) => {
      if (!bot) return 'Бот не подключён';
      try { await bot.send(chatId, text, { threadId: Number(topicId) || undefined, rich }); return null; }
      catch (e) { return `Telegram не принял сообщение: ${e.message.replace(/^sendMessage: /, '')}. Бот добавлен в группу?`; }
    };
    if (sub === 'chat' && !personId && req.method === 'POST') {
      if (!teamManager(user.id, team)) return send(res, 403, { error: 'Проверить группу могут владелец и администратор' });
      if (!team.chat) return send(res, 400, { error: 'У команды нет своей группы' });
      const err = await chatTest(team.chat.id, team.chat.topic,
        `✅ Переговорка: проверка связи. Сюда приходят новые, перенесённые и отменённые брони команды «${esc(team.name)}».\nПроверил: ${esc(user.name)}`,
        RICH.head('✅ Проверка связи') + RICH.p(`Сюда приходят новые, перенесённые и отменённые брони команды «${esc(team.name)}» и напоминания о её встречах.`) +
          RICH.footer(`Проверил(а) ${personRich(user.name, user.id)}`));
      return err ? send(res, 400, { error: err }) : send(res, 200, { ok: true });
    }
    // журнал команды: кого бот добавил и убрал по её группе — владельцу и администратору
    if (sub === 'checks' && !personId && req.method === 'GET') {
      if (!teamManager(user.id, team)) return send(res, 403, { error: 'Журнал команды видят владелец и администратор' });
      return send(res, 200, await db.listGroupChecks({ before: Number(url.searchParams.get('before')) || 0, teamId: team.id }));
    }
    if (sub === 'sweep' && !personId && req.method === 'POST') {
      if (!teamManager(user.id, team)) return send(res, 403, { error: 'Сверить состав с группой могут владелец и администратор' });
      const t = (await db.syncTeams()).find(x => x.id === team.id);
      if (!t) return send(res, 400, { error: 'У команды не включён состав по группе' });
      if (!bot) return send(res, 400, { error: 'Бот не подключён' });
      const r = await sweepTeam(t, true, user.id);
      return send(res, 200, { result: r, teams: await myTeams() });
    }
    if (sub === 'chat' && !personId && req.method === 'PUT') {
      if (!teamManager(user.id, team)) return send(res, 403, { error: 'Группу для уведомлений указывают владелец и администратор' });
      const b = (await readBody(req)) || {};
      const chatId = str(b.chatId, 64), topicId = chatId ? str(b.topicId, 20) : '';
      if (chatId && !/^(-?\d{5,20}|@\w{4,64})$/.test(chatId)) {
        return send(res, 400, { error: 'id группы — число вида -1001234567890 (или @имя публичной группы)' });
      }
      if (topicId && !/^\d{1,12}$/.test(topicId)) return send(res, 400, { error: 'id темы — положительное число' });
      if (chatId && (chatId !== team.chat?.id || topicId !== team.chat?.topic)) {
        const err = await chatTest(chatId, topicId,
          `✅ Переговорка: сюда будут приходить новые, перенесённые и отменённые брони команды «${esc(team.name)}» и напоминания о её встречах.\nНастроил: ${esc(user.name)}`,
          RICH.head('✅ Группа подключена') + RICH.p(`Сюда будут приходить новые встречи команды «${esc(team.name)}», переносы, отмены и напоминания о её встречах.`) +
            RICH.footer(`Подключил(а) ${personRich(user.name, user.id)}`));
        if (err) return send(res, 400, { error: err });
      }
      const sync = typeof b.sync === 'boolean' ? b.sync : !!team.chat?.sync;
      if (chatId && sync && !BOT_SEES.includes(await botGroupStatus(chatId))) {
        return send(res, 400, { error: 'Бот не видит эту группу — состав по ней не сверить. Добавьте бота в группу' });
      }
      const remind = b.remind === undefined ? team.chat?.remind ?? 10 : b.remind;
      if (!REMIND_MIN.includes(remind)) return send(res, 400, { error: 'Напоминание — за 0, 5, 10, 15, 30 или 60 минут' });
      await db.setTeamChat(team.id, chatId, topicId, typeof b.desc === 'boolean' ? b.desc : !!team.chat?.desc, sync, remind);
      broadcast({ type: 'teams' });
      return teamsReply(200);
    }
    // Несколько человек сразу { ids, action }: remove, manager, unmanager; у «Все» — exclude, include.
    // Права — как у действия с одним человеком; если хоть с одним нельзя, не меняется ничего.
    if (sub === 'members' && !personId && req.method === 'PATCH') {
      const b = (await readBody(req)) || {};
      const ids = [...new Set(Array.isArray(b.ids) ? b.ids.map(Number) : [])];
      if (!ids.length || ids.length > 500 || !ids.every(Number.isInteger)) return send(res, 400, { error: 'Выберите, кого изменить' });
      const pick = list => ids.map(id => list.find(m => m.id === id));
      if (team.kind === 'all') {
        if (!['exclude', 'include'].includes(b.action)) return send(res, 400, { error: 'Для «Все» — exclude или include' });
        const on = b.action === 'exclude';
        // себя исключает и возвращает каждый, других — администратор
        const self = ids.length === 1 && pick(on ? team.members : team.excluded)[0]?.tg === Number(user.id);
        if (!self && !teamManager(user.id, team)) return send(res, 403, { error: 'Исключать из «Все» и возвращать других может администратор' });
        if (pick(on ? team.members : team.excluded).some(m => !m)) {
          return send(res, 404, { error: on ? 'Кого-то из выбранных уже нет в «Все»' : 'Кого-то из выбранных нет среди исключённых' });
        }
        await db.setTeamExcluded(team.id, ids, on, user.id);
        broadcast({ type: 'teams' });
        return teamsReply(200);
      }
      if (!['remove', 'manager', 'unmanager'].includes(b.action)) return send(res, 400, { error: 'Действие — remove, manager или unmanager' });
      const ms = pick(team.members);
      if (ms.some(m => !m)) return send(res, 404, { error: 'Кого-то из выбранных уже нет в команде' });
      if (team.owner && ms.some(m => m.tg === team.owner.id)) return send(res, 400, { error: 'Владельца среди выбранных быть не должно' });
      if (b.action === 'remove') {
        const may = m => m.tg === Number(user.id) || teamManager(user.id, team) || (teamStaff(user.id, team) && !m.manager);
        if (!ms.every(may)) {
          return send(res, 403, { error: ms.some(m => m.manager) ? 'Убрать менеджера могут владелец и администратор' : 'Убрать людей могут владелец, менеджеры и администратор' });
        }
        await db.removeTeamMember(team.id, ids);
      } else {
        if (!teamManager(user.id, team)) return send(res, 403, { error: 'Назначать менеджеров могут владелец и администратор' });
        if (b.action === 'manager' && ms.some(m => !m.tg)) return send(res, 400, { error: 'Менеджером можно сделать только того, кто входил в Переговорку' });
        await db.setTeamManager(team.id, ids, b.action === 'manager');
      }
      broadcast({ type: 'teams' });
      return teamsReply(200);
    }
    if (!sub && req.method === 'PUT') {
      if (!teamManager(user.id, team)) return send(res, 403, { error: 'Менять команду могут владелец и администратор' });
      const b = (await readBody(req)) || {};
      const [terr, t] = parseTeam(b);
      if (terr) return send(res, 400, { error: terr });
      const ownerId = b.ownerId === undefined ? undefined : Number(b.ownerId);
      if (ownerId !== undefined && !Number.isInteger(ownerId)) return send(res, 400, { error: 'Некорректный владелец' });
      const r = await db.updateTeam(team.id, { ...t, ownerId });
      if (r.gone) return send(res, 404, { error: 'Команда не найдена' });
      if (r.exists) return send(res, 409, { error: ownerId !== undefined && ownerId !== team.owner?.id && (t.kind ?? team.kind) === 'hidden'
        ? 'У нового владельца уже есть скрытая команда с таким названием — сначала переименуйте' : 'Команда с таким названием уже есть' });
      if (r.notMember) return send(res, 400, { error: 'Владельцем можно сделать только участника команды, который входил в Переговорку' });
      broadcast({ type: 'teams' });
      // название команды — в бронях: обновляем их у всех
      if (t.name && t.name !== team.name) for (const e of (await db.listBookings()).filter(e => e.teams.some(x => x.id === team.id))) broadcastEvent(e);
      return teamsReply(200);
    }
    if (!sub && req.method === 'DELETE') {
      if (!teamManager(user.id, team)) return send(res, 403, { error: 'Удалить команду могут владелец и администратор' });
      const b = (await readBody(req)) || {};
      if (!same(b.confirm, team.name)) return send(res, 400, { error: 'Введите название команды, чтобы подтвердить удаление' });
      const ids = await db.deleteTeam(team.id);
      if (!ids) return send(res, 404, { error: 'Команда не найдена' });
      broadcast({ type: 'teams' });
      if (ids.length) for (const e of (await db.listBookings()).filter(e => ids.includes(e.id))) broadcastEvent(e);
      return teamsReply(200);
    }
    if (sub === 'join' && !personId && req.method === 'POST') {
      if (team.kind !== 'public') return send(res, 403, { error: 'В эту команду добавляют владелец и администратор' });
      await db.joinTeam(team.id, user.id);
      broadcast({ type: 'teams' });
      return teamsReply(200);
    }
    if (sub === 'members' && !personId && req.method === 'POST') {
      if (team.kind !== 'public' && !teamStaff(user.id, team)) return send(res, 403, { error: 'Добавлять в эту команду могут владелец, менеджеры и администратор' });
      const b = (await readBody(req)) || {};
      const people = (Array.isArray(b.people) ? b.people.slice(0, 200) : []).map(parsePerson).filter(Boolean);
      if (!people.length) return send(res, 400, { error: 'Укажите, кого добавить' });
      await db.addTeamMembers(team.id, people, user.id);
      broadcast({ type: 'teams' });
      broadcast({ type: 'directory' });
      return teamsReply(200);
    }
    if (sub === 'members' && personId && req.method === 'PUT') {
      if (!teamManager(user.id, team)) return send(res, 403, { error: 'Назначать менеджеров могут владелец и администратор' });
      const m = team.members.find(x => x.id === Number(personId));
      if (!m) return send(res, 404, { error: 'Такого человека в команде нет' });
      const b = (await readBody(req)) || {};
      if (typeof b.manager !== 'boolean') return send(res, 400, { error: 'Укажите manager: true или false' });
      if (team.owner && m.tg === team.owner.id) return send(res, 400, { error: 'Владелец и так управляет командой' });
      if (b.manager && !m.tg) return send(res, 400, { error: 'Менеджером можно сделать только того, кто входил в Переговорку' });
      await db.setTeamManager(team.id, m.id, b.manager);
      broadcast({ type: 'teams' });
      return teamsReply(200);
    }
    if (sub === 'members' && personId && req.method === 'DELETE') {
      const m = team.members.find(x => x.id === Number(personId));
      if (!m) return send(res, 404, { error: 'Такого человека в команде нет' });
      const self = m.tg === Number(user.id);
      // менеджер убирает обычных участников; менеджеров — владелец и администратор
      if (!self && !teamManager(user.id, team) && !(teamStaff(user.id, team) && !m.manager)) {
        return send(res, 403, { error: m.manager ? 'Убрать менеджера могут владелец и администратор' : 'Убрать человека могут владелец, менеджеры и администратор' });
      }
      if (team.owner && m.tg === team.owner.id) {
        return send(res, 400, { error: self ? 'Сначала передайте команду другому участнику' : 'Владельца не убрать — сначала назначьте другого' });
      }
      await db.removeTeamMember(team.id, m.id);
      broadcast({ type: 'teams' });
      return teamsReply(200);
    }
    return send(res, 404, { error: 'Не найдено' });
  }

  // Залы — для поля «Где» и фильтра; скрытые тоже: у них могут остаться брони
  if (url.pathname === '/api/rooms' && req.method === 'GET') {
    return send(res, 200, { rooms: (await db.listRooms()).map(({ id, name, hidden }) => ({ id, name, hidden })) });
  }

  if (url.pathname === '/api/directory' && req.method === 'GET') {
    return send(res, 200, await db.directory());
  }

  if (url.pathname === '/api/stream' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no', // чтобы nginx не буферизовал поток
    });
    res.write(': connected\n\n');
    clients.set(res, user ? user.id : null);
    req.on('close', () => clients.delete(res));
    return;
  }

  // «Сообщить, если освободится»: свои ожидания, новое (время должно быть занято и ещё не наступить), снять
  if (url.pathname === '/api/watches' && req.method === 'GET') {
    return send(res, 200, { watches: user ? await db.listWatches(user.id) : [] });
  }
  if (url.pathname === '/api/watches' && req.method === 'POST') {
    if (!user) return send(res, 400, { error: 'Вход через Telegram выключен' });
    const b = (await readBody(req)) || {};
    const date = String(b.date || ''), start = Number(b.start), end = Number(b.end);
    if (!validDate(date) || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 1440 || end <= start) {
      return send(res, 400, { error: 'Некорректное время' });
    }
    const [rerr, room] = parseRoom(b.room);
    if (rerr || room === 'online' || room === null) return send(res, 400, { error: 'Ждать можно только зал' });
    const r = await db.addWatch(user.id, { date, start, end, room });
    if (r.past) return send(res, 400, { error: 'Это время уже наступило' });
    if (r.free) return send(res, 409, { error: 'Это время уже свободно — бронируйте', free: true });
    if (r.limit) return send(res, 400, { error: 'Ждать можно не больше 20 освобождений сразу — снимите ненужные' });
    sendTo(user.id, { type: 'watches' });
    return send(res, 201, { watches: await db.listWatches(user.id) });
  }
  let m = url.pathname.match(/^\/api\/watches\/(\d{1,10})$/);
  if (m && req.method === 'DELETE') {
    if (user && await db.removeWatch(user.id, Number(m[1]))) sendTo(user.id, { type: 'watches' });
    return send(res, 200, { watches: user ? await db.listWatches(user.id) : [] });
  }

  // «Напомнить о встрече»: брони, о которых я просил напомнить
  if (url.pathname === '/api/follows' && req.method === 'GET') {
    return send(res, 200, { follows: user ? await db.listFollows(user.id) : [] });
  }

  m = url.pathname.match(/^\/api\/cancel-requests\/(\d{1,10})$/);
  if (m && req.method === 'POST') {
    if (!user) return send(res, 400, { error: 'Вход через Telegram выключен' });
    const { approve, confirm } = (await readBody(req)) || {};
    // в приложении отмена по просьбе, как и обычная, подтверждается вводом темы; в боте хватает кнопки
    if (approve === true) {
      const cr = await db.getCancelRequest(Number(m[1]));
      const ev = cr && cr.kind !== 'move' && await db.getBooking(cr.bookingId);
      if (ev && !same(confirm, ev.title)) return send(res, 400, { error: 'Введите тему встречи, чтобы подтвердить отмену' });
    }
    const r = await decideRequest(user, Number(m[1]), approve === true);
    if (r.error) return send(res, r.status, { error: r.error });
    return send(res, 200, { event: viewFor(user?.id, r.event) });
  }

  m = url.pathname.match(/^\/api\/events\/([\w-]{1,64})(?:\/(cancel-request|move-request|rsvp|follow|end|extend|nudge|meet))?$/);
  if (!m) return send(res, 404, { error: 'Не найдено' });
  const [, id, action] = m;

  if (!action && req.method === 'PUT') {
    const body = await readBody(req);
    const [err, ev] = parseEvent(id, body);
    if (err) return send(res, 400, { error: err });
    const old = await db.getBooking(id);
    if (old?.deleted) return send(res, 410, { error: 'Бронь уже отменена' });
    if (old && !visible(user?.id, old)) return send(res, 404, { error: 'Бронь не найдена' });
    // прислали только текст (старая версия приложения, другой клиент): тот же текст — оформление остаётся, другой — сбрасывается
    if (ev.descriptionHtml === undefined) ev.descriptionHtml = old && old.description === ev.description ? old.descriptionHtml : '';
    if (old && !canEdit(user, old)) {
      return send(res, 403, { error: 'Менять бронь могут автор, тот, кто бронировал, и администратор' });
    }
    const views = evs => evs.map(e => viewFor(user?.id, e));
    // команды можно выбрать только из видных вам; прежние остаются, даже если их уже не видно
    for (const tid of ev.teamIds || []) {
      if (old?.teams.some(x => x.id === tid)) continue;
      const t = await db.getTeam(tid);
      if (!t || !teamVisible(user?.id, t)) return send(res, 400, { error: 'Такой команды нет — выберите другую' });
    }
    // новая повторяющаяся бронь: занятые даты пропускаем, участникам — одно приглашение на всю серию
    if (!old && body.repeat) {
      const [rerr, rep] = parseRepeat(body.repeat, ev.date);
      if (rerr) return send(res, 400, { error: rerr });
      if (id.length > 60) return send(res, 400, { error: 'Слишком длинный id брони' });
      const r = await db.saveSeries(ev, rep, user ? user.id : null);
      if (r.badRoom) return send(res, 400, { error: 'Такого зала нет — выберите другой' });
      if (r.conflict) return send(res, 409, { error: 'Зал занят во все эти дни', conflict: viewFor(user?.id, r.conflict) });
      r.events.forEach(e => broadcastEvent(e, old));
      broadcast({ type: 'directory' });
      notifySaved(r.events[0], r.notify, user, true);
      if (user) {
        const dropped = await Promise.all(r.events.map(e => db.dropOwnWatches(user.id, e)));
        if (dropped.some(Boolean)) sendTo(user.id, { type: 'watches' });
      }
      notifyGroup('created', r.events[0], user, '', r.mention);
      return send(res, 201, { event: viewFor(user?.id, r.events[0]), events: views(r.events), skipped: r.skipped });
    }
    // «эта и следующие» встречи серии — на том же дне недели; перенести на другой день можно только одну встречу
    if (old?.series && body.scope === 'following') {
      if (ev.date !== old.date) return send(res, 400, { error: 'На другой день можно перенести только одну встречу серии' });
      const until = parseUntil(body.until, old.date);
      if (until === undefined) return send(res, 400, { error: 'Некорректная дата окончания' });
      const r = await db.saveSeriesFrom(ev, user ? user.id : null, until);
      if (!r) return send(res, 410, { error: 'Бронь уже отменена' });
      if (r.badRoom) return send(res, 400, { error: 'Такого зала нет — выберите другой' });
      if (r.conflicts) {
        return send(res, 409, {
          error: `Зал занят: ${r.conflicts.map(fmtDate).join(', ')}. Выберите другое время или измените только эту встречу`,
          conflict: viewFor(user?.id, r.conflict), dates: r.conflicts,
        });
      }
      r.events.forEach(e => broadcastEvent(e, old));
      meetAccessLater(r.events);
      broadcast({ type: 'directory' });
      notifyLater(r.events[0].id, {
        old, kind: r.moved ? 'moved' : r.mention.length ? 'invited' : null,
        notify: exceptAsked(r.notify, r.moveDone), mention: r.mention, by: user, all: true,
      });
      movedOnRequest(r.moveDone, r.events, user);
      freedLater();
      return send(res, 200, { event: viewFor(user?.id, r.events[0]), events: views(r.events) });
    }
    const r = await db.saveBooking(ev, user ? user.id : null);
    if (r.badRoom) return send(res, 400, { error: 'Такого зала нет — выберите другой' });
    if (r.conflict) return send(res, 409, { error: 'Зал уже занят', conflict: viewFor(user?.id, r.conflict) });
    broadcastEvent(r.event, old);
    meetAccessLater([r.event]);
    broadcast({ type: 'directory' });
    notifyLater(r.event.id, {
      old, kind: r.created ? 'created' : r.moved ? 'moved' : r.mention.length ? 'invited' : null,
      notify: exceptAsked(r.notify, r.moveDone), mention: r.mention, by: user,
    });
    movedOnRequest(r.moveDone, [r.event], user);
    if (!r.created) freedLater(); // перенос мог освободить чьё-то ожидаемое время
    if (user && await db.dropOwnWatches(user.id, r.event)) sendTo(user.id, { type: 'watches' });
    return send(res, r.created ? 201 : 200, { event: viewFor(user?.id, r.event) });
  }

  // Отмена: только тем, кто может менять бронь, и с вводом темы брони — чтобы не отменить по ошибке
  if (!action && req.method === 'DELETE') {
    const b = (await readBody(req)) || {};
    const ev = await db.getBooking(id);
    if (!ev || !visible(user?.id, ev)) return send(res, 404, { error: 'Бронь не найдена' });
    if (ev.deleted) return send(res, 410, { error: 'Бронь уже отменена' });
    if (!canEdit(user, ev)) return send(res, 403, { error: 'Отменить бронь могут автор, тот, кто бронировал, и администратор — попросите их' });
    if (!same(b.confirm, ev.title)) return send(res, 400, { error: 'Введите тему встречи, чтобы подтвердить отмену' });
    const reason = str(b.reason, 500);
    // «эта и следующие» встречи серии: одно сообщение на всё
    if (ev.series && b.scope === 'following') {
      const until = parseUntil(b.until, ev.date);
      if (until === undefined) return send(res, 400, { error: 'Некорректная дата окончания' });
      const r = await db.cancelSeriesFrom(id, user ? user.id : null, reason, until);
      if (!r) return send(res, 410, { error: 'Бронь уже отменена' });
      const [first, ...more] = r.events;
      const note = !more.length ? ''
        : `отменены ${until ? `встречи серии по ${fmtDate(more.at(-1).date)}` : 'эта и следующие встречи серии'} — ${r.events.length} ${plural(r.events.length, 'встреча', 'встречи', 'встреч')}`;
      afterCancel(first, r.notify, user, [note, reason].filter(Boolean).join('. '), more);
      return send(res, 200, { ok: true, ids: r.events.map(e => e.id) });
    }
    const r = await db.cancelBooking(id, user ? user.id : null, reason);
    if (!r) return send(res, 410, { error: 'Бронь уже отменена' });
    afterCancel(r.event, r.notify, user, reason);
    return send(res, 200, { ok: true, ids: [id] });
  }

  // Идущая встреча: «Закончили» освобождает зал сейчас, «Продлить» — ещё 15 или 30 минут ({ min }), если дальше свободно
  if ((action === 'end' || action === 'extend') && req.method === 'POST') {
    const ev = await db.getBooking(id);
    if (!ev || ev.deleted) return send(res, 410, { error: 'Бронь уже отменена' });
    if (!visible(user?.id, ev)) return send(res, 404, { error: 'Бронь не найдена' });
    if (!canEdit(user, ev)) return send(res, 403, { error: 'Менять бронь могут автор, тот, кто бронировал, и администратор' });
    const now = localNow();
    if (ev.date !== now.date || ev.start > now.min || ev.end <= now.min) return send(res, 400, { error: 'Встреча сейчас не идёт' });
    const min = action === 'extend' ? ((await readBody(req)) || {}).min ?? 15 : 0;
    if (action === 'extend' && ![15, 30].includes(min)) return send(res, 400, { error: 'Продлить можно на 15 или 30 минут' });
    const end = action === 'end' ? Math.max(ev.start + 5, Math.ceil(now.min / 5) * 5) : ev.end + min;
    if (action === 'end' && end >= ev.end) return send(res, 400, { error: 'Встреча и так сейчас закончится' });
    if (end > 1440) return send(res, 400, { error: 'Продлить дальше полуночи нельзя' });
    const r = await db.setBookingEnd(id, end, action === 'end');
    if (!r) return send(res, 410, { error: 'Бронь уже отменена' });
    if (r.conflict) {
      return send(res, 409, { error: `Продлить нельзя: с ${fmtMin(r.conflict.start)} зал занят`, conflict: viewFor(user?.id, r.conflict) });
    }
    broadcastEvent(r.event);
    if (action === 'end') freedLater();
    return send(res, 200, { event: viewFor(user?.id, r.event) });
  }

  // «Напомнить»: автор, тот, кто бронировал, или администратор зовёт выбранных участников ({ people: [id людей] }) —
  // с 15 минут до начала и до конца встречи. Отказавшимся, себе и тем, кого звали меньше 5 минут назад, не шлём
  if (action === 'nudge' && req.method === 'POST') {
    if (!user) return send(res, 400, { error: 'Вход через Telegram выключен' });
    const ev = await db.getBooking(id);
    if (!ev || ev.deleted) return send(res, 410, { error: 'Бронь уже отменена' });
    if (!visible(user.id, ev)) return send(res, 404, { error: 'Бронь не найдена' });
    if (!canEdit(user, ev)) return send(res, 403, { error: 'Напомнить могут автор, тот, кто бронировал, и администратор' });
    const now = localNow();
    if (ev.date !== now.date || ev.start - NUDGE_BEFORE > now.min || ev.end <= now.min) {
      return send(res, 400, { error: 'Напомнить можно за 15 минут до начала и пока встреча идёт' });
    }
    const want = new Set((((await readBody(req)) || {}).people || []).map(Number));
    const list = ev.participants.filter(p => want.has(p.id));
    const tg = await db.tgOfPeople(list.map(p => p.id));
    const t = Date.now(), sent = [], skipped = [];
    for (const p of list) {
      const to = tg.get(p.id);
      const why = p.status === 'declined' ? 'отказался' : to === user.id ? 'это вы' : !to ? 'нет в Telegram'
        : t - (nudged.get(`${id}:${to}`) || 0) < NUDGE_EVERY ? 'уже напомнили' : '';
      if (why) { skipped.push({ id: p.id, name: p.name, why }); continue; }
      nudged.set(`${id}:${to}`, t);
      sent.push({ id: p.id, name: p.name, tg: to, status: p.status });
    }
    const going = ev.start <= now.min;
    const title = going ? 'Вас ждут на встрече' : `Встреча через ${ev.start - now.min} ${plural(ev.start - now.min, 'минуту', 'минуты', 'минут')}`;
    for (const p of sent) {
      informLater([p.tg], { kind: 'nudge', title, event: snap(ev), note: `Напомнил: ${user.name}` },
        `⏰ ${title}\n\n${eventLines(ev)}\n\nНапомнил: ${esc(user.name)}`,
        { force: true, keyboard: p.status === 'pending' ? rsvpKeyboard(ev) : [joinAnyRow(ev), openRow(ev)],
          rich: evRich(ev, {
            head: going ? '⏰ Вас ждут на встрече'
              : `⏰ Встреча ${tgTime(ev.date, ev.start, `через ${ev.start - now.min} ${plural(ev.start - now.min, 'минуту', 'минуты', 'минут')}`)}`,
            people: true, viewer: p.tg, desc: true, footer: `Напомнил(а) ${personRich(user.name, user.id)}`,
          }) });
    }
    return send(res, 200, { sent: sent.map(({ id, name }) => ({ id, name })), skipped });
  }

  // Просьба отменить или перенести чужую бронь: уходит автору и тому, кто бронировал, с кнопками решения.
  // Перенести: { reason, date?, start?, end? } — можно предложить свободное время, тогда автор переносит одной кнопкой
  if ((action === 'cancel-request' || action === 'move-request') && req.method === 'POST') {
    if (!user) return send(res, 400, { error: 'Вход через Telegram выключен' });
    const body = (await readBody(req)) || {};
    const reason = str(body.reason, 500);
    if (!reason) return send(res, 400, { error: 'Напишите причину' });
    const move = action === 'move-request';
    const ev = await db.getBooking(id);
    if (!ev || ev.deleted) return send(res, 410, { error: 'Бронь уже отменена' });
    if (!visible(user.id, ev)) return send(res, 404, { error: 'Бронь не найдена' });
    if (isOwner(user, ev)) return send(res, 400, { error: `Эту бронь вы можете ${move ? 'перенести' : 'отменить'} сами` });
    if (user.admin && !ev.createdBy?.id && !ev.author?.userId) {
      return send(res, 400, { error: `У брони нет владельца в Telegram — ${move ? 'перенесите' : 'отмените'} её сами` });
    }
    let slot = null;
    if (move && body.date != null) {
      const date = String(body.date), start = Number(body.start), end = Number(body.end);
      if (!validDate(date) || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 1440 || end <= start) {
        return send(res, 400, { error: 'Некорректное время' });
      }
      const now = localNow();
      if (date < now.date || (date === now.date && start <= now.min)) return send(res, 400, { error: 'Это время уже прошло' });
      if (date === ev.date && start === ev.start && end === ev.end) return send(res, 400, { error: 'Бронь и так в это время' });
      slot = { date, start, end };
    }
    const r = await db.createCancelRequest(id, user.id, reason, move ? 'move' : 'cancel', slot);
    if (r.gone) return send(res, 410, { error: 'Бронь уже отменена' });
    if (r.past) return send(res, 400, { error: 'Встреча уже прошла' });
    if (r.exists) return send(res, 409, { error: 'Вы уже попросили автора об этой брони — дождитесь решения' });
    if (r.busy) {
      return send(res, 409, { error: `В это время зал занят: ${fmtMin(r.busy.start)}–${fmtMin(r.busy.end)}`, conflict: viewFor(user.id, r.busy) });
    }
    const fresh = await db.getBooking(id);
    broadcastEvent(fresh);
    const req2 = { ...r.request, byName: user.name };
    const sent = await inform(ownersOf(fresh).filter(to => to !== user.id),
      { kind: 'request', title: move ? 'Просят перенести бронь' : 'Просят отменить бронь', event: snap(fresh), note: `${user.name}: ${reason}` },
      requestText(req2, fresh), { keyboard: requestKeyboard(req2, fresh), rich: requestRich(req2, fresh) });
    return send(res, 201, { event: viewFor(user.id, fresh), delivered: sent.length > 0 });
  }

  // Напомнить о чужой встрече, как участнику: { on: true | false }
  if (action === 'follow' && req.method === 'POST') {
    if (!user) return send(res, 400, { error: 'Вход через Telegram выключен' });
    const on = ((await readBody(req)) || {}).on === true;
    const ev = await db.getBooking(id);
    if (!ev || ev.deleted) return send(res, 410, { error: 'Бронь уже отменена' });
    if (on && !visible(user.id, ev)) return send(res, 404, { error: 'Бронь не найдена' });
    if (on) {
      const now = localNow();
      if (ev.date < now.date || (ev.date === now.date && ev.start <= now.min)) return send(res, 400, { error: 'Встреча уже началась' });
      if (isOwner(user, ev) || ev.participants.some(p => Number(p.tg) === user.id)) {
        return send(res, 400, { error: 'Вы и так получите напоминание — вы в этой встрече' });
      }
    }
    await db.setFollow(user.id, id, on);
    sendTo(user.id, { type: 'follows' });
    return send(res, 200, { follows: await db.listFollows(user.id) });
  }

  // Google Meet брони. Ссылку на созвон получает только участник (автор, тот, кто бронировал, администратор зала) —
  // с 15 минут до начала и до конца встречи; сама встреча Google создаётся при первом подключении.
  // { email? } — Google-адрес (запоминается в профиле): с ним Meet пускает без ожидания; { guest: true } — без адреса,
  // тогда в Meet нужно попросить впустить. Нет адреса — 409 { needEmail }. GET — кто подключался (тем, кто меняет бронь)
  if (action === 'meet') {
    if (!user) return send(res, 400, { error: 'Вход через Telegram выключен' });
    let ev = await db.getBooking(id);
    if (!ev || ev.deleted) return send(res, 410, { error: 'Бронь уже отменена' });
    if (!visible(user.id, ev)) return send(res, 404, { error: 'Бронь не найдена' });
    if (req.method === 'GET') {
      if (!canEdit(user, ev)) return send(res, 403, { error: 'Кто подключался, видят автор, тот, кто бронировал, и администратор' });
      return send(res, 200, { joins: await db.listMeetJoins(id) });
    }
    if (req.method !== 'POST') return send(res, 404, { error: 'Не найдено' });
    if (!canSee(user.id, ev)) return send(res, 403, { error: 'Подключиться к созвону могут только участники встречи' });
    if (!ev.meet) return send(res, 400, { error: 'В этой брони нет созвона Google Meet' });
    const cfg = googleCfg();
    if (!cfg) return send(res, 503, { error: 'Google Meet не подключён — попросите администратора подключить его в настройках' });
    const now = localNow();
    const inWindow = e => e.date === now.date && e.start - MEET_BEFORE <= now.min && now.min < e.end;
    // нажали на встрече серии в другой день (календарь открыт не на сегодня) — подключаем к той встрече этой серии,
    // что идёт сейчас: созвон у каждой встречи серии свой
    if (!inWindow(ev) && ev.series) {
      const live = await db.seriesOnDay(ev.series.id, now.date);
      if (live && !live.deleted && live.meet && canSee(user.id, live) && inWindow(live)) ev = live;
    }
    if (ev.date < now.date || (ev.date === now.date && ev.end <= now.min)) return send(res, 400, { error: 'Встреча уже закончилась' });
    if (ev.date > now.date || ev.start - MEET_BEFORE > now.min) {
      const from = fmtMin(Math.max(0, ev.start - MEET_BEFORE));
      return send(res, 400, {
        error: ev.date === now.date ? `Подключиться можно за ${MEET_BEFORE} минут до начала — с ${from}`
          : `Это встреча ${fmtDate(ev.date)} — подключиться можно в этот день с ${from}`,
        early: true,
      });
    }
    const body = (await readBody(req)) || {};
    let email = '';
    if (body.email !== undefined && body.email !== '') {
      email = normEmail(body.email);
      if (!email) return send(res, 400, { error: 'Некорректный адрес Google', field: 'email' });
      if (email !== user.googleEmail) await db.setGoogleEmail(user.id, email);
    } else if (!body.guest) {
      email = user.googleEmail || normEmail(user.person?.email) || '';
      if (!email) return send(res, 409, { needEmail: true, error: 'Укажите адрес Google, с которым вы входите в Google Meet' });
    }
    try {
      const m = await syncMeetAccess(cfg, ev, await ensureMeet(cfg, ev));
      const host = email ? !!(await addMeetMember(cfg, ev.id, m.space, email, isOwner(user, ev))) : false;
      if (m.ended) await db.reopenMeet(ev.id);
      await db.logMeetJoin(ev.id, user.id, email);
      // authuser — открыть Meet сразу под этим аккаунтом, если в браузере их несколько
      const url = email ? `${m.uri}?authuser=${encodeURIComponent(email)}` : m.uri;
      return send(res, 200, { url, email, host });
    } catch (e) {
      if (!(e instanceof gmeet.GoogleError)) throw e;
      console.error('Google Meet:', e.message);
      googleFailed(e).catch(() => {});
      return send(res, 502, { error: e.auth ? 'Google Meet сейчас недоступен — администратор уже знает' : e.message });
    }
  }

  if (action === 'rsvp' && req.method === 'POST') {
    if (!user) return send(res, 400, { error: 'Вход через Telegram выключен' });
    const { answer } = (await readBody(req)) || {};
    if (answer !== 'accepted' && answer !== 'declined') return send(res, 400, { error: 'Ответ — accepted или declined' });
    const ev = await rsvp(user, id, answer);
    if (!ev) return send(res, 404, { error: 'Вы не участник этой встречи' });
    return send(res, 200, { event: viewFor(user.id, ev) });
  }

  send(res, 404, { error: 'Не найдено' });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (food && food.handles(url.pathname)) return await food.handle(req, res, url);
    if (url.pathname === WEBHOOK_PATH && req.method === 'POST') {
      const got = Buffer.from(String(req.headers['x-telegram-bot-api-secret-token'] || ''));
      const want = Buffer.from(bot && botToken ? webhookSecret(botToken) : '');
      if (!want.length || got.length !== want.length || !crypto.timingSafeEqual(got, want)) return send(res, 401, { error: 'Нет доступа' });
      const update = await readBody(req);
      send(res, 200, { ok: true }); // отвечаем сразу: Telegram ждёт ответа и не шлёт следующие обновления
      if (update && typeof update === 'object') bot.handleUpdate(update);
      return;
    }
    if (url.pathname === '/google/callback' && req.method === 'GET') return await googleCallback(req, res, url);
    if (url.pathname === '/healthz') {
      await db.pool.query('select 1');
      return send(res, 200, { ok: true });
    }
    const file = STATIC[url.pathname];
    if (!file || (req.method !== 'GET' && req.method !== 'HEAD')) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Не найдено');
    }
    const body = await fsp.readFile(path.join(__dirname, file[0]));
    res.writeHead(200, { 'Content-Type': file[1], 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch (e) {
    if (!e.status) console.error(e);
    if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : 'Ошибка сервера' });
    else res.end();
  }
});

(async () => {
  if (!process.env.DATABASE_URL) throw new Error('Не задан DATABASE_URL (строка подключения к PostgreSQL)');
  await db.migrate();
  settings = await db.getSettings();
  appointed = new Set(await db.listAppointed());
  asUser = new Set(await db.listAsUser());
  await syncTeamBookings();
  botToken = settings.bot_token || BOT_TOKEN;
  if (botToken) startBot(botToken); // сервер не ждёт бота: при недоступной сети тот подключится позже сам
  else console.warn('BOT_TOKEN не задан: вход выключен, API открыт всем');
  if (botToken && !WEBAPP_URL) console.warn('PUBLIC_URL не https: Mini App и кнопки «Открыть» в боте выключены');
  food = createFood(foodContext());
  // Foodbook не должен мешать броням: не поднялся — Переговорка работает без него
  await food.start().catch(e => { console.error('Foodbook не запустился —', e.message); food = null; });
  server.listen(PORT, HOST, () => console.log(`Переговорка: http://localhost:${PORT}`));
})().catch(e => { console.error(e.message); process.exit(1); });
