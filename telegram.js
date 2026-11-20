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
// Кнопки в уведомлениях: onAction(data, from) → { toast, alert, html, rich, keyboard } — ответ всплывашкой
//   и новый текст или новые кнопки сообщения. Оформленное сообщение (Rich HTML) правится только целиком — rich вместе
//   с keyboard; без rich правится лишь обычное. Только toast — сообщение не меняется.
// Текст в личке и в группах: onText(message) → true, если сообщение обработано (подтверждение блокировки, бронь).
// Вход и выход участников группы (приходят, только если бот — администратор группы): onMember(chat_member).
// Любое сообщение в группе, не только текст: onGroupMessage(message) — кто пишет, тот в группе.
// webAppUrl (https) — адрес Mini App: кнопка меню бота и кнопки «Открыть».
// webhook { url, secret } — Telegram сам присылает обновления на этот адрес (сервер передаёт их в handleUpdate);
// без него бот опрашивает Telegram (long polling). forcePolling — снять чужой вебхук и опрашивать.
// Клавиатуры описываются строками кнопок: { text, data } | { text, app: url, start? } | { text, url }.
const UPDATES = ['message', 'callback_query', 'chat_member'];
const LOGIN_STALE = 'Ссылка для входа устарела. Нажмите «Войти через Telegram» на сайте ещё раз.';

