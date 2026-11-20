// Google Meet для броней: вход Google (OAuth 2.0, веб-клиент) и Meet REST API v2.
// Встречи создаются от имени одного Google-аккаунта компании — его подключает администратор в настройках.
// cfg — { clientId, clientSecret, refreshToken }; секреты нигде не печатаются.
'use strict';

const crypto = require('node:crypto');

// создавать встречи и управлять ими + адрес подключённого аккаунта (показываем администратору)
const SCOPE = 'openid email https://www.googleapis.com/auth/meetings.space.created';
const API = 'https://meet.googleapis.com/v2/';
const TIMEOUT = 15000;

class GoogleError extends Error {
  constructor(message, { status = 0, reason = '', auth = false } = {}) {
    super(message);
    Object.assign(this, { status, reason, auth });
  }
}

async function call(url, init) {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT) });
  } catch {
    throw new GoogleError('Google не отвечает — попробуйте ещё раз');
  }
}

async function tokenRequest(params) {
  const r = await call('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    // invalid_grant — доступ отозван или истёк (у приложения в статусе Testing — через 7 дней)
    const auth = j.error === 'invalid_grant' || j.error === 'invalid_client' || j.error === 'unauthorized_client';
    throw new GoogleError(auth ? 'Доступ к Google истёк или отозван — администратору нужно подключить Google заново'
      : `Google не выдал доступ: ${j.error || r.status}`, { status: r.status, reason: j.error || '', auth });
  }
  return j;
}

// Ссылка на вход Google. verifier — PKCE: код из ответа обменяет только наш сервер
function authStart({ clientId, redirectUri }) {
  const state = crypto.randomBytes(16).toString('base64url');
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: SCOPE,
    access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state,
    code_challenge: challenge, code_challenge_method: 'S256',
  });
  return { url, state, verifier };
}

// Код из ответа Google → { refreshToken, email }
async function authFinish({ clientId, clientSecret, redirectUri, code, verifier }) {
  const t = await tokenRequest({
    code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri,
    grant_type: 'authorization_code', code_verifier: verifier,
  });
  if (!t.refresh_token) throw new GoogleError('Google не выдал постоянный доступ — попробуйте подключить ещё раз');
  if (!String(t.scope || '').includes('meetings.space.created')) {
    throw new GoogleError('Не дали доступ к Google Meet — при входе отметьте галочку про встречи Meet');
  }
  // id_token пришёл напрямую от Google по https — подпись не проверяем, нужен только адрес
  let email = '';
  try { email = JSON.parse(Buffer.from(t.id_token.split('.')[1], 'base64url').toString()).email || ''; } catch { /* без адреса */ }
  return { refreshToken: t.refresh_token, email };
}

async function revoke(token) {
  if (!token) return;
  await call('https://oauth2.googleapis.com/revoke', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }),
  }).catch(() => {});
}

// токен доступа живёт час: держим, пока не истечёт (с запасом в минуту)
let cached = { key: '', token: '', exp: 0 };
async function accessToken(cfg) {
  const key = crypto.createHash('sha256').update(cfg.clientId + '\n' + cfg.refreshToken).digest('hex');
  if (cached.key === key && cached.exp > Date.now()) return cached.token;
  const t = await tokenRequest({
    client_id: cfg.clientId, client_secret: cfg.clientSecret, refresh_token: cfg.refreshToken, grant_type: 'refresh_token',
  });
  cached = { key, token: t.access_token, exp: Date.now() + (Number(t.expires_in) || 3600) * 1000 - 60000 };
  return cached.token;
}

async function api(cfg, method, path, body) {
  const r = await call(API + path, {
    method,
    headers: { authorization: 'Bearer ' + await accessToken(cfg), 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const reason = j.error?.details?.find(d => d.reason)?.reason || j.error?.status || '';
    if (r.status === 401) cached = { key: '', token: '', exp: 0 };
    throw new GoogleError(`Google Meet: ${j.error?.message || r.status}`, { status: r.status, reason, auth: r.status === 401 });
  }
  return j;
}

// Новая встреча. TRUSTED (закрытая): без стука входят организация хоста и добавленные участники, остальные просят
// впустить. OPEN (открытая): по ссылке без стука входят все — созвон идёт и без организатора
const access = open => (open ? 'OPEN' : 'TRUSTED');
async function createSpace(cfg, open = false) {
  const s = await api(cfg, 'POST', 'spaces', { config: { accessType: access(open) } });
  return { space: s.name, uri: s.meetingUri, code: s.meetingCode };
}
// Сделать встречу открытой или закрытой
async function setAccess(cfg, space, open) {
  await api(cfg, 'PATCH', `${space}?updateMask=config.accessType`, { config: { accessType: access(open) } });
}

// Участник встречи по Google-адресу: входит без стука; cohost — может впускать и управлять встречей.
// Уже добавлен — не ошибка. Возвращает true, если Google сделал его соорганизатором.
// Соорганизатора Google может не принять (у devexpert.kz проверено: 403 на любой адрес) — тогда просто участник,
// и до перезапуска сервера соорганизатора больше не просим
let cohostDenied = false;
async function addMember(cfg, space, email, cohost = false) {
  const asCohost = cohost && !cohostDenied;
  try {
    await api(cfg, 'POST', `${space}/members`, { email, ...(asCohost && { role: 'COHOST' }) });
    return asCohost;
  } catch (e) {
    if (e.status === 409) return false;
    if (asCohost && (e.status === 400 || e.status === 403)) {
      cohostDenied = true;
      return addMember(cfg, space, email, false);
    }
    throw e;
  }
}

// Завершить идущий созвон у всех. Созвона нет — не ошибка
async function endConference(cfg, space) {
  try {
    await api(cfg, 'POST', `${space}:endActiveConference`, {});
    return true;
  } catch (e) {
    if (e.status === 400 || e.status === 404) return false;
    throw e;
  }
}

module.exports = { SCOPE, GoogleError, authStart, authFinish, revoke, createSpace, setAccess, addMember, endConference };
