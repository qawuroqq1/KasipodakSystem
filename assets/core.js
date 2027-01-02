/* ==========================================================================
   KasipodakSystem — ядро интерфейса: иконки, утилиты, оболочка, роутер,
   оверлеи, глобальный поиск, уведомления, графики, документы Word
   ========================================================================== */
(function () {
  'use strict';

  /* ------------------------------ Icons ------------------------------ */
  const P = {
    dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    megaphone: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
    lightbulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6M10 22h4"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    chart: '<path d="M3 3v18h18"/><path d="M7 16V11M12 16V7M17 16v-3"/>',
    settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    'chevron-left': '<path d="m15 18-6-6 6-6"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    'chevrons': '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7z"/>',
    'user-plus': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
    percent: '<path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    archive: '<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4"/>',
    more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    pin: '<path d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
    'map-pin': '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
    'arrow-up': '<path d="m5 12 7-7 7 7M12 19V5"/>',
    'arrow-down': '<path d="M12 5v14M19 12l-7 7-7-7"/>',
    'arrow-right': '<path d="M5 12h14M12 5l7 7-7 7"/>',
    'arrow-up-right': '<path d="M7 7h10v10M7 17 17 7"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
    message: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
    trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    edit: '<path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    award: '<circle cx="12" cy="8" r="6"/><path d="M15.5 12.9 17 22l-5-3-5 3 1.5-9.1"/>',
    wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    trend: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
    clip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    'check-circle': '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="M22 4 12 14.01l-3-3"/>',
    alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
    play: '<circle cx="12" cy="12" r="10"/><path d="M10 8.5l6 3.5-6 3.5z"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    logo: '<path d="M12 2 4 6v6c0 5 3.4 8.6 8 10 4.6-1.4 8-5 8-10V6z"/><path d="M8.5 12.5 11 15l4.5-5"/>',
    building: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5"/>',
    eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
    filter: '<path d="M22 3H2l8 9.46V19l4 2v-8.54z"/>',
    command: '<path d="M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3"/>',
    send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
    star: '<path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
    loader: '<path d="M21 12a9 9 0 1 1-6.22-8.56"/>',
    palette: '<circle cx="13.5" cy="6.5" r="1.2"/><circle cx="17.5" cy="10.5" r="1.2"/><circle cx="8.5" cy="7.5" r="1.2"/><circle cx="6.5" cy="12.5" r="1.2"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.6-.7 1.6-1.7 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.7 1.7-1.7H16c3.1 0 5.6-2.5 5.6-5.6C21.6 6 17.3 2 12 2z"/>',
    sparkles: '<path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
  };
  /** Логотип платформы (утверждён заказчиком 14.12.2026): щит с тремя фигурами на тёмно-зелёной плитке. Векторная копия присланного файла. */
  // логотип «щит с людьми» (выбор заказчика 24.12): вариант В — щит с восходящим солнцем, бегущий блик; id градиентов уникальны для каждого вхождения
  let bmSeq = 0;
  const brandMark = (cls = '') => { const k = 'bm' + (++bmSeq); return `<svg class="bm ${cls}" viewBox="0 0 100 100" aria-hidden="true"><defs><clipPath id="${k}c"><rect width="100" height="100" rx="24"></rect></clipPath><clipPath id="${k}s"><path d="M50 16.5C60.5 22 70.3 25.5 80.5 28.6Q81.6 29 81.6 30.2V49C81.6 66.5 67 78.6 50.8 86.2Q50 86.6 49.2 86.2C33 78.6 18.4 66.5 18.4 49V30.2Q18.4 29 19.5 28.6C29.7 25.5 39.5 22 50 16.5Z"></path></clipPath><clipPath id="${k}l"><rect x="0" y="0" width="50" height="100"></rect></clipPath><linearGradient id="${k}g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffffff" stop-opacity="0"/><stop offset="0.5" stop-color="#ffffff" stop-opacity="0.75"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient><linearGradient id="${k}t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="0.3"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient><linearGradient id="${k}b" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="#0d7d72"/><stop offset="1" stop-color="#06343a"/></linearGradient><linearGradient id="${k}i" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd968"/><stop offset="1" stop-color="#f0ab1d"/></linearGradient><linearGradient id="${k}o" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d9ecea"/></linearGradient><clipPath id="${k}n"><path d="M50 22.6C59.6 27.4 68.4 30.6 76.6 33.1V49C76.6 63 65 73.6 50 81.1C35 73.6 23.4 63 23.4 49V33.1C31.6 30.6 40.4 27.4 50 22.6Z"></path></clipPath><linearGradient id="${k}p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a5f5c"/><stop offset="1" stop-color="#053a40"/></linearGradient></defs><g clip-path="url(#${k}c)"><rect width="100" height="100" fill="url(#${k}b)"/><path d="M0 0H100V34C70 46 30 46 0 34Z" fill="url(#${k}t)" opacity=".55"/><path d="M50 16.5C60.5 22 70.3 25.5 80.5 28.6Q81.6 29 81.6 30.2V49C81.6 66.5 67 78.6 50.8 86.2Q50 86.6 49.2 86.2C33 78.6 18.4 66.5 18.4 49V30.2Q18.4 29 19.5 28.6C29.7 25.5 39.5 22 50 16.5Z" fill="url(#${k}o)"/><path d="M50 22.6C59.6 27.4 68.4 30.6 76.6 33.1V49C76.6 63 65 73.6 50 81.1C35 73.6 23.4 63 23.4 49V33.1C31.6 30.6 40.4 27.4 50 22.6Z" fill="url(#${k}i)"/><g clip-path="url(#${k}n)" fill="#fff0b3" opacity=".8"><path d="M50 62L-6.7 81.7L-8.9 73.2Z"/><path d="M50 62L-9.8 66.4L-9.8 57.6Z"/><path d="M50 62L-8.9 50.8L-6.7 42.3Z"/><path d="M50 62L-4.0 35.9L0.4 28.3Z"/><path d="M50 62L4.6 22.8L10.8 16.6Z"/><path d="M50 62L16.3 12.4L23.9 8.0Z"/><path d="M50 62L30.3 5.3L38.8 3.1Z"/><path d="M50 62L45.6 2.2L54.4 2.2Z"/><path d="M50 62L61.2 3.1L69.7 5.3Z"/><path d="M50 62L76.1 8.0L83.7 12.4Z"/><path d="M50 62L89.2 16.6L95.4 22.8Z"/><path d="M50 62L99.6 28.3L104.0 35.9Z"/><path d="M50 62L106.7 42.3L108.9 50.8Z"/><path d="M50 62L109.8 57.6L109.8 66.4Z"/><path d="M50 62L108.9 73.2L106.7 81.7Z"/></g><g fill="url(#${k}p)"><circle cx="36" cy="44.2" r="5"/><path d="M27.4 60.4C27.2 55 31.2 50.9 36.4 50.9C38 50.9 39.6 51.3 41 52.1C38.3 55.7 36.7 60.2 36.7 64.9V67.7C33.4 65.6 30.2 63.2 27.4 60.4Z"/><circle cx="64" cy="44.2" r="5"/><path d="M72.6 60.4C72.8 55 68.8 50.9 63.6 50.9C62 50.9 60.4 51.3 59 52.1C61.7 55.7 63.3 60.2 63.3 64.9V67.7C66.6 65.6 69.8 63.2 72.6 60.4Z"/><circle cx="50" cy="39" r="6.6"/><path d="M38.8 69.4V59.4C38.8 52.8 43.8 47.8 50 47.8C56.2 47.8 61.2 52.8 61.2 59.4V69.4C57.7 71.8 54 73.9 50 75.9C46 73.9 42.3 71.8 38.8 69.4Z"/></g><rect x="1" y="1" width="98" height="98" rx="23" fill="none" stroke="#ffffff" stroke-opacity=".22" stroke-width="1.6"/></g><g clip-path="url(#${k}s)"><g class="bm-glint"><rect x="-40" y="-20" width="26" height="140" fill="url(#${k}g)" transform="skewX(-18)"/></g></g><g transform="translate(78 24)"><path class="bm-spark" d="M0-9C.8-2.4 2.4-.8 9 0C2.4 .8 .8 2.4 0 9C-.8 2.4-2.4 .8-9 0C-2.4-.8-.8-2.4 0-9Z" fill="#fff"/></g></svg>`; };
  const icon = (name, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || P.info}</svg>`;


  /* ------------------------------ Utils ------------------------------ */
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const MONTHS_FULL = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const MONTHS_NOM = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  const WEEKDAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  const fmtDate = (iso, withYear) => { const d = new Date(iso); const y = d.getFullYear() !== new Date().getFullYear() || withYear; return `${d.getDate()} ${MONTHS_FULL[d.getMonth()]}${y ? ' ' + d.getFullYear() : ''}`; };
  const fmtShort = (iso) => { const d = new Date(iso); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
  const fmtTime = (iso) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const fmtDateTime = (iso) => `${fmtDate(iso)}, ${fmtTime(iso)}`;
  const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? b : c; };
  const relTime = (iso) => {
    const diff = (Date.now() - new Date(iso).getTime()) / 1000;
    if (diff < 0) { const d = Math.ceil(-diff / 86400); return d <= 1 ? 'завтра' : `через ${d} ${plural(d, 'день', 'дня', 'дней')}`; }
    if (diff < 60) return 'только что';
    if (diff < 3600) { const m = Math.floor(diff / 60); return `${m} ${plural(m, 'минуту', 'минуты', 'минут')} назад`; }
    if (diff < 86400) { const h = Math.floor(diff / 3600); return `${h} ${plural(h, 'час', 'часа', 'часов')} назад`; }
    const d = Math.floor(diff / 86400);
    if (d === 1) return 'вчера';
    if (d < 7) return `${d} ${plural(d, 'день', 'дня', 'дней')} назад`;
    return fmtDate(iso);
  };
  const money = (n) => (Math.round(n) || 0).toLocaleString('ru-RU').replace(/,/g, ' ') + ' ₸';
  const compact = (n) => n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.', ',') + ' млн' : n >= 1e3 ? Math.round(n / 1e3) + ' тыс' : String(n);
  const initials = (name) => { const p = String(name || '?').trim().split(/\s+/); return (((p[1] || '')[0] || '') + ((p[0] || '')[0] || '')).toUpperCase(); };
  const shortName = (name) => { const p = String(name).split(' '); return p.length >= 2 ? `${p[1]} ${p[0]}` : name; };
  const firstName = (name) => String(name).split(' ')[1] || name;
  const debounce = (fn, ms = 150) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const isMobile = () => window.matchMedia('(max-width: 920px)').matches;

  const STATUS = {
    pending: 'Новая', review: 'На рассмотрении в профкоме', sent: 'Отправлена в Горком', approved: 'Одобрена', paid: 'Выплачено', rejected: 'Отказано',
  };
  /** Требование к паролю — совпадает с проверкой на сервере (backend/src/Core/Auth.php: PW_RULE). */
  const PW_RULE = 'Пароль должен содержать не менее 8 символов, включая буквы и цифры';
  const pwProblem = (p) => (!p || p.length < 8 || !/\d/.test(p) || !/\p{L}/u.test(p)) ? PW_RULE : null;
  /** Профбилет «01 01 000001»: код Профсоюза, код региона, порядковый номер (поправки 14.12). Прочие номера — как есть. */
  const ticketNo = (t) => { const v = String(t || '').replace(/\s+/g, ''); return /^\d{10}$/.test(v) ? `${v.slice(0, 2)} ${v.slice(2, 4)} ${v.slice(4)}` : String(t || ''); };
  const ticketOwn = (t) => /^\d{10}$/.test(String(t || '').replace(/\s+/g, ''));
  const MEMBER_STATUS = { active: 'Действующий', pending: 'Ожидает', left: 'Выбыл', rejected: 'Отклонён' };
  const statusBadge = (s, map = STATUS) => `<span class="badge ${s}">${esc(map[s] || s)}</span>`;


  /* ------------------------------ Toast ------------------------------ */
  function toast(text, ico = 'check-circle') {
    let box = $('.toasts');
    if (!box) { box = document.createElement('div'); box.className = 'toasts'; document.body.appendChild(box); }
    const t = document.createElement('div');
    t.className = 'toast';
    t.innerHTML = `${icon(ico)}<span>${esc(text)}</span>`;
    box.appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 260); }, 3200);
  }

  /* ------------------------------ Overlays ------------------------------ */
  const overlayStack = [];
  function pushOverlay(nodes, onClose) {
    const entry = { nodes, onClose };
    overlayStack.push(entry);
    document.body.style.overflow = 'hidden';
    const close = () => {
      const i = overlayStack.indexOf(entry);
      if (i === -1) return;
      overlayStack.splice(i, 1);
      nodes.forEach((n) => n.remove());
      if (!overlayStack.length) document.body.style.overflow = '';
      onClose && onClose();
    };
    entry.close = close;
    return close;
  }
  function closeTopOverlay() { const top = overlayStack[overlayStack.length - 1]; if (top) { top.close(); return true; } return false; }
  function closeAllOverlays() { while (overlayStack.length) overlayStack[overlayStack.length - 1].close(); }

  function openModal({ title, desc = '', body = '', foot = '', wide = false, onMount }) {
    const ov = document.createElement('div'); ov.className = 'overlay';
    const m = document.createElement('div'); m.className = 'modal' + (wide ? ' wide' : ''); m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
    m.innerHTML = `<div class="modal-head"><div><h3>${esc(title)}</h3>${desc ? `<p>${esc(desc)}</p>` : ''}</div><button class="icon-btn" data-close aria-label="Закрыть">${icon('x')}</button></div><div class="modal-body">${body}</div>${foot ? `<div class="modal-foot">${foot}</div>` : ''}`;
    document.body.append(ov, m);
    const close = pushOverlay([ov, m]);
    ov.addEventListener('click', close);
    m.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
    onMount && onMount(m, close);
    setTimeout(() => { const f = m.querySelector('input:not([type=checkbox]):not([type=file]), textarea, select'); f && f.focus(); }, 60);
    return close;
  }

  function openDrawer({ title, body = '', foot = '', onMount, headExtra = '' }) {
    const ov = document.createElement('div'); ov.className = 'overlay';
    const d = document.createElement('aside'); d.className = 'drawer'; d.setAttribute('role', 'dialog');
    d.innerHTML = `<div class="drawer-head"><div class="row" style="min-width:0">${title}</div><div class="row" style="gap:4px">${headExtra}<button class="icon-btn" data-close aria-label="Закрыть">${icon('x')}</button></div></div><div class="drawer-body">${body}</div>${foot ? `<div class="drawer-foot">${foot}</div>` : ''}`;
    document.body.append(ov, d);
    const close = pushOverlay([ov, d]);
    ov.addEventListener('click', close);
    d.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
    onMount && onMount(d, close);
    return close;
  }

  function confirmDialog({ title, text, okText = 'Подтвердить', danger = false }) {
    return new Promise((resolve) => {
      let done = false;
      const close = openModal({
        title, body: `<p class="muted">${esc(text)}</p>`,
        foot: `<button class="btn" data-close>Отмена</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(okText)}</button>`,
        onMount: (m, cl) => { m.querySelector('[data-ok]').addEventListener('click', () => { done = true; cl(); resolve(true); }); },
      });
      const top = overlayStack[overlayStack.length - 1];
      const orig = top.onClose; top.onClose = () => { orig && orig(); if (!done) resolve(false); };
      void close;
    });
  }

  let popClose = null;
  function openPopover(anchor, html, { align = 'right', onMount, cls = '' } = {}) {
    closePopover();
    const pop = document.createElement('div'); pop.className = 'popover ' + cls; pop.innerHTML = html;
    document.body.appendChild(pop);
    const r = anchor.getBoundingClientRect();
    const pw = pop.offsetWidth, ph = pop.offsetHeight;
    let left = align === 'right' ? r.right - pw : r.left;
    left = Math.max(8, Math.min(left, window.innerWidth - pw - 8));
    let top = r.bottom + 6;
    if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 6);
    pop.style.left = left + 'px'; pop.style.top = top + 'px';
    const onDoc = (e) => { if (!pop.contains(e.target) && !anchor.contains(e.target)) closePopover(); };
    setTimeout(() => document.addEventListener('mousedown', onDoc), 0);
    popClose = () => { document.removeEventListener('mousedown', onDoc); pop.remove(); popClose = null; };
    pop.addEventListener('click', (e) => { if (e.target.closest('[data-close-pop]')) closePopover(); });
    onMount && onMount(pop);
    return pop;
  }
  function closePopover() { popClose && popClose(); }

  /** Меню действий: items = [{label, icon, action, danger}|'-'] */
  function openMenu(anchor, items) {
    const html = `<div class="menu">${items.map((it, i) => it === '-' ? '<div class="menu-sep"></div>' : `<button class="menu-item ${it.danger ? 'danger' : ''}" data-i="${i}">${it.icon ? icon(it.icon) : ''}${esc(it.label)}</button>`).join('')}</div>`;
    openPopover(anchor, html, { onMount: (pop) => pop.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (!b) return; closePopover(); items[+b.dataset.i].action(); }) });
  }

  /* ------------------------------ Charts ------------------------------ */
  const chartSpecs = new Map();
  let chartSeq = 0;
  /** Регистрирует график и возвращает плейсхолдер; отрисовка после монтирования по реальной ширине */
  function chart(spec) {
    const id = 'ch' + (++chartSeq);
    chartSpecs.set(id, spec);
    return `<div class="chart-slot" data-chart="${id}" style="height:${spec.height || 220}px"></div>`;
  }
  const niceMax = (v) => { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; };

  function renderChart(el) {
    const spec = chartSpecs.get(el.dataset.chart); if (!spec) return;
    const W = Math.max(el.clientWidth, 120), H = spec.height || 220;
    let svg = '';
    if (spec.type === 'line' || spec.type === 'bar' || spec.type === 'stack') svg = axisChart(spec, W, H);
    else if (spec.type === 'donut') svg = donutChart(spec, W, H);
    el.innerHTML = svg;
  }
  function axisChart(spec, W, H) {
    const pad = { l: 40, r: 8, t: 10, b: 26 };
    const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
    const labels = spec.labels; const n = labels.length;
    const fmt = spec.format || ((v) => compact(v));
    let max;
    if (spec.type === 'stack') max = Math.max(...labels.map((_, i) => spec.series.reduce((s, se) => s + se.values[i], 0)));
    else max = Math.max(...spec.series.flatMap((s) => s.values));
    let min = spec.min ?? 0;
    if (spec.type === 'line' && spec.autoMin) { const mn = Math.min(...spec.series.flatMap((s) => s.values)); min = Math.max(0, Math.floor((mn * 0.9) / 5) * 5); }
    max = niceMax(max - min) + min;
    const y = (v) => pad.t + ih - ((v - min) / (max - min)) * ih;
    let out = `<svg class="chart" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
    const range = max - min; const isNice = (st) => { const m = st / Math.pow(10, Math.floor(Math.log10(st))); return [1, 2, 2.5, 5].some((x) => Math.abs(m - x) < 1e-9) && (st >= 1 || range < 1); }; const ticks = [5, 4, 2].find((t) => isNice(range / t) && Number.isInteger(range / t)) || 4;
    for (let i = 0; i <= ticks; i++) {
      const v = min + ((max - min) * i) / ticks; const yy = y(v);
      out += `<line class="grid-line" x1="${pad.l}" x2="${W - pad.r}" y1="${yy}" y2="${yy}"/><text x="${pad.l - 8}" y="${yy + 4}" text-anchor="end">${esc(fmt(v))}</text>`;
    }
    const step = iw / n;
    const every = Math.ceil(n / Math.max(2, Math.floor(iw / 52)));
    labels.forEach((l, i) => { if (i % every === 0 || i === n - 1) out += `<text x="${pad.l + step * i + step / 2}" y="${H - 6}" text-anchor="middle">${esc(l)}</text>`; });

    if (spec.type === 'line') {
      spec.series.forEach((s, si) => {
        const pts = s.values.map((v, i) => [pad.l + step * i + step / 2, y(v)]);
        const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
        const color = s.color || `var(--chart-${si + 1})`;
        const gid = 'g' + Math.random().toString(36).slice(2, 7);
        if (spec.area !== false) out += `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".22"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><path class="area-path" d="${d} L${pts[pts.length - 1][0]} ${pad.t + ih} L${pts[0][0]} ${pad.t + ih} Z" fill="url(#${gid})"/>`;
        out += `<path class="line-path" d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
        pts.forEach((p, i) => { out += `<circle cx="${p[0]}" cy="${p[1]}" r="${i === pts.length - 1 ? 3.5 : 0}" fill="${color}" stroke="var(--surface)" stroke-width="2"/><rect x="${p[0] - step / 2}" y="${pad.t}" width="${step}" height="${ih}" fill="transparent" data-tip="${esc(labels[i])}: ${esc((spec.tipFormat || fmt)(s.values[i]))}"/>`; });
      });
    } else {
      const groups = spec.type === 'stack' ? 1 : spec.series.length;
      const bw = Math.min(28, (step * 0.62) / groups);
      labels.forEach((l, i) => {
        let acc = 0;
        spec.series.forEach((s, si) => {
          const v = s.values[i]; const color = s.color || `var(--chart-${si + 1})`;
          let x, yTop, h;
          if (spec.type === 'stack') { x = pad.l + step * i + step / 2 - bw / 2; yTop = y(acc + v); h = y(acc) - yTop; acc += v; }
          else { x = pad.l + step * i + step / 2 - (bw * groups) / 2 + si * bw; yTop = y(v); h = pad.t + ih - yTop; }
          if (h <= 0) return;
          const isTop = spec.type !== 'stack' || si === spec.series.length - 1 || spec.series.slice(si + 1).every((ss) => !ss.values[i]);
          const r = isTop ? Math.min(4, bw / 2, h) : 0;
          const dpath = r ? `M${x} ${yTop + h} V${yTop + r} Q${x} ${yTop} ${x + r} ${yTop} H${x + bw - r} Q${x + bw} ${yTop} ${x + bw} ${yTop + r} V${yTop + h} Z` : `M${x} ${yTop + h} V${yTop} H${x + bw} V${yTop + h} Z`;
          out += `<path class="bar grow-y" style="animation-delay:${i * 25}ms" d="${dpath}" fill="${color}" data-tip="${esc(l)} · ${esc(s.label)}: ${esc((spec.tipFormat || fmt)(v))}"/>`;
        });
      });
    }
    return out + '</svg>';
  }
  function donutChart(spec, W, H) {
    const size = Math.min(H, 180); const r = size / 2 - 4; const cx = size / 2, cy = size / 2; const sw = 20;
    const total = spec.items.reduce((s, it) => s + it.value, 0) || 1;
    let a0 = -Math.PI / 2;
    let out = `<svg class="chart" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle cx="${cx}" cy="${cy}" r="${r - sw / 2}" fill="none" stroke="var(--gray-soft)" stroke-width="${sw}"/>`;
    spec.items.forEach((it, i) => {
      if (!it.value) return;
      const frac = it.value / total; const a1 = a0 + frac * Math.PI * 2 - (spec.items.filter((x) => x.value).length > 1 ? 0.03 : 0);
      const rr = r - sw / 2;
      const p = (a) => [cx + rr * Math.cos(a), cy + rr * Math.sin(a)];
      const [x0, y0] = p(a0), [x1, y1] = p(a1);
      out += `<path d="M${x0} ${y0} A${rr} ${rr} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1} ${y1}" fill="none" stroke="${it.color || `var(--chart-${i + 1})`}" stroke-width="${sw}" stroke-linecap="butt" class="bar" data-tip="${esc(it.label)}: ${it.value}"/>`;
      a0 += frac * Math.PI * 2;
    });
    out += `<text x="${cx}" y="${cy + 2}" text-anchor="middle" class="donut-center">${esc(spec.center ?? total)}</text><text x="${cx}" y="${cy + 20}" text-anchor="middle">${esc(spec.centerLabel || 'всего')}</text></svg>`;
    return out;
  }
  function sparkline(values, color = 'var(--accent)', w = 96, h = 30) {
    const max = Math.max(...values), min = Math.min(...values); const rng = max - min || 1;
    const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 3 - ((v - min) / rng) * (h - 6)]);
    const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="overflow:visible"><path d="${d}" fill="none" stroke="${color}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  function drawCharts(root = document) { $$('.chart-slot', root).forEach(renderChart); }
  window.addEventListener('resize', debounce(() => drawCharts(), 120));

  // Тултипы графиков
  let tipEl = null;
  document.addEventListener('mousemove', (e) => {
    const t = e.target.closest && e.target.closest('[data-tip]');
    if (!t) { if (tipEl) { tipEl.remove(); tipEl = null; } return; }
    if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'chart-tip'; document.body.appendChild(tipEl); }
    tipEl.textContent = t.dataset.tip;
    tipEl.style.left = e.clientX + 'px'; tipEl.style.top = e.clientY + 'px';
  });


  Object.assign(P, {
    cake: '<path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8"/><path d="M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1M2 21h20M7 8v3M12 8v3M17 8v3M7 4h.01M12 4h.01M17 4h.01"/>',
    tree: '<rect x="9" y="2" width="6" height="5" rx="1"/><rect x="2" y="17" width="6" height="5" rx="1"/><rect x="16" y="17" width="6" height="5" rx="1"/><path d="M12 7v5M5 17v-3h14v3"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
    history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>',
    coins: '<circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18M7 6h1v4M16.71 13.88l.7.71-2.82 2.82"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    id: '<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="8" cy="12" r="2.5"/><path d="M14 10h4M14 14h4"/>',
    'git-branch': '<circle cx="6" cy="5" r="2.5"/><circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="8" r="2.5"/><path d="M6 7.5v9M18 10.5c0 4-6 3.5-11 6.5"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
    map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/>',
  });

  /* ------------------------------ Состояние сессии ------------------------------ */
  const state = { user: null, ref: null, unread: 0, notifs: [], lastNotifId: 0 };
  const me = () => state.user;
  const can = (p) => !!state.user && state.user.permissions.includes(p);
  const fullName = (u) => [u.last_name, u.first_name, u.middle_name].filter(Boolean).join(' ');
  /** Пол: «М» / «Ж». По отчеству (если его нет — по фамилии) подставляется сам, в форме можно исправить. */
  const GENDER = { m: 'М', f: 'Ж' };
  const guessGender = (middle, last) => { for (const [n, m, f] of [[middle, /(вич|ьич|улы|ұлы|оглы)$/, /(вна|ична|қызы|кызы|гызы)$/], [last, /(ов|ев|ёв|ин|ын|ский)$/, /(ова|ева|ёва|ина|ына|ская)$/]]) { const t = String(n || '').trim().toLowerCase(); if (!t) continue; if (f.test(t)) return 'f'; if (m.test(t)) return 'm'; } return ''; };
  const genderField = (v, req) => `<div class="field"><label>Пол</label><select class="select" name="gender"${req ? ' required' : ''}><option value="">${req ? 'Выберите…' : 'Не указан'}</option><option value="m" ${v === 'm' ? 'selected' : ''}>Мужской</option><option value="f" ${v === 'f' ? 'selected' : ''}>Женский</option></select></div>`;
  /** Пока пол не выбран вручную, он меняется вслед за отчеством. */
  const mountGender = (form) => { let own = !!form.gender.value; form.gender.addEventListener('change', () => { own = !!form.gender.value; });
    [form.middle_name, form.last_name].forEach((i) => i.addEventListener('change', () => { if (!own) form.gender.value = guessGender(form.middle_name.value, form.last_name.value); })); };
  const COLORS = ['#1D6F5F', '#5B6CD9', '#C98A2B', '#C2566B', '#3D8BB8', '#7A5BC7', '#4F8A3C', '#B5603A'];
  const colorFor = (id) => COLORS[Math.abs(+id || 0) % COLORS.length];
  /** Логотип профорганизации (Горком, ЦК): в демо — data-URL, на сервере — публичный адрес с версией. */
  // поправки 22.12: пока профорганизация не загрузила свой логотип, на аватарке — логотип Профсоюза (книга и солнце)
  const UNION_AVATAR = (window.KS_CONFIG && window.KS_CONFIG.unionLogo) || 'assets/img/rk-union-logo.png';
  const uoLogo = (o, fallback = true) => !o ? null : o.logo_url || (o.has_logo && API.base ? `${API.base}/union-orgs/${o.id}/logo?v=${o.logo_v}` : null) || (fallback ? UNION_AVATAR : null);
  const orgTitle = (u) => (u && u.union_org ? u.union_org.short_name || u.union_org.name : '');
  const avatar = (u, cls = '') => { if (u && u.union_org) { const lg = uoLogo(u.union_org); const nm = orgTitle(u); return lg ? `<span class="avatar avatar-logo ${cls}" title="${esc(nm)}"><img src="${esc(lg)}" alt=""></span>` : `<span class="avatar avatar-logo ${cls}" title="${esc(nm)}">${brandMark()}</span>`; } const name = u ? (u.full_name || (u.last_name ? fullName(u) : u.name) || '') : ''; return `<span class="avatar ${cls}" style="background:${u ? colorFor(u.id) : 'var(--text-3)'}" title="${esc(name)}">${esc(initials(name))}</span>`; };
  const roleLabel = (u) => { if (u.union_org) return (u.union_org.level === 'central' ? 'ЦК' : 'Горком') + ' · ' + (u.admin_slot === 2 ? 'Админ-2 (просмотр)' : 'Админ-1'); const r = (u.roles || []).filter((x) => x.code !== 'member').sort((a, b) => b.level - a.level)[0]; return r ? r.name : (u.member_status === 'pending' ? 'Кандидат' : 'Член Профсоюза'); };
  const ref = () => state.ref;
  const position = (id) => (state.ref ? state.ref.positions.find((p) => p.id === +id) : null);
  const category = (id) => (state.ref ? state.ref.position_categories.find((c) => c.id === +id) : null);
  const aidType = (id) => (state.ref ? state.ref.aid_types.find((t) => t.id === id) : null) || { label: '—', amount: 0, docs: [] };
  async function loadRef() { if (!state.ref) state.ref = await API.get('/ref'); return state.ref; }
  /** Сколько полных лет / месяцев прошло с даты. */
  const since = (iso) => { if (!iso) return null; const a = new Date(iso), b = new Date(); let m = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth(); if (b.getDate() < a.getDate()) m--; return { years: Math.floor(m / 12), months: m % 12, total: m }; };
  const stazh = (iso) => { const s = since(iso); if (!s) return '—'; if (s.total < 1) return 'менее месяца'; const y = s.years ? `${s.years} ${plural(s.years, 'год', 'года', 'лет')}` : ''; const m = s.months ? `${s.months} ${plural(s.months, 'месяц', 'месяца', 'месяцев')}` : ''; return [y, m].filter(Boolean).join(' '); };
  const dateRu = (iso) => iso ? new Date(String(iso).replace(' ', 'T')).toLocaleDateString('ru-RU') : '—';
  const errMsg = (e) => (e && e.message) || 'Ошибка';

  /* ------------------------------ Word: документы по утверждённым формам ------------------------------ */
  /** Блоки документа: [{right:html}|{title}|{p}|{center}|{sign:html}|{raw:html}] → HTML. */
  const WORD_CSS = "@page{size:A4;margin:2cm 1.5cm 2cm 3cm}body{font-family:'Times New Roman',serif;font-size:14pt;line-height:1.4;color:#000}.r{margin-left:45%;margin-bottom:6pt}.c{text-align:center;font-weight:bold;margin:22pt 0 12pt}.cc{text-align:center;margin:0 0 4pt}p{margin:0 0 8pt;text-align:justify}.sign{margin-top:30pt}small{font-size:10pt}table{border-collapse:collapse;width:100%}td,th{border:1px solid #000;padding:4pt;font-size:12pt;vertical-align:top}u{text-decoration:underline}";
  function wordBody(blocks) {
    return blocks.map((b) => b.right !== undefined ? `<div class="r">${b.right}</div>`
      : b.title !== undefined ? `<div class="c">${esc(b.title)}</div>`
      : b.p !== undefined ? `<p>${esc(b.p)}</p>`
      : b.center !== undefined ? `<p class="cc">${esc(b.center)}</p>`
      : b.sign !== undefined ? `<p class="sign">${b.sign}</p>` : (b.raw || '')).join('\n');
  }
  const wordHtml = (title, blocks) => `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${WORD_CSS}</style></head><body>${wordBody(blocks)}</body></html>`;
  function downloadWord(filename, blocks) {
    const blob = new Blob(['\ufeff', wordHtml(filename, blocks)], { type: 'application/msword' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename.replace(/[\\/:*?"<>|]+/g, '_') + '.doc';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  /** Печать документа без скачивания. */
  function printWord(title, blocks) {
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
    document.body.appendChild(f);
    f.contentDocument.open(); f.contentDocument.write(wordHtml(title, blocks)); f.contentDocument.close();
    setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 1500); }, 250);
  }
  function downloadText(filename, text, type = 'text/csv') {
    const blob = new Blob(['﻿', text], { type: type + ';charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  const csvCell = (v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

  /* ------------------------------ Экспорт в PDF (печать таблицы → «Сохранить как PDF») ------------------------------ */
  const PDF_CSS = `@page{size:A4 landscape;margin:12mm}.grp{font-weight:700;font-size:12pt;margin:14px 0 6px}.grp:first-of-type{margin-top:4px}table+.grp{page-break-before:auto}*{box-sizing:border-box}body{font-family:"Segoe UI",Arial,sans-serif;color:#111;font-size:10.5pt;margin:0}
    .h{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #0f5f63;padding-bottom:6px;margin-bottom:10px}
    .h b{font-size:15pt}.h small{color:#555;display:block;margin-top:2px}.brand{color:#0f5f63;font-weight:700;text-align:right;font-size:10pt}.brand span{display:block;color:#777;font-weight:400;font-size:8.5pt}
    table{width:100%;border-collapse:collapse}th,td{border:1px solid #c9d3d3;padding:4px 6px;vertical-align:top;text-align:left}th{background:#e8f3f2;font-weight:600}
    td.r,th.r{text-align:right;white-space:nowrap}tr{page-break-inside:avoid}tfoot td{font-weight:700;background:#f5f8f8}.sum{margin-top:8px;color:#333}.foot{margin-top:10px;color:#777;font-size:8.5pt}`;
  /** Таблица в PDF: открывается диалог печати, где выбирается «Сохранить как PDF». columns: [{label, right}] */
  /** groups: [{ title, rows }] — отдельная таблица под заголовком (например, по организациям: название над таблицей, а не колонкой). */
  function exportPdf(title, { subtitle = '', columns, rows = [], total = null, note = '', groups = null }) {
    const now = new Date(); const stamp = `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(2, '0')}.${now.getFullYear()}`;
    const th = columns.map((c) => `<th class="${c.right ? 'r' : ''}">${esc(c.label)}</th>`).join('');
    const body = rows.map((r) => `<tr>${r.map((v, i) => `<td class="${columns[i] && columns[i].right ? 'r' : ''}">${esc(v ?? '')}</td>`).join('')}</tr>`).join('');
    const tf = total ? `<tfoot><tr>${total.map((v, i) => `<td class="${columns[i] && columns[i].right ? 'r' : ''}">${esc(v ?? '')}</td>`).join('')}</tr></tfoot>` : '';
    const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PDF_CSS}</style></head><body>
      <div class="h"><div><b>${esc(title)}</b>${subtitle ? `<small>${esc(subtitle)}</small>` : ''}</div><div class="brand">Kasipodak<span>Цифровая система Профсоюза</span></div></div>
      ${groups ? groups.map((g) => `<div class="grp">${esc(g.title)}</div><table><thead><tr>${th}</tr></thead><tbody>${g.rows.map((r) => `<tr>${r.map((v, i) => `<td class="${columns[i] && columns[i].right ? 'r' : ''}">${esc(v ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`).join('') || '<p>Нет данных</p>'
        : `<table><thead><tr>${th}</tr></thead><tbody>${body || `<tr><td colspan="${columns.length}">Нет данных</td></tr>`}</tbody>${tf}</table>`}
      ${note ? `<div class="sum">${esc(note)}</div>` : ''}<div class="foot">Сформировано ${stamp} · записей: ${groups ? groups.reduce((n, g) => n + g.rows.length, 0) : rows.length}</div></body></html>`;
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
    document.body.appendChild(f);
    f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
    setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60000); }, 300);
    toast('В окне печати выберите «Сохранить как PDF»', 'download');
  }

  /* ------------------------------ Excel (.xlsx) без внешних библиотек ------------------------------ */
  const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const xmlEsc = (v) => String(v ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const colName = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  /** Книга Excel: sheets = [{ name, rows: [[...]], widths: [..] }], первая строка — заголовок (жирный). */
  function writeXlsx(filename, sheets) {
    const enc = new TextEncoder();
    const sheetXml = (sh) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
      + (sh.widths ? `<cols>${sh.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}"${sh.text ? ' style="2"' : ''} customWidth="1"/>`).join('')}</cols>` : '')
      + `<sheetData>${sh.rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => `<c r="${colName(ci)}${ri + 1}" t="inlineStr"${ri === 0 ? ' s="1"' : ''}><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`).join('')}</row>`).join('')}</sheetData>${sh.lists && sh.lists.length ? `<dataValidations count="${sh.lists.length}">${sh.lists.map((l) => `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" errorTitle="${xmlEsc(l.title)}" error="Выберите значение из списка" promptTitle="${xmlEsc(l.title)}" prompt="${xmlEsc(l.prompt)}" sqref="${colName(l.col)}2:${colName(l.col)}1001"><formula1>${xmlEsc(l.ref)}</formula1></dataValidation>`).join('')}</dataValidations>` : ''}</worksheet>`;
    const files = [
      ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((sh, i) => `<sheet name="${xmlEsc(sh.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`],
      ...sheets.map((sh, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(sh)]),
    ].map(([n, x]) => [enc.encode(n), enc.encode(x)]);
    const parts = []; const central = []; let off = 0;
    const u16 = (v) => [v & 255, (v >>> 8) & 255]; const u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
    for (const [name, data] of files) {
      const crc = crc32(data);
      const head = [...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)];
      parts.push(new Uint8Array(head), name, data);
      central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), name);
      off += head.length + name.length + data.length;
    }
    const cdSize = central.reduce((a, b) => a + b.length, 0);
    const end = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(cdSize), ...u32(off), ...u16(0)]);
    const blob = new Blob([...parts, ...central, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename.replace(/[\\/:*?"<>|]+/g, '_') + '.xlsx';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  /** Чтение первого листа .xlsx → массив строк (массивы значений). Только Excel 2007+ (.xlsx). */
  async function readXlsx(file) {
    if (!/\.xlsx$/i.test(file.name)) throw new Error('Загрузите файл Excel в формате .xlsx');
    const buf = new Uint8Array(await file.arrayBuffer()); const dv = new DataView(buf.buffer);
    if (dv.getUint32(0, true) !== 0x04034b50) throw new Error('Файл не похож на книгу Excel (.xlsx)');
    let eocd = -1; for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('Повреждённый файл Excel');
    const count = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true); const entries = {};
    const dec = new TextDecoder();
    for (let k = 0; k < count; k++) {
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), loff = dv.getUint32(p + 42, true);
      entries[dec.decode(buf.subarray(p + 46, p + 46 + nlen))] = { method, csize, loff }; p += 46 + nlen + xlen + clen;
    }
    const read = async (name) => {
      const e = entries[name]; if (!e) return null;
      const start = e.loff + 30 + dv.getUint16(e.loff + 26, true) + dv.getUint16(e.loff + 28, true);
      const raw = buf.subarray(start, start + e.csize);
      if (e.method === 0) return dec.decode(raw);
      if (typeof DecompressionStream === 'undefined') throw new Error('Браузер не умеет читать Excel — обновите браузер');
      const out = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
      return dec.decode(out);
    };
    const xml = (t) => new DOMParser().parseFromString(t, 'application/xml');
    const ssText = await read('xl/sharedStrings.xml');
    const shared = ssText ? Array.from(xml(ssText).getElementsByTagName('si')).map((si) => Array.from(si.getElementsByTagName('t')).map((t) => t.textContent).join('')) : [];
    // первый лист по порядку в книге
    let sheetPath = 'xl/worksheets/sheet1.xml';
    const wb = await read('xl/workbook.xml'); const rels = await read('xl/_rels/workbook.xml.rels');
    if (wb && rels) { const first = xml(wb).getElementsByTagName('sheet')[0]; const rid = first && (first.getAttribute('r:id') || first.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'));
      const rel = rid && Array.from(xml(rels).getElementsByTagName('Relationship')).find((r) => r.getAttribute('Id') === rid);
      if (rel) { const t = rel.getAttribute('Target'); sheetPath = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, ''); } }
    const sx = await read(sheetPath) || await read(Object.keys(entries).find((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)) || '');
    if (!sx) throw new Error('В книге Excel нет листов');
    const rows = [];
    for (const row of Array.from(xml(sx).getElementsByTagName('row'))) {
      const out = [];
      for (const c of Array.from(row.getElementsByTagName('c'))) {
        const ref = c.getAttribute('r') || ''; const letters = ref.replace(/\d+/g, ''); let ci = 0; for (const ch of letters) ci = ci * 26 + (ch.charCodeAt(0) - 64); ci = ci ? ci - 1 : out.length;
        const t = c.getAttribute('t'); const v = c.getElementsByTagName('v')[0]; let val = '';
        if (t === 's') val = shared[+(v && v.textContent)] ?? '';
        else if (t === 'inlineStr') val = Array.from(c.getElementsByTagName('t')).map((x) => x.textContent).join('');
        else if (t === 'b') val = v && v.textContent === '1' ? 'TRUE' : 'FALSE';
        else val = v ? (t === 'str' || t === 'e' ? v.textContent : +v.textContent) : '';
        out[ci] = val;
      }
      rows.push(Object.assign(Array.from(out, (x) => x ?? ''), { no: +row.getAttribute('r') || rows.length + 1 }));   // no — номер строки в Excel
    }
    return rows;
  }
  /** Дата из ячейки Excel: число (серийная дата) или «ДД.ММ.ГГГГ» → ГГГГ-ММ-ДД. */
  function excelDate(v) {
    if (typeof v === 'number' && v > 1000) { const d = new Date(Math.round((v - 25569) * 86400000)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; }
    const s = String(v ?? '').trim(); let m = /^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})$/.exec(s);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); return m ? m[0] : s;
  }

  /** Просмотр PDF внутри сайта, без обязательного скачивания. */
  async function viewPdf(title, { url, apiPath }) {
    let src = url;
    try { if (apiPath) src = await API.blobUrl(apiPath); } catch (e) { toast(errMsg(e), 'alert'); return; }
    const isImg = /\.(png|jpe?g)$/i.test(title);
    openModal({ title, wide: true, body: isImg ? `<img src="${esc(src)}" alt="" style="max-width:100%;border-radius:8px">` : `<iframe class="pdf-frame" src="${esc(src)}" title="${esc(title)}"></iframe>`,
      foot: `<a class="btn" href="${esc(src)}" download="${esc(title)}">${icon('download')}Скачать</a><a class="btn" href="${esc(src)}" target="_blank" rel="noopener">${icon('arrow-up-right')}Открыть в новой вкладке</a><button class="btn btn-primary" data-close>Закрыть</button>` });
    const m = $$('.modal').pop(); if (m) m.classList.add('modal-pdf');
  }

  /* ------------------------------ Роутер ------------------------------ */
  /** Стартовая страница: член Профсоюза начинает с «Мой профиль», администраторы — с «Обзора». */
  // поправки 18.12: все пользователи начинают с «Мой профиль»
  const homeRoute = () => (state.user && state.user.is_super ? 'control' : 'profile');
  function parseHash() {
    const h = location.hash.replace(/^#\/?/, '') || homeRoute();
    const [path, qs] = h.split('?');
    const parts = path.split('/').filter(Boolean);
    return { parts, query: Object.fromEntries(new URLSearchParams(qs || '')), name: parts[0] || homeRoute() };
  }
  const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };
  const setHashSilently = (h) => history.replaceState(null, '', h);

  /* ------------------------------ Модель навигации (по правам) ------------------------------ */
  function navModel() {
    const u = state.user;
    const cabinet = [
      { id: 'profile', label: 'Мой профиль', icon: 'user' },
      { id: 'dashboard', label: 'Обзор', icon: 'dashboard' },
      { id: 'announcements', label: 'Объявления', icon: 'megaphone' },
      { id: 'events', label: 'Мероприятия', icon: 'calendar' },
      { id: 'requests', label: can('requests.review') || can('requests.view') ? 'Заявки' : 'Мои заявки', icon: 'inbox' },
      { id: 'documents', label: 'Документы', icon: 'file' },
      { id: 'proposals', label: 'Предложения', icon: 'lightbulb' },
    ];
    // Главный администратор: своя панель вместо личного кабинета, остальное — все разделы управления
    if (u.is_super) return [
      { label: 'Главный администратор', logout: true, items: [{ id: 'control', label: 'Панель управления', icon: 'dashboard' }, { id: 'accounts', label: 'Учётные записи', icon: 'key' }, { id: 'profile', label: 'Мой профиль', icon: 'user' }] },
      { label: 'Организации и люди', items: [{ id: 'structure', label: 'Структура', icon: 'tree' }, { id: 'ppo', label: 'Профком', icon: 'building' }, { id: 'members', label: 'Члены профсоюза', icon: 'users' }, { id: 'requests', label: 'Заявки', icon: 'inbox' }, { id: 'analytics', label: 'Аналитика', icon: 'chart' }] },
      { label: 'Материалы', items: [...cabinet.filter((x) => ['announcements', 'events', 'documents', 'proposals'].includes(x.id)), { id: 'archive', label: 'Архив документов', icon: 'archive' }] },
      { label: 'Контроль', items: [{ id: 'admins', label: 'Роли и права', icon: 'shield' }, { id: 'audit', label: 'Журнал действий', icon: 'history' }] },
    ];
    // ЦК: «Заявки» и «Документы» убраны (поправки 18.12)
    if (u.union_org && u.union_org.level === 'central') { const drop = ['requests', 'documents']; for (let i = cabinet.length - 1; i >= 0; i--) if (drop.includes(cabinet[i].id)) cabinet.splice(i, 1); }
    if (can('birthdays.view') && (u.member_status === 'active' || can('members.view'))) cabinet.push({ id: 'birthdays', label: 'Дни рождения', icon: 'cake' });
    const manage = [];
    // «Профком» — первым: председатель ППО видит свою организацию, Горком — любую ППО своей зоны целиком
    if (can('members.manage') || can('structure.view')) manage.push({ id: 'ppo', label: 'Профком', icon: 'building' });
    if (can('members.view')) manage.push({ id: 'members', label: 'Члены профсоюза', icon: 'users' });
    if (can('structure.view')) manage.push({ id: 'structure', label: 'Структура', icon: 'tree' });
    // бухгалтер Горкома: отчёты ППО по финансам (02.01.2027); у Админ-1 они во вкладке «Заявок»
    if (finOnly()) manage.push({ id: 'submissions', label: 'Отчёты по финансам', icon: 'wallet' });
    if (can('finance.view')) manage.push({ id: 'finance', label: 'Финансы', icon: 'coins' });
    if (can('analytics.view')) manage.push({ id: 'analytics', label: 'Аналитика', icon: 'chart' });
    if (can('content.manage')) manage.push({ id: 'archive', label: 'Архив документов', icon: 'archive' });
    if (can('roles.assign')) manage.push({ id: 'admins', label: 'Администраторы', icon: 'key' });
    if (can('audit.view')) manage.push({ id: 'audit', label: 'Журнал действий', icon: 'history' });
    const groups = [{ label: 'Личный кабинет', items: cabinet, logout: true }];
    if (manage.length) groups.push({ label: 'Управление', items: manage });
    return groups;
  }

  /* ------------------------------ Оболочка ------------------------------ */
  const pages = {};
  const App = {};
  let currentRoute = null;
  let renderSeq = 0;

  function shellHTML() {
    return `
    <div class="app">
      <aside class="sidebar" id="sidebar"></aside>
      <div class="main">
        <header class="topbar" id="topbar">
          <button class="icon-btn mobile-only" data-act="open-sidebar" aria-label="Меню">${icon('menu')}</button>
          <div class="crumbs" id="crumbs"></div>
          <button class="search-trigger" data-act="palette" aria-label="Поиск">${icon('search')}<span>Поиск по системе…</span><span class="kbd">Ctrl K</span></button>
          <button class="icon-btn" data-act="theme" aria-label="Тема" title="Сменить тему">${icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon')}</button>
          <button class="icon-btn" data-act="notifs" id="bell" aria-label="Уведомления">${icon('bell')}</button>
        </header>
        ${API.demo ? `<div class="demo-bar">${icon('info', 'i-sm')}<span><b>Демо-режим.</b> Данные вымышлены и хранятся только в этом браузере. Рабочая версия подключается к серверу — см. README.</span><button class="btn btn-sm btn-ghost" data-act="demo-reset">Сбросить демо</button></div>` : ''}
        <main class="content" id="content"></main>
      </div>
      <nav class="mobile-nav" id="mobile-nav"></nav>
    </div>`;
  }

  function renderSidebar() {
    const u = state.user; const route = navRoute();
    const chipName = u.union_org ? orgTitle(u) : u.first_name + ' ' + u.last_name;
    $('#sidebar').innerHTML = `
      <a class="brand" href="#/${homeRoute()}">
        <span class="brand-mark">${brandMark()}</span>
        <span><div class="brand-name">Kasipodak</div><div class="brand-org">Цифровая система Профсоюза</div></span>
      </a>
      <nav class="nav">
        ${navModel().map((g) => `<div class="nav-label">${esc(g.label)}</div>${g.items.map((it) => `<a class="nav-item ${route === it.id ? 'active' : ''}" href="#/${it.id}">${icon(it.icon)}<span>${esc(it.label)}</span></a>`).join('')}${g.logout ? `<a class="nav-item nav-logout" href="#" data-act="logout">${icon('logout')}<span>Выйти</span></a>` : ''}`).join('')}
      </nav>
      <div class="sidebar-foot">
        ${can('members.manage') || can('roles.assign') || u.union_org ? '' : `<a class="nav-item" href="#" data-act="video">${icon('play')}<span>Как пользоваться</span></a><a class="nav-item" href="#" data-act="contact">${icon('phone')}<span>Связаться с Профкомом</span></a>`}
        <a class="user-chip" href="#/profile">${avatar(u)}<div class="meta"><div class="name">${esc(chipName)}</div><div class="role">${esc(roleLabel(u))}</div></div></a>
      </div>`;
  }

  /** Пункт меню для вложенных разделов: награждение и финансовые документы живут в «Заявках». */
  const navRoute = () => { const n = parseHash().name; return n === 'submissions' && !finOnly() ? 'requests' : n; };
  const finOnly = () => can('finreport.manage') && !can('requests.review') && !can('requests.final') && !can('requests.view');
  function renderMobileNav() {
    const route = navRoute();
    const u = state.user;
    const items = u.is_super ? [['control', 'Панель', 'dashboard'], ['accounts', 'Входы', 'key'], ['members', 'Члены', 'users']]
      : u.union_org && u.union_org.level === 'central'
      ? [['profile', 'Профиль', 'user'], ['structure', 'Структура', 'tree'], ['members', 'Члены', 'users']]
      : can('members.view')
      ? [['profile', 'Профиль', 'user'], ['requests', 'Заявки', 'inbox'], ['members', 'Члены', 'users']]
      : [['profile', 'Профиль', 'user'], finOnly() ? ['submissions', 'Отчёты', 'wallet'] : ['dashboard', 'Обзор', 'dashboard'], ['requests', 'Заявки', 'inbox']];
    $('#mobile-nav').innerHTML = items.map(([id, l, ic]) => `<a href="#/${id}" class="${route === id ? 'active' : ''}">${icon(ic)}<span>${l}</span></a>`).join('')
      + `<button data-act="notifs">${icon('bell')}<span>Уведомления</span>${state.unread ? `<span class="mn-badge">${state.unread}</span>` : ''}</button>`
      + `<button data-act="open-sidebar">${icon('menu')}<span>Меню</span></button>`;
  }

  function renderBell(pulse) {
    const b = $('#bell'); if (!b) return;
    b.innerHTML = icon('bell') + (state.unread ? `<span class="dot ${pulse ? 'pulse' : ''}"></span>` : '');
  }

  function renderCrumbs(page, ctx, data) {
    const title = typeof page.title === 'function' ? page.title(ctx, data) : page.title;
    const parent = typeof page.parent === 'function' ? page.parent(ctx, data) : page.parent;
    $('#crumbs').innerHTML = (parent ? `<a href="#/${parent[0]}" class="hide-xs">${esc(parent[1])}</a>${icon('chevron-right', 'i-sm hide-xs')}` : '') + `<b>${esc(title || '')}</b>`;
    document.title = `${title} · Kasipodak`;
  }

  const skeleton = () => `<div class="page-head"><div><div class="skeleton" style="width:220px;height:26px"></div><div class="skeleton mt-8" style="width:320px;height:14px"></div></div></div>
    <div class="grid g-3">${'<div class="card card-pad"><div class="skeleton" style="height:18px;width:60%"></div><div class="skeleton mt-16" style="height:28px;width:40%"></div></div>'.repeat(3)}</div>
    <div class="card card-pad mt-16"><div class="skeleton" style="height:180px"></div></div>`;
  const errorView = (e) => `<div class="card mt-24"><div class="empty"><span class="ico-box rose">${icon('alert', 'i-lg')}</span><h4>${e.status === 403 ? 'Нет доступа' : e.status === 404 ? 'Не найдено' : 'Не удалось загрузить данные'}</h4><p>${esc(errMsg(e))}</p><div class="mt-8"><button class="btn" data-act="retry">${icon('refresh')}Повторить</button></div></div></div>`;

  /* ------------------------------ Рендер ------------------------------ */
  async function render(opts = {}) {
    const root = $('#root');
    const ctx = parseHash();
    if (!state.user) {
      closeAllOverlays();
      const pub = pages['public:' + ctx.name] || pages['public:login'];
      root.innerHTML = '';
      await loadRef().catch(() => null);
      pub.mount(root, ctx);
      return;
    }
    if (!$('.app', root)) root.innerHTML = shellHTML();
    let page = pages[ctx.name + (ctx.parts[1] === 'new' ? '/new' : ctx.parts[1] && pages[ctx.name + '/:id'] ? '/:id' : '')] || pages[ctx.name];
    if (!page || (page.perm && ![].concat(page.perm).some((p) => can(p)))) page = pages[homeRoute() === 'control' ? 'control' : 'dashboard'];
    const routeKey = ctx.name + (page === pages[ctx.name + '/:id'] ? '/' + ctx.parts[1] : '');
    const sameRoute = routeKey === currentRoute;
    currentRoute = routeKey;
    renderSidebar(); renderMobileNav(); renderBell(opts.pulse);
    $('#sidebar').classList.remove('open'); $('.sidebar-scrim')?.remove();
    const content = $('#content');
    const seq = ++renderSeq;
    const scroll = window.scrollY;
    if (!sameRoute) { content.innerHTML = `<div class="page">${skeleton()}</div>`; window.scrollTo(0, 0); }
    renderCrumbs(page, ctx, null);
    let data = null;
    try { data = page.load ? await page.load(ctx) : null; }
    catch (e) { if (seq !== renderSeq) return; if (e.status === 401) { state.user = null; return render(); } content.innerHTML = `<div class="page">${errorView(e)}</div>`; return; }
    if (seq !== renderSeq) return; // пользователь уже ушёл на другую страницу
    chartSpecs.clear();
    renderCrumbs(page, ctx, data);
    content.innerHTML = `<div class="page">${page.render(ctx, data)}</div>`;
    if (sameRoute) { content.firstElementChild.style.animation = 'none'; window.scrollTo(0, scroll); }
    page.mount && page.mount(content, ctx, data);
    content.querySelectorAll('select[data-search]').forEach(searchSelect);
    drawCharts(content);
  }
  /** Перезагрузить данные текущей страницы без мигания. */
  const refresh = () => render({ soft: true });

  /* ------------------------------ Уведомления ------------------------------ */
  async function loadNotifications(first) {
    if (!state.user) return;
    try {
      const r = await API.get('/notifications');
      const maxId = r.items.reduce((m, n) => Math.max(m, +n.id), 0);
      const fresh = first ? [] : r.items.filter((n) => +n.id > state.lastNotifId && !n.read_at);
      state.notifs = r.items; state.unread = r.unread; state.lastNotifId = Math.max(state.lastNotifId, maxId);
      fresh.slice(0, 2).forEach((n) => toast(n.text, n.icon || 'bell'));
      renderBell(fresh.length > 0); if ($('#mobile-nav')) renderMobileNav();
    } catch (e) { /* сеть: попробуем позже */ }
  }
  setInterval(() => { if (document.visibilityState === 'visible') loadNotifications(false); }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') loadNotifications(false); });

  function notifHTML() {
    const list = state.notifs.slice(0, 30);
    return `<div class="notif-head"><b>Уведомления</b><button class="btn btn-ghost btn-sm" data-act="read-all">Прочитать все</button></div>
      <div class="notif-list">${list.length ? list.map((n) => `<div class="notif ${n.read_at ? '' : 'unread'}" data-notif="${n.id}" data-link="${esc(n.link || '')}"><span class="ico-box ${n.read_at ? '' : 'accent'}">${icon(n.icon || 'bell')}</span><div><div class="txt">${esc(n.text)}</div><div class="time">${relTime(String(n.created_at).replace(' ', 'T'))}</div></div></div>`).join('') : `<div class="empty"><span class="ico-box">${icon('bell')}</span><h4>Пока тихо</h4><p>Здесь появятся статусы заявок и новости</p></div>`}</div>`;
  }
  function bindNotif(root, close) {
    root.addEventListener('click', async (e) => {
      if (e.target.closest('[data-act="read-all"]')) { e.stopPropagation(); await API.post('/notifications/read', {}).catch(() => null); state.notifs.forEach((n) => { n.read_at = n.read_at || 'now'; }); state.unread = 0; root.querySelectorAll('.notif.unread').forEach((n) => n.classList.remove('unread')); renderBell(); renderMobileNav(); return; }
      const it = e.target.closest('[data-notif]'); if (!it) return;
      API.post('/notifications/read', { id: +it.dataset.notif }).then(() => loadNotifications(false)).catch(() => null);
      close(); if (it.dataset.link) go(it.dataset.link);
    });
  }
  function openNotifications(anchor) {
    loadNotifications(false);
    if (isMobile()) openDrawer({ title: '<b>Уведомления</b>', body: '', onMount: (d, close) => { const b = d.querySelector('.drawer-body'); b.style.padding = '0'; b.innerHTML = notifHTML(); bindNotif(b, close); } });
    else openPopover(anchor, `<div class="notif-panel">${notifHTML()}</div>`, { onMount: (p) => bindNotif(p, closePopover) });
  }

  /* ------------------------------ Глобальные действия ------------------------------ */
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  function applyTheme(mode) {
    const root = document.documentElement; root.dataset.theme = mode; delete root.dataset.skin;
    const btn = $('[data-act="theme"]'); if (btn) btn.innerHTML = icon(mode === 'dark' ? 'sun' : 'moon');
    drawCharts();
  }
  function toggleTheme() {
    const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    lsSet('kp.theme', t); applyTheme(t);
  }
  function openSidebar() {
    const sb = $('#sidebar'); sb.classList.add('open');
    const scrim = document.createElement('div'); scrim.className = 'sidebar-scrim';
    scrim.addEventListener('click', () => { sb.classList.remove('open'); scrim.remove(); });
    document.body.appendChild(scrim);
  }
  async function logout() {
    try { await API.post('/auth/logout', {}); } catch (e) { /* токен уже недействителен */ }
    API.token.set(null); state.user = null; state.notifs = []; state.unread = 0; currentRoute = null;
    location.hash = '#/login'; render();
  }
  /** Видеоинструкции для члена профсоюза. Файл загружается, только когда человек открыл окно. */
  const VIDEOS = [['kak-polzovatsya', 'Как пользоваться', '1:45'], ['vhod-s-kodom', 'Вход с кодом', '1:25']];
  function openVideos(first) {
    const src = (k, ext) => `assets/video/${k}.${ext}?v=1`;
    openModal({ title: 'Видеоинструкции', wide: true,
      body: `<div class="segmented video-tabs">${VIDEOS.map(([k, t, d]) => `<button type="button" data-v="${k}">${esc(t)} <span class="subtle num">${d}</span></button>`).join('')}</div><video class="guide-video" controls playsinline preload="none"></video>`,
      onMount: (m) => {
        const v = m.querySelector('video');
        const open = (k) => { m.querySelectorAll('[data-v]').forEach((b) => b.classList.toggle('active', b.dataset.v === k)); v.poster = src(k, 'jpg'); v.src = src(k, 'mp4'); const p = v.play(); if (p) p.catch(() => {}); };
        m.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => open(b.dataset.v)));
        open(VIDEOS.some(([k]) => k === first) ? first : VIDEOS[0][0]);
      } });
  }
  function openContact() {
    const u = state.user; const committee = (u.organization && u.organization.committee) || [];
    const c = (window.KS_CONFIG && window.KS_CONFIG.contact) || {};
    openModal({
      title: 'Связаться с Профкомом', desc: u.organization ? (u.organization.short_name || u.organization.name) : '',
      body: `${committee.length ? committee.map((p) => `<div class="row" style="gap:12px">${avatar({ id: p.id, full_name: p.name })}<div style="flex:1"><b>${esc(p.name)}</b><div class="subtle" style="font-size:12.5px">${esc(p.role)}</div></div>${p.phone ? `<a class="btn btn-sm" href="tel:${esc(p.phone)}">${icon('phone', 'i-sm')}${esc(p.phone)}</a><a class="btn btn-sm btn-primary" target="_blank" rel="noopener" href="https://wa.me/${esc(p.phone.replace(/\D/g, ''))}">${icon('message', 'i-sm')}WhatsApp</a>` : ''}</div>`).join('') : `<p class="muted">В вашей ППО пока не назначен председатель в системе.</p>`}
        ${c.name ? `<div class="callout">${icon('building')}<div><div class="t">${esc(c.name)}</div><p>${[c.phone, c.email].filter(Boolean).map(esc).join(' · ')}${c.site ? ` · <a href="${esc(c.site)}" target="_blank" rel="noopener">${esc(c.site.replace(/^https?:\/\//, ''))}</a>` : ''}</p></div></div>` : ''}
        <div class="callout">${icon('lightbulb')}<div><div class="t">Есть идея или вопрос?</div><p>Оставьте предложение — можно анонимно. Профком ответит прямо на платформе.</p></div></div>`,
      foot: `<button class="btn" data-close>Закрыть</button><a class="btn btn-primary" href="#/proposals" data-close>Оставить предложение</a>`,
    });
  }

  /* ------------------------------ Глобальный поиск ------------------------------ */
  function openPalette() {
    if ($('.palette')) return;
    const ov = document.createElement('div'); ov.className = 'overlay';
    const p = document.createElement('div'); p.className = 'palette';
    p.innerHTML = `<div class="palette-input">${icon('search', 'i-lg subtle')}<input placeholder="${can('structure.view') ? 'Найти человека, организацию, раздел…' : can('members.view') ? 'Найти человека или раздел…' : 'Найти раздел или действие…'}" aria-label="Поиск"><span class="kbd">Esc</span></div><div class="palette-results"></div><div class="palette-foot"><span><span class="kbd">↑</span> <span class="kbd">↓</span> навигация</span><span><span class="kbd">Enter</span> открыть</span></div>`;
    document.body.append(ov, p);
    const close = pushOverlay([ov, p]);
    ov.addEventListener('click', close);
    const input = $('input', p); const res = $('.palette-results', p);
    let items = []; let active = 0; let seq = 0;
    const hl = (text, q) => { if (!q) return esc(text); const i = text.toLowerCase().indexOf(q); return i < 0 ? esc(text) : esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length)); };
    const draw = (groups, q) => {
      items = groups.flatMap((g) => g[1]); active = 0; let idx = 0;
      res.innerHTML = groups.length ? groups.map(([g, list]) => `<div class="palette-group">${g}</div>` + list.map((it) => `<div class="palette-item ${idx === 0 ? 'active' : ''}" data-idx="${idx++}">${it.av ? avatar(it.av, 'sm') : `<span class="ico-box" style="width:26px;height:26px;border-radius:7px">${icon(it.icon, 'i-sm')}</span>`}<span class="t">${hl(it.t, q)}</span><span class="s">${esc(it.s)}</span></div>`).join('')).join('') : `<div class="empty"><span class="ico-box">${icon('search')}</span><h4>Ничего не найдено</h4><p>Попробуйте другой запрос</p></div>`;
    };
    const build = async () => {
      const q = input.value.trim().toLowerCase(); const my = ++seq;
      const pagesList = navModel().flatMap((g) => g.items).concat([{ id: 'requests/new', label: 'Новая заявка', icon: 'plus' }]);
      const groups = [];
      const pg = pagesList.filter((x) => !q || x.label.toLowerCase().includes(q)).map((x) => ({ t: x.label, s: 'Раздел', icon: x.icon, go: '#/' + x.id }));
      if (pg.length) groups.push(['Разделы', pg.slice(0, q ? 6 : 10)]);
      if (!q) groups.push(['Действия', [{ t: 'Подать заявку на матпомощь', s: 'Заявки', icon: 'heart', go: '#/requests/new?type=aid' }, { t: 'Оставить предложение', s: 'Предложения', icon: 'lightbulb', go: '#/proposals?compose=1' }, { t: 'Переключить тему', s: 'Интерфейс', icon: 'moon', fn: toggleTheme }]]);
      draw(groups, q);
      if (q.length >= 2 && (can('members.view') || can('structure.view'))) {
        try {
          const [m, o] = await Promise.all([can('members.view') ? API.get('/members', { q, per_page: 6 }) : { items: [] }, can('structure.view') ? API.get('/organizations', { q }) : { items: [] }]);
          if (my !== seq) return;
          if (m.items.length) groups.push(['Члены профсоюза', m.items.map((x) => ({ t: x.full_name, s: x.organization || '', av: x, go: '#/members?open=' + x.id }))]);
          if (o.items.length) groups.push(['Организации', o.items.slice(0, 6).map((x) => ({ t: x.name, s: x.territory_name || '', icon: 'building', go: (can('structure.view') ? '#/structure?org=' : '#/ppo?org=') + x.id }))]);
          draw(groups, q);
        } catch (e) { /* без результатов */ }
      }
    };
    const setActive = (i) => { const els = $$('.palette-item', res); if (!els.length) return; active = (i + els.length) % els.length; els.forEach((e) => e.classList.toggle('active', +e.dataset.idx === active)); els[active].scrollIntoView({ block: 'nearest' }); };
    const run = (i) => { const it = items[i]; if (!it) return; close(); if (it.fn) it.fn(); else go(it.go); };
    input.addEventListener('input', debounce(build, 180));
    input.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); } else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); } else if (e.key === 'Enter') { e.preventDefault(); run(active); } });
    res.addEventListener('click', (e) => { const it = e.target.closest('[data-idx]'); if (it) run(+it.dataset.idx); });
    build(); setTimeout(() => input.focus(), 30);
  }

  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]'); if (!a) return;
    const act = a.dataset.act;
    if (act === 'palette') { e.preventDefault(); openPalette(); }
    else if (act === 'theme') toggleTheme();
    else if (act === 'notifs') { e.preventDefault(); openNotifications(a); }
    else if (act === 'open-sidebar') openSidebar();
    else if (act === 'logout') { e.preventDefault(); logout(); }
    else if (act === 'contact') { e.preventDefault(); openContact(); }
    else if (act === 'video') { e.preventDefault(); openVideos(a.dataset.video); }
    else if (act === 'retry') refresh();
    else if (act === 'demo-reset') { confirmDialog({ title: 'Сбросить демо-данные?', text: 'Все изменения в демо-режиме будут удалены, вы выйдете из системы.', okText: 'Сбросить', danger: true }).then((ok) => { if (ok) { window.KSDemo.reset(); API.token.set(null); state.user = null; location.hash = '#/login'; render(); } }); }
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { if (state.user) { e.preventDefault(); if ($('.palette')) closeTopOverlay(); else openPalette(); } }
    else if (e.key === 'Escape') { if (popClose) closePopover(); else closeTopOverlay(); }
  });
  window.addEventListener('scroll', () => { const t = $('#topbar'); if (t) t.classList.toggle('scrolled', window.scrollY > 4); }, { passive: true });
  window.addEventListener('hashchange', () => { closePopover(); closeAllOverlays(); render(); });

  /* ------------------------------ Запуск ------------------------------ */
  async function setUser(user, token) {
    if (token) API.token.set(token);
    state.user = user; state.lastNotifId = 0;
    await loadRef().catch(() => null);
    loadNotifications(true);
  }
  async function boot() {
    let theme = lsGet('kp.theme');
    if (theme !== 'light' && theme !== 'dark') theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    applyTheme(theme);
    $('#root').innerHTML = `<div class="boot">${brandMark('boot-mark')}</div>`;
    if (API.token.get()) {
      try { const r = await API.get('/auth/me'); await setUser(r.user); } catch (e) { if (e.status !== 401) toast(errMsg(e), 'alert'); API.token.set(null); }
    }
    if (state.user && /^#\/(login|register|forgot|reset)/.test(location.hash)) location.hash = '#/' + homeRoute();
    render();
  }
  /** Обновить данные текущего пользователя (после правки профиля, смены ролей). */
  async function reloadMe() { const r = await API.get('/auth/me'); state.user = r.user; return r.user; }

  /**
   * Выбор из длинного списка с поиском (поправки 16.12: 261 ППО — «колбаса»).
   * Обычный <select data-search> заменяется кнопкой и окном с полем поиска; значение пишется обратно в select
   * и вызывается 'change', поэтому существующие обработчики работают без изменений.
   */
  function searchSelect(sel) {
    if (sel.dataset.enhanced || sel.options.length < 8) return;
    sel.dataset.enhanced = '1'; sel.hidden = true;
    const box = document.createElement('div'); box.className = 'ss'; sel.after(box);
    const label = () => (sel.selectedOptions[0] || sel.options[0] || {}).textContent || '';
    box.innerHTML = `<button type="button" class="select ss-btn"><span class="ss-val"></span></button><div class="ss-pop" hidden><input class="input ss-q" type="search" placeholder="Поиск по названию…" autocomplete="off"><div class="ss-list" role="listbox"></div><div class="ss-empty subtle" hidden>Ничего не найдено</div></div>`;
    const btn = box.querySelector('.ss-btn'), pop = box.querySelector('.ss-pop'), q = box.querySelector('.ss-q'), list = box.querySelector('.ss-list'), none = box.querySelector('.ss-empty');
    const setVal = () => { box.querySelector('.ss-val').textContent = label(); };
    const draw = () => {
      const f = q.value.trim().toLowerCase().replace(/ё/g, 'е');
      const opts = [...sel.options].filter((o) => !f || o.textContent.toLowerCase().replace(/ё/g, 'е').includes(f));
      list.innerHTML = opts.slice(0, 300).map((o) => `<button type="button" class="ss-opt ${o.value === sel.value ? 'active' : ''}" data-v="${esc(o.value)}">${esc(o.textContent)}</button>`).join('');
      none.hidden = opts.length > 0;
    };
    const close = () => { pop.hidden = true; document.removeEventListener('mousedown', outside); };
    const outside = (e) => { if (!box.contains(e.target)) close(); };
    btn.addEventListener('click', () => { if (!pop.hidden) return close(); pop.hidden = false; q.value = ''; draw(); q.focus(); document.addEventListener('mousedown', outside); });
    q.addEventListener('input', draw);
    q.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); if (e.key === 'Enter') { e.preventDefault(); list.querySelector('.ss-opt')?.click(); } });
    list.addEventListener('click', (e) => { const o = e.target.closest('.ss-opt'); if (!o) return; sel.value = o.dataset.v; setVal(); close(); sel.dispatchEvent(new Event('change', { bubbles: true })); });
    setVal();
  }

  Object.assign(App, {
    icon, brandMark, esc, fmtDate, fmtShort, fmtTime, fmtDateTime, relTime, money, compact, plural, initials, shortName, firstName, debounce, $, $$, isMobile,
    STATUS, MEMBER_STATUS, statusBadge, PW_RULE, pwProblem, ticketNo, ticketOwn, aidType, position, category, ref, loadRef, MONTHS, MONTHS_NOM, MONTHS_FULL, WEEKDAYS, since, stazh, dateRu, errMsg,
    state, me, can, fullName, searchSelect, GENDER, guessGender, genderField, mountGender, avatar, uoLogo, orgTitle, colorFor, roleLabel, toast, openModal, openDrawer, confirmDialog, openPopover, closePopover, openMenu, closeTopOverlay, closeAllOverlays,
    chart, sparkline, drawCharts, downloadWord, printWord, wordBody, wordHtml, downloadText, csvCell, exportPdf, writeXlsx, readXlsx, excelDate, viewPdf, go, homeRoute, render, refresh, parseHash, setHashSilently, pages, openContact, toggleTheme,
    boot, setUser, reloadMe, logout, loadNotifications,
  });
  window.App = App;
})();