// Второй бот того же сервера (Foodbook) работает только в личке: onPrivate(message) получает все личные сообщения
// (текст, файлы), группы он не слушает; menuButton — подпись кнопки меню, groupCommands: false — без /chatid в группах.
function createBot(token, { isPending, onConfirm, onAction, onText, onMember, onGroupMessage, onPrivate, webAppUrl = '', appName = '', webhook = null,
  forcePolling = false, menuButton = 'Календарь', groupCommands = true, updates = UPDATES }) {
  let username = '', id = 0, stopped = false;
  const ctrl = new AbortController();
  const call = (method, params) => api(token, method, params,
    AbortSignal.any ? AbortSignal.any([ctrl.signal, AbortSignal.timeout(65000)]) : AbortSignal.timeout(65000));

  // web_app-кнопки работают только в личке; в группе — ссылка t.me/<бот>[/<appName>]?startapp=<start>: она открывает
  // Mini App прямо в Telegram (у бота в @BotFather должен быть включён Mini App), без start — обычная ссылка
  const appLink = start => `https://t.me/${username}${appName ? '/' + appName : ''}?startapp=${start}`;
  // кнопка — одна из: { data } (callback), { app } (Mini App), { url }; style — цвет: success | danger | primary
  const kind = (b, group) => (b.data ? { callback_data: b.data }
    : b.app ? (webAppUrl && !group ? { web_app: b.app } : { url: group && b.start && username ? appLink(b.start) : b.app })
      : { url: b.url });
  const rowsOf = rows => (rows || []).filter(Boolean).map(row => row.filter(Boolean)).filter(row => row.length);
  const markup = (rows, group = false) => rows && {
    inline_keyboard: rowsOf(rows).map(row => row.map(b => {
      const k = kind(b, group);
      return { text: b.text, ...(k.web_app ? { web_app: { url: k.web_app } } : k), ...(b.style && { style: b.style }) };
    })),
  };
  // те же кнопки внутри оформленного сообщения: строка — <tg-button-row>, перед подписью <footer>, если она есть
  const attr = s => esc(s).replace(/"/g, '&quot;');
  const richButtons = (rows, group) => rowsOf(rows).map(row => `<tg-button-row>${row.map(b => {
    const k = kind(b, group);
    const [type, a] = k.callback_data ? ['callback_data', `data="${attr(k.callback_data)}"`]
      : k.web_app ? ['web_app', `url="${attr(k.web_app)}"`] : ['url', `url="${attr(k.url)}"`];
    return `<tg-button type="${type}" ${a}${b.style ? ` style="${b.style}"` : ''}>${esc(b.text)}</tg-button>`;
  }).join('')}</tg-button-row>`).join('');
  const withButtons = (rich, rows, group) => {
    const btn = richButtons(rows, group);
    const i = rich.lastIndexOf('<footer>');
    return i >= 0 && /<\/footer>\s*$/.test(rich) ? rich.slice(0, i) + btn + rich.slice(i) : rich + btn;
  };

  async function onMessage(m) {
    if (onPrivate) {
      if (m.chat.type !== 'private') return;
      // вход на сайт через этого бота (Foodbook) — до его собственных сообщений
      const code = isPending && typeof m.text === 'string' && (m.text.match(/^\/start\s+login_([\w-]{16,64})$/) || [])[1];
      if (code) await askLogin(m, code);
      else await onPrivate(m);
      return;
    }
    if (m.chat.type !== 'private' && onGroupMessage) await onGroupMessage(m);
    if (typeof m.text !== 'string') return;
    if (m.chat.type !== 'private') {
      // в группе бот только подсказывает id чата и темы — их вписывают в настройки Переговорки
      // Команда эфемерная (is_ephemeral в setMyCommands): её и ответ видит только тот, кто её ввёл.
      // Пришла обычной (старый клиент) — ответ всё равно пробуем показать только ему (это может бот-администратор
      // группы), не вышло — отвечаем всем, как раньше
      if (/^\/chatid(@\w+)?$/.test(m.text.trim())) {
        const topic = m.is_topic_message && m.message_thread_id;
        const html = `id группы: <code>${m.chat.id}</code>` + (topic ? `\nid темы: <code>${topic}</code>` : '');
        const opts = {
          threadId: topic || undefined,
          rich: `<h3>Чат для Переговорки</h3><table bordered compact><tr><th>id группы</th><td><code>${m.chat.id}</code></td></tr>` +
            (topic ? `<tr><th>id темы</th><td><code>${topic}</code></td></tr>` : '') +
            '</table><footer>Впишите их в настройки Переговорки · видно только вам</footer>',
        };
        if (m.from) {
          try {
            await send(m.chat.id, html, { ...opts, ephemeral: { receiver_user_id: m.from.id },
              ...(m.ephemeral_message_id && { replyEphemeral: m.ephemeral_message_id }) });
            return;
          } catch (e) { if (m.ephemeral_message_id) { console.error('Telegram: ответ на /chatid —', e.message); return; } }
        }
        await send(m.chat.id, html, { ...opts, rich: opts.rich.replace(' · видно только вам', '') });
        return;
      }
      if (onText) await onText(m);
      return;
    }
    const code = (m.text.match(/^\/start\s+login_([\w-]{16,64})$/) || [])[1];
    if (!code) {
      if (onText && await onText(m)) return;
      const kb = webAppUrl ? [[{ text: 'Открыть Переговорку', app: webAppUrl, style: 'primary' }]] : null;
      const text = kb ? 'Откройте календарь кнопкой ниже. Сюда же придут приглашения на встречи.'
        : 'Чтобы войти, откройте сайт и нажмите «Войти через Telegram».';
      await send(m.chat.id, `Это бот Переговорки — бронирования конференц-зала.\n${text}`, {
        keyboard: kb, rich: `<h3>Переговорка</h3><p>Бронирования конференц-зала. ${text}</p>`,
      });
      return;
    }
    await askLogin(m, code);
  }

  // /start login_<код>: просим подтвердить вход на сайте
  async function askLogin(m, code) {
    const where = isPending(code); // «Переговорку» или «Foodbook»
    if (!where) {
      await send(m.chat.id, LOGIN_STALE, { rich: `<h3>Вход через Telegram</h3><p>${LOGIN_STALE}</p>` });
      return;
    }
    const ask = 'Подтвердите, если это вы только что нажали «Войти через Telegram» в браузере.';
    await send(m.chat.id, `Вход в ${where}.\n${ask}`, {
      rich: `<h3>Вход в ${where}</h3><p>${ask}</p>`,
      keyboard: [[{ text: 'Подтвердить вход', data: 'login:' + code, style: 'success' }, { text: 'Отмена', data: 'cancel' }]],
    });
  }

  async function onCallback(q) {
    const msg = q.message, data = q.data || '';
    let res;
    const login = html => ({ html, rich: `<h3>Вход через Telegram</h3><p>${html}</p>` });
    if (data === 'cancel') res = login('Вход отменён.');
    else if (data.startsWith('login:')) {
      const r = await onConfirm(data.slice(6), q.from);
      res = login(!r ? LOGIN_STALE : r.denied ? r.denied : `✅ Вы вошли как <b>${esc(r.name)}</b>. Можно вернуться в браузер.`);
    } else res = (onAction && await onAction(data, q.from)) || { toast: 'Кнопка больше не работает' };

    const group = msg && msg.chat.type !== 'private';
    await call('answerCallbackQuery', {
      callback_query_id: q.id, ...(res.toast && { text: res.toast, show_alert: !!res.alert }),
    }).catch(() => {});
    if (!msg) return;
    // оформленное сообщение правим целиком — его кнопки внутри текста; не приняли — обычным текстом
    if (msg.rich_message && res.rich) {
      try {
        await call('editMessageText', {
          chat_id: msg.chat.id, message_id: msg.message_id, rich_message: { html: withButtons(res.rich, res.keyboard, group) },
        });
        return;
      } catch (e) { console.error('Telegram: правка оформленного сообщения —', e.message); }
      if (!res.html) return;
    }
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
        const list = await call('getUpdates', { offset, timeout: 50, allowed_updates: updates });
        for (const u of list) {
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
  // Кнопки оформленного сообщения — внутри него, у обычного — под ним.
  // ephemeral — EphemeralMessageParameters: сообщение в группе видят только один человек и бот;
  // replyEphemeral — ответ на эфемерное сообщение (команду), его ephemeral_message_id
  async function send(chatId, html, { keyboard, threadId, replyTo, replyEphemeral, rich, ephemeral } = {}) {
    const group = !(Number(chatId) > 0);
    const common = {
      chat_id: chatId,
      ...(threadId && { message_thread_id: threadId }),
      ...(replyTo && { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } }),
      ...(replyEphemeral && { reply_parameters: { ephemeral_message_id: replyEphemeral } }),
      ...(ephemeral && { ephemeral_message_parameters: ephemeral }),
    };
    if (rich) {
      try { return await call('sendRichMessage', { ...common, rich_message: { html: withButtons(rich, keyboard, group) } }); } catch (e) {
        if (e.code === 403) throw e; // бота заблокировали — обычное тоже не дойдёт
        console.error('Telegram: оформленное сообщение не принято —', e.message);
      }
    }
    return call('sendMessage', {
      ...common, ...(keyboard && { reply_markup: markup(keyboard, group) }),
      text: html, parse_mode: 'HTML', link_preview_options: { is_disabled: true },
    });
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
      // в группах — эфемерная /chatid: команду и ответ видит только тот, кто её ввёл
      if (groupCommands) {
        await call('setMyCommands', {
          scope: { type: 'all_group_chats' },
          commands: [{ command: 'chatid', description: 'id группы и темы для Переговорки — видно только вам', is_ephemeral: true }],
        }).catch(e => console.error('Telegram: команды для групп —', e.message));
      }
      await call('setChatMenuButton', {
        menu_button: webAppUrl ? { type: 'web_app', text: menuButton, web_app: { url: webAppUrl } } : { type: 'default' },
      }).catch(e => console.error('Telegram: кнопка меню —', e.message));
      if (webhook) {
        await call('setWebhook', { url: webhook.url, secret_token: webhook.secret, allowed_updates: updates });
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
    // Файл, присланный боту (документ): содержимое Buffer; больше maxBytes — ошибка
    async downloadFile(fileId, maxBytes = 5 * 1024 * 1024) {
      const f = await api(token, 'getFile', { file_id: fileId }, AbortSignal.timeout(15000));
      if (f.file_size > maxBytes) throw new Error('Файл слишком большой');
      const r = await fetch(`https://api.telegram.org/file/bot${token}/${f.file_path}`, { signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`Файл не скачался (${r.status})`);
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > maxBytes) throw new Error('Файл слишком большой');
      return buf;
    },
    // Файл в чат (например, сводка xlsx); caption — обычный HTML
    async sendDocument(chatId, filename, buffer, { caption, type = 'application/octet-stream' } = {}) {
      const form = new FormData();
      form.append('chat_id', String(chatId));
      form.append('document', new Blob([buffer], { type }), filename);
      if (caption) { form.append('caption', caption); form.append('parse_mode', 'HTML'); }
      const r = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, { method: 'POST', body: form, signal: AbortSignal.timeout(30000) });
      const data = await r.json();
      if (!data.ok) throw Object.assign(new Error(`sendDocument: ${data.description}`), { code: data.error_code });
      return data.result;
    },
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
