// Меню ужина: чтение таблицы (Google-таблица по ссылке, файл xlsx или csv) и разбор в дни, категории и блюда.
// Формат — как в таблице «Меню», лист «База меню с вариантами»:
//   День | Категория | Наименование блюда | Вариант (Таңдауға)
//   «День 1» … «День 5» — объединённые ячейки на 5 строк; «Наименование» — основное блюдо, варианты через «/»
//   («Лепешка/Ржаная булочка»); «Вариант» — замены через запятую или точку, «—» — замен нет.
// Колонки ищутся по заголовкам, поэтому их порядок и соседние колонки (сотрудники, черновики) не мешают.
'use strict';

const ExcelJS = require('exceljs');

const MAX_DAYS = 7, MAX_ITEMS = 12, MAX_OPTIONS = 15, MAX_NAME = 120;
const WEEKDAYS = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];

const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const isDash = s => /^[-—–]*$/.test(s);

// CSV (RFC 4180): кавычки, переводы строк внутри ячеек, разделитель — запятая или точка с запятой
function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0];
  const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// xlsx: первый лист с заголовком «Категория»; объединённые ячейки получают значение главной
async function parseXlsx(buf) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const sheets = wb.worksheets.map(ws => {
    const rows = [];
    ws.eachRow({ includeEmpty: true }, (r, n) => {
      const out = [];
      for (let c = 1; c <= Math.min(ws.columnCount, 30); c++) {
        const v = r.getCell(c).value;
        out.push(v == null ? '' : typeof v === 'object' ? (v.richText ? v.richText.map(t => t.text).join('') : v.text ?? v.result ?? '') : String(v));
      }
      rows[n - 1] = out;
    });
    return Array.from(rows, r => r || []);
  });
  return sheets.find(rows => findHeader(rows)) || sheets[0] || [];
}

function findHeader(rows) {
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const h = rows[i].map(c => clean(c).toLowerCase());
    const cat = h.findIndex(c => c.startsWith('категор'));
    const name = h.findIndex(c => c.startsWith('наименование') || c === 'блюдо' || c.startsWith('название'));
    if (cat < 0 || name < 0) continue;
    return {
      row: i, cat, name,
      day: h.findIndex(c => c === 'день' || c.startsWith('день')),
      alt: h.findIndex(c => c.startsWith('вариант') || c.startsWith('замен')),
    };
  }
  return null;
}

