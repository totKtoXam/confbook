// Telegram: вход через бота (long polling, вебхук не нужен) и проверка initData из Mini App.
'use strict';

const crypto = require('node:crypto');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
function verifyInitData(token, initData, maxAge = 24 * 60 * 60) {
  if (!token || !initData) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const check = [...params].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  const sign = crypto.createHmac('sha256', secret).update(check).digest('hex');
  if (sign.length !== hash.length || !crypto.timingSafeEqual(Buffer.from(sign), Buffer.from(hash))) return null;
  if (Date.now() / 1000 - Number(params.get('auth_date')) > maxAge) return null;
  try {
    const u = JSON.parse(params.get('user') || 'null');
    return u && Number.isInteger(u.id) ? u : null;
  } catch { return null; }
}

// Бот для входа: сайт выдаёт одноразовый код, человек открывает t.me/<бот>?start=login_<код>
// и подтверждает вход кнопкой. onConfirm(code, from) возвращает имя вошедшего или null, если код устарел.
// webAppUrl (https) — адрес Mini App: кнопка меню бота и кнопка «Открыть» в сообщениях.
function createLoginBot(token, { isPending, onConfirm, webAppUrl = '' }) {
  let username = '';
  const openButton = (text, url = webAppUrl) => (webAppUrl ? [[{ text, web_app: { url } }]] : null);

  async function call(method, params = {}) {
    const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(65000),
    });
    const data = await r.json();
    if (!data.ok) throw Object.assign(new Error(`${method}: ${data.description}`), { code: data.error_code });
    return data.result;
  }

  async function onMessage(m) {
    if (m.chat.type !== 'private' || typeof m.text !== 'string') return;
    const code = (m.text.match(/^\/start\s+login_([\w-]{16,64})$/) || [])[1];
    if (!code) {
      const kb = openButton('Открыть Переговорку');
      await call('sendMessage', {
        chat_id: m.chat.id,
        text: kb
          ? 'Это бот Переговорки — бронирования конференц-зала.\nОткройте календарь кнопкой ниже. Сюда же придут уведомления, когда вас добавят во встречу.'
          : 'Это бот Переговорки — бронирования конференц-зала.\nЧтобы войти, откройте сайт и нажмите «Войти через Telegram».',
        ...(kb && { reply_markup: { inline_keyboard: kb } }),
      });
      return;
    }
    if (!isPending(code)) {
      await call('sendMessage', { chat_id: m.chat.id, text: 'Ссылка для входа устарела. Нажмите «Войти через Telegram» на сайте ещё раз.' });
      return;
    }
    await call('sendMessage', {
      chat_id: m.chat.id,
      text: 'Вход в Переговорку.\nПодтвердите, если это вы только что нажали «Войти через Telegram» в браузере.',
      reply_markup: { inline_keyboard: [[
        { text: 'Подтвердить вход', callback_data: 'login:' + code },
        { text: 'Отмена', callback_data: 'cancel' },
      ]] },
    });
  }

  async function onCallback(q) {
    const msg = q.message;
    const code = (q.data || '').startsWith('login:') ? q.data.slice(6) : null;
    let text;
    if (!code) text = 'Вход отменён.';
    else {
      const name = await onConfirm(code, q.from);
      text = name ? `✅ Вы вошли как <b>${esc(name)}</b>. Можно вернуться в браузер.` : 'Ссылка для входа устарела. Нажмите «Войти через Telegram» на сайте ещё раз.';
    }
    await call('answerCallbackQuery', { callback_query_id: q.id }).catch(() => {});
    if (msg) await call('editMessageText', { chat_id: msg.chat.id, message_id: msg.message_id, text, parse_mode: 'HTML' }).catch(() => {});
  }

  async function poll() {
    let offset = 0;
    for (;;) {
      try {
        const updates = await call('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'callback_query'] });
        for (const u of updates) {
          offset = u.update_id + 1;
          try {
            if (u.message) await onMessage(u.message);
            else if (u.callback_query) await onCallback(u.callback_query);
          } catch (e) { console.error('Telegram:', e.message); }
        }
      } catch (e) {
        console.error('Telegram: getUpdates:', e.message);
        await sleep(e.code === 409 ? 15000 : 5000); // 409 — этот токен опрашивает другое приложение
      }
    }
  }

  return {
    get username() { return username; },
    async start() {
      username = (await call('getMe')).username;
      await call('deleteWebhook').catch(() => {});
      // кнопка слева от поля ввода открывает Mini App; без адреса — обычное меню команд
      await call('setChatMenuButton', {
        menu_button: webAppUrl ? { type: 'web_app', text: 'Календарь', web_app: { url: webAppUrl } } : { type: 'default' },
      }).catch(e => console.error('Telegram: кнопка меню —', e.message));
      poll();
      return username;
    },
    // Сообщение пользователю. Бот может писать только тем, кто его запускал, остальные молча пропускаются.
    async notify(chatId, html, { button, url } = {}) {
      const kb = button && openButton(button, url);
      try {
        await call('sendMessage', {
          chat_id: chatId, text: html, parse_mode: 'HTML',
          link_preview_options: { is_disabled: true },
          ...(kb && { reply_markup: { inline_keyboard: kb } }),
        });
        return true;
      } catch (e) {
        if (e.code !== 403 && e.code !== 400) console.error('Telegram: уведомление —', e.message);
        return false;
      }
    },
  };
}

module.exports = { verifyInitData, createLoginBot, esc };
