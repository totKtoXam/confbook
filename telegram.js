// Telegram: бот (long polling, вебхук не нужен) — вход, уведомления с кнопками, модерация — и проверка initData из Mini App.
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

async function api(token, method, params = {}, signal = AbortSignal.timeout(65000)) {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
    signal,
  });
  const data = await r.json();
  if (!data.ok) throw Object.assign(new Error(`${method}: ${data.description}`), { code: data.error_code });
  return data.result;
}

// Проверка токена перед заменой: имя бота или ошибка
async function checkToken(token) {
  return (await api(token, 'getMe', {}, AbortSignal.timeout(10000))).username;
}

// Бот Переговорки.
// Вход: сайт выдаёт одноразовый код, человек открывает t.me/<бот>?start=login_<код> и подтверждает кнопкой.
//   onConfirm(code, from) → { name } | { blocked: true } | null (код устарел).
// Кнопки в уведомлениях: onAction(data, from) → { toast, alert, html, keyboard } — ответ всплывашкой
//   и новый текст или новые кнопки сообщения.
// Текст в личке: onText(message) → true, если сообщение обработано (например, подтверждение блокировки).
// webAppUrl (https) — адрес Mini App: кнопка меню бота и кнопки «Открыть».
// Клавиатуры описываются строками кнопок: { text, data } | { text, app: url } | { text, url }.
function createBot(token, { isPending, onConfirm, onAction, onText, webAppUrl = '' }) {
  let username = '', stopped = false;
  const ctrl = new AbortController();
  const call = (method, params) => api(token, method, params,
    AbortSignal.any ? AbortSignal.any([ctrl.signal, AbortSignal.timeout(65000)]) : AbortSignal.timeout(65000));

  // web_app-кнопки работают только в личке; в группе такая кнопка становится обычной ссылкой
  const markup = (rows, group = false) => rows && {
    inline_keyboard: rows.filter(Boolean).map(row => row.filter(Boolean).map(b =>
      b.data ? { text: b.text, callback_data: b.data }
        : b.app ? (webAppUrl && !group ? { text: b.text, web_app: { url: b.app } } : { text: b.text, url: b.app })
          : { text: b.text, url: b.url })).filter(row => row.length),
  };

  async function onMessage(m) {
    if (typeof m.text !== 'string') return;
    if (m.chat.type !== 'private') {
      // в группе бот только подсказывает id чата и темы — их вписывают в настройки Переговорки
      if (/^\/chatid(@\w+)?$/.test(m.text.trim())) {
        const topic = m.is_topic_message && m.message_thread_id;
        await call('sendMessage', {
          chat_id: m.chat.id, parse_mode: 'HTML',
          ...(topic && { message_thread_id: topic }),
          text: `id группы: <code>${m.chat.id}</code>` + (topic ? `\nid темы: <code>${topic}</code>` : ''),
        });
      }
      return;
    }
    const code = (m.text.match(/^\/start\s+login_([\w-]{16,64})$/) || [])[1];
    if (!code) {
      if (onText && await onText(m)) return;
      const kb = webAppUrl ? [[{ text: 'Открыть Переговорку', app: webAppUrl }]] : null;
      await call('sendMessage', {
        chat_id: m.chat.id,
        text: kb
          ? 'Это бот Переговорки — бронирования конференц-зала.\nОткройте календарь кнопкой ниже. Сюда же придут приглашения на встречи.'
          : 'Это бот Переговорки — бронирования конференц-зала.\nЧтобы войти, откройте сайт и нажмите «Войти через Telegram».',
        ...(kb && { reply_markup: markup(kb) }),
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
      reply_markup: markup([[{ text: 'Подтвердить вход', data: 'login:' + code }, { text: 'Отмена', data: 'cancel' }]]),
    });
  }

  async function onCallback(q) {
    const msg = q.message, data = q.data || '';
    let res;
    if (data === 'cancel') res = { html: 'Вход отменён.' };
    else if (data.startsWith('login:')) {
      const r = await onConfirm(data.slice(6), q.from);
      res = {
        html: !r ? 'Ссылка для входа устарела. Нажмите «Войти через Telegram» на сайте ещё раз.'
          : r.blocked ? '⛔ Доступ к Переговорке закрыт администратором.'
            : `✅ Вы вошли как <b>${esc(r.name)}</b>. Можно вернуться в браузер.`,
      };
    } else res = (onAction && await onAction(data, q.from)) || { toast: 'Кнопка больше не работает' };

    await call('answerCallbackQuery', {
      callback_query_id: q.id, ...(res.toast && { text: res.toast, show_alert: !!res.alert }),
    }).catch(() => {});
    if (!msg) return;
    const group = msg.chat.type !== 'private';
    if (res.html) {
      await call('editMessageText', {
        chat_id: msg.chat.id, message_id: msg.message_id, text: res.html, parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
        ...(res.keyboard && { reply_markup: markup(res.keyboard, group) }),
      }).catch(() => {});
    } else if (res.keyboard) {
      await call('editMessageReplyMarkup', {
        chat_id: msg.chat.id, message_id: msg.message_id, reply_markup: markup(res.keyboard, group),
      }).catch(() => {});
    }
  }

  async function poll() {
    let offset = 0;
    while (!stopped) {
      try {
        const updates = await call('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'callback_query'] });
        for (const u of updates) {
          offset = u.update_id + 1;
          if (stopped) break;
          try {
            if (u.message) await onMessage(u.message);
            else if (u.callback_query) await onCallback(u.callback_query);
          } catch (e) { console.error('Telegram:', e.message); }
        }
      } catch (e) {
        if (stopped) break;
        console.error('Telegram: getUpdates:', e.message);
        await sleep(e.code === 409 ? 15000 : 5000); // 409 — этот токен опрашивает другое приложение
      }
    }
  }

  // Сообщение в личку или группу; ошибки Telegram пробрасываются
  async function send(chatId, html, { keyboard, threadId } = {}) {
    const group = !(Number(chatId) > 0);
    return call('sendMessage', {
      chat_id: chatId, text: html, parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      ...(threadId && { message_thread_id: threadId }),
      ...(keyboard && { reply_markup: markup(keyboard, group) }),
    });
  }

  return {
    get username() { return username; },
    async start() {
      // сеть при старте сервера бывает недоступна — повторяем; ответ Telegram с ошибкой (неверный токен) не повторяем
      for (let wait = 5000; ; wait = Math.min(wait * 2, 60000)) {
        try { username = (await call('getMe')).username; break; } catch (e) {
          if (stopped || e.code) throw e;
          console.error(`Telegram: getMe — ${e.message}, повтор через ${wait / 1000} с`);
          await sleep(wait);
        }
      }
      await call('deleteWebhook').catch(() => {});
      // кнопка слева от поля ввода открывает Mini App; без адреса — обычное меню команд
      await call('setChatMenuButton', {
        menu_button: webAppUrl ? { type: 'web_app', text: 'Календарь', web_app: { url: webAppUrl } } : { type: 'default' },
      }).catch(e => console.error('Telegram: кнопка меню —', e.message));
      poll();
      return username;
    },
    stop() { stopped = true; ctrl.abort(); },
    send,
    // То же, но без ошибок: бот может писать только тем, кто его запускал, остальные молча пропускаются
    async notify(chatId, html, opts) {
      try { return await send(chatId, html, opts); } catch (e) {
        if (e.code !== 403 && e.code !== 400) console.error('Telegram: уведомление —', e.message);
        return false;
      }
    },
  };
}

module.exports = { verifyInitData, createBot, checkToken, esc };
