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
const { verifyInitData, createLoginBot, esc } = require('./telegram');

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

// ============ Вход через Telegram ============
// код входа живёт 10 минут; после подтверждения в боте браузер забирает по нему сессию
const logins = new Map(); // код -> { exp, userId }
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of logins) if (v.exp < now) logins.delete(k);
}, 60000).unref();

const bot = BOT_TOKEN ? createLoginBot(BOT_TOKEN, {
  webAppUrl: WEBAPP_URL,
  isPending: code => { const l = logins.get(code); return !!l && l.exp > Date.now() && !l.userId; },
  async onConfirm(code, from) {
    const l = logins.get(code);
    if (!l || l.exp < Date.now() || l.userId) return null;
    l.userId = await db.upsertTgUser(from);
    broadcast({ type: 'directory' });
    return (await db.getUser(l.userId)).name;
  },
}) : null;

// ============ Уведомления в Telegram ============
const fmtMin = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
function fmtDay(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const s = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  return s[0].toUpperCase() + s.slice(1);
}

// Тем, кого добавили во встречу (или сделали автором), пишет бот. Ошибки отправки не мешают сохранению.
function notifyAssigned(ev, list, by) {
  if (!bot || !list.length) return;
  const lines = [
    `<b>${esc(ev.title)}</b>`,
    `${fmtDay(ev.date)} · ${fmtMin(ev.start)}–${fmtMin(ev.end)}`,
    ROOM_NAME,
  ];
  const meta = [ev.author && `Автор: ${esc(ev.author.name || ev.author.email)}`, ev.team && `Команда: ${esc(ev.team)}`].filter(Boolean);
  if (meta.length) lines.push(meta.join(' · '));
  if (ev.links[0]) lines.push(`<a href="${esc(ev.links[0])}">${esc(ev.links[0])}</a>`);
  const tail = by ? `\n\nОт: ${esc(by.name)}` : '';
  for (const n of list) {
    const head = n.author ? '📅 Вас указали автором встречи' : '📅 Вас добавили во встречу';
    bot.notify(n.tgId, `${head}\n\n${lines.join('\n')}${tail}`,
      { button: 'Открыть в календаре', url: `${WEBAPP_URL}?event=${encodeURIComponent(ev.id)}` });
  }
}

// initData из Mini App проверяется на каждый запрос — кэшируем результат на 5 минут
const initCache = new Map();
async function userFromInitData(initData) {
  const hit = initCache.get(initData);
  if (hit && hit.exp > Date.now()) return db.getUser(hit.id);
  const u = verifyInitData(BOT_TOKEN, initData);
  if (!u) return null;
  await db.upsertTgUser(u);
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
  if (init) return userFromInitData(String(init));
  const sid = cookies(req)[COOKIE];
  return sid ? db.sessionUser(sid) : null;
}

// ============ Живые обновления (SSE) ============
const clients = new Set();
function broadcast(msg) {
  const line = `data: ${JSON.stringify(msg)}\n\n`;
  for (const res of clients) res.write(line);
}
setInterval(() => { for (const res of clients) res.write(': ping\n\n'); }, 25000).unref();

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
    const u = verifyInitData(BOT_TOKEN, String(initData || ''));
    if (!u) return send(res, 401, { error: 'Не удалось проверить данные Telegram' });
    await db.upsertTgUser(u);
    const s = await db.createSession(u.id);
    setSessionCookie(req, res, s.token, s.maxAge);
    broadcast({ type: 'directory' });
    return send(res, 200, { user: await db.getUser(u.id) });
  }
  if (url.pathname === '/api/auth/logout' && req.method === 'POST') {
    const sid = cookies(req)[COOKIE];
    if (sid) await db.deleteSession(sid);
    res.setHeader('Set-Cookie', `${COOKIE}=; Path=${COOKIE_PATH}; HttpOnly; SameSite=Lax; Max-Age=0`);
    return send(res, 200, { ok: true });
  }
  send(res, 404, { error: 'Не найдено' });
}

async function handleApi(req, res, url) {
  if (url.pathname.startsWith('/api/auth/')) return handleAuth(req, res, url);

  let user = null;
  if (BOT_TOKEN) {
    user = await currentUser(req);
    if (!user) return send(res, 401, { error: 'Войдите через Telegram', auth: true });
  }

  if (url.pathname === '/api/me' && req.method === 'GET') {
    // продлеваем cookie, чтобы вход не слетал, пока человек пользуется приложением
    const sid = cookies(req)[COOKIE];
    if (sid && user) setSessionCookie(req, res, sid, db.SESSION_DAYS * 86400);
    return send(res, 200, { user, auth: !!BOT_TOKEN });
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
    return send(res, 200, { user: await db.getUser(user.id) });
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
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }

  const m = url.pathname.match(/^\/api\/events\/([\w-]{1,64})$/);
  if (m && req.method === 'PUT') {
    const [err, ev] = parseEvent(m[1], await readBody(req));
    if (err) return send(res, 400, { error: err });
    const existed = !!(await db.getBooking(ev.id));
    const r = await db.saveBooking(ev, user ? user.id : null);
    if (r.conflict) return send(res, 409, { error: 'Зал уже занят', conflict: r.conflict });
    broadcast({ type: 'put', event: r.event });
    broadcast({ type: 'directory' });
    notifyAssigned(r.event, r.notify, user);
    return send(res, existed ? 200 : 201, { event: r.event });
  }
  if (m && req.method === 'DELETE') {
    if (!(await db.deleteBooking(m[1]))) return send(res, 404, { error: 'Бронь не найдена' });
    broadcast({ type: 'delete', id: m[1] });
    return send(res, 200, { ok: true });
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
  await db.cleanup();
  setInterval(() => db.cleanup().catch(() => {}), 6 * 3600 * 1000).unref();
  if (bot) {
    try { console.log(`Telegram: бот @${await bot.start()} подключён`); }
    catch (e) { console.error('Telegram: бот не запустился —', e.message); }
  } else {
    console.warn('BOT_TOKEN не задан: вход выключен, API открыт всем');
  }
  if (bot && !WEBAPP_URL) console.warn('PUBLIC_URL не https: Mini App и кнопки «Открыть» в боте выключены');
  server.listen(PORT, HOST, () => console.log(`Переговорка: http://localhost:${PORT}`));
})().catch(e => { console.error(e.message); process.exit(1); });
