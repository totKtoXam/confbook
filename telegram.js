// Telegram: бот (вебхук на https, иначе long polling) — вход, уведомления с кнопками, модерация, бронь сообщением —
// и проверка initData из Mini App.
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
//   onConfirm(code, from) → { name } | { denied: текст } | null (код устарел).
// Кнопки в уведомлениях: onAction(data, from) → { toast, alert, html, keyboard } — ответ всплывашкой
//   и новый текст или новые кнопки сообщения.
// Текст в личке и в группах: onText(message) → true, если сообщение обработано (подтверждение блокировки, бронь).
// Вход и выход участников группы (приходят, только если бот — администратор группы): onMember(chat_member).
// Любое сообщение в группе, не только текст: onGroupMessage(message) — кто пишет, тот в группе.
// webAppUrl (https) — адрес Mini App: кнопка меню бота и кнопки «Открыть».
// webhook { url, secret } — Telegram сам присылает обновления на этот адрес (сервер передаёт их в handleUpdate);
// без него бот опрашивает Telegram (long polling). forcePolling — снять чужой вебхук и опрашивать.
// Клавиатуры описываются строками кнопок: { text, data } | { text, app: url, start? } | { text, url }.
const UPDATES = ['message', 'callback_query', 'chat_member'];

function createBot(token, { isPending, onConfirm, onAction, onText, onMember, onGroupMessage, webAppUrl = '', appName = '', webhook = null, forcePolling = false }) {
  let username = '', id = 0, stopped = false;
  const ctrl = new AbortController();
  const call = (method, params) => api(token, method, params,
    AbortSignal.any ? AbortSignal.any([ctrl.signal, AbortSignal.timeout(65000)]) : AbortSignal.timeout(65000));

  // web_app-кнопки работают только в личке; в группе — ссылка t.me/<бот>[/<appName>]?startapp=<start>: она открывает
  // Mini App прямо в Telegram (у бота в @BotFather должен быть включён Mini App), без start — обычная ссылка
  const appLink = start => `https://t.me/${username}${appName ? '/' + appName : ''}?startapp=${start}`;
  const markup = (rows, group = false) => rows && {
    inline_keyboard: rows.filter(Boolean).map(row => row.filter(Boolean).map(b =>
      b.data ? { text: b.text, callback_data: b.data }
        : b.app ? (webAppUrl && !group ? { text: b.text, web_app: { url: b.app } }
          : { text: b.text, url: group && b.start && username ? appLink(b.start) : b.app })
          : { text: b.text, url: b.url })).filter(row => row.length),
  };

  async function onMessage(m) {
    if (m.chat.type !== 'private' && onGroupMessage) await onGroupMessage(m);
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
        return;
      }
      if (onText) await onText(m);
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
          : r.denied ? r.denied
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

  async function dispatch(u) {
    try {
      if (u.message) await onMessage(u.message);
      else if (u.callback_query) await onCallback(u.callback_query);
      else if (u.chat_member && onMember) await onMember(u.chat_member);
    } catch (e) { console.error('Telegram:', e.message); }
  }

  async function poll() {
    let offset = 0;
    while (!stopped) {
      try {
        const updates = await call('getUpdates', { offset, timeout: 50, allowed_updates: UPDATES });
        for (const u of updates) {
          offset = u.update_id + 1;
          if (stopped) break;
          await dispatch(u);
        }
      } catch (e) {
        if (stopped) break;
        console.error('Telegram: getUpdates:', e.message);
        await sleep(e.code === 409 ? 15000 : 5000); // 409 — этот токен опрашивает другое приложение
      }
    }
  }

  // Сообщение в личку или группу (replyTo — ответом на сообщение); ошибки Telegram пробрасываются.
  // rich — то же оформленным сообщением (Rich HTML, sendRichMessage); не приняли — уходит обычное html
  async function send(chatId, html, { keyboard, threadId, replyTo, rich } = {}) {
    const group = !(Number(chatId) > 0);
    const common = {
      chat_id: chatId,
      ...(threadId && { message_thread_id: threadId }),
      ...(replyTo && { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } }),
      ...(keyboard && { reply_markup: markup(keyboard, group) }),
    };
    if (rich) {
      try { return await call('sendRichMessage', { ...common, rich_message: { html: rich } }); } catch (e) {
        if (e.code === 403) throw e; // бота заблокировали — обычное тоже не дойдёт
        console.error('Telegram: оформленное сообщение не принято —', e.message);
      }
    }
    return call('sendMessage', { ...common, text: html, parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
  }

  return {
    get username() { return username; },
    get id() { return id; },
    async start() {
      // сеть при старте сервера бывает недоступна — повторяем; ответ Telegram с ошибкой (неверный токен) не повторяем
      for (let wait = 5000; ; wait = Math.min(wait * 2, 60000)) {
        try { ({ username, id } = await call('getMe')); break; } catch (e) {
          if (stopped || e.code) throw e;
          console.error(`Telegram: getMe — ${e.message}, повтор через ${wait / 1000} с`);
          await sleep(wait);
        }
      }
      // кнопка слева от поля ввода открывает Mini App; без адреса — обычное меню команд
      await call('setChatMenuButton', {
        menu_button: webAppUrl ? { type: 'web_app', text: 'Календарь', web_app: { url: webAppUrl } } : { type: 'default' },
      }).catch(e => console.error('Telegram: кнопка меню —', e.message));
      if (webhook) {
        await call('setWebhook', { url: webhook.url, secret_token: webhook.secret, allowed_updates: UPDATES });
        return username;
      }
      // Чужой вебхук не снимаем: скорее всего, это боевой сервер, и опрос с этим токеном отнял бы у него сообщения.
      // Снять его можно явно — BOT_WEBHOOK=off.
      const hook = (await call('getWebhookInfo')).url;
      if (hook && !forcePolling) {
        console.error(`Telegram: у бота уже есть вебхук (${hook}) — сообщения получает другой сервер, опрос не запускаю`);
        return username;
      }
      if (hook) await call('deleteWebhook');
      poll();
      return username;
    },
    stop() { stopped = true; ctrl.abort(); },
    // обновление, пришедшее на вебхук (сервер уже проверил секрет)
    handleUpdate: u => { if (!stopped) dispatch(u); },
    send,
    // Короткий запрос к Bot API (например, getChatMember); ошибки пробрасываются
    request: (method, params) => api(token, method, params, AbortSignal.timeout(10000)),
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
