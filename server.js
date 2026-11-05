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

// ============ Настройки ============
const PORT = Number(process.env.PORT) || Number(process.argv[2]) || 5180;
const HOST = process.env.HOST || '0.0.0.0';
const BOT_TOKEN = process.env.BOT_TOKEN || ''; // без токена вход выключен и API открыт всем
// Публичный адрес приложения, со слешем в конце. Mini App и кнопки в боте работают только по https.
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/*$/, '/');
const WEBAPP_URL = PUBLIC_URL.startsWith('https://') ? PUBLIC_URL : '';
const ROOM_NAME = 'Конференц-зал';
const MAX_BODY = 64 * 1024;
const LOGIN_TTL = 10 * 60 * 1000;
const COOKIE = 'cb_sid';
// под префиксом (portal.devexpert.kz/confbook/) cookie не должна уходить соседним приложениям
const COOKIE_PATH = /^https?:\/\//.test(PUBLIC_URL) ? new URL(PUBLIC_URL).pathname : '/';

const COLORS = ['tomato', 'flamingo', 'tangerine', 'banana', 'sage', 'basil', 'peacock', 'blueberry', 'lavender', 'grape', 'graphite'];
const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
};

// ============ Валидация ============
const str = (v, max) => String(v ?? '').trim().slice(0, max);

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
  return [null, {
    id, title, date, start, end,
    description: str(b.description, 5000),
    links, participants,
    author: parsePerson(b.author),
    team: str(b.team, 80),
    color: COLORS.includes(b.color) ? b.color : 'peacock',
  }];
}

// ============ Права ============
// Администраторы — по id Telegram (через запятую); по умолчанию — владелец приложения
const ADMIN_IDS = (process.env.ADMIN_TG_IDS || '757051459').split(',').map(s => Number(s.trim())).filter(Boolean);
const isAdmin = id => ADMIN_IDS.includes(Number(id));

// Менять и отменять бронь могут автор, тот, кто бронировал, и администратор. Без входа (нет токена) — все.
const canEdit = (u, ev) => !u || u.admin || ev.createdBy?.id === u.id || ev.author?.userId === u.id;
// Владелец брони — автор или тот, кто бронировал; администратор чужую бронь может и отменить сам, и попросить отменить
const isOwner = (u, ev) => !!u && (ev.createdBy?.id === u.id || ev.author?.userId === u.id);
// Кому решать по брони: автору и тому, кто бронировал; если их нет в Telegram — администраторам
function ownersOf(ev) {
  const ids = [...new Set([ev.createdBy?.id, ev.author?.userId].filter(Boolean))];
  return ids.length ? ids : ADMIN_IDS;
}
// Подтверждение вводом: регистр, лишние пробелы и @ не важны
const same = (a, b) => String(a ?? '').trim().replace(/\s+/g, ' ').replace(/^@/, '').toLowerCase()
  === String(b ?? '').trim().replace(/\s+/g, ' ').replace(/^@/, '').toLowerCase();
// Что ввести, чтобы заблокировать пользователя: @username, а если его нет — имя
const blockWord = u => (u.username ? '@' + u.username : u.name);

// ============ Настройки администратора ============
// Хранятся в таблице settings; токен бота из настроек важнее BOT_TOKEN из .env
let settings = {};
let botToken = '';
const AUTH = () => !!botToken;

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
  if (r.created) {
    if (isAdmin(r.id)) await db.setUserStatus(r.id, 'approved', r.id);
    else moderate(r.id).catch(e => console.error('Модерация:', e.message));
    broadcast({ type: 'directory' });
    broadcast({ type: 'users' });
  }
  return r;
}

let bot = null;
// блокировка из бота: администратор нажал «Заблокировать» и должен прислать @username
const pendingBlock = new Map(); // id администратора -> { userId, exp }

const botHandlers = {
  isPending: code => { const l = logins.get(code); return !!l && l.exp > Date.now() && !l.userId; },
  async onConfirm(code, from) {
    const l = logins.get(code);
    if (!l || l.exp < Date.now() || l.userId) return null;
    const r = await touchUser(from);
    if (r.status === 'blocked') return { blocked: true };
    l.userId = r.id;
    return { name: (await db.getUser(r.id)).name };
  },
  async onAction(data, from) {
    const me = await db.getUser(from.id);
    if (!me || me.status === 'blocked') return { toast: 'Доступ закрыт администратором', alert: true };
    me.admin = isAdmin(me.id);
    let m;
    if ((m = data.match(/^rsvp:([\w-]{1,64}):([yn])$/))) return botRsvp(me, m[1], m[2] === 'y' ? 'accepted' : 'declined');
    if ((m = data.match(/^cr:(\d+):([ar])$/))) return botDecide(me, Number(m[1]), m[2] === 'a');
    if ((m = data.match(/^mod:(\d+):(ok|block|keep)$/))) return botModerate(me, Number(m[1]), m[2]);
    return null;
  },
  async onText(msg) {
    const u = await db.getUser(msg.from.id);
    if (u && u.status === 'blocked') {
      await bot.notify(msg.chat.id, '⛔ Доступ к Переговорке закрыт администратором.');
      return true;
    }
    const p = pendingBlock.get(msg.from.id);
    if (!p || p.exp < Date.now() || !isAdmin(msg.from.id)) return false;
    const target = await db.getUser(p.userId);
    if (!target) { pendingBlock.delete(msg.from.id); return false; }
    if (!same(msg.text, blockWord(target))) {
      await bot.notify(msg.chat.id,
        `Не совпадает. Чтобы заблокировать, отправьте <code>${esc(blockWord(target))}</code> — или нажмите «Не блокировать».`);
      return true;
    }
    pendingBlock.delete(msg.from.id);
    const n = await doBlock(target.id, msg.from.id);
    await bot.notify(msg.chat.id,
      `⛔ <b>${esc(target.name)}</b> заблокирован.` + (n ? ` Отменено броней: ${n}.` : ' Будущих броней у него не было.'));
    return true;
  },
};

function startBot(token) {
  if (bot) bot.stop();
  bot = token ? createBot(token, { ...botHandlers, webAppUrl: WEBAPP_URL }) : null;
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
const eventUrl = ev => `${WEBAPP_URL}?event=${encodeURIComponent(ev.id)}`;
const openRow = ev => (WEBAPP_URL ? [{ text: 'Открыть в календаре', app: eventUrl(ev) }] : null);

function eventLines(ev) {
  const lines = [`<b>${esc(ev.title)}</b>`, `${fmtDay(ev.date)} · ${fmtMin(ev.start)}–${fmtMin(ev.end)}`, ROOM_NAME];
  const meta = [
    ev.author && `Автор: ${esc(ev.author.name || ev.author.email)}`,
    ev.team && `Команда: ${esc(ev.team)}`,
    ev.participants.length && `Участников: ${ev.participants.length}`,
  ].filter(Boolean);
  if (meta.length) lines.push(meta.join(' · '));
  if (ev.links[0]) lines.push(`<a href="${esc(ev.links[0])}">${esc(ev.links[0])}</a>`);
  return lines.join('\n');
}

// Кнопки ответа на приглашение; выбранный ответ отмечен, второй можно нажать, чтобы передумать
function rsvpKeyboard(ev, status = 'pending') {
  const data = a => `rsvp:${ev.id}:${a}`;
  if (data('y').length > 64) return [openRow(ev)];
  return [[
    { text: status === 'declined' ? 'Приду' : '✅ Приду', data: data('y') },
    { text: status === 'accepted' ? 'Не приду' : '❌ Не приду', data: data('n') },
  ], openRow(ev)];
}

// Новым участникам — приглашение с кнопками ответа, тем, у кого встречу перенесли, — просьба ответить заново.
// Ошибки отправки не мешают сохранению.
function notifySaved(ev, list, by) {
  if (!bot) return;
  const tail = by ? `\n\nОт: ${esc(by.name)}` : '';
  for (const n of list) {
    const head = n.kind === 'moved' ? '🕑 Встречу перенесли — вы придёте?'
      : n.author ? '📅 Вас указали автором встречи' : '📅 Вас пригласили на встречу';
    bot.notify(n.tgId, `${head}\n\n${eventLines(ev)}${tail}`, { keyboard: n.rsvp ? rsvpKeyboard(ev) : [openRow(ev)] });
  }
}

function notifyCancelled(ev, ids, by, reason) {
  if (!bot) return;
  const html = `🚫 Встречу отменили\n\n${eventLines(ev)}` +
    (reason ? `\n\nПричина: ${esc(reason)}` : '') + (by ? `\nОтменил: ${esc(by.name)}` : '');
  for (const id of ids) bot.notify(id, html);
}

// Уведомление в группу (и тему), если администратор её указал
function notifyGroup(kind, ev, by, reason) {
  if (!bot || settings.group_notify !== '1' || !settings.group_chat_id) return;
  const head = { created: '📅 Новая встреча', moved: '🕑 Встречу перенесли', cancelled: '🚫 Встречу отменили' }[kind];
  const html = `${head}\n\n${eventLines(ev)}` +
    (reason ? `\n\nПричина: ${esc(reason)}` : '') + (by ? `\n${kind === 'cancelled' ? 'Отменил' : 'Забронировал'}: ${esc(by.name)}` : '');
  bot.notify(settings.group_chat_id, html, {
    threadId: Number(settings.group_topic_id) || undefined,
    keyboard: kind !== 'cancelled' && WEBAPP_URL ? [[{ text: 'Открыть в календаре', url: eventUrl(ev) }]] : undefined,
  });
}

function cancelRequestText(req, ev) {
  return `🙏 Просят отменить бронь\n\n${eventLines(ev)}\n\nПросит: <b>${esc(req.byName)}</b>\nПричина: ${esc(req.reason)}`;
}

// Отменённую бронь убираем у всех и сообщаем участникам и группе
function afterCancel(ev, notify, by, reason) {
  broadcast({ type: 'delete', id: ev.id });
  notifyCancelled(ev, notify, by, reason);
  notifyGroup('cancelled', ev, by, reason);
}

// Решение по просьбе об отмене — из приложения или кнопкой в боте. Возвращает { error } или { event }.
async function decideRequest(me, id, approve) {
  const req = await db.getCancelRequest(id);
  if (!req) return { status: 404, error: 'Просьба не найдена' };
  const ev = await db.getBooking(req.bookingId);
  if (!canEdit(me, ev)) return { status: 403, error: 'Решать могут автор брони, тот, кто бронировал, и администратор' };
  if (req.by === me.id) return { status: 403, error: 'По своей просьбе решает владелец брони' };
  const r = await db.decideCancelRequest(id, me.id, approve);
  if (!r || r.stale) return { status: 409, error: 'По этой просьбе уже решили', req, event: ev };
  if (approve) {
    afterCancel(r.event, r.notify, me, `по просьбе ${req.byName}: ${req.reason}`);
    bot?.notify(req.by, `✅ Бронь отменили по вашей просьбе\n\n${eventLines(r.event)}\n\nРешение: ${esc(me.name)}`);
  } else {
    broadcast({ type: 'put', event: r.event });
    bot?.notify(req.by, `Бронь оставили\n\n${eventLines(r.event)}\n\nВаша просьба: ${esc(req.reason)}\nРешение: ${esc(me.name)}`);
  }
  return { req, event: r.event };
}

async function botDecide(me, id, approve) {
  const r = await decideRequest(me, id, approve);
  if (!r.req) return { toast: r.error, alert: true };
  const text = cancelRequestText(r.req, r.event);
  if (r.error) return { toast: r.error, html: text + (r.status === 409 ? '\n\nПо просьбе уже решили.' : ''), keyboard: [openRow(r.event)] };
  return {
    toast: approve ? 'Бронь отменена' : 'Бронь оставлена',
    html: text + (approve ? '\n\n✅ Вы отменили бронь.' : '\n\nВы оставили бронь.'),
    keyboard: approve ? undefined : [openRow(r.event)],
  };
}

async function rsvp(me, bookingId, answer) {
  const ev = await db.setRsvp(bookingId, me.id, answer);
  if (!ev) return null;
  broadcast({ type: 'put', event: ev });
  if (answer === 'declined') {
    for (const id of ownersOf(ev)) {
      if (id !== me.id) bot?.notify(id, `❌ <b>${esc(me.name)}</b> не придёт на встречу\n\n${eventLines(ev)}`, { keyboard: [openRow(ev)] });
    }
  }
  return ev;
}

async function botRsvp(me, bookingId, answer) {
  const ev = await rsvp(me, bookingId, answer);
  if (!ev) return { toast: 'Вы больше не участник этой встречи или её отменили', alert: true, keyboard: [] };
  return { toast: answer === 'accepted' ? 'Отметили: придёте' : 'Отметили: не придёте', keyboard: rsvpKeyboard(ev, answer) };
}

// ============ Модерация ============
function moderationText(u) {
  return `👤 Новый пользователь\n\n<b>${esc(u.name)}</b>` + (u.username ? ` · @${esc(u.username)}` : '') +
    `\nid: <code>${u.id}</code>\n\nДоступ у него уже есть. Подтвердите или заблокируйте — при блокировке все его будущие брони отменятся.`;
}
const adminRow = () => (WEBAPP_URL ? [{ text: 'Все пользователи', app: `${WEBAPP_URL}?admin=users` }] : null);
const moderationKeyboard = u => [[
  { text: '✅ Подтвердить', data: `mod:${u.id}:ok` },
  { text: '⛔ Заблокировать', data: `mod:${u.id}:block` },
], adminRow()];

async function moderate(userId) {
  if (!bot) return;
  const u = await db.getUser(userId);
  for (const id of ADMIN_IDS) bot.notify(id, moderationText(u), { keyboard: moderationKeyboard(u) });
}

async function botModerate(me, userId, action) {
  if (!me.admin) return { toast: 'Только для администратора', alert: true };
  const u = await db.getUser(userId);
  if (!u) return { toast: 'Пользователь не найден', alert: true };
  const text = moderationText(u);
  if (action === 'keep') {
    pendingBlock.delete(me.id);
    return u.status === 'pending' ? { html: text, keyboard: moderationKeyboard(u) } : { html: text + statusLine(u) };
  }
  if (u.status !== 'pending' && action === 'ok') return { toast: 'Уже решено', html: text + statusLine(u), keyboard: [adminRow()] };
  if (action === 'ok') {
    await db.setUserStatus(u.id, 'approved', me.id);
    broadcast({ type: 'users' });
    return { toast: 'Подтверждён', html: text + '\n\n✅ Подтверждён.', keyboard: [adminRow()] };
  }
  if (u.status === 'blocked') return { toast: 'Уже заблокирован', html: text + statusLine(u), keyboard: [adminRow()] };
  if (isAdmin(u.id)) return { toast: 'Администратора заблокировать нельзя', alert: true };
  pendingBlock.set(me.id, { userId: u.id, exp: Date.now() + LOGIN_TTL });
  return {
    html: text + `\n\nЧтобы заблокировать, отправьте сюда <code>${esc(blockWord(u))}</code>.`,
    keyboard: [[{ text: 'Не блокировать', data: `mod:${u.id}:keep` }]],
  };
}
const statusLine = u => ({ approved: '\n\n✅ Подтверждён.', blocked: '\n\n⛔ Заблокирован.' }[u.status] || '');

// Блокировка: сессии отзываются, открытые вкладки закрываются, будущие брони отменяются. Возвращает число отменённых броней.
async function doBlock(userId, by) {
  const cancelled = await db.blockUser(userId, by);
  if (!cancelled) return 0;
  const admin = await db.getUser(by);
  for (const c of cancelled) afterCancel(c.event, c.notify, admin, 'пользователь заблокирован');
  for (const [k, v] of initCache) if (v.id === userId) initCache.delete(k);
  for (const [res, id] of clients) {
    if (id === userId) { res.write(`data: ${JSON.stringify({ type: 'blocked' })}\n\n`); res.end(); clients.delete(res); }
  }
  broadcast({ type: 'users' });
  return cancelled.length;
}

// ============ Сессии ============
// initData из Mini App проверяется на каждый запрос — кэшируем результат на 5 минут
const initCache = new Map();
async function userFromInitData(initData) {
  const hit = initCache.get(initData);
  if (hit && hit.exp > Date.now()) return db.getUser(hit.id);
  const u = verifyInitData(botToken, initData);
  if (!u) return null;
  await touchUser(u);
  if (initCache.size > 1000) initCache.clear();
  initCache.set(initData, { id: u.id, exp: Date.now() + 5 * 60000 });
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
function setSessionCookie(req, res, token, maxAge) {
  const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader('Set-Cookie',
    `${COOKIE}=${token}; Path=${COOKIE_PATH}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`);
}

async function currentUser(req) {
  const init = req.headers['x-telegram-init-data'];
  const sid = cookies(req)[COOKIE];
  const u = init ? await userFromInitData(String(init)) : sid ? await db.sessionUser(sid) : null;
  if (u) u.admin = isAdmin(u.id);
  return u;
}

// ============ Живые обновления (SSE) ============
const clients = new Map(); // поток -> id пользователя
function broadcast(msg) {
  const line = `data: ${JSON.stringify(msg)}\n\n`;
  for (const res of clients.keys()) res.write(line);
}
setInterval(() => { for (const res of clients.keys()) res.write(': ping\n\n'); }, 25000).unref();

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

async function handleAuth(req, res, url) {
  if (url.pathname === '/api/auth/start' && req.method === 'POST') {
    if (!bot || !bot.username) return send(res, 503, { error: 'Вход через Telegram не настроен' });
    const code = crypto.randomBytes(16).toString('base64url');
    logins.set(code, { exp: Date.now() + LOGIN_TTL, userId: null });
    return send(res, 200, { code, url: `https://t.me/${bot.username}?start=login_${code}`, bot: bot.username, ttl: LOGIN_TTL });
  }
  if (url.pathname === '/api/auth/poll' && req.method === 'POST') {
    const { code } = (await readBody(req)) || {};
    const l = logins.get(String(code || ''));
    if (!l || l.exp < Date.now()) return send(res, 410, { error: 'Ссылка для входа устарела' });
    if (!l.userId) return send(res, 202, { pending: true });
    logins.delete(code);
    const s = await db.createSession(l.userId);
    setSessionCookie(req, res, s.token, s.maxAge);
    return send(res, 200, { user: await db.getUser(l.userId) });
  }
  if (url.pathname === '/api/auth/webapp' && req.method === 'POST') {
    const { initData } = (await readBody(req)) || {};
    const u = verifyInitData(botToken, String(initData || ''));
    if (!u) return send(res, 401, { error: 'Не удалось проверить данные Telegram' });
    const r = await touchUser(u);
    if (r.status === 'blocked') return send(res, 403, BLOCKED);
    const s = await db.createSession(u.id);
    setSessionCookie(req, res, s.token, s.maxAge);
    return send(res, 200, { user: await db.getUser(u.id) });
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
function adminSettings() {
  return {
    bot: bot?.username || '', botToken: maskToken(botToken), tokenFromEnv: !settings.bot_token && !!BOT_TOKEN,
    groupChatId: settings.group_chat_id || '', groupTopicId: settings.group_topic_id || '',
    groupNotify: settings.group_notify === '1',
  };
}

async function handleAdmin(req, res, url, user) {
  if (!user || !user.admin) return send(res, 403, { error: 'Только для администратора' });

  if (url.pathname === '/api/admin/users' && req.method === 'GET') {
    const users = await db.listUsers();
    return send(res, 200, { users: users.map(u => ({ ...u, admin: isAdmin(u.id) })) });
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
    } else if (action === 'block') {
      if (isAdmin(target.id)) return send(res, 400, { error: 'Администратора заблокировать нельзя' });
      if (!same(confirm, blockWord(target))) return send(res, 400, { error: `Введите ${blockWord(target)}, чтобы подтвердить` });
      cancelled = await doBlock(target.id, user.id);
    } else return send(res, 400, { error: 'Неизвестное действие' });
    const users = await db.listUsers();
    return send(res, 200, { users: users.map(u => ({ ...u, admin: isAdmin(u.id) })), cancelled });
  }

  if (url.pathname === '/api/admin/settings' && req.method === 'GET') return send(res, 200, adminSettings());

  if (url.pathname === '/api/admin/settings' && req.method === 'PUT') {
    const b = (await readBody(req)) || {};
    const chatId = str(b.groupChatId, 64), topicId = str(b.groupTopicId, 20);
    if (chatId && !/^(-?\d{5,20}|@\w{4,64})$/.test(chatId)) {
      return send(res, 400, { error: 'id группы — число вида -1001234567890 (или @имя публичной группы)' });
    }
    if (topicId && !/^\d{1,12}$/.test(topicId)) return send(res, 400, { error: 'id темы — положительное число' });
    if (b.groupNotify && !chatId) return send(res, 400, { error: 'Укажите id группы' });
    await db.setSettings({ group_chat_id: chatId, group_topic_id: topicId, group_notify: b.groupNotify ? '1' : '0' }, user.id);
    settings = await db.getSettings();
    return send(res, 200, adminSettings());
  }

  if (url.pathname === '/api/admin/group-test' && req.method === 'POST') {
    if (!bot) return send(res, 400, { error: 'Бот не подключён' });
    if (!settings.group_chat_id) return send(res, 400, { error: 'Сначала сохраните id группы' });
    try {
      await bot.send(settings.group_chat_id, `✅ Переговорка: уведомления о встречах будут приходить сюда.\nПроверил: ${esc(user.name)}`,
        { threadId: Number(settings.group_topic_id) || undefined });
    } catch (e) {
      return send(res, 400, { error: `Telegram не принял сообщение: ${e.message.replace(/^sendMessage: /, '')}. Бот добавлен в группу?` });
    }
    return send(res, 200, { ok: true });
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
    return send(res, 200, { ...adminSettings(), bot: name });
  }

  send(res, 404, { error: 'Не найдено' });
}

async function handleApi(req, res, url) {
  if (url.pathname.startsWith('/api/auth/')) return handleAuth(req, res, url);

  let user = null;
  if (AUTH()) {
    user = await currentUser(req);
    if (!user) return send(res, 401, { error: 'Войдите через Telegram', auth: true });
    if (user.status === 'blocked') return send(res, 403, BLOCKED);
  }

  if (url.pathname.startsWith('/api/admin/')) return handleAdmin(req, res, url, user);

  if (url.pathname === '/api/me' && req.method === 'GET') {
    // продлеваем cookie, чтобы вход не слетал, пока человек пользуется приложением
    const sid = cookies(req)[COOKIE];
    if (sid && user) setSessionCookie(req, res, sid, db.SESSION_DAYS * 86400);
    return send(res, 200, { user, auth: AUTH(), ...(user?.admin && { pendingUsers: await db.countPendingUsers() }) });
  }

  // имя, под которым человека видно в бронях (спрашивается при первом входе), и уведомления в Telegram
  if (url.pathname === '/api/me' && req.method === 'PUT') {
    if (!user) return send(res, 400, { error: 'Вход через Telegram выключен' });
    const body = (await readBody(req)) || {};
    if (typeof body.notify === 'boolean') await db.setNotify(user.id, body.notify);
    if (body.name !== undefined) {
      const name = str(body.name, 80).replace(/\s+/g, ' ');
      if (!name) return send(res, 400, { error: 'Укажите имя' });
      await db.setDisplayName(user.id, name);
      initCache.clear();
      broadcast({ type: 'names' });
    }
    const fresh = await db.getUser(user.id);
    fresh.admin = user.admin;
    return send(res, 200, { user: fresh });
  }

  if (url.pathname === '/api/events' && req.method === 'GET') {
    return send(res, 200, { events: await db.listBookings() });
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

  let m = url.pathname.match(/^\/api\/cancel-requests\/(\d{1,10})$/);
  if (m && req.method === 'POST') {
    if (!user) return send(res, 400, { error: 'Вход через Telegram выключен' });
    const { approve, confirm } = (await readBody(req)) || {};
    // в приложении отмена по просьбе, как и обычная, подтверждается вводом темы; в боте хватает кнопки
    if (approve === true) {
      const cr = await db.getCancelRequest(Number(m[1]));
      const ev = cr && await db.getBooking(cr.bookingId);
      if (ev && !same(confirm, ev.title)) return send(res, 400, { error: 'Введите тему встречи, чтобы подтвердить отмену' });
    }
    const r = await decideRequest(user, Number(m[1]), approve === true);
    if (r.error) return send(res, r.status, { error: r.error });
    return send(res, 200, { event: r.event });
  }

  m = url.pathname.match(/^\/api\/events\/([\w-]{1,64})(?:\/(cancel-request|rsvp))?$/);
  if (!m) return send(res, 404, { error: 'Не найдено' });
  const [, id, action] = m;

  if (!action && req.method === 'PUT') {
    const [err, ev] = parseEvent(id, await readBody(req));
    if (err) return send(res, 400, { error: err });
    const old = await db.getBooking(id);
    if (old?.deleted) return send(res, 410, { error: 'Бронь уже отменена' });
    if (old && !canEdit(user, old)) {
      return send(res, 403, { error: 'Менять бронь могут автор, тот, кто бронировал, и администратор' });
    }
    const r = await db.saveBooking(ev, user ? user.id : null);
    if (r.conflict) return send(res, 409, { error: 'Зал уже занят', conflict: r.conflict });
    broadcast({ type: 'put', event: r.event });
    broadcast({ type: 'directory' });
    notifySaved(r.event, r.notify, user);
    if (r.created || r.moved) notifyGroup(r.created ? 'created' : 'moved', r.event, user);
    return send(res, r.created ? 201 : 200, { event: r.event });
  }

  // Отмена: только тем, кто может менять бронь, и с вводом темы брони — чтобы не отменить по ошибке
  if (!action && req.method === 'DELETE') {
    const b = (await readBody(req)) || {};
    const ev = await db.getBooking(id);
    if (!ev) return send(res, 404, { error: 'Бронь не найдена' });
    if (ev.deleted) return send(res, 410, { error: 'Бронь уже отменена' });
    if (!canEdit(user, ev)) return send(res, 403, { error: 'Отменить бронь могут автор, тот, кто бронировал, и администратор — попросите их' });
    if (!same(b.confirm, ev.title)) return send(res, 400, { error: 'Введите тему встречи, чтобы подтвердить отмену' });
    const reason = str(b.reason, 500);
    const r = await db.cancelBooking(id, user ? user.id : null, reason);
    if (!r) return send(res, 410, { error: 'Бронь уже отменена' });
    afterCancel(r.event, r.notify, user, reason);
    return send(res, 200, { ok: true });
  }

  // Просьба отменить чужую бронь: уходит автору и тому, кто бронировал, с кнопками «Отменить» и «Оставить»
  if (action === 'cancel-request' && req.method === 'POST') {
    if (!user) return send(res, 400, { error: 'Вход через Telegram выключен' });
    const reason = str(((await readBody(req)) || {}).reason, 500);
    if (!reason) return send(res, 400, { error: 'Напишите причину' });
    const ev = await db.getBooking(id);
    if (!ev || ev.deleted) return send(res, 410, { error: 'Бронь уже отменена' });
    if (isOwner(user, ev)) return send(res, 400, { error: 'Эту бронь вы можете отменить сами' });
    if (user.admin && !ev.createdBy?.id && !ev.author?.userId) {
      return send(res, 400, { error: 'У брони нет владельца в Telegram — отмените её сами' });
    }
    const r = await db.createCancelRequest(id, user.id, reason);
    if (r.gone) return send(res, 410, { error: 'Бронь уже отменена' });
    if (r.past) return send(res, 400, { error: 'Встреча уже прошла' });
    if (r.exists) return send(res, 409, { error: 'Вы уже попросили отменить эту бронь' });
    const fresh = await db.getBooking(id);
    broadcast({ type: 'put', event: fresh });
    const req2 = { ...r.request, byName: user.name };
    const sent = [];
    for (const to of ownersOf(fresh)) {
      if (to === user.id) continue;
      const ok = await bot?.notify(to, cancelRequestText(req2, fresh), {
        keyboard: [[
          { text: 'Отменить бронь', data: `cr:${req2.id}:a` },
          { text: 'Оставить', data: `cr:${req2.id}:r` },
        ], openRow(fresh)],
      });
      if (ok) sent.push(to);
    }
    return send(res, 201, { event: fresh, delivered: sent.length > 0 });
  }

  if (action === 'rsvp' && req.method === 'POST') {
    if (!user) return send(res, 400, { error: 'Вход через Telegram выключен' });
    const { answer } = (await readBody(req)) || {};
    if (answer !== 'accepted' && answer !== 'declined') return send(res, 400, { error: 'Ответ — accepted или declined' });
    const ev = await rsvp(user, id, answer);
    if (!ev) return send(res, 404, { error: 'Вы не участник этой встречи' });
    return send(res, 200, { event: ev });
  }

  send(res, 404, { error: 'Не найдено' });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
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
  botToken = settings.bot_token || BOT_TOKEN;
  if (botToken) startBot(botToken); // сервер не ждёт бота: при недоступной сети тот подключится позже сам
  else console.warn('BOT_TOKEN не задан: вход выключен, API открыт всем');
  if (botToken && !WEBAPP_URL) console.warn('PUBLIC_URL не https: Mini App и кнопки «Открыть» в боте выключены');
  server.listen(PORT, HOST, () => console.log(`Переговорка: http://localhost:${PORT}`));
})().catch(e => { console.error(e.message); process.exit(1); });
