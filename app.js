(() => {
  'use strict';

  // ============ Настройки ============
  const PREFS_KEY = 'confbook.prefs.v1';
  const STEP = 15; // шаг выбора времени, мин

  const COLORS = [
    { id: 'tomato', name: 'Красный', c: '#e5484d' },
    { id: 'flamingo', name: 'Розовый', c: '#e93d82' },
    { id: 'tangerine', name: 'Оранжевый', c: '#f76b15' },
    { id: 'banana', name: 'Янтарный', c: '#e2a300' },
    { id: 'sage', name: 'Зелёный', c: '#30a46c' },
    { id: 'basil', name: 'Хвойный', c: '#2b7a4b' },
    { id: 'peacock', name: 'Бирюзовый', c: '#12a594' },
    { id: 'blueberry', name: 'Синий', c: '#3e63dd' },
    { id: 'lavender', name: 'Лавандовый', c: '#8e8cd8' },
    { id: 'grape', name: 'Фиолетовый', c: '#8e4ec6' },
    { id: 'graphite', name: 'Графит', c: '#6f6e77' },
  ];
  const DEFAULT_COLOR = 'blueberry';
  const AV_COLORS = ['#4f46e5', '#d9622b', '#2b7a4b', '#c2410c', '#7c3aed', '#0e7490', '#be185d', '#57534e', '#a16207'];

  const VIEWS = {
    day: { label: 'День', key: 'D' },
    week: { label: 'Неделя', key: 'W' },
    month: { label: 'Месяц', key: 'M' },
    schedule: { label: 'Расписание', key: 'A' },
  };

  const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const MONTHS_SHORT = ['янв.', 'февр.', 'мар.', 'апр.', 'мая', 'июн.', 'июл.', 'авг.', 'сент.', 'окт.', 'нояб.', 'дек.'];
  const WD_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const WD_LONG = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
  const WD_LETTER = ['П', 'В', 'С', 'Ч', 'П', 'С', 'В'];

  // ============ Иконки (Material) ============
  const ICONS = {
    campaign: '<path d="M18 11v2h4v-2h-4zm-2 6.61c.96.71 2.21 1.65 3.2 2.39.4-.53.8-1.07 1.2-1.6-.99-.74-2.24-1.68-3.2-2.4-.4.54-.8 1.08-1.2 1.61zM20.4 5.6c-.4-.53-.8-1.07-1.2-1.6-.99.74-2.24 1.68-3.2 2.4.4.53.8 1.07 1.2 1.6.96-.72 2.21-1.65 3.2-2.4zM4 9c-1.1 0-2 .9-2 2v2c0 1.1.9 2 2 2h1v4h2v-4h1l5 3V6L8 9H4zm11.5 3c0-1.33-.58-2.53-1.5-3.35v6.69c.92-.81 1.5-2.01 1.5-3.34z"/>',
    menu: '<path d="M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z"/>',
    left: '<path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z"/>',
    right: '<path d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/>',
    caret: '<path d="M7 10l5 5 5-5z"/>',
    add: '<path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/>',
    close: '<path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>',
    edit: '<path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/>',
    delete: '<path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>',
    visibility: '<path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/>',
    sync: '<path d="M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46A7.93 7.93 0 0 0 20 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74A7.93 7.93 0 0 0 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4v3z"/>',
    test: '<path d="M19.8 18.4 14 10.67V6.5l1.35-1.69c.26-.33.03-.81-.39-.81H9.04c-.42 0-.65.48-.39.81L10 6.5v4.17L4.2 18.4c-.49.66-.02 1.6.8 1.6h14c.82 0 1.29-.94.8-1.6z"/>',
    save: '<path d="M17 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm-5 16c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3zm3-10H5V5h10v4z"/>',
    visibility_off: '<path d="M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.43-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7zM2 4.27l2.28 2.28.46.46C3.08 8.3 1.78 10.02 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27zM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2zm4.31-.78 3.15 3.15.02-.16c0-1.66-1.34-3-3-3l-.17.01z"/>',
    lock: '<path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z"/>',
    update: '<path d="M21 10.12h-6.78l2.74-2.82c-2.73-2.7-7.15-2.8-9.88-.1-2.73 2.71-2.73 7.08 0 9.79s7.15 2.71 9.88 0C18.32 15.65 19 14.08 19 12.1h2c0 1.98-.88 4.55-2.64 6.29-3.51 3.48-9.21 3.48-12.72 0-3.5-3.47-3.53-9.11-.02-12.58s9.14-3.47 12.65 0L21 3v7.12zM12.5 8v4.25l3.5 2.08-.72 1.21L11 13V8h1.5z"/>',
    event_busy: '<path d="M9.31 17l2.44-2.44L14.19 17l1.06-1.06-2.44-2.44 2.44-2.44L14.19 10l-2.44 2.44L9.31 10l-1.06 1.06 2.44 2.44-2.44 2.44L9.31 17zM19 3h-1V1h-2v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V8h14v11z"/>',
    time: '<path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z"/>',
    notes: '<path d="M3 18h12v-2H3v2zM3 6v2h18V6H3zm0 7h18v-2H3v2z"/>',
    link: '<path d="M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z"/>',
    people: '<path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/>',
    palette: '<path d="M12 3a9 9 0 0 0 0 18c.83 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c2.76 0 5-2.24 5-5 0-4.42-4.03-8-9-8zm-5.5 9c-.83 0-1.5-.67-1.5-1.5S5.67 9 6.5 9 8 9.67 8 10.5 7.33 12 6.5 12zm3-4C8.67 8 8 7.33 8 6.5S8.67 5 9.5 5s1.5.67 1.5 1.5S10.33 8 9.5 8zm5 0c-.83 0-1.5-.67-1.5-1.5S13.67 5 14.5 5s1.5.67 1.5 1.5S15.33 8 14.5 8zm3 4c-.83 0-1.5-.67-1.5-1.5S16.67 9 17.5 9s1.5.67 1.5 1.5-.67 1.5-1.5 1.5z"/>',
    room: '<path d="M12 7V3H2v18h20V7H12zM6 19H4v-2h2v2zm0-4H4v-2h2v2zm0-4H4V9h2v2zm0-4H4V5h2v2zm4 12H8v-2h2v2zm0-4H8v-2h2v2zm0-4H8V9h2v2zm0-4H8V5h2v2zm10 12h-8v-2h2v-2h-2v-2h2v-2h-2V9h8v10zm-2-8h-2v2h2v-2zm0 4h-2v2h2v-2z"/>',
    check: '<path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/>',
    video: '<path d="M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z"/>',
    warn: '<path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/>',
    person: '<path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/>',
    team: '<path d="M6 13c-2.2 0-4 1.8-4 4s1.8 4 4 4 4-1.8 4-4-1.8-4-4-4zm6-10C9.8 3 8 4.8 8 7s1.8 4 4 4 4-1.8 4-4-1.8-4-4-4zm6 10c-2.2 0-4 1.8-4 4s1.8 4 4 4 4-1.8 4-4-1.8-4-4-4z"/>',
    logout: '<path d="M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z"/>',
    telegram: '<path d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z"/>',
    view_day: '<path d="M2 21h19v-3H2v3zM20 8H3c-.55 0-1 .45-1 1v6c0 .55.45 1 1 1h17c.55 0 1-.45 1-1V9c0-.55-.45-1-1-1zM2 3v3h19V3H2z"/>',
    view_week: '<path d="M13 5h-2c-.55 0-1 .45-1 1v12c0 .55.45 1 1 1h2c.55 0 1-.45 1-1V6c0-.55-.45-1-1-1zm7 0h-2c-.55 0-1 .45-1 1v12c0 .55.45 1 1 1h2c.55 0 1-.45 1-1V6c0-.55-.45-1-1-1zM6 5H4c-.55 0-1 .45-1 1v12c0 .55.45 1 1 1h2c.55 0 1-.45 1-1V6c0-.55-.45-1-1-1z"/>',
    view_month: '<path d="M3 3v8h8V3H3zm6 6H5V5h4v4zm-6 4v8h8v-8H3zm6 6H5v-4h4v4zm4-16v8h8V3h-8zm6 6h-4V5h4v4zm-6 4v8h8v-8h-8zm6 6h-4v-4h4v4z"/>',
    view_agenda: '<path d="M20 13H3c-.55 0-1 .45-1 1v6c0 .55.45 1 1 1h17c.55 0 1-.45 1-1v-6c0-.55-.45-1-1-1zm0-10H3c-.55 0-1 .45-1 1v6c0 .55.45 1 1 1h17c.55 0 1-.45 1-1V4c0-.55-.45-1-1-1z"/>',
    calendar: '<path d="M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 16H5V10h14v10zM9 14H7v-2h2v2zm4 0h-2v-2h2v2zm4 0h-2v-2h2v2zm-8 4H7v-2h2v2zm4 0h-2v-2h2v2zm4 0h-2v-2h2v2z"/>',
    event: '<path d="M17 12h-5v5h5v-5zM16 1v2H8V1H6v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2h-1V1h-2zm3 18H5V8h14v11z"/>',
    share: '<path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z"/>',
    bell_none: '<path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2zm-2 1H8v-6c0-2.48 1.51-4.5 4-4.5s4 2.02 4 4.5v6z"/>',
    bell_on: '<path d="M7.58 4.08 6.15 2.65C3.75 4.48 2.17 7.3 2.03 10.5h2c.15-2.65 1.51-4.97 3.55-6.42zm12.39 6.42h2c-.15-3.2-1.73-6.02-4.12-7.85l-1.42 1.43c2.02 1.45 3.39 3.77 3.54 6.42zM18 11c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2v-5zm-6 11c.14 0 .27-.01.4-.04.65-.14 1.18-.58 1.44-1.18.1-.24.15-.5.15-.78h-4c.01 1.1.9 2 2.01 2z"/>',
    bell: '<path d="M12 22c1.1 0 2-.9 2-2h-4a2 2 0 0 0 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4a1.5 1.5 0 0 0-3 0v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z"/>',
    star_border: '<path d="M22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.63-7.03L22 9.24zM12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.04 4.38.38-3.32 2.88 1 4.28L12 15.4z"/>',
    star: '<path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/>',
    help: '<path d="M11 18h2v-2h-2v2zm1-16C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm0-14c-2.21 0-4 1.79-4 4h2c0-1.1.9-2 2-2s2 .9 2 2c0 2-3 1.75-3 5h2c0-2.25 3-2.5 3-5 0-2.21-1.79-4-4-4z"/>',
    shield: '<path d="M12 1 3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z"/>',
    block: '<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zM4 12c0-4.42 3.58-8 8-8 1.85 0 3.55.63 4.9 1.69L5.69 16.9A7.9 7.9 0 0 1 4 12zm8 8c-1.85 0-3.55-.63-4.9-1.69L18.31 7.1A7.9 7.9 0 0 1 20 12c0 4.42-3.58 8-8 8z"/>',
    alarm: '<path d="m22 5.72-4.6-3.86-1.29 1.53 4.6 3.86L22 5.72zM7.88 3.39 6.6 1.86 2 5.71l1.29 1.53 4.59-3.85zM12.5 8H11v6l4.75 2.85.75-1.23-4-2.37V8zM12 4c-4.97 0-9 4.03-9 9s4.02 9 9 9c4.97 0 9-4.03 9-9s-4.03-9-9-9zm0 16c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z"/>',
    add_home: '<path d="M18 1.01 8 1c-1.1 0-2 .9-2 2v3h2V5h10v14H8v-1H6v3c0 1.1.9 2 2 2h10c1.1 0 2-.9 2-2V3c0-1.1-.9-1.99-2-1.99zM10 15h2V8H5v2h3.59L3 15.59 4.41 17 10 11.41z"/>',
    copy: '<path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/>',
    repeat: '<path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z"/>',
    more_time: '<path d="M10 8v6l4.7 2.9.8-1.2-4-2.4V8z"/><path d="M17.92 12A6.957 6.957 0 0 1 11 20c-3.9 0-7-3.1-7-7s3.1-7 7-7c.7 0 1.37.1 2 .29V4.23c-.64-.15-1.31-.23-2-.23-5 0-9 4-9 9s4 9 9 9 9-4 9-9c0-.34-.02-.67-.06-1h-2.02z"/><path d="M20 5V2h-2v3h-3v2h3v3h2V7h3V5z"/>',
    bolt: '<path d="M11 21h-1l1-7H7.5c-.58 0-.57-.32-.38-.66.19-.34.05-.08.07-.12C8.48 10.94 10.42 7.54 13 3h1l-1 7h3.5c.49 0 .56.33.47.51l-.07.15C12.96 17.55 11 21 11 21z"/>',
    key: '<path d="M12.65 10A5.99 5.99 0 0 0 7 6c-3.31 0-6 2.69-6 6s2.69 6 6 6a5.99 5.99 0 0 0 5.65-4H17v4h4v-4h2v-4H12.65zM7 14c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2z"/>',
    badge: '<path d="M20 7h-5V4c0-1.1-.9-2-2-2h-2c-1.1 0-2 .9-2 2v3H4c-1.1 0-2 .9-2 2v11c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V9c0-1.1-.9-2-2-2zM9 12c.83 0 1.5.67 1.5 1.5S9.83 15 9 15s-1.5-.67-1.5-1.5S8.17 12 9 12zm3 6H6v-.75c0-1 2-1.5 3-1.5s3 .5 3 1.5V18zm1-9h-2V4h2v5zm5 7.5h-4V15h4v1.5zm0-3h-4V12h4v1.5z"/>',
    tune: '<path d="M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z"/>',
    person_remove: '<path d="M14 8c0-2.21-1.79-4-4-4S6 5.79 6 8s1.79 4 4 4 4-1.79 4-4zm3 2v2h6v-2h-6zM2 18v2h16v-2c0-2.66-5.33-4-8-4s-8 1.34-8 4z"/>',
    history: '<path d="M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.95 8.95 0 0 0 13 21a9 9 0 0 0 0-18zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z"/>',
    undo: '<path d="M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z"/>',
    redo: '<path d="M18.4 10.6C16.55 8.99 14.15 8 11.5 8c-4.65 0-8.58 3.03-9.96 7.22L3.9 16c1.05-3.19 4.05-5.5 7.6-5.5 1.95 0 3.73.72 5.12 1.88L13 16h9V7l-3.6 3.6z"/>',
    text_fields: '<path d="M2.5 4v3h5v12h3V7h5V4h-13zm19 5h-9v3h3v7h3v-7h3V9z"/>',
    title: '<path d="M5 4v3h5.5v12h3V7H19V4z"/>',
    h1: '<text x="12" y="17" text-anchor="middle" font-size="12" font-weight="700" font-family="inherit" fill="currentColor">H1</text>', h2: '<text x="12" y="17" text-anchor="middle" font-size="12" font-weight="700" font-family="inherit" fill="currentColor">H2</text>', h3: '<text x="12" y="17" text-anchor="middle" font-size="12" font-weight="700" font-family="inherit" fill="currentColor">H3</text>',
    bold: '<path d="M15.6 10.79c.97-.67 1.65-1.77 1.65-2.79 0-2.26-1.75-4-4-4H7v14h7.04c2.09 0 3.71-1.7 3.71-3.79 0-1.52-.86-2.82-2.15-3.42zM10 6.5h3c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5h-3v-3zm3.5 9H10v-3h3.5c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5z"/>',
    italic: '<path d="M10 4v3h2.21l-3.42 8H6v3h8v-3h-2.21l3.42-8H18V4z"/>',
    underline: '<path d="M12 17c3.31 0 6-2.69 6-6V3h-2.5v8c0 1.93-1.57 3.5-3.5 3.5S8.5 12.93 8.5 11V3H6v8c0 3.31 2.69 6 6 6zm-7 2v2h14v-2H5z"/>',
    strike: '<path d="M10 19h4v-3h-4v3zM5 4v3h5v3h4V7h5V4H5zM3 14h18v-2H3v2z"/>',
    marker: '<path d="M18.5 1.15c-.53 0-1.04.19-1.43.58l-5.81 5.82 5.65 5.65 5.82-5.81c.77-.78.77-2.04 0-2.83l-2.84-2.83c-.39-.39-.89-.58-1.39-.58zM10.3 8.5l-5.96 5.96c-.78.78-.78 2.04.02 2.85C3.14 18.54 1.9 19.77.67 21h5.66l.86-.86c.78.76 2.03.75 2.81-.02l5.95-5.96L10.3 8.5z"/>',
    code: '<path d="M9.4 16.6 4.8 12l4.6-4.6L8 6l-6 6 6 6 1.4-1.4zm5.2 0 4.6-4.6-4.6-4.6L16 6l6 6-6 6-1.4-1.4z"/>',
    format_clear: '<path d="M3.27 5 2 6.27l6.97 6.97L6.5 19h3l1.57-3.66L16.73 21 18 19.73 3.55 5.27 3.27 5zM6 5v.18L8.82 8h2.4l-.72 1.68 2.1 2.1L14.21 8H20V5H6z"/>',
    quote: '<path d="M6 17h3l2-4V7H5v6h3zm8 0h3l2-4V7h-6v6h3z"/>',
    hr: '<path d="M3 11h18v2H3z"/>',
    list_bullet: '<path d="M4 10.5c-.83 0-1.5.67-1.5 1.5s.67 1.5 1.5 1.5 1.5-.67 1.5-1.5-.67-1.5-1.5-1.5zm0-6c-.83 0-1.5.67-1.5 1.5S3.17 7.5 4 7.5 5.5 6.83 5.5 6 4.83 4.5 4 4.5zm0 12c-.83 0-1.5.68-1.5 1.5s.68 1.5 1.5 1.5 1.5-.68 1.5-1.5-.67-1.5-1.5-1.5zM7 19h14v-2H7v2zm0-6h14v-2H7v2zm0-8v2h14V5H7z"/>',
    list_number: '<path d="M2 17h2v.5H3v1h1v.5H2v1h3v-4H2v1zm1-9h1V4H2v1h1v3zm-1 3h1.8L2 13.1v.9h3v-1H3.2L5 10.9V10H2v1zm5-6v2h14V5H7zm0 14h14v-2H7v2zm0-6h14v-2H7v2z"/>',
    checklist: '<path d="M22 7h-9v2h9V7zm0 8h-9v2h9v-2zM5.54 11 2 7.46l1.41-1.41 2.12 2.12 4.24-4.24 1.41 1.41L5.54 11zm0 8L2 15.46l1.41-1.41 2.12 2.12 4.24-4.24 1.41 1.41L5.54 19z"/>',
    search: '<path d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/>',
  };
  const icon = (name, size = 24) => `<svg class="ic" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${ICONS[name]}</svg>`;

  // ============ Утилиты ============
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const today = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const wdi = d => (d.getDay() + 6) % 7; // понедельник = 0
  const startOfWeek = d => addDays(d, -wdi(d));
  const sameDay = (a, b) => ymd(a) === ymd(b);
  const nowMin = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  const ceilTo = (v, s) => Math.ceil(v / s) * s;
  const floorTo = (v, s) => Math.floor(v / s) * s;
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plural = (n, one, few, many) => {
    const a = n % 10, b = n % 100;
    return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 10 || b >= 20) ? few : many;
  };
  const hash = s => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); };

  const fmtT = m => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
  const fmtDur = d => {
    const h = Math.floor(d / 60), m = d % 60;
    return [h && `${h} ч`, m && `${m} мин`].filter(Boolean).join(' ') || '0 мин';
  };
  const fmtDateLong = d =>
    `${WD_LONG[wdi(d)]}, ${d.getDate()} ${MONTHS_GEN[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`;
  const tzLabel = () => {
    const off = -new Date().getTimezoneOffset(), a = Math.abs(off);
    return `GMT${off >= 0 ? '+' : '-'}${pad(Math.floor(a / 60))}${a % 60 ? ':' + pad(a % 60) : ''}`;
  };
  const hourPx = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hour')) || 48;

  function parseTime(s) {
    const m = String(s).trim().replace(/[.\-\s]/g, ':').match(/^(\d{1,2})(?::?(\d{2}))?$/);
    if (!m) return null;
    const h = +m[1], mm = m[2] ? +m[2] : 0;
    if (h === 24 && mm === 0) return 1440;
    if (h > 23 || mm > 59) return null;
    return h * 60 + mm;
  }

  function normUrl(raw) {
    let s = String(raw || '').trim();
    if (!s) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s;
    try {
      const u = new URL(s);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      if (!u.hostname.includes('.') && u.hostname !== 'localhost') return null;
      return u.href;
    } catch { return null; }
  }
  function prettyUrl(u) {
    try {
      const x = new URL(u);
      const s = x.host.replace(/^www\./, '') + (x.pathname !== '/' ? x.pathname : '') + x.search;
      return s.length > 52 ? s.slice(0, 51) + '…' : s;
    } catch { return u; }
  }
  function confName(u) {
    try {
      const h = new URL(u).hostname;
      if (h === 'meet.google.com') return 'Google Meet';
      if (h === 'zoom.us' || h.endsWith('.zoom.us')) return 'Zoom';
      if (h.startsWith('teams.')) return 'Microsoft Teams';
      if (h.startsWith('telemost.yandex')) return 'Яндекс Телемост';
      if (h.includes('jitsi') || h === 'meet.jit.si') return 'Jitsi';
    } catch { /* not a url */ }
    return null;
  }
  function linkify(text) {
    return esc(text).replace(/https?:\/\/[^\s<]+/g, m => {
      const trail = (m.match(/[.,;:!?)]+$/) || [''])[0];
      const url = trail ? m.slice(0, -trail.length) : m;
      return `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>${trail}`;
    });
  }

  // ============ Участники ============
  function parsePerson(raw) {
    const s = String(raw || '').trim();
    if (!s) return null;
    const m = s.match(/^(.*?)\s*<([^>]+)>$/);
    if (m) return { name: m[1].trim().replace(/^"|"$/g, ''), email: m[2].trim() };
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) || /^@\w{3,}$/.test(s)) return { name: '', email: s }; // email или @username
    return { name: s, email: '' };
  }
  const personLabel = p => p.name || p.email;
  const samePerson = (a, b) =>
    (a.email && b.email) ? a.email.toLowerCase() === b.email.toLowerCase()
      : (!a.email && !b.email && a.name.toLowerCase() === b.name.toLowerCase());
  function initials(s) {
    const clean = s.replace(/^@/, '').replace(/[@<].*$/, '').trim();
    const parts = clean.split(/[\s._-]+/).filter(Boolean);
    return ((parts[0]?.[0] || '?') + (parts[1]?.[0] || '')).toUpperCase();
  }
  function avatar(p, size) {
    const label = personLabel(p) || '?';
    return `<span class="avatar" aria-hidden="true" style="--a:${AV_COLORS[hash(label.toLowerCase()) % AV_COLORS.length]};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.4)}px">${esc(initials(label))}</span>`;
  }
  // справочник участников и команды приходят с сервера готовыми (отдельные таблицы в БД)
  function knownPeople() {
    return state.people;
  }
  // избранные — сверху, дальше как пришли с сервера («Все», затем недавно выбранные)
  function knownTeams() {
    return [...state.teams.filter(t => t.favorite), ...state.teams.filter(t => !t.favorite)];
  }
  // «@ив» находит и @ivan, и Ивана
  const matches = (p, s) => p.name.toLowerCase().includes(s.replace(/^@/, '')) || p.email.toLowerCase().includes(s);

  // ============ Telegram Mini App ============
  const tg = window.Telegram && window.Telegram.WebApp;
  const inTg = !!(tg && tg.initData);
  let homeScreen = ''; // unsupported | unknown | missed | added — есть ли ярлык Mini App на главном экране
  function me() {
    const sp = state.me && state.me.person;
    if (sp) return { id: sp.id, name: sp.name, email: sp.email };
    const u = inTg && tg.initDataUnsafe && tg.initDataUnsafe.user;
    if (!u) return null;
    return { name: [u.first_name, u.last_name].filter(Boolean).join(' '), email: u.username ? '@' + u.username : '' };
  }
  // Как бронь связана со мной: mine — я автор или бронировал; going / invited / declined — я участник
  // и ответил «приду», ещё не ответил, ответил «не приду»; other — чужая. Без входа все брони «мои».
  function relation(e) {
    const u = state.me;
    if (!u) return 'mine';
    const p = u.person;
    const isMe = x => !!(x && ((p && x.id === p.id) || (x.tg && Number(x.tg) === u.id)));
    if (e.createdBy?.id === u.id || e.author?.userId === u.id || isMe(e.author)) return 'mine';
    const pp = e.participants.find(isMe);
    if (!pp) return 'other';
    return pp.status === 'pending' ? 'invited' : pp.status === 'declined' ? 'declined' : 'going';
  }
  const REL = {
    mine: { icon: 'star', label: 'Моя бронь' },
    going: { icon: 'check', label: 'Я участник' },
    invited: { icon: 'help', label: 'Позвали — жду ответа' },
    declined: { icon: 'close', label: 'Я не приду' },
    other: { icon: '', label: 'Чужая бронь' },
  };
  const relMark = (rel, size = 12) => (REL[rel].icon ? `<span class="ev-mark">${icon(REL[rel].icon, size)}</span>` : '');
  // менять и отменять бронь могут автор, тот, кто бронировал, и администратор
  const canEdit = e => !state.me || state.me.admin || e.createdBy?.id === state.me.id || e.author?.userId === state.me.id;
  const myRequest = e => state.me && (e.requests || []).find(r => Number(r.by) === state.me.id);

  function syncTgBack() {
    if (!inTg) return;
    if (layers.length) tg.BackButton.show();
    else tg.BackButton.hide();
  }
  // лёгкая отдача в Telegram: selection — переключение, light/medium — нажатие
  function haptic(kind = 'selection') {
    try {
      if (!inTg || !tg.HapticFeedback) return;
      if (kind === 'selection') tg.HapticFeedback.selectionChanged();
      else tg.HapticFeedback.impactOccurred(kind);
    } catch { /* старый клиент */ }
  }

  // ============ Хранилище ============
  const colorOf = id => (COLORS.find(c => c.id === id) || COLORS.find(c => c.id === DEFAULT_COLOR)).c;
  const validEvent = e => e && typeof e.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date)
    && Number.isFinite(e.start) && Number.isFinite(e.end) && e.end > e.start;
  // hidden — чужая бронь: сервер присылает только время, автора и участников
  const normalizeEvent = e => ({
    ...e,
    hidden: !!e.hidden,
    title: e.hidden ? 'Занято' : String(e.title || ''),
    description: String(e.description || ''),
    descriptionHtml: e.hidden ? '' : String(e.descriptionHtml || ''),
    links: Array.isArray(e.links) ? e.links.filter(u => normUrl(u)) : [],
    participants: Array.isArray(e.participants) ? e.participants.filter(p => p && personLabel(p)) : [],
    author: e.author && personLabel(e.author) ? e.author : null,
    ...(() => {
      const teams = Array.isArray(e.teams) ? e.teams.filter(t => t && Number.isInteger(t.id)).map(t => ({ id: t.id, name: String(t.name || '') }))
        : Number.isInteger(e.teamId) ? [{ id: e.teamId, name: String(e.team || '') }] : [];
      return { teams, teamIds: teams.map(t => t.id), team: teams.map(t => t.name).join(', '), teamId: teams[0]?.id ?? null };
    })(),
    color: e.hidden ? 'graphite' : COLORS.some(c => c.id === e.color) ? e.color : DEFAULT_COLOR,
    room: e.room && Number.isInteger(e.room.id) ? { id: e.room.id, name: String(e.room.name || '') } : null,
  });

  // Брони общие и живут на сервере (node server.js), сюда приходят вживую.
  // Без сервера страница не работает: показываем «Нет связи» и переподключаемся сами.
  try { localStorage.removeItem('confbook.events.v1'); } catch { /* брони старого локального режима */ }

  async function api(method, url, body) {
    const headers = {};
    if (body) headers['Content-Type'] = 'application/json';
    if (inTg) headers['X-Telegram-Init-Data'] = tg.initData;
    let r;
    try { r = await fetch(url, { method, headers, body: body && JSON.stringify(body), cache: 'no-store' }); }
    catch { throw new Error('Нет связи с сервером'); }
    const data = await r.json().catch(() => ({}));
    if (r.status === 403 && data.blocked) showBlocked(data.error);
    if (!r.ok) throw Object.assign(new Error(data.error || `Ошибка сервера (${r.status})`), { status: r.status, data });
    return data;
  }

  // Кнопка ждёт ответа сервера: крутится индикатор, нажать второй раз нельзя
  function setBusy(btn, on) {
    if (!btn) return;
    btn.disabled = on;
    btn.classList.toggle('loading', on);
    if (on) btn.setAttribute('aria-busy', 'true'); else btn.removeAttribute('aria-busy');
  }

  function upsertLocal(ev) {
    const i = state.events.findIndex(e => e.id === ev.id);
    if (i >= 0) state.events[i] = ev; else state.events.push(ev);
  }
  // при пересечении на сервере бросает ошибку со status 409 и data.conflict.
  // extra — repeat (новая серия) или scope: 'following' (эта и следующие встречи серии); тогда в ответе events и skipped
  async function putEvent(ev, extra) {
    const r = await api('PUT', 'api/events/' + encodeURIComponent(ev.id), { ...ev, ...extra });
    const evs = (r.events || [r.event]).map(normalizeEvent);
    evs.forEach(upsertLocal);
    return { event: normalizeEvent(r.event), events: evs, skipped: r.skipped || [] };
  }
  // Отмена брони: сервер просит ввести тему (confirm) и сохраняет причину; бронь остаётся в базе с отметкой.
  // scope: 'following' — эта и следующие встречи серии (until — по эту дату)
  async function removeEvent(id, { confirm, reason, scope, until } = {}) {
    const r = await api('DELETE', 'api/events/' + encodeURIComponent(id), { confirm, reason, scope, until })
      .catch(e => { if (e.status !== 404 && e.status !== 410) throw e; });
    const ids = r?.ids || [id];
    state.events = state.events.filter(e => !ids.includes(e.id));
    return ids.length;
  }

  // пока открыт попап или редактор, сетку не перерисовываем — иначе пропадёт черновик
  let staleView = false;
  function refresh() {
    if (layers.length || evDrag) { staleView = true; renderSidebar(); } else render();
    renderBadges();
    if (notifView) notifView.draw();
  }

  // Сервер не отвечает: экран «Нет связи», повтор каждые 10 с, сразу — по кнопке, при появлении сети
  // и возврате на вкладку. Ответил — продолжаем обычный вход.
  const offline = { timer: 0, busy: false };
  function showOffline(e) {
    $('#offline').hidden = false;
    app.hidden = true;
    $('#offlineText').textContent = e.status >= 500 || e.status === 404
      ? `Сервер не отвечает (${e.status}). Страница подключится сама, как только он заработает.`
      : 'Переговорка сейчас недоступна. Проверьте интернет — страница подключится сама, как только сервер ответит.';
    clearTimeout(offline.timer);
    offline.timer = setTimeout(retryConnect, 10000);
  }
  async function retryConnect() {
    if ($('#offline').hidden || offline.busy) return;
    offline.busy = true;
    clearTimeout(offline.timer);
    setBusy($('#offlineRetry'), true);
    try { await connect(); } finally {
      offline.busy = false;
      setBusy($('#offlineRetry'), false);
    }
  }
  $('#offlineRetry').addEventListener('click', retryConnect);
  addEventListener('online', retryConnect);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) retryConnect(); });

  async function connect() {
    try {
      const r = await api('GET', 'api/me');
      state.me = r.user;
      state.pendingUsers = r.pendingUsers || 0;
      state.googleMeet = !!r.googleMeet;
    } catch (e) {
      if (e.data && e.data.blocked) return;
      if (e.status !== 401 || !e.data.auth) { showOffline(e); return; }
      $('#offline').hidden = true;
      // внутри Telegram входим по подписанным данным Mini App, в браузере — через бота
      if (!inTg) { showLogin(); return; }
      try { state.me = (await api('POST', 'api/auth/webapp', { initData: tg.initData })).user; }
      catch { if (!blocked) showLogin(); return; }
    }
    await startRemote();
  }

  // права изменились (назначили, сняли, переключил режим): брони и команды видны иначе
  async function roleChanged() {
    await Promise.all([loadRemoteEvents(), loadTeams()]);
    renderUser();
    if (!state.me.admin && adminView) adminView.close();
    if (teamsView) teamsView.reload();
    refresh();
  }
  // свежие данные о себе: права администратора и сколько пользователей ждут проверки
  async function loadMe() {
    const r = await api('GET', 'api/me');
    state.me = r.user;
    state.pendingUsers = r.pendingUsers || 0;
    state.googleMeet = !!r.googleMeet;
  }

  // Заблокированного (или не из группы, если доступ только участникам) не пускаем дальше экрана входа
  let blocked = false;
  function showBlocked(reason) {
    if (blocked) return;
    blocked = true;
    $('#offline').hidden = true;
    layers.slice().reverse().forEach(L => { L.locked = false; closeLayer(L); });
    hideLogin();
    app.hidden = true;
    $('#auth').hidden = false;
    $('#tgLogin').hidden = true;
    $('#authWait').hidden = true;
    $('#auth p').textContent = reason && !/закрыт администратором/.test(reason)
      ? `${reason} Если это ошибка — напишите администратору.`
      : 'Доступ к Переговорке закрыт администратором. Если это ошибка — напишите ему.';
  }

  async function startRemote() {
    $('#offline').hidden = true;
    hideLogin();
    try {
      await Promise.all([loadMe(), loadRemoteEvents(), loadDirectory(), loadWatches(), loadFollows(), loadRooms(), loadTeams()]);
    } catch (e) { if (blocked) return; snackbar(e.message); }
    renderUser();
    render();
    listen();
    loadNotifications().catch(() => {});
    if (state.me && !state.me.fullName) askName(true);
    else openLinkedEvent();
  }

  // ссылка из сообщения бота: ?event=<id> — сразу открываем бронь, ?admin=users — список пользователей.
  // Из группы бот открывает Mini App ссылкой t.me/<бот>?startapp=…: e_<id> — бронь, b_<дата>_<начало>_<конец>[_<зал>] — новая
  let startUsed = false;
  function openLinkedEvent() {
    const qs = new URLSearchParams(location.search);
    const sp = !startUsed && inTg && tg.initDataUnsafe && tg.initDataUnsafe.start_param;
    startUsed = true;
    const m = sp && /^([ebm])_([\w-]+)$/.exec(sp);
    if (m) qs.set({ e: 'event', b: 'book', m: 'meet' }[m[1]], m[2]);
    // ?meet=<id> (m_<id>) — «Подключиться · Google Meet» из бота: карточка брони и сразу созвон
    const meetId = qs.get('meet');
    if (meetId) {
      history.replaceState(null, '', location.pathname);
      const ev = state.events.find(e => e.id === meetId);
      if (!ev) { snackbar('Этой встречи нет или она вам не видна'); return; }
      setCursor(parseYmd(ev.date));
      render();
      snackbar('Готовим созвон…'); // Google отвечает не сразу
      joinMeet(ev);
      return;
    }
    const id = qs.get('event');
    if (qs.has('admin') && state.me && state.me.admin) {
      history.replaceState(null, '', location.pathname);
      openAdmin();
      return;
    }
    // ?book=<дата>_<начало>_<конец>[_<зал>] — «Зал освободился»: сразу новая бронь на это время в этом зале
    const book = /^(\d{4}-\d{2}-\d{2})_(\d{1,4})_(\d{1,4})(?:_(\d{1,10}))?$/.exec(qs.get('book') || '');
    if (book && +book[2] < +book[3] && +book[3] <= 1440) {
      history.replaceState(null, '', location.pathname);
      const r = book[4] && roomById(+book[4]);
      bookSlot({ date: book[1], start: +book[2], end: +book[3], room: r ? asRoom(r) : undefined });
      return;
    }
    if (!id) return;
    history.replaceState(null, '', location.pathname);
    const ev = state.events.find(e => e.id === id);
    if (!ev) { snackbar('Эту бронь отменили'); return; }
    setCursor(parseYmd(ev.date));
    render();
    openDetails(id, main.querySelector(`[data-id="${CSS.escape(id)}"]`) || $('#periodTitle'));
  }

  // ============ «Сообщить, если освободится» ============
  // Занятое время можно ждать: когда в нём не останется броней, бот напишет (и в ленту), ожидание снимется само
  const watchOf = (date, start, end, room) => room && state.watches.find(w => w.room?.id === room.id && w.date === date && w.start < end && start < w.end);
  const started = (date, start) => { const t = ymd(new Date()); return date < t || (date === t && start <= nowMin()); };
  async function watchSlot(date, start, end, room) {
    state.watches = (await api('POST', 'api/watches', { date, start, end, room: room.id })).watches;
    snackbar(`Сообщим в Telegram, когда ${fmtT(start)} – ${fmtT(end)} освободится`);
  }
  async function unwatch(id) {
    state.watches = (await api('DELETE', 'api/watches/' + id)).watches;
  }
  // «Напомнить о встрече»: напоминание придёт за столько минут, сколько выбрано в меню
  function remindNote() {
    const m = state.me.remindMin ?? 15;
    return state.me.notify === false || !m ? 'Напоминания выключены — включите их в «Уведомления» → «Настройки», иначе бот не напомнит.'
      : `Напомним в Telegram за ${m} мин до начала.`;
  }
  // новая бронь на освободившееся время; если его успели занять — редактор сразу покажет, кем
  function bookSlot(w) {
    setCursor(parseYmd(w.date));
    render();
    openEditor({ date: w.date, start: w.start, end: w.end, room: w.room && w.room.id ? asRoom(w.room) : undefined });
  }

  // ФИО обязательно (общее с Foodbook): пока его нет, окно не закрыть. Проверка — как на сервере.
  const FIO_WORD = /^\p{L}[\p{L}'’-]*\p{L}$/u;
  function fioError(name) {
    const w = name.split(' ').filter(Boolean);
    if (w.length < 2) return 'Введите фамилию и имя полностью, отчество — если есть';
    if (w.length > 5 || !w.every(x => FIO_WORD.test(x))) return 'ФИО — только буквами и без сокращений, например: Иванов Иван Иванович';
    return '';
  }
  function askName(first) {
    const u = state.me;
    const el = document.createElement('div');
    el.className = 'name-card';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-labelledby', 'nameT');
    el.innerHTML = `
      <h2 id="nameT">Укажите ФИО</h2>
      <p class="sub">Полностью: фамилия, имя и отчество, если есть. Так вас увидят в бронях, в списке участников и в сводке ужина.</p>
      <input class="f-input" maxlength="80" autocomplete="name" placeholder="Иванов Иван Иванович" aria-label="ФИО"
        value="${fioError(u.name || '') ? '' : esc(u.name)}">
      <div class="auth-err" role="alert" hidden></div>
      <div class="name-actions">
        ${first ? '' : '<button type="button" class="btn-text" data-act="cancel">Отмена</button>'}
        <button type="button" class="btn-filled" data-act="save">${first ? 'Продолжить' : 'Сохранить'}</button>
      </div>`;
    const L = pushLayer(el, { scrim: true, dismiss: !first });
    L.wrap.classList.add('center');
    L.locked = first;
    const input = $('.f-input', el), err = $('.auth-err', el), btn = $('[data-act=save]', el);
    async function save() {
      const name = input.value.trim().replace(/\s+/g, ' ');
      const bad = fioError(name);
      input.setAttribute('aria-invalid', bad ? 'true' : 'false');
      if (bad) { err.textContent = bad; err.hidden = false; input.focus(); return; }
      setBusy(btn, true);
      try {
        state.me = (await api('PUT', 'api/me', { name })).user;
        L.locked = false;
        closeLayer(L);
        renderUser();
        if (first) openLinkedEvent();
      } catch (e) { err.textContent = e.message; err.hidden = false; setBusy(btn, false); }
    }
    el.addEventListener('click', e => {
      const a = e.target.closest('[data-act]')?.dataset.act;
      if (a === 'save') save();
      else if (a === 'cancel') closeLayer(L);
    });
    input.addEventListener('keydown', e => { if (e.key === 'Enter') save(); });
    input.focus();
  }
  async function loadRemoteEvents() {
    state.events = (await api('GET', 'api/events')).events.filter(validEvent).map(normalizeEvent);
  }
  async function loadWatches() {
    state.watches = (await api('GET', 'api/watches')).watches;
  }
  async function loadFollows() {
    state.follows = (await api('GET', 'api/follows')).follows;
  }
  async function loadRooms() {
    state.rooms = (await api('GET', 'api/rooms')).rooms;
  }
  async function loadDirectory() {
    const d = await api('GET', 'api/directory');
    state.people = d.people;
  }
  async function loadTeams() {
    state.teams = (await api('GET', 'api/teams')).teams;
  }

  // ============ Вход через Telegram-бота ============
  // Сайт получает одноразовый код, человек открывает бота по ссылке и подтверждает вход кнопкой,
  // а страница тем временем опрашивает сервер. Сессия хранится в cookie на год.
  const login = { code: '', timer: 0, refresh: 0 };
  async function newLoginCode() {
    const btn = $('#tgLogin');
    try {
      const r = await api('POST', 'api/auth/start');
      login.code = r.code;
      btn.href = r.url;
      btn.removeAttribute('aria-disabled');
      $('#authBot').textContent = '@' + r.bot;
      clearTimeout(login.refresh);
      login.refresh = setTimeout(() => { if (!login.timer) newLoginCode(); }, r.ttl - 30000);
      $('#authErr').hidden = true;
    } catch (e) {
      btn.setAttribute('aria-disabled', 'true');
      $('#authErr').textContent = e.message;
      $('#authErr').hidden = false;
    }
  }
  function showLogin() {
    $('#auth').hidden = false;
    app.hidden = true;
    newLoginCode();
  }
  function hideLogin() {
    $('#auth').hidden = true;
    app.hidden = false;
    clearInterval(login.timer);
    clearTimeout(login.refresh);
    login.timer = 0;
  }
  async function pollLogin() {
    if (!login.code) return;
    try {
      const r = await fetch('api/auth/poll', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: login.code }),
      });
      if (r.status === 202) return;
      if (r.status === 200) { state.me = (await r.json()).user; await startRemote(); return; }
      // код устарел — выдаём новый, человек нажмёт кнопку ещё раз
      clearInterval(login.timer);
      login.timer = 0;
      $('#authWait').hidden = true;
      $('#authErr').textContent = 'Ссылка для входа устарела — нажмите кнопку ещё раз.';
      $('#authErr').hidden = false;
      newLoginCode();
    } catch { /* сеть моргнула — следующая попытка через пару секунд */ }
  }
  $('#tgLogin').addEventListener('click', e => {
    if (!login.code) { e.preventDefault(); return; }
    $('#authWait').hidden = false;
    $('#authErr').hidden = true;
    clearInterval(login.timer);
    login.timer = setInterval(pollLogin, 2000);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && login.timer) pollLogin(); });

  async function logout() {
    try { await api('POST', 'api/auth/logout'); } catch { /* всё равно перезагрузим */ }
    location.reload();
  }

  // поток изменений с сервера; при обрыве переподключается и забирает список заново
  async function listen() {
    for (let first = true; ; first = false) {
      try {
        const headers = inTg ? { 'X-Telegram-Init-Data': tg.initData } : {};
        const r = await fetch('api/stream', { headers, cache: 'no-store' });
        if (r.status === 401) { showLogin(); return; }
        if (r.status === 403) { showBlocked(); return; }
        if (!r.ok || !r.body) throw new Error();
        if (!first) {
          await Promise.all([loadRemoteEvents(), loadDirectory(), loadTeams()]);
          refresh();
        }
        const reader = r.body.getReader(), dec = new TextDecoder();
        let buf = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const data = buf.slice(0, i).split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5)).join('\n');
            buf = buf.slice(i + 2);
            if (data) onServerMessage(JSON.parse(data));
          }
        }
      } catch { /* переподключимся */ }
      if (blocked) return;
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  function onServerMessage(msg) {
    if (msg.type === 'put' && validEvent(msg.event)) {
      // ответы участников и просьбы об отмене не меняют updatedAt, поэтому сравниваем бронь целиком
      const old = state.events.find(e => e.id === msg.event.id), ev = normalizeEvent(msg.event);
      if (old && JSON.stringify(old) === JSON.stringify(ev)) return; // своё изменение уже применено
      upsertLocal(ev);
    } else if (msg.type === 'delete') {
      if (!state.events.some(e => e.id === msg.id)) return;
      state.events = state.events.filter(e => e.id !== msg.id);
    } else if (msg.type === 'directory') {
      clearTimeout(dirTimer);
      // справочник меняется и когда меняется состав группы — а с ним и команда «Все»
      dirTimer = setTimeout(() => Promise.all([loadDirectory(), loadTeams()]).then(() => { if (teamsView) teamsView.reload(); }, () => {}), 300);
      return;
    } else if (msg.type === 'teams') {
      clearTimeout(teamsTimer);
      teamsTimer = setTimeout(() => loadTeams().then(() => { if (teamsView) teamsView.reload(); }, () => {}), 200);
      return;
    } else if (msg.type === 'names') {
      // кто-то сменил имя — оно есть и в бронях, и в справочнике
      Promise.all([loadRemoteEvents(), loadDirectory()]).then(refresh, () => {});
      return;
    } else if (msg.type === 'users') {
      // новый пользователь или решение по нему — администратору обновляем счётчик и открытый список
      if (state.me && state.me.admin) {
        loadMe().then(() => { if (adminView) adminView.reload(); refresh(); }, () => {});
      }
      return;
    } else if (msg.type === 'notifications') {
      // новое в ленте или прочитано в другой вкладке
      clearTimeout(notifTimer);
      notifTimer = setTimeout(() => loadNotifications().catch(() => {}), 300);
      return;
    } else if (msg.type === 'watches') {
      // ожидание добавили или сняли в другой вкладке, или время освободилось
      loadWatches().then(refresh, () => {});
      return;
    } else if (msg.type === 'follows') {
      loadFollows().then(refresh, () => {});
      return;
    } else if (msg.type === 'rooms') {
      // администратор добавил, переименовал или скрыл зал
      loadRooms().then(() => { if (adminView) adminView.reload(); refresh(); }, () => {});
      return;
    } else if (msg.type === 'blocked') {
      showBlocked(msg.error);
      return;
    } else if (msg.type === 'role') {
      // главный администратор назначил или снял меня — меню и панель должны это отразить
      if (state.me && msg.id === state.me.id) {
        loadMe().then(roleChanged).catch(() => {});
      }
      return;
    } else if (msg.type === 'google') {
      // администратор вошёл в Google (во внешнем браузере) — обновляем настройки
      loadMe().catch(() => {});
      if (adminView) adminView.settings();
      snackbar('Google Meet подключён');
      return;
    } else return;
    refresh();
  }
  let dirTimer = 0;

  // ============ Состояние ============
  const prefs = (() => { try { return JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch { return {}; } })();
  const savePrefs = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* storage недоступен */ } };
  const mq = matchMedia('(max-width: 767px)');
  const isMobile = () => mq.matches;

  const app = $('#app');
  const main = $('#main');
  const state = {
    view: VIEWS[prefs.view] ? prefs.view : (isMobile() ? 'day' : 'week'),
    cursor: today(),
    miniMonth: null,
    events: [],
    tgScroll: null,
    me: null,     // вошедший пользователь (с сервером)
    pendingUsers: 0, // администратору: сколько новых пользователей ждут проверки
    people: [],   // справочник участников
    teams: [],    // справочник команд
    watches: [],  // «сообщить, если освободится»: какое занятое время я жду
    follows: [],  // «напомнить о встрече»: id чужих броней, о которых напомнит бот
    rooms: [],    // залы { id, name, hidden }: скрытый не выбрать для новой брони, его брони остаются
  };
  let pendingAnim = 0, animSwipe = false, shownView = '';

  // ============ Где: залы и онлайн ============
  // Бронь — в зале (room: { id, name }) или онлайн-созвон (room: null): он зал не занимает и ни с чем не пересекается,
  // его видят только участники, автор и тот, кто бронировал. Список «Где» в шапке (prefs.place: 'all', 'online'
  // или id зала) — какие брони показывать в календаре.
  const openRooms = () => state.rooms.filter(r => !r.hidden);
  const roomById = id => state.rooms.find(r => r.id === id);
  const asRoom = r => (r ? { id: r.id, name: r.name } : null);
  const place = () => (prefs.place === 'online' || roomById(prefs.place) ? prefs.place : 'all');
  const placeName = ev => (ev.room ? ev.room.name : 'Онлайн');
  const shown = e => { const p = place(); return p === 'all' || (p === 'online' ? !e.room : e.room?.id === p); };
  // зал для статуса «Свободен / Занят», «Занять сейчас» и «Найти время»: выбранный в списке (если открыт) или первый
  const statusRoom = () => { const r = roomById(place()); return r && !r.hidden ? r : openRooms()[0] || null; };
  // где будет новая бронь: в «Где» выбран зал — он, «Онлайн» — онлайн; при «Все» — зал по умолчанию
  // (отмечен в списке «Где»), а если его нет — не выбрано (undefined): «Где» в форме обязательно
  const defaultRoom = () => { const r = state.me && roomById(state.me.defaultRoom); return r && !r.hidden ? r : null; };
  const newRoom = () => {
    const p = place(), r = roomById(p);
    if (p === 'online') return null;
    if (r && !r.hidden) return asRoom(r);
    return defaultRoom() ? asRoom(defaultRoom()) : undefined;
  };
  // зал брони или черновика f: свой, у сохранённой брони — её, у новой — newRoom()
  function roomOf(f) {
    if (f.room !== undefined) return f.room;
    const ev = f.id && state.events.find(e => e.id === f.id);
    return ev ? ev.room : newRoom();
  }
  const roomEvents = (key, room) => (room ? state.events.filter(e => e.date === key && e.room?.id === room.id) : []);
  // пункты списка «Где»: все, открытые залы (и выбранный скрытый), онлайн
  const placeItems = () => [{ value: 'all', label: 'Все' },
    ...state.rooms.filter(r => !r.hidden || r.id === place()).map(r => ({ value: r.id, label: r.name, hint: r.hidden ? 'скрыт' : '', tool: !r.hidden && !!state.me })),
    { value: 'online', label: 'Онлайн', hint: 'видят участники' }];
  function setPlace(p) {
    if (p === place()) return;
    prefs.place = p;
    savePrefs();
    render();
  }
  // у онлайн-созвона — значок камеры
  const onlineMark = (e, size = 13) => (e.room ? '' : `<span class="ev-online" title="Онлайн">${icon('video', size)}</span>`);
  const seriesMark = (e, size = 13) => (e.series ? `<span class="ev-rep" title="Повторяющаяся встреча">${icon('repeat', size)}</span>` : '');

  // показываются брони выбранного в «Где»; занятость — только по залу
  const eventsOn = key => state.events.filter(e => e.date === key && shown(e));
  const isPast = e => { const t = ymd(new Date()); return e.date < t || (e.date === t && e.end <= nowMin()); };
  // пересечение — только в том же зале; онлайн-созвон ни с чем не пересекается
  const findConflict = f => {
    const room = roomOf(f);
    return room ? state.events.find(e => e.id !== f.id && e.room?.id === room.id && e.date === f.date && e.start < f.end && f.start < e.end) : undefined;
  };

  // room — зал (по умолчанию тот, где будет новая бронь); онлайн свободен всегда
  function findFreeSlot(date, dur, from, excludeId, room = newRoom()) {
    const evs = roomEvents(date, room).filter(e => e.id !== excludeId).sort((a, b) => a.start - b.start);
    let t = from;
    if (date === ymd(new Date())) t = Math.max(t, ceilTo(nowMin(), STEP));
    for (const e of evs) {
      if (e.end <= t) continue;
      if (e.start >= t + dur) break;
      t = Math.max(t, e.end);
    }
    return t + dur <= 1440 ? { start: t, end: t + dur } : null;
  }

  // Свободные окна дня (круглосуточно, сегодня — с текущего времени), куда помещается dur минут: [[начало, конец], …]
  function freeGaps(date, dur, excludeId, room) {
    let t = date === ymd(new Date()) ? ceilTo(nowMin(), STEP) : 0;
    const out = [];
    for (const e of roomEvents(date, room).filter(e => e.id !== excludeId).sort((a, b) => a.start - b.start)) {
      if (e.end <= t) continue;
      if (e.start - t >= dur) out.push([t, e.start]);
      t = Math.max(t, e.end);
    }
    if (1440 - t >= dur) out.push([t, 1440]);
    return out;
  }
  const fmtEnd = m => (m === 1440 ? '24:00' : fmtT(m));

  // Повтор брони — как на сервере: раз в every недель (1–26) по дням недели (days: 1 — пн … 7 — вс);
  // «по будням» — пн–пт каждую неделю, «каждый день» — все 7 дней; не дольше полугода и не больше 60 встреч
  const SERIES_MAX = 60, SERIES_DAYS = 183, EVERY_MAX = 26, WEEKDAYS = [1, 2, 3, 4, 5], ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];
  const WD_DAT = ['понедельникам', 'вторникам', 'средам', 'четвергам', 'пятницам', 'субботам', 'воскресеньям'];
  const isoDay = key => wdi(parseYmd(key)) + 1;
  const isWeekdays = s => s.every === 1 && s.days.join() === WEEKDAYS.join();
  const isDaily = s => s.every === 1 && s.days.length === 7;
  const weeksWord = n => plural(n, 'неделю', 'недели', 'недель');
  function seriesDates(date, every, days, until) {
    const out = [], from = parseYmd(date), end = parseYmd(until);
    for (let w = addDays(from, -wdi(from)); w <= end && out.length < SERIES_MAX; w = addDays(w, 7 * every)) {
      for (const n of days) {
        const d = addDays(w, n - 1);
        if (d >= from && d <= end && out.length < SERIES_MAX) out.push(ymd(d));
      }
    }
    return out;
  }
  const shortDate = key => { const d = parseYmd(key); return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`; };
  const ruleLabel = s => (isDaily(s) ? 'Каждый день' : isWeekdays(s) ? 'По будням'
    : s.every > 1 ? `Каждые ${s.every} ${weeksWord(s.every)}` : 'Каждую неделю');
  // «Каждую неделю по средам до 20 декабря», «Каждые 2 недели по пн и чт до …», «По будням до …», «Каждый день до …»
  function repeatText(s) {
    if (isDaily(s) || isWeekdays(s) || !s.days.length) return `${ruleLabel(s)} до ${shortDate(s.until)}`;
    const on = s.days.length === 1 ? WD_DAT[s.days[0] - 1]
      : s.days.map(n => WD_SHORT[n - 1].toLowerCase()).join(', ').replace(/, ([^,]+)$/, ' и $1');
    return `${ruleLabel(s)} по ${on} до ${shortDate(s.until)}`;
  }

  function defaultDraft(d) {
    const date = d < today() ? today() : d;
    const key = ymd(date);
    const start = key === ymd(new Date()) ? ceilTo(nowMin() + 1, 30) : 600;
    const slot = findFreeSlot(key, 60, start, null) || findFreeSlot(key, 30, start, null)
      || { start: Math.min(start, 1380), end: Math.min(start, 1380) + 60 };
    return { date: key, ...slot };
  }

  function setCursor(d) {
    state.cursor = d;
    state.miniMonth = new Date(d.getFullYear(), d.getMonth(), 1);
  }
  function setView(v) {
    state.view = v;
    prefs.view = v;
    savePrefs();
    render();
  }
  // how = 'swipe': новая страница въезжает издалека, продолжая движение пальца
  function navigate(dir, how) {
    const c = state.cursor;
    const d = state.view === 'day' ? addDays(c, dir)
      : state.view === 'month' ? new Date(c.getFullYear(), c.getMonth() + dir, 1)
        : addDays(c, 7 * dir);
    pendingAnim = dir;
    animSwipe = how === 'swipe';
    setCursor(d);
    render();
  }

  // ============ Слои (попапы, меню, диалоги) ============
  const layers = [];
  function pushLayer(el, { scrim = false, dismiss = true, onClose } = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'layer' + (scrim ? ' has-scrim' : '');
    wrap.style.zIndex = 100 + layers.length;
    wrap.appendChild(el);
    const L = { wrap, el, onClose };
    // guard — можно ли закрыть кликом мимо или Esc (форма с правками сначала спрашивает)
    if (dismiss) wrap.addEventListener('pointerdown', e => {
      if (e.target !== wrap) return;
      if (L.guard && !L.guard()) { if (e.pointerType !== 'mouse') swallowClick(); return; }
      // после касания браузер шлёт click туда, где был палец: без этого сетка под слоем открыла бы новую бронь
      if (e.pointerType !== 'mouse') swallowClick();
      closeLayer(L);
    });
    if (dismiss && el.classList.contains('sheet')) dragToClose(el, L);
    document.body.appendChild(wrap);
    layers.push(L);
    syncTgBack();
    return L;
  }
  function closeLayer(L) {
    const i = layers.indexOf(L);
    if (i < 0) return;
    layers.splice(i).reverse().forEach(x => {
      // боковая панель редактора уезжает обратно вправо, шторка — вниз
      if ((x.el.classList.contains('dlg') || x.el.classList.contains('sheet')) && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        x.wrap.classList.add('closing');
        setTimeout(() => x.wrap.remove(), 200);
      } else x.wrap.remove();
      if (x.onClose) x.onClose();
    });
    syncTgBack();
    if (!layers.length && staleView) { staleView = false; render(); }
  }
  // afterUp — зовём уже из pointerup: click, если браузер его пришлёт, придёт сразу; следующего pointerup не ждём,
  // иначе съестся настоящий клик, например по «Вернуть»
  function swallowClick(afterUp) {
    const stop = e => { e.stopPropagation(); e.preventDefault(); };
    const off = () => removeEventListener('click', stop, true);
    addEventListener('click', stop, { capture: true, once: true });
    if (afterUp) { setTimeout(off, 50); return; }
    // click приходит сразу после отрыва пальца — сколько бы его ни держали
    addEventListener('pointerup', () => setTimeout(off, 400), { capture: true, once: true });
    addEventListener('pointercancel', off, { capture: true, once: true });
  }
  // Шторку можно стянуть вниз пальцем, если она прокручена к началу: короткий быстрый жест или
  // протяжка на четверть высоты закрывают её, иначе она возвращается на место
  function dragToClose(el, L) {
    let s = null;
    el.addEventListener('touchstart', e => {
      s = e.touches.length === 1 && el.scrollTop <= 0 && !e.target.closest('input, textarea, select')
        ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now(), dy: 0, on: false } : null;
    }, { passive: true });
    el.addEventListener('touchmove', e => {
      if (!s) return;
      const dx = e.touches[0].clientX - s.x, dy = e.touches[0].clientY - s.y;
      if (!s.on) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (dy <= 0 || Math.abs(dx) > dy || el.scrollTop > 0) { s = null; return; }
        s.on = true;
        el.style.transition = 'none';
      }
      e.preventDefault();
      s.dy = Math.max(0, dy);
      el.style.transform = `translateY(${s.dy}px)`;
    }, { passive: false });
    const end = () => {
      const g = s;
      s = null;
      if (!g || !g.on) return;
      const fast = g.dy / Math.max(Date.now() - g.t, 1) > .5;
      if (g.dy > Math.min(120, el.offsetHeight / 4) || (fast && g.dy > 30)) {
        el.style.transition = '';
        closeLayer(L); // анимация закрытия продолжает движение с того места, где отпустили палец
        return;
      }
      el.style.transition = 'transform .2s cubic-bezier(.2, 0, 0, 1)';
      el.style.transform = '';
      setTimeout(() => { el.style.transition = ''; }, 200);
    };
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
  }
  function closeTop() {
    if (layers.length) { const top = layers[layers.length - 1]; if (!top.locked && (!top.guard || top.guard())) closeLayer(top); }
  }

  function placeBelow(el, r) {
    const vw = innerWidth, vh = innerHeight, w = el.offsetWidth, h = el.offsetHeight;
    let top = r.bottom + 4;
    if (top + h > vh - 8) top = r.top - h - 4 >= 8 ? r.top - h - 4 : Math.max(8, vh - h - 8);
    el.style.left = clamp(r.left, 8, vw - w - 8) + 'px';
    el.style.top = top + 'px';
  }
  function placeBeside(el, r) {
    const vw = innerWidth, vh = innerHeight, w = el.offsetWidth, h = el.offsetHeight, gap = 8;
    let left = r.right + gap;
    if (left + w > vw - 8) left = r.left - w - gap;
    if (left < 8) left = (vw - w) / 2;
    el.style.left = left + 'px';
    el.style.top = clamp(r.top, 8, Math.max(8, vh - h - 8)) + 'px';
  }

  // tool — переключатель-пометка справа у пунктов с it.tool: { text, on(value), label(value), toggle(value) }; меню не закрывает
  function openMenu(anchor, items, onPick, { selected, className = '', onClose, tool } = {}) {
    const el = document.createElement('div');
    el.className = 'menu ' + className;
    el.setAttribute('role', 'listbox');
    const toolHTML = (it, i) => (tool && it.tool
      ? `<span class="menu-tool" data-tool="${i}" role="button" tabindex="-1">${esc(tool.text)}</span>` : '');
    el.innerHTML = items.map((it, i) =>
      `<button type="button" class="menu-item${it.value === selected ? ' sel' : ''}${it.on ? ' on' : ''}" data-i="${i}" role="option" aria-selected="${it.value === selected || !!it.on}">${it.icon ? icon(it.icon, 20) : ''}<span>${esc(it.label)}</span>${it.hint ? `<small>${esc(it.hint)}</small>` : ''}${toolHTML(it, i)}</button>`).join('');
    const syncTools = () => $$('[data-tool]', el).forEach(t => {
      const v = items[+t.dataset.tool].value, on = tool.on(v);
      t.classList.toggle('on', on);
      t.setAttribute('aria-pressed', on);
      t.title = tool.label(v);
      t.setAttribute('aria-label', tool.label(v));
    });
    if (tool) syncTools();
    const L = pushLayer(el, { onClose });
    el.addEventListener('mousedown', e => e.preventDefault());
    el.addEventListener('click', e => {
      const t = e.target.closest('[data-tool]');
      if (t) { haptic(); tool.toggle(items[+t.dataset.tool].value); syncTools(); return; }
      const b = e.target.closest('[data-i]');
      if (!b) return;
      closeLayer(L);
      onPick(items[+b.dataset.i].value);
    });
    placeBelow(el, anchor.getBoundingClientRect());
    // прокрутить к выбранному (или ближайшему) пункту
    let idx = items.findIndex(it => it.value === selected);
    if (idx < 0 && typeof selected === 'number') idx = items.findIndex(it => it.value > selected);
    const target = el.children[Math.max(idx, 0)];
    if (target) el.scrollTop = target.offsetTop - el.clientHeight / 2 + target.offsetHeight / 2;
    return L;
  }

  function miniCalHTML(month, selected, { dots = false } = {}) {
    const start = startOfWeek(month);
    const tKey = ymd(today()), sKey = selected ? ymd(selected) : '';
    const busy = dots ? new Set(state.events.filter(shown).map(e => e.date)) : null;
    let html = `<div class="mini-h"><span>${MONTHS[month.getMonth()]} ${month.getFullYear()}</span><span>
      <button class="icon-btn sm" type="button" data-mnav="-1" aria-label="Предыдущий месяц">${icon('left', 20)}</button>
      <button class="icon-btn sm" type="button" data-mnav="1" aria-label="Следующий месяц">${icon('right', 20)}</button></span></div>
      <div class="mini-grid">${WD_LETTER.map(w => `<span class="mini-wd">${w}</span>`).join('')}`;
    for (let i = 0; i < 42; i++) {
      const d = addDays(start, i), key = ymd(d);
      const cls = ['mini-d'];
      if (d.getMonth() !== month.getMonth()) cls.push('other');
      if (key === tKey) cls.push('today'); else if (key === sKey) cls.push('sel');
      if (busy && busy.has(key)) cls.push('has');
      html += `<button type="button" class="${cls.join(' ')}" data-day="${key}" aria-label="${d.getDate()} ${MONTHS_GEN[d.getMonth()]}">${d.getDate()}</button>`;
    }
    return html + '</div>';
  }

  // На телефоне календарь открывается шторкой снизу, с крупными днями и кнопкой «Сегодня»
  function openDatePicker(anchor, selected, onPick, { sheet = false } = {}) {
    const el = document.createElement('div');
    el.className = sheet ? 'sheet sheet-cal' : 'menu menu-cal';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Выбор даты');
    let month = new Date(selected.getFullYear(), selected.getMonth(), 1);
    const draw = () => {
      el.innerHTML = miniCalHTML(month, selected, { dots: true })
        + (sheet ? `<div class="pop-actions"><button type="button" class="btn-text" data-today>Сегодня</button></div>` : '');
    };
    draw();
    const L = pushLayer(el, { scrim: sheet });
    el.addEventListener('mousedown', e => e.preventDefault());
    el.addEventListener('click', e => {
      const nav = e.target.closest('[data-mnav]');
      if (nav) { month = new Date(month.getFullYear(), month.getMonth() + Number(nav.dataset.mnav), 1); draw(); return; }
      const day = e.target.closest('[data-day]');
      if (day) { closeLayer(L); onPick(parseYmd(day.dataset.day)); return; }
      if (e.target.closest('[data-today]')) { closeLayer(L); onPick(today()); }
    });
    if (!sheet) placeBelow(el, anchor.getBoundingClientRect());
  }

  // ============ Snackbar ============
  let snackTimer = 0;
  function snackbar(msg, action, fn, error) {
    const s = $('#snackbar');
    s.innerHTML = `${error ? icon('warn', 20) : ''}<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action)}</button>` : ''}`;
    s.classList.toggle('err', !!error);
    const hide = () => s.classList.remove('show');
    if (action) s.querySelector('button').onclick = () => { hide(); fn(); };
    s.classList.add('show');
    clearTimeout(snackTimer);
    snackTimer = setTimeout(hide, error ? 8000 : action ? 6000 : 3000);
  }

  // ============ Рендер: шапка и сайдбар ============
  function periodTitle() {
    const c = state.cursor, y = c.getFullYear(), m = c.getMonth();
    if (state.view === 'day') return `${c.getDate()} ${MONTHS_GEN[m]} ${y} г.`;
    if (state.view === 'week') {
      const s = startOfWeek(c), e = addDays(s, 6);
      if (s.getMonth() === e.getMonth()) return `${MONTHS[s.getMonth()]} ${s.getFullYear()}`;
      if (s.getFullYear() === e.getFullYear()) return `${cap(MONTHS_SHORT[s.getMonth()])} – ${MONTHS_SHORT[e.getMonth()]} ${e.getFullYear()}`;
      return `${cap(MONTHS_SHORT[s.getMonth()])} ${s.getFullYear()} – ${cap(MONTHS_SHORT[e.getMonth()])} ${e.getFullYear()}`;
    }
    return `${MONTHS[m]} ${y}`;
  }
  // короткий заголовок периода для телефона: «5 ноября, чт», «3–9 нояб.», «Ноябрь», «С 5 ноября»
  function mobileTitle() {
    const c = state.cursor;
    const yr = y => (y !== new Date().getFullYear() ? ` ${y}` : '');
    if (state.view === 'day') return `${c.getDate()} ${MONTHS_GEN[c.getMonth()]}${yr(c.getFullYear())}, ${WD_SHORT[wdi(c)].toLowerCase()}`;
    if (state.view === 'week') {
      const s = startOfWeek(c), e = addDays(s, 6);
      return s.getMonth() === e.getMonth()
        ? `${s.getDate()}–${e.getDate()} ${MONTHS_SHORT[e.getMonth()]}${yr(e.getFullYear())}`
        : `${s.getDate()} ${MONTHS_SHORT[s.getMonth()]} – ${e.getDate()} ${MONTHS_SHORT[e.getMonth()]}${yr(e.getFullYear())}`;
    }
    if (state.view === 'month') return MONTHS[c.getMonth()] + yr(c.getFullYear());
    return `С ${c.getDate()} ${MONTHS_GEN[c.getMonth()]}`;
  }
  // виден ли сегодняшний день в текущем периоде
  function todayInView() {
    const t = today(), c = state.cursor;
    if (state.view === 'week') return sameDay(startOfWeek(t), startOfWeek(c));
    if (state.view === 'month') return t.getFullYear() === c.getFullYear() && t.getMonth() === c.getMonth();
    return sameDay(t, c);
  }

  function renderTopbar() {
    $('#periodTitle').textContent = periodTitle();
    $('#viewBtnLabel').textContent = VIEWS[state.view].label;
    const pb = $('#placeBtn'), p = place();
    pb.hidden = !state.rooms.length;
    pb.innerHTML = `${icon(p === 'online' ? 'video' : 'room', 18)}<span>${esc(placeItems().find(x => x.value === p).label)}</span>${icon('caret', 20)}`;
    pb.setAttribute('aria-label', `Где: ${placeItems().find(x => x.value === p).label}`);
    const mp = $('#mPlace');
    mp.hidden = !state.rooms.length;
    mp.innerHTML = `${icon(p === 'online' ? 'video' : 'room', 16)}<span>${esc(placeItems().find(x => x.value === p).label)}</span>${icon('caret', 20)}`;
    mp.setAttribute('aria-label', `Где: ${placeItems().find(x => x.value === p).label}`);
    $('#mPeriod').innerHTML = `<span>${esc(mobileTitle())}</span>${icon('caret', 20)}`;
    // часовой пояс у дня — здесь: строка с числом и днём недели над сеткой на телефоне не нужна
    $('#mTz').textContent = state.view === 'day' ? tzLabel() : '';
    const t = new Date(), mt = $('#mToday');
    mt.textContent = `Сегодня, ${WD_SHORT[wdi(t)].toLowerCase()} ${t.getDate()} ${MONTHS_GEN[t.getMonth()]}`;
    mt.classList.toggle('away', !todayInView());
    mt.setAttribute('aria-label', todayInView() ? mt.textContent : 'Вернуться на сегодня');
    $('#tbView').innerHTML = `<span class="tb-ic">${icon(VIEW_IC[state.view], 20)}</span><span>${VIEWS[state.view].label}</span>`;
    $('#tbView').setAttribute('aria-label', `Вид и дата: ${VIEWS[state.view].label}`);
    renderBadges();
  }
  const VIEW_IC = { day: 'view_day', week: 'view_week', month: 'view_month', schedule: 'view_agenda' };

  // На телефоне вид и дата выбираются в одной шторке из пункта «Вид» нижней панели — под большим пальцем,
  // без похода к заголовку наверху
  function openViewSheet() {
    const el = document.createElement('div');
    el.className = 'sheet sheet-cal view-sheet';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Вид и дата');
    let month = new Date(state.cursor.getFullYear(), state.cursor.getMonth(), 1);
    el.innerHTML = `<div class="vw-grid">${Object.entries(VIEWS).map(([v, x]) =>
      `<button type="button" class="vw-opt${v === state.view ? ' active' : ''}" data-view="${v}" aria-pressed="${v === state.view}">
        <span class="tb-ic">${icon(VIEW_IC[v], 22)}</span>${x.label}</button>`).join('')}</div>
      <div class="vw-cal"></div>
      <div class="pop-actions"><button type="button" class="btn-text" data-today>Сегодня</button></div>`;
    const cal = $('.vw-cal', el);
    const draw = () => { cal.innerHTML = miniCalHTML(month, state.cursor, { dots: true }); };
    draw();
    const L = pushLayer(el, { scrim: true });
    el.addEventListener('mousedown', e => e.preventDefault());
    el.addEventListener('click', e => {
      const nav = e.target.closest('[data-mnav]');
      if (nav) { month = new Date(month.getFullYear(), month.getMonth() + Number(nav.dataset.mnav), 1); draw(); return; }
      const day = e.target.closest('[data-day]');
      if (day) { closeLayer(L); goTo(parseYmd(day.dataset.day)); return; }
      if (e.target.closest('[data-today]')) { closeLayer(L); goTo(today()); return; }
      const b = e.target.closest('[data-view]');
      if (!b) return;
      closeLayer(L);
      if (b.dataset.view !== state.view) { haptic(); setView(b.dataset.view); }
    });
  }

  function renderUser() {
    const b = $('#userBtn'), u = state.me;
    b.hidden = !u;
    // без сервера нет ни своих броней, ни уведомлений
    $('#notifBtn').hidden = $('#tbMine').hidden = $('#tbNotif').hidden = !u;
    if (!u) return;
    b.innerHTML = avatar({ name: u.name, email: u.username }, 32);
    b.title = u.name;
  }
  // Меню профиля: на компьютере — попап у аватара, на телефоне — шторка снизу из кнопки ☰
  function openUserMenu() {
    const u = state.me, sheet = isMobile();
    if (!u && !sheet) return;
    const item = (act, ic, label, extra = '') =>
      `<button type="button" class="menu-item" data-act="${act}">${icon(ic, 20)}<span>${label}</span><span class="spacer"></span>${extra}</button>`;
    const mine = u ? myEvents().length : 0;
    const el = document.createElement('div');
    el.className = (sheet ? 'sheet' : 'pop') + ' user-pop';
    el.innerHTML = u ? `
      <div class="user-head">${avatar({ name: u.name, email: u.username }, 48)}
        <div style="min-width:0"><div class="user-n">${esc(u.name)}</div>${u.username ? `<div class="pp-e">@${esc(u.username)}</div>` : ''}
        ${u.team ? `<div class="pp-e">Команда: ${esc(u.team)}</div>` : ''}</div></div>
      ${sheet ? '' : item('mine', 'event', 'Мои брони', mine ? `<span class="badge">${mine}</span>` : '')}
      ${item('find', 'search', 'Найти свободное время')}
      ${item('teams', 'team', 'Команды')}
      ${u.canAdmin ? `<label class="menu-item" title="Выключите, чтобы видеть Переговорку как обычный пользователь — без прав администратора">${icon('shield', 20)}<span>Режим администратора</span><span class="spacer"></span>
        <input type="checkbox" class="switch" data-admin-mode${u.admin ? ' checked' : ''} aria-label="Режим администратора"></label>` : ''}
      ${u.admin ? item('admin', 'tune', 'Администрирование', state.pendingUsers ? `<span class="badge warn" title="Ждут проверки">${state.pendingUsers}</span>` : '') : ''}
      ${item('name', 'edit', 'Изменить ФИО')}
      ${homeScreen === 'missed' || homeScreen === 'unknown' ? item('home', 'add_home', 'Добавить на главный экран') : ''}
      ${inTg ? '' : item('logout', 'logout', 'Выйти')}
      ${sheet ? legendHTML() : ''}`
      : `<div class="user-head"><div class="pp-e">Брони хранятся только в этом браузере: сервер не подключён.</div></div>`;
    const L = pushLayer(el, { scrim: sheet });
    el.addEventListener('click', e => {
      const a = e.target.closest('[data-act]')?.dataset.act;
      if (!a) return;
      closeLayer(L);
      if (a === 'logout') logout();
      else if (a === 'name') askName(false);
      else if (a === 'mine') openMine();
      else if (a === 'find') openFinder();
      else if (a === 'teams') openTeams();
      else if (a === 'admin') openAdmin();
      else if (a === 'home') { try { tg.addToHomeScreen(); } catch { snackbar('Этот клиент Telegram не умеет добавлять ярлыки'); } }
    });
    $('[data-admin-mode]', el)?.addEventListener('change', async e => {
      const sw = e.target, on = sw.checked;
      sw.disabled = true;
      haptic();
      try {
        const r = await api('PUT', 'api/me', { asUser: !on });
        state.me = r.user;
        state.pendingUsers = r.pendingUsers || 0;
        await roleChanged();
        closeLayer(L);
        openUserMenu();
        snackbar(on ? 'Режим администратора включён' : 'Вы — обычный пользователь. Вернуться — в этом же меню');
      } catch (x) { sw.checked = !on; sw.disabled = false; snackbar(x.message); }
    });
    if (sheet) return;
    const r = $('#userBtn').getBoundingClientRect();
    el.style.top = r.bottom + 8 + 'px';
    el.style.right = innerWidth - r.right + 'px';
  }

  const REMIND = [[0, 'Не надо'], [5, 'за 5 мин'], [10, 'за 10 мин'], [15, 'за 15 мин'], [30, 'за 30 мин'], [60, 'за час']];

  // Настройки сообщений бота — в разделе «Уведомления»
  function prefsHTML(u) {
    return `<label class="menu-item">${icon('telegram', 20)}<span>Уведомления в Telegram</span><span class="spacer"></span>
        <input type="checkbox" class="switch" data-act-switch="notify"${u.notify === false ? '' : ' checked'}></label>
      <label class="menu-item">${icon('alarm', 20)}<span>Напоминать о встрече</span><span class="spacer"></span>
        <select class="menu-select" data-act-select="remind" aria-label="За сколько напоминать о встрече">
          ${REMIND.map(([m, t]) => `<option value="${m}"${(u.remindMin ?? 15) === m ? ' selected' : ''}>${t}</option>`).join('')}
        </select></label>
      <label class="menu-item">${icon('notes', 20)}<span>Описание встречи в приглашениях</span><span class="spacer"></span>
        <input type="checkbox" class="switch" data-act-switch="desc"${u.showDesc ? ' checked' : ''}></label>
      <button type="button" class="menu-item" data-act-gmail title="С этим адресом Google Meet пускает на встречи без ожидания">${icon('video', 20)}
        <span>Google для Meet</span><span class="spacer"></span><span class="pp-e gm-val">${esc(u.googleEmail || '') || 'Указать'}</span></button>`;
  }
  // Google-адрес для созвонов Google Meet: пусто — убрать
  function googleEmailDialog(onDone) {
    confirmDialog({
      title: 'Google для Meet',
      html: 'Адрес Google-аккаунта, под которым вы входите в Google Meet. С ним Meet пускает на встречи Переговорки без ожидания. Оставьте пустым, чтобы убрать.',
      extra: `<label class="f-label" for="gmEmail">Адрес Google-аккаунта</label>
        <input id="gmEmail" class="f-input" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false"
          placeholder="name@gmail.com" maxlength="200" value="${esc(state.me.googleEmail || '')}">`,
      ok: 'Сохранить',
      invalid: el => { const v = $('#gmEmail', el).value.trim(); return !!v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); },
      init: el => setTimeout(() => $('#gmEmail', el).focus(), 80),
      onSubmit: async ({ el }) => {
        state.me = (await api('PUT', 'api/me', { googleEmail: $('#gmEmail', el).value.trim() })).user;
        snackbar(state.me.googleEmail ? `Google для Meet: ${state.me.googleEmail}` : 'Google-адрес убран');
        onDone?.();
      },
    });
  }
  function bindPrefs(el) {
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-act-gmail]');
      if (b) googleEmailDialog(() => { $('.gm-val', b).textContent = state.me.googleEmail || 'Указать'; });
    });
    el.addEventListener('change', async e => {
      const sel = e.target.closest('[data-act-select="remind"]');
      if (sel) {
        const prev = state.me.remindMin ?? 15, min = Number(sel.value);
        try {
          state.me = (await api('PUT', 'api/me', { remindMin: min })).user;
          snackbar(min ? `Бот напомнит ${REMIND.find(r => r[0] === min)[1]} до встречи` : 'Напоминания выключены');
        } catch (err) { sel.value = prev; snackbar(err.message); }
        return;
      }
      const ds = e.target.closest('[data-act-switch="desc"]');
      if (ds) {
        haptic();
        try {
          state.me = (await api('PUT', 'api/me', { showDesc: ds.checked })).user;
          snackbar(ds.checked ? 'В приглашениях бот покажет описание встречи' : 'В приглашениях — без описания');
        } catch (err) { ds.checked = !ds.checked; snackbar(err.message); }
        return;
      }
      const sw = e.target.closest('[data-act-switch="notify"]');
      if (!sw) return;
      haptic();
      try {
        state.me = (await api('PUT', 'api/me', { notify: sw.checked })).user;
        snackbar(sw.checked ? 'Бот будет присылать новые встречи' : 'В Telegram — только важное, остальное — здесь, в ленте');
      } catch (err) { sw.checked = !sw.checked; snackbar(err.message); }
    });
  }

  // «Сегодня», «Завтра», «Пт, 7 ноября»
  function dayLabel(d) {
    const k = ymd(d);
    if (k === ymd(new Date())) return 'Сегодня';
    if (k === ymd(addDays(today(), 1))) return 'Завтра';
    return `${cap(WD_SHORT[wdi(d)].toLowerCase())}, ${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
  }
  const evWhen = e => `${dayLabel(parseYmd(e.date))}, ${fmtT(e.start)} – ${fmtT(e.end)}`;
  // «6 ноября в 14:05», в другом году — с годом
  function fmtStamp(ms) {
    const d = new Date(ms);
    const hm = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''} в ${hm}`;
  }
  // дата и время, а у свежего — ещё «только что» / «5 мин назад»
  function fmtAgo(ms) {
    const min = Math.floor((Date.now() - ms) / 60000);
    return fmtStamp(ms) + (min < 1 ? ' · только что' : min < 60 ? ` · ${min} мин назад` : '');
  }

  // ============ Уведомления ============
  // Что ждёт моего ответа (приглашения, просьбы отменить мои брони, новые пользователи — администратору),
  // лента того, что присылал бот, и настройки его сообщений.
  // На компьютере — попап у колокольчика, на телефоне — шторка из нижней панели.
  const notif = { items: [], more: false, unread: 0 };
  let notifView = null, notifTimer = 0;
  const NOTIF_IC = { freed: 'bell', invited: 'event', moved: 'time', cancelled: 'delete', removed: 'logout', nudge: 'campaign', declined: 'close', request: 'warn', 'request-done': 'check', role: 'shield' };

  async function loadNotifications() {
    if (!state.me) return;
    Object.assign(notif, await api('GET', 'api/notifications'));
    if (notifView) notifView.seen();
    renderBadges();
    if (notifView) notifView.draw();
  }

  // запросы считаем по броням, а не по ленте: так они пропадают, как только на них ответили — здесь или в боте
  function pendingAsks() {
    if (!state.me) return [];
    const t = ymd(new Date()), m = nowMin(), out = [];
    for (const e of state.events) {
      if (e.date < t || (e.date === t && e.end <= m)) continue;
      const rel = relation(e);
      if (rel === 'invited') out.push({ kind: 'invite', e });
      // по просьбе решает владелец брони — так же, как в боте
      if (rel === 'mine') for (const r of e.requests || []) if (Number(r.by) !== state.me.id) out.push({ kind: 'request', e, r });
    }
    out.sort((a, b) => a.e.date.localeCompare(b.e.date) || a.e.start - b.e.start);
    if (state.me.admin && state.pendingUsers) out.unshift({ kind: 'users', n: state.pendingUsers });
    return out;
  }

  function renderBadges() {
    const n = notif.unread + pendingAsks().length;
    for (const b of $$('[data-notif-badge]')) {
      b.textContent = n > 99 ? '99+' : n;
      b.hidden = !n;
    }
    const label = n ? `Уведомления: ${n} новых` : 'Уведомления';
    $('#notifBtn').setAttribute('aria-label', label);
    $('#tbNotif').setAttribute('aria-label', label);
  }

  function openNotifications() {
    if (notifView || !state.me) return;
    const sheet = isMobile();
    const el = document.createElement('div');
    el.className = (sheet ? 'sheet' : 'pop') + ' notif';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Уведомления');
    // вкладки: «Ждут ответа» — если есть что решать, иначе сразу лента
    let tab = pendingAsks().length ? 'asks' : 'feed', shown = '';
    // новые подсвечиваем, пока окно открыто, хотя на сервере они уже прочитаны; прочитанными считаем, когда открыли ленту
    const fresh = new Set();
    const seen = () => {
      if (tab !== 'feed') return;
      notif.items.forEach(n => { if (!n.read) fresh.add(n.id); });
      if (!notif.unread || !notif.items.length) return;
      notif.unread = 0;
      api('POST', 'api/notifications/read', { upTo: notif.items[0].id }).catch(() => {});
    };
    const askHTML = a => {
      if (a.kind === 'users') return `<div class="nt-ask">
        <div class="req-h">${icon('shield', 18)}<span>${a.n} ${plural(a.n, 'пользователь ждёт', 'пользователя ждут', 'пользователей ждут')} проверки</span></div>
        <div class="req-a"><button type="button" class="btn-filled" data-act="users">Открыть</button></div></div>`;
      const ev = `<button type="button" class="nt-ev" data-open="${esc(a.e.id)}" style="--ev:${colorOf(a.e.color)}"><span class="sq"></span>
        <span><b>${esc(a.e.title) || '(Без названия)'}</b><small>${evWhen(a.e)}</small></span></button>`;
      if (a.kind === 'invite') {
        // когда позвали — по ленте, а если записи там нет — когда создана бронь
        const n = notif.items.find(x => (x.kind === 'invited' || x.kind === 'moved') && x.event && x.event.id === a.e.id);
        const at = n ? n.at : a.e.createdAt;
        return `<div class="nt-ask">
        <div class="req-h">${icon('help', 18)}<span>Вас позвали на встречу — вы придёте?</span></div>${ev}
        ${at ? `<div class="nt-at">${n ? 'Позвали' : 'Бронь создана'} ${fmtAgo(at)}</div>` : ''}
        <div class="req-a"><button type="button" class="btn-outline" data-rsvp="declined" data-id="${esc(a.e.id)}">${icon('close', 18)}Не приду</button>
          <button type="button" class="btn-filled" data-rsvp="accepted" data-id="${esc(a.e.id)}">${icon('check', 18)}Приду</button></div></div>`;
      }
      return `<div class="nt-ask${a.r.kind === 'move' ? '' : ' warn'}">
        <div class="req-h">${reqHead(a.r)}</div>${ev}
        ${reqSlot(a.r)}<div class="req-r">${esc(a.r.reason)}</div>
        ${a.r.at ? `<div class="nt-at">Попросили ${fmtAgo(a.r.at)}</div>` : ''}
        <div class="req-a">${reqButtons(a.r, a.e.id)}</div></div>`;
    };
    const itemHTML = n => `<button type="button" class="nt-item${fresh.has(n.id) ? ' unread' : ''}" data-n="${n.id}">
      <span class="nt-ic k-${esc(n.kind)}">${icon(NOTIF_IC[n.kind] || 'bell', 20)}</span>
      <span class="nt-main"><span class="nt-title">${esc(n.title)}</span>
        ${n.event ? `<small class="nt-evl">${esc(n.event.title) || '(Без названия)'} · ${evWhen(n.event)}</small>` : ''}
        ${n.note ? `<small>${esc(n.note)}</small>` : ''}
        <small class="nt-at">${fmtAgo(n.at)}</small></span></button>`;
    const draw = () => {
      const asks = pendingAsks();
      const tabBtn = (t, label, n) => `<button type="button" role="tab" data-tab="${t}" aria-selected="${tab === t}" class="${tab === t ? 'on' : ''}">${label}${n ? `<span class="badge">${n}</span>` : ''}</button>`;
      $('.nt-tabs', el).innerHTML = tabBtn('asks', 'Ждут ответа', asks.length) + tabBtn('feed', 'Лента', notif.unread) + tabBtn('prefs', 'Настройки', 0);
      // настройки не перерисовываем: открытый список «Напоминать» закрылся бы от любого обновления брони
      if (tab === 'prefs' && shown === 'prefs') return;
      shown = tab;
      const body = $('.nt-body', el);
      if (tab === 'asks') body.innerHTML = asks.length ? asks.map(askHTML).join('')
        : '<div class="mine-empty">Ничего не ждёт вашего ответа. Здесь появятся приглашения на встречи и просьбы отменить или перенести ваши брони.</div>';
      else if (tab === 'feed') body.innerHTML = (notif.items.length ? notif.items.map(itemHTML).join('')
        : '<div class="mine-empty">Здесь будет всё, что присылает бот: приглашения, переносы, отмены и ответы на ваши просьбы.</div>')
        + (notif.more ? '<button type="button" class="btn-text nt-more" data-more>Показать ещё</button>' : '');
      else body.innerHTML = `<div class="nt-prefs">${prefsHTML(state.me)}</div>
        <div class="mine-empty">В ленте здесь собирается всё, даже если сообщения бота выключены. О смене роли бот напишет в любом случае.</div>`;
    };
    el.innerHTML = `<div class="mine-h"><h2>Уведомления</h2>${sheet ? '' : `<button type="button" class="icon-btn" data-close aria-label="Закрыть">${icon('close')}</button>`}</div>
      <div class="nt-tabs" role="tablist"></div><div class="nt-body" role="tabpanel"></div>`;
    const L = pushLayer(el, { scrim: sheet, onClose: () => { notifView = null; } });
    notifView = { draw, seen };
    seen();
    renderBadges();
    draw();
    bindPrefs(el);
    loadNotifications().catch(() => {});
    const openEvent = id => {
      const ev = state.events.find(x => x.id === id);
      if (!ev) return false;
      closeLayer(L);
      setCursor(parseYmd(ev.date));
      render();
      openDetails(ev.id, $(`#main [data-id="${CSS.escape(ev.id)}"]`) || $(isMobile() ? '#mPeriod' : '#periodTitle'));
      return true;
    };
    el.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
    el.addEventListener('click', async e => {
      if (e.target.closest('[data-close]')) { closeLayer(L); return; }
      const t = e.target.closest('[data-tab]');
      if (t) {
        if (t.dataset.tab === tab) return;
        haptic();
        tab = t.dataset.tab;
        seen();
        renderBadges();
        draw();
        el.scrollTop = 0;
        return;
      }
      if (e.target.closest('[data-act="users"]')) { closeLayer(L); openAdmin('users'); return; }
      const rsvp = e.target.closest('[data-rsvp]');
      if (rsvp) {
        haptic();
        setBusy(rsvp, true);
        try {
          const r = await api('POST', `api/events/${encodeURIComponent(rsvp.dataset.id)}/rsvp`, { answer: rsvp.dataset.rsvp });
          upsertLocal(normalizeEvent(r.event));
          refresh();
          snackbar(rsvp.dataset.rsvp === 'accepted' ? 'Отметили: вы придёте' : 'Отметили: вы не придёте — автор узнает');
        } catch (err) { setBusy(rsvp, false); snackbar(err.message); }
        return;
      }
      const keep = e.target.closest('[data-keep]');
      if (keep) {
        setBusy(keep, true);
        try {
          upsertLocal(normalizeEvent((await api('POST', `api/cancel-requests/${keep.dataset.keep}`, { approve: false })).event));
          refresh();
          snackbar('Бронь оставлена — мы сообщим об этом в Telegram');
        } catch (err) { setBusy(keep, false); snackbar(err.message); }
        return;
      }
      const approve = e.target.closest('[data-approve]');
      if (approve) {
        const ev = state.events.find(x => x.id === approve.dataset.id);
        const r = ev && (ev.requests || []).find(x => String(x.id) === approve.dataset.approve);
        if (r) cancelEvent(ev, r, refresh);
        return;
      }
      const mv = e.target.closest('[data-move], [data-pick]');
      if (mv) {
        const ev = state.events.find(x => x.id === mv.dataset.id);
        const r = ev && (ev.requests || []).find(x => String(x.id) === (mv.dataset.move || mv.dataset.pick));
        if (!r) return;
        if (mv.dataset.move) { if (await acceptMove(r, mv)) refresh(); } else { closeLayer(L); pickMoveTime(ev, r); }
        return;
      }
      const more = e.target.closest('[data-more]');
      if (more) {
        setBusy(more, true);
        try {
          const r = await api('GET', `api/notifications?before=${notif.items[notif.items.length - 1].id}`);
          notif.items.push(...r.items);
          notif.more = r.more;
          draw();
        } catch (err) { setBusy(more, false); snackbar(err.message); }
        return;
      }
      const open = e.target.closest('[data-open]');
      if (open) { openEvent(open.dataset.open); return; }
      const item = e.target.closest('[data-n]');
      if (!item) return;
      const n = notif.items.find(x => String(x.id) === item.dataset.n);
      if (!n) return;
      if (n.kind === 'role') { if (state.me.admin) { closeLayer(L); openAdmin(); } return; }
      if (n.kind === 'freed') {
        if (started(n.event.date, n.event.start)) { snackbar('Это время уже наступило'); return; }
        closeLayer(L);
        bookSlot(n.event);
        return;
      }
      if (n.event && !openEvent(n.event.id)) snackbar(n.kind === 'cancelled' ? 'Эта встреча отменена' : 'Этой брони уже нет');
    });
    if (sheet) return;
    const r = $('#notifBtn').getBoundingClientRect();
    el.style.top = r.bottom + 8 + 'px';
    el.style.right = innerWidth - r.right + 'px';
  }

  // Будущие брони, где вошедший — автор, участник или тот, кто бронировал
  function myEvents() {
    const u = state.me;
    if (!u) return [];
    const p = u.person, t = ymd(new Date()), m = nowMin();
    const isMe = x => !!(x && p && (x.id === p.id || samePerson(x, p)));
    return state.events
      .filter(e => (e.date > t || (e.date === t && e.end > m))
        && (isMe(e.author) || e.participants.some(isMe) || (e.createdBy && e.createdBy.id === u.id)))
      .map(e => {
        const rel = relation(e);
        const role = isMe(e.author) ? 'Автор' : rel === 'mine' ? 'Бронировал(а)'
          : rel === 'invited' ? 'Ждут вашего ответа' : rel === 'declined' ? 'Вы не придёте' : 'Участник';
        return { e, rel, role };
      })
      .sort((a, b) => a.e.date.localeCompare(b.e.date) || a.e.start - b.e.start);
  }

  function openMine() {
    const list = myEvents(), sheet = isMobile();
    const el = document.createElement('div');
    el.className = sheet ? 'sheet mine' : 'name-card mine';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Мои брони');
    let html = `<div class="mine-h"><h2>Мои брони</h2>${sheet ? '' : `<button type="button" class="icon-btn" data-close aria-label="Закрыть">${icon('close')}</button>`}</div>`;
    if (!list.length && !state.watches.length) html += '<div class="mine-empty">Впереди встреч нет. Здесь появятся брони, где вы автор или участник.</div>';
    let last = '';
    for (const { e, rel, role } of list) {
      if (e.date !== last) { html += `<div class="mine-day">${dayLabel(parseYmd(e.date))}</div>`; last = e.date; }
      html += `<button type="button" class="mine-ev rel-${rel}" data-id="${e.id}" style="--ev:${colorOf(e.color)}">
        <span class="mine-t">${fmtT(e.start)}<small>${fmtT(e.end)}</small></span>
        <span class="mine-main"><span class="mine-title">${relMark(rel, 14)}${esc(e.title) || '(Без названия)'}</span><small>${role}${e.team ? ` · ${esc(e.team)}` : ''}</small></span></button>`;
    }
    if (state.watches.length) {
      html += '<div class="mine-day">Жду освобождения</div>' + state.watches.map(w => `<div class="mine-w">${icon('bell', 20)}
        <span class="mine-main"><span class="mine-title">${dayLabel(parseYmd(w.date))}, ${fmtT(w.start)} – ${fmtT(w.end)}</span>
          <small>${esc(w.room?.name || 'Зал')} · сообщим в Telegram, когда освободится</small></span>
        <button type="button" class="icon-btn" data-unwatch="${w.id}" aria-label="Не ждать" title="Не ждать">${icon('close', 20)}</button></div>`).join('');
    }
    el.innerHTML = html;
    const L = pushLayer(el, { scrim: true });
    if (!sheet) L.wrap.classList.add('center');
    el.addEventListener('click', async e => {
      if (e.target.closest('[data-close]')) { closeLayer(L); return; }
      const uw = e.target.closest('[data-unwatch]');
      if (uw) {
        setBusy(uw, true);
        try { await unwatch(uw.dataset.unwatch); uw.closest('.mine-w').remove(); snackbar('Больше не ждём'); }
        catch (err) { setBusy(uw, false); snackbar(err.message); }
        return;
      }
      const b = e.target.closest('[data-id]');
      if (!b) return;
      const ev = state.events.find(x => x.id === b.dataset.id);
      closeLayer(L);
      if (!ev) return;
      setCursor(parseYmd(ev.date));
      render();
      openDetails(ev.id, $(`#main [data-id="${CSS.escape(ev.id)}"]`) || $(isMobile() ? '#mPeriod' : '#periodTitle'));
    });
  }

  // ============ Команды ============
  // У команды есть владелец и состав. Публичную видят все, вступить и добавить людей может любой; закрытую видят все,
  // а состав меняют владелец и администратор; скрытую видят только владелец, участники и администратор.
  // Переименовать, сменить тип или владельца и удалить команду могут владелец и администратор.
  // Выбрали команду в брони — её участники добавляются в «Участники».
  const TEAM_KIND = {
    public: ['team', 'Публичная', 'Видят все, любой может вступить и добавить людей'],
    closed: ['lock', 'Закрытая', 'Видят все, состав меняют владелец и администратор'],
    hidden: ['visibility_off', 'Скрытая', 'Видят только владелец, участники и администратор'],
  };
  // «Все» — системная команда: участники группы в Telegram, кроме исключённых администратором
  const ALL_KIND = ['people', 'Все участники', 'Все участники группы в Telegram, кроме исключённых'];
  const kindOf = t => TEAM_KIND[t.kind] || ALL_KIND;
  const inTeam = t => !!state.me && t.members.some(m => m.tg === state.me.id);
  const teamManager = t => !!state.me && (state.me.admin || t.owner?.id === state.me.id);
  const teamStaff = t => teamManager(t) || t.members.some(x => x.tg === state.me?.id && x.manager);
  const teamSub = t => [kindOf(t)[1], `${t.members.length} ${plural(t.members.length, 'участник', 'участника', 'участников')}`,
    t.excluded?.length && `исключено ${t.excluded.length}`, t.owner && `владелец ${t.owner.name}`].filter(Boolean).join(' · ');
  // --- рабочая группа: её настраивает администратор в «Все» ---
  // Что бот может в группе: без прав администратора он не видит обычные сообщения и уход участников
  function botNote(s) {
    if (!s.groupChatId || !s.bot) return '';
    if (s.botInGroup === 'administrator' || s.botInGroup === 'creator') {
      return `<div class="adm-note">${icon('check', 18)}<span>Бот — администратор группы: видит сообщения «Бронь» и сразу узнаёт, кто вышел из группы.</span></div>`;
    }
    if (s.botInGroup === 'member' || s.botInGroup === 'restricted') {
      return `<div class="adm-note warn">${icon('warn', 18)}<span>Бот в группе, но не администратор. Сделайте его администратором —
        можно выключить все права: тогда он увидит сообщения «Бронь», а вышедшие из группы потеряют доступ сразу, а не в течение 10 минут.</span></div>`;
    }
    return `<div class="adm-note warn">${icon('warn', 18)}<span>Бот не видит эту группу — добавьте его туда.</span></div>`;
  }
  function everyText(m) {
    if (m === 1440) return 'раз в сутки';
    if (m === 60) return 'каждый час';
    return m < 60 ? `каждые ${m} минут` : `каждые ${m / 60} ${m / 60 < 5 ? 'часа' : 'часов'}`;
  }
  // Итог последней сверки с группой
  function sweepNote(s) {
    if (!s.groupSweep) return '';
    const l = s.sweepLast;
    if (!l) return '<p class="f-hint">Первая сверка — в течение минуты после включения.</p>';
    const facts = [`проверено ${l.checked}`,
      l.blocked.length && `заблокированы: ${esc(l.blocked.join(', '))}`,
      l.unblocked.length && `вернулись: ${esc(l.unblocked.join(', '))}`,
      l.skipped.length && `админы не в группе (не тронуты): ${esc(l.skipped.join(', '))}`,
      l.failed && `Telegram не ответил про ${l.failed}`,
      l.people?.added?.length && `в участники: ${esc(l.people.added.join(', '))}`,
      l.people?.removed?.length && `убраны из участников: ${esc(l.people.removed.join(', '))}`].filter(Boolean).join(' · ');
    return `<div class="adm-note${l.error ? ' warn' : ''}">${icon(l.error ? 'warn' : 'check', 18)}<span>Сверка с группой ${fmtWhen(l.at)}: ${facts}.
      ${l.error ? `<br>${esc(l.error)}` : ''}</span></div>`;
  }
  // Что включено у рабочей группы — одной строкой
  const groupFacts = s => [s.groupNotify && 'пишем о бронях', s.groupAccess && 'пускаем только участников',
    s.groupSweep && `блокируем ушедших, сверка ${everyText(s.sweepEvery)}`].filter(Boolean).join(' · ');
  // Переключатель в диалоге: подпись, пояснение мелким и сам переключатель
  const dlgSwitch = (id, label, hint, on) => `<label class="cd-sw"><span>${label}${hint ? `<small>${hint}</small>` : ''}</span>
    <input type="checkbox" class="switch" id="${id}"${on ? ' checked' : ''}></label>`;
  let teamsView = null, teamsTimer = 0;

  // open — id команды, которую показать сразу (из админки — «Все»)
  function openTeams(open = null) {
    if (teamsView || !state.me) return;
    const sheet = isMobile();
    const el = document.createElement('div');
    el.className = (sheet ? 'sheet' : 'name-card') + ' mine teams';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Команды');
    let cur = open ?? null; // id открытой команды; null — список; 'new' — новая команда
    // настройки рабочей группы — администратору в «Все»; грузим, когда он её открыл
    let wg = null, wgLoad = null;
    const loadWg = () => (wgLoad ||= api('GET', 'api/admin/settings').then(r => { wg = r; if (current()?.kind === 'all') render(); },
      e => { wgLoad = null; snackbar(e.message); }));
    function groupRow() {
      if (!wg) { loadWg(); return `<div class="tm-info">${icon('bell', 18)}<span>Рабочая группа…</span></div>`; }
      const facts = groupFacts(wg);
      return `<div class="tm-info">${icon('bell', 18)}<span>${wg.groupChatId
        ? `Рабочая группа <b>${esc(wg.groupChatId)}</b>${wg.groupTopicId ? `, тема <b>${esc(wg.groupTopicId)}</b>` : ''}<small>${esc(facts || 'уведомления, доступ и сверка выключены')}</small>`
        : 'Рабочая группа не указана — о бронях в Telegram не пишем, «Все» не собирается'}</span>
        ${wg.groupChatId ? `<button type="button" class="icon-btn sm" data-wg-test aria-label="Проверить группу" title="Проверить — бот пришлёт в группу проверочное сообщение">${icon('test', 20)}</button>` : ''}
        ${wg.groupSweep ? `<button type="button" class="icon-btn sm" data-wg-log aria-label="Журнал сверок" title="Журнал — все сверки с группой">${icon('history', 20)}</button>
          <button type="button" class="icon-btn sm" data-wg-sweep aria-label="Сверить с группой" title="Сверить пользователей с группой прямо сейчас">${icon('sync', 20)}</button>` : ''}
        <button type="button" class="icon-btn sm" data-wg aria-label="Настроить рабочую группу" title="Настроить рабочую группу">${icon(wg.groupChatId ? 'edit' : 'add', 20)}</button></div>`
        + (wg.groupChatId ? botNote(wg) + sweepNote(wg) : '');
    }
    const sel = new Set(); // отмеченные галочкой участники открытой команды (id из people)
    // tools — значки действий справа от названия
    const head = (title, back, tools = '') => `<div class="mine-h">${back ? `<button type="button" class="icon-btn" data-back aria-label="Назад">${icon('left')}</button>` : ''}
      <h2>${esc(title)}</h2>${tools}${sheet ? '' : `<button type="button" class="icon-btn" data-close aria-label="Закрыть">${icon('close')}</button>`}</div>`;
    const star = (t, size) => `<button type="button" class="icon-btn sm tm-fav${t.favorite ? ' on' : ''}" data-fav="${t.id}" aria-pressed="${!!t.favorite}"
      aria-label="${t.favorite ? 'Убрать из избранного' : 'В избранное'}: ${esc(t.name)}" title="${t.favorite ? 'Убрать из избранного' : 'В избранное — будет сверху в брони'}">${icon(t.favorite ? 'star' : 'star_border', size)}</button>`;
    const row = t => `<div class="tm-line"><button type="button" class="tm-row" data-team="${t.id}">${icon(kindOf(t)[0], 20)}
      <span class="mine-main"><span class="mine-title">${esc(t.name)}</span><small>${esc(teamSub(t))}</small></span></button>
      ${star(t, 20)}<span class="tm-go" data-team="${t.id}">${icon('right', 20)}</span></div>`;
    function listHTML() {
      // избранные — отдельно сверху, остальные — мои и другие
      const fav = state.teams.filter(t => t.favorite), rest = state.teams.filter(t => !t.favorite);
      const mine = rest.filter(inTeam), other = rest.filter(t => !inTeam(t));
      return head('Команды') + `<button type="button" class="btn-filled tm-new" data-new>${icon('add', 20)}Новая команда</button>`
        + (fav.length ? '<div class="mine-day">Избранные</div>' + fav.map(row).join('') : '')
        + (mine.length ? '<div class="mine-day">Мои</div>' + mine.map(row).join('')
          : fav.some(inTeam) ? ''
          : '<div class="mine-empty">Вы пока ни в одной команде. Создайте свою или вступите в публичную.</div>')
        + (other.length ? '<div class="mine-day">Другие</div>' + other.map(row).join('') : '');
    }
    // журнал команды: logOf — id команды, чей журнал открыт; записи грузятся страницами
    let logOf = null, log = null;
    function logHTML(t) {
      return head(`Журнал · ${esc(t.name)}`, true) + `<p class="f-hint tm-log-hint">Кого бот добавил в команду и убрал из неё по её группе — сверки и вступившие, вышедшие, написавшие.</p>
        <ul class="adm-log tm-log">${!log ? '<li class="adm-empty">Загрузка…</li>'
          : log.checks.length ? log.checks.map(c => logItem(c, true)).join('') : '<li class="adm-empty">Записей пока нет</li>'}</ul>
        ${log?.more ? '<div class="adm-more"><button type="button" class="btn-outline" data-log-more>Показать ещё</button></div>' : ''}`;
    }
    async function loadTeamLog(t, btn) {
      const id = t.id, before = log?.checks.length ? log.checks[log.checks.length - 1].id : 0;
      setBusy(btn, true);
      try {
        const r = await api('GET', `api/teams/${id}/checks?before=${before}`);
        if (logOf !== id) return; // пока грузилось, журнал закрыли
        log = { checks: [...(before ? log.checks : []), ...r.checks], more: r.more };
        render();
      } catch (e) { setBusy(btn, false); snackbar(e.message); }
    }
    function newHTML() {
      return head('Новая команда', true) + `<div class="tm-form">
        <label class="f-label" for="tmName">Название</label>
        <input id="tmName" class="f-input" maxlength="60" autocomplete="off" placeholder="Например, Логистика">
        <div class="f-label">Кто видит</div>
        <div class="cd-choice" role="radiogroup">${Object.entries(TEAM_KIND).map(([k, [ic, label, hint]], i) =>
          `<label class="cd-opt"><input type="radio" name="tmKind" value="${k}"${i ? '' : ' checked'}>${icon(ic, 20)}<span class="mine-main"><b>${label}</b><small>${hint}</small></span></label>`).join('')}</div>
        <div class="auth-err" role="alert" hidden></div>
        <div class="name-actions"><button type="button" class="btn-text" data-back>Отмена</button><button type="button" class="btn-filled" data-create>Создать</button></div></div>`;
    }
    // кого можно отметить галочкой: с кем есть массовое действие (убрать, менеджер; у «Все» — исключить, вернуть)
    const pickable = (t, m) => (t.kind === 'all' ? teamManager(t)
      : teamStaff(t) && !(t.owner && m.tg === t.owner.id) && (teamManager(t) || !m.manager));
    const chk = (m, label) => `<input type="checkbox" class="tm-chk" data-sel="${m.id}"${sel.has(m.id) ? ' checked' : ''} aria-label="Выбрать: ${esc(label)}">`;
    // заголовок раздела: «Выбрать всех» — если есть кого отмечать
    const secHead = (title, list, key) => `<div class="mine-day tm-sec">${list.length
      ? `<label class="tm-all"><input type="checkbox" class="tm-chk" data-selall="${key}" aria-label="Выбрать всех: ${esc(title)}"><span>${title} · ${list.length}</span></label>`
      : `<span>${title}</span>`}</div>`;
    function allHTML(t) {
      const adm = teamManager(t);
      const me = m => m.tg === state.me.id;
      const line = (m, out) => `<div class="tm-member${out ? ' out' : ''}">${adm ? chk(m, personLabel(m)) : ''}${avatar(m, 32)}<span class="mine-main">
          <span class="mine-title">${esc(personLabel(m))}${me(m) ? ' (вы)' : ''}</span>${m.name && m.email ? `<small>${esc(m.email)}</small>` : ''}</span>
        ${adm || me(m) ? (out
          ? `<button type="button" class="icon-btn sm" data-incl="${m.id}" aria-label="Вернуть: ${esc(personLabel(m))}" title="Вернуть в «Все»">${icon('add', 18)}</button>`
          : `<button type="button" class="icon-btn sm" data-excl="${m.id}" aria-label="Исключить: ${esc(personLabel(m))}" title="Исключить из «Все»">${icon('block', 18)}</button>`) : ''}</div>`;
      const pickM = adm ? t.members : [], pickX = adm ? t.excluded : [];
      const selfIn = t.members.find(me), selfOut = t.excluded.find(me);
      return head(t.name, true, star(t, 22))
        + `<div class="tm-info">${icon(ALL_KIND[0], 18)}<span>Все участники группы в Telegram — состав обновляется сам: кто вступил в группу, появляется здесь.
          Исключённых не добавляет в бронь выбор этой команды${adm ? '' : '; исключить себя и вернуться может каждый, других — администратор'}.</span></div>`
        + (state.me.admin ? groupRow() : '')
        + (selfIn ? `<div class="tm-acts"><button type="button" class="btn-outline sm danger" data-excl="${selfIn.id}">${icon('block', 18)}Исключить себя</button></div>`
          : selfOut ? `<div class="tm-acts"><button type="button" class="btn-filled sm" data-incl="${selfOut.id}">Вернуться в «Все»</button></div>` : '')
        + (pickM.length ? secHead('Участники', pickM, 'members') : `<div class="mine-day">Участники · ${t.members.length}</div>`)
        + (t.members.map(m => line(m, false)).join('') || '<div class="mine-empty">В группе пока никого — участников группы видно в «Администрировании».</div>')
        + (t.excluded.length ? (pickX.length ? secHead('Исключены', pickX, 'excluded') : `<div class="mine-day">Исключены · ${t.excluded.length}</div>`)
          + t.excluded.map(m => line(m, true)).join('') : '')
        + '<div class="tm-bulk" hidden></div>';
    }
    function teamHTML(t) {
      if (t.kind === 'all') return allHTML(t);
      const mgr = teamManager(t), staff = teamStaff(t), selfM = t.members.find(m => m.tg === state.me.id);
      const people = t.members.map(m => {
        const owner = t.owner && m.tg === t.owner.id, self = m.tg === state.me.id;
        // менеджер убирает обычных участников, менеджеров — владелец и администратор
        const rm = !owner && (mgr || self || (staff && !m.manager));
        const role = owner ? 'владелец' : m.manager ? 'менеджер' : '';
        // владельцем можно сделать участника, который входил в Переговорку
        const own = mgr && !owner && m.tg;
        // у тех, кого нельзя отметить, — пустое место под галочку, чтобы строки не съезжали
        const box = staff ? (pickable(t, m) ? chk(m, personLabel(m)) : '<span class="tm-chk-gap"></span>') : '';
        return `<div class="tm-member">${box}${avatar(m, 32)}<span class="mine-main"><span class="mine-title">${esc(personLabel(m))}${self ? ' (вы)' : ''}</span>
            ${m.name && m.email ? `<small>${esc(m.email)}</small>` : ''}</span>${role ? `<span class="tm-owner">${role}</span>` : ''}
          ${mgr && !owner && (m.tg || m.manager) ? `<button type="button" class="icon-btn sm tm-mgr${m.manager ? ' on' : ''}" data-mgr="${m.id}" aria-pressed="${!!m.manager}"
            aria-label="${m.manager ? 'Снять менеджера' : 'Сделать менеджером'}: ${esc(personLabel(m))}" title="${m.manager ? 'Снять менеджера' : 'Сделать менеджером — сможет менять состав'}">${icon('badge', 18)}</button>` : ''}
          ${own ? `<button type="button" class="icon-btn sm" data-owner="${m.tg}" aria-label="Сделать владельцем: ${esc(personLabel(m))}" title="Сделать владельцем">${icon('key', 18)}</button>` : ''}
          ${rm ? `<button type="button" class="icon-btn sm" data-rm="${m.id}" aria-label="${self ? 'Выйти из команды' : 'Убрать ' + esc(personLabel(m))}" title="${self ? 'Выйти' : 'Убрать'}">${icon(self ? 'logout' : 'close', 18)}</button>` : ''}</div>`;
      }).join('');
      const tools = star(t, 22) + (mgr ? `<button type="button" class="icon-btn" data-ren aria-label="Переименовать" title="Переименовать">${icon('edit', 20)}</button>
        <button type="button" class="icon-btn tm-del" data-del aria-label="Удалить команду" title="Удалить команду">${icon('delete', 20)}</button>` : '');
      return head(t.name, true, tools)
        + `<div class="tm-info">${icon(kindOf(t)[0], 18)}<span><b>${kindOf(t)[1]}</b> — ${kindOf(t)[2].toLowerCase()}${t.owner ? `. Владелец — ${esc(t.owner.name)}` : ''}</span>
          ${mgr ? `<button type="button" class="icon-btn sm" data-kind aria-label="Кто видит команду" title="Кто видит команду">${icon('visibility', 20)}</button>` : ''}</div>`
        // своя группа для уведомлений о бронях — её видят и меняют владелец и администратор
        + (mgr ? `<div class="tm-info">${icon('bell', 18)}<span>${t.chat
          ? `Брони команды бот пишет и в её группу <b>${esc(t.chat.id)}</b>${t.chat.topic ? `, тема <b>${esc(t.chat.topic)}</b>` : ''}${
            t.chat.sync ? `<small>Состав — по группе: сверка ${everyText(t.chat.every)}, вступивших бот добавляет сам</small>` : ''}`
          : 'Своей группы для уведомлений нет — о бронях пишем только в общую группу'}</span>
          ${t.chat?.sync ? `<button type="button" class="icon-btn sm" data-chat-log aria-label="Журнал команды" title="Журнал — кого бот добавил и убрал по группе">${icon('history', 20)}</button>` : ''}
          ${t.chat?.sync ? `<button type="button" class="icon-btn sm" data-chat-sweep aria-label="Сверить состав с группой" title="Сверить состав с группой прямо сейчас">${icon('sync', 20)}</button>` : ''}
          ${t.chat ? `<button type="button" class="icon-btn sm" data-chat-test aria-label="Проверить группу" title="Проверить группу — бот пришлёт туда сообщение">${icon('test', 20)}</button>` : ''}
          <button type="button" class="icon-btn sm" data-chat aria-label="${t.chat ? 'Изменить группу' : 'Указать группу'}" title="${t.chat ? 'Изменить группу' : 'Указать группу'}">${icon(t.chat ? 'edit' : 'add', 20)}</button></div>`
          // остальным — без id группы: только почему состав меняется сам
          : t.synced ? `<div class="tm-info">${icon('sync', 18)}<span>Состав ведёт группа команды в Telegram: вступившие в неё добавляются сами, вышедшие — убираются</span></div>` : '')
        + (!inTeam(t) && t.kind === 'public' ? '<div class="tm-acts"><button type="button" class="btn-filled sm" data-join>Вступить</button></div>'
          : selfM && !(t.owner && t.owner.id === state.me.id)
            ? `<div class="tm-acts"><button type="button" class="btn-outline sm danger" data-rm="${selfM.id}">${icon('logout', 18)}Выйти из команды</button></div>` : '')
        + (t.members.some(m => pickable(t, m)) ? secHead('Участники', t.members, 'members') : `<div class="mine-day">Участники · ${t.members.length}</div>`)
        + (t.kind === 'public' || staff ? `<div class="f-field tm-add"><input class="f-input" data-add placeholder="Добавить: имя, @username или email" autocomplete="off" enterkeyhint="enter" aria-label="Добавить в команду">
            <ul class="sugg tm-sugg" role="listbox" hidden></ul></div>` : '')
        + (people || '<div class="mine-empty">В команде пока никого.</div>')
        + '<div class="tm-bulk" hidden></div>';
    }
    // Панель массовых действий внизу и состояние «Выбрать всех»
    function syncBulk(t) {
      const bar = $('.tm-bulk', el);
      if (!t || !bar) return;
      const ms = t.members.filter(m => sel.has(m.id) && pickable(t, m)), xs = (t.excluded || []).filter(m => sel.has(m.id));
      for (const [key, list] of [['members', t.members.filter(m => pickable(t, m))], ['excluded', t.excluded || []]]) {
        const box = $(`[data-selall="${key}"]`, el);
        if (!box) continue;
        const n = list.filter(m => sel.has(m.id)).length;
        box.checked = !!n && n === list.length;
        box.indeterminate = !!n && n < list.length;
      }
      const n = ms.length + xs.length;
      bar.hidden = !n;
      if (!n) return;
      // действие — значок и число, к скольким выбранным оно применится; полное название — в подсказке
      const b = (act, ic, label, k, cls = '') => (k ? `<button type="button" class="btn-outline sm${cls}" data-bulk="${act}"
        aria-label="${label}: ${k}" title="${label}: ${k}">${icon(ic, 18)}${k}</button>` : '');
      const acts = t.kind === 'all'
        ? b('exclude', 'block', 'Исключить из «Все»', ms.length, ' danger') + b('include', 'add', 'Вернуть в «Все»', xs.length)
        : (teamManager(t) ? b('manager', 'badge', 'Сделать менеджерами', ms.filter(m => !m.manager && m.tg).length)
            + b('unmanager', 'badge', 'Снять менеджеров', ms.filter(m => m.manager).length, ' on') : '')
          + b('remove', 'person_remove', 'Убрать из команды', ms.length, ' danger');
      bar.innerHTML = `<button type="button" class="icon-btn sm" data-selnone aria-label="Снять выбор" title="Снять выбор">${icon('close', 20)}</button>
        <b>Выбрано: ${n}</b><span class="tm-bulk-acts">${acts}</span>`;
    }
    // Массовое действие: ids — кого именно (для «менеджеров» — только тех, к кому оно применимо)
    async function bulk(t, action, ids) {
      state.teams = (await api('PATCH', `api/teams/${t.id}/members`, { ids, action })).teams;
      for (const id of ids) sel.delete(id);
      render();
    }
    function runBulk(t, action) {
      const ms = t.members.filter(m => sel.has(m.id) && pickable(t, m)), xs = (t.excluded || []).filter(m => sel.has(m.id));
      const names = list => list.slice(0, 5).map(m => `<b>${esc(personLabel(m))}</b>`).join(', ') + (list.length > 5 ? ` и ещё ${list.length - 5}` : '');
      const count = k => `${k} ${plural(k, 'человека', 'человек', 'человек')}`;
      if (action === 'include') {
        bulk(t, 'include', xs.map(m => m.id)).then(() => snackbar(`Вернули в «${t.name}»: ${count(xs.length)}`), x => snackbar(x.message));
      } else if (action === 'manager' || action === 'unmanager') {
        const list = ms.filter(m => (action === 'manager' ? !m.manager && m.tg : m.manager));
        bulk(t, action, list.map(m => m.id)).then(() => snackbar(action === 'manager'
          ? `Менеджеры теперь: ${count(list.length)} — могут менять состав` : `Сняли менеджеров: ${count(list.length)}`), x => snackbar(x.message));
      } else if (action === 'exclude') {
        confirmDialog({
          title: `Исключить из «${t.name}»?`,
          html: `${names(ms)} — их не будет добавлять в бронь при выборе команды «${esc(t.name)}». В группе и в Переговорке они останутся, вернуть можно здесь же.`,
          ok: 'Исключить', danger: true,
          async onSubmit() { await bulk(t, 'exclude', ms.map(m => m.id)); snackbar(`Исключили: ${count(ms.length)}`); },
        });
      } else if (action === 'remove') {
        const self = ms.some(m => m.tg === state.me.id);
        confirmDialog({
          title: `Убрать из команды: ${count(ms.length)}?`,
          html: `${names(ms)} больше не будут в команде <b>${esc(t.name)}</b>.${self ? ' Вы тоже среди выбранных — выйдете из команды.' : ''} В уже созданных бронях ничего не изменится.`,
          ok: 'Убрать', danger: true,
          async onSubmit() { await bulk(t, 'remove', ms.map(m => m.id)); snackbar(`Убрали из команды: ${count(ms.length)}`); },
        });
      }
    }
    // Рабочая группа: уведомления о бронях, доступ только участникам и блокировка ушедших — раньше это было в настройках админки
    function groupDialog() {
      const s = wg;
      const val = d => ({ groupChatId: $('#cdChat', d).value.trim(), groupTopicId: $('#cdTopic', d).value.trim(),
        groupNotify: $('#cdNotify', d).checked, groupAccess: $('#cdAccess', d).checked, groupSweep: $('#cdSweep', d).checked,
        sweepEvery: Number($('#cdEvery', d).value) });
      confirmDialog({
        title: 'Рабочая группа',
        html: 'Из её участников собирается «Все». Добавьте бота в группу и отправьте там <code>/chatid</code> (в нужной теме) — он ответит её id.',
        extra: `<label class="f-label" for="cdChat">id группы</label>
          <input id="cdChat" class="f-input" maxlength="64" autocomplete="off" placeholder="-1001234567890" value="${esc(s.groupChatId)}">
          <label class="f-label" for="cdTopic">id темы — необязательно</label>
          <input id="cdTopic" class="f-input" maxlength="20" autocomplete="off" inputmode="numeric" placeholder="Например, 42" value="${esc(s.groupTopicId)}">
          ${dlgSwitch('cdNotify', 'Сообщать о встречах', 'Новые, перенесённые и отменённые брони — в группу.', s.groupNotify)}
          ${dlgSwitch('cdAccess', 'Пускать только участников группы', 'Участник входит без подтверждения, остальным доступ закрыт. Вышел из группы — доступ закрывается, брони остаются.', s.groupAccess)}
          ${dlgSwitch('cdSweep', 'Блокировать тех, кого нет в группе', `Кого нет в группе — блокируется, его будущие брони отменяются. Ждущих проверки — тоже.
            Вернётся в группу — доступ откроется сам, а ждавший проверки снова попадёт на неё (при «Пускать только участников группы» — сразу получит доступ).
            Администраторов не трогает.`, s.groupSweep)}
          <label class="cd-sw"><span>Как часто сверять<small>И рабочую группу, и составы команд по их группам.</small></span>
            <select class="menu-select" id="cdEvery" aria-label="Как часто сверять с группой">
              ${s.sweepSteps.map(m => `<option value="${m}"${s.sweepEvery === m ? ' selected' : ''}>${everyText(m)}</option>`).join('')}
            </select></label>
          ${botNote(s)}`,
        ok: 'Сохранить',
        invalid: d => { const x = val(d); return Object.keys(x).every(k => x[k] === s[k]); },
        async onSubmit({ el: d }) {
          wg = await api('PUT', 'api/admin/settings', val(d));
          render();
          snackbar('Сохранено');
        },
      });
    }
    const current = () => (typeof cur === 'number' ? state.teams.find(x => x.id === cur) : null);
    function render() {
      if (typeof cur === 'number' && !current()) cur = null; // команду удалили или её больше не видно
      const t = current();
      if (logOf && (logOf !== t?.id || !t.chat)) logOf = null; // ушли из команды или журнал стал недоступен
      // перерисовка того же экрана (добавили человека, кто-то изменил команду) — прокрутка остаётся на месте
      const view = String(cur) + (logOf ? ':log' : '');
      const keep = el.dataset.view === view ? el.scrollTop : 0;
      if ((el.dataset.view || '').split(':')[0] !== String(cur)) sel.clear(); // выбор — только в пределах одной команды
      el.dataset.view = view;
      // кого уже нет в команде (убрали с другого устройства) — из выбора долой
      if (t) for (const id of [...sel]) if (![...t.members, ...(t.excluded || [])].some(m => m.id === id)) sel.delete(id);
      el.innerHTML = cur === 'new' ? newHTML() : t && logOf === t.id ? logHTML(t) : t ? teamHTML(t) : listHTML();
      el.scrollTop = keep;
      if (t && $('[data-add]', el)) wireAdd(t);
      syncBulk(t);
    }
    // добавить людей: из справочника подсказкой или текстом (через запятую) по Enter
    function wireAdd(t) {
      const inp = $('[data-add]', el);
      const add = async people => {
        if (!people.length) return;
        inp.disabled = true;
        try {
          state.teams = (await api('POST', `api/teams/${t.id}/members`, { people })).teams;
          render();
          $('[data-add]', el)?.focus();
        } catch (e) { inp.disabled = false; snackbar(e.message); }
      };
      const sg = suggester(inp, $('.tm-sugg', el), {
        items: s => knownPeople().filter(p => !t.members.some(m => m.id === p.id) && matches(p, s)),
        render: personItem,
        pick: p => add([{ id: p.id, name: p.name, email: p.email }]),
      });
      inp.addEventListener('keydown', e => {
        if (sg.key(e)) return;
        if (e.key !== 'Enter' || !inp.value.trim()) return;
        e.preventDefault();
        add(inp.value.split(/[,;\n]+/).map(parsePerson).filter(Boolean).map(p => {
          const k = knownPeople().find(x => samePerson(x, p));
          return k ? { id: k.id, name: k.name, email: k.email } : p;
        }));
      });
    }
    // галочки: отдельный человек или «Выбрать всех» раздела
    el.addEventListener('change', e => {
      const t = current(), c = e.target;
      if (!t || !c.matches('.tm-chk')) return;
      if (c.dataset.sel) {
        if (c.checked) sel.add(+c.dataset.sel); else sel.delete(+c.dataset.sel);
      } else {
        const list = c.dataset.selall === 'excluded' ? t.excluded : t.members.filter(m => pickable(t, m));
        for (const m of list) if (c.checked) sel.add(m.id); else sel.delete(m.id);
        for (const box of $$('[data-sel]', el)) if (list.some(m => m.id === +box.dataset.sel)) box.checked = c.checked;
      }
      syncBulk(t);
    });
    el.addEventListener('click', async e => {
      const q = s => e.target.closest(s), t = current(), btn = q('button');
      if (q('[data-close]')) { closeLayer(L); return; }
      if (q('[data-back]')) { if (logOf) logOf = null; else cur = null; render(); return; }
      if (q('[data-new]')) { cur = 'new'; render(); setTimeout(() => $('#tmName', el)?.focus(), 60); return; }
      const favBtn = q('[data-fav]');
      if (favBtn) {
        const ft = state.teams.find(x => x.id === +favBtn.dataset.fav), on = !ft.favorite;
        setBusy(favBtn, true);
        try {
          state.teams = (await api('PUT', `api/teams/${ft.id}/favorite`, { on })).teams;
          render();
          snackbar(on ? `«${ft.name}» — в избранном: в брони она будет сверху` : `«${ft.name}» больше не в избранном`);
        } catch (x) { setBusy(favBtn, false); snackbar(x.message); }
        return;
      }
      const rowBtn = q('[data-team]');
      if (rowBtn) { cur = +rowBtn.dataset.team; render(); return; }
      if (q('[data-create]')) {
        const name = $('#tmName', el).value.trim(), err = $('.auth-err', el);
        if (!name) { err.textContent = 'Укажите название команды'; err.hidden = false; return; }
        setBusy(btn, true);
        try {
          const r = await api('POST', 'api/teams', { name, kind: $('[name=tmKind]:checked', el).value });
          state.teams = r.teams;
          cur = r.team.id;
          render();
          snackbar(`Команда «${r.team.name}» создана — добавьте участников`);
          $('[data-add]', el)?.focus();
        } catch (x) { setBusy(btn, false); err.textContent = x.message; err.hidden = false; }
        return;
      }
      if (!t || !btn) return;
      const put = async body => { state.teams = (await api('PUT', `api/teams/${t.id}`, body)).teams; render(); };
      if (q('[data-selnone]')) {
        sel.clear();
        render();
      } else if (q('[data-bulk]')) {
        runBulk(t, btn.dataset.bulk);
      } else if (q('[data-excl]')) {
        const m = t.members.find(x => x.id === +btn.dataset.excl), self = m.tg === state.me.id;
        confirmDialog({
          title: self ? `Исключить себя из «${t.name}»?` : `Исключить из «${t.name}»?`,
          html: self ? `Вас не будут добавлять в бронь при выборе команды «${esc(t.name)}». В группе и в Переговорке вы останетесь, вернуться можно здесь же.`
            : `<b>${esc(personLabel(m))}</b> не будет добавляться в бронь при выборе команды «${esc(t.name)}». В группе и в Переговорке человек останется, вернуть можно здесь же.`,
          ok: 'Исключить', danger: true,
          async onSubmit() { await bulk(t, 'exclude', [m.id]); },
        });
      } else if (q('[data-incl]')) {
        const m = t.excluded.find(x => x.id === +btn.dataset.incl);
        setBusy(btn, true);
        try { await bulk(t, 'include', [m.id]); snackbar(m.tg === state.me.id ? `Вы снова в «${t.name}»` : `${personLabel(m)} снова в «${t.name}»`); } catch (x) { setBusy(btn, false); snackbar(x.message); }
      } else if (q('[data-join]')) {
        setBusy(btn, true);
        try { state.teams = (await api('POST', `api/teams/${t.id}/join`)).teams; render(); snackbar(`Вы в команде «${t.name}»`); }
        catch (x) { setBusy(btn, false); snackbar(x.message); }
      } else if (q('[data-rm]')) {
        const m = t.members.find(x => x.id === +btn.dataset.rm), self = m.tg === state.me.id;
        confirmDialog({
          title: self ? 'Выйти из команды?' : 'Убрать из команды?',
          html: self ? `Вы больше не будете в команде <b>${esc(t.name)}</b>.${t.kind === 'public' ? '' : ' Вернуть вас смогут только владелец и администратор.'}`
            : `<b>${esc(personLabel(m))}</b> больше не будет в команде <b>${esc(t.name)}</b>. В уже созданных бронях ничего не изменится.`,
          ok: self ? 'Выйти' : 'Убрать', danger: true,
          async onSubmit() { state.teams = (await api('DELETE', `api/teams/${t.id}/members/${m.id}`)).teams; render(); },
        });
      } else if (q('[data-ren]')) {
        confirmDialog({
          title: 'Переименовать команду',
          html: 'Новое название увидят все, кому видна команда, — и в бронях с ней.',
          extra: `<label class="f-label" for="cdTeam">Название</label>
            <input id="cdTeam" class="f-input" maxlength="60" autocomplete="off" value="${esc(t.name)}">`,
          ok: 'Сохранить',
          invalid: d => !$('#cdTeam', d).value.trim() || $('#cdTeam', d).value.trim() === t.name,
          async onSubmit({ el: d }) { await put({ name: $('#cdTeam', d).value.trim() }); },
        });
      } else if (q('[data-chat-log]')) {
        logOf = t.id; log = null;
        render();
        loadTeamLog(t);
      } else if (q('[data-log-more]')) {
        loadTeamLog(t, btn);
      } else if (q('[data-chat-sweep]')) {
        setBusy(btn, true);
        try {
          const r = await api('POST', `api/teams/${t.id}/sweep`);
          state.teams = r.teams;
          render();
          const x = r.result;
          snackbar(x.error || (x.people.removed.length ? `Убраны — нет в группе: ${x.people.removed.join(', ')}` : `Все на месте — проверено ${x.checked}`));
        } catch (x) { setBusy(btn, false); snackbar(x.message); }
      } else if (q('[data-wg-test]')) {
        setBusy(btn, true);
        api('POST', 'api/admin/group-test').then(() => snackbar('Проверочное сообщение отправлено в группу'), x => snackbar(x.message))
          .finally(() => setBusy(btn, false));
      } else if (q('[data-wg-sweep]')) {
        setBusy(btn, true);
        try {
          wg = await api('POST', 'api/admin/group-sweep');
          const l = wg.sweepLast;
          render();
          snackbar(l.error || (l.blocked.length || l.unblocked.length
            ? `Заблокировано: ${l.blocked.length}, разблокировано: ${l.unblocked.length}` : 'Все на месте'));
        } catch (x) { setBusy(btn, false); snackbar(x.message); }
      } else if (q('[data-wg-log]')) {
        openAdmin('log');
      } else if (q('[data-wg]')) {
        groupDialog();
      } else if (q('[data-chat-test]')) {
        btn.disabled = true;
        api('POST', `api/teams/${t.id}/chat`).then(() => snackbar('Бот отправил в группу проверочное сообщение'), x => snackbar(x.message))
          .finally(() => { btn.disabled = false; });
      } else if (q('[data-chat]')) {
        const chatPut = body => api('PUT', `api/teams/${t.id}/chat`, body).then(r => { state.teams = r.teams; render(); });
        confirmDialog({
          title: 'Группа команды',
          html: `Сюда бот будет писать о новых, перенесённых и отменённых бронях команды <b>${esc(t.name)}</b> — вдобавок к общей группе — и напоминать о её встречах.
            Добавьте бота в группу и отправьте там <code>/chatid</code> (в нужной теме) — он ответит её id.`,
          extra: `<label class="f-label" for="cdChat">id группы</label>
            <input id="cdChat" class="f-input" maxlength="64" autocomplete="off" placeholder="-1001234567890" value="${esc(t.chat?.id || '')}">
            <label class="f-label" for="cdTopic">id темы — необязательно</label>
            <input id="cdTopic" class="f-input" maxlength="20" autocomplete="off" inputmode="numeric" value="${esc(t.chat?.topic || '')}">
            <label class="cd-sw"><span>Показывать описание встречи</span>
              <input type="checkbox" class="switch" id="cdDesc"${t.chat?.desc ? ' checked' : ''}></label>
            <label class="cd-sw"><span>Напоминать в группе о встрече</span>
              <select class="menu-select" id="cdRemind" aria-label="За сколько напоминать в группе о встрече">
                ${REMIND.map(([m, l]) => `<option value="${m}"${(t.chat?.remind ?? 10) === m ? ' selected' : ''}>${l}</option>`).join('')}
              </select></label>
            ${dlgSwitch('cdSync', 'Состав — по группе', `Кого нет в группе, бот уберёт из команды при сверке${t.chat?.every ? ' — ' + everyText(t.chat.every) : ''};
              вступивших и написавших в группе — добавит. Владельца не трогает, людей без Telegram не проверяет.
              Чтобы вступившие и вышедшие менялись сразу, сделайте бота администратором группы.`, t.chat?.sync)}
            ${t.chat ? '<button type="button" class="btn-text sm danger cd-off" data-chat-off>Не писать в группу команды</button>' : ''}`,
          ok: 'Сохранить',
          invalid: d => !$('#cdChat', d).value.trim()
            || ($('#cdChat', d).value.trim() === (t.chat?.id || '') && $('#cdTopic', d).value.trim() === (t.chat?.topic || '')
              && $('#cdDesc', d).checked === !!t.chat?.desc && $('#cdSync', d).checked === !!t.chat?.sync
              && Number($('#cdRemind', d).value) === (t.chat?.remind ?? 10)),
          init(d) {
            $('[data-chat-off]', d)?.addEventListener('click', async () => {
              try { await chatPut({ chatId: '' }); $('[data-act=cancel]', d).click(); snackbar(`Брони команды «${t.name}» — только в общую группу`); }
              catch (x) { snackbar(x.message); }
            });
          },
          async onSubmit({ el: d }) {
            const chatId = $('#cdChat', d).value.trim(), topicId = $('#cdTopic', d).value.trim();
            const sync = $('#cdSync', d).checked;
            await chatPut({ chatId, topicId, desc: $('#cdDesc', d).checked, sync, remind: Number($('#cdRemind', d).value) });
            snackbar(chatId === (t.chat?.id || '') && topicId === (t.chat?.topic || '')
              ? (sync && !t.chat?.sync ? 'Сохранено — состав сверим с группой при ближайшей сверке' : 'Сохранено')
              : 'Группа сохранена — бот прислал туда проверочное сообщение');
          },
        });
      } else if (q('[data-kind]')) {
        openMenu(btn, Object.entries(TEAM_KIND).map(([k, [, label, hint]]) => ({ value: k, label, hint })), async kind => {
          if (kind === t.kind) return;
          try { await put({ kind }); snackbar(`Теперь команда «${t.name}» — ${TEAM_KIND[kind][1].toLowerCase()}`); } catch (x) { snackbar(x.message); }
        }, { selected: t.kind });
      } else if (q('[data-mgr]')) {
        const m = t.members.find(x => x.id === +btn.dataset.mgr), on = !m.manager;
        setBusy(btn, true);
        try {
          state.teams = (await api('PUT', `api/teams/${t.id}/members/${m.id}`, { manager: on })).teams;
          render();
          snackbar(on ? `${personLabel(m)} — менеджер: может менять состав команды` : `${personLabel(m)} больше не менеджер`);
        } catch (x) { setBusy(btn, false); snackbar(x.message); }
      } else if (q('[data-owner]')) {
        const tgId = +btn.dataset.owner, m = t.members.find(x => x.tg === tgId);
        const self = t.owner?.id === state.me.id && !state.me.admin;
        confirmDialog({
          title: 'Сменить владельца?',
          html: `Владельцем команды <b>${esc(t.name)}</b> станет <b>${esc(personLabel(m))}</b>.${self ? ' Вы останетесь в составе, но менять команду больше не сможете.' : ''}`,
          ok: 'Сменить',
          async onSubmit() { await put({ ownerId: tgId }); snackbar(`Владелец команды — ${personLabel(m)}`); },
        });
      } else if (q('[data-del]')) {
        confirmDialog({
          title: 'Удалить команду?',
          html: `Команда <b>${esc(t.name)}</b> пропадёт у всех, а у её броней команды больше не будет. Участники броней останутся. Это не отменить.`,
          match: t.name, matchLabel: 'Чтобы подтвердить, введите название команды',
          ok: 'Удалить', danger: true,
          async onSubmit({ confirm }) {
            state.teams = (await api('DELETE', `api/teams/${t.id}`, { confirm })).teams;
            cur = null;
            render();
            snackbar(`Команда «${t.name}» удалена`);
          },
        });
      }
    });
    const L = pushLayer(el, { scrim: true, onClose: () => { teamsView = null; } });
    if (!sheet) L.wrap.classList.add('center');
    teamsView = {
      // команды изменились (у кого-то ещё): перерисовываем, не теряя набранного
      reload() {
        if (cur === 'new') return;
        const inp = $('[data-add]', el), text = inp?.value || '', focused = inp && document.activeElement === inp;
        render();
        const again = $('[data-add]', el);
        if (again && text) again.value = text;
        if (again && focused) again.focus();
      },
    };
    render();
  }

  // ============ Администрирование ============
  // Панель администратора: пользователи (подтвердить, заблокировать, разблокировать), настройки бота и группы
  // и журнал сверок с группой.
  // На компьютере — панель справа, на телефоне — на весь экран.
  let adminView = null;
  const USER_ST = { pending: 'Ждёт проверки', approved: 'Подтверждён', blocked: 'Заблокирован' };
  const fmtWhen = ms => new Date(ms).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  // --- журнал сверок с группой: у администратора — весь, у владельца команды — её записи ---
  const CHECK_KIND = { auto: 'По расписанию', manual: 'Вручную', join: 'Вступил в группу', login: 'Зашёл — бот проверил сам', message: 'Написал в группе', leave: 'Вышел из группы' };
  const CHECK_WHO = { true: ['in', 'check', 'в группе'], false: ['out', 'close', 'нет в группе'], null: ['unk', 'help', 'Telegram не ответил'] };
  // ownTeam — в журнале самой команды: её название в каждой записи не повторяем
  function logItem(c, ownTeam = false) {
    const line = (cls, ic, text) => `<div class="log-s ${cls}">${icon(ic, 16)}<span>${text}</span></div>`;
    const names = a => esc(a.join(', '));
    const sweep = c.kind === 'auto' || c.kind === 'manual';
    // сверка состава команды с её группой: people — кого добавили в команду и убрали из неё
    const team = !!c.team;
    const lines = team ? [
      c.error && line('warn', 'warn', esc(c.error)),
      c.failed && line('warn', 'help', `Telegram не ответил про ${c.failed}`),
      c.people?.added?.length && line('ok', 'people', `Добавлены в команду: ${names(c.people.added)}`),
      c.people?.removed?.length && line('bad', 'close', `Убраны из команды${c.kind === 'leave' ? '' : ' — нет в группе'}: ${names(c.people.removed)}`),
    ].filter(Boolean) : [
      c.error && line('warn', 'warn', esc(c.error)),
      c.blocked.length && line('bad', 'close', `Заблокированы — нет в группе: ${names(c.blocked)}${c.cancelled ? `. Отменено их броней: ${c.cancelled}` : ''}`),
      c.unblocked.length && line('ok', 'check', `Вернулись в группу, доступ открыт: ${names(c.unblocked)}`),
      c.skipped.length && line('warn', 'shield', `Администраторы не в группе — не тронуты: ${names(c.skipped)}`),
      c.failed && line('warn', 'help', `Telegram не ответил про ${c.failed}`),
      c.people?.added?.length && line('ok', 'people', `В участники группы: ${names(c.people.added)}`),
      c.people?.removed?.length && line('warn', 'people', `Убраны из участников — нет в группе: ${names(c.people.removed)}`),
    ].filter(Boolean);
    if (!lines.length) lines.push(line('ok', 'check', 'Все на месте'));
    const meta = [team && !ownTeam && `команда «${esc(c.team)}»`, CHECK_KIND[c.kind] || c.kind, c.kind === 'manual' && c.byName && esc(c.byName),
      sweep && `проверено ${c.checked}${!team && c.people?.checked ? ` + ${c.people.checked} из справочника` : ''}`, c.ms >= 1000 && `${(c.ms / 1000).toFixed(1)} с`].filter(Boolean).join(' · ');
    const who = sweep && c.results.length ? `<details><summary>Кого проверили (${c.results.length})</summary><div class="log-who">${
      c.results.map(x => { const [cls, ic, t] = CHECK_WHO[x.ok]; return `<span class="${cls}" title="${t}${x.person ? ' · не заходил, только в справочнике' : ''}">${icon(ic, 14)}${esc(x.name)}${x.person ? '<small>справочник</small>' : ''}</span>`; }).join('')
    }</div></details>` : '';
    return `<li><div class="log-h"><b>${fmtWhen(c.at)}</b><span>${meta}</span></div>${lines.join('')}${who}</li>`;
  }

  function openAdmin(tab = 'users') {
    if (adminView) return;
    const el = document.createElement('div');
    el.className = 'dlg admin';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Администрирование');
    el.innerHTML = `
      <div class="dlg-bar">
        <button type="button" class="icon-btn" data-act="close" aria-label="Закрыть" title="Закрыть">${icon('close')}</button>
        <div class="dlg-bar-title">Администрирование</div>
      </div>
      <div class="adm-tabs" role="tablist">
        ${[['users', 'person', 'Пользователи'], ['people', 'people', 'Участники'], ['rooms', 'room', 'Залы'], ['settings', 'tune', 'Настройки'], ['log', 'history', 'Журнал']]
          .map(([t, ic, label]) => `<button type="button" role="tab" data-tab="${t}"><span class="tb-ic">${icon(ic, 20)}${
            t === 'users' ? '<span class="badge tb-badge" data-pending hidden></span>' : ''}</span><span>${label}</span></button>`).join('')}
      </div>
      <div class="dlg-body adm-body"></div>`;
    const L = pushLayer(el, { scrim: true, dismiss: false, onClose: () => { adminView = null; } });
    const body = $('.adm-body', el);
    const v = { tab, users: null, filter: 'all', q: '', log: [], logChanges: false, people: null, pf: 'all', pq: '' };

    function syncTabs() {
      $$('[data-tab]', el).forEach(b => {
        b.classList.toggle('active', b.dataset.tab === v.tab);
        b.setAttribute('aria-selected', b.dataset.tab === v.tab);
      });
      const pb = $('[data-pending]', el);
      pb.hidden = !state.pendingUsers;
      pb.textContent = state.pendingUsers;
    }

    // --- пользователи ---
    async function showUsers() {
      body.innerHTML = `<div class="adm-tools">
          <label class="adm-search">${icon('search', 20)}<input type="search" placeholder="Имя или @username" aria-label="Поиск" value="${esc(v.q)}"></label>
          <div class="adm-filters" role="group" aria-label="Фильтр"></div>
        </div><ul class="adm-list"><li class="adm-empty">Загрузка…</li></ul>`;
      $('.adm-search input', body).addEventListener('input', e => { v.q = e.target.value.trim().toLowerCase(); renderList(); });
      try { v.users = (await api('GET', 'api/admin/users')).users; } catch (e) { snackbar(e.message); return; }
      renderList();
    }
    function renderList() {
      const list = $('.adm-list', body);
      if (!list || !v.users) return;
      const count = s => v.users.filter(u => s === 'all' || u.status === s).length;
      $('.adm-filters', body).innerHTML = [['all', 'Все'], ['pending', 'На проверке'], ['approved', 'Подтверждены'], ['blocked', 'Заблокированы']]
        .map(([k, label]) => `<button type="button" class="f-chip${v.filter === k ? ' on' : ''}" data-filter="${k}" aria-pressed="${v.filter === k}">${label}<small>${count(k)}</small></button>`).join('');
      const shown = v.users.filter(u => (v.filter === 'all' || u.status === v.filter)
        && (!v.q || u.name.toLowerCase().includes(v.q) || (u.username || '').toLowerCase().includes(v.q.replace(/^@/, ''))));
      const root = !!(state.me && state.me.root);
      list.innerHTML = shown.length ? shown.map(u => {
        // назначать и снимать администраторов может только главный; главного не трогает никто
        const ib = (act, ic, label, cls = '', pressed) => `<button type="button" class="icon-btn sm${cls}" data-uact="${act}" data-uid="${u.id}"
          aria-label="${label}: ${esc(u.name)}" title="${label}"${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}>${icon(ic, 20)}</button>`;
        // админ и блокировка — переключатели: нажатый значок — включено, нажать ещё раз — снять
        const role = !root || u.root || u.status === 'blocked' ? ''
          : u.admin ? ib('drop-admin', 'shield', 'Снять админа', ' on', true) : ib('make-admin', 'shield', 'Сделать админом', '', false);
        const acts = (u.admin ? '' : u.status === 'pending' ? ib('approve', 'check', 'Подтвердить', ' ok') : '') + role
          + (u.admin ? '' : u.status === 'blocked' ? ib('unblock', 'block', 'Разблокировать', ' danger on', true)
            : ib('block', 'block', 'Заблокировать', ' danger', false))
          + (u.admin ? '' : ib('delete', 'delete', 'Удалить', ' danger'));
        return `<li class="adm-u adm-ic st-${u.status}">${avatar({ name: u.name, email: u.username }, 36)}
          <div class="adm-main">
            <div class="adm-n">${esc(u.name)}${u.root ? `<span class="tag root">${icon('shield', 12)}Главный админ</span>`
              : u.admin ? `<span class="tag">${icon('shield', 12)}Админ</span>` : ''}</div>
            <div class="pp-e">${[u.username && '@' + esc(u.username), u.team && esc(u.team), 'заходил ' + fmtWhen(u.lastSeenAt)].filter(Boolean).join(' · ')}</div>
            <div class="adm-st"><span class="st-dot"></span>${u.status === 'blocked' && u.byGroup ? 'Заблокирован — нет в группе' : USER_ST[u.status] || u.status}${u.upcoming ? ` · впереди броней: ${u.upcoming}` : ''}</div>
          </div><div class="adm-act">${acts}</div></li>`;
      }).join('') : '<li class="adm-empty">Никого не нашлось</li>';
    }
    async function userAction(id, action, btn) {
      const u = v.users.find(x => x.id === id);
      if (!u) return;
      if (action === 'block') {
        const word = u.username ? '@' + u.username : u.name;
        confirmDialog({
          title: `Заблокировать ${u.name}?`,
          html: `Доступ к Переговорке закроется сразу — и в приложении, и в боте.
            ${u.upcoming ? `<br>Его будущие брони (${u.upcoming}) отменятся, участники получат уведомление.` : ''}
            <br>Разблокировать можно здесь же, но отменённые брони не вернутся.`,
          match: word, matchLabel: `Чтобы подтвердить, введите ${u.username ? '@username' : 'имя'}: ${word}`,
          ok: 'Заблокировать', danger: true,
          async onSubmit({ confirm }) {
            const r = await api('POST', `api/admin/users/${id}`, { action, confirm });
            v.users = r.users;
            renderList();
            snackbar(`${u.name} заблокирован${r.cancelled ? `, отменено броней: ${r.cancelled}` : ''}`);
          },
        });
        return;
      }
      if (action === 'delete') {
        const word = u.username ? '@' + u.username : u.name;
        confirmDialog({
          title: `Удалить ${u.name} насовсем?`,
          html: `Пользователь исчезнет из списка, его сессии и лента уведомлений сотрутся, открытые вкладки закроются.
            ${u.upcoming ? `<br>Его будущие брони (${u.upcoming}) отменятся, участники получат уведомление.` : ''}
            <br>Прошедшие брони останутся с его именем. Если он снова откроет Переговорку — появится новым пользователем
            и пройдёт проверку заново. Чтобы не пускать его совсем — заблокируйте.`,
          match: word, matchLabel: `Чтобы подтвердить, введите ${u.username ? '@username' : 'имя'}: ${word}`,
          ok: 'Удалить', danger: true,
          async onSubmit({ confirm }) {
            const r = await api('POST', `api/admin/users/${id}`, { action, confirm });
            v.users = r.users;
            renderList();
            snackbar(`${u.name} удалён${r.cancelled ? `, отменено броней: ${r.cancelled}` : ''}`);
          },
        });
        return;
      }
      if (action === 'make-admin' || action === 'drop-admin') {
        const on = action === 'make-admin';
        confirmDialog({
          title: on ? `Сделать ${u.name} администратором?` : `Снять права администратора с ${u.name}?`,
          html: on ? `Сможет подтверждать и блокировать пользователей, менять настройки бота и группы, менять и отменять любые брони.
              <br>Назначать администраторов, снимать их и трогать вас он не сможет.`
            : 'Он останется обычным пользователем со своими бронями.',
          ok: on ? 'Назначить' : 'Снять', danger: !on,
          async onSubmit() {
            v.users = (await api('POST', `api/admin/users/${id}`, { action })).users;
            renderList();
            snackbar(on ? `${u.name} теперь администратор` : `${u.name} больше не администратор`);
          },
        });
        return;
      }
      setBusy(btn, true);
      try {
        v.users = (await api('POST', `api/admin/users/${id}`, { action })).users;
        renderList();
        snackbar(action === 'approve' ? `${u.name} подтверждён` : `${u.name} разблокирован`);
      } catch (e) { setBusy(btn, false); snackbar(e.message); }
    }

    // --- участники группы: справочник для подсказок «@» ---
    async function showPeople() {
      body.innerHTML = `<div class="adm-tools">
          <form class="adm-add" data-gp-add>
            <input class="f-input" data-gp-in placeholder="@username, можно несколько" autocomplete="off"
              autocapitalize="off" spellcheck="false" aria-label="Кого добавить в участники">
            <button type="submit" class="btn-filled adm-add-btn" aria-label="Добавить" title="Добавить">${icon('add', 24)}</button>
          </form>
          <div class="auth-err" data-err="gp" role="alert" hidden></div>
          <p class="f-hint">Участников подсказывает поле «Участники» при вводе <code>@</code>, даже если они ещё не заходили в Переговорку.
            Сверка с группой сама добавляет и убирает тех, чей Telegram id известен: пользователей Переговорки
            и вступивших в группу, пока бот в ней администратор. Добавленных по @username бот проверить не может — их убирайте сами.</p>
          <label class="adm-search">${icon('search', 20)}<input type="search" data-gp-q placeholder="Имя или @username" aria-label="Поиск" value="${esc(v.pq)}"></label>
          <div class="adm-filters" role="group" aria-label="Фильтр"></div>
        </div><ul class="adm-list"><li class="adm-empty">Загрузка…</li></ul>`;
      $('[data-gp-q]', body).addEventListener('input', e => { v.pq = e.target.value.trim().toLowerCase(); renderPeople(); });
      try { v.people = (await api('GET', 'api/admin/group-people')).people; } catch (e) { snackbar(e.message); return; }
      renderPeople();
    }
    function renderPeople() {
      const list = $('.adm-list', body);
      if (!list || !v.people || v.tab !== 'people') return;
      const is = (p, f) => f === 'all' || (f === 'checked') === p.checkable;
      $('.adm-filters', body).innerHTML = [['all', 'Все'], ['checked', 'Проверяет сверка'], ['manual', 'Только @username']]
        .map(([k, label]) => `<button type="button" class="f-chip${v.pf === k ? ' on' : ''}" data-pf="${k}" aria-pressed="${v.pf === k}">${label}<small>${v.people.filter(p => is(p, k)).length}</small></button>`).join('');
      const q = v.pq.replace(/^@/, '');
      const shown = v.people.filter(p => is(p, v.pf) && (!q || p.name.toLowerCase().includes(q) || p.email.toLowerCase().replace(/^@/, '').includes(q)));
      list.innerHTML = shown.length ? shown.map(p => {
        const sub = [p.name && p.email && esc(p.email), p.user ? `в Переговорке: ${(USER_ST[p.status] || '').toLowerCase()}` : 'в Переговорку не заходил']
          .filter(Boolean).join(' · ');
        return `<li class="adm-u adm-p ${p.checkable ? 'st-approved' : 'st-pending'}">${avatar({ name: p.name || p.email, email: p.email }, 36)}
          <div class="adm-main">
            <div class="adm-n">${esc(p.name || p.email)}</div>
            <div class="pp-e">${sub}</div>
            <div class="adm-st"><span class="st-dot"></span>${p.checkable ? 'В группе — проверяет сверка' : 'Добавлен по @username — сверка не проверит'}</div>
          </div><div class="adm-act"><button type="button" class="icon-btn sm" data-gp-del="${p.id}" aria-label="Убрать: ${esc(personLabel(p))}" title="Убрать">${icon('close', 20)}</button></div></li>`;
      }).join('') : `<li class="adm-empty">${v.people.length ? 'Никого не нашлось' : 'Список пуст — добавьте участников по @username'}</li>`;
    }
    async function addPeople(btn) {
      const inp = $('[data-gp-in]', body);
      err('gp');
      const text = inp.value.trim();
      if (!text) { err('gp', 'Впишите @username — одного или нескольких через запятую'); inp.focus(); return; }
      setBusy(btn, true);
      try {
        const r = await api('POST', 'api/admin/group-people', { text });
        v.people = r.people;
        inp.value = '';
        renderPeople();
        snackbar(`Добавлено: ${r.added}${r.marked ? `, уже были в справочнике: ${r.marked}` : ''}`);
        if (r.invalid.length) err('gp', `Не похоже на @username: ${r.invalid.slice(0, 10).join(', ')}${r.invalid.length > 10 ? '…' : ''}`);
      } catch (e) { err('gp', e.message); }
      finally { setBusy(btn, false); }
    }
    function removePerson(id) {
      const p = v.people.find(x => x.id === id);
      if (!p) return;
      confirmDialog({
        title: `Убрать ${p.name || p.email} из участников?`,
        html: `Поле «Участники» перестанет подсказывать его как участника группы. Брони, где он есть, не изменятся.
          ${p.checkable ? '<br>Если он всё ещё в группе, следующая сверка вернёт его в список.' : ''}`,
        ok: 'Убрать', danger: true,
        async onSubmit() {
          v.people = (await api('DELETE', `api/admin/group-people/${id}`)).people;
          renderPeople();
          snackbar(`${p.name || p.email} убран из участников`);
        },
      });
    }

    // --- залы ---
    async function showRooms() {
      body.innerHTML = `<div class="adm-tools">
          <form class="adm-add" data-room-add>
            <input class="f-input" data-room-in placeholder="Название нового зала" maxlength="60" autocomplete="off" aria-label="Название нового зала">
            <button type="submit" class="btn-filled adm-add-btn" aria-label="Добавить" title="Добавить">${icon('add', 24)}</button>
          </form>
          <div class="auth-err" data-err="room" role="alert" hidden></div>
          <p class="f-hint">Залы — в поле «Где» у брони и в списке над календарём. Скрытый зал не выбрать для новых броней,
            его брони остаются. «Онлайн» есть всегда: онлайн-созвон зал не занимает, его видят только участники, автор и тот, кто бронировал.</p>
        </div><ul class="adm-list"><li class="adm-empty">Загрузка…</li></ul>`;
      try { v.rooms = (await api('GET', 'api/admin/rooms')).rooms; } catch (e) { snackbar(e.message); return; }
      renderRooms();
    }
    function renderRooms() {
      const list = $('.adm-list', body);
      if (!list || !v.rooms || v.tab !== 'rooms') return;
      list.innerHTML = v.rooms.map(r => `<li class="adm-u adm-ic adm-room ${r.hidden ? 'st-blocked' : 'st-approved'}">
          <span class="adm-room-ic">${icon('room', 22)}</span>
          <div class="adm-main"><div class="adm-n">${esc(r.name)}</div>
            <div class="adm-st"><span class="st-dot"></span>${r.hidden ? 'Скрыт — новые брони не принимает' : 'Открыт'}${
              r.upcoming ? ` · впереди ${r.upcoming} ${plural(r.upcoming, 'бронь', 'брони', 'броней')}` : ''}</div></div>
          <div class="adm-act"><button type="button" class="icon-btn sm" data-room-ren="${r.id}" aria-label="Переименовать: ${esc(r.name)}" title="Переименовать">${icon('edit', 20)}</button>
            <button type="button" class="icon-btn sm${r.hidden ? ' danger on' : ''}" data-room-hide="${r.id}" aria-pressed="${!!r.hidden}"
              aria-label="${r.hidden ? 'Показать' : 'Скрыть'}: ${esc(r.name)}" title="${r.hidden ? 'Показать — снова можно бронировать' : 'Скрыть — новые брони не принимает'}">${icon(r.hidden ? 'visibility_off' : 'visibility', 20)}</button></div></li>`).join('');
    }
    async function addRoom(btn) {
      const inp = $('[data-room-in]', body);
      err('room');
      const name = inp.value.trim();
      if (!name) { err('room', 'Впишите название зала'); inp.focus(); return; }
      setBusy(btn, true);
      try {
        v.rooms = (await api('POST', 'api/admin/rooms', { name })).rooms;
        inp.value = '';
        renderRooms();
        snackbar(`Зал «${name}» добавлен`);
      } catch (e) { err('room', e.message); }
      finally { setBusy(btn, false); }
    }
    function renameRoom(id) {
      const r = v.rooms.find(x => x.id === id);
      if (!r) return;
      confirmDialog({
        title: 'Переименовать зал',
        html: `Новое название увидят все — в бронях, поле «Где» и списке над календарём.`,
        extra: `<label class="f-label" for="cdRoom">Название</label>
          <input id="cdRoom" class="f-input" maxlength="60" autocomplete="off" value="${esc(r.name)}">`,
        ok: 'Сохранить',
        invalid: el => !$('#cdRoom', el).value.trim() || $('#cdRoom', el).value.trim() === r.name,
        async onSubmit({ el }) {
          v.rooms = (await api('PUT', `api/admin/rooms/${id}`, { name: $('#cdRoom', el).value.trim() })).rooms;
          renderRooms();
        },
      });
    }
    async function hideRoom(id, btn) {
      const r = v.rooms.find(x => x.id === id);
      if (!r) return;
      const put = async hidden => { v.rooms = (await api('PUT', `api/admin/rooms/${id}`, { hidden })).rooms; renderRooms(); };
      if (r.hidden) {
        setBusy(btn, true);
        try { await put(false); snackbar(`Зал «${r.name}» снова можно бронировать`); } catch (e) { setBusy(btn, false); snackbar(e.message); }
        return;
      }
      confirmDialog({
        title: `Скрыть «${r.name}»?`,
        html: `Зал пропадёт из поля «Где» — новые брони в нём сделать будет нельзя.
          ${r.upcoming ? `Брони, что уже есть (впереди — ${r.upcoming}), останутся, их можно менять и отменять.` : 'Будущих броней в нём нет.'}
          Вернуть зал можно здесь же — нажать на перечёркнутый глаз.`,
        ok: 'Скрыть', danger: true,
        async onSubmit() { await put(true); snackbar(`Зал «${r.name}» скрыт`); },
      });
    }

    // --- настройки ---
    async function showSettings() {
      body.innerHTML = '<div class="adm-empty">Загрузка…</div>';
      let s;
      try { s = await api('GET', 'api/admin/settings'); } catch (e) { snackbar(e.message); return; }
      body.innerHTML = `
        <section class="adm-sec">
          <h3>${icon('telegram', 20)}Бот</h3>
          <div class="adm-kv"><span>Бот</span><b>${s.bot ? '@' + esc(s.bot) : 'не подключён'}</b></div>
          <div class="adm-kv"><span>Токен</span><code>${esc(s.botToken) || '—'}</code>${s.tokenFromEnv ? '<small>из .env на сервере</small>' : ''}</div>
          <details class="adm-token"><summary>Сменить токен</summary>
            <p class="f-hint">Токен выдаёт @BotFather. После замены вход, приглашения и уведомления пойдут через нового бота —
              коллегам нужно будет открыть его и нажать «Запустить», чтобы получать сообщения.</p>
            <div class="adm-add"><input class="f-input" type="password" autocomplete="off" spellcheck="false" placeholder="123456789:AA…" data-f="token" aria-label="Новый токен">
              <button type="button" class="btn-filled adm-add-btn" data-act="token" aria-label="Сохранить токен" title="Сохранить токен">${icon('save', 22)}</button></div>
            <div class="auth-err" data-err="token" role="alert" hidden></div>
          </details>
        </section>
        <section class="adm-sec">
          <h3>${icon('event', 20)}Бронь сообщением</h3>
          <p class="f-hint">Боту в личку или в рабочей группе можно написать:</p>
          <pre>Бронь\n05.11.2025\n17:00-18:30\nТема — необязательно</pre>
          <p class="f-hint">Подойдут и «завтра», «с 9 до 10:30», порядок строк не важен. Под ответом бота есть кнопка «Отменить бронь».</p>
          <label class="menu-item adm-switch"><span>Спрашивать подтверждение
            <small>Выключено — бот бронирует сразу. Включено — сначала показывает, как понял, и ждёт кнопку «Забронировать».</small></span>
            <span class="spacer"></span><input type="checkbox" class="switch" data-f="confirm"${s.textConfirm ? ' checked' : ''}></label>
        </section>
        ${googleHTML(s.google || {})}`;
    }
    // Google Meet: клиент OAuth (веб-приложение в Google Cloud) и вход аккаунтом, от имени которого создаются встречи
    const googleHTML = g => `<section class="adm-sec">
        <h3>${icon('video', 20)}Google Meet</h3>
        <p class="f-hint">В брони с галочкой «Google Meet» Переговорка сама создаёт встречу Google от имени подключённого аккаунта.
          Ссылку получают только участники брони, их Google-адреса Meet пускает без ожидания; когда бронь заканчивается, созвон завершается у всех.</p>
        <div class="adm-kv"><span>Статус</span><span class="adm-st g-st ${g.error ? 'is-err' : g.connected ? 'is-ok' : 'is-off'}"><span class="st-dot"></span>${
          g.error ? 'Отключился — подключите заново' : g.connected ? 'Подключено — встречи создаются' : 'Не подключено — встречи не создаются'}</span></div>
        ${g.connected ? `<div class="adm-kv"><span>Аккаунт</span><b>${esc(g.account || '—')}</b>
          <button type="button" class="icon-btn sm" data-act="g-off" aria-label="Отключить Google" title="Отключить Google">${icon('logout', 18)}</button></div>` : ''}
        ${g.error ? `<div class="auth-err" role="alert">${esc(g.error)}</div>` : ''}
        <div class="adm-kv"><span>Возврат</span><code>${esc(g.redirect) || 'не задан PUBLIC_URL'}</code>
          ${g.redirect ? `<button type="button" class="icon-btn sm" data-act="g-copy" aria-label="Скопировать адрес возврата" title="Скопировать адрес возврата">${icon('copy', 18)}</button>` : ''}</div>
        <details class="adm-token"${g.clientId && g.secretSet ? '' : ' open'}><summary>Клиент OAuth</summary>
          <p class="f-hint">Google Cloud → «APIs &amp; Services» → «Credentials» → «OAuth client ID», тип «Web application».
            В «Authorized redirect URIs» — адрес возврата выше. В проекте должен быть включён Google Meet REST API.</p>
          <input class="f-input" autocomplete="off" spellcheck="false" placeholder="Client ID: …apps.googleusercontent.com" data-g="id" value="${esc(g.clientId || '')}" aria-label="Client ID">
          <div class="adm-add gm-secret"><input class="f-input" type="password" autocomplete="off" spellcheck="false" data-g="secret"
              placeholder="${g.secretSet ? 'Секрет сохранён — введите, чтобы заменить' : 'Секрет клиента: GOCSPX-…'}" aria-label="Секрет клиента">
            <button type="button" class="btn-filled adm-add-btn" data-act="g-save" aria-label="Сохранить клиент" title="Сохранить клиент">${icon('save', 22)}</button></div>
          <div class="auth-err" data-err="g" role="alert" hidden></div>
        </details>
        ${g.clientId && g.secretSet ? `<div class="gm-acts"><button type="button" class="btn-filled" data-act="g-connect">${icon('key', 18)}${g.connected ? 'Подключить заново' : 'Подключить Google'}</button></div>` : ''}
      </section>`;
    async function googleAction(act, btn) {
      const s = await api('GET', 'api/admin/settings').catch(() => ({}));
      const g = s.google || {};
      if (act === 'g-copy') {
        try { await navigator.clipboard.writeText(g.redirect); snackbar('Адрес возврата скопирован'); } catch { snackbar('Не получилось скопировать'); }
      } else if (act === 'g-save') {
        err('g');
        const clientId = $('[data-g=id]', body).value.trim(), clientSecret = $('[data-g=secret]', body).value.trim();
        if (!clientId) { err('g', 'Вставьте Client ID'); return; }
        try { await api('PUT', 'api/admin/google', { clientId, clientSecret }); } catch (e) { err('g', e.message); return; }
        snackbar('Клиент OAuth сохранён — теперь подключите Google');
        showSettings();
      } else if (act === 'g-connect') {
        const { url } = await api('POST', 'api/admin/google/connect');
        setBusy(btn, false);
        confirmDialog({
          title: 'Вход в Google',
          html: 'Войдите аккаунтом компании, от имени которого создавать встречи, и разрешите доступ к Google Meet. '
            + 'Потом вернитесь сюда — настройки обновятся сами.',
          ok: 'Открыть Google',
          onSubmit: () => openExternal(url),
        });
      } else if (act === 'g-off') {
        setBusy(btn, false);
        confirmDialog({
          title: 'Отключить Google?',
          html: `Новые встречи Google Meet создаваться не будут, кнопка «Подключиться» перестанет работать.${g.account ? ` Доступ аккаунта ${esc(g.account)} будет отозван.` : ''}`,
          ok: 'Отключить', danger: true,
          async onSubmit() { await api('POST', 'api/admin/google/disconnect'); snackbar('Google отключён'); showSettings(); },
        });
      }
    }
    const field = k => $(`[data-f="${k}"]`, body);
    function err(k, msg) { const e = $(`[data-err="${k}"]`, body); e.textContent = msg || ''; e.hidden = !msg; }
    // ошибка настроек группы — красной всплывашкой; поле, из-за которого она, — в красной рамке, пока его не поправят
    function fail(e) {
      const inp = e.data?.field && field(e.data.field);
      if (inp) inp.setAttribute('aria-invalid', 'true');
      snackbar(e.message, inp && 'Исправить', () => { inp.scrollIntoView({ block: 'center', behavior: 'smooth' }); inp.focus({ preventScroll: true }); }, true);
    }
    // здесь осталась только бронь сообщением: рабочую группу настраивают в «Все»
    const saveConfirm = () => api('PUT', 'api/admin/settings', { textConfirm: field('confirm').checked });
    async function settingsAction(act, btn) {
      setBusy(btn, true);
      try {
        if (act.startsWith('g-')) await googleAction(act, btn);
        if (act === 'token') {
          err('token');
          const token = field('token').value.trim();
          if (!token) { err('token', 'Вставьте токен'); return; }
          confirmDialog({
            title: 'Сменить бота?',
            html: 'Бот переподключится сразу. Сообщения, которые старый бот уже отправил, останутся у людей, но кнопки в них перестанут работать.',
            ok: 'Сменить', danger: true,
            async onSubmit() {
              const r = await api('POST', 'api/admin/bot-token', { token });
              snackbar(`Подключён бот @${r.bot}`);
              showSettings();
            },
          });
        }
      } catch (e) { if (act === 'token' || act === 'people') err(act, e.message); else fail(e); }
      finally { setBusy(btn, false); }
    }

    // --- журнал сверок с группой ---
    async function showLog() {
      body.innerHTML = `<div class="adm-tools">
          <p class="f-hint">Сверки с рабочей группой — по расписанию и по кнопке «Сверить», а ещё случаи, когда человек вернулся в группу
            и доступ открылся сразу. Сверка заодно добавляет и убирает участников группы в справочнике.
            Здесь же — сверки команд, чей состав ведёт их группа, и кто вступил в такую группу или вышел из неё. История хранится целиком.</p>
          <div class="adm-filters" role="group" aria-label="Фильтр">
            <button type="button" class="f-chip" data-lf="all">Все</button>
            <button type="button" class="f-chip" data-lf="changes">С изменениями и ошибками</button>
          </div>
        </div><ul class="adm-log"><li class="adm-empty">Загрузка…</li></ul>
        <div class="adm-more" hidden><button type="button" class="btn-outline" data-more>Показать ещё</button></div>`;
      v.log = [];
      syncLogFilter();
      await loadLog();
    }
    function syncLogFilter() {
      $$('[data-lf]', body).forEach(b => {
        const on = (b.dataset.lf === 'changes') === v.logChanges;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on);
      });
    }
    async function loadLog(btn) {
      const before = v.log.length ? v.log[v.log.length - 1].id : 0, changes = v.logChanges;
      setBusy(btn, true);
      let r;
      try { r = await api('GET', `api/admin/group-checks?before=${before}${changes ? '&changes=1' : ''}`); }
      catch (e) { setBusy(btn, false); snackbar(e.message); return; }
      setBusy(btn, false);
      // пока грузилось, могли переключить вкладку или фильтр
      if (v.tab !== 'log' || changes !== v.logChanges) return;
      v.log.push(...r.checks);
      const list = $('.adm-log', body);
      list.innerHTML = v.log.length ? v.log.map(c => logItem(c)).join('')
        : `<li class="adm-empty">${changes ? 'Изменений и ошибок не было' : 'Сверок ещё не было'}</li>`;
      $('.adm-more', body).hidden = !r.more;
    }

    // Настройка сохраняется сама, как только переключили. Сохранения идут по очереди;
    // не сохранилось — переключатель возвращается, ошибка — красной всплывашкой.
    let saving = Promise.resolve();
    function autoSave(inp) {
      saving = saving.then(async () => {
        try {
          await saveConfirm();
          if (v.tab !== 'settings') return;
          snackbar('Сохранено');
        } catch (e) {
          if (inp.type === 'checkbox') inp.checked = !inp.checked;
          fail(e);
        }
      });
    }
    el.addEventListener('change', e => {
      const inp = v.tab === 'settings' && e.target.closest('[data-f]');
      if (inp && inp.dataset.f !== 'token') autoSave(inp);
    });

    function show() {
      syncTabs();
      if (v.tab === 'users') showUsers(); else if (v.tab === 'people') showPeople(); else if (v.tab === 'rooms') showRooms();
      else if (v.tab === 'log') showLog(); else showSettings();
    }
    el.addEventListener('click', e => {
      const t = e.target.closest('[data-tab]');
      if (t && t.dataset.tab !== v.tab) { v.tab = t.dataset.tab; show(); return; }
      const a = e.target.closest('[data-act]');
      if (a?.dataset.act === 'close') { closeLayer(L); return; }
      if (a?.dataset.act === 'log') { v.tab = 'log'; show(); return; }
      if (a) { settingsAction(a.dataset.act, a); return; }
      const lf = e.target.closest('[data-lf]');
      if (lf) {
        if ((lf.dataset.lf === 'changes') !== v.logChanges) { v.logChanges = !v.logChanges; v.log = []; syncLogFilter(); loadLog(); }
        return;
      }
      const more = e.target.closest('[data-more]');
      if (more) { loadLog(more); return; }
      const f = e.target.closest('[data-filter]');
      if (f) { v.filter = f.dataset.filter; renderList(); return; }
      const pf = e.target.closest('[data-pf]');
      if (pf) { v.pf = pf.dataset.pf; renderPeople(); return; }
      const del = e.target.closest('[data-gp-del]');
      if (del) { removePerson(Number(del.dataset.gpDel)); return; }
      const ren = e.target.closest('[data-room-ren]');
      if (ren) { renameRoom(Number(ren.dataset.roomRen)); return; }
      const hide = e.target.closest('[data-room-hide]');
      if (hide) { hideRoom(Number(hide.dataset.roomHide), hide); return; }
      const u = e.target.closest('[data-uact]');
      if (u) userAction(Number(u.dataset.uid), u.dataset.uact, u);
    });
    el.addEventListener('submit', e => {
      if (e.target.matches('[data-room-add]')) { e.preventDefault(); addRoom($('button[type=submit]', e.target)); return; }
      if (!e.target.matches('[data-gp-add]')) return;
      e.preventDefault();
      addPeople($('button[type=submit]', e.target));
    });
    adminView = {
      close() { closeLayer(L); },
      reload() {
        syncTabs();
        if (v.tab === 'users' && !layers.some(x => x.el.classList.contains('confirm-card'))) {
          api('GET', 'api/admin/users').then(r => { v.users = r.users; renderList(); }, () => {});
        }
        if (v.tab === 'rooms') api('GET', 'api/admin/rooms').then(r => { v.rooms = r.rooms; renderRooms(); }, () => {});
      },
      settings() { if (v.tab === 'settings' && !layers.some(x => x.el.classList.contains('confirm-card'))) showSettings(); },
    };
    show();
  }

  function renderSidebar() {
    if (!state.miniMonth) state.miniMonth = new Date(state.cursor.getFullYear(), state.cursor.getMonth(), 1);
    $('#miniCal').innerHTML = miniCalHTML(state.miniMonth, state.cursor, { dots: true });
    renderRoom();
    $('#legend').innerHTML = legendHTML();
  }

  // Что значат отметки на бронях; без входа отметок нет
  function legendHTML() {
    if (!state.me) return '';
    return `<div class="legend"><div class="legend-h">Отметки</div>${['mine', 'going', 'invited', 'declined', 'other']
      .map(r => `<div class="legend-i"><span class="legend-sw rel-${r}">${relMark(r, 12)}</span>${REL[r].label}</div>`).join('')}</div>`;
  }

  // Статус зала (выбранного в «Где» или первого): карточка в боковой панели
  function renderRoom() {
    const key = ymd(new Date()), m = nowMin(), room = statusRoom();
    if (!room) { $('#roomStatus').innerHTML = ''; return; }
    const evs = roomEvents(key, room).sort((a, b) => a.start - b.start);
    const cur = evs.find(e => e.start <= m && m < e.end);
    const next = cur ? null : evs.find(e => e.start > m);
    let until = cur ? cur.end : 0;
    if (cur) for (const e of evs) if (e.start <= until && e.end > until) until = e.end;
    const status = cur ? `Занят до ${fmtT(until)}` : next ? `Свободен до ${fmtT(next.start)}` : 'Свободен до конца дня';
    const cls = cur ? 'busy' : 'free';
    const sub = cur ? `<button type="button" class="room-sub" data-id="${cur.id}">${esc(cur.title)}</button>`
      : next ? `<button type="button" class="room-sub" data-id="${next.id}">Далее: ${esc(next.title)}</button>` : '';
    const now = takeNowOptions();
    $('#roomStatus').innerHTML = `<div class="room ${cls}"><div class="room-h">${icon('room', 18)}${esc(room.name)}</div>
      <div class="room-s"><span class="pulse"></span>${status}</div>${sub}
      ${now ? `<button type="button" class="btn-outline room-now" data-act="take-now">${icon('bolt', 18)}Занять сейчас</button>` : ''}</div>
      <button type="button" class="btn-text find-btn" data-act="find">${icon('search', 18)}Найти свободное время</button>`;
  }

  // ============ Рендер: день / неделя ============
  function layoutDay(evs) {
    const sorted = [...evs].sort((a, b) => a.start - b.start || b.end - a.end);
    const out = [];
    let cluster = [], colsEnd = [], clusterEnd = -1;
    const flush = () => { cluster.forEach(x => { x.n = colsEnd.length; }); out.push(...cluster); cluster = []; colsEnd = []; };
    for (const e of sorted) {
      if (cluster.length && e.start >= clusterEnd) { flush(); clusterEnd = -1; }
      let col = colsEnd.findIndex(end => end <= e.start);
      if (col < 0) { col = colsEnd.length; colsEnd.push(e.end); } else colsEnd[col] = e.end;
      cluster.push({ e, col });
      clusterEnd = Math.max(clusterEnd, e.end);
    }
    if (cluster.length) flush();
    return out;
  }

  // Подпись брони целиком — для всплывающей подсказки и читалок экрана
  function eventSummary(e, rel) {
    const n = e.participants.length;
    return [
      e.title || '(Без названия)', `${fmtT(e.start)} – ${fmtT(e.end)}`, placeName(e),
      e.author && `Автор: ${personLabel(e.author)}`, e.team && `Команда: ${e.team}`,
      n && `${n} ${plural(n, 'участник', 'участника', 'участников')}`, state.me && REL[rel].label,
    ].filter(Boolean).join('\n');
  }
  // автор · команда · число участников — то, что видно на блоке под темой
  function eventMeta(e) {
    const n = e.participants.length;
    return [
      e.room && place() === 'all' && state.rooms.length > 1 && `<span class="ev-room">${esc(e.room.name)}</span>`,
      e.author && `<span class="ev-who">${esc(personLabel(e.author))}</span>`,
      e.team && `<span class="ev-team">${esc(e.team)}</span>`,
      n && `<span class="ev-n">${icon('people', 13)}${n}</span>`,
    ].filter(Boolean).join('<span class="ev-sep">·</span>');
  }

  const canDrag = e => canEdit(e) && !e.hidden && !isPast(e);
  function eventBlock({ e, col, n }, H) {
    const dur = e.end - e.start;
    const top = e.start / 60 * H, hgt = Math.max(dur / 60 * H - 2, 14);
    const short = dur < 45;
    const rel = relation(e);
    const title = relMark(rel) + onlineMark(e) + seriesMark(e) + (esc(e.title) || '(Без названия)');
    const time = `${fmtT(e.start)} – ${fmtT(e.end)}`;
    const meta = eventMeta(e);
    // высокий блок: тема, время, автор с командой и участниками; средний — время и подпись в одну строку
    const body = short
      ? `<div class="ev-title">${title}<span class="ev-time">, ${fmtT(e.start)}</span></div>`
      : hgt > 62
        ? `<div class="ev-title">${title}</div><div class="ev-time">${time}</div>${meta ? `<div class="ev-meta">${meta}</div>` : ''}`
        : `<div class="ev-title">${title}</div><div class="ev-meta"><span class="ev-time">${fmtT(e.start)}</span>${meta ? `<span class="ev-sep">·</span>${meta}` : ''}</div>`;
    const cls = (short ? ' ev-short' : dur < 75 ? ' ev-mid' : '') + (canDrag(e) ? ' can-drag' : '');
    // свою бронь можно перетащить мышкой и потянуть за край; начавшуюся — только за нижний
    const grips = canDrag(e) ? `${started(e.date, e.start) ? '' : '<div class="ev-rs ev-rs-t"></div>'}<div class="ev-rs ev-rs-b"></div>` : '';
    return `<div class="ev${cls} rel-${rel}${isPast(e) ? ' is-past' : ''}" data-id="${e.id}" role="button" tabindex="0"
      aria-label="${esc(eventSummary(e, rel).replace(/\n/g, ', '))}" title="${esc(eventSummary(e, rel))}"
      style="top:${top}px;height:${hgt}px;left:calc(${col / n * 100}% + 1px);width:calc(${100 / n}% - var(--ev-gap));--ev:${colorOf(e.color)}">${body}${grips}</div>`;
  }

  function renderTimeGrid(days) {
    const H = hourPx();
    const tKey = ymd(today()), nm = nowMin();
    let head = `<div class="tg-head"><div class="tg-tz">${tzLabel()}</div>`;
    let cols = '';
    for (const d of days) {
      const key = ymd(d), isT = key === tKey;
      head += `<div class="tg-dh${isT ? ' is-today' : ''}"><span class="tg-wd">${WD_SHORT[wdi(d)]}</span>
        <button type="button" class="tg-dn" data-goto="${key}" aria-label="${fmtDateLong(d)}">${d.getDate()}</button></div>`;
      cols += `<div class="tg-col" data-date="${key}">${layoutDay(eventsOn(key)).map(x => eventBlock(x, H)).join('')}${isT ? `<div class="now-line" style="top:${nm / 60 * H}px"></div>` : ''}</div>`;
    }
    head += '</div>';
    let times = '<div class="tg-times">';
    for (let i = 1; i < 24; i++) times += `<span style="top:${i * H}px">${pad(i)}:00</span>`;
    times += '</div>';
    main.innerHTML = `<div class="tg${days.length === 1 ? ' tg-single' : ''}" style="--cols:${days.length}">
      <div class="tg-scroll">${head}<div class="tg-body">${times}${cols}</div></div></div>`;
    const sc = $('.tg-scroll', main);
    if (state.tgScroll == null) {
      const h = nm / 60;
      state.tgScroll = Math.max(0, (h < 9.5 ? 7.5 : Math.min(h - 2, 14)) * H);
    }
    sc.scrollTop = state.tgScroll;
    sc.addEventListener('scroll', () => { state.tgScroll = sc.scrollTop; }, { passive: true });
  }

  // ============ Рендер: месяц ============
  function renderMonth() {
    const c = state.cursor, first = new Date(c.getFullYear(), c.getMonth(), 1);
    const start = startOfWeek(first);
    const weeks = Math.ceil((wdi(first) + new Date(c.getFullYear(), c.getMonth() + 1, 0).getDate()) / 7);
    const tKey = ymd(today());
    let html = `<div class="mv"><div class="mv-head">${WD_SHORT.map(w => `<div>${w}</div>`).join('')}</div><div class="mv-grid" style="--weeks:${weeks}">`;
    for (let i = 0; i < weeks * 7; i++) {
      const d = addDays(start, i), key = ymd(d);
      const evs = eventsOn(key).sort((a, b) => a.start - b.start);
      const label = d.getDate() === 1 ? `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}` : d.getDate();
      html += `<div class="mc${d.getMonth() !== c.getMonth() ? ' is-other' : ''}" data-date="${key}">
        <button type="button" class="mc-dn${key === tKey ? ' is-today' : ''}" data-goto="${key}" aria-label="${fmtDateLong(d)}">${label}</button>
        <div class="mc-evs">${evs.map(e => {
          const rel = relation(e);
          return `<div class="chip rel-${rel}${isPast(e) ? ' is-past' : ''}" data-id="${e.id}" role="button" tabindex="0" title="${esc(eventSummary(e, rel))}" style="--ev:${colorOf(e.color)}"><span class="dot"></span><span class="chip-t">${fmtT(e.start)}</span>${relMark(rel, 11)}${onlineMark(e, 11)}${seriesMark(e, 11)}<span class="chip-title">${esc(e.title) || '(Без названия)'}</span></div>`;
        }).join('')}</div></div>`;
    }
    main.innerHTML = html + '</div></div>';
    fitMonth();
  }

  // Прячет события, которые не влезают в ячейку, и показывает «Ещё N»
  function fitMonth() {
    $$('.mc', main).forEach(cell => {
      const box = $('.mc-evs', cell);
      const chips = $$('.chip', box);
      $('.mc-more', box)?.remove();
      chips.forEach(ch => { ch.hidden = false; });
      if (box.scrollHeight <= box.clientHeight + 1) return;
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'mc-more';
      more.dataset.goto = cell.dataset.date;
      box.appendChild(more);
      let hidden = 0;
      for (let i = chips.length - 1; i >= 0; i--) {
        chips[i].hidden = true;
        hidden++;
        more.textContent = `Ещё ${hidden}`;
        if (box.scrollHeight <= box.clientHeight + 1) break;
      }
    });
  }

  // ============ Рендер: расписание ============
  function renderSchedule() {
    const from = ymd(state.cursor), to = ymd(addDays(state.cursor, 180));
    const evs = state.events.filter(e => e.date >= from && e.date <= to && shown(e))
      .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
    if (!evs.length) {
      main.innerHTML = `<div class="sv"><div class="empty">
        <svg viewBox="0 0 120 96" width="120" height="96" aria-hidden="true"><rect x="14" y="14" width="92" height="74" rx="10" fill="var(--sel)"/><rect x="14" y="14" width="92" height="20" rx="10" fill="var(--primary)"/><rect x="14" y="26" width="92" height="8" fill="var(--primary)"/><circle cx="40" cy="58" r="6" fill="var(--primary)" opacity=".5"/><circle cx="60" cy="58" r="6" fill="var(--primary)" opacity=".5"/><circle cx="80" cy="58" r="6" fill="var(--primary)" opacity=".5"/></svg>
        <div class="empty-t">Ничего не запланировано</div>
        <div class="empty-s">Начиная с ${state.cursor.getDate()} ${MONTHS_GEN[state.cursor.getMonth()]} ${place() === 'online' ? 'онлайн-созвонов нет' : place() === 'all' ? 'ничего нет' : 'зал полностью свободен'}.</div>
        <button type="button" class="btn-filled" data-act="create">${icon('add', 18)}Забронировать</button></div></div>`;
      return;
    }
    const tKey = ymd(today());
    const byDay = new Map();
    evs.forEach(e => { if (!byDay.has(e.date)) byDay.set(e.date, []); byDay.get(e.date).push(e); });
    let html = '<div class="sv">', lastMonth = '';
    for (const [key, list] of byDay) {
      const d = parseYmd(key), mk = key.slice(0, 7);
      if (mk !== lastMonth) { html += `<div class="sv-month">${MONTHS[d.getMonth()]} ${d.getFullYear()}</div>`; lastMonth = mk; }
      html += `<div class="sc-day${key === tKey ? ' is-today' : ''}">
        <button type="button" class="sc-date" data-goto="${key}" aria-label="${fmtDateLong(d)}"><span class="sc-dn">${d.getDate()}</span><span class="sc-wd">${MONTHS_SHORT[d.getMonth()]}, ${WD_SHORT[wdi(d)]}</span></button>
        <div class="sc-list">${list.map(e => {
          const pp = e.participants;
          const people = pp.length ? `<span class="sc-people" title="${pp.length} ${plural(pp.length, 'участник', 'участника', 'участников')}">${pp.slice(0, 3).map(p => avatar(p, 24)).join('')}${pp.length > 3 ? `<span class="more">+${pp.length - 3}</span>` : ''}</span>` : '';
          const rel = relation(e), meta = eventMeta(e);
          return `<div class="sc-ev rel-${rel}${isPast(e) ? ' is-past' : ''}" data-id="${e.id}" role="button" tabindex="0" style="--ev:${colorOf(e.color)}">
            <span class="dot"></span><span class="sc-time">${fmtT(e.start)} – ${fmtT(e.end)}</span>
            <span class="sc-title"><span class="sc-t">${relMark(rel, 14)}${onlineMark(e, 14)}${seriesMark(e, 14)}${esc(e.title) || '(Без названия)'}</span>${meta ? `<span class="sc-meta">${meta}</span>` : ''}</span>${people}</div>`;
        }).join('')}</div></div>`;
    }
    main.innerHTML = html + '</div>';
  }

  function renderMain() {
    if (state.view === 'month') renderMonth();
    else if (state.view === 'schedule') renderSchedule();
    else if (state.view === 'day') renderTimeGrid([state.cursor]);
    else renderTimeGrid(Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(state.cursor), i)));
    // та же страница с новыми данными (перенос брони, обновление с сервера) — без проявления, иначе сетка мигает
    const shown = state.view + ymd(state.cursor);
    if (shown === shownView && !pendingAnim) main.firstElementChild?.classList.add('still');
    shownView = shown;
    if (pendingAnim) {
      main.firstElementChild?.classList.add(pendingAnim > 0 ? 'anim-next' : 'anim-prev', ...(animSwipe ? ['from-swipe'] : []));
      pendingAnim = 0;
      animSwipe = false;
    }
  }

  function render() {
    renderTopbar();
    renderSidebar();
    renderMain();
  }

  // ============ «Занять сейчас» ============
  // Зал свободен: бронь с этой минуты (с 5-минутной отметкой) на 15, 30 или 60 минут — но не дольше, чем до следующей брони.
  // null — зал занят или до следующей брони меньше 10 минут.
  function takeNowOptions(room = statusRoom()) {
    if (!room) return null;
    const key = ymd(new Date()), m = nowMin(), evs = roomEvents(key, room);
    if (evs.some(e => e.start <= m && m < e.end)) return null;
    const start = Math.max(floorTo(m, 5), ...evs.filter(e => e.end <= m).map(e => e.end));
    const limit = Math.min(1440, ...evs.filter(e => e.start > m).map(e => e.start));
    const ends = [...new Set([15, 30, 60].map(d => Math.min(ceilTo(m + d, STEP), limit)))].filter(e => e - m >= 10);
    return ends.length ? { start, ends, limit } : null;
  }
  function openTakeNow(anchor, nextId) {
    const o = takeNowOptions();
    if (!o) { snackbar('Зал сейчас занят'); return; }
    const next = nextId && state.events.find(e => e.id === nextId);
    const items = o.ends.map(end => ({ value: end, label: `Занять до ${end === 1440 ? '24:00' : fmtT(end)}`, hint: fmtDur(end - nowMin()) }));
    if (next) items.push({ value: 'next', label: `Далее: ${next.title}`, hint: fmtT(next.start) });
    openMenu(anchor, items, v => (v === 'next' ? openDetails(next.id, anchor) : takeNow(o.start, v)), { className: 'menu-now' });
  }
  async function takeNow(start, end) {
    const self = me();
    const ev = {
      id: uid(), title: `Бронь — ${self?.name || state.me?.name || 'без темы'}`, date: ymd(new Date()), start, end,
      room: asRoom(statusRoom()), description: '', links: [], participants: self ? [self] : [], author: self, teams: [], team: '', teamId: null, color: DEFAULT_COLOR,
      createdAt: Date.now(), updatedAt: Date.now(),
    };
    try {
      const { event } = await putEvent(ev);
      haptic('light');
      render();
      snackbar(`Зал ваш до ${end === 1440 ? '24:00' : fmtT(end)}`, 'Изменить', () => openEditor(state.events.find(e => e.id === event.id) || event));
    } catch (e) {
      if (e.status === 409 && e.data.conflict) { upsertLocal(normalizeEvent(e.data.conflict)); render(); snackbar('Зал только что заняли'); }
      else snackbar(e.message);
    }
  }

  // «Повторить бронь»: та же встреча — тема, участники, ссылки, время — в тот же день недели через неделю (или позже,
  // если та дата уже прошла); дату и время можно поменять в редакторе
  function duplicate(ev) {
    // через неделю, а если это время занято (например, той же серией) — ближайшая свободная неделя, до полугода
    let d = addDays(parseYmd(ev.date), 7);
    while (started(ymd(d), ev.start)) d = addDays(d, 7);
    const first = d;
    const busy = date => findConflict({ id: null, date, start: ev.start, end: ev.end, room: ev.room });
    for (let i = 0; i < 26 && busy(ymd(d)); i++) d = addDays(d, 7);
    if (busy(ymd(d))) d = first;
    const strip = p => ({ id: p.id, name: p.name, email: p.email });
    openEditor({
      title: ev.title, date: ymd(d), start: ev.start, end: ev.end, room: ev.room, description: ev.description, descriptionHtml: ev.descriptionHtml, links: ev.links,
      participants: ev.participants.map(strip), author: ev.author && strip(ev.author), teams: ev.teams, color: ev.color,
    });
  }

  // ============ «Найти время» ============
  // Свободные окна зала на две недели вперёд (все дни, круглосуточно), куда помещается встреча нужной длины.
  // Нажатие на окно — новая бронь с его начала; onPick — вместо новой брони вернуть время (из редактора, зал — его).
  const FIND_DURS = [30, 60, 90, 120];
  function openFinder({ dur = 60, onPick, excludeId, room = asRoom(statusRoom()) } = {}) {
    if (!room) { snackbar('Нет ни одного открытого зала'); return; }
    const mobile = isMobile();
    const el = document.createElement('div');
    el.className = (mobile ? 'sheet' : 'name-card') + ' finder';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-labelledby', 'fdT');
    const durs = [...new Set([...FIND_DURS, dur])].sort((a, b) => a - b); // из редактора — и длительность этой брони
    const draw = () => {
      const days = [];
      for (let d = today(); days.length < 14; d = addDays(d, 1)) days.push(d);
      el.innerHTML = `
        <div class="fd-h"><h2 id="fdT">Найти время</h2>
          <button type="button" class="icon-btn" data-act="close" aria-label="Закрыть" title="Закрыть">${icon('close', 20)}</button></div>
        ${!onPick && openRooms().length > 1 ? `<div class="fd-durs fd-rooms" role="group" aria-label="Зал">${openRooms().map(r =>
          `<button type="button" class="f-chip${r.id === room.id ? ' on' : ''}" data-froom="${r.id}" aria-pressed="${r.id === room.id}">${icon('room', 16)}${esc(r.name)}</button>`).join('')}</div>`
          : `<div class="pop-hint fd-room">${icon('room', 16)}${esc(room.name)}</div>`}
        <div class="fd-durs" role="group" aria-label="Длительность встречи">${durs.map(m =>
          `<button type="button" class="f-chip${m === dur ? ' on' : ''}" data-dur="${m}" aria-pressed="${m === dur}">${fmtDur(m)}</button>`).join('')}</div>
        <div class="fd-list">${days.map(d => {
          const gaps = freeGaps(ymd(d), dur, excludeId, room);
          return `<div class="fd-day"><div class="fd-dl">${dayLabel(d)}</div><div class="fd-gaps">${gaps.length
            ? gaps.map(([a, b]) => `<button type="button" class="fd-gap" data-date="${ymd(d)}" data-start="${a}">${fmtT(a)} – ${fmtEnd(b)}</button>`).join('')
            : '<span class="pop-hint">Свободного окна нет</span>'}</div></div>`;
        }).join('')}</div>
        <div class="pop-hint fd-note">Все дни, круглосуточно. Нажмите на окно — бронь начнётся с его начала.</div>`;
    };
    draw();
    const L = pushLayer(el, { scrim: true });
    if (!mobile) L.wrap.classList.add('center');
    el.addEventListener('click', e => {
      if (e.target.closest('[data-act=close]')) { closeLayer(L); return; }
      const db = e.target.closest('[data-dur]');
      if (db) { dur = Number(db.dataset.dur); haptic(); draw(); return; }
      const fr = e.target.closest('[data-froom]');
      if (fr) { room = asRoom(roomById(Number(fr.dataset.froom))); haptic(); draw(); return; }
      const g = e.target.closest('[data-start]');
      if (!g) return;
      const pick = { date: g.dataset.date, start: Number(g.dataset.start), end: Number(g.dataset.start) + dur };
      closeLayer(L);
      if (onPick) onPick(pick); else openEditor({ ...pick, room });
    });
  }

  // ============ Карточка брони ============
  function openDetails(id, anchor) {
    const ev = state.events.find(x => x.id === id);
    if (!ev) return;
    const mobile = isMobile();
    const d = parseYmd(ev.date);
    const conf = ev.links.map(u => ({ u, name: confName(u) })).find(x => x.name);
    // Google Meet брони — участникам, пока встреча не закончилась (ссылку выдаёт сервер)
    const meet = ev.meet && !ev.hidden && !isPast(ev) && !!state.me;
    const n = ev.participants.length;
    const rel = relation(ev), own = canEdit(ev), past = isPast(ev);
    const remote = !!state.me;
    const st = s => (s === 'declined' || s === 'pending' ? s : 'accepted');
    // ответить могут только те, кто есть в Telegram: у гостей без аккаунта статуса нет
    const counts = { accepted: 0, declined: 0, pending: 0 };
    ev.participants.forEach(p => { if (p.tg) counts[st(p.status)]++; });
    const answers = remote && n ? [
      counts.accepted && `${counts.accepted} ${plural(counts.accepted, 'придёт', 'придут', 'придут')}`,
      counts.declined && `${counts.declined} не ${plural(counts.declined, 'придёт', 'придут', 'придут')}`,
      counts.pending && `${counts.pending} не ${plural(counts.pending, 'ответил', 'ответили', 'ответили')}`,
    ].filter(Boolean).join(' · ') : '';
    // по своей просьбе решает владелец брони, даже если просил администратор
    const requests = own ? (ev.requests || []).filter(r => !state.me || Number(r.by) !== state.me.id) : [];
    // попросить отменить может любой, кроме владельца; администратор — если у брони есть владелец в Telegram
    const canAsk = remote && !past && rel !== 'mine' && (!own || !!(ev.createdBy?.id || ev.author?.userId));
    const asked = myRequest(ev);
    // ждать освобождения можно чужую бронь, которая ещё не началась
    const canWatch = remote && !!ev.room && !own && rel !== 'mine' && !started(ev.date, ev.start);
    const watching = canWatch && watchOf(ev.date, ev.start, ev.end, ev.room);
    // напомнить о чужой встрече, как участнику, — колокольчиком в шапке
    const canFollow = remote && rel === 'other' && !started(ev.date, ev.start);
    const following = canFollow && state.follows.includes(ev.id);
    // идущая встреча: владелец может освободить зал раньше или продлить на 15 или 30 минут, если дальше свободно;
    // после «Закончили» встреча идёт ещё до ближайших 5 минут — кнопку больше не показываем
    const live = own && ev.date === ymd(new Date()) && ev.start <= nowMin() && nowMin() < ev.end;
    // «Напомнить» участникам: владелец, с 15 минут до начала и пока встреча идёт, если есть кому (в Telegram, не сам)
    const canNudge = remote && own && ev.date === ymd(new Date()) && ev.start - 15 <= nowMin() && nowMin() < ev.end
      && ev.participants.some(p => p.tg && Number(p.tg) !== state.me.id);
    const blocked = m => (ev.end + m > 1440 ? 'midnight'
      : !!ev.room && state.events.find(x => x.id !== ev.id && x.room?.id === ev.room.id && x.date === ev.date && x.start < ev.end + m && x.end > ev.end));
    const b15 = live && blocked(15), b30 = live && blocked(30);
    const why = (b, m) => (b === 'midnight' ? `${m === 15 ? 'Продлить' : 'На 30 минут'} нельзя — дальше полночь`
      : `${m === 15 ? 'Продлить' : 'На 30 минут'} нельзя: с ${fmtT(b.start)} зал занят`);
    const liveHint = [ev.ended && (ev.room ? `Встречу закончили — зал свободен с ${fmtT(ev.end)}` : `Встречу закончили в ${fmtT(ev.end)}`),
      b15 ? why(b15, 15) : b30 && why(b30, 30),
      ev.room && !ev.ended && !b15 && !b30 && '«Закончили» освободит зал сейчас — его смогут занять другие'].filter(Boolean).join('. ');
    // кто и когда забронировал; имя — если бронировал не автор
    const byOther = ev.createdBy && ev.createdBy.name && (!ev.author || ev.author.name !== ev.createdBy.name);
    const byLine = [byOther && `Забронировал(а): ${esc(ev.createdBy.name)}`, ev.createdAt && `${byOther ? '' : 'Забронировано '}${fmtStamp(ev.createdAt)}`]
      .filter(Boolean).join(byOther ? ', ' : '');
    const el = document.createElement('div');
    el.className = mobile ? 'sheet' : 'pop';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', ev.title || 'Бронь');
    el.innerHTML = `
      <div class="pop-actions">
        ${canNudge ? `<button type="button" class="icon-btn" data-act="nudge" aria-label="Напомнить участникам" title="Напомнить участникам — сообщением в Telegram">${icon('campaign', 20)}</button>` : ''}
        ${canFollow ? `<button type="button" class="icon-btn bell-btn${following ? ' on' : ''}" data-act="${following ? 'unfollow' : 'follow'}" aria-pressed="${following}"
          aria-label="${following ? 'Не напоминать' : 'Напомнить о встрече'}" title="${following ? 'Не напоминать' : 'Напомнить о встрече'}">${icon(following ? 'bell_on' : 'bell_none', 20)}</button>` : ''}
        ${ev.hidden ? '' : `<button type="button" class="icon-btn" data-act="dup" aria-label="Повторить бронь" title="Повторить бронь">${icon('copy', 20)}</button>`}
        ${remote ? `<button type="button" class="icon-btn" data-act="share" aria-label="Поделиться ссылкой" title="Поделиться ссылкой">${icon('share', 20)}</button>` : ''}
        ${own ? `<button type="button" class="icon-btn" data-act="edit" aria-label="Изменить" title="Изменить">${icon('edit', 20)}</button>
        <button type="button" class="icon-btn" data-act="delete" aria-label="Отменить бронь" title="Отменить бронь">${icon('delete', 20)}</button>` : ''}
        <button type="button" class="icon-btn" data-act="close" aria-label="Закрыть" title="Закрыть">${icon('close', 20)}</button>
      </div>
      <div class="pop-row"><span class="sq" style="--ev:${colorOf(ev.color)}"></span><div class="pop-main">
        <h2>${esc(ev.title) || '(Без названия)'}</h2>
        <div class="sub">${fmtDateLong(d)} · ${fmtT(ev.start)} – ${fmtT(ev.end)}</div>
        ${ev.series ? `<div class="sub pop-rep">${icon('repeat', 16)}${repeatText(ev.series)}</div>` : ''}
        ${remote ? `<span class="rel-badge rel-${rel}">${relMark(rel, 14)}${REL[rel].label}</span>` : ''}</div></div>
      ${requests.map(r => `<div class="req${r.kind === 'move' ? ' move' : ''}">
        <div class="req-h">${reqHead(r)}</div>
        ${reqSlot(r)}<div class="req-r">${esc(r.reason)}</div>
        <div class="req-a">${reqButtons(r)}</div></div>`).join('')}
      ${live ? `<div class="pop-row"><span class="ic-sp"></span><div class="pop-main"><div class="live-acts">
        ${ev.ended ? '' : `<button type="button" class="btn-outline ask-btn" data-act="end">${icon('check', 18)}Закончили</button>`}
        <button type="button" class="btn-outline ask-btn" data-act="extend" data-min="15"${b15 ? ' disabled' : ''} aria-label="Продлить на 15 минут">+15 мин</button>
        <button type="button" class="btn-outline ask-btn" data-act="extend" data-min="30"${b30 ? ' disabled' : ''} aria-label="Продлить на 30 минут">+30 мин</button></div>
        <div class="pop-hint">${liveHint}</div></div></div>` : ''}
      ${remote && !past && rel !== 'mine' && rel !== 'other' ? `<div class="pop-row"><span class="ic-sp"></span><div class="pop-main">
        <div class="pp-k">${rel === 'invited' ? 'Вас позвали на встречу — вы придёте?' : 'Ваш ответ'}</div>
        <div class="rsvp" role="group" aria-label="Ответ на приглашение">
          <button type="button" data-rsvp="accepted" class="${rel === 'going' ? 'on' : ''}" aria-pressed="${rel === 'going'}">${icon('check', 18)}Приду</button>
          <button type="button" data-rsvp="declined" class="${rel === 'declined' ? 'on' : ''}" aria-pressed="${rel === 'declined'}">${icon('close', 18)}Не приду</button>
        </div></div></div>` : ''}
      <div class="pop-row">${icon(ev.room ? 'room' : 'video', 20)}<div class="pop-main">${esc(placeName(ev))}${
        ev.room ? '' : '<div class="pop-hint">Онлайн-созвон видят только участники, автор и тот, кто бронировал</div>'}</div></div>
      ${ev.author ? `<div class="pop-row">${icon('person', 20)}<div class="pop-main"><div class="pp-k">Автор</div>
        <div class="pp-inline">${avatar(ev.author, 24)}<span class="pp-n">${esc(personLabel(ev.author))}</span></div></div></div>` : ''}
      ${ev.team ? `<div class="pop-row">${icon('team', 20)}<div class="pop-main"><div class="pp-k">${ev.teams.length > 1 ? 'Команды' : 'Команда'}</div><div>${esc(ev.team)}</div></div></div>` : ''}
      ${byLine ? `<div class="pop-row"><span class="ic-sp"></span><div class="pop-main pp-e">${byLine}</div></div>` : ''}
      ${meet ? `<div class="pop-row"><span class="ic-sp"></span><div class="pop-main"><div class="meet-row">
        <button type="button" class="join-btn" data-act="meet">${icon('video', 18)}Подключиться: Google Meet</button>
        ${own ? `<button type="button" class="icon-btn sm" data-act="meet-joins" aria-label="Кто подключался" title="Кто подключался">${icon('history', 20)}</button>` : ''}</div>
        <div class="pop-hint">Ссылку на созвон видят только участники встречи — за 15 минут до начала${
          ev.meetOpen ? '. Созвон открытый: по ссылке войдёт любой' : ''}</div></div></div>`
      : conf ? `<div class="pop-row"><span class="ic-sp"></span><a class="join-btn" href="${esc(conf.u)}" target="_blank" rel="noopener noreferrer">${icon('video', 18)}Подключиться: ${esc(conf.name)}</a></div>` : ''}
      ${ev.links.length ? `<div class="pop-row">${icon('link', 20)}<div class="pop-main links">${ev.links.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(prettyUrl(u))}</a>`).join('')}</div></div>` : ''}
      ${n ? `<div class="pop-row">${icon('people', 20)}<div class="pop-main"><div class="pp-count">${n} ${plural(n, 'участник', 'участника', 'участников')}${answers ? `<small>${answers}</small>` : ''}</div>
        <ul class="pp-list">${ev.participants.map(p => `<li>${avatar(p, 28)}<div style="min-width:0;flex:1"><div class="pp-n">${esc(personLabel(p))}</div>${p.name && p.email ? `<div class="pp-e">${esc(p.email)}</div>` : ''}</div>${remote && p.tg ? ppStatus(st(p.status)) : ''}</li>`).join('')}</ul></div></div>` : ''}
      ${ev.hidden ? `<div class="pop-row">${icon('lock', 20)}<div class="pop-main pop-hint">Тема, описание и ссылки видны только участникам встречи</div></div>` : ''}
      ${ev.descriptionHtml ? `<div class="pop-row">${icon('notes', 20)}<div class="pop-main desc rt-view">${rtView(ev.descriptionHtml)}</div></div>`
        : ev.description ? `<div class="pop-row">${icon('notes', 20)}<div class="pop-main desc">${linkify(ev.description)}</div></div>` : ''}
      ${canWatch ? `<div class="pop-row"><span class="ic-sp"></span><div class="pop-main">
        <div class="req-note watch-note"><span>${watching ? 'Сообщим' : 'Сообщить'}, когда ${fmtT((watching || ev).start)} – ${fmtT((watching || ev).end)} освободится</span>
          <button type="button" class="icon-btn sm bell-btn${watching ? ' on' : ''}" data-act="${watching ? 'unwatch' : 'watch'}" aria-pressed="${!!watching}"
            aria-label="Сообщить, когда освободится" title="${watching ? 'Не ждать' : 'Сообщить, когда освободится'}">${icon(watching ? 'bell_on' : 'bell_none', 20)}</button></div></div></div>` : ''}
      ${canAsk ? `<div class="pop-row"><span class="ic-sp"></span><div class="pop-main">${asked
        ? `<div class="req-note">${icon('time', 18)}<span>${asked.kind === 'move' ? `Вы попросили перенести бронь${asked.date
          ? ` на ${fmtDateLong(parseYmd(asked.date)).toLowerCase()}, ${fmtT(asked.start)} – ${fmtT(asked.end)}` : ''}` : 'Вы попросили отменить бронь'} — ждём решения автора.</span></div>`
        : `<div class="pp-k">Попросить автора</div><div class="ask-acts">
          <button type="button" class="btn-outline ask-btn" data-act="ask-move" aria-label="Попросить перенести">${icon('update', 18)}Перенести</button>
          <button type="button" class="btn-outline ask-btn" data-act="ask" aria-label="Попросить отменить">${icon('event_busy', 18)}Отменить</button></div>`}</div></div>` : ''}`;
    const L = pushLayer(el, { scrim: mobile });
    if (!mobile) placeBeside(el, anchor.getBoundingClientRect());
    // после ответа или решения карточка открывается заново уже с новыми данными
    const reopen = fresh => {
      upsertLocal(normalizeEvent(fresh));
      closeLayer(L);
      render();
      openDetails(id, $(`#main [data-id="${CSS.escape(id)}"]`) || anchor);
    };
    el.addEventListener('click', async e => {
      const a = e.target.closest('[data-act]')?.dataset.act;
      if (a === 'close') closeLayer(L);
      else if (a === 'edit') { closeLayer(L); openEditor(ev); }
      else if (a === 'delete') { closeLayer(L); cancelEvent(ev); }
      else if (a === 'ask') { closeLayer(L); askCancel(ev); }
      else if (a === 'ask-move') { closeLayer(L); askMove(ev); }
      else if (a === 'dup') { closeLayer(L); duplicate(ev); }
      else if (a === 'share') shareEvent(ev);
      else if (a === 'nudge') { closeLayer(L); nudgeDialog(ev); }
      else if (a === 'meet') {
        const b = e.target.closest('[data-act]');
        haptic();
        setBusy(b, true);
        await joinMeet(ev);
        setBusy(b, false);
      }
      else if (a === 'meet-joins') {
        const b = e.target.closest('[data-act]');
        setBusy(b, true);
        try {
          const { joins } = await api('GET', `api/events/${encodeURIComponent(ev.id)}/meet`);
          $('.meet-joins', el)?.remove();
          const ul = document.createElement('ul');
          ul.className = 'meet-joins';
          ul.innerHTML = joins.length
            ? joins.map(j => `<li><b>${esc(j.name)}</b> · ${fmtStamp(j.at)}${j.email ? ` · ${esc(j.email)}` : ' · без Google-адреса'}</li>`).join('')
            : '<li>Ещё никто не подключался</li>';
          b.closest('.pop-main').append(ul);
        } catch (err) { snackbar(err.message); }
        setBusy(b, false);
      }
      else if (a === 'end' || a === 'extend') {
        const b = e.target.closest('[data-act]');
        haptic();
        setBusy(b, true);
        try {
          const r = await api('POST', `api/events/${encodeURIComponent(ev.id)}/${a}`, a === 'extend' ? { min: Number(b.dataset.min) } : undefined);
          const end = fmtT(r.event.end);
          if (a === 'end') { upsertLocal(normalizeEvent(r.event)); closeLayer(L); render(); snackbar(`Зал свободен с ${end}`); }
          else { reopen(r.event); snackbar(`Продлили до ${end}`); }
        } catch (err) {
          setBusy(b, false);
          if (err.data?.conflict) { upsertLocal(normalizeEvent(err.data.conflict)); reopen(ev); }
          snackbar(err.message);
        }
      }
      else if (a === 'follow' || a === 'unfollow') {
        const b = e.target.closest('[data-act]');
        haptic();
        setBusy(b, true);
        try {
          state.follows = (await api('POST', `api/events/${encodeURIComponent(ev.id)}/follow`, { on: a === 'follow' })).follows;
          snackbar(a === 'follow' ? remindNote() : 'Не напомним');
          reopen(ev);
        } catch (err) { setBusy(b, false); snackbar(err.message); }
      }
      else if (a === 'watch' || a === 'unwatch') {
        const b = e.target.closest('[data-act]');
        haptic();
        setBusy(b, true);
        try {
          if (a === 'watch') await watchSlot(ev.date, ev.start, ev.end, ev.room);
          else { await unwatch(watching.id); snackbar('Больше не ждём'); }
          reopen(ev);
        } catch (err) { setBusy(b, false); snackbar(err.message); }
      }
      const rsvp = e.target.closest('[data-rsvp]');
      if (rsvp && !rsvp.classList.contains('on') && !rsvp.disabled) {
        haptic();
        setBusy(rsvp, true);
        try {
          const r = await api('POST', `api/events/${encodeURIComponent(id)}/rsvp`, { answer: rsvp.dataset.rsvp });
          reopen(r.event);
          snackbar(rsvp.dataset.rsvp === 'accepted' ? 'Отметили: вы придёте' : 'Отметили: вы не придёте — автор узнает');
        } catch (err) { setBusy(rsvp, false); snackbar(err.message); }
      }
      const keep = e.target.closest('[data-keep]');
      if (keep) {
        setBusy(keep, true);
        try {
          reopen((await api('POST', `api/cancel-requests/${keep.dataset.keep}`, { approve: false })).event);
          snackbar('Бронь оставлена — мы сообщим об этом в Telegram');
        } catch (err) { setBusy(keep, false); snackbar(err.message); }
      }
      const approve = e.target.closest('[data-approve]');
      if (approve) {
        const r = requests.find(x => String(x.id) === approve.dataset.approve);
        closeLayer(L);
        cancelEvent(ev, r);
      }
      const mv = e.target.closest('[data-move], [data-pick]');
      if (mv) {
        const r = requests.find(x => String(x.id) === (mv.dataset.move || mv.dataset.pick));
        if (mv.dataset.pick) { closeLayer(L); pickMoveTime(ev, r); }
        else if (await acceptMove(r, mv)) closeLayer(L);
      }
    });
  }

  // Ссылка на бронь открывает её карточку (?event=). В Telegram — окно выбора чата,
  // на телефоне — системное «Поделиться», на компьютере — в буфер обмена.
  async function shareEvent(ev) {
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set('event', ev.id);
    const text = `${ev.hidden ? 'Бронь' : ev.title || 'Встреча'} — ${fmtDateLong(parseYmd(ev.date)).toLowerCase()}, ${fmtT(ev.start)} – ${fmtT(ev.end)}, ${ev.room ? ev.room.name : 'онлайн'}`;
    if (inTg) {
      try { tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`); return; } catch { /* старый клиент — копируем */ }
    } else if (isMobile() && navigator.share) {
      try { await navigator.share({ title: ev.title, text, url: String(url) }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      snackbar('Ссылка на бронь скопирована');
    } catch { snackbar('Не получилось скопировать ссылку'); }
  }

  const ST = { accepted: ['check', 'Придёт'], declined: ['close', 'Не придёт'], pending: ['help', 'Ещё не ответил'] };
  const ppStatus = s => `<span class="pp-st st-${s}" title="${ST[s][1]}" aria-label="${ST[s][1]}">${icon(ST[s][0], 16)}</span>`;

  // «Эту и следующие» у встречи серии — до выбранной даты, по умолчанию до последней встречи.
  // rest — сколько встреч после этой; choice и init — для confirmDialog; extra(choice) — что добавить к запросу
  function seriesScope(ev) {
    const dates = state.events.filter(e => e.series?.id === ev.series.id && e.date > ev.date).map(e => e.date).sort();
    const last = dates.at(-1);
    let until = last;
    const label = () => {
      const n = dates.filter(d => d <= until).length;
      return `Эту и следующие до <button type="button" class="cd-date" data-until aria-label="Изменить дату окончания">${esc(shortDate(until))}</button>
        <span class="cd-n">${n ? `(ещё ${n})` : '(только эта)'}</span>`;
    };
    return {
      rest: dates.length,
      choice: [{ value: 'one', label: 'Только эту встречу' }, { value: 'following', html: label() }],
      init(el) {
        el.addEventListener('click', e => {
          const b = e.target.closest('[data-until]');
          if (!b) return;
          e.preventDefault();
          const opt = b.closest('.cd-opt');
          $('input', opt).checked = true;
          openDatePicker(b, parseYmd(until), d => {
            until = ymd(d) < ev.date ? ev.date : ymd(d);
            $('span', opt).innerHTML = label();
          });
        });
      },
      extra: choice => (choice === 'following' ? { scope: 'following', ...(until < last && { until }) } : undefined),
    };
  }

  // Отмена брони — с вводом темы, чтобы не отменить по ошибке. request — отмена по чужой просьбе,
  // onDone — что закрыть после отмены (например, редактор).
  function cancelEvent(ev, request, onDone) {
    // у серии — отменить только эту встречу или эту и следующие (до выбранной даты)
    const ss = ev.series && !request ? seriesScope(ev) : null;
    confirmDialog({
      title: 'Отменить бронь?',
      html: `<b>${esc(ev.title)}</b>, ${fmtDateLong(parseYmd(ev.date)).toLowerCase()}, ${fmtT(ev.start)} – ${fmtT(ev.end)}.
        ${request ? `<br>Просит <b>${esc(request.byName)}</b>: ${esc(request.reason)}` : ''}
        <br>Участники получат уведомление в Telegram.`,
      ...(ss?.rest ? { choice: ss.choice, init: ss.init } : {}),
      match: ev.title, matchLabel: 'Чтобы подтвердить, введите тему встречи',
      ...(request ? {} : { reason: '', reasonLabel: 'Причина (необязательно)', reasonHint: 'Например, встречу перенесли в онлайн' }),
      ok: 'Отменить бронь', cancel: 'Не отменять', danger: true,
      async onSubmit({ confirm, reason, choice }) {
        let n = 1;
        if (request) {
          await api('POST', `api/cancel-requests/${request.id}`, { approve: true, confirm });
          state.events = state.events.filter(e => e.id !== ev.id);
        } else n = await removeEvent(ev.id, { confirm, reason, ...ss?.extra(choice) });
        if (onDone) onDone();
        render();
        snackbar(n > 1 ? `Отменено ${n} ${plural(n, 'встреча', 'встречи', 'встреч')}` : 'Бронь отменена');
      },
    });
  }

  // Просьба отменить или перенести бронь — у владельца, в карточке и в уведомлениях
  const reqHead = r => (r.kind === 'move'
    ? `${icon('update', 18)}<span><b>${esc(r.byName)}</b> просит перенести бронь</span>`
    : `${icon('warn', 18)}<span><b>${esc(r.byName)}</b> просит отменить бронь</span>`);
  const slotLong = r => `${fmtDateLong(parseYmd(r.date)).toLowerCase()}, ${fmtT(r.start)} – ${fmtT(r.end)}`;
  const reqSlot = r => (r.kind === 'move' && r.date ? `<div class="req-r req-slot">Предлагает: <b>${slotLong(r)}</b></div>` : '');
  // id брони — в уведомлениях, где кнопки не внутри карточки
  function reqButtons(r, id) {
    const at = id ? ` data-id="${esc(id)}"` : '';
    const keep = `<button type="button" class="btn-text" data-keep="${r.id}">Оставить</button>`;
    if (r.kind !== 'move') return `${keep}<button type="button" class="btn-filled danger" data-approve="${r.id}"${at}>Отменить бронь</button>`;
    return `${keep}<button type="button" class="${r.date ? 'btn-text' : 'btn-filled'}" data-pick="${r.id}"${at}>${r.date ? 'Другое время' : 'Выбрать время'}</button>` +
      (r.date ? `<button type="button" class="btn-filled" data-move="${r.id}"${at}>Перенести</button>` : '');
  }
  // «Перенести» — на предложенное время, сразу; просивший узнает в Telegram
  async function acceptMove(r, btn) {
    haptic();
    setBusy(btn, true);
    try {
      const res = await api('POST', `api/cancel-requests/${r.id}`, { approve: true });
      upsertLocal(normalizeEvent(res.event));
      render();
      snackbar(`Перенесли на ${slotLong(r)} — ${r.byName} узнает в Telegram`);
      return true;
    } catch (err) {
      setBusy(btn, false);
      if (err.data?.conflict) upsertLocal(normalizeEvent(err.data.conflict));
      snackbar(err.message);
      return false;
    }
  }
  // «Выбрать время» — обычное изменение брони; после переноса просьба закроется сама
  function pickMoveTime(ev, r) {
    openEditor(r?.date && !findConflict({ id: ev.id, date: r.date, start: r.start, end: r.end })
      ? { ...ev, date: r.date, start: r.start, end: r.end } : ev);
  }

  // Попросить автора перенести чужую бронь: причина и, если хочется, свободное время, на которое перенести
  function askMove(ev) {
    const dur = ev.end - ev.start;
    let hint = null;
    const slot = el => {
      const d = $('#cdDate', el).value, t = $('#cdTime', el).value;
      if (!d && !t) return null;
      const [h, m] = t ? t.split(':').map(Number) : [NaN, NaN];
      return { date: d, start: h * 60 + m, end: h * 60 + m + dur };
    };
    confirmDialog({
      title: 'Попросить перенести бронь',
      html: `<b>${esc(ev.title) || 'Бронь'}</b>, ${fmtDateLong(parseYmd(ev.date)).toLowerCase()}, ${fmtT(ev.start)} – ${fmtT(ev.end)}.
        <br>Автор брони получит просьбу в Telegram и решит, переносить ли её. Ответ придёт вам в бота.`,
      extra: `<label class="f-label" for="cdDate">Предложить время — необязательно</label>
        <div class="cd-when"><input id="cdDate" class="f-input" type="date" min="${ymd(new Date())}" aria-label="День">
          <input id="cdTime" class="f-input" type="time" step="900" aria-label="Начало"></div>
        <div class="cd-hint" id="cdHint">Встреча займёт столько же — ${fmtDur(dur)}. Можно не указывать: время выберет автор</div>`,
      reason: '', reasonLabel: 'Причина', reasonHint: 'Например, на это время нужен зал для собеседования', reasonRequired: true,
      ok: 'Отправить',
      // время — оба поля или ни одного, свободное и ещё не прошедшее
      invalid(el) {
        hint ||= $('#cdHint', el);
        const s = slot(el);
        let msg = `Встреча займёт столько же — ${fmtDur(dur)}. Можно не указывать: время выберет автор`, bad = false;
        if (s && (!s.date || Number.isNaN(s.start))) { msg = 'Укажите и день, и время — или оставьте оба поля пустыми'; bad = true; }
        else if (s && s.end > 1440) { msg = 'Встреча не помещается до полуночи'; bad = true; }
        else if (s && started(s.date, s.start)) { msg = 'Это время уже прошло'; bad = true; }
        else if (s && s.date === ev.date && s.start === ev.start) { msg = 'Бронь и так в это время'; bad = true; }
        else if (s) {
          const c = findConflict({ id: ev.id, ...s });
          msg = c ? `В это время зал занят: ${fmtT(c.start)} – ${fmtT(c.end)}` : `Будет ${slotLong(s)}`;
          bad = !!c;
        }
        hint.textContent = msg;
        hint.classList.toggle('bad', bad);
        return bad;
      },
      async onSubmit({ reason, el }) {
        const r = await api('POST', `api/events/${encodeURIComponent(ev.id)}/move-request`, { reason, ...slot(el) });
        upsertLocal(normalizeEvent(r.event));
        render();
        snackbar(r.delivered ? 'Просьба отправлена автору' : 'Просьба сохранена — автор увидит её в карточке брони');
      },
    });
  }

  // Чужую бронь нельзя отменить — можно попросить автора, указав причину
  function askCancel(ev) {
    confirmDialog({
      title: 'Попросить отменить бронь',
      html: `<b>${esc(ev.title)}</b>, ${fmtDateLong(parseYmd(ev.date)).toLowerCase()}, ${fmtT(ev.start)} – ${fmtT(ev.end)}.
        <br>Автор брони получит просьбу в Telegram и решит, отменять ли её. Ответ придёт вам в бота.`,
      reason: '', reasonLabel: 'Причина', reasonHint: 'Например, на это время назначен звонок с клиентом', reasonRequired: true,
      ok: 'Отправить',
      async onSubmit({ reason }) {
        const r = await api('POST', `api/events/${encodeURIComponent(ev.id)}/cancel-request`, { reason });
        upsertLocal(normalizeEvent(r.event));
        render();
        snackbar(r.delivered ? 'Просьба отправлена автору' : 'Просьба сохранена — автор увидит её в карточке брони');
      },
    });
  }

  // Диалог подтверждения по центру экрана. match — что нужно ввести, чтобы кнопка стала активной;
  // reason — поле для причины; choice — варианты [{ value, label }], выбран первый. Ошибку из onSubmit показывает в самом диалоге.
  function confirmDialog(o) {
    const el = document.createElement('div');
    el.className = 'name-card confirm-card';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-labelledby', 'cdT');
    el.innerHTML = `
      <h2 id="cdT">${esc(o.title)}</h2>
      <p class="sub">${o.html || ''}</p>
      ${o.choice ? `<div class="cd-choice" role="radiogroup">${o.choice.map((c, i) =>
        `<label class="cd-opt"><input type="radio" name="cdChoice" value="${esc(c.value)}"${i ? '' : ' checked'}><span>${c.html ?? esc(c.label)}</span></label>`).join('')}</div>` : ''}
      ${o.match != null ? `<label class="f-label" for="cdMatch">${esc(o.matchLabel)}</label>
        <input id="cdMatch" class="f-input" placeholder="${esc(o.match)}" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="200">` : ''}
      ${o.extra || ''}
      ${o.reason !== undefined ? `<label class="f-label" for="cdReason">${esc(o.reasonLabel)}</label>
        <textarea id="cdReason" class="f-input f-reason" rows="3" maxlength="500" placeholder="${esc(o.reasonHint || '')}">${esc(o.reason)}</textarea>` : ''}
      <div class="auth-err" role="alert" hidden></div>
      <div class="name-actions">
        <button type="button" class="btn-text" data-act="cancel">${esc(o.cancel || 'Отмена')}</button>
        <button type="button" class="btn-filled${o.danger ? ' danger' : ''}" data-act="ok">${esc(o.ok)}</button>
      </div>`;
    const L = pushLayer(el, { scrim: true });
    L.wrap.classList.add('center');
    const m = $('#cdMatch', el), r = $('#cdReason', el), err = $('.auth-err', el), btn = $('[data-act=ok]', el);
    const norm = s => String(s).trim().replace(/\s+/g, ' ').replace(/^@/, '').toLowerCase();
    const sync = () => {
      const bad = !!o.invalid?.(el);
      btn.disabled = bad || !!(m && norm(m.value) !== norm(o.match)) || !!(o.reasonRequired && !r.value.trim());
    };
    let busy = false;
    async function submit() {
      sync();
      if (btn.disabled || busy) return;
      busy = true;
      setBusy(btn, true);
      try {
        await o.onSubmit({
          confirm: m ? m.value.trim() : undefined, reason: r ? r.value.trim() : undefined,
          choice: $('[name=cdChoice]:checked', el)?.value, el,
        });
        closeLayer(L);
      } catch (e) { err.textContent = e.message; err.hidden = false; busy = false; setBusy(btn, false); sync(); }
    }
    o.init?.(el);
    el.addEventListener('input', sync);
    el.addEventListener('click', e => {
      const a = e.target.closest('[data-act]')?.dataset.act;
      if (a === 'cancel') closeLayer(L);
      else if (a === 'ok') submit();
    });
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter' && (e.target === m || e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); }
    });
    sync();
    setTimeout(() => (m || r || $('[name=cdChoice]:checked', el) || btn).focus(), 60);
    return L;
  }

  // ============ Google Meet ============
  // Ссылку на созвон брони выдаёт сервер — только участнику и только с 15 минут до начала; ваш Google-адрес он добавляет
  // во встречу, и Meet пускает без ожидания. Открываем по нажатию: из Telegram — во внешнем браузере или приложении Meet
  function openExternal(url) {
    if (inTg && tg.openLink) { try { tg.openLink(url); return; } catch { /* старый клиент */ } }
    // без 'noopener' в параметрах: с ним window.open всегда возвращает null — и ссылка открывалась ещё и здесь
    const w = window.open(url, '_blank');
    if (w) { try { w.opener = null; } catch { /* чужое окно */ } } else location.href = url;
  }
  async function joinMeet(ev, extra) {
    let r;
    try { r = await api('POST', `api/events/${encodeURIComponent(ev.id)}/meet`, extra || {}); } catch (e) {
      if (e.data?.needEmail) meetEmailDialog(ev);
      else snackbar(e.message);
      return;
    }
    meetReady(r);
  }
  // нет адреса в профиле: спрашиваем один раз (запомнится), можно и без него — тогда в Meet попросить впустить
  function meetEmailDialog(ev) {
    const L = confirmDialog({
      title: 'Ваш адрес Google',
      html: 'С ним Google Meet пустит вас на встречу без ожидания. Запомним его в профиле — больше спрашивать не будем.',
      extra: `<label class="f-label" for="gmEmail">Адрес Google-аккаунта</label>
        <input id="gmEmail" class="f-input" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false"
          placeholder="name@gmail.com" maxlength="200" value="${esc(state.me.googleEmail || '')}">
        <button type="button" class="btn-text gm-guest" data-guest>Без Google-аккаунта — попрошу впустить</button>`,
      ok: 'Подключиться',
      invalid: el => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test($('#gmEmail', el).value.trim()),
      init: el => {
        setTimeout(() => $('#gmEmail', el).focus(), 80);
        $('[data-guest]', el).addEventListener('click', () => { closeLayer(L); joinMeet(ev, { guest: true }); });
      },
      onSubmit: async ({ el }) => {
        const r = await api('POST', `api/events/${encodeURIComponent(ev.id)}/meet`, { email: $('#gmEmail', el).value.trim() });
        state.me.googleEmail = r.email;
        setTimeout(() => meetReady(r), 0);
      },
    });
  }
  function meetReady(r) {
    const tail = r.host ? ' Вы организатор: в Meet можете впускать тех, кто просит.' : '';
    confirmDialog({
      title: 'Созвон готов',
      html: (r.email
        ? `Войдите в Google как <b>${esc(r.email)}</b> — Meet пустит сразу. С другим аккаунтом придётся просить, чтобы впустили.`
        : 'Вы без Google-адреса: в Meet нажмите «Попросить разрешения» — организатор впустит.') + tail,
      ok: 'Открыть Google Meet',
      cancel: 'Закрыть',
      onSubmit: () => openExternal(r.url),
    });
  }

  // «Напомнить»: список участников с галочками. Отказавшиеся — без галочки (можно поставить: вдруг передумали),
  // кто уже пришёл — снимает автор; без Telegram — не выбрать. Себя в списке нет
  function nudgeDialog(ev) {
    const st = s => (s === 'declined' || s === 'pending' ? s : 'accepted');
    const list = ev.participants.filter(p => Number(p.tg) !== state.me.id);
    const going = ev.start <= nowMin();
    confirmDialog({
      title: 'Напомнить о встрече',
      html: going ? 'Бот напишет отмеченным в Telegram, что их ждут. Снимите галочки с тех, кто уже пришёл.'
        : 'Бот напишет отмеченным в Telegram, что встреча скоро начнётся.',
      extra: `<ul class="pp-list nudge-list">${list.map(p => `<li><label class="nudge-row${p.tg ? '' : ' off'}">
          <input type="checkbox" class="nudge-chk" value="${p.id}"${p.tg && st(p.status) !== 'declined' ? ' checked' : ''}${p.tg ? '' : ' disabled'}>
          ${avatar(p, 28)}<div style="min-width:0;flex:1"><div class="pp-n">${esc(personLabel(p))}</div>
          ${p.tg ? '' : '<div class="pp-e">Нет в Telegram</div>'}</div>${p.tg ? ppStatus(st(p.status)) : ''}</label></li>`).join('')}</ul>`,
      ok: 'Напомнить',
      invalid: d => !$('.nudge-chk:checked', d),
      async onSubmit({ el: d }) {
        const people = [...d.querySelectorAll('.nudge-chk:checked')].map(x => Number(x.value));
        const r = await api('POST', `api/events/${encodeURIComponent(ev.id)}/nudge`, { people });
        const again = r.skipped.filter(x => x.why === 'уже напомнили');
        if (!r.sent.length && again.length) throw new Error('Им уже напомнили — повторно можно через 5 минут');
        haptic();
        snackbar(`Напомнили: ${r.sent.length}` + (again.length ? `. ${again.map(x => x.name).join(', ')} — уже напомнили недавно` : ''));
      },
    });
  }

  // ============ Описание с оформлением ============
  // Как в Telegram: абзац, заголовки, цитата, блок кода, разделитель; жирный, курсив, подчёркнутый, зачёркнутый, скрытый,
  // выделенный, моноширинный; списки и чеклист; ссылка. Хранится Rich HTML Telegram — его чистит richtext.js (и здесь,
  // и на сервере). В редакторе пункт чеклиста — ul[data-check] > li[data-checked="1|0"], в сохранённом — <input type=checkbox>.
  const RT = window.RichText;
  const rtClean = html => (RT ? RT.sanitize(html).html || '' : '');
  const rtFrag = html => { const t = document.createElement('template'); t.innerHTML = html; return t; };
  function rtToEditor(html) {
    const t = rtFrag(rtClean(html));
    $$('li > input[type=checkbox]', t.content).forEach(b => {
      const li = b.parentElement;
      li.dataset.checked = b.hasAttribute('checked') ? '1' : '0';
      li.parentElement.dataset.check = '';
      b.remove();
    });
    return t.innerHTML;
  }
  // показ в карточке: ссылки — в новой вкладке, галочки — только для чтения
  function rtView(html) {
    const t = rtFrag(rtClean(html));
    $$('a', t.content).forEach(a => { a.target = '_blank'; a.rel = 'noopener noreferrer'; });
    $$('input', t.content).forEach(b => { b.disabled = true; b.tabIndex = -1; });
    return t.innerHTML;
  }
  // скрытый текст открывается нажатием
  document.addEventListener('click', e => {
    const s = e.target.closest('.rt-view tg-spoiler');
    if (s) s.classList.add('shown');
  });

  const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';
  const RT_BLOCKS = [
    { value: 'h1', label: 'Заголовок 1', icon: 'h1', hint: MOD + 'Alt+1' },
    { value: 'h2', label: 'Заголовок 2', icon: 'h2', hint: MOD + 'Alt+2' },
    { value: 'h3', label: 'Заголовок 3', icon: 'h3', hint: MOD + 'Alt+3' },
    { value: 'p', label: 'Текст', icon: 'title', hint: MOD + 'Alt+0' },
    { value: 'blockquote', label: 'Цитата', icon: 'quote', hint: MOD + 'Shift+.' },
    { value: 'pre', label: 'Блок кода', icon: 'code' },
    { value: 'hr', label: 'Разделитель', icon: 'hr' },
  ];
  const RT_MARKS = [
    { value: 'bold', label: 'Жирный', icon: 'bold', hint: MOD + 'B' },
    { value: 'italic', label: 'Курсив', icon: 'italic', hint: MOD + 'I' },
    { value: 'underline', label: 'Подчёркнутый', icon: 'underline', hint: MOD + 'U' },
    { value: 'strikeThrough', label: 'Зачёркнутый', icon: 'strike', hint: MOD + 'Shift+X' },
    { value: 'tg-spoiler', label: 'Скрытый', icon: 'visibility_off', hint: MOD + 'Shift+P' },
    { value: 'mark', label: 'Выделенный', icon: 'marker' },
    { value: 'code', label: 'Моноширинный', icon: 'code', hint: MOD + 'Shift+M' },
    { value: 'clear', label: 'Убрать оформление', icon: 'format_clear', hint: MOD + 'Shift+N' },
  ];
  const RT_LISTS = [
    { value: 'ol', label: 'Нумерованный список', icon: 'list_number', hint: MOD + 'Shift+7' },
    { value: 'ul', label: 'Маркированный список', icon: 'list_bullet', hint: MOD + 'Shift+8' },
    { value: 'check', label: 'Чеклист', icon: 'checklist', hint: MOD + 'Shift+9' },
  ];
  const RT_KEYS = {
    'b': 'bold', 'i': 'italic', 'u': 'underline', 'S-x': 'strikeThrough', 'S-p': 'tg-spoiler', 'S-m': 'code', 'S-n': 'clear',
    'k': 'link', 'S-.': 'blockquote', 'S->': 'blockquote', 'S-7': 'ol', 'S-8': 'ul', 'S-9': 'check',
    'A-1': 'h1', 'A-2': 'h2', 'A-3': 'h3', 'A-0': 'p', 'z': 'undo', 'y': 'redo', 'S-z': 'redo',
  };

  // box — куда вставить; html — сохранённое описание (или текст старого описания — text)
  function richEditor(box, { html = '', text = '', placeholder = '' } = {}) {
    box.innerHTML = `<div class="rt">
      <div class="rt-bar" role="toolbar" aria-label="Оформление описания">
        <button type="button" class="icon-btn sm" data-rt="undo" title="Отменить (${MOD}Z)" aria-label="Отменить">${icon('undo', 20)}</button>
        <button type="button" class="icon-btn sm" data-rt="redo" title="Повторить (${MOD}Y)" aria-label="Повторить">${icon('redo', 20)}</button>
        <span class="rt-sep"></span>
        <button type="button" class="icon-btn sm" data-rt-menu="block" title="Абзац, заголовок, цитата, код" aria-label="Вид абзаца" aria-haspopup="true">${icon('text_fields', 20)}</button>
        <button type="button" class="icon-btn sm" data-rt-menu="mark" title="Оформление текста" aria-label="Оформление текста" aria-haspopup="true">${icon('bold', 20)}</button>
        <button type="button" class="icon-btn sm" data-rt-menu="list" title="Списки" aria-label="Списки" aria-haspopup="true">${icon('list_bullet', 20)}</button>
        <button type="button" class="icon-btn sm" data-rt="link" title="Ссылка (${MOD}K)" aria-label="Ссылка">${icon('link', 20)}</button>
      </div>
      <div class="rt-area f-desc rt-view" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Описание"
        data-placeholder="${esc(placeholder)}" spellcheck="true"></div>
    </div>`;
    const area = $('.rt-area', box), bar = $('.rt-bar', box);
    area.innerHTML = html ? rtToEditor(html) : RT && text ? rtToEditor(RT.fromText(text)) : '';
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); document.execCommand('styleWithCSS', false, false); } catch { /* старый браузер */ }

    // Chrome кладёт список, созданный в абзаце, внутрь <p> — выносим блоки из абзацев, курсор оставляем на месте
    const BLOCK = /^(P|DIV|H[1-6]|UL|OL|BLOCKQUOTE|PRE|HR)$/;
    function liftBlocks() {
      const bad = $$('p', area).filter(p => [...p.children].some(c => BLOCK.test(c.nodeName)));
      if (!bad.length) return;
      const s = getSelection(), r = s.rangeCount ? s.getRangeAt(0) : null;
      const caret = r && inArea(r.startContainer) ? [r.startContainer, r.startOffset] : null;
      for (const p of bad.reverse()) {
        let run = null;
        for (const c of [...p.childNodes]) {
          if (c.nodeType === 1 && BLOCK.test(c.nodeName)) { p.before(c); run = null; } else {
            if (!run) { run = document.createElement('p'); p.before(run); }
            run.append(c);
          }
        }
        p.remove();
      }
      $$('p', area).forEach(p => { if (!p.textContent && !p.querySelector('br') && !p.contains(caret?.[0])) p.remove(); });
      if (caret && caret[0].isConnected) { const nr = document.createRange(); nr.setStart(...caret); s.removeAllRanges(); s.addRange(nr); }
    }
    const sync = () => {
      liftBlocks();
      area.classList.toggle('rt-empty', !area.textContent.trim() && !$('hr, li', area));
      // новый пункт чеклиста (Enter) — без галочки; пункты без отметки — тоже
      $$('ul[data-check] > li', area).forEach(li => { if (li.dataset.checked !== '1' && li.dataset.checked !== '0') li.dataset.checked = '0'; });
    };
    const inArea = n => n && area.contains(n.nodeType === 1 ? n : n.parentNode);
    const range = () => {
      const s = getSelection();
      return s.rangeCount && inArea(s.anchorNode) ? s.getRangeAt(0) : null;
    };
    const up = (node, test) => {
      for (let n = node && (node.nodeType === 1 ? node : node.parentNode); n && n !== area; n = n.parentNode) if (test(n)) return n;
      return null;
    };
    const tagUp = (node, tags) => up(node, n => tags.includes(n.nodeName.toLowerCase()));
    const unwrap = el => { el.replaceWith(...el.childNodes); };
    const exec = (cmd, arg) => { area.focus(); document.execCommand(cmd, false, arg); sync(); };

    // скрытый, выделенный, моноширинный: внутри — снять, иначе обернуть выделение
    function toggleWrap(tag) {
      const r = range();
      if (!r) return;
      const inside = tagUp(r.startContainer, [tag]) || tagUp(r.endContainer, [tag]);
      if (inside) { unwrap(inside); sync(); return; }
      if (r.collapsed) return;
      const tmp = document.createElement('div');
      tmp.appendChild(r.cloneContents());
      $$(tag, tmp).forEach(unwrap);
      exec('insertHTML', `<${tag}>${tmp.innerHTML}</${tag}>`);
    }
    function mark(v) {
      if (v === 'clear') {
        const r = range();
        if (r) for (const t of ['mark', 'code', 'tg-spoiler']) { const e = tagUp(r.startContainer, [t]); if (e) unwrap(e); }
        exec('removeFormat');
        exec('unlink');
      } else if (['tg-spoiler', 'mark', 'code'].includes(v)) toggleWrap(v);
      else exec(v);
    }
    function block(v) {
      if (v === 'hr') return exec('insertHorizontalRule');
      const r = range();
      const cur = r && tagUp(r.startContainer, ['h1', 'h2', 'h3', 'blockquote', 'pre']);
      exec('formatBlock', `<${cur && cur.nodeName.toLowerCase() === v ? 'p' : v}>`);
    }
    function list(v) {
      const r = range();
      const ul = r && tagUp(r.startContainer, ['ul', 'ol']);
      const kind = !ul ? null : ul.nodeName === 'OL' ? 'ol' : 'dataCheck' in ul.dataset ? 'check' : 'ul';
      if (kind === v) return exec(v === 'ol' ? 'insertOrderedList' : 'insertUnorderedList'); // повторно — убрать список
      if (v === 'check' && kind === 'ul') { ul.dataset.check = ''; return sync(); }
      if (v === 'ul' && kind === 'check') { delete ul.dataset.check; $$(':scope > li', ul).forEach(li => delete li.dataset.checked); return sync(); }
      // Chrome сливает новый список с соседним того же тега — чеклист с обычным списком; разводим их обратно
      const kindOf = l => l.nodeName === 'OL' ? 'ol' : 'dataCheck' in l.dataset ? 'check' : 'ul';
      const old = $$('li', area);
      old.forEach(li => { li.dataset.was = kindOf(li.parentNode); });
      exec(v === 'ol' ? 'insertOrderedList' : 'insertUnorderedList');
      const r2 = range(), cur = r2 && tagUp(r2.startContainer, ['ul', 'ol']);
      if (cur) {
        const caret = [r2.startContainer, r2.startOffset];
        const runs = [];
        for (const li of [...cur.children]) {
          const k = li.dataset.was || v;
          if (!runs.length || runs.at(-1).k !== k) runs.push({ k, items: [] });
          runs.at(-1).items.push(li);
        }
        runs.forEach((run, i) => {
          const l = i === 0 ? cur : document.createElement(cur.nodeName);
          if (i) runs[i - 1].list.after(l);
          run.list = l;
          if (run.k === 'check') l.dataset.check = ''; else { delete l.dataset.check; run.items.forEach(li => delete li.dataset.checked); }
          if (i) l.append(...run.items);
        });
        if (caret[0].isConnected) { const s = getSelection(), nr = document.createRange(); nr.setStart(...caret); s.removeAllRanges(); s.addRange(nr); }
      }
      $$('li[data-was]', area).forEach(li => delete li.dataset.was);
      old.forEach(li => delete li.dataset.was);
      sync();
    }
    function link() {
      const r = range();
      if (!r) { area.focus(); return; }
      const saved = r.cloneRange();
      const a = tagUp(r.startContainer, ['a']);
      const selText = a ? a.textContent : r.toString();
      confirmDialog({
        title: a ? 'Изменить ссылку' : 'Ссылка', ok: 'Сохранить',
        extra: `<label class="f-label" for="rtLinkText">Текст</label>
          <input id="rtLinkText" class="f-input" maxlength="300" autocomplete="off" value="${esc(selText)}">
          <label class="f-label" for="rtLinkUrl">Адрес</label>
          <input id="rtLinkUrl" class="f-input" maxlength="2000" autocomplete="off" inputmode="url" placeholder="https://" value="${esc(a ? a.getAttribute('href') : '')}">`,
        invalid: d => { const u = $('#rtLinkUrl', d).value.trim(); return !!u && !normUrl(u); },
        init: d => setTimeout(() => $(selText ? '#rtLinkUrl' : '#rtLinkText', d).focus(), 80),
        onSubmit: ({ el: d }) => {
          const url = normUrl($('#rtLinkUrl', d).value), label = $('#rtLinkText', d).value.trim();
          area.focus();
          const s = getSelection();
          s.removeAllRanges();
          if (a) { const ar = document.createRange(); ar.selectNodeContents(a); s.addRange(ar); } else s.addRange(saved);
          if (!url) { if (a) exec('unlink'); return; }
          const same = label === (a ? a.textContent : saved.toString());
          if (same && !s.isCollapsed) exec('createLink', url);
          else exec('insertHTML', `<a href="${esc(url)}">${esc(label || url)}</a>&nbsp;`);
        },
      });
    }
    // в меню отмечено, что уже стоит у выделения
    function marksOn() {
      const r = range(), on = new Set();
      if (!r) return on;
      for (const c of ['bold', 'italic', 'underline', 'strikeThrough']) { try { if (document.queryCommandState(c)) on.add(c); } catch { /* */ } }
      for (const t of ['tg-spoiler', 'mark', 'code']) if (tagUp(r.startContainer, [t])) on.add(t);
      return on;
    }
    function blockOn() {
      const r = range();
      const b = r && tagUp(r.startContainer, ['h1', 'h2', 'h3', 'blockquote', 'pre']);
      return b ? b.nodeName.toLowerCase() : 'p';
    }
    function listOn() {
      const r = range(), ul = r && tagUp(r.startContainer, ['ul', 'ol']);
      return !ul ? '' : ul.nodeName === 'OL' ? 'ol' : 'dataCheck' in ul.dataset ? 'check' : 'ul';
    }
    const run = v => {
      if (v === 'undo' || v === 'redo') return exec(v);
      if (v === 'link') return link();
      if (RT_LISTS.some(x => x.value === v)) return list(v);
      if (RT_BLOCKS.some(x => x.value === v)) return block(v);
      return mark(v);
    };

    bar.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); }); // выделение в тексте не теряем
    bar.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      haptic();
      if (b.dataset.rt) return run(b.dataset.rt);
      const kind = b.dataset.rtMenu;
      if (!range()) { area.focus(); placeCaretEnd(); }
      const items = kind === 'block' ? RT_BLOCKS : kind === 'mark' ? RT_MARKS : RT_LISTS;
      const on = kind === 'mark' ? marksOn() : new Set([kind === 'block' ? blockOn() : listOn()]);
      openMenu(b, items.map(it => ({ ...it, on: on.has(it.value) })), run, { className: 'menu-ic' });
    });
    function placeCaretEnd() {
      const r = document.createRange();
      r.selectNodeContents(area);
      r.collapse(false);
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
    }
    area.addEventListener('keydown', e => {
      // Enter в пустом пункте списка, цитате или коде — выйти из них в обычный абзац
      if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.isComposing) {
        const r = range(), el = r && r.collapsed && tagUp(r.startContainer, ['li', 'blockquote', 'pre']);
        if (el && !el.textContent.trim() && !$('li, hr', el)) {
          e.preventDefault();
          if (el.nodeName !== 'LI') return exec('formatBlock', '<p>');
          return exec(el.parentNode.nodeName === 'OL' ? 'insertOrderedList' : 'insertUnorderedList');
        }
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || e.isComposing) return;
      const k = (e.altKey ? 'A-' : '') + (e.shiftKey ? 'S-' : '') + (e.code.startsWith('Digit') ? e.code.slice(5) : e.code === 'Period' ? '.' : e.key.toLowerCase());
      const v = RT_KEYS[k];
      if (!v) return;
      e.preventDefault();
      run(v);
    });
    // галочка чеклиста — нажатием слева от пункта
    area.addEventListener('mousedown', e => {
      const li = e.target.closest('ul[data-check] > li');
      if (!li || e.target !== li) return;
      const x = e.clientX - li.getBoundingClientRect().left;
      if (x > 28) return; // галочка — в отступе слева от текста пункта
      e.preventDefault();
      li.dataset.checked = li.dataset.checked === '1' ? '0' : '1';
      area.dispatchEvent(new Event('input', { bubbles: true }));
    });
    // вставка: оформление из Telegram, Google Docs и т. п. — только разрешённое
    area.addEventListener('paste', e => {
      const cd = e.clipboardData;
      if (!cd) return;
      const h = cd.getData('text/html'), t = cd.getData('text/plain');
      e.preventDefault();
      if (h && RT) exec('insertHTML', rtToEditor(h));
      else exec('insertText', t);
    });
    area.addEventListener('drop', e => e.preventDefault()); // перетаскивание картинок и файлов — не сюда
    area.addEventListener('input', sync);
    sync();
    const value = () => {
      const r = RT ? RT.sanitize(area.innerHTML) : { html: '', text: area.innerText };
      return r.error ? { error: r.error } : { html: r.html, text: (r.text || '').trim() };
    };
    return { area, value, get html() { return value().html || ''; } };
  }

  // ============ Редактор брони ============
  function makeGhost(col) {
    const g = document.createElement('div');
    g.className = 'ghost';
    col.appendChild(g);
    return g;
  }
  function paintGhost(g, start, end, title) {
    const H = hourPx();
    g.style.top = start / 60 * H + 'px';
    g.style.height = Math.max((end - start) / 60 * H - 2, 14) + 'px';
    g.innerHTML = `<div class="ev-title">${esc(title) || '(Без названия)'}</div><div class="ev-time">${fmtT(start)} – ${fmtT(end)}</div>`;
  }

  function openCreate() {
    openEditor(defaultDraft(state.cursor));
  }

  // Выпадающие подсказки под полем ввода: стрелки, Enter/Tab — выбрать, Esc — закрыть
  // onFocus — список целиком открывается при фокусе (как выпадающий), autoSelect — Enter берёт первую подсказку
  function suggester(input, list, { items, render, pick, onFocus = false, limit = 6, autoSelect = true }) {
    let cur = [], idx = -1;
    const hide = () => { list.hidden = true; cur = []; idx = -1; };
    const paint = () => $$('li', list).forEach((li, i) => li.classList.toggle('active', i === idx));
    function show(all) {
      const s = all === true ? '' : input.value.trim().toLowerCase();
      if (!s && !onFocus) { hide(); return; }
      cur = items(s).slice(0, limit);
      if (!cur.length) { hide(); return; }
      idx = s && autoSelect ? 0 : -1;
      list.innerHTML = cur.map((x, i) => `<li role="option" data-si="${i}">${render(x)}</li>`).join('');
      paint();
      list.hidden = false;
    }
    list.addEventListener('mousedown', e => e.preventDefault());
    list.addEventListener('click', e => {
      const li = e.target.closest('[data-si]');
      if (li) { const x = cur[+li.dataset.si]; hide(); pick(x); }
    });
    input.addEventListener('input', show);
    if (onFocus) input.addEventListener('focus', () => show(true));
    input.addEventListener('blur', hide);
    return {
      // кнопка-стрелка: открыть весь список или закрыть
      toggle() {
        if (!list.hidden) { hide(); return; }
        input.focus();
        show(true);
      },
      // true — клавишу обработали подсказки
      key(e) {
        if (list.hidden) return false;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          idx = (idx + (e.key === 'ArrowDown' ? 1 : -1) + cur.length) % cur.length;
          paint();
          return true;
        }
        if (e.key === 'Escape') { e.stopPropagation(); hide(); return true; }
        if ((e.key === 'Enter' || e.key === 'Tab') && idx >= 0) {
          e.preventDefault();
          e.stopPropagation();
          const x = cur[idx];
          hide();
          pick(x);
          return true;
        }
        return false;
      },
    };
  }
  const personItem = p => {
    const sub = [p.name && p.email && esc(p.email), p.name && p.email && p.team && esc(p.team),
      p.in_group && !p.tg && 'из группы, ещё не заходил'].filter(Boolean).join(' · ');
    return `${avatar(p, 28)}<div><div class="pp-n">${esc(personLabel(p))}</div>${sub ? `<div class="pp-e">${sub}</div>` : ''}</div>`;
  };

  function openEditor(src, ghost) {
    const isNew = !src.id;
    const self = me();
    const f = {
      id: src.id || null,
      title: src.title || '',
      date: src.date, start: src.start, end: src.end,
      description: src.description || '',
      descriptionHtml: src.descriptionHtml || '',
      links: [...(src.links || [])],
      participants: (src.participants || (isNew && self ? [self] : [])).map(p => ({ ...p })),
      // кто был в брони, когда форму открыли: сервер уберёт только тех из них, кого здесь удалили, — а добавленных
      // тем временем (вступили в команду) или не попавших в эту встречу серии не тронет
      seen: isNew ? undefined : (src.participants || []).map(p => p.id).filter(Number.isInteger),
      author: src.author ? { ...src.author } : (isNew && self ? self : null),
      teams: (src.teams || (src.teamId ? [{ id: src.teamId, name: src.team }] : [])).map(t => ({ id: t.id, name: t.name })),
      color: src.color || DEFAULT_COLOR,
      room: src.room !== undefined ? src.room : newRoom(), // null — онлайн
      every: 0, days: [], until: '', untilSet: false, // повтор — только у новой брони; every 0 — не повторять
    };
    // Google Meet: у новой онлайн-брони — включён (если администратор подключил Google), у брони в зале — выключен;
    // пока галочку не трогали, она следует за выбором «Где»
    let meetTouched = src.meet !== undefined;
    f.meet = meetTouched ? !!src.meet : !!state.googleMeet && f.room === null;
    // закрытый созвон по умолчанию; напомнить не подключившимся — по умолчанию да
    f.meetOpen = !!src.meetOpen;
    f.meetNudge = src.meetNudge !== undefined ? !!src.meetNudge : true;
    let pickedDate = f.date; // дата, выбранная в форме, — от неё ищем первую встречу серии

    const el = document.createElement('div');
    el.className = 'dlg';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', isNew ? 'Новая бронь' : 'Изменение брони');
    el.innerHTML = `
      <div class="dlg-bar">
        <button type="button" class="icon-btn" data-act="cancel" aria-label="Закрыть" title="Закрыть">${icon('close')}</button>
        <div class="dlg-bar-title">${isNew ? 'Новая бронь' : 'Изменить бронь'}</div>
        ${isNew ? '' : `<button type="button" class="icon-btn dlg-del hide-d" data-act="delete" aria-label="Отменить бронь" title="Отменить бронь">${icon('delete', 20)}</button>`}
        <button type="button" class="btn-filled hide-d" data-act="save">Сохранить</button>
      </div>
      <div class="dlg-body">
        <div class="f-row"><span></span><input class="f-title" type="text" placeholder="Тема встречи" maxlength="200" autocomplete="off" enterkeyhint="done" aria-label="Тема встречи"></div>
        <div class="f-row"><span class="f-where-ic"></span><div class="f-field">
          <div class="f-label" id="fWhereL">Где</div>
          <button type="button" class="f-input f-select f-where" data-pick="where" aria-haspopup="listbox" aria-labelledby="fWhereL fWhereT">
            <span class="f-select-t" id="fWhereT"></span>${icon('caret', 20)}</button>
          <div class="f-hint f-where-note" hidden></div>
          <label class="cd-sw f-meet" hidden><span>Google Meet<small>Встреча Google создастся сама. Подключиться смогут только участники брони — кнопкой «Подключиться»</small></span>
            <input type="checkbox" class="switch" data-meet aria-label="Созвон Google Meet"></label>
          <label class="cd-sw f-meet-opt" hidden><span>Открытый созвон<small>По ссылке войдёт любой, без разрешения организатора — созвон пройдёт и без вас. Закрытый: сразу входят участники брони и аккаунты компании, остальных нужно впустить</small></span>
            <input type="checkbox" class="switch" data-meet-open aria-label="Открытый созвон"></label>
          <label class="cd-sw f-meet-opt" hidden><span>Напомнить подключиться<small>Через 3 минуты после начала бот напомнит в личке тем участникам, кто ещё не нажал «Подключиться»</small></span>
            <input type="checkbox" class="switch" data-meet-nudge aria-label="Напомнить подключиться"></label></div></div>
        <div class="f-row">${icon('time')}<div class="f-when">
          <button type="button" class="f-chip f-date" data-pick="date" aria-label="Дата"></button>
          <div class="f-times">
            <input class="f-chip f-time" data-pick="start" aria-label="Начало" autocomplete="off" inputmode="numeric">
            <span>–</span>
            <input class="f-chip f-time" data-pick="end" aria-label="Окончание" autocomplete="off" inputmode="numeric">
            <span class="f-dur"></span>
            <button type="button" class="btn-text sm f-now" title="Начать сейчас — сегодня, с текущего времени">Сейчас</button>
          </div></div></div>
        ${isNew ? `<div class="f-row">${icon('repeat')}<div class="f-field">
          <div class="f-when"><button type="button" class="f-chip f-rule" data-pick="rule" aria-label="Повтор"></button>
            <span class="f-every-w" hidden><input class="f-chip f-every" type="number" min="1" max="${EVERY_MAX}" step="1" inputmode="numeric" aria-label="Раз в сколько недель"><span class="f-every-u"></span></span>
            <span class="f-until-w" hidden><span>до</span><button type="button" class="f-chip f-until" data-pick="until" aria-label="Повторять до"></button></span></div>
          <div class="f-days" role="group" aria-label="Дни недели" hidden>${WD_SHORT.map((w, i) =>
            `<button type="button" class="f-day" data-day="${i + 1}" aria-label="${WD_LONG[i]}">${w}</button>`).join('')}</div>
          <div class="f-hint f-rep-note" hidden></div></div></div>`
          : src.series ? `<div class="f-row">${icon('repeat')}<div class="f-field"><div class="f-static">${repeatText(src.series)}</div></div></div>` : ''}
        <div class="f-error" role="alert" hidden></div>
        <div class="f-row">${icon('person')}<div class="f-field">
          <label class="f-label" for="fAuthor">Автор</label>
          <div class="f-person"><span class="f-person-av"></span><input id="fAuthor" class="f-input a-input" type="text" placeholder="Кто проводит встречу" autocomplete="off" maxlength="200"></div>
          <ul class="sugg a-sugg" role="listbox" hidden></ul>
        </div></div>
        <div class="f-row">${icon('team')}<div class="f-field">
          <label class="f-label" for="fTeam">Команды</label>
          <div class="t-chips" hidden></div>
          <div class="f-combo"><input id="fTeam" class="f-input t-input" type="text" placeholder="Выберите команду" autocomplete="off" maxlength="80">
            <button class="f-combo-btn t-btn" type="button" tabindex="-1" aria-label="Список команд">${icon('caret', 20)}</button></div>
          <ul class="sugg t-sugg" role="listbox" hidden></ul>
        </div></div>
        <div class="f-row">${icon('people')}<div class="f-field">
          <div class="f-label">Участники<span class="p-count"></span></div>
          <div class="chips-input"><input class="p-input" type="text" placeholder="Добавьте участников" autocomplete="off" enterkeyhint="enter" aria-label="Участники"></div>
          <ul class="sugg p-sugg" role="listbox" hidden></ul>
          <div class="f-hint">Имя или email. Enter или запятая — добавить</div>
        </div></div>
        <div class="f-row">${icon('link')}<div class="f-field">
          <div class="links-edit"></div>
        </div></div>
        <div class="f-row">${icon('notes')}<div class="f-desc-box"></div></div>
        <div class="f-row">${icon('palette')}<div class="colors" role="radiogroup" aria-label="Цвет"></div></div>
      </div>
      <div class="dlg-foot hide-m">
        ${isNew ? '' : '<button type="button" class="btn-text danger" data-act="delete">Отменить бронь</button><span class="spacer"></span>'}
        <button type="button" class="btn-text" data-act="cancel">Отмена</button>
        <button type="button" class="btn-filled" data-act="save">Сохранить</button>
      </div>`;

    const L = pushLayer(el, { scrim: true, onClose: () => ghost && ghost.remove() });
    const q = s => $(s, el);
    const titleIn = q('.f-title'), dateBtn = q('[data-pick=date]');
    const startIn = q('[data-pick=start]'), endIn = q('[data-pick=end]'), durEl = q('.f-dur');
    const errEl = q('.f-error'), chipsBox = q('.chips-input'), pIn = q('.p-input'), sugg = q('.p-sugg');
    const aIn = q('.a-input'), aAv = q('.f-person-av'), tIn = q('.t-input');
    const linksBox = q('.links-edit'), colorsBox = q('.colors');
    const descEd = richEditor(q('.f-desc-box'), { html: f.descriptionHtml, text: f.description, placeholder: 'Добавьте описание' });
    titleIn.value = f.title;

    // --- дата и время ---
    function showErr(msg) {
      errEl._key = '';
      errEl.innerHTML = `${icon('warn', 18)}<div>${esc(msg)}</div>`;
      errEl.hidden = false;
    }
    function checkConflict() {
      const c = findConflict(f);
      if (!c) { errEl.hidden = true; errEl._key = ''; return null; }
      // не перерисовываем тот же текст — иначе теряется клик по кнопке внутри
      // занятое время можно ждать, пока оно не наступило
      const canWatch = !!state.me && !started(f.date, f.start);
      const w = canWatch && state.watches.find(x => x.room?.id === f.room.id && x.date === f.date && x.start === f.start && x.end === f.end);
      const key = `${c.id}|${f.date}|${f.start}|${f.end}|${w ? w.id : canWatch}`;
      if (errEl._key === key && !errEl.hidden) return c;
      errEl._key = key;
      const slot = findFreeSlot(f.date, f.end - f.start, f.start, f.id, f.room);
      errEl._slot = slot;
      errEl.innerHTML = `${icon('warn', 18)}<div>${esc(f.room.name)} уже занят: ${c.hidden ? '' : `<b>${esc(c.title) || '(Без названия)'}</b>, `}${fmtT(c.start)} – ${fmtT(c.end)}${c.hidden && c.author ? ` (${esc(personLabel(c.author))})` : ''}.
        ${slot ? `<button type="button" class="btn-link" data-act="use-slot">Ближайшее свободное время: ${fmtT(slot.start)} – ${fmtT(slot.end)}</button>` : 'В этот день подходящего свободного окна нет.'}
        <button type="button" class="btn-link" data-act="find-slot">Найти время в другие дни</button>
        ${w ? `<div class="f-watch">${icon('bell', 16)}Сообщим, когда ${fmtT(w.start)} – ${fmtT(w.end)} освободится</div>`
          : canWatch ? `<button type="button" class="btn-link" data-act="watch-slot">Сообщить, если это время освободится</button>` : ''}</div>`;
      errEl.hidden = false;
      return c;
    }
    function syncGhost() {
      if (!ghost) return;
      const same = ghost.parentElement && ghost.parentElement.dataset.date === f.date;
      ghost.hidden = !same;
      if (same) paintGhost(ghost, f.start, f.end, titleIn.value.trim());
    }
    function syncWhen() {
      dateBtn.textContent = fmtDateLong(parseYmd(f.date));
      startIn.value = fmtT(f.start);
      endIn.value = f.end === 1440 ? '24:00' : fmtT(f.end);
      durEl.textContent = fmtDur(f.end - f.start);
      checkConflict();
      syncGhost();
      syncRepeat();
    }

    // --- повтор ---
    const ruleBtn = q('[data-pick=rule]'), untilBtn = q('[data-pick=until]'), repNote = q('.f-rep-note'), daysBox = q('.f-days');
    const everyIn = q('.f-every'), everyU = q('.f-every-u');
    // вид повтора: 0 — нет, 'day' — каждый день, 'wd' — по будням, 'weeks' — каждые N недель по выбранным дням
    let rule = !f.every ? 0 : isDaily(f) ? 'day' : isWeekdays(f) ? 'wd' : 'weeks';
    // что получится: сколько встреч, какие даты заняты (их пропустим) — или почему так нельзя
    function repeatPlan() {
      if (!f.every) return null;
      if (!f.days.length) return { error: 'Выберите дни недели' };
      if ((parseYmd(f.until) - parseYmd(f.date)) / 864e5 > SERIES_DAYS) return { error: 'Повторять можно не дольше полугода' };
      const dates = seriesDates(f.date, f.every, f.days, f.until);
      if (dates.length < 2) return { error: 'Выходит одна встреча — выберите дату окончания позже' };
      return { dates, busy: dates.filter(date => findConflict({ id: null, date, start: f.start, end: f.end, room: f.room })) };
    }
    // --- где ---
    const whereBtn = q('[data-pick=where]'), whereNote = q('.f-where-note'), whereIc = q('.f-where-ic');
    function syncWhere() {
      const none = f.room === undefined;
      whereIc.innerHTML = icon(f.room || none ? 'room' : 'video');
      q('#fWhereT').textContent = none ? 'Выберите зал или онлайн' : f.room ? f.room.name : 'Онлайн';
      whereBtn.classList.toggle('f-ph', none);
      if (!meetTouched) f.meet = !!state.googleMeet && f.room === null;
      meetBox.hidden = !state.googleMeet && !f.meet;
      meetSw.checked = f.meet;
      meetOpts.forEach(o => { o.hidden = !f.meet; });
      meetOpenSw.checked = f.meetOpen;
      meetNudgeSw.checked = f.meetNudge;
      whereNote.hidden = f.room !== null;
      whereNote.textContent = (f.meet ? 'Зал не занимается. '
        : 'Зал не занимается. Ссылку на созвон добавьте ниже — у участников появится кнопка «Подключиться». ')
        + 'Созвон видят только участники, автор и тот, кто бронировал.';
    }
    const meetBox = q('.f-meet'), meetSw = q('[data-meet]');
    meetSw.addEventListener('change', () => { meetTouched = true; f.meet = meetSw.checked; syncWhere(); });
    const meetOpts = el.querySelectorAll('.f-meet-opt'), meetOpenSw = q('[data-meet-open]'), meetNudgeSw = q('[data-meet-nudge]');
    meetOpenSw.addEventListener('change', () => { f.meetOpen = meetOpenSw.checked; });
    meetNudgeSw.addEventListener('change', () => { f.meetNudge = meetNudgeSw.checked; });
    whereBtn.addEventListener('click', () => {
      const cur = f.room ? f.room.id : f.room === null ? 'online' : undefined;
      const items = state.rooms.filter(r => !r.hidden || r.id === cur)
        .map(r => ({ value: r.id, label: r.name, hint: r.hidden ? 'скрыт' : r.id === defaultRoom()?.id ? 'по умолчанию' : '' }))
        .concat({ value: 'online', label: 'Онлайн', hint: 'без зала' });
      openMenu(whereBtn, items, v => {
        if (v === cur) return;
        f.room = v === 'online' ? null : asRoom(roomById(v));
        // онлайн-созвону нужна ссылка — сразу поле под неё
        syncWhere();
        syncWhen();
        if (!f.room) $$('.f-input', linksBox).find(i => !i.value)?.focus();
      }, { selected: cur });
    });

    // дата в форме — всегда первая встреча серии: ближайший выбранный день, начиная с даты, которую выбрали сами,
    // чтобы от переключения дней дата не уезжала вперёд; без повтора — снова эта дата
    function snapDate() {
      let d = parseYmd(pickedDate);
      if (f.every && f.days.length) while (!f.days.includes(wdi(d) + 1)) d = addDays(d, 1);
      if (ymd(d) === f.date) return;
      f.date = ymd(d);
      if (f.every && !f.untilSet && f.until <= f.date) f.until = defaultUntil();
      syncWhen();
    }
    // до какой даты по умолчанию: каждый день — 2 недели, по будням — 4 недели, каждые N недель — 7 встреч, но не дольше полугода
    const defaultUntil = () => ymd(addDays(parseYmd(f.date),
      isDaily(f) ? 13 : isWeekdays(f) ? 27 : Math.min(49 * f.every, SERIES_DAYS - 1)));
    // typing — число недель сейчас набирают: поле не трогаем
    function syncRepeat(typing = false) {
      if (!ruleBtn) return;
      const weeks = rule === 'weeks' && !!f.every;
      ruleBtn.textContent = !f.every ? 'Не повторять' : weeks ? (f.every === 1 ? 'Каждую' : 'Каждые') : ruleLabel(f);
      everyIn.parentElement.hidden = !weeks;
      if (weeks && !typing) everyIn.value = f.every;
      everyU.textContent = weeksWord(f.every || 1);
      untilBtn.parentElement.hidden = daysBox.hidden = !f.every;
      $$('[data-day]', daysBox).forEach(b => {
        const on = f.days.includes(Number(b.dataset.day));
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on);
      });
      const p = repeatPlan();
      repNote.hidden = !p;
      if (!p) return;
      untilBtn.textContent = shortDate(f.until);
      repNote.classList.toggle('err', !!p.error);
      repNote.textContent = p.error || `${p.dates.length} ${plural(p.dates.length, 'встреча', 'встречи', 'встреч')}`
        + (p.busy.length ? `. Заняты — пропустим: ${p.busy.map(shortDate).join(', ')}` : '')
        + (p.dates.length >= SERIES_MAX ? `. Больше ${SERIES_MAX} встреч сразу не бронируем` : '');
    }
    if (ruleBtn) {
      ruleBtn.addEventListener('click', () => {
        const items = [{ value: 0, label: 'Не повторять' }, { value: 'day', label: 'Каждый день' },
          { value: 'wd', label: 'По будням' }, { value: 'weeks', label: 'Каждые N недель', hint: 'по дням недели' }];
        openMenu(ruleBtn, items, v => {
          if (v === 'day') { f.every = 1; f.days = [...ALL_DAYS]; }
          else if (v === 'wd') { f.every = 1; f.days = [...WEEKDAYS]; }
          else if (v === 'weeks') {
            // из «каждый день», «по будням» или без повтора — каждую неделю в день недели этой брони
            if (rule !== 'weeks') { f.every = 1; f.days = [isoDay(f.date)]; }
          } else f.every = 0;
          rule = v;
          if (f.every && (!f.untilSet || f.until <= f.date)) f.until = defaultUntil();
          snapDate();
          syncRepeat();
          if (v === 'weeks') everyIn.focus();
        }, { selected: rule });
      });
      everyIn.addEventListener('input', () => {
        const n = Number(everyIn.value);
        if (!Number.isInteger(n) || n < 1 || n > EVERY_MAX) return;
        f.every = n;
        if (!f.untilSet) f.until = defaultUntil();
        syncRepeat(true);
      });
      // ушли из поля — показываем число, которое действует (пустое или вне 1–26 — прежнее)
      everyIn.addEventListener('change', () => syncRepeat());
      everyIn.addEventListener('focus', () => everyIn.select());
      everyIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); everyIn.blur(); } });
      untilBtn.addEventListener('click', () => openDatePicker(untilBtn, parseYmd(f.until), d => { f.until = ymd(d); f.untilSet = true; syncRepeat(); }));
      daysBox.addEventListener('click', e => {
        const b = e.target.closest('[data-day]');
        if (!b) return;
        const n = Number(b.dataset.day);
        f.days = f.days.includes(n) ? f.days.filter(x => x !== n) : [...f.days, n].sort((a, c) => a - c);
        // свои дни — это уже «каждую неделю по дням»
        if (rule !== 'weeks') { rule = 'weeks'; f.every = 1; }
        snapDate();
        syncRepeat();
      });
    }
    function setTime(which, v) {
      if (which === 'start') {
        const dur = f.end - f.start;
        f.start = clamp(v, 0, 1440 - STEP);
        f.end = Math.min(1440, f.start + dur);
      } else if (v > f.start) {
        f.end = Math.min(v, 1440);
      }
      syncWhen();
    }
    function commitTyped(inp) {
      const which = inp.dataset.pick;
      const v = parseTime(inp.value);
      if (v === (which === 'start' ? f.start : f.end)) return;
      if (v == null || (which === 'end' && v <= f.start)) { syncWhen(); return; }
      setTime(which, v);
    }
    let timeMenu = null;
    function openTimeMenu(which) {
      if (timeMenu) closeLayer(timeMenu);
      const items = [];
      // сегодня прошедшее время не предлагаем (выбранное оставляем — его видно в поле)
      const now = f.date === ymd(new Date()) ? nowMin() : 0;
      if (which === 'start') for (let m = 0; m < 1440; m += STEP) { if (m >= now || m === f.start) items.push({ value: m, label: fmtT(m) }); }
      else {
        for (let m = f.start + STEP; m <= 1440; m += STEP) {
          if (m > now || m === f.end) items.push({ value: m, label: m === 1440 ? '24:00' : fmtT(m), hint: fmtDur(m - f.start) });
        }
      }
      if (!items.length) { snackbar('На сегодня время уже прошло — выберите другую дату'); return; }
      timeMenu = openMenu(which === 'start' ? startIn : endIn, items, v => setTime(which, v), {
        selected: which === 'start' ? f.start : f.end,
        className: 'menu-time',
        onClose: () => { timeMenu = null; },
      });
    }
    [startIn, endIn].forEach(inp => {
      inp.readOnly = isMobile(); // на телефоне — только список, без клавиатуры
      inp.addEventListener('click', () => openTimeMenu(inp.dataset.pick));
      inp.addEventListener('focus', () => { if (!isMobile()) inp.select(); });
      inp.addEventListener('change', () => commitTyped(inp));
      inp.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); commitTyped(inp); if (timeMenu) closeLayer(timeMenu); }
        else if (e.key === 'ArrowDown' && !timeMenu) { e.preventDefault(); openTimeMenu(inp.dataset.pick); }
      });
    });
    function setDate(d) {
      // с повтором другая дата меняет и день недели: был один день — заменяем, было несколько — добавляем
      const was = isoDay(f.date);
      f.date = pickedDate = ymd(d);
      if (f.every && !f.days.includes(isoDay(f.date))) {
        f.days = f.days.length === 1 && f.days[0] === was ? [isoDay(f.date)] : [...f.days, isoDay(f.date)].sort((a, c) => a - c);
      }
      if (f.every && !f.untilSet && f.until <= f.date) f.until = defaultUntil();
      syncWhen();
    }
    dateBtn.addEventListener('click', () => openDatePicker(dateBtn, parseYmd(f.date), setDate));
    // «Сейчас»: сегодня, начало — текущее время (вниз до 5 минут), длительность прежняя
    q('.f-now').addEventListener('click', () => {
      const start = Math.floor(nowMin() / 5) * 5;
      if (start >= 1440 - 5) { snackbar('День уже закончился — выберите завтра'); return; }
      const dur = f.end - f.start;
      f.start = start;
      f.end = Math.min(1440, start + dur);
      if (f.date !== ymd(new Date())) setDate(new Date()); else syncWhen();
    });
    titleIn.addEventListener('input', syncGhost);

    // --- участники ---
    function renderChips() {
      $$('.pchip', chipsBox).forEach(x => x.remove());
      f.participants.forEach((p, i) => {
        pIn.insertAdjacentHTML('beforebegin',
          `<span class="pchip" title="${esc(p.email || p.name)}">${avatar(p, 22)}<span class="pchip-n">${esc(personLabel(p))}</span><button type="button" data-rm="${i}" aria-label="Убрать ${esc(personLabel(p))}">${icon('close', 14)}</button></span>`);
      });
      pIn.placeholder = f.participants.length ? 'Ещё участник' : 'Добавьте участников';
      q('.p-count').textContent = f.participants.length ? ` · ${f.participants.length}` : '';
    }
    function addPeople(text) {
      String(text).split(/[,;\n]+/).forEach(t => {
        let p = parsePerson(t);
        if (!p || f.participants.some(x => samePerson(x, p))) return;
        const known = knownPeople().find(x => samePerson(x, p)); // уже есть в справочнике — берём его запись
        if (known) p = { id: known.id, name: known.name, email: known.email };
        f.participants.push(p);
      });
      renderChips();
    }
    // разбиваем ввод по запятой до того, как подсказки прочитают поле
    pIn.addEventListener('input', () => {
      if (/[,;]/.test(pIn.value)) {
        const parts = pIn.value.split(/[,;]/);
        const rest = parts.pop();
        addPeople(parts.join(','));
        pIn.value = rest;
      }
    });
    const pSugg = suggester(pIn, sugg, {
      items: s => knownPeople().filter(p => !f.participants.some(x => samePerson(x, p)) && matches(p, s)),
      render: personItem,
      pick: p => { f.participants.push({ id: p.id, name: p.name, email: p.email }); pIn.value = ''; renderChips(); pIn.focus(); },
    });
    pIn.addEventListener('keydown', e => {
      if (pSugg.key(e)) return;
      if (e.key === 'Enter' || (e.key === 'Tab' && pIn.value.trim())) {
        e.preventDefault();
        e.stopPropagation();
        if (pIn.value.trim()) { addPeople(pIn.value); pIn.value = ''; }
      } else if (e.key === 'Backspace' && !pIn.value && f.participants.length) {
        f.participants.pop();
        renderChips();
      }
    });
    pIn.addEventListener('blur', () => {
      if (pIn.value.trim()) { addPeople(pIn.value); pIn.value = ''; }
    });
    pIn.addEventListener('paste', e => {
      const t = e.clipboardData && e.clipboardData.getData('text');
      if (t && /[,;\n]/.test(t)) { e.preventDefault(); addPeople(t); }
    });

    // --- автор ---
    function syncAuthor() {
      aIn.value = f.author ? personLabel(f.author) : '';
      aAv.innerHTML = f.author ? avatar(f.author, 24) : icon('person', 20);
    }
    // текст, набранный вручную, превращаем в человека (или находим его в справочнике)
    function commitAuthor() {
      const t = aIn.value.trim();
      if (f.author && t === personLabel(f.author)) return;
      const p = parsePerson(t);
      f.author = p ? (knownPeople().find(x => samePerson(x, p)) || p) : null;
      syncAuthor();
    }
    function setAuthor(p) {
      f.author = { id: p.id, name: p.name, email: p.email };
      syncAuthor();
    }
    const aSugg = suggester(aIn, q('.a-sugg'), {
      items: s => knownPeople().filter(p => matches(p, s)),
      render: personItem,
      pick: setAuthor,
    });
    aIn.addEventListener('keydown', e => {
      if (aSugg.key(e)) return;
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); e.stopPropagation(); commitAuthor(); }
    });
    aIn.addEventListener('blur', commitAuthor);
    aIn.addEventListener('focus', () => aIn.select());

    // --- команды ---
    // Сами не подставляются. Выпадающий список — команды, которые вам видны, сверху избранные и недавно выбранные;
    // набранное сужает список. Новую команду заводят в «Команды». Выбрали команду — её участники добавляются в «Участники»;
    // выбранные — чипами над полем, повторный выбор или крестик убирает команду (участники остаются).
    const teamByName = s => knownTeams().find(t => t.name.toLowerCase() === s.trim().toLowerCase());
    const tChips = q('.t-chips');
    const hasTeam = t => f.teams.some(x => x.id === t.id);
    const teamList = ts => ts.map(x => `«${esc(x.name)}»`).join(', ');
    function renderTeams() {
      tChips.innerHTML = f.teams.map((t, i) => `<span class="pchip tchip">${icon('team', 16)}<span class="pchip-n">${esc(t.name)}</span><button type="button" data-rmteam="${i}" aria-label="Убрать команду ${esc(t.name)}">${icon('close', 14)}</button></span>`).join('');
      tChips.hidden = !f.teams.length;
      tIn.placeholder = f.teams.length ? 'Ещё команда' : 'Выберите команду';
    }
    function pickTeam(t) {
      tIn.value = '';
      if (hasTeam(t)) {
        f.teams = f.teams.filter(x => x.id !== t.id);
        renderTeams();
        snackbar(`Команда «${t.name}» убрана из брони — участники остались`);
        return;
      }
      applyTeam(t);
    }
    const tSugg = suggester(tIn, q('.t-sugg'), {
      items: s => knownTeams().filter(t => !s || t.name.toLowerCase().includes(s)),
      render: t => `${icon(kindOf(t)[0], 20)}<div><div class="pp-n">${esc(t.name)}</div><div class="pp-e">${esc(teamSub(t))}</div></div>${t.favorite ? `<span class="t-fav" title="Избранная">${icon('star', 16)}</span>` : ''}${hasTeam(t) ? icon('check', 18) : ''}`,
      pick: pickTeam,
      onFocus: true, limit: 100, autoSelect: false,
    });
    // Если в «Участниках» есть те, кого нет в команде, спрашиваем: заменить на состав команды или добавить к текущим.
    // Автор при замене остаётся.
    function applyTeam(t) {
      const inT = x => t.members.some(m => samePerson(x, m));
      const keep = x => inT(x) || (f.author && samePerson(x, f.author));
      const extra = f.participants.filter(x => !keep(x));
      const mine = { id: t.id, name: t.name };
      if (!extra.length) { f.teams.push(mine); renderTeams(); addTeamPeople(t); return; }
      const fresh = t.members.filter(m => !f.participants.some(x => samePerson(x, m))).length;
      const ppl = k => `${k} ${plural(k, 'человека', 'человек', 'человек')}`;
      const names = extra.slice(0, 5).map(x => `<b>${esc(personLabel(x))}</b>`).join(', ') + (extra.length > 5 ? ` и ещё ${extra.length - 5}` : '');
      confirmDialog({
        title: 'Заменить участников?',
        html: `В «Участниках» есть те, кого нет в команде <b>${esc(t.name)}</b>: ${names}.`,
        choice: [
          { value: 'replace', html: `<span class="mine-main"><b>Заменить на участников команды</b><small>Уберём ${ppl(extra.length)}${fresh ? `, добавим ${ppl(fresh)}` : ''}; автор останется${f.teams.length ? `; команда в брони — только «${esc(t.name)}»` : ''}</small></span>` },
          { value: 'add', html: `<span class="mine-main"><b>Добавить к текущим</b><small>${fresh ? `Добавим ${ppl(fresh)}, никого не уберём` : 'Все из команды уже в списке'}${f.teams.length ? `; команды в брони — ${teamList([...f.teams, t])}` : ''}</small></span>` },
        ],
        ok: 'Готово', cancel: 'Не менять',
        async onSubmit({ choice }) {
          if (choice === 'replace') {
            f.participants = f.participants.filter(keep);
            f.teams = [];
            renderChips();
            snackbar(`Участники — как в команде «${t.name}»${fresh ? '' : `: убрали ${ppl(extra.length)}`}`);
          }
          f.teams.push(mine);
          renderTeams();
          addTeamPeople(t, choice === 'replace');
        },
      });
    }
    function addTeamPeople(t, quiet) {
      const fresh = t.members.filter(m => !f.participants.some(x => samePerson(x, m)));
      if (!fresh.length) return;
      f.participants.push(...fresh.map(m => ({ id: m.id, name: m.name, email: m.email })));
      renderChips();
      if (!quiet) snackbar(`Из команды «${t.name}» добавлено: ${fresh.length} ${plural(fresh.length, 'участник', 'участника', 'участников')}`);
    }
    const tBtn = q('.t-btn');
    tBtn.addEventListener('mousedown', e => e.preventDefault());
    tBtn.addEventListener('click', () => tSugg.toggle());
    tIn.addEventListener('keydown', e => {
      if (tSugg.key(e)) return;
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        const t = tIn.value.trim() && teamByName(tIn.value);
        if (t) pickTeam(t); else tIn.blur();
      } else if (e.key === 'Backspace' && !tIn.value && f.teams.length) {
        f.teams.pop();
        renderTeams();
      }
    });
    tChips.addEventListener('click', e => {
      const b = e.target.closest('[data-rmteam]');
      if (!b) return;
      e.stopPropagation();
      f.teams.splice(+b.dataset.rmteam, 1);
      renderTeams();
    });

    // --- ссылки ---
    // Внизу списка всегда пустое поле «Добавьте ссылку»: начали в нём печатать — оно становится ссылкой
    // с крестиком, а под ним появляется новое пустое
    const rmLink = i => `<button type="button" class="icon-btn sm" data-rmlink="${i}" aria-label="Удалить ссылку" title="Удалить ссылку">${icon('close', 18)}</button>`;
    const linkRow = (u, i) => `<div class="link-row"><input class="f-input" type="url" inputmode="url" placeholder="${u === null ? 'Добавьте ссылку' : 'https://…'}"
      value="${esc(u || '')}" data-li="${i}" autocomplete="off" aria-label="${u === null ? 'Новая ссылка' : `Ссылка ${i + 1}`}">${u === null ? '' : rmLink(i)}</div>`;
    function renderLinks() {
      linksBox.innerHTML = f.links.map(linkRow).join('') + linkRow(null, f.links.length);
    }
    linksBox.addEventListener('input', e => {
      const i = e.target.dataset.li;
      if (i == null) return;
      if (+i === f.links.length) {
        if (!e.target.value) return;
        e.target.insertAdjacentHTML('afterend', rmLink(i));
        e.target.placeholder = 'https://…';
        e.target.setAttribute('aria-label', `Ссылка ${+i + 1}`);
        linksBox.insertAdjacentHTML('beforeend', linkRow(null, +i + 1));
      }
      f.links[+i] = e.target.value;
    });

    // --- цвет ---
    function renderColors() {
      colorsBox.innerHTML = COLORS.map(c =>
        `<button type="button" class="color" role="radio" aria-checked="${c.id === f.color}" style="--c:${c.c}" data-color="${c.id}" title="${c.name}" aria-label="${c.name}">${c.id === f.color ? icon('check', 16) : ''}</button>`).join('');
      if (ghost) ghost.style.setProperty('--ev', colorOf(f.color));
    }

    // --- сохранение ---
    let saving = false;
    async function save() {
      if (saving) return;
      f.title = titleIn.value.trim();
      const dv = descEd.value();
      if (dv.error) { showErr(dv.error); return; }
      f.description = dv.text;
      f.descriptionHtml = dv.html;
      if (pIn.value.trim()) { addPeople(pIn.value); pIn.value = ''; }
      commitAuthor();
      // набранную, но не выбранную команду — только из списка; прежние (их может быть уже не видно) остаются как есть
      if (tIn.value.trim()) {
        const t = teamByName(tIn.value);
        if (!t) { showErr('Такой команды нет — выберите из списка, новую можно завести в «Команды»'); tIn.focus(); return; }
        if (!hasTeam(t)) f.teams.push({ id: t.id, name: t.name });
        tIn.value = '';
        renderTeams();
      }
      if (!f.title) { showErr('Укажите тему встречи'); titleIn.focus(); return; }
      if (f.room === undefined) { showErr('Выберите, где встреча: зал или онлайн'); whereBtn.focus(); return; }
      if (f.end <= f.start) { showErr('Окончание должно быть позже начала'); return; }
      if (isNew && (f.date < ymd(new Date()) || (f.date === ymd(new Date()) && f.end <= nowMin()))) {
        showErr('Это время уже прошло — выберите другое');
        return;
      }
      if (checkConflict()) return;
      const plan = repeatPlan();
      if (plan?.error) { showErr(plan.error); return; }
      const links = [];
      for (const raw of f.links) {
        const u = normUrl(raw);
        if (u === null) { showErr(`Некорректная ссылка: ${raw}`); return; }
        if (u && !links.includes(u)) links.push(u);
      }
      const ev = {
        id: f.id || uid(),
        title: f.title, date: f.date, start: f.start, end: f.end,
        description: f.description, descriptionHtml: f.descriptionHtml, links, participants: f.participants, seen: f.seen, color: f.color,
        author: f.author, teams: f.teams, teamIds: f.teams.map(t => t.id), team: f.teams.map(t => t.name).join(', '),
        teamId: f.teams[0]?.id ?? null, room: f.room, meet: f.meet, meetOpen: f.meetOpen, meetNudge: f.meetNudge,
        createdAt: src.createdAt || Date.now(), updatedAt: Date.now(),
      };
      // встреча серии в тот же день: изменить только её или эту и следующие (до выбранной даты)
      const ss = src.series && f.date === src.date ? seriesScope(src) : null;
      if (ss?.rest) {
        confirmDialog({
          title: 'Изменить повторяющуюся встречу',
          html: `<b>${esc(src.title)}</b> — ${repeatText(src.series).toLowerCase()}.`,
          choice: ss.choice, init: ss.init,
          ok: 'Сохранить',
          onSubmit: async ({ choice }) => { commit(ev, ss.extra(choice)); },
        });
        return;
      }
      commit(ev, f.every ? { repeat: { every: f.every, days: f.days, until: f.until } } : undefined);
    }
    async function commit(ev, extra) {
      const saveBtns = $$('[data-act=save]', el);
      saving = true;
      saveBtns.forEach(b => setBusy(b, true));
      let r;
      try {
        r = await putEvent(ev, extra);
      } catch (e) {
        saving = false;
        saveBtns.forEach(b => setBusy(b, false));
        // кто-то занял это время раньше — показываем ту бронь и ближайшее свободное окно;
        // у серии время может быть занято в другие дни — их перечисляет сервер
        if (e.status === 409 && e.data.conflict) {
          upsertLocal(normalizeEvent(e.data.conflict));
          renderSidebar();
          if (!checkConflict()) showErr(e.message);
        } else showErr(e.message);
        return;
      }
      closeLayer(L);
      setCursor(parseYmd(r.event.date));
      render();
      const n = r.events.length, skip = r.skipped.length ? `. Заняты — пропустили: ${r.skipped.map(shortDate).join(', ')}` : '';
      snackbar(extra?.repeat ? `Забронировано ${n} ${plural(n, 'встреча', 'встречи', 'встреч')} — ${repeatText(f).toLowerCase()}${skip}`
        : isNew ? `${ev.room ? `${ev.room.name} забронирован` : 'Онлайн-созвон запланирован'}: ${fmtDateLong(parseYmd(ev.date))}, ${fmtT(ev.start)} – ${fmtT(ev.end)}`
          : n > 1 ? `Изменено ${n} ${plural(n, 'встреча', 'встречи', 'встреч')}` : 'Изменения сохранены');
    }

    el.addEventListener('click', e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'cancel') { closeLayer(L); return; }
      if (act === 'save') { save(); return; }
      if (act === 'delete') { const ev = state.events.find(x => x.id === f.id); if (ev) cancelEvent(ev, null, () => closeLayer(L)); return; }
      if (act === 'use-slot' && errEl._slot) { f.start = errEl._slot.start; f.end = errEl._slot.end; syncWhen(); return; }
      if (act === 'find-slot') {
        openFinder({ dur: f.end - f.start, excludeId: f.id, room: f.room, onPick: s => { Object.assign(f, s); syncWhen(); } });
        return;
      }
      if (act === 'watch-slot') {
        const b = e.target.closest('[data-act]');
        setBusy(b, true);
        watchSlot(f.date, f.start, f.end, f.room)
          .catch(err => snackbar(err.message))
          .finally(() => { errEl._key = ''; checkConflict(); });
        return;
      }
      const rm = e.target.closest('[data-rm]');
      if (rm) { f.participants.splice(+rm.dataset.rm, 1); renderChips(); return; }
      const rml = e.target.closest('[data-rmlink]');
      if (rml) { f.links.splice(+rml.dataset.rmlink, 1); renderLinks(); return; }
      const col = e.target.closest('[data-color]');
      if (col) { f.color = col.dataset.color; renderColors(); return; }
      if (e.target === chipsBox) pIn.focus();
    });
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
      else if (e.key === 'Enter' && e.target === titleIn) { e.preventDefault(); save(); }
    });

    renderChips();
    syncAuthor();
    renderTeams();
    renderLinks();
    renderColors();
    syncWhere();
    syncWhen();
    if (isNew) setTimeout(() => titleIn.focus(), 60);
    // клик мимо формы или Esc: без правок — закрываем, с правками — спрашиваем, чтобы не потерять черновик
    const snap = () => JSON.stringify([titleIn.value, descEd.html, pIn.value, aIn.value, tIn.value, f]);
    const initial = snap();
    L.guard = () => {
      if (saving || snap() === initial) return true;
      confirmDialog({
        title: 'Закрыть без сохранения?', html: 'Изменения в брони не сохранятся.',
        ok: 'Закрыть', cancel: 'Продолжить', danger: true, onSubmit: async () => closeLayer(L),
      });
      return false;
    };
  }

  // ============ Взаимодействие с сеткой ============
  let drag = null, evDrag = null, lastPointer = 'mouse', suppressClick = false;
  const minuteAt = (col, y) => (y - col.getBoundingClientRect().top) / hourPx() * 60;
  const colAt = x => $$('.tg-col', main).find(c => { const r = c.getBoundingClientRect(); return x >= r.left && x < r.right; });

  // Своя бронь мышкой: за середину — на другое время или день, за верхний или нижний край — начало или конец.
  // Сохраняется как обычное изменение: участникам приходит «перенесли», ответы сбрасываются.
  function startEvDrag(e, evEl) {
    const ev = state.events.find(x => x.id === evEl.dataset.id), col = evEl.closest('.tg-col');
    if (!ev || !col) return false;
    const mode = e.target.closest('.ev-rs-t') ? 'top' : e.target.closest('.ev-rs-b') ? 'bottom' : 'move';
    if (mode !== 'bottom' && started(ev.date, ev.start)) return false;
    evDrag = { ev, el: evEl, col, mode, x: e.clientX, y: e.clientY, grab: minuteAt(col, e.clientY) - ev.start,
      date: ev.date, start: ev.start, end: ev.end, moved: false, ghost: null, id: e.pointerId };
    return true;
  }
  function moveEvDrag(e) {
    const d = evDrag;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
    // захватываем мышь, только когда бронь потащили: без сдвига click достанется брони и откроет карточку
    if (!d.moved) { d.moved = true; main.setPointerCapture(d.id); d.el.classList.add('dragging'); document.body.classList.add(d.mode === 'move' ? 'ev-moving' : 'ev-resizing'); }
    const col = d.mode === 'move' ? colAt(e.clientX) || d.col : d.col;
    const m = minuteAt(col, e.clientY), len = d.ev.end - d.ev.start;
    // сегодняшнюю идущую встречу нельзя закончить в прошлом
    const minEnd = d.ev.date === ymd(new Date()) ? Math.max(d.ev.start + STEP, ceilTo(nowMin(), STEP)) : d.ev.start + STEP;
    if (d.mode === 'move') {
      d.date = col.dataset.date;
      d.start = clamp(Math.round((m - d.grab) / STEP) * STEP, 0, 1440 - len);
      d.end = d.start + len;
    } else if (d.mode === 'top') d.start = clamp(Math.round(m / STEP) * STEP, 0, d.ev.end - STEP);
    else d.end = clamp(Math.round(m / STEP) * STEP, minEnd, 1440);
    if (!d.ghost || d.ghost.parentElement !== col) {
      if (d.ghost) d.ghost.remove();
      d.ghost = makeGhost(col);
    }
    paintGhost(d.ghost, d.start, d.end, d.ev.title);
    // занятое или прошедшее время — красным
    d.ghost.style.setProperty('--ev', dropProblem(d.ev, d) ? 'var(--busy)' : colorOf(d.ev.color));
  }
  // почему сюда нельзя: занято или уже прошло
  function dropProblem(ev, to) {
    const c = findConflict({ id: ev.id, date: to.date, start: to.start, end: to.end });
    if (c) return `Зал занят: ${c.hidden ? '' : `${c.title || '(Без названия)'}, `}${fmtT(c.start)} – ${fmtEnd(c.end)}`;
    if ((to.date !== ev.date || to.start !== ev.start) && started(to.date, to.start)) return 'Это время уже прошло';
    return null;
  }
  function endEvDrag() {
    const d = evDrag;
    evDrag = null;
    d.el.classList.remove('dragging');
    document.body.classList.remove('ev-moving', 'ev-resizing');
    if (!d.moved) return; // просто клик — откроется карточка
    swallowClick(true);
    if (d.ghost) d.ghost.remove();
    if (d.date === d.ev.date && d.start === d.ev.start && d.end === d.ev.end) { if (staleView && !layers.length) { staleView = false; render(); } return; }
    moveEvent(d.ev, { date: d.date, start: d.start, end: d.end });
  }
  async function moveEvent(ev, to) {
    const bad = dropProblem(ev, to);
    if (bad) { snackbar(bad); if (staleView && !layers.length) { staleView = false; render(); } return; }
    const prev = { date: ev.date, start: ev.start, end: ev.end };
    staleView = false;
    upsertLocal({ ...ev, ...to });
    render();
    try {
      const r = await putEvent({ ...ev, ...to, updatedAt: Date.now() });
      render();
      const when = to.date === ev.date && to.start === ev.start ? `до ${fmtEnd(to.end)}`
        : `${dayLabel(parseYmd(to.date)).toLowerCase()}, ${fmtT(to.start)} – ${fmtEnd(to.end)}`;
      snackbar(`${to.date === ev.date && to.start === ev.start ? 'Изменили время' : 'Перенесли'}: ${when}${ev.series ? ' — только эту встречу серии' : ''}`,
        'Вернуть', () => moveEvent(r.event, prev));
    } catch (e) {
      upsertLocal(ev);
      if (e.status === 409 && e.data?.conflict) upsertLocal(normalizeEvent(e.data.conflict));
      render();
      snackbar(e.message);
    }
  }

  main.addEventListener('pointerdown', e => {
    lastPointer = e.pointerType;
    const evEl = e.target.closest('.ev.can-drag');
    if (evEl && e.pointerType === 'mouse' && e.button === 0) { if (startEvDrag(e, evEl)) e.preventDefault(); return; }
    const col = e.target.closest('.tg-col');
    if (!col || e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('.ev')) return;
    e.preventDefault();
    const anchor = clamp(floorTo(minuteAt(col, e.clientY), STEP), 0, 1440 - STEP);
    drag = { col, anchor, start: anchor, end: anchor + STEP, y: e.clientY, moved: false, ghost: null, id: e.pointerId };
    col.setPointerCapture(e.pointerId);
  });
  main.addEventListener('pointermove', e => {
    if (evDrag && e.pointerId === evDrag.id) { moveEvDrag(e); return; }
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.abs(e.clientY - drag.y) < 5) return;
    drag.moved = true;
    const m = clamp(minuteAt(drag.col, e.clientY), 0, 1440);
    if (m >= drag.anchor) { drag.start = drag.anchor; drag.end = clamp(ceilTo(m, STEP), drag.anchor + STEP, 1440); }
    else { drag.start = floorTo(m, STEP); drag.end = drag.anchor + STEP; }
    if (!drag.ghost) drag.ghost = makeGhost(drag.col);
    paintGhost(drag.ghost, drag.start, drag.end, '');
  });
  main.addEventListener('pointerup', e => {
    if (evDrag && e.pointerId === evDrag.id) { endEvDrag(); return; }
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    let { start, end } = d;
    if (!d.moved) { start = clamp(floorTo(d.anchor, 30), 0, 1410); end = Math.min(start + 60, 1440); }
    const g = d.ghost || makeGhost(d.col);
    paintGhost(g, start, end, '');
    openEditor({ date: d.col.dataset.date, start, end }, g);
  });
  main.addEventListener('pointercancel', () => {
    if (drag && drag.ghost) drag.ghost.remove();
    drag = null;
    if (evDrag) { if (evDrag.ghost) evDrag.ghost.remove(); evDrag.moved = false; endEvDrag(); }
  });

  main.addEventListener('click', e => {
    if (suppressClick) return;
    if (e.target.closest('[data-act="create"]')) { openCreate(); return; }
    const go = e.target.closest('[data-goto]');
    if (go) { setCursor(parseYmd(go.dataset.goto)); setView('day'); return; }
    const evEl = e.target.closest('[data-id]');
    if (evEl) { openDetails(evEl.dataset.id, evEl); return; }
    const col = e.target.closest('.tg-col');
    if (col && lastPointer !== 'mouse') {
      const start = clamp(floorTo(minuteAt(col, e.clientY), 30), 0, 1410);
      const g = makeGhost(col);
      paintGhost(g, start, start + 60, '');
      openEditor({ date: col.dataset.date, start, end: start + 60 }, g);
      return;
    }
    const mc = e.target.closest('.mc');
    if (mc) {
      const d = parseYmd(mc.dataset.date);
      if (isMobile()) { setCursor(d); setView('day'); } else openEditor(defaultDraft(d));
    }
  });
  main.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset && e.target.dataset.id) {
      e.preventDefault();
      openDetails(e.target.dataset.id, e.target);
    }
  });

  // Свайп влево/вправо листает период: страница едет за пальцем, после отпускания уезжает
  // и на её место въезжает следующая (или возвращается, если свайп короткий)
  let swipe = null;
  main.addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || layers.length) { swipe = null; return; }
    const t = e.touches[0];
    swipe = { x: t.clientX, y: t.clientY, t: Date.now(), dx: 0, axis: null, page: main.firstElementChild };
  }, { passive: true });
  main.addEventListener('touchmove', e => {
    if (!swipe || !swipe.page) return;
    const t = e.touches[0], dx = t.clientX - swipe.x, dy = t.clientY - swipe.y;
    if (!swipe.axis) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      // вертикальное движение — обычная прокрутка сетки, свайп не начинаем
      swipe.axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
      if (swipe.axis === 'x') swipe.page.classList.add('swiping');
    }
    if (swipe.axis !== 'x') return;
    e.preventDefault();
    swipe.dx = dx;
    swipe.page.style.transform = `translateX(${dx}px)`;
    swipe.page.style.opacity = 1 - Math.min(Math.abs(dx) / main.clientWidth, 1) * .5;
  }, { passive: false });
  const endSwipe = () => {
    const s = swipe;
    swipe = null;
    if (!s || s.axis !== 'x') return;
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 350);
    const w = main.clientWidth, fast = Math.abs(s.dx) / (Date.now() - s.t) > .5;
    s.page.classList.remove('swiping');
    if (Math.abs(s.dx) > w * .22 || (fast && Math.abs(s.dx) > 40)) {
      const dir = s.dx < 0 ? 1 : -1;
      s.page.style.transform = `translateX(${-dir * w}px)`;
      s.page.style.opacity = '0';
      haptic();
      setTimeout(() => navigate(dir, 'swipe'), 160);
    } else {
      s.page.style.transform = '';
      s.page.style.opacity = '';
    }
  };
  main.addEventListener('touchend', endSwipe);
  main.addEventListener('touchcancel', endSwipe);

  // ============ Шапка / сайдбар / панель снизу ============
  $('#menuBtn').addEventListener('click', () => {
    app.classList.toggle('sb-collapsed');
    prefs.sidebar = app.classList.contains('sb-collapsed') ? 'collapsed' : 'open';
    savePrefs();
    if (state.view === 'month') requestAnimationFrame(() => setTimeout(fitMonth, 220));
  });
  // переход к дате с анимацией в нужную сторону
  const goTo = d => {
    if (!sameDay(d, state.cursor)) pendingAnim = d > state.cursor ? 1 : -1;
    setCursor(d);
    render();
  };
  const goToday = () => goTo(today());
  $('#todayBtn').addEventListener('click', goToday);
  $('#mToday').addEventListener('click', () => { if (!todayInView()) { haptic(); goToday(); } });
  $$('[data-nav]').forEach(b => b.addEventListener('click', () => navigate(Number(b.dataset.nav))));
  $('#periodTitle').addEventListener('click', e => openDatePicker(e.currentTarget, state.cursor, goTo));
  const openCalSheet = e => openDatePicker(e.currentTarget, state.cursor, goTo, { sheet: true });
  $('#mPeriod').addEventListener('click', openCalSheet);
  $$('#placeBtn, #mPlace').forEach(b => b.addEventListener('click', e => {
    haptic();
    openMenu(e.currentTarget, placeItems(), setPlace, {
      selected: place(),
      // пометка «по умолчанию» у зала: в него новые брони, когда в «Где» выбрано «Все»
      tool: {
        text: 'по умолчанию',
        on: v => state.me?.defaultRoom === v,
        label: v => (state.me?.defaultRoom === v ? 'Зал по умолчанию — нажмите, чтобы снять' : 'Сделать залом по умолчанию'),
        toggle(v) {
          const prev = state.me.defaultRoom, next = prev === v ? null : v;
          state.me.defaultRoom = next;
          snackbar(next ? `«${roomById(v).name}» — зал по умолчанию для новых броней`
            : 'Зала по умолчанию нет — в новой брони выберете сами');
          api('PUT', 'api/me', { defaultRoom: next }).then(r => { state.me = r.user; }).catch(e => {
            state.me.defaultRoom = prev;
            snackbar(e.message || 'Не удалось сохранить');
          });
        },
      },
    });
  }));
  $('#viewBtn').addEventListener('click', e => {
    openMenu(e.currentTarget, Object.entries(VIEWS).map(([v, x]) => ({ value: v, label: x.label, hint: x.key })),
      v => setView(v), { selected: state.view });
  });
  $('#createBtn').addEventListener('click', openCreate);
  $('#fab').addEventListener('click', () => { haptic('light'); openCreate(); });
  $('#notifBtn').addEventListener('click', openNotifications);
  $('#tbView').addEventListener('click', () => { haptic(); openViewSheet(); });
  $('#tbMine').addEventListener('click', () => { haptic(); openMine(); });
  $('#tbNotif').addEventListener('click', () => { haptic(); openNotifications(); });
  $('#tbMenu').addEventListener('click', () => { haptic(); openUserMenu(); });

  $('#sidebar').addEventListener('click', e => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'take-now') { openTakeNow(e.target.closest('[data-act]')); return; }
    if (act === 'find') { openFinder(); return; }
    const nav = e.target.closest('[data-mnav]');
    if (nav) {
      state.miniMonth = new Date(state.miniMonth.getFullYear(), state.miniMonth.getMonth() + Number(nav.dataset.mnav), 1);
      $('#miniCal').innerHTML = miniCalHTML(state.miniMonth, state.cursor, { dots: true });
      return;
    }
    const day = e.target.closest('[data-day]');
    if (day) { setCursor(parseYmd(day.dataset.day)); render(); return; }
    const evEl = e.target.closest('[data-id]');
    if (evEl) openDetails(evEl.dataset.id, evEl);
  });

  // ============ Горячие клавиши (как в Google Календаре) ============
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (layers.length) { e.preventDefault(); closeTop(); }
      return;
    }
    if (layers.length || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const actions = {
      KeyT: goToday, KeyD: () => setView('day'), KeyW: () => setView('week'), KeyM: () => setView('month'),
      KeyA: () => setView('schedule'), KeyJ: () => navigate(1), KeyN: () => navigate(1),
      KeyK: () => navigate(-1), KeyP: () => navigate(-1), KeyC: openCreate, KeyF: () => openFinder(),
    };
    const fn = actions[e.code];
    if (fn) { e.preventDefault(); fn(); }
  });

  // ============ Старт ============
  $$('[data-icon]').forEach(i => { i.outerHTML = icon(i.dataset.icon, Number(i.dataset.size) || 24); });
  if (prefs.sidebar === 'collapsed' || (!prefs.sidebar && innerWidth < 1100)) app.classList.add('sb-collapsed');

  if (inTg) {
    tg.ready();
    tg.expand();
    try { tg.disableVerticalSwipes && tg.disableVerticalSwipes(); } catch { /* старый клиент */ }
    const applyTheme = () => { document.documentElement.dataset.theme = tg.colorScheme === 'dark' ? 'dark' : 'light'; };
    applyTheme();
    tg.onEvent('themeChanged', applyTheme);
    tg.BackButton.onClick(closeTop);
    // Ярлык на главном экране телефона (Telegram 8.0+): пункт в меню виден, пока ярлыка нет
    if (tg.isVersionAtLeast && tg.isVersionAtLeast('8.0') && tg.checkHomeScreenStatus) {
      try {
        tg.checkHomeScreenStatus(st => { homeScreen = st; });
        tg.onEvent('homeScreenAdded', () => { homeScreen = 'added'; snackbar('Переговорка добавлена на главный экран'); });
      } catch { /* клиент без поддержки */ }
    }
  }

  $('#userBtn').addEventListener('click', openUserMenu);
  render();
  connect();

  mq.addEventListener('change', () => { state.tgScroll = null; render(); });
  let resizeRaf = 0;
  addEventListener('resize', () => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => { if (state.view === 'month') fitMonth(); });
  });

  // обновление линии «сейчас» и статуса зала
  let lastDay = ymd(new Date());
  const tick = () => {
    const k = ymd(new Date());
    if (k !== lastDay) { lastDay = k; render(); return; }
    const nl = $('.now-line', main);
    if (nl) nl.style.top = nowMin() / 60 * hourPx() + 'px';
    renderRoom();
  };
  setInterval(tick, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
})();
