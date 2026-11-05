// Бронь сообщением боту — в личке или в группе:
//   Бронь
//   05.11.2025
//   17:00-18:30
//   Тема — необязательно
// Порядок строк не важен, можно и одной строкой. Дата — 05.11.2025, 05.11.25, 05.11, «сегодня», «завтра», «послезавтра»;
// время — 17:00-18:30, 17.00–18.30, с 17 до 18:30. Всё остальное — тема.
'use strict';

const KEY = /^\s*(?:бронь|бронирую|забронировать|забронируй)(?=[\s:.,!]|$)[:.,!]?/iu;
const TIME = /(?:^|[^\d:.])(?:с\s*)?(\d{1,2})(?:[:.](\d{2}))?\s*(?:-|–|—|до)\s*(\d{1,2})(?:[:.](\d{2}))?(?!\d)/iu;
const DATE = /(?<![\d.:/])(\d{1,2})[./](\d{1,2})(?:[./](\d{4}|\d{2}))?(?![\d:])/u;
const WORD_DAY = /(?<![а-яё])(сегодня|послезавтра|завтра)(?![а-яё])/iu;

const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const fmt = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

function realDate(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? ymd(dt) : null;
}

// now — местные дата и минуты зала: { date: 'YYYY-MM-DD', min }.
// Возвращает null — это не бронь, { error } — бронь с ошибкой, иначе { date, start, end, title }.
function parseBookingText(text, now) {
  const src = String(text || '');
  const key = src.match(KEY);
  if (!key) return null;
  let rest = src.slice(key[0].length);

  const t = rest.match(TIME);
  if (!t) return { error: 'Не нашёл время. Напишите, например, 17:00-18:30' };
  rest = rest.replace(t[0], '\n');
  const [h1, m1, h2, m2] = [t[1], t[2] || '0', t[3], t[4] || '0'].map(Number);
  const start = h1 * 60 + m1, end = h2 * 60 + m2;
  if (h1 > 23 || m1 > 59 || h2 > 24 || m2 > 59 || end > 1440) return { error: `Такого времени нет: ${t[0].trim()}` };
  if (end <= start) return { error: `Окончание (${fmt(end)}) должно быть позже начала (${fmt(start)})` };

  let date = null;
  const today = new Date(now.date + 'T00:00:00Z');
  const w = rest.match(WORD_DAY);
  const d = rest.match(DATE);
  if (d) {
    const [day, month] = [Number(d[1]), Number(d[2])];
    let year = d[3] ? Number(d[3].length === 2 ? '20' + d[3] : d[3]) : today.getUTCFullYear();
    date = realDate(year, month, day);
    if (!date) return { error: `Такой даты нет: ${d[0]}` };
    // без года — ближайшая такая дата: в декабре «05.01» — это январь следующего года
    if (!d[3] && date < now.date) date = realDate(++year, month, day);
    rest = rest.replace(d[0], ' ');
  } else if (w) {
    const add = { 'сегодня': 0, 'завтра': 1, 'послезавтра': 2 }[w[1].toLowerCase()];
    date = ymd(new Date(today.getTime() + add * 86400000));
    rest = rest.replace(w[0], ' ');
  } else return { error: 'Не нашёл дату. Напишите, например, 05.11.2025 или «завтра»' };

  if (date < now.date || (date === now.date && end <= now.min)) return { error: 'Это время уже прошло' };

  const title = rest.split(/\r?\n/).map(s => s.replace(/\s+/g, ' ').replace(/^[\s:.,;—–-]+|[\s:.,;—–-]+$/g, '')).filter(Boolean).join(' ');
  return { date, start, end, title: title.slice(0, 200) };
}

module.exports = { parseBookingText };