// Замены: «Рассольник, Чечевичный суп, Щавелевый суп.Солянка» — запятая, точка с запятой, перевод строки
// или точка перед заглавной. Не режем «(0,300)» и «5 шт.» в конце.
function splitAlternatives(s) {
  return s.split(/;|\n|,(?!\d)|\.(?=\s*[А-ЯЁA-Z«"])/).map(clean).map(x => x.replace(/\.$/, '').trim()).filter(x => x && !isDash(x));
}
// Основное блюдо с выбором внутри: «Лепешка (100 гр)/Ржаная булочка»
const splitMain = s => s.split('/').map(clean).map(x => x.replace(/\.$/, '').trim()).filter(x => x && !isDash(x));

function uniq(list) {
  const seen = new Set();
  return list.filter(x => { const k = x.toLowerCase().replace(/ё/g, 'е').replace(/[.\s]+/g, ' ').trim(); if (seen.has(k)) return false; seen.add(k); return true; });
}

// Номер дня по подписи: «День 3» → 3, «Среда» → 3, «Ср» → 3; иначе null
function dayIndex(label) {
  const s = clean(label).toLowerCase();
  let m = s.match(/(\d+)/);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= MAX_DAYS) return Number(m[1]);
  let i = WEEKDAYS.findIndex(w => s.startsWith(w.slice(0, 4)));
  if (i < 0) i = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].indexOf(s.slice(0, 2));
  return i >= 0 ? i + 1 : null;
}

// Строки таблицы → [{ day: 1..7, label, items: [{ category, options: [основное, …замены] }] }]
function parseRows(rows) {
  const h = findHeader(rows);
  if (!h) throw new Error('Не нашёл заголовок таблицы: нужны колонки «Категория» и «Наименование блюда»');
  const days = new Map();
  let label = '', auto = 0;
  for (const r of rows.slice(h.row + 1)) {
    const cat = clean(r[h.cat]), main = clean(r[h.name]);
    const d = h.day >= 0 ? clean(r[h.day]) : '';
    if (d) label = d;
    if (!cat && !main) { if (h.day < 0) label = ''; continue; }
    if (!label) label = `День ${++auto}`;
    const n = dayIndex(label);
    if (!n) throw new Error(`Не понял день «${label}»: нужен «День 1»…«День 7» или день недели`);
    if (!days.has(n)) days.set(n, { day: n, label, items: [] });
    const day = days.get(n);
    const options = uniq([...splitMain(main), ...(h.alt >= 0 ? splitAlternatives(clean(r[h.alt])) : [])])
      .map(x => x.slice(0, MAX_NAME)).slice(0, MAX_OPTIONS);
    if (!options.length) continue;
    const category = cat || 'Блюдо';
    const same = day.items.find(i => i.category.toLowerCase() === category.toLowerCase());
    if (same) same.options = uniq([...same.options, ...options]).slice(0, MAX_OPTIONS);
    else if (day.items.length < MAX_ITEMS) day.items.push({ category: category.slice(0, 60), options });
  }
  const list = [...days.values()].filter(d => d.items.length).sort((a, b) => a.day - b.day);
  if (!list.length) throw new Error('В таблице нет блюд');
  return list;
}

// Ссылка на Google-таблицу → адрес выгрузки листа в CSV (лист — из gid в ссылке)
function sheetCsvUrl(link) {
  let u;
  try { u = new URL(String(link || '').trim()); } catch { return null; }
  if (u.hostname !== 'docs.google.com') return null;
  const id = (u.pathname.match(/\/spreadsheets\/d\/([\w-]{20,})/) || [])[1];
  if (!id) return null;
  const gid = (u.hash.match(/gid=(\d+)/) || u.search.match(/gid=(\d+)/) || [])[1];
  return `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? '&gid=' + gid : ''}`;
}

const NO_ACCESS = 'Таблица закрыта: откройте в Google доступ «Все, у кого есть ссылка — читатель» или загрузите файл xlsx/csv';

async function fetchSheet(link) {
  const url = sheetCsvUrl(link);
  if (!url) throw new Error('Нужна ссылка на Google-таблицу вида docs.google.com/spreadsheets/d/…');
  let r;
  try { r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(15000) }); } catch { throw new Error('Google-таблица не ответила, попробуйте ещё раз'); }
  const type = r.headers.get('content-type') || '';
  if (r.status === 401 || r.status === 403 || r.status === 404 || type.includes('text/html')) throw new Error(NO_ACCESS);
  if (!r.ok) throw new Error(`Google-таблица ответила ошибкой ${r.status}`);
  return parseRows(parseCsv(await r.text()));
}

// Файл: xlsx по сигнатуре zip, иначе — текст csv
async function parseFile(buf) {
  if (buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b) {
    let rows;
    try { rows = await parseXlsx(buf); } catch { throw new Error('Не удалось прочитать файл xlsx'); }
    return parseRows(rows);
  }
  return parseRows(parseCsv(buf.toString('utf8')));
}

// Проверка меню, присланного из приложения (после правки в предпросмотре)
function cleanItems(items) {
  if (!Array.isArray(items)) return null;
  const out = [];
  for (const it of items.slice(0, MAX_ITEMS)) {
    const category = clean(it && it.category).slice(0, 60);
    const options = uniq((Array.isArray(it && it.options) ? it.options : []).map(clean).filter(Boolean).map(x => x.slice(0, MAX_NAME))).slice(0, MAX_OPTIONS);
    if (category && options.length) out.push({ category, options });
  }
  return out;
}

module.exports = { parseCsv, parseRows, parseFile, fetchSheet, sheetCsvUrl, splitAlternatives, cleanItems, dayIndex };
