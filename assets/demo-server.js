/* ==========================================================================
   KasipodakSystem — ДЕМО-СЕРВЕР для GitHub Pages.
   Повторяет контракт настоящего API (backend/src/routes.php) и те же правила
   доступа, но хранит данные в браузере. Используется ТОЛЬКО когда в config.js
   не задан apiBase. В рабочем режиме этот файл не участвует.
   ========================================================================== */
(function () {
  'use strict';
  const REF = window.KS_REF;
  const KEY = 'ks.demo.v19'; // v18: пол, бухгалтеры Горкома, статистика; // v17: награждение и финансовые документы; // v16: главный администратор; // v15: поправки 24.12; // v13: поправки 21.12; // v12: страницы Горкома и ЦК (Админ-1/Админ-2), справочник районов по списку заказчика; // v5: заявления о вступлении/удержании через профком, руководитель организации, заявления ППО → Горком
  const files = new Map(); // id → {url, name, mime} — вложения заявок живут до перезагрузки, файлы архива — в IndexedDB
  let idb = null;
  const idbOpen = () => idb || (idb = new Promise((res) => { try { const r = indexedDB.open('ks.demo.files', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch (e) { res(null); } }));
  const idbPut = (key, blob) => idbOpen().then((d) => d && new Promise((res) => { const t = d.transaction('files', 'readwrite'); t.objectStore('files').put(blob, key); t.oncomplete = res; t.onerror = res; }));
  const idbGet = (key) => idbOpen().then((d) => d && new Promise((res) => { const t = d.transaction('files', 'readonly'); const g = t.objectStore('files').get(key); g.onsuccess = () => res(g.result || null); g.onerror = () => res(null); }));
  let db = null;
  const parseG = (v) => { const t = String(v || '').trim().toLowerCase(); return !t ? null : ['m', 'м', 'муж', 'мужской'].includes(t) ? 'm' : ['f', 'ж', 'жен', 'женский'].includes(t) ? 'f' : '?'; };
  const guessG = (middle, last) => { for (const [n, m, f] of [[middle, /(вич|ьич|улы|ұлы|оглы)$/, /(вна|ична|қызы|кызы|гызы)$/], [last, /(ов|ев|ёв|ин|ын|ский)$/, /(ова|ева|ёва|ина|ына|ская)$/]]) { const t = String(n || '').trim().toLowerCase(); if (!t) continue; if (f.test(t)) return 'f'; if (m.test(t)) return 'm'; } return null; };
  const gender = (b) => { const g = parseG(b.gender); if (g === '?') throw new E(422, 'Пол: укажите М или Ж', { gender: 'М или Ж' }); return g || guessG(b.middle_name, b.last_name); };

  const PERMS = {
    member: ['content.view', 'birthdays.view'],
    // роли Профкома — только статус (решения принимает Председатель Профкома)
    ppo_committee: ['content.view', 'birthdays.view'], revision_chair: ['content.view', 'birthdays.view'],
    revision_member: ['content.view', 'birthdays.view'], labor_inspector: ['content.view', 'birthdays.view'],
    ppo_admin: ['members.view', 'members.manage', 'members.import', 'birthdays.view', 'requests.review', 'content.manage', 'content.view', 'analytics.view', 'finance.view', 'finance.manage'],
    // поправки 18.12: Горком и ЦК — страницы профорганизаций, Админ-1 управляет, Админ-2 (аппарат) только смотрит
    city_admin: ['members.view', 'members.manage', 'members.import', 'requests.view', 'requests.review', 'requests.final', 'content.manage', 'content.view', 'roles.assign', 'analytics.view', 'structure.view', 'structure.manage', 'organizations.manage', 'audit.view', 'finance.audit'],
    city_accountant: ['finreport.manage'],   // бухгалтер Горкома: отчёты ППО по финансам (02.01.2027)
    city_viewer: ['members.view', 'requests.view', 'content.view', 'analytics.view', 'structure.view', 'finance.audit'],
    republic_admin: ['members.view', 'content.manage', 'content.view', 'roles.assign', 'analytics.view', 'structure.view', 'structure.manage', 'organizations.manage', 'audit.view', 'finance.audit'],
    republic_viewer: ['members.view', 'content.view', 'analytics.view', 'structure.view', 'finance.audit'],
    super_admin: ['system.admin', 'members.view', 'members.manage', 'members.import', 'requests.view', 'requests.review', 'requests.final', 'content.manage', 'content.view', 'roles.assign', 'analytics.view', 'structure.view', 'structure.manage', 'organizations.manage', 'audit.view', 'finance.audit'],
  };
  const isSuper = (u) => u.roles.some((r) => r.code === 'super_admin');
  const ROLES = [
    { code: 'member', name: 'Член профсоюза', level: 0, scope_type: 'organization' },
    { code: 'ppo_admin', name: 'Председатель Профкома', level: 2, scope_type: 'organization' },
    { code: 'ppo_committee', name: 'Член Профкома', level: 1, scope_type: 'organization' },
    { code: 'revision_chair', name: 'Председатель Ревизионной комиссии Профкома', level: 1, scope_type: 'organization' },
    { code: 'revision_member', name: 'Член Ревизионной комиссии Профкома', level: 1, scope_type: 'organization' },
    { code: 'labor_inspector', name: 'Технический инспектор по охране труда', level: 1, scope_type: 'organization' },
    { code: 'city_admin', name: 'Горком — Админ-1', level: 3, scope_type: 'territory' },
    { code: 'city_accountant', name: 'Бухгалтер Горкома', level: 2, scope_type: 'territory' },
    { code: 'city_viewer', name: 'Горком — Админ-2 (просмотр)', level: 3, scope_type: 'territory' },
    { code: 'republic_admin', name: 'ЦК — Админ-1', level: 4, scope_type: 'global' },
    { code: 'republic_viewer', name: 'ЦК — Админ-2 (просмотр)', level: 4, scope_type: 'global' },
    { code: 'super_admin', name: 'Главный администратор', level: 9, scope_type: 'global' },
  ];
  const PERM_NAMES = {
    'finreport.manage': 'Отчёты по финансам ППО: приём и правка (бухгалтер Горкома)',
    'system.admin': 'Управление системой: все учётные записи, входы профорганизаций, состояние сервера',
    'members.view': 'Просмотр членов профсоюза', 'members.manage': 'Управление членами', 'members.import': 'Массовый импорт членов',
    'structure.view': 'Просмотр структуры', 'structure.manage': 'Управление территориальной структурой', 'organizations.manage': 'Добавление и правка организаций',
    'roles.assign': 'Назначение ролей', 'birthdays.view': 'Дни рождения', 'finance.view': 'Просмотр финансов', 'finance.manage': 'Внесение финансовых операций', 'finance.audit': 'Просмотр финансов ППО своей зоны',
    'requests.review': 'Рассмотрение заявок', 'requests.view': 'Просмотр заявок своей зоны', 'requests.final': 'Решение по матпомощи (Горком)', 'content.manage': 'Публикация материалов и архив', 'content.view': 'Просмотр материалов ППО', 'analytics.view': 'Аналитика', 'audit.view': 'Журнал действий',
  };
  const FIN_CATS = [['income', 'Членские профсоюзные взносы'], ['income', 'Средства вышестоящей организации'], ['income', 'Спонсорская и благотворительная помощь'], ['income', 'Прочие поступления'],
    ['expense', 'Материальная (благотворительная) помощь'], ['expense', 'Культурно-массовые мероприятия'], ['expense', 'Спортивные мероприятия, спартакиада'],
    ['expense', 'Поздравления и подарки'], ['expense', 'Обучение профактива'], ['expense', 'Отчисления вышестоящей организации'], ['expense', 'Канцелярские и хозяйственные расходы'], ['expense', 'Прочие расходы']];

  /* ------------------------------------------------------------ utils */
  class E extends Error { constructor(status, msg, fields) { super(msg); this.status = status; this.fields = fields; } }
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const nowStr = () => { const d = new Date(); return `${ymd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
  const today = () => ymd(new Date());
  const daysAgo = (n) => { const d = new Date(Date.now() - n * 864e5); return `${ymd(d)} ${pad(9 + (n % 8))}:${pad((n * 7) % 60)}:00`; };
  let seedN = 61; const rnd = () => ((seedN = (seedN * 16807) % 2147483647) / 2147483647); const pick = (a) => a[Math.floor(rnd() * a.length)];
  const nextId = (t) => (db[t].reduce((m, r) => Math.max(m, r.id || 0), 0) + 1);
  const normPhone = (p) => { let d = String(p || '').replace(/\D/g, ''); if (d.length === 11 && (d[0] === '8' || d[0] === '7')) d = '7' + d.slice(1); if (d.length === 10) d = '7' + d; return d.length === 11 ? '+' + d : ''; };
  const PW_RULE = 'Пароль должен содержать не менее 8 символов, включая буквы и цифры';
  const pwProblem = (p) => (!p || p.length < 8 || !/\d/.test(p) || !/\p{L}/u.test(p)) ? PW_RULE : null;
  /** Профбилет «01 01 000001» (поправки 14.12): код Профсоюза + код региона организации + порядковый номер в регионе — как Tickets на сервере. */
  const UNION_CODE = '01';
  const REGION_CODES = { 'Астана': '01', 'Алматы': '02', 'Шымкент': '03', 'Абайская область': '04', 'Акмолинская область': '05', 'Актюбинская область': '06', 'Алматинская область': '07',
    'Атырауская область': '08', 'Западно-Казахстанская область': '09', 'Жамбылская область': '10', 'Жетысуская область': '11', 'Карагандинская область': '12', 'Костанайская область': '13',
    'Кызылординская область': '14', 'Мангистауская область': '15', 'Павлодарская область': '16', 'Северо-Казахстанская область': '17', 'Туркестанская область': '18', 'Улытауская область': '19', 'Восточно-Казахстанская область': '20' };
  const regionCode = (d, orgId) => { const o = d.orgs.find((x) => x.id === +orgId); const t = o && d.territories.find((x) => x.id === o.territory_id); const root = t && d.territories.find((x) => x.id === +String(t.path).split('/').filter(Boolean)[0]); return (root && REGION_CODES[root.name]) || '00'; };
  const ownTicket = (raw) => { const v = String(raw || '').replace(/\s+/g, ''); return /^\d{10}$/.test(v) ? v : null; };
  const prevTicketText = (raw) => { const v = String(raw || '').replace(/\s+/g, ' ').trim(); return v ? v.toUpperCase().slice(0, 20) : null; };
  const issueTicket = (d0, orgId) => { const d = d0 || db; const pre = UNION_CODE + regionCode(d, orgId); d.ticketSeq = d.ticketSeq && typeof d.ticketSeq === 'object' ? d.ticketSeq : {}; let t;
    do { d.ticketSeq[pre] = (d.ticketSeq[pre] || 0) + 1; t = pre + String(d.ticketSeq[pre]).padStart(6, '0'); } while (d.users.some((x) => x.ticket_number === t)); return t; };
  const req = (o, k, label) => { const v = o[k]; if (v === undefined || v === null || String(v).trim() === '') throw new E(422, `Заполните поле «${label}»`, { [k]: 'Обязательно' }); return String(v).trim(); };
  const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(new Date(s));

  /* ------------------------------------------------------------ seed */
  function seed() {
    seedN = 61;
    const d = { users: [], roles: [], orgs: [], unionOrgs: [], orgHistory: [], territories: [], requests: [], history: [], announcements: [], events: [], regs: [], proposals: [], votes: [], documents: [], archive: [], notifications: [], fin: [], finCats: [], subs: [], subHist: [], audit: [], mh: [], sessions: {}, ticketSeq: 0 };
    const paths = {};
    REF.territories.forEach((t) => { paths[t.id] = (t.parent_id ? paths[t.parent_id] : '/') + t.id + '/'; d.territories.push({ ...t, path: paths[t.id] }); });
    d.territories.push({ id: 301, parent_id: null, level: 'region', name: 'Первичные профсоюзные организации', kind: 'central_ppo', path: '/301/' });
    const T = (name) => d.territories.find((t) => t.name === name).id;
    const orgs = [
      ['Школа-лицей № 1 (демо)', 2, 'район Есиль'], ['Ясли-сад «Айгөлек» (демо)', 1, 'район Есиль'], ['Школа-гимназия № 2 (демо)', 2, 'район Сарыарка'],
      ['Высший колледж (демо)', 4, 'район Сарыарка'], ['Средняя школа № 3 (демо)', 2, 'район Алматы'], ['Ясли-сад «Балапан» (демо)', 1, 'район Нұра'],
      ['Средняя школа № 4 (демо)', 2, 'район Байқоңыр'], ['Дворец школьников (демо)', 6, 'район Сарайшық'], ['Средняя школа № 5 (демо)', 2, 'Бостандыкский район'],
      ['Колледж (демо)', 4, 'Медеуский район'], ['Средняя школа № 6 (демо)', 2, 'г. Караганда'], ['Средняя школа № 7 (демо)', 2, 'Туранский район'],
    ];
    orgs.forEach(([name, type, terr], i) => d.orgs.push({ id: i + 1, name, short_name: name, director_name: i === 0 ? 'Сарсенова Гульмира Ерлановна' : null, type_id: type, territory_id: T(terr), bin: null, address: i === 0 ? 'улица Кенесары, № 40' : null, office: null, phone: null, email: null, has_ppo: 1, is_active: 1, created_at: daysAgo(900) }));
    // профсоюзные организации выше ППО (данные заказчика, поправки 18.12)
    d.unionOrgs.push({ id: 1, level: 'central', territory_id: null, name: 'Казахстанский отраслевой Профсоюз работников просвещения, науки и высшего образования', short_name: 'Казахстанский отраслевой Профсоюз работников просвещения, науки и высшего образования',
      name_kz: 'Қазақстандық салалық оқу-ағарту, ғылым және жоғары білім қызметкерлерінің салалық Кәсіподағы', bin: '600500022478', kind_label: 'Отраслевой профсоюз', city: 'Астана', street: 'проспект Абая', house: '38', office: '315', phone: '8-7172-21-04-54', email: null, member_since: null, member_text: 'Қазақстан Республикасы Кәсіподақтар Федерациясының мүшелік ұйымы', logo_url: null, is_active: 1 });
    d.unionOrgs.push({ id: 2, level: 'oblast', territory_id: T('Астана'), name: 'ОО «Профсоюз работников образования города Астаны»', short_name: 'Профсоюз работников образования города Астаны',
      name_kz: 'Астана қаласының білім беру қызметкерлерінің Кәсіподағы', head_name: 'Ахметов Серик Болатович', bin: '000240005304', kind_label: 'Областная профсоюзная организация (столица, город республиканского значения)', city: 'Астана', street: 'проспект Абая', house: '38', office: '401', phone: '8-7172-21-10-84', email: null, member_since: '2000-02-20', member_text: null, logo_url: null, is_active: 1 });
    d.finCats = FIN_CATS.map(([type, name], i) => ({ id: i + 1, type, name, is_system: 1 }));
    const FF = ['Айгуль', 'Динара', 'Гульнар', 'Асель', 'Жанар', 'Сауле', 'Мадина', 'Алия', 'Айжан', 'Назира', 'Елена', 'Ольга', 'Камила', 'Ботагоз', 'Индира', 'Татьяна', 'Ляззат', 'Анара', 'Дана', 'Аружан'];
    const FM = ['Ерлан', 'Арман', 'Нурлан', 'Данияр', 'Бауыржан', 'Тимур', 'Сергей', 'Асхат', 'Ержан', 'Руслан'];
    const LL = ['Сейткали', 'Ахметова', 'Жумабаева', 'Касымова', 'Нурпеисова', 'Абенова', 'Тулеуова', 'Иванова', 'Омарова', 'Бекова', 'Садыкова', 'Есенова', 'Калиева', 'Ким', 'Утепова', 'Байжанова', 'Смагулова', 'Рахимова', 'Искакова', 'Шарипова', 'Аманжолова', 'Досова'];
    const commonPos = ['Учитель начальных классов', 'Учитель математики', 'Учитель казахского языка и литературы', 'Учитель русского языка и литературы', 'Учитель английского языка', 'Учитель истории', 'Учитель физической культуры', 'Учитель биологии', 'Воспитатель', 'Педагог-психолог', 'Социальный педагог', 'Помощник воспитателя', 'Библиотекарь', 'Бухгалтер', 'Медицинская(ий) сестра (брат)', 'Заместитель директора', 'Педагог дополнительного образования', 'Уборщик служебных помещений', 'Повар', 'Методист', 'Учитель-логопед', 'Преподаватель', 'Сторож'];
    const posId = (n) => (REF.positions.find((p) => p.name === n) || REF.positions[0]).id;
    const addUser = (o) => {
      const id = d.users.length + 1;
      d.users.push({ id, email: o.email, phone: o.phone, password: o.password || 'Demo1234', is_blocked: false, failed: 0, created_at: o.created_at || daysAgo(400), last_login_at: null,
        last_name: o.last, first_name: o.first, middle_name: o.middle || null, gender: guessG(o.middle, o.last), on_leave: !!o.leave, birth_date: o.birth, organization_id: o.org, position_id: o.pos,
        member_status: o.status || 'active', ticket_number: issueTicket(d, o.org), union_joined_at: o.union || null,
        joined_current_at: o.status === 'pending' ? null : (o.joined || o.union), left_at: null, previous_member: !!o.prev, previous_ticket: o.prevTicket || null, dues_deduction: o.status !== 'pending' });
      d.roles.push({ id: d.roles.length + 1, user_id: id, code: 'member', scope_type: 'organization', scope_id: o.org });
      return id;
    };
    const demo = (email, last, first, middle, birth, org, pos, union, role) => {
      const id = addUser({ email, phone: '+7700000' + String(d.users.length + 1).padStart(4, '0'), last, first, middle, birth, org, pos: posId(pos), union, joined: union });
      if (role) d.roles.push({ id: d.roles.length + 1, user_id: id, ...role });
      return id;
    };
    const thisYear = new Date().getFullYear(); const m = new Date().getMonth() + 1;
    demo('member@demo.kz', 'Сейткали', 'Айгуль', 'Маратовна', `1991-${pad(m)}-${pad(Math.min(28, new Date().getDate() + 3))}`, 1, 'Учитель начальных классов', '2019-09-01');
    demo('ppo@demo.kz', 'Зейнуллина', 'Самал', 'Сериковна', '1984-03-14', 1, 'Учитель казахского языка и литературы', '2010-09-01', { code: 'ppo_admin', scope_type: 'organization', scope_id: 1 });
    demo('kasymova@demo.kz', 'Касымова', 'Жанар', 'Болатовна', '1987-11-02', 1, 'Бухгалтер', '2014-02-10'); // рядовой член профсоюза (отдельной финансовой роли больше нет)
    // вход профорганизации: вместо ФИО — наименование, без профбилета и без членства
    const orgAccount = (email, uo, code, scope_type, scope_id) => {
      const id = d.users.length + 1; const U = d.unionOrgs.find((x) => x.id === uo);
      d.users.push({ id, email, phone: '+7700000' + String(id).padStart(4, '0'), password: 'Demo1234', is_blocked: false, failed: 0, created_at: daysAgo(400), last_login_at: null,
        last_name: U.short_name, first_name: '', middle_name: null, birth_date: null, organization_id: null, position_id: null, union_org_id: uo, member_status: 'org', ticket_number: null,
        union_joined_at: null, joined_current_at: null, left_at: null, previous_member: false, previous_ticket: null, dues_deduction: false });
      d.roles.push({ id: d.roles.length + 1, user_id: id, code, scope_type, scope_id });
      return id;
    };
    orgAccount('city@demo.kz', 2, 'city_admin', 'territory', T('г. Астана'));
    orgAccount('republic@demo.kz', 1, 'republic_admin', 'global', null);
    for (let i = 0; i < 140; i++) {
      const male = rnd() < 0.2; const org = i < 36 ? 1 : 1 + Math.floor(rnd() * 12);
      let last = pick(LL); if (male) last = last.replace(/ова$/, 'ов').replace(/ева$/, 'ев');
      const union = `${2003 + Math.floor(rnd() * 22)}-${pad(1 + Math.floor(rnd() * 12))}-${pad(1 + Math.floor(rnd() * 27))}`;
      addUser({ email: `user${i}@demo.kz`, phone: '+7701' + String(1000000 + i), last, first: male ? pick(FM) : pick(FF), middle: male ? 'Ерланович' : pick(['Маратовна', 'Сериковна', 'Канатовна', 'Болатовна']),
        birth: `19${66 + Math.floor(rnd() * 34)}-${pad(1 + Math.floor(rnd() * 12))}-${pad(1 + Math.floor(rnd() * 28))}`, org, leave: i % 17 === 5, pos: posId(pick(commonPos)),
        union, joined: union, status: i % 29 === 7 ? 'pending' : 'active', created_at: daysAgo(Math.floor(rnd() * 300)) });
    }
    // состав Профкома демо-ППО: члены Профкома, Ревком, техинспектор по ОТ (роли — только статус)
    const o1 = d.users.filter((x) => x.organization_id === 1 && x.member_status === 'active' && x.id > 5);
    [['ppo_committee', 0], ['ppo_committee', 1], ['ppo_committee', 2], ['ppo_committee', 3], ['revision_chair', 4], ['revision_member', 5], ['revision_member', 6], ['labor_inspector', 7]]
      .forEach(([code, k]) => o1[k] && d.roles.push({ id: d.roles.length + 1, user_id: o1[k].id, code, scope_type: 'organization', scope_id: 1 }));
    // заявки
    const aid = REF.aid_types;
    const orgMembers = d.users.filter((u) => u.organization_id === 1 && u.member_status === 'active' && u.id > 5);
    // профком (id 2) отправляет в Горком, Горком (id 4) одобряет или отказывает
    [[orgMembers[0], 0, 'pending', 2], [orgMembers[1], 2, 'review', 5], [orgMembers[2], 1, 'paid', 60], [orgMembers[3], 3, 'paid', 120], [orgMembers[4], 0, 'rejected', 90], [orgMembers[5], 2, 'approved', 9], [orgMembers[8], 3, 'sent', 3]].forEach(([u, t, st, age], i) => {
      const id = i + 1; const created = daysAgo(age); const sent = daysAgo(Math.max(0, age - 1)); const decided = daysAgo(Math.max(0, age - 2));
      const r = { id, user_id: u.id, organization_id: 1, type: 'aid', aid_type: aid[t].id, amount: aid[t].amount, reason: 'Прошу оказать благотворительную помощь в связи с указанным основанием.', status: st, created_at: created, updated_at: created, files: [] };
      d.requests.push(r);
      d.history.push({ request_id: id, status: 'pending', comment: 'Заявка создана', actor_id: u.id, created_at: created });
      if (st === 'review') d.history.push({ request_id: id, status: 'review', comment: null, actor_id: 2, created_at: sent });
      if (['sent', 'approved', 'paid', 'rejected'].includes(st)) { Object.assign(r, { sent_at: sent, sent_by: 2, petition: 'Профком ходатайствует об оказании благотворительной помощи члену Профсоюза.' }); d.history.push({ request_id: id, status: 'sent', comment: 'Рассмотрено на заседании Профкома', actor_id: 2, created_at: sent }); }
      if (['approved', 'paid', 'rejected'].includes(st)) { const rej = st === 'rejected'; Object.assign(r, { decided_at: decided, decided_by: 4, reject_reason: rej ? 'Не приложен лист временной нетрудоспособности' : null }); d.history.push({ request_id: id, status: rej ? 'rejected' : 'approved', comment: rej ? 'Не приложен лист временной нетрудоспособности' : 'Одобрено Горкомом', actor_id: 4, created_at: decided }); }
      if (st === 'paid') d.history.push({ request_id: id, status: 'paid', comment: 'Перечислено на карту', actor_id: 4, created_at: daysAgo(Math.max(0, age - 6)) });
    });
    const ann = [['Заседание Профкома', 'Повестка: рассмотрение ходатайств на благотворительную помощь, план мероприятий на декабрь. Начало в 15:30, кабинет 214.', 'Собрания', true, 1],
      ['Новогодние подарки для детей членов Профсоюза', 'До 10 декабря передайте данные детей до 14 лет председателю Профкома.', 'Социальная поддержка', true, 3],
      ['Обновлено Положение о благотворительной помощи', 'С 1 января 2026 года действует новая редакция (Постановление № 7 п. 7 от 19.12.2025). Текст — в разделе «Документы».', 'Документы', false, 8]];
    ann.forEach(([title, body, tag, pinned, age], i) => d.announcements.push({ id: i + 1, scope_type: 'organization', scope_id: 1, title, body, tag, pinned, author_id: 2, created_at: daysAgo(age) }));
    d.announcements.push({ id: 4, scope_type: 'territory', scope_id: T('г. Астана'), title: 'Городская спартакиада работников образования', body: 'Приглашаем команды ППО Астаны. Заявки принимаются до начала соревнований.', tag: 'Спорт', pinned: false, event_date: ymd(new Date(Date.now() + 9 * 864e5)), author_id: 4, created_at: daysAgo(4) });
    const fut = (n, h) => { const x = new Date(Date.now() + n * 864e5); return `${ymd(x)} ${pad(h)}:00:00`; };
    [['Заседание Профкома', 'Заседание коллегиального органа', fut(6, 15), 'Кабинет 214', 30], ['Семинар: трудовые права педагога', 'Обучение', fut(12, 16), 'Онлайн', 80], ['Спартакиада', 'Спорт', fut(19, 10), 'Спортзал', 40], ['Новогодний утренник', 'Поздравления', fut(28, 11), 'Актовый зал', 120], ['Посещение театра', 'Общее', daysAgo(15), 'Театр', 45]]
      .forEach(([title, category, starts_at, place, capacity], i) => d.events.push({ id: i + 1, scope_type: 'organization', scope_id: 1, title, category, starts_at, place, description: '', capacity, author_id: 2, created_at: daysAgo(30) }));
    orgMembers.slice(0, 14).forEach((u, i) => d.regs.push({ event_id: 1 + (i % 4), user_id: u.id }));
    d.proposals.push({ id: 1, to_type: 'organization', to_id: 1, organization_id: 1, user_id: orgMembers[6].id, anon: true, text: 'Предлагаю организовать в учительской зону отдыха с кулером и удобными креслами.', status: 'review', reply: 'Обсудим с администрацией школы.', created_at: daysAgo(4) });
    d.proposals.push({ id: 2, to_type: 'organization', to_id: 1, organization_id: 1, user_id: orgMembers[7].id, anon: false, text: 'Давайте проведём весной выезд на природу для членов Профсоюза с семьями.', status: 'new', reply: null, created_at: daysAgo(10) });
    orgMembers.slice(0, 9).forEach((u) => d.votes.push({ proposal_id: 1, user_id: u.id }));
    d.documents.push({ id: 1, scope_type: 'global', scope_id: null, category: 'aid_rules', lang: 'ru', title: 'Положение об оказании благотворительной помощи членам профсоюза', description: 'Утверждено на заседании Исполкома Профсоюза работников образования города Астаны, Постановление № 7 п. 7 от «19» декабря 2025 г. Вступает в силу с 1 января 2026 г.', public_url: 'assets/docs/polozhenie-matpomoshch-ru.pdf', created_at: daysAgo(340) });
    d.documents.push({ id: 2, scope_type: 'global', scope_id: null, category: 'aid_rules', lang: 'kz', title: 'Кәсіподақ мүшелеріне қайырымдылық көмек көрсету туралы ереже', description: 'Астана қаласы білім беру қызметкерлері кәсіподағы Атқару комитетінің отырысында бекітілген, 2025 жылғы 19 желтоқсандағы № 7 қаулы, 7-тармақ.', public_url: 'assets/docs/polozhenie-matpomoshch-kz.pdf', created_at: daysAgo(340) });
    d.documents.push({ id: 3, scope_type: 'global', scope_id: null, category: 'award_rules', lang: 'ru', title: 'Положение о наградах Профсоюза работников образования города Астаны', description: 'Утверждено на заседании Исполкома Профсоюза работников образования города Астаны, Постановление № 3 п. 3 от «25» июня 2020 г.', public_url: 'assets/docs/polozhenie-o-nagradah-ru.pdf', created_at: nowStr() });
    // финансы ППО №1 за 12 месяцев (демо)
    for (let k = 11; k >= 0; k--) {
      const dt = new Date(); dt.setDate(1); dt.setMonth(dt.getMonth() - k);
      const day = (n) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(Math.min(n, 28))}`;
      if (k === 0 && new Date().getDate() < 5) continue;
      d.fin.push({ id: d.fin.length + 1, unit_type: 'organization', unit_id: 1, type: 'income', amount: 180000 + Math.round(rnd() * 20) * 1000, op_date: day(5), category_id: 1, purpose: 'Членские взносы за месяц', comment: null, created_by: 2, created_at: daysAgo(k * 30) });
      const ex = [[5, 'Благотворительная помощь члену Профсоюза', 60000], [6, 'Мероприятие для коллектива', 45000], [8, 'Поздравления юбиляров', 25000], [10, 'Отчисления в городской профсоюз', 54000], [11, 'Канцелярские товары', 8000]];
      ex.forEach(([cat, purpose, base], j) => { if (rnd() < 0.65 || j === 3) d.fin.push({ id: d.fin.length + 1, unit_type: 'organization', unit_id: 1, type: 'expense', amount: base + Math.round(rnd() * 10) * 1000, op_date: day(8 + j * 4), category_id: cat, purpose, comment: null, created_by: 2, created_at: daysAgo(k * 30) }); });
    }
    orgAccount('city2@demo.kz', 2, 'city_viewer', 'territory', T('г. Астана'));
    orgAccount('republic2@demo.kz', 1, 'republic_viewer', 'global', null);
    const root = orgAccount('admin@demo.kz', 1, 'super_admin', 'global', null);
    Object.assign(d.users.find((x) => x.id === root), { union_org_id: null, last_name: 'Администратор', first_name: 'Главный' });
    d.announcements.push({ id: 5, scope_type: 'global', scope_id: null, title: 'Пленум ЦК Профсоюза', body: 'Повестка: итоги года и план работы. Председателей Горкомов и Обкомов просим подтвердить участие.', tag: 'Заседание коллегиального органа', pinned: false, event_date: ymd(new Date(Date.now() + 20 * 864e5)), author_id: 5, created_at: daysAgo(2) });
    // прошедшие — чтобы был виден архив
    d.announcements.push({ id: 6, scope_type: 'territory', scope_id: T('г. Астана'), title: 'Обучающий семинар для председателей Профкомов', body: 'Темы: ведение протоколов, оформление материальной помощи, работа в ЦСП.', tag: 'Обучение', pinned: false, event_date: ymd(new Date(Date.now() - 12 * 864e5)), author_id: 4, created_at: daysAgo(25) });
    d.announcements.push({ id: 7, scope_type: 'organization', scope_id: 1, title: 'Отчётное собрание ППО', body: 'Собрание прошло в актовом зале. Спасибо всем, кто пришёл.', tag: 'Собрания', pinned: false, event_date: ymd(new Date(Date.now() - 30 * 864e5)), author_id: 2, created_at: daysAgo(45) });
    d.proposals.push({ id: 3, organization_id: 0, user_id: 2, anon: false, to_type: 'territory', to_id: T('Астана'), text: 'Предлагаем провести семинар для председателей Профкомов по ведению протоколов.', status: 'new', reply: null, created_at: daysAgo(3) });
    d.proposals.push({ id: 4, organization_id: 0, user_id: 4, anon: false, to_type: 'global', to_id: null, text: 'Предлагаем утвердить единый образец заявления на благотворительную помощь для всех Горкомов.', status: 'review', reply: 'Рассмотрим на заседании Президиума.', created_at: daysAgo(6) });
    // аппарат Горкома: своя ППО, бухгалтер принимает отчёты школ (02.01.2027)
    d.orgs.push({ id: d.orgs.length + 1, name: 'Первичная организация аппарата Профсоюза работников образования города Астаны', short_name: 'ППО аппарата Горкома', director_name: 'Ахметов Серик Болатович', type_id: 10, territory_id: T('район Байқоңыр'), bin: null, address: 'Абая, № 38', office: null, phone: null, email: null, has_ppo: 1, is_active: 1, created_at: daysAgo(3) });
    const BUH = demo('buh@demo.kz', 'Оспанова', 'Гульмира', 'Кайратовна', '1979-04-17', d.orgs.length, 'Бухгалтер', '2012-03-01', { code: 'city_accountant', scope_type: 'territory', scope_id: T('Астана') });
    // ходатайства о награждении и отчёт по финансам (30.12)
    { const y = new Date().getFullYear() - 1; const up = d.unionOrgs[1]; const ph = (id) => { const x = d.users.find((z) => z.id === id); return [x.last_name, x.first_name, x.middle_name].filter(Boolean).join(' '); };
      const sub = (o, h) => { const id = d.subs.length + 1; d.subs.push({ id, organization_id: 1, created_by: 2, decided_at: null, decided_by: null, decision_comment: null, deleted_at: null, year: null, sent_at: null, ...o }); h.forEach(([status, comment, actor_id, age]) => d.subHist.push({ submission_id: id, status, comment, actor_id, created_at: daysAgo(age) })); };
      [[orgMembers[9], 'gramota', 'Грамота', 'teacher', 'approved', 110], [orgMembers[10], 'letter', 'Благодарственное письмо', 'pension', 'sent', 2]].forEach(([m, award, label, occasion, status, age]) => sub({ kind: 'award', title: `${label} — ${ph(m.id)}`, doc_date: daysAgo(age).slice(0, 10), status, created_at: daysAgo(age), updated_at: daysAgo(age), sent_at: daysAgo(age), ...(status === 'approved' ? { decided_at: daysAgo(age - 3), decided_by: 4 } : {}),
        data: { org: d.orgs[0].name, chair: ph(2), award, occasion, note: null, date: daysAgo(age).slice(0, 10), member_id: m.id, member: ph(m.id), position: (REF.positions.find((p) => p.id === m.position_id) || {}).name || '', upper: up.short_name, head: up.head_name } }, [['draft', 'Документ создан', 2, age], ['sent', null, 2, age], ...(status === 'approved' ? [['approved', null, 4, age - 3]] : [])]));
      sub({ kind: 'fin_report', title: `Отчёт по финансам за ${y} год`, year: y, doc_date: `${y}-12-31`, status: 'approved', created_at: daysAgo(300), updated_at: daysAgo(297), sent_at: daysAgo(300), decided_at: daysAgo(297), decided_by: BUH,
        data: { org: d.orgs[0].name, chair: ph(2), year: y, held: 2460000, paid: 2460000, opening: 120000, rest: null, culture: 480000, aid: 240000, sport: 150000, tour: 90000, camp: 60000, office: 75000, other: 40000, director: d.orgs[0].director_name } }, [['draft', 'Документ создан', 2, 300], ['sent', null, 2, 300], ['approved', null, BUH, 297]]);
      const act = d.users.filter((x) => x.organization_id === 1 && x.member_status === 'active'); const n = (f) => act.filter(f).length; const ped = (x) => (REF.positions.find((p) => p.id === x.position_id) || {}).group === 'Педагоги';
      sub({ kind: 'stat_form', title: `Статистические сведения на 01.12.${y}`, year: y, doc_date: `${y}-12-01`, status: 'sent', created_at: daysAgo(4), updated_at: daysAgo(4), sent_at: daysAgo(4),
        data: { org: d.orgs[0].name, chair: ph(2), date: `${y}-12-01`, director: d.orgs[0].director_name, total: act.length + 6, members: act.length, pedagogues: n((x) => !x.on_leave && ped(x)), others: n((x) => !x.on_leave && !ped(x)), leave: n((x) => x.on_leave), men: n((x) => x.gender === 'm'), women: n((x) => x.gender === 'f'),
          youth: n((x) => x.birth_date > `${y - 35}-12-01`), accepted: 4, first_time: 2, left: 1, left_move: 1, left_will: 0, exp40: 1 } }, [['draft', 'Документ создан', 2, 4], ['sent', null, 2, 4]]); }
    d.notifications.push({ id: 1, user_id: 1, text: 'Добро пожаловать в Kasipodak! Это демо-режим: данные хранятся только в вашем браузере.', link: '#/profile', icon: 'info', read_at: null, created_at: nowStr() });
    d.notifications.push({ id: 2, user_id: 2, text: 'Новых заявлений на вступление: ' + d.users.filter((u) => u.organization_id === 1 && u.member_status === 'pending').length, link: '#/members?status=pending', icon: 'user-plus', read_at: null, created_at: nowStr() });
    return d;
  }

  function load() { if (db) return db; try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) { db = null; } if (!db || !db.users) { db = seed(); save(); } return db; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* квота */ } }

  /* ------------------------------------------------------------ access (как backend/src/Core/Access.php) */
  const terr = (id) => db.territories.find((t) => t.id === +id);
  const org = (id) => db.orgs.find((o) => o.id === +id);
  const orgPath = (id) => { const o = org(id); return o ? (terr(o.territory_id) || {}).path || '' : ''; };
  const userRoles = (uid) => db.roles.filter((r) => r.user_id === uid).map((r) => { const R = ROLES.find((x) => x.code === r.code); return { ...r, name: R.name, level: R.level, permissions: PERMS[r.code], territory_path: r.scope_type === 'territory' ? (terr(r.scope_id) || {}).path : null }; });
  const can = (u, p) => u.roles.some((r) => r.permissions.includes(p));
  const need = (u, p) => { if (!can(u, p)) throw new E(403, 'Недостаточно прав'); };
  const zones = (u, p) => { const z = { global: false, central: false, paths: [], orgs: [], territories: [] }; u.roles.forEach((r) => { if (!r.permissions.includes(p)) return; if (r.scope_type === 'global') z.global = true; else if (r.scope_type === 'territory') { z.paths.push(r.territory_path); z.territories.push(r.scope_id); } else z.orgs.push(r.scope_id); });
    // поправки 22.12: ЦК ведёт только свои филиалы и ППО, остальное — за членскими организациями
    if (z.global && !isSuper(u) && ['structure.manage', 'organizations.manage'].includes(p)) { z.global = false; z.central = true; z.paths.push(...db.territories.filter((t) => !t.parent_id && ['branches', 'central_ppo'].includes(t.kind)).map((t) => t.path)); }
    return z; };
  const canOrg = (u, p, oid) => { if (!oid) return false; const z = zones(u, p); if (z.global || z.orgs.includes(+oid)) return true; const path = orgPath(oid); return z.paths.some((x) => path.startsWith(x)); };
  const canTerr = (u, p, tid) => { const z = zones(u, p); if (z.global) return true; const t = terr(tid); return !!t && z.paths.some((x) => t.path.startsWith(x)); };
  const canScope = (u, p, type, id) => type === 'global' ? zones(u, p).global : type === 'territory' ? canTerr(u, p, id) : canOrg(u, p, id);
  const levelIn = (u, type, id) => {
    let max = -1;
    u.roles.forEach((r) => {
      if (!r.permissions.includes('roles.assign')) return;
      const path = type === 'territory' ? (terr(id) || {}).path : type === 'organization' ? orgPath(id) : null;
      const covers = r.scope_type === 'global' || (r.scope_type === 'territory' && type !== 'global' && path && path.startsWith(r.territory_path)) || (r.scope_type === 'organization' && type === 'organization' && r.scope_id === +id);
      if (covers) max = Math.max(max, r.level);
    });
    return max;
  };
  const scopeName = (type, id) => type === 'global' ? 'Вся республика' : type === 'territory' ? (terr(id) || {}).name : ((org(id) || {}).short_name || (org(id) || {}).name);
  const audit = (u, action, entity, entity_id, details) => db.audit.push({ id: db.audit.length + 1, user_id: u ? u.id : null, action, entity, entity_id, details: details || null, ip: 'demo', created_at: nowStr() });
  const notify = (uid, text, link, icon) => db.notifications.push({ id: nextId('notifications'), user_id: uid, text, link, icon: icon || 'bell', read_at: null, created_at: nowStr() });
  const notifyAdmins = (orgId, perm, text, link, icon) => db.roles.filter((r) => r.scope_type === 'organization' && r.scope_id === orgId && PERMS[r.code].includes(perm) && r.code !== 'member').forEach((r) => notify(r.user_id, text, link, icon));

  /* ------------------------------------------------------------ shapes */
  const fullName = (u) => [u.last_name, u.first_name, u.middle_name].filter(Boolean).join(' ');
  const posOf = (id) => REF.positions.find((p) => p.id === +id);
  const catOf = (id) => REF.position_categories.find((c) => c.id === +id);
  const orgAddr = (o) => { const ids = (terr(o.territory_id) || {}).path.split('/').filter(Boolean).map((x) => terr(x)); const [street, house] = parseAddr(o.address);
    const reg = ids[0]; const city = ids.find((t) => t.level === 'city'); const dist = ids.find((t) => t.level === 'district');
    return { bin: o.bin || null, address: o.address || null, office: o.office || null, phone: o.phone || null, email: o.email || null, region_name: reg && reg.kind === 'oblast' ? reg.name : null,
      district_name: dist ? dist.name : null, city_name: city ? city.name.replace(/^г\. /, '') : (reg && reg.kind === 'city_republican' ? reg.name : null), street, house }; };
  const UO_LEVELS = { central: 'ЦК', oblast: 'Обком', city: 'Горком', district: 'Райком' };
  const yearsSince = (d) => { if (!d) return null; const a = new Date(d), n = new Date(); let y = n.getFullYear() - a.getFullYear(); if (n.getMonth() < a.getMonth() || (n.getMonth() === a.getMonth() && n.getDate() < a.getDate())) y--; return y; };
  /** Вышестоящая организация для ППО и новых профорганизаций: Райком → Горком/Обком → ЦК. */
  const upperForTerr = (tid) => { const ids = String((terr(tid) || {}).path || '').split('/').filter(Boolean).map(Number).reverse(); for (const id of ids) { const x = db.unionOrgs.find((y) => y.territory_id === id && y.is_active); if (x) return x.short_name || x.name; } const c0 = db.unionOrgs.find((x) => x.level === 'central') || {}; return c0.short_name || c0.name || 'ЦК Профсоюза'; };
  const upperRowTerr = (tid) => { const ids = String((terr(tid) || {}).path || '').split('/').filter(Boolean).map(Number).reverse(); for (const id of ids) { const x = db.unionOrgs.find((y) => y.territory_id === id && y.is_active); if (x) return x; } return db.unionOrgs.find((x) => x.level === 'central'); };
  const orgBodies = (oid) => { const by = (code) => db.roles.filter((r) => r.scope_type === 'organization' && r.scope_id === oid && r.code === code).map((r) => fullName(db.users.find((x) => x.id === r.user_id))); return { members: by('ppo_committee'), krk_chair: by('revision_chair')[0] || null, krk: by('revision_member') }; };
  const upperUO = (o) => { if (o.level === 'central') return 'Федерация профсоюзов Республики Казахстан'; if (o.level !== 'oblast' && o.territory_id) { const ids = terr(o.territory_id).path.split('/').filter(Boolean).map(Number).filter((x) => x !== o.territory_id).reverse(); for (const id of ids) { const u = db.unionOrgs.find((x) => x.territory_id === id && x.is_active); if (u) return u.short_name; } } return (db.unionOrgs.find((x) => x.level === 'central') || {}).short_name; };
  const shapeUO = (o) => o && ({ ...o, upper_name: upperUO(o), level_label: o.level === 'oblast' && (terr(o.territory_id) || {}).kind === 'city_republican' ? 'Горком' : UO_LEVELS[o.level] || '', territory_name: o.territory_id ? (terr(o.territory_id) || {}).name : null, member_years: yearsSince(o.member_since), has_logo: !!o.logo_url });
  const parseAddr = (a) => { const m = /^(.*?),\s*№\s*(.+)$/.exec(a || ''); return m ? [m[1], m[2]] : [a || null, null]; };
  function publicUser(u) {
    const o = org(u.organization_id); const p = posOf(u.position_id);
    return {
      id: u.id, email: u.email, phone: u.phone, last_name: u.last_name, first_name: u.first_name, middle_name: u.middle_name, birth_date: u.birth_date,
      member_status: u.member_status, ticket_number: u.ticket_number, union_joined_at: u.union_joined_at, joined_current_at: u.joined_current_at, left_at: u.left_at,
      previous_member: u.previous_member, dues_deduction: u.dues_deduction,
      organization: o ? { id: o.id, name: o.name, short_name: o.short_name, director_name: o.director_name || null, type_id: o.type_id, territory_id: o.territory_id, type_name: REF.organization_types.find((t) => t.id === o.type_id).name, territory_name: terr(o.territory_id).name, upper_name: upperForTerr(o.territory_id), upper_head: (upperRowTerr(o.territory_id) || {}).head_name || null, bodies: orgBodies(o.id), ...orgAddr(o), committee: db.roles.filter((r) => r.scope_type === 'organization' && r.scope_id === o.id && r.code === 'ppo_admin').map((r) => { const x = db.users.find((y) => y.id === r.user_id); return { id: x.id, name: fullName(x), role: 'Председатель / администратор ППО', phone: x.phone }; }) } : null,
      position: p ? { id: p.id, name: p.name, category_id: p.category_id, category: catOf(p.category_id).name_ru } : null,
      union_org: shapeUO(db.unionOrgs.find((x) => x.id === u.union_org_id)), is_super: isSuper(u), admin_slot: u.union_org_id ? (u.roles.some((r) => /_viewer$/.test(r.code)) ? 2 : 1) : null,
      roles: u.roles.map((r) => ({ id: r.id, code: r.code, name: r.name, level: r.level, scope_type: r.scope_type, scope_id: r.scope_id, scope_name: scopeName(r.scope_type, r.scope_id) })),
      permissions: [...new Set(u.roles.flatMap((r) => r.permissions))], two_factor: { enabled: !!(db.users.find((x) => x.id === u.id) || {}).totp, required: false, mail: false }, created_at: u.created_at,
    };
  }
  function shapeMember(u) {
    const o = org(u.organization_id) || {}; const p = posOf(u.position_id); const c = p && catOf(p.category_id);
    return { id: u.id, last_name: u.last_name, first_name: u.first_name, middle_name: u.middle_name, full_name: fullName(u), member_status: u.member_status, ticket_number: u.ticket_number,
      organization_id: u.organization_id, organization: o.short_name || o.name, organization_full: o.name, territory: (terr(o.territory_id) || {}).name,
      position_id: u.position_id, position: p && p.name, registry_category: c && c.name_ru, registry_category_id: c && c.id,
      email: u.email, phone: u.phone, birth_date: u.birth_date, gender: u.gender || null, on_leave: !!u.on_leave, is_blocked: !!u.is_blocked, union_joined_at: u.union_joined_at, joined_current_at: u.joined_current_at, left_at: u.left_at,
      previous_member: !!u.previous_member, previous_ticket: u.previous_ticket, dues_deduction: !!u.dues_deduction, last_login_at: u.last_login_at, created_at: u.created_at };
  }
  const aidT = (id) => REF.aid_types.find((t) => t.id === id);
  const REVIEWED_NOTE = 'Ваше заявление рассмотрено. Для ознакомления и подписания необходимых документов обратитесь, пожалуйста, в Профком вашей организации.';
  const shapeReq = (r) => { const u = db.users.find((x) => x.id === r.user_id); const t = r.aid_type && aidT(r.aid_type); const o = org(r.organization_id) || {};
    return { id: r.id, user_id: r.user_id, type: r.type, aid_type: r.aid_type, aid_label: t ? t.label : null, amount: r.amount, amount_note: t ? t.amount_note : null, reason: r.reason, status: r.status,
      applicant: fullName(u), position: (posOf(u.position_id) || {}).name, organization: o.short_name || o.name, organization_id: r.organization_id, created_at: r.created_at, updated_at: r.updated_at,
      withdrawn: r.status === 'rejected' && !r.decided_at && !r.reject_reason,
      status_label: r.status === 'rejected' && !r.decided_at && !r.reject_reason ? 'Отозвана' : (r.type !== 'aid' && r.status === 'approved') ? 'Подтверждено' : STATUS[r.status], reviewed_note: !(r.status === 'rejected' && !r.decided_at && !r.reject_reason) && ['approved', 'rejected', 'paid'].includes(r.status) ? REVIEWED_NOTE : null, sent_at: r.sent_at || null, decided_at: r.decided_at || null, reject_reason: r.reject_reason || null }; };

  /* ------------------------------------------------------------ handlers */
  const R = [];
  const on = (m, p, fn) => R.push([m, new RegExp('^' + p.replace(/\{(\w+)\}/g, '(?<$1>\\d+)') + '$'), fn]);
  const me = (ctx) => { if (!ctx.user) throw new E(401, 'Требуется вход в систему'); return ctx.user; };
  const issue = (uid) => { const t = 'demo_' + Math.random().toString(36).slice(2) + Date.now().toString(36); db.sessions[t] = uid; return t; };
  const loadMember = (u, id, perm) => { const m = db.users.find((x) => x.id === +id); if (!m || !canOrg(u, perm, m.organization_id)) throw new E(404, 'Участник не найден'); return m; };
  const STATUS = { pending: 'Новая', review: 'На рассмотрении в профкоме', sent: 'Отправлена в Горком', approved: 'Одобрена', paid: 'Выплачено', rejected: 'Отказано' };

  on('GET', '/health', () => ({ ok: true, demo: true }));
  on('GET', '/ref', () => ({ position_categories: REF.position_categories, positions: REF.positions, organization_types: REF.organization_types, aid_types: REF.aid_types, aid_rule: REF.aid_rule, aid_deadline: REF.aid_deadline, aid_limits: REF.aid_limits }));
  on('GET', '/ref/territories', (c) => ({ items: db.territories.filter((t) => c.q.parent_id ? t.parent_id === +c.q.parent_id : !t.parent_id).map(({ id, parent_id, level, kind, name }) => ({ id, parent_id, level, kind, name })) }));
  on('GET', '/ref/organizations', (c) => {
    let list = db.orgs.filter((o) => o.is_active);
    if (c.q.type_id) list = list.filter((o) => o.type_id === +c.q.type_id);
    if (c.q.territory_id) { const p = terr(c.q.territory_id).path; list = list.filter((o) => terr(o.territory_id).path.startsWith(p)); }
    if (c.q.q) list = list.filter((o) => o.name.toLowerCase().includes(c.q.q.toLowerCase()));
    return { items: list.slice(0, 50).map((o) => ({ id: o.id, name: o.name, short_name: o.short_name, type_id: o.type_id, territory: terr(o.territory_id).name })) };
  });

  on('POST', '/auth/login', (c) => {
    const login = String(c.b.login || '').trim().toLowerCase(); const ph = normPhone(login);
    const u = db.users.find((x) => x.email === login || (ph && x.phone === ph));
    if (!u || u.password !== c.b.password) { if (u) { u.failed = (u.failed || 0) + 1; if (u.failed >= 5) u.locked_until = Date.now() + 9e5; } throw new E(401, 'Неверный логин или пароль'); }
    if (u.locked_until && u.locked_until > Date.now()) throw new E(429, 'Аккаунт временно заблокирован из-за неудачных попыток входа. Попробуйте через 15 минут.');
    if (u.is_blocked) throw new E(403, 'Аккаунт заблокирован. Обратитесь в Профком.');
    // в демо код по умолчанию не спрашивается (чтобы входить одной кнопкой), но Authenticator можно подключить в профиле
    if (u.totp && !(u.devices || []).includes(c.b.device)) return { step: 'totp', ticket: openCh(u.id), can_mail: false };
    return finish(u);
  });
  /* ---------- вход с кодом: настоящие коды Google Authenticator считаются прямо в браузере ---------- */
  const challenges = new Map();
  const openCh = (uid, secret) => { const t = 'ch' + Math.random().toString(36).slice(2) + Date.now(); challenges.set(t, { uid, secret, tries: 0 }); return t; };
  const chOf = (t) => { const x = challenges.get(t); if (!x || x.tries >= 5) throw new E(410, 'Время на ввод кода вышло. Войдите заново.'); return x; };
  const finish = (u) => { u.failed = 0; u.last_login_at = nowStr(); const full = { ...u, roles: userRoles(u.id) }; audit(full, 'auth.login', 'user', u.id); return { token: issue(u.id), user: publicUser(full) }; };
  const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const totpMatch = async (secret, code) => {
    const c6 = String(code || '').replace(/\D/g, ''); if (c6.length !== 6) throw new E(422, 'Введите 6 цифр кода', { code: '6 цифр' });
    const bits = [...secret].map((ch) => B32.indexOf(ch).toString(2).padStart(5, '0')).join(''); const key = new Uint8Array(Math.floor(bits.length / 8)).map((_, i) => parseInt(bits.slice(i * 8, i * 8 + 8), 2));
    const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']); const now = Math.floor(Date.now() / 30000);
    for (const s of [now, now - 1, now + 1]) { const m = new DataView(new ArrayBuffer(8)); m.setUint32(4, s); const h = new Uint8Array(await crypto.subtle.sign('HMAC', k, m.buffer)); const o = h[19] & 15;
      if (String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, '0') === c6) return true; }
    return false; };
  const badCode = () => { throw new E(422, 'Код не подошёл. Проверьте цифры или дождитесь следующего кода.', { code: 'Неверный код' }); };
  const rawMe = (c) => { const u = me(c); return db.users.find((x) => x.id === u.id); };
  const confirmMe = async (c) => { const u = rawMe(c); if (u.password !== c.b.password) throw new E(422, 'Пароль указан неверно', { password: 'Неверно' }); if (u.totp && !(await totpMatch(u.totp, c.b.code))) throw new E(422, 'Код из приложения не подошёл', { code: 'Неверно' }); return u; };
  on('POST', '/auth/login/code', async (c) => { const x = chOf(c.b.ticket); const u = db.users.find((y) => y.id === x.uid); if (!(await totpMatch(u.totp, c.b.code))) { x.tries++; badCode(); }
    challenges.delete(c.b.ticket); const out = finish(u); if (c.b.remember) { out.device = 'dev' + Math.random().toString(36).slice(2); u.devices = [...(u.devices || []), out.device]; } return out; });
  on('POST', '/auth/login/mail', () => { throw new E(403, 'В демо-режиме письма не отправляются'); });
  on('POST', '/auth/2fa/setup', async (c) => { const u = await confirmMe(c); const secret = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => B32[b & 31]).join(''); return { ticket: openCh(u.id, secret), secret, uri: 'otpauth://totp/' + encodeURIComponent('Kasipodak демо:' + u.email) + '?secret=' + secret + '&issuer=Kasipodak' }; });
  on('POST', '/auth/2fa/enable', async (c) => { const u = rawMe(c); const x = chOf(c.b.ticket); if (x.uid !== u.id || !x.secret) throw new E(403, 'Недостаточно прав'); if (!(await totpMatch(x.secret, c.b.code))) { x.tries++; badCode(); } challenges.delete(c.b.ticket); u.totp = x.secret; u.devices = []; audit(u, 'auth.2fa_on', 'user', u.id); return { ok: true }; });
  on('POST', '/auth/2fa/disable', async (c) => { const u = await confirmMe(c); u.totp = null; u.devices = []; audit(u, 'auth.2fa_off', 'user', u.id); return { ok: true }; });
  on('POST', '/auth/logout', (c) => { delete db.sessions[c.token]; return { ok: true }; });
  on('GET', '/auth/me', (c) => ({ user: publicUser(me(c)) }));
  on('POST', '/auth/password/forgot', () => ({ ok: true, message: 'Если такой email зарегистрирован, мы отправили на него ссылку для смены пароля. (В демо-режиме письма не отправляются.)' }));
  on('POST', '/auth/password/reset', () => { throw new E(400, 'В демо-режиме восстановление пароля по ссылке недоступно'); });
  on('POST', '/auth/password/change', (c) => { const u = me(c); const raw = db.users.find((x) => x.id === u.id); if (raw.password !== c.b.current) throw new E(422, 'Текущий пароль указан неверно'); const p = pwProblem(c.b.password); if (p) throw new E(422, p); raw.password = c.b.password; audit(u, 'auth.password_changed', 'user', u.id); return { ok: true }; });
  on('POST', '/auth/register', (c) => {
    const b = c.b; const f = {};
    ['last_name', 'first_name'].forEach((k) => { f[k] = req(b, k, k === 'last_name' ? 'Фамилия' : 'Имя'); if (!/^[\p{L}\-'\s]+$/u.test(f[k])) throw new E(422, 'ФИО может содержать только буквы'); });
    const bd = req(b, 'birth_date', 'Дата рождения'); if (!isDate(bd) || bd > ymd(new Date(Date.now() - 16 * 365.25 * 864e5)) || bd < '1930-01-01') throw new E(422, 'Некорректная дата рождения', { birth_date: 'Неверно' });
    const email = req(b, 'email', 'Email').toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new E(422, 'Некорректный email', { email: 'Неверно' });
    const phone = normPhone(req(b, 'phone', 'Телефон')); if (!phone) throw new E(422, 'Укажите телефон в формате +7 7XX XXX XX XX', { phone: 'Неверно' });
    const p = pwProblem(b.password); if (p) throw new E(422, p, { password: p });
    const o = org(b.organization_id); if (!o) throw new E(422, 'Выберите организацию из списка', { organization_id: 'Не найдена' });
    if (o.type_id !== +b.organization_type_id) throw new E(422, 'Организация не относится к выбранному виду', { organization_id: 'Несоответствие' });
    if (!catOf(b.registry_category_id)) throw new E(422, 'Выберите реестр из списка', { registry_category_id: 'Обязательно' });
    if (!posOf(b.position_id)) throw new E(422, 'Выберите должность из списка', { position_id: 'Не найдена' });
    if (posOf(b.position_id).category_id !== +b.registry_category_id) throw new E(422, 'Должность не относится к выбранному реестру', { position_id: 'Не из этого реестра' });
    const prevTicket = b.previous_member && b.previous_ticket ? prevTicketText(b.previous_ticket) : null;
    if (!b.consent) throw new E(422, 'Необходимо согласие на сбор и обработку персональных данных', { consent: 'Обязательно' });
    if (b.previous_member && !isDate(b.union_joined_at)) throw new E(422, 'Укажите дату первого вступления в Профсоюз', { union_joined_at: 'Обязательно' });
    if (db.users.some((x) => x.email === email)) throw new E(409, 'Пользователь с таким email уже зарегистрирован', { email: 'Занят' });
    if (db.users.some((x) => x.phone === phone)) throw new E(409, 'Пользователь с таким телефоном уже зарегистрирован', { phone: 'Занят' });
    const id = nextId('users');
    db.users.push({ id, email, phone, password: b.password, is_blocked: false, failed: 0, created_at: nowStr(), last_name: f.last_name, first_name: f.first_name, middle_name: (b.middle_name || '').trim() || null, gender: gender(b), on_leave: false,
      birth_date: bd, organization_id: o.id, position_id: +b.position_id, member_status: 'pending', ticket_number: issueTicket(db, o.id), union_joined_at: b.previous_member ? b.union_joined_at : null,
      joined_current_at: null, left_at: null, previous_member: !!b.previous_member, previous_ticket: prevTicket, dues_deduction: false });
    db.roles.push({ id: nextId('roles'), user_id: id, code: 'member', scope_type: 'organization', scope_id: o.id });
    db.mh.push({ user_id: id, organization_id: o.id, event: 'applied', note: b.previous_member ? 'Ранее состоял(а) в Профсоюзе' : null, created_at: nowStr() });
    notifyAdmins(o.id, 'members.manage', `Новое заявление на вступление: ${f.last_name} ${f.first_name}`, '#/members?status=pending', 'user-plus');
    const full = { ...db.users.find((x) => x.id === id), roles: userRoles(id) };
    return { token: issue(id), user: publicUser(full) };
  });

  // профиль
  on('GET', '/profile', (c) => { const u = me(c); return { profile: shapeMember(db.users.find((x) => x.id === u.id)), user: publicUser(u), history: db.mh.filter((h) => h.user_id === u.id).slice().reverse() }; });
  on('PATCH', '/profile', (c) => {
    const u = me(c); const raw = db.users.find((x) => x.id === u.id);
    if (['last_name', 'first_name', 'birth_date', 'gender', 'on_leave', 'organization_id'].some((k) => k in c.b)) throw new E(403, 'ФИО, дату рождения, пол и организацию может изменить только Профком');
    if ('email' in c.b) { const e = String(c.b.email).trim().toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new E(422, 'Некорректный email'); if (db.users.some((x) => x.email === e && x.id !== u.id)) throw new E(409, 'Этот email уже используется'); raw.email = e; }
    if ('phone' in c.b) { const p = normPhone(c.b.phone); if (!p) throw new E(422, 'Некорректный телефон'); if (db.users.some((x) => x.phone === p && x.id !== u.id)) throw new E(409, 'Этот телефон уже используется'); raw.phone = p; }
    if ('middle_name' in c.b) raw.middle_name = String(c.b.middle_name || '').trim() || null;
    if ('position_id' in c.b) { if (!posOf(c.b.position_id)) throw new E(422, 'Выберите должность из списка'); if (c.b.registry_category_id && posOf(c.b.position_id).category_id !== +c.b.registry_category_id) throw new E(422, 'Должность не относится к выбранному реестру'); raw.position_id = +c.b.position_id; }
    audit(u, 'profile.update', 'user', u.id, { fields: Object.keys(c.b) });
    return { profile: shapeMember(raw), user: publicUser({ ...raw, roles: userRoles(u.id) }), history: [] };
  });
  on('POST', '/profile/rejoin', (c) => { const u = me(c); const raw = db.users.find((x) => x.id === u.id); if (raw.member_status !== 'left') throw new E(400, 'Повторное вступление доступно только выбывшим'); const o = org(c.b.organization_id); if (!o) throw new E(422, 'Организация не найдена'); raw.member_status = 'pending'; raw.organization_id = o.id; db.roles.filter((r) => r.user_id === u.id && r.code === 'member').forEach((r) => { r.scope_id = o.id; }); notifyAdmins(o.id, 'members.manage', 'Повторное заявление: ' + fullName(raw), '#/members?status=pending', 'user-plus'); return { ok: true }; });

  // члены
  on('GET', '/members', (c) => {
    const u = me(c); need(u, 'members.view');
    let list = db.users.filter((m) => canOrg(u, 'members.view', m.organization_id));
    const counts = {}; list.forEach((m) => { counts[m.member_status] = (counts[m.member_status] || 0) + 1; });
    const q = c.q;
    if (q.status) list = list.filter((m) => m.member_status === q.status);
    if (q.organization_id) list = list.filter((m) => m.organization_id === +q.organization_id);
    if (q.territory_id) { const p = terr(q.territory_id).path; list = list.filter((m) => orgPath(m.organization_id).startsWith(p)); }
    if (q.category_id) list = list.filter((m) => (posOf(m.position_id) || {}).category_id === +q.category_id);
    if (q.q) { const s = q.q.toLowerCase(); list = list.filter((m) => (fullName(m) + ' ' + m.phone + ' ' + m.email + ' ' + (m.ticket_number || '')).toLowerCase().includes(s)); }
    const key = { joined: 'joined_current_at', birth: 'birth_date', org: 'organization_id' }[q.sort] || 'last_name';
    list.sort((a, b) => String(a[key] || '').localeCompare(String(b[key] || ''), 'ru') * (q.dir === 'desc' ? -1 : 1));
    const per = Math.min(100, Math.max(5, +q.per_page || 25)); const page = Math.max(1, +q.page || 1);
    return { items: list.slice((page - 1) * per, page * per).map(shapeMember), total: list.length, page, per_page: per, counts };
  });
  on('GET', '/members/{id}', (c) => { const u = me(c); const m = loadMember(u, c.p.id, 'members.view'); return { member: shapeMember(m), roles: userRoles(m.id).map((r) => ({ id: r.id, code: r.code, name: r.name, scope_type: r.scope_type, scope_id: r.scope_id })), history: db.mh.filter((h) => h.user_id === m.id).slice().reverse(), requests: db.requests.filter((r) => r.user_id === m.id).map((r) => ({ id: r.id, type: r.type, aid_type: r.aid_type, amount: r.amount, status: r.status, created_at: r.created_at })) }; });
  on('POST', '/members', (c) => {
    const u = me(c); const b = c.b; const o = org(b.organization_id); if (!o) throw new E(422, 'Организация не найдена'); if (!canOrg(u, 'members.manage', o.id)) throw new E(403, 'Нет доступа к этой организации');
    const ln = req(b, 'last_name', 'Фамилия'), fn = req(b, 'first_name', 'Имя'), bd = req(b, 'birth_date', 'Дата рождения'), email = req(b, 'email', 'Email').toLowerCase(), phone = normPhone(req(b, 'phone', 'Телефон'));
    if (!phone) throw new E(422, 'Некорректный телефон'); if (!posOf(b.position_id)) throw new E(422, 'Должность не найдена'); if (db.users.some((x) => x.email === email || x.phone === phone)) throw new E(409, 'Пользователь с таким email или телефоном уже есть');
    const id = nextId('users'); const temp = 'Demo' + Math.floor(1000 + Math.random() * 9000);
    db.users.push({ id, email, phone, password: temp, is_blocked: false, created_at: nowStr(), last_name: ln, first_name: fn, middle_name: b.middle_name || null, gender: gender(b), on_leave: !!b.on_leave, birth_date: bd, organization_id: o.id, position_id: +b.position_id, member_status: 'active', ticket_number: issueTicket(db, o.id), union_joined_at: b.union_joined_at || today(), joined_current_at: today(), left_at: null, previous_member: false, dues_deduction: false });
    db.mh.push({ user_id: id, organization_id: o.id, event: 'joined', note: 'Добавлен(а) Профкомом', created_at: nowStr() });
    db.roles.push({ id: nextId('roles'), user_id: id, code: 'member', scope_type: 'organization', scope_id: o.id });
    audit(u, 'member.create', 'user', id); return { id, temp_password: temp, message: 'Участник добавлен. Передайте ему временный пароль.' };
  });
  on('PATCH', '/members/{id}', (c) => {
    const u = me(c); const m = loadMember(u, c.p.id, 'members.manage'); const b = c.b;
    if (b.organization_id && +b.organization_id !== m.organization_id) { if (!canOrg(u, 'members.manage', b.organization_id)) throw new E(403, 'Нет доступа к этой организации'); db.mh.push({ user_id: m.id, from_id: m.organization_id, organization_id: +b.organization_id, event: 'transferred', note: 'Перевод в другую организацию', created_at: nowStr() }); m.organization_id = +b.organization_id; db.roles.filter((r) => r.user_id === m.id && r.code === 'member').forEach((r) => { r.scope_id = m.organization_id; }); }
    ['last_name', 'first_name', 'middle_name', 'birth_date', 'union_joined_at'].forEach((k) => { if (k in b) m[k] = b[k] || null; });
    if ('position_id' in b) { if (!posOf(b.position_id)) throw new E(422, 'Должность не найдена'); if (b.registry_category_id && posOf(b.position_id).category_id !== +b.registry_category_id) throw new E(422, 'Должность не относится к выбранному реестру'); m.position_id = +b.position_id; }
    if ('email' in b) m.email = String(b.email).toLowerCase(); if ('phone' in b) m.phone = normPhone(b.phone) || m.phone; if ('dues_deduction' in b) m.dues_deduction = !!b.dues_deduction; if ('gender' in b) { const g = parseG(b.gender); if (g === '?') throw new E(422, 'Пол: укажите М или Ж'); m.gender = g; } if ('on_leave' in b) m.on_leave = !!b.on_leave;
    audit(u, 'member.update', 'user', m.id, { fields: Object.keys(b) }); return handlers.memberShow(c);
  });
  on('POST', '/members/{id}/approve', (c) => {
    const u = me(c); const m = loadMember(u, c.p.id, 'members.manage'); if (!['pending', 'rejected'].includes(m.member_status)) throw new E(400, 'Участник уже принят или выбыл');
    let ticket = m.ticket_number; const prev = ownTicket(m.previous_ticket);
    if (c.b.use_previous_ticket && prev && prev !== ticket) { if (db.users.some((x) => x.ticket_number === prev && x.id !== m.id)) throw new E(409, 'Прежний профбилет закреплён за другим человеком'); ticket = prev; }
    ticket = activateMember(m, ticket, c.b.union_joined_at); closeJoin(m.id, 'approved', u.id, 'Принят(а) в Профсоюз');
    audit(u, 'member.approve', 'user', m.id, { ticket }); return { ok: true, ticket_number: ticket };
  });
  function activateMember(m, ticket, joinedAt) {
    ticket = ticket || m.ticket_number || issueTicket(db, m.organization_id);
    Object.assign(m, { member_status: 'active', ticket_number: ticket, joined_current_at: today(), left_at: null, union_joined_at: joinedAt || m.union_joined_at || today() });
    db.mh.push({ user_id: m.id, organization_id: m.organization_id, event: 'joined', note: 'Профбилет ' + ticket, created_at: nowStr() });
    notify(m.id, 'Добро пожаловать в Профсоюз! Ваш профбилет: ' + ticket, '#/profile', 'check-circle'); return ticket;
  }
  /** Решение по вступлению из «Членов профсоюза» закрывает открытое заявление о вступлении (как RequestsController::closeJoin). */
  function closeJoin(userId, to, actorId, comment) {
    const now = nowStr();
    db.requests.filter((r) => r.user_id === userId && r.type === 'join' && ['pending', 'review', 'sent'].includes(r.status)).forEach((r) => {
      Object.assign(r, { status: to, updated_at: now, decided_at: now, decided_by: actorId, reject_reason: to === 'rejected' ? comment : null });
      db.history.push({ request_id: r.id, status: to, comment, actor_id: actorId, created_at: now }); });
  }
  on('POST', '/members/{id}/reject', (c) => { const u = me(c); const m = loadMember(u, c.p.id, 'members.manage'); if (m.member_status !== 'pending') throw new E(400, 'Отклонить можно только заявление в статусе «ожидает»'); const r = req(c.b, 'reason', 'Причина'); m.member_status = 'rejected'; db.mh.push({ user_id: m.id, event: 'rejected', note: r, created_at: nowStr() }); closeJoin(m.id, 'rejected', u.id, r); notify(m.id, 'Заявление на вступление отклонено: ' + r, '#/profile', 'alert'); audit(u, 'member.reject', 'user', m.id, { reason: r }); return { ok: true }; });
  on('POST', '/members/{id}/exclude', (c) => { const u = me(c); const m = loadMember(u, c.p.id, 'members.manage'); if (m.id === u.id) throw new E(400, 'Нельзя исключить самого себя'); if (m.member_status !== 'active') throw new E(400, 'Участник не является действующим членом'); const r = req(c.b, 'reason', 'Основание'); Object.assign(m, { member_status: 'left', left_at: today(), dues_deduction: false }); db.roles = db.roles.filter((x) => !(x.user_id === m.id && x.code !== 'member')); db.mh.push({ user_id: m.id, organization_id: m.organization_id, event: 'left', note: r, created_at: nowStr() }); audit(u, 'member.exclude', 'user', m.id, { reason: r }); return { ok: true }; });
  const block = (val) => (c) => { const u = me(c); const m = loadMember(u, c.p.id, 'members.manage'); if (m.id === u.id) throw new E(400, 'Нельзя заблокировать самого себя'); const tl = Math.max(0, ...userRoles(m.id).map((r) => r.level)); const ml = Math.max(0, ...u.roles.map((r) => r.level)); if (tl >= ml) throw new E(403, 'Нельзя заблокировать пользователя с равными или более высокими правами'); if (val) req(c.b, 'reason', 'Причина блокировки'); m.is_blocked = val; if (val) Object.keys(db.sessions).forEach((t) => { if (db.sessions[t] === m.id) delete db.sessions[t]; }); audit(u, val ? 'member.block' : 'member.unblock', 'user', m.id); return { ok: true }; };
  on('POST', '/members/{id}/block', block(true)); on('POST', '/members/{id}/unblock', block(false));
  // загрузка членов из Excel: фронтенд присылает строки служебным CSV (как и на сервере)
  on('POST', '/members/import', async (c) => {
    const u = me(c); need(u, 'members.import'); const f = c.files.file; if (!f) throw new E(422, 'Загрузите файл');
    const text = (await f.text()).replace(/^\ufeff/, ''); const lines = text.split(/\r?\n/).filter((l) => l.trim());
    const parse = (l) => { const out = []; let cur = '', q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === ';') { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; };
    const head = parse(lines[0]).map((h) => h.trim().toLowerCase()); const created = [], errors = [];
    lines.slice(1).forEach((l, i) => {
      const r = Object.fromEntries(head.map((h, k) => [h, (parse(l)[k] || '').trim()]));
      try {
        const pos = REF.positions.find((x) => x.name.toLowerCase() === r.position.toLowerCase()); if (!pos) throw new E(422, 'должность не найдена в справочнике');
        const o = org(r.organization_id); if (!o) throw new E(422, 'организация не найдена'); if (!canOrg(u, 'members.manage', o.id)) throw new E(403, 'организация вне зоны доступа');
        if (!r.last_name || !r.first_name) throw new E(422, 'не указаны фамилия или имя'); if (!isDate(r.birth_date)) throw new E(422, 'дата рождения в формате ДД.ММ.ГГГГ');
        const phone = normPhone(r.phone); if (!phone) throw new E(422, 'некорректный телефон'); const email = (r.email || '').toLowerCase(); if (!/^\S+@\S+\.\S+$/.test(email)) throw new E(422, 'некорректный email');
        if (db.users.some((x) => x.email === email || x.phone === phone)) throw new E(409, 'email или телефон уже зарегистрирован');
        const id = nextId('users'); const temp = 'Demo' + Math.floor(1000 + Math.random() * 9000);
        db.users.push({ id, email, phone, password: temp, is_blocked: false, created_at: nowStr(), last_name: r.last_name, first_name: r.first_name, middle_name: r.middle_name || null, gender: gender(r), on_leave: false, birth_date: r.birth_date, organization_id: o.id, position_id: pos.id, member_status: 'active', ticket_number: issueTicket(db, o.id), union_joined_at: isDate(r.union_joined_at) ? r.union_joined_at : today(), joined_current_at: today(), left_at: null, previous_member: false, dues_deduction: false });
        db.roles.push({ id: nextId('roles'), user_id: id, code: 'member', scope_type: 'organization', scope_id: o.id });
        db.mh.push({ user_id: id, organization_id: o.id, event: 'joined', note: 'Добавлен(а) Профкомом', created_at: nowStr() });
        created.push({ row: i + 2, id, name: r.last_name + ' ' + r.first_name, temp_password: temp });
      } catch (e) { errors.push({ row: i + 2, error: e.message }); }
    });
    audit(u, 'member.import', null, null, { created: created.length, errors: errors.length }); return { created, errors };
  });

  // структура
  const withCounts = (ts) => ts.map((t) => { const os = db.orgs.filter((o) => o.is_active && terr(o.territory_id).path.startsWith(t.path)); const ids = new Set(os.map((o) => o.id)); return { id: t.id, parent_id: t.parent_id, level: t.level, kind: t.kind, name: t.name, children: db.territories.filter((x) => x.parent_id === t.id).length, organizations: os.length, members: db.users.filter((m) => ids.has(m.organization_id) && m.member_status === 'active').length }; });
  const orgRows = (os) => os.map((o) => ({ id: o.id, name: o.name, short_name: o.short_name, has_ppo: o.has_ppo, type_name: REF.organization_types.find((t) => t.id === o.type_id).name, members: db.users.filter((m) => m.organization_id === o.id && m.member_status === 'active').length, pending: db.users.filter((m) => m.organization_id === o.id && m.member_status === 'pending').length }));
  on('GET', '/structure', (c) => {
    const u = me(c); need(u, 'structure.view'); const z = zones(u, 'structure.view');
    if (!c.q.territory_id) {
      const kids = z.global ? db.territories.filter((t) => !t.parent_id).sort((a, b) => (b.kind > a.kind ? 1 : -1) || a.name.localeCompare(b.name)) : db.territories.filter((t) => z.territories.includes(t.id));
      const os = !z.global && !z.territories.length ? db.orgs.filter((o) => z.orgs.includes(o.id)) : [];
      return { node: null, breadcrumbs: [], children: withCounts(kids), organizations: orgRows(os), can_manage: zones(u, 'structure.manage').central };
    }
    const id = +c.q.territory_id; if (!canTerr(u, 'structure.view', id)) throw new E(404, 'Территория не найдена');
    const node = terr(id); const crumbs = node.path.split('/').filter(Boolean).map((x) => terr(x)).filter((t) => canTerr(u, 'structure.view', t.id)).map(({ id, name, level }) => ({ id, name, level }));
    return { node: withCounts([node])[0], breadcrumbs: crumbs, children: withCounts(db.territories.filter((t) => t.parent_id === id).sort((a, b) => a.name.localeCompare(b.name))), organizations: orgRows(db.orgs.filter((o) => o.is_active && o.territory_id === id)), can_manage: canTerr(u, 'structure.manage', id), can_manage_orgs: canTerr(u, 'organizations.manage', id) && node.kind !== 'branches', upper_name: upperForTerr(id) };
  });
  on('POST', '/territories', (c) => { const u = me(c); const b = c.b; const name = req(b, 'name', 'Название'); let parent = null; if (b.parent_id) { if (!canTerr(u, 'structure.manage', b.parent_id)) throw new E(403, 'Нет прав на изменение этой части структуры'); parent = terr(b.parent_id); } else if (!zones(u, 'structure.manage').central) throw new E(403, 'Создавать регионы может только ЦК'); else if (b.level !== 'region' || !['oblast', 'city_republican'].includes(b.kind)) throw new E(422, 'Регион — это область или город республиканского значения'); const id = Math.max(1000, nextId('territories')); db.territories.push({ id, parent_id: parent ? parent.id : null, level: b.level, kind: b.kind, name, path: (parent ? parent.path : '/') + id + '/' }); audit(u, 'structure.create', 'territory', id, { name }); return { id }; });
  on('PATCH', '/territories/{id}', (c) => { const u = me(c); if (!canTerr(u, 'structure.manage', c.p.id)) throw new E(403, 'Нет прав'); terr(c.p.id).name = req(c.b, 'name', 'Название'); return { ok: true }; });
  on('DELETE', '/territories/{id}', (c) => { const u = me(c); const id = +c.p.id; const t0 = terr(id); if (!t0) throw new E(404, 'Уровень не найден'); const region = !t0.parent_id && ['oblast', 'city_republican'].includes(t0.kind); if (!t0.parent_id && !region) throw new E(409, 'Этот раздел структуры не удаляется'); if (!(region ? zones(u, 'structure.manage').central : canTerr(u, 'structure.manage', id))) throw new E(403, 'Нет прав'); if (db.unionOrgs.some((o) => o.territory_id === id && o.is_active)) throw new E(409, 'У этого уровня есть страница профорганизации — удалить его нельзя'); if (db.territories.some((t) => t.parent_id === id) || db.orgs.some((o) => o.territory_id === id)) throw new E(409, 'Удалить можно только пустой уровень'); db.territories = db.territories.filter((t) => t.id !== id); audit(u, 'structure.delete', 'territory', id); return { ok: true }; });
  on('GET', '/organizations', (c) => {
    const u = me(c); const perm = can(u, 'structure.view') ? 'structure.view' : 'members.view'; need(u, perm);
    let list = db.orgs.filter((o) => o.is_active && canOrg(u, perm, o.id));
    if (c.q.territory_id) { const p = terr(c.q.territory_id).path; list = list.filter((o) => terr(o.territory_id).path.startsWith(p)); }
    if (c.q.type_id) list = list.filter((o) => o.type_id === +c.q.type_id);
    if (c.q.q) list = list.filter((o) => o.name.toLowerCase().includes(c.q.q.toLowerCase()));
    return { items: list.sort((a, b) => a.name.localeCompare(b.name, 'ru')).map((o) => ({ ...o, type_name: REF.organization_types.find((t) => t.id === o.type_id).name, territory_name: terr(o.territory_id).name, members: db.users.filter((m) => m.organization_id === o.id && m.member_status === 'active').length })) };
  });
  on('GET', '/organizations/{id}', (c) => {
    const u = me(c); const id = +c.p.id; if (!canOrg(u, 'members.view', id) && !canOrg(u, 'structure.view', id)) throw new E(404, 'Организация не найдена');
    const o = org(id); const ms = db.users.filter((m) => m.organization_id === id);
    const stats = Object.entries(ms.reduce((a, m) => { a[m.member_status] = (a[m.member_status] || 0) + 1; return a; }, {})).map(([member_status, n]) => ({ member_status, n }));
    const byCat = Object.entries(ms.filter((m) => m.member_status === 'active').reduce((a, m) => { const cname = catOf((posOf(m.position_id) || {}).category_id || 1).name_ru; a[cname] = (a[cname] || 0) + 1; return a; }, {})).map(([category, n]) => ({ category, n })).sort((a, b) => b.n - a.n);
    const admins = db.roles.filter((r) => r.scope_type === 'organization' && r.scope_id === id && r.code !== 'member').map((r) => { const x = db.users.find((y) => y.id === r.user_id); return { id: x.id, last_name: x.last_name, first_name: x.first_name, middle_name: x.middle_name, role: ROLES.find((y) => y.code === r.code).name, code: r.code }; });
    return { organization: { ...o, type_name: REF.organization_types.find((t) => t.id === o.type_id).name, territory_name: terr(o.territory_id).name, path: terr(o.territory_id).path, upper_name: upperForTerr(o.territory_id) }, admins, stats, by_category: byCat, can_manage: canOrg(u, 'organizations.manage', id), can_assign: canOrg(u, 'roles.assign', id) && (!zones(u, 'structure.manage').central || canOrg(u, 'organizations.manage', id)), can_set_director: canOrg(u, 'organizations.manage', id) || canOrg(u, 'members.manage', id) };
  });
  const d0e = (e) => e && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
  const SNAP = ['name', 'short_name', 'director_name', 'type_id', 'territory_id', 'bin', 'address', 'office', 'phone', 'email', 'has_ppo', 'is_active'];
  const snapshot = (o, action, u) => { if (!db.orgHistory) db.orgHistory = []; db.orgHistory.push({ id: nextId('orgHistory'), organization_id: o.id, action, before: Object.fromEntries(SNAP.map((k) => [k, o[k] ?? null])), actor_id: u.id, created_at: nowStr() }); };
  const validateOrg = (b) => { const name = req(b, 'name', 'Полное наименование'); if (!REF.organization_types.some((t) => t.id === +b.type_id)) throw new E(422, 'Выберите вид организации из справочника'); if (!terr(b.territory_id)) throw new E(422, 'Территория не найдена'); if (terr(b.territory_id).kind === 'branches') throw new E(422, 'Сначала добавьте филиал, затем ППО в нём'); if (b.bin && !/^\d{12}$/.test(b.bin)) throw new E(422, 'БИН должен состоять из 12 цифр'); const r0 = { name, short_name: b.short_name || null, director_name: b.director_name || null, type_id: +b.type_id, territory_id: +b.territory_id, bin: b.bin || null, address: b.address || null, office: b.office || null, phone: b.phone || null, email: b.email || null }; if (d0e(b.email)) throw new E(422, 'Некорректный email', { email: 'Некорректный email' }); return r0; };
  on('POST', '/organizations', (c) => { const u = me(c); const d = validateOrg(c.b); if (!canTerr(u, 'organizations.manage', d.territory_id)) throw new E(403, 'Нет прав добавлять организации в этот населённый пункт'); const id = nextId('orgs'); db.orgs.push({ id, ...d, has_ppo: 1, is_active: 1, created_at: nowStr() }); audit(u, 'organization.create', 'organization', id, { name: d.name }); return { id }; });
  on('PATCH', '/organizations/{id}/director', (c) => { const u = me(c); if (!canOrg(u, 'organizations.manage', c.p.id) && !canOrg(u, 'members.manage', c.p.id)) throw new E(403, 'Недостаточно прав'); const o = org(c.p.id); if (!o) throw new E(404, 'Организация не найдена'); const v = req(c.b, 'director_name', 'ФИО руководителя'); if (v.length < 5) throw new E(422, 'Укажите ФИО полностью', { director_name: 'Укажите ФИО полностью' }); o.director_name = v; audit(u, 'organization.director', 'organization', o.id, { director_name: v }); return { ok: true }; });
  on('PATCH', '/organizations/{id}', (c) => { const u = me(c); if (!canOrg(u, 'organizations.manage', c.p.id)) throw new E(403, 'Нет доступа'); const d = validateOrg(c.b); if (!canTerr(u, 'organizations.manage', d.territory_id)) throw new E(403, 'Нельзя перенести организацию за пределы своей зоны'); snapshot(org(c.p.id), 'update', u); Object.assign(org(c.p.id), d); audit(u, 'organization.update', 'organization', +c.p.id); return { ok: true }; });
  // «Удалить Профком» (поправки 14.12): организация скрывается (история сохраняется), члены при объединении переводятся
  on('DELETE', '/organizations/{id}', (c) => {
    const u = me(c); const id = +c.p.id; if (!canOrg(u, 'organizations.manage', id)) throw new E(403, 'Нет доступа к этой организации');
    const o = org(id); if (!o || !o.is_active) throw new E(404, 'Организация не найдена');
    const to = +(c.b.transfer_to || 0); const ms = db.users.filter((m) => m.organization_id === id && ['active', 'pending'].includes(m.member_status));
    if (to) { const t = org(to); if (to === id || !t || !t.is_active || !canOrg(u, 'organizations.manage', to)) throw new E(422, 'Выберите Профком, в который переводятся члены профсоюза'); }
    else if (ms.length && !c.b.keep_members) throw new E(409, `В Профкоме ${ms.length} чел. — выберите, куда перевести членов профсоюза`, { transfer_to: 'Обязательно' });
    if (to) ms.forEach((m) => { m.organization_id = to; db.roles.filter((r) => r.user_id === m.id && r.code === 'member' && r.scope_id === id).forEach((r) => { r.scope_id = to; });
      db.mh.push({ user_id: m.id, from_id: o.id, organization_id: to, event: 'transferred', note: `Профком «${o.name}» объединён с «${org(to).short_name || org(to).name}»`, created_at: nowStr() }); });
    db.roles = db.roles.filter((r) => !(r.scope_type === 'organization' && r.scope_id === id && r.code !== 'member'));
    snapshot(o, 'delete', u); o.deleted_at = nowStr(); o.is_active = 0; o.has_ppo = 0; audit(u, 'organization.delete', 'organization', id, { transfer_to: to || null }); return { ok: true, moved: to ? ms.length : 0 };
  });
  on('GET', '/organizations/deleted', (c) => { const u = me(c); need(u, 'organizations.manage'); return { items: db.orgs.filter((o) => !o.is_active && canTerr(u, 'organizations.manage', o.territory_id)).map((o) => ({ id: o.id, name: o.name, short_name: o.short_name, territory_name: terr(o.territory_id).name, type_name: REF.organization_types.find((t) => t.id === o.type_id).name, deleted_at: o.deleted_at || o.created_at })) }; });
  on('POST', '/organizations/{id}/restore', (c) => { const u = me(c); const o = org(c.p.id); if (!o) throw new E(404, 'Организация не найдена'); if (!canTerr(u, 'organizations.manage', o.territory_id)) throw new E(403, 'Нет доступа к этой организации'); if (o.is_active) throw new E(409, 'Организация не удалена'); snapshot(o, 'restore', u); o.is_active = 1; o.has_ppo = 1; audit(u, 'organization.restore', 'organization', o.id, { name: o.name }); return { ok: true }; });
  on('GET', '/organizations/{id}/history', (c) => { const u = me(c); const o = org(c.p.id); if (!o) throw new E(404, 'Организация не найдена'); if (!canTerr(u, 'organizations.manage', o.territory_id)) throw new E(403, 'Нет доступа к этой организации'); return { items: (db.orgHistory || []).filter((h) => h.organization_id === o.id).slice().reverse().map((h) => { const a = db.users.find((x) => x.id === h.actor_id) || {}; return { id: h.id, action: h.action, created_at: h.created_at, actor: ((a.last_name || '') + ' ' + (a.first_name || '')).trim(), before: h.before }; }) }; });
  on('POST', '/organizations/{id}/history/{hid}/revert', (c) => { const u = me(c); const o = org(c.p.id); const h = (db.orgHistory || []).find((x) => x.id === +c.p.hid && x.organization_id === +c.p.id); if (!o || !h) throw new E(404, 'Версия не найдена'); if (!canTerr(u, 'organizations.manage', o.territory_id) || !canTerr(u, 'organizations.manage', h.before.territory_id)) throw new E(403, 'Нет доступа к этой организации'); snapshot(o, 'revert', u); Object.assign(o, h.before); audit(u, 'organization.revert', 'organization', o.id, { history_id: h.id }); return { ok: true }; });
  // страницы профорганизаций (Горком, Обком, ЦК) — поправки 18.12
  const uoCanManage = (u, o) => { if (isSuper(u)) return true; if (u.union_org_id === o.id) return can(u, 'organizations.manage'); if (!o.territory_id) return zones(u, 'structure.manage').central; const own = (db.unionOrgs.find((x) => x.id === u.union_org_id) || {}).territory_id; if (own && own === o.territory_id) return false; return canTerr(u, 'organizations.manage', o.territory_id); };
  const uoCanIssue = (u, o) => uoCanManage(u, o) || (zones(u, 'structure.manage').central && o.level === 'oblast');
  const uoAccounts = (id) => db.users.filter((x) => x.union_org_id === id).map((x) => ({ id: x.id, email: x.email, phone: x.phone, slot: db.roles.some((r) => r.user_id === x.id && /_viewer$/.test(r.code)) ? 2 : 1, last_login_at: x.last_login_at }));
  const uoFind = (id) => { const o = db.unionOrgs.find((x) => x.id === +id && x.is_active); if (!o) throw new E(404, 'Профорганизация не найдена'); return o; };
  const uoRow = (u, o) => ({ ...shapeUO(o), can_manage: uoCanManage(u, o), can_issue: uoCanIssue(u, o), accounts: uoCanIssue(u, o) ? uoAccounts(o.id) : [] });
  on('GET', '/union-orgs', (c) => { const u = me(c); if (!can(u, 'structure.view') && !u.union_org_id) throw new E(403, 'Недостаточно прав'); let list = db.unionOrgs.filter((o) => o.is_active); if (c.q.central) list = list.filter((o) => o.level === 'central'); else if (c.q.territory_id) list = list.filter((o) => o.territory_id === +c.q.territory_id); return { items: list.map((o) => uoRow(u, o)) }; });
  on('GET', '/union-orgs/{id}', (c) => { const u = me(c); const o = uoFind(c.p.id); if (!can(u, 'structure.view') && u.union_org_id !== o.id) throw new E(403, 'Недостаточно прав'); return { item: uoRow(u, o) }; });
  const uoFields = (b) => { const name = req(b, 'name', 'Наименование'); if (b.bin && !/^\d{12}$/.test(String(b.bin).replace(/\s/g, ''))) throw new E(422, 'БИН должен состоять из 12 цифр', { bin: '12 цифр' }); if (d0e(b.email)) throw new E(422, 'Некорректный email', { email: 'Некорректный email' }); if (b.member_since && !/^\d{4}-\d{2}-\d{2}$/.test(b.member_since)) throw new E(422, 'Некорректная дата', { member_since: 'ГГГГ-ММ-ДД' });
    const r = { name, short_name: b.short_name || name }; ['name_kz', 'head_name', 'kind_label', 'city', 'street', 'house', 'office', 'phone', 'email', 'member_since', 'member_text'].forEach((k) => { if (k in b) r[k] = b[k] || null; }); if ('bin' in b) r.bin = b.bin ? String(b.bin).replace(/\s/g, '') : null; return r; };
  on('POST', '/union-orgs', (c) => { const u = me(c); const t = terr(c.b.territory_id); if (!t) throw new E(422, 'Выберите область, город или район'); if (!(zones(u, 'structure.manage').central ? t.level === 'region' && ['oblast', 'city_republican'].includes(t.kind) : canTerr(u, 'organizations.manage', t.id))) throw new E(403, 'Нельзя создавать профорганизации вне своей зоны'); if (db.unionOrgs.some((x) => x.territory_id === t.id && x.is_active)) throw new E(409, 'У этой территории уже есть страница профорганизации'); const id = nextId('unionOrgs'); db.unionOrgs.push({ id, level: t.level === 'region' ? 'oblast' : t.level === 'city' ? 'city' : 'district', territory_id: t.id, is_active: 1, logo_url: null, ...uoFields(c.b) }); audit(u, 'union_org.create', 'union_org', id, { name: c.b.name }); return { id }; });
  on('PATCH', '/union-orgs/{id}', (c) => { const u = me(c); const o = uoFind(c.p.id); if (!uoCanManage(u, o)) throw new E(403, 'Недостаточно прав'); Object.assign(o, uoFields({ ...o, ...c.b })); db.users.filter((x) => x.union_org_id === o.id).forEach((x) => { x.last_name = o.short_name; }); audit(u, 'union_org.update', 'union_org', o.id); return { ok: true }; });
  on('POST', '/union-orgs/{id}/logo', async (c) => { const u = me(c); const o = uoFind(c.p.id); if (!uoCanManage(u, o)) throw new E(403, 'Недостаточно прав'); const f = c.files.file; if (!f || !/^image\/(png|jpeg)$/.test(f.type)) throw new E(422, 'Логотип должен быть в формате PNG или JPG'); if (f.size > 2 * 1024 * 1024) throw new E(422, 'Логотип — не более 2 МБ'); o.logo_url = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(f); }); return { ok: true }; });
  on('POST', '/union-orgs/{id}/accounts', (c) => { const u = me(c); const o = uoFind(c.p.id); if (!uoCanIssue(u, o)) throw new E(403, 'Недостаточно прав'); const slot = +c.b.slot; if (![1, 2].includes(slot)) throw new E(422, 'Укажите, какой вход: Админ-1 или Админ-2'); if (u.union_org_id === o.id && slot === 1) throw new E(403, 'Свой вход Админ-1 меняется в разделе «Безопасность»');
    const email = req(c.b, 'email', 'Электронная почта').toLowerCase(); if (d0e(email)) throw new E(422, 'Некорректный email', { email: 'Некорректный email' }); const phone = req(c.b, 'phone', 'Телефон'); const pw = c.b.password || '';
    const code = (o.level === 'central' ? 'republic' : 'city') + (slot === 1 ? '_admin' : '_viewer'); const st = o.level === 'central' ? 'global' : 'territory'; let sid = o.level === 'central' ? null : o.territory_id; const city = sid && db.territories.find((t) => t.parent_id === sid && t.level === 'city' && t.kind === 'city_republican'); if (city) sid = city.id;
    const ex = uoAccounts(o.id).find((a) => a.slot === slot); if (ex && !uoCanManage(u, o)) throw new E(403, 'Вход уже создан: логин и пароль меняет сама организация'); if (db.users.some((x) => x.email === email && (!ex || x.id !== ex.id))) throw new E(409, 'Этот email уже используется', { email: 'Занят' });
    if (pw || !ex) { const pp = pwProblem(pw); if (pp) throw new E(422, pp, { password: pp }); }
    let id; if (ex) { const x = db.users.find((y) => y.id === ex.id); x.email = email; x.phone = phone; if (pw) x.password = pw; id = x.id; }
    else { id = Math.max(...db.users.map((x) => x.id)) + 1; db.users.push({ id, email, phone, password: pw, is_blocked: false, failed: 0, created_at: nowStr(), last_login_at: null, last_name: o.short_name, first_name: '', middle_name: null, birth_date: null, organization_id: null, position_id: null, union_org_id: o.id, member_status: 'org', ticket_number: null, union_joined_at: null, joined_current_at: null, left_at: null, previous_member: false, previous_ticket: null, dues_deduction: false }); db.roles.push({ id: nextId('roles'), user_id: id, code, scope_type: st, scope_id: sid }); }
    audit(u, 'union_org.account', 'union_org', o.id, { slot, user_id: id }); return { ok: true, user_id: id }; });
  on('GET', '/structure/summary', (c) => { const u = me(c); if (!can(u, 'structure.view') && !can(u, 'analytics.view')) throw new E(403, 'Недостаточно прав'); const br = db.territories.find((t) => !t.parent_id && t.kind === 'branches');
    return { oblast_orgs: db.unionOrgs.filter((x) => x.level === 'oblast' && x.is_active).length, district_orgs: db.unionOrgs.filter((x) => ['city', 'district'].includes(x.level) && x.is_active).length, primary_orgs: db.orgs.filter((o) => o.is_active).length, central_ppo: db.orgs.filter((o) => { const root = o.is_active && terr(+terr(o.territory_id).path.split('/').filter(Boolean)[0]); return root && root.kind === 'central_ppo'; }).length, branches: br ? db.territories.filter((t) => t.parent_id === br.id).length : 0, members: db.users.filter((x) => x.member_status === 'active').length }; });
  on('POST', '/organizations/import', (c) => { const u = me(c); need(u, 'organizations.manage'); throw new E(400, 'Импорт CSV работает на сервере. В демо-режиме он отключён.'); });

  // роли
  on('GET', '/roles', (c) => { const u = me(c); const myLevel = Math.max(0, ...u.roles.map((r) => (ROLES.find((x) => x.code === r.code) || {}).level || 0)); return { roles: ROLES.map((r, i) => ({ id: i + 1, ...r, permissions: PERMS[r.code].map((p) => ({ code: p, name: PERM_NAMES[p] })) })).filter((r) => r.level <= myLevel), permissions: Object.entries(PERM_NAMES).map(([code, name]) => ({ code, name })), can_assign: can(u, 'roles.assign') }; });
  on('GET', '/role-assignments', (c) => { const u = me(c); need(u, 'roles.assign'); return { items: db.roles.filter((r) => r.code !== 'member' && canScope(u, 'roles.assign', r.scope_type, r.scope_id)).map((r) => { const x = db.users.find((y) => y.id === r.user_id); const R0 = ROLES.find((y) => y.code === r.code); return { id: r.id, user_id: r.user_id, full_name: fullName(x), role: R0.name, code: r.code, level: R0.level, scope_type: r.scope_type, scope_id: r.scope_id, scope_name: scopeName(r.scope_type, r.scope_id) }; }).sort((a, b) => b.level - a.level) }; });
  on('POST', '/role-assignments', (c) => {
    const u = me(c); const b = c.b; const uid = +b.user_id; if (uid === u.id) throw new E(403, 'Нельзя изменять собственные роли');
    const role = ROLES.find((r) => r.code === b.role); if (!role || role.code === 'member') throw new E(422, 'Недопустимая роль');
    const st = b.scope_type; const sid = st === 'global' ? null : +b.scope_id;
    if (role.scope_type !== 'any' && role.scope_type !== st) throw new E(422, `Роль «${role.name}» назначается на другом уровне`);
    if (st !== 'global' && !sid) throw new E(422, 'Укажите организацию или территорию');
    const lvl = levelIn(u, st, sid); if (lvl < 0) throw new E(403, 'Нет права назначать роли в этой зоне'); if (role.level >= lvl) throw new E(403, 'Можно назначать только роли ниже своего уровня');
    const t = db.users.find((x) => x.id === uid); if (!t || !canOrg(u, 'members.view', t.organization_id)) throw new E(404, 'Пользователь не найден в вашей зоне');
    if (t.member_status !== 'active' || t.is_blocked) throw new E(422, 'Роль можно назначить только действующему члену профсоюза');
    if (db.roles.some((r) => r.user_id === uid && r.code === role.code && r.scope_type === st && r.scope_id === sid)) throw new E(409, 'Эта роль уже назначена');
    const id = nextId('roles'); db.roles.push({ id, user_id: uid, code: role.code, scope_type: st, scope_id: sid });
    notify(uid, `Вам назначена роль «${role.name}» (${scopeName(st, sid)})`, '#/dashboard', 'shield'); audit(u, 'role.assign', 'user', uid, { role: role.code, scope_type: st, scope_id: sid }); return { id };
  });
  on('DELETE', '/role-assignments/{id}', (c) => { const u = me(c); const r = db.roles.find((x) => x.id === +c.p.id); if (!r || r.code === 'member') throw new E(404, 'Назначение не найдено'); if (r.user_id === u.id) throw new E(403, 'Нельзя изменять собственные роли'); const lvl = levelIn(u, r.scope_type, r.scope_id); if (lvl < 0 || ROLES.find((x) => x.code === r.code).level >= lvl) throw new E(403, 'Недостаточно прав, чтобы снять эту роль'); db.roles = db.roles.filter((x) => x !== r); audit(u, 'role.revoke', 'user', r.user_id, { role: r.code }); return { ok: true }; });

  /* ---------- панель главного администратора ---------- */
  const adm = (c) => { const u = me(c); need(u, 'system.admin'); return u; };
  const admT = (u, c) => { const t = db.users.find((x) => x.id === +c.p.id); if (!t) throw new E(404, 'Учётная запись не найдена'); if (t.id === u.id) throw new E(403, 'Свои данные меняйте в «Моём профиле»'); return t; };
  const dropSessions = (id) => { Object.keys(db.sessions).forEach((k) => { if (db.sessions[k] === id) delete db.sessions[k]; }); };
  const topRole = (id) => db.roles.filter((r) => r.user_id === id).map((r) => ROLES.find((x) => x.code === r.code)).sort((a, b) => b.level - a.level)[0];
  on('GET', '/admin/overview', (c) => { adm(c); const day = Date.now() - 864e5; const active = db.orgs.filter((o) => o.is_active !== false && o.is_active !== 0);
    const orgs = db.unionOrgs.filter((o) => o.is_active);
    return { counts: { members: db.users.filter((x) => x.member_status === 'active').length, pending: db.users.filter((x) => x.member_status === 'pending').length, organizations: active.length, union_orgs: orgs.length,
      requests: db.requests.filter((r) => ['pending', 'review', 'sent'].includes(r.status)).length, users: db.users.length, active_day: db.users.filter((x) => x.last_login_at && new Date(x.last_login_at.replace(' ', 'T')) >= day).length },
    attention: { no_login: orgs.filter((o) => !uoAccounts(o.id).some((a) => a.slot === 1)).map((o) => ({ id: o.id, name: o.short_name, territory_id: o.territory_id })), no_chair: active.filter((o) => !db.roles.some((r) => r.code === 'ppo_admin' && r.scope_id === o.id)).length,
      blocked: db.users.filter((x) => x.is_blocked).length, locked_day: 0, no_app: db.users.filter((x) => !x.totp && topRole(x.id).level >= 2).length },
    server: { mail: true, mail_from: 'no-reply@demo.kz', two_factor: 'admins', version: null, updated_at: null, disk_free: null, time: nowStr() } }; });
  on('GET', '/admin/users', (c) => { const u = adm(c); const q = String(c.q.q || '').trim().toLowerCase(); const dg = q.replace(/\D/g, ''); const k = c.q.kind || 'all';
    const list = db.users.filter((x) => (k === 'admins' ? topRole(x.id).level >= 2 : k === 'orgs' ? !!x.union_org_id : k === 'members' ? x.member_status === 'active' : k === 'pending' ? x.member_status === 'pending' : k === 'blocked' ? x.is_blocked : k === 'never' ? !x.last_login_at : true)
      && (!q || [fullName(x), x.first_name + ' ' + x.last_name, x.email, x.ticket_number].some((s) => String(s || '').toLowerCase().includes(q)) || (dg.length >= 4 && x.phone.includes(dg.length === 11 ? dg.slice(1) : dg)))).sort((a, b) => b.id - a.id);
    const page = Math.max(1, +c.q.page || 1);
    return { total: list.length, page, pages: Math.max(1, Math.ceil(list.length / 25)), items: list.slice((page - 1) * 25, page * 25).map((x) => { const r = topRole(x.id); const o = org(x.organization_id); return { id: x.id, full_name: fullName(x), email: x.email, phone: x.phone, role: r.name, role_code: r.code,
      organization: o ? o.short_name || o.name : null, is_org: !!x.union_org_id, member_status: x.member_status, ticket_number: x.ticket_number, is_blocked: !!x.is_blocked, blocked_reason: x.blocked_reason || null, two_factor: !!x.totp, last_login_at: x.last_login_at, created_at: x.created_at, can_edit: x.id !== u.id }; }) }; });
  on('POST', '/admin/me/phone', (c) => { const u = adm(c); const raw = db.users.find((x) => x.id === u.id); const phone = normPhone(req(c.b, 'phone', 'Телефон')); if (!phone) throw new E(422, 'Некорректный телефон', { phone: 'Проверьте номер' });
    if (raw.password !== c.b.current) throw new E(422, 'Текущий пароль указан неверно', { current: 'Неверно' }); if (db.users.some((x) => x.phone === phone && x.id !== u.id)) throw new E(409, 'Этот телефон уже используется', { phone: 'Занят' });
    raw.phone = phone; audit(u, 'admin.contacts', 'user', u.id, { phone }); return { ok: true }; });
  on('PATCH', '/admin/users/{id}', (c) => { const u = adm(c); const t = admT(u, c); const email = req(c.b, 'email', 'Электронная почта').toLowerCase(); if (d0e(email)) throw new E(422, 'Некорректный email', { email: 'Некорректный email' }); const phone = normPhone(req(c.b, 'phone', 'Телефон')); if (!phone) throw new E(422, 'Некорректный телефон', { phone: 'Проверьте номер' });
    if (db.users.some((x) => x.email === email && x.id !== t.id)) throw new E(409, 'Этот email уже используется', { email: 'Занят' }); if (db.users.some((x) => x.phone === phone && x.id !== t.id)) throw new E(409, 'Этот телефон уже используется', { phone: 'Занят' });
    t.email = email; t.phone = phone; audit(u, 'admin.contacts', 'user', t.id, { email }); return { ok: true }; });
  on('POST', '/admin/users/{id}/password', (c) => { const u = adm(c); const t = admT(u, c); const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ'; const pw = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => abc[b % abc.length]).join('') + (10 + (crypto.getRandomValues(new Uint8Array(1))[0] % 90)); t.password = pw; t.totp = null; t.devices = []; t.failed = 0; t.locked_until = null; dropSessions(t.id); audit(u, 'admin.password', 'user', t.id); return { temp_password: pw }; });
  on('POST', '/admin/users/{id}/reset-link', (c) => { const u = adm(c); const t = admT(u, c); audit(u, 'admin.reset_link', 'user', t.id); return { ok: true, message: 'Демо: в рабочей версии ссылка ушла бы на ' + t.email }; });
  on('POST', '/admin/users/{id}/2fa-reset', (c) => { const u = adm(c); const t = admT(u, c); t.totp = null; t.devices = []; dropSessions(t.id); audit(u, 'admin.2fa_reset', 'user', t.id); return { ok: true }; });
  on('POST', '/admin/users/{id}/block', (c) => { const u = adm(c); const t = admT(u, c); const reason = req(c.b, 'reason', 'Причина блокировки'); t.is_blocked = true; t.blocked_reason = reason; dropSessions(t.id); audit(u, 'member.block', 'user', t.id, { reason }); return { ok: true }; });
  on('POST', '/admin/users/{id}/unblock', (c) => { const u = adm(c); const t = admT(u, c); t.is_blocked = false; t.blocked_reason = null; t.failed = 0; t.locked_until = null; audit(u, 'member.unblock', 'user', t.id); return { ok: true }; });

  // дни рождения
  on('GET', '/birthdays', (c) => {
    const u = me(c); if (u.member_status !== 'active' && !can(u, 'members.view')) throw new E(403, 'Раздел доступен действующим членам профсоюза'); need(u, 'birthdays.view');
    const m = +c.q.month || 0; if (m < 0 || m > 12) throw new E(422, 'Некорректный месяц');
    let list = db.users.filter((x) => x.member_status === 'active' && canOrg(u, 'birthdays.view', x.organization_id));
    if (c.q.organization_id) list = list.filter((x) => x.organization_id === +c.q.organization_id);
    if (c.q.territory_id) { const p = terr(c.q.territory_id).path; list = list.filter((x) => orgPath(x.organization_id).startsWith(p)); }
    if (c.q.q) { const s = c.q.q.toLowerCase(); list = list.filter((x) => fullName(x).toLowerCase().includes(s)); }
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    const shape = (x) => { const [, mm, dd] = x.birth_date.split('-').map(Number); let n = new Date(t0.getFullYear(), mm - 1, dd); if (n < t0) n = new Date(t0.getFullYear() + 1, mm - 1, dd); const o = org(x.organization_id); return { id: x.id, full_name: fullName(x), day: dd, month: mm, organization_id: o.id, organization: o.short_name || o.name, days_until: Math.round((n - t0) / 864e5) }; };
    const all = list.map(shape);
    const items = (m ? all.filter((x) => x.month === m) : all).sort((a, b) => a.month - b.month || a.day - b.day || a.full_name.localeCompare(b.full_name));
    return { items, upcoming: all.filter((x) => x.days_until <= 30).sort((a, b) => a.days_until - b.days_until).slice(0, 12) };
  });

  // финансы
  const finUnit = (u, key, perm) => { const mm = /^(global|territory|organization):(\d+)$/.exec(key || ''); if (!mm) throw new E(422, 'Не выбрана касса'); const type = mm[1], id = type === 'global' ? null : +mm[2]; if (u.roles.some((r) => r.scope_type === type && r.scope_id === id && r.permissions.includes(perm))) return [type, id]; if (perm === 'finance.view' && type === 'organization' && canOrg(u, 'finance.audit', id)) return [type, id]; throw new E(403, 'Нет доступа к финансам этой кассы'); };
  const finRows = (type, id) => db.fin.filter((f) => !f.deleted_at && f.unit_type === type && f.unit_id === id);
  const finValidate = (b) => { if (!['income', 'expense'].includes(b.type)) throw new E(422, 'Выберите тип операции'); const amount = Math.round(+b.amount * 100) / 100; if (!(amount > 0)) throw new E(422, 'Некорректная сумма'); if (!isDate(b.op_date)) throw new E(422, 'Укажите дату операции'); const cat = db.finCats.find((x) => x.id === +b.category_id); if (!cat) throw new E(422, 'Категория не найдена'); if (cat.type !== b.type) throw new E(422, 'Категория не соответствует типу операции'); return { type: b.type, amount, op_date: b.op_date, category_id: cat.id, purpose: req(b, 'purpose', 'Назначение платежа'), comment: b.comment || null }; };
  on('GET', '/finance/units', (c) => { const u = me(c); need(u, 'finance.view'); const m = {}; u.roles.filter((r) => r.permissions.includes('finance.view')).forEach((r) => { const k = r.scope_type + ':' + (r.scope_id || 0); m[k] = { key: k, type: r.scope_type, id: r.scope_id, name: scopeName(r.scope_type, r.scope_id), can_manage: r.permissions.includes('finance.manage') }; }); return { items: Object.values(m) }; });
  on('GET', '/finance/categories', (c) => { const u = me(c); if (!can(u, 'finance.view') && !can(u, 'finance.audit')) throw new E(403, 'Недостаточно прав'); return { items: db.finCats }; });
  on('POST', '/finance/categories', (c) => { const u = me(c); need(u, 'finance.manage'); const name = req(c.b, 'name', 'Название'); if (!['income', 'expense'].includes(c.b.type)) throw new E(422, 'Тип'); if (db.finCats.some((x) => x.type === c.b.type && x.name === name)) throw new E(409, 'Такая категория уже есть'); const id = nextId('finCats'); db.finCats.push({ id, type: c.b.type, name, is_system: 0 }); return { id }; });
  on('GET', '/finance/transactions', (c) => {
    const u = me(c); const [t, id] = finUnit(u, c.q.unit, 'finance.view'); let list = finRows(t, id);
    if (c.q.type) list = list.filter((f) => f.type === c.q.type); if (c.q.category_id) list = list.filter((f) => f.category_id === +c.q.category_id);
    if (c.q.from) list = list.filter((f) => f.op_date >= c.q.from); if (c.q.to) list = list.filter((f) => f.op_date <= c.q.to);
    if (c.q.q) { const s = c.q.q.toLowerCase(); list = list.filter((f) => (f.purpose + ' ' + (f.comment || '')).toLowerCase().includes(s)); }
    return { items: list.sort((a, b) => b.op_date.localeCompare(a.op_date) || b.id - a.id).map((f) => { const a = db.users.find((x) => x.id === f.created_by); return { ...f, category: db.finCats.find((x) => x.id === f.category_id).name, author: a ? a.last_name + ' ' + a.first_name : '' }; }) };
  });
  on('POST', '/finance/transactions', (c) => { const u = me(c); const [t, id] = finUnit(u, c.b.unit, 'finance.manage'); const d = finValidate(c.b); const tid = nextId('fin'); db.fin.push({ id: tid, unit_type: t, unit_id: id, ...d, created_by: u.id, created_at: nowStr() }); audit(u, 'finance.create', 'financial_transaction', tid, { type: d.type, amount: d.amount }); return { id: tid }; });
  const finLoad = (u, id) => { const f = db.fin.find((x) => x.id === +id && !x.deleted_at); if (!f) throw new E(404, 'Операция не найдена'); finUnit(u, f.unit_type + ':' + (f.unit_id || 0), 'finance.manage'); return f; };
  on('PATCH', '/finance/transactions/{id}', (c) => { const u = me(c); const f = finLoad(u, c.p.id); Object.assign(f, finValidate(c.b)); audit(u, 'finance.update', 'financial_transaction', f.id); return { ok: true }; });
  on('DELETE', '/finance/transactions/{id}', (c) => { const u = me(c); const f = finLoad(u, c.p.id); f.deleted_at = nowStr(); audit(u, 'finance.delete', 'financial_transaction', f.id, { amount: f.amount, purpose: f.purpose }); return { ok: true }; });
  on('GET', '/finance/summary', (c) => {
    const u = me(c); const [t, id] = finUnit(u, c.q.unit, 'finance.view'); const rows = finRows(t, id);
    const sum = (arr, type) => arr.filter((f) => f.type === type).reduce((s, f) => s + f.amount, 0);
    const ms = today().slice(0, 7); const month = rows.filter((f) => f.op_date.startsWith(ms));
    const fromD = new Date(); fromD.setDate(1); fromD.setMonth(fromD.getMonth() - 11);
    const from = c.q.from || ymd(fromD); const to = c.q.to || today(); const per = rows.filter((f) => f.op_date >= from && f.op_date <= to);
    const series = []; for (let d = new Date(from.slice(0, 7) + '-01'); ymd(d) <= to; d.setMonth(d.getMonth() + 1)) { const k = ymd(d).slice(0, 7); const r = per.filter((f) => f.op_date.startsWith(k)); series.push({ month: k, income: sum(r, 'income'), expense: sum(r, 'expense') }); }
    const cats = {}; per.forEach((f) => { const k = f.category_id + f.type; cats[k] = cats[k] || { category: db.finCats.find((x) => x.id === f.category_id).name, type: f.type, sum: 0, count: 0 }; cats[k].sum += f.amount; cats[k].count++; });
    return { total: { income: sum(rows, 'income'), expense: sum(rows, 'expense'), balance: sum(rows, 'income') - sum(rows, 'expense') }, month: { income: sum(month, 'income'), expense: sum(month, 'expense') },
      period: { from, to, income: sum(per, 'income'), expense: sum(per, 'expense'), count: per.length }, series, by_category: Object.values(cats).sort((a, b) => b.sum - a.sum) };
  });

  // заявки: матпомощь — профком (ППО) отправляет в Горком, Горком одобряет или отказывает (как RequestsController.php)
  const FLOW_AID = { pending: ['review', 'sent', 'rejected'], review: ['sent', 'rejected'], sent: ['approved', 'rejected'], approved: ['paid'], paid: [], rejected: [] };
  const FLOW_OTHER = { pending: ['review', 'approved', 'rejected'], review: ['approved', 'rejected'], sent: ['approved', 'rejected'], approved: [], paid: [], rejected: [] };
  const flowOf = (r) => r.type === 'aid' ? FLOW_AID : FLOW_OTHER;
  const isPpoReviewer = (u, oid) => u.roles.some((x) => x.scope_type === 'organization' && x.scope_id === +oid && x.permissions.includes('requests.review'));
  const allowedTo = (u, r, to) => {
    if (r.user_id === u.id) return false;
    if (r.type !== 'aid') return r.status === 'sent' ? canOrg(u, 'requests.final', r.organization_id) : canOrg(u, 'requests.review', r.organization_id);
    if (['pending', 'review'].includes(r.status)) return isPpoReviewer(u, r.organization_id);
    if (['sent', 'approved'].includes(r.status)) return canOrg(u, 'requests.final', r.organization_id);
    return false;
  };
  const finalSees = (u, r) => (r.type === 'aid' || r.sent_at) && ['sent', 'approved', 'paid', 'rejected'].includes(r.status) && canOrg(u, 'requests.final', r.organization_id);
  const reqLoad = (u, id) => { const r = db.requests.find((x) => x.id === +id); if (!r || (r.user_id !== u.id && !canOrg(u, 'requests.review', r.organization_id) && !canOrg(u, 'requests.view', r.organization_id) && !finalSees(u, r))) throw new E(404, 'Заявка не найдена'); return r; };
  const addMonths = (s, n) => { const d = new Date(String(s).replace(' ', 'T')); d.setMonth(d.getMonth() + n); return d; };
  const dRu = (d) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
  /** Ограничения Положения: стаж и «по одному основанию не чаще раза в год» (настройки — reference.json). */
  const aidProblem = (u, t) => {
    const lim = REF.aid_limits || {}; const months = lim.membership_months || 12;
    const since = u.union_joined_at || u.joined_current_at;
    if (!since || addMonths(since, months) > new Date()) return `Право на материальную помощь возникает при непрерывном стаже членства не менее ${months} мес. (п. 6 Положения)`;
    const rep = t.repeat_months === undefined ? 12 : t.repeat_months; if (rep === null) return null;
    const counted = lim.counted_statuses || ['pending', 'review', 'sent', 'approved', 'paid'];
    const prev = db.requests.filter((r) => r.user_id === u.id && r.type === 'aid' && r.aid_type === t.id && counted.includes(r.status)).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (!prev) return null;
    const ok = ['approved', 'paid'].includes(prev.status) && prev.decided_at; const basis = ok ? prev.decided_at : prev.created_at; const until = addMonths(basis, rep);
    if (until <= new Date()) return null;
    return `По основанию «${t.label}» заявка №${prev.id} уже ${ok ? 'одобрена ' + dRu(addMonths(basis, 0)) : 'подана ' + dRu(addMonths(prev.created_at, 0)) + ' и ещё рассматривается'}. Повторно по этому основанию можно обратиться с ${dRu(until)} (п. 7 Положения: не более одного раза в год).`;
  };
  const notifyUpper = (oid, text, link, ic, perms = ['requests.final']) => {
    const path = orgPath(oid); const sent = new Set();
    db.roles.filter((r) => perms.some((p) => PERMS[r.code].includes(p)) && (r.scope_type === 'global' || (r.scope_type === 'territory' && path.startsWith((terr(r.scope_id) || {}).path || '#'))))
      .forEach((r) => { if (!sent.has(r.user_id)) { sent.add(r.user_id); notify(r.user_id, text, link, ic); } });
  };
  on('GET', '/requests', (c) => {
    const u = me(c); let list;
    if (c.q.scope === 'org') { if (!can(u, 'requests.review') && !can(u, 'requests.final') && !can(u, 'requests.view')) throw new E(403, 'Недостаточно прав'); list = db.requests.filter((r) => canOrg(u, 'requests.review', r.organization_id) || finalSees(u, r) || canOrg(u, 'requests.view', r.organization_id)); }
    else list = db.requests.filter((r) => r.user_id === u.id);
    if (c.q.status) { const m = { open: ['pending', 'review', 'sent'], done: ['approved', 'paid'], city: ['sent'] }[c.q.status] || [c.q.status]; list = list.filter((r) => m.includes(r.status)); }
    if (c.q.type) list = list.filter((r) => r.type === c.q.type);
    if (+c.q.organization_id) list = list.filter((r) => r.organization_id === +c.q.organization_id);
    const years = [...new Set(list.map((r) => +r.created_at.slice(0, 4)))].sort((a, b) => b - a);
    if (+c.q.year) list = list.filter((r) => +r.created_at.slice(0, 4) === +c.q.year);
    return { items: list.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)).map(shapeReq), years };
  });
  on('GET', '/requests/aid-eligibility', (c) => { const u = me(c); return { items: REF.aid_types.map((t) => ({ aid_type: t.id, problem: aidProblem(u, t) })) }; });
  on('GET', '/requests/{id}', (c) => {
    const u = me(c); const r = reqLoad(u, c.p.id); const actions = flowOf(r)[r.status].filter((to) => allowedTo(u, r, to));
    const who = (id) => { const x = db.users.find((y) => y.id === id); return x ? { last_name: x.last_name, first_name: x.first_name } : null; };
    return { request: { ...shapeReq(r), files: r.files || [], actions, can_review: actions.length > 0, petition: r.petition || null, sent_by: who(r.sent_by), decided_by: who(r.decided_by),
      history: db.history.filter((h) => h.request_id === r.id).map((h) => { const a = db.users.find((x) => x.id === h.actor_id) || {}; return { ...h, last_name: a.last_name, first_name: a.first_name }; }) } };
  });
  on('POST', '/requests', (c) => {
    const u = me(c); const type = c.b.type; if (!['aid', 'join', 'dues', 'leave'].includes(type)) throw new E(422, 'Выберите тип заявки');
    if (type === 'join') { if (u.member_status === 'active') throw new E(422, 'Вы уже состоите в Профсоюзе'); }
    else if (u.member_status !== 'active') throw new E(403, 'Подавать заявки могут действующие члены профсоюза');
    if (type !== 'aid' && db.requests.some((r) => r.user_id === u.id && r.type === type && ['pending', 'review', 'sent'].includes(r.status))) throw new E(422, 'Такое заявление уже отправлено и рассматривается');
    let amount = null, aid_type = null; const saved = [];
    if (type === 'aid') {
      const t = aidT(c.b.aid_type); if (!t) throw new E(422, 'Выберите вид помощи из списка'); aid_type = t.id; amount = t.amount;
      const pr = aidProblem(u, t); if (pr) throw new E(422, pr, { aid_type: pr });
      t.docs.forEach((label, i) => { const f = c.files[`files[${i}]`]; if (!f) throw new E(422, 'Приложите документ: ' + label); if (!/pdf|jpe?g|png/i.test(f.type + f.name)) throw new E(422, 'Допустимы только PDF, JPG и PNG: «' + f.name + '»'); const fid = 'f' + Date.now() + i; files.set(fid, { url: URL.createObjectURL(f), name: f.name, mime: f.type }); saved.push({ id: fid, original_name: f.name, mime: f.type, size: f.size, doc_label: label }); });
    } else if (type === 'dues' && u.dues_deduction) throw new E(422, 'Удержание взносов уже оформлено');
    if (type === 'aid' && (String(c.b.reason || '').trim().match(/\S+/g) || []).length > 100) throw new E(422, 'Комментарий — не более 100 слов');
    const st = c.files.statement; if (st) { const fid = 'f' + Date.now() + 's'; files.set(fid, { url: URL.createObjectURL(st), name: st.name, mime: 'application/msword' }); saved.push({ id: fid, original_name: st.name, mime: 'application/msword', size: st.size, doc_label: 'Заявление (утверждённая форма)' }); }
    // заявление председателя/администратора ППО по своей организации — сразу в Горком
    const toCity = isPpoReviewer(u, u.organization_id); const now = nowStr();
    const id = nextId('requests'); db.requests.push({ id, user_id: u.id, organization_id: u.organization_id, type, aid_type, amount, reason: c.b.reason || null, status: toCity ? 'sent' : 'pending', created_at: now, updated_at: now, files: saved, ...(toCity ? { sent_at: now, sent_by: u.id } : {}) });
    db.history.push({ request_id: id, status: 'pending', comment: 'Заявка создана', actor_id: u.id, created_at: now });
    if (toCity) db.history.push({ request_id: id, status: 'sent', comment: 'Заявление председателя (администратора) ППО — направлено в Горком', actor_id: u.id, created_at: now });
    if (type === 'join' && u.member_status !== 'pending') { u.member_status = 'pending'; db.mh.push({ user_id: u.id, organization_id: u.organization_id, event: 'applied', note: 'Заявление о вступлении', created_at: now }); }
    const what = { join: 'Новое заявление о вступлении', dues: 'Новое заявление на удержание взносов', leave: 'Новое заявление о выходе', aid: 'Новая заявка на матпомощь' }[type];
    if (toCity) notifyUpper(u.organization_id, `${what} от председателя ППО: ${u.last_name} ${u.first_name}`, '#/requests/' + id, 'inbox');
    else notifyAdmins(u.organization_id, 'requests.review', `${what} от ${u.last_name} ${u.first_name}`, '#/requests/' + id, 'inbox');
    audit(u, 'request.create', 'request', id, { type, aid_type }); return { id, status: toCity ? 'sent' : 'pending' };
  });
  on('POST', '/requests/{id}/status', (c) => {
    const u = me(c); const r = reqLoad(u, c.p.id); const st = c.b.status; const comment = String(c.b.comment || '').trim();
    const mine = r.user_id === u.id; const withdraw = mine && st === 'rejected' && r.status === 'pending';
    if (!STATUS[st]) throw new E(422, 'Некорректный статус');
    if (!flowOf(r)[r.status].includes(st)) {
      if (r.type === 'aid' && st === 'approved' && ['pending', 'review'].includes(r.status)) throw new E(403, 'Одобрить заявку на матпомощь может только Горком (городской профсоюз). Профком отправляет заявку в Горком.');
      throw new E(400, 'Недопустимый переход статуса');
    }
    if (!withdraw) { if (mine) throw new E(403, 'Нельзя рассматривать собственную заявку'); if (!allowedTo(u, r, st)) throw new E(403, r.type === 'aid' && r.status === 'sent' ? 'Заявка уже отправлена в Горком и рассматривается там' : 'Недостаточно прав'); }
    if (st === 'rejected' && !withdraw && !comment) throw new E(422, 'Укажите причину отказа', { comment: 'Обязательно' });
    const from = r.status; const now = nowStr(); r.status = st; r.updated_at = now;
    if (st === 'sent') Object.assign(r, { sent_at: now, sent_by: u.id, petition: String(c.b.petition || '').trim() || null });
    if (['approved', 'rejected'].includes(st) && !withdraw) Object.assign(r, { decided_at: now, decided_by: u.id, reject_reason: st === 'rejected' ? comment : null });
    db.history.push({ request_id: r.id, status: st, comment: withdraw ? 'Отозвана заявителем' : (comment || null), actor_id: u.id, created_at: now });
    const ap = db.users.find((x) => x.id === r.user_id);
    if (st === 'approved' && r.type === 'dues') ap.dues_deduction = true;
    if (st === 'approved' && r.type === 'join' && ['pending', 'rejected'].includes(ap.member_status)) activateMember(ap, null, null);
    if (st === 'rejected' && r.type === 'join' && !withdraw && ap.member_status === 'pending') { ap.member_status = 'rejected'; db.mh.push({ user_id: ap.id, organization_id: ap.organization_id, event: 'rejected', note: comment, created_at: now }); }
    if (st === 'approved' && r.type === 'leave') { Object.assign(ap, { member_status: 'left', left_at: today(), dues_deduction: false }); db.roles = db.roles.filter((x) => !(x.user_id === ap.id && x.code !== 'member')); }
    if (!withdraw) {
      const link = '#/requests/' + r.id;
      const lbl = r.type !== 'aid' && st === 'approved' ? 'Подтверждено' : STATUS[st]; const fin = ['approved', 'rejected', 'paid'].includes(st);
      notify(r.user_id, `Заявка №${r.id}: ${lbl.toLowerCase()}${st === 'rejected' && comment ? '. Причина: ' + comment : ''}${fin ? '. ' + REVIEWED_NOTE : ''}`, link, st === 'rejected' ? 'alert' : 'check-circle');
      if (st === 'sent') notifyUpper(r.organization_id, `Новая заявка на матпомощь из ${(org(r.organization_id) || {}).short_name}: ${ap.last_name} ${ap.first_name}`, link, 'inbox');
      if (['approved', 'rejected', 'paid'].includes(st) && (r.type === 'aid' || r.sent_at) && from !== 'pending') notifyAdmins(r.organization_id, 'requests.review', `Горком: заявка №${r.id} — ${STATUS[st].toLowerCase()}`, link, st === 'rejected' ? 'alert' : 'check-circle');
    }
    audit(u, 'request.status', 'request', r.id, { from, to: st }); return { ok: true };
  });

  // контент
  const visible = (oid, row) => row.scope_type === 'global' || (row.scope_type === 'organization' && row.scope_id === oid) || (row.scope_type === 'territory' && orgPath(oid).split('/').includes(String(row.scope_id)));
  // поправки 18.12: ЧП видит материалы своей ППО, ППО — и Горкома, Горком — свои и ЦК, ЦК — свои
  const viewerLevel = (u) => { let l = 'member'; for (const r of u.roles) { if (r.code === 'member' || r.code === 'city_accountant') continue; if (r.scope_type === 'global') return 'global'; if (r.scope_type === 'territory') l = 'territory'; else if (r.scope_type === 'organization' && r.permissions.includes('content.manage') && l === 'member') l = 'ppo'; } return l; };
  const visibleFor = (u, o) => {
    const lvl = o && o !== u.organization_id ? 'ppo' : viewerLevel(u);
    if (lvl === 'global') return isSuper(u) ? () => true : (row) => row.scope_type === 'global';
    if (lvl === 'territory') { const z = zones(u, 'content.view'); return (row) => row.scope_type === 'global' || (row.scope_type === 'territory' && z.paths.some((pth) => { const t = terr(row.scope_id); return t && (t.path.startsWith(pth) || pth.split('/').includes(String(row.scope_id))); })); }
    if (lvl === 'ppo') return (row) => (row.scope_type === 'organization' && row.scope_id === o) || (row.scope_type === 'territory' && orgPath(o).split('/').includes(String(row.scope_id)));
    return (row) => row.scope_type === 'organization' && row.scope_id === o;
  };
  const ctxOrg = (u, c) => { const o = c.q.organization_id || c.b.organization_id; if (!o || +o === u.organization_id) return u.organization_id; if (!canOrg(u, 'content.manage', o)) throw new E(403, 'Нет доступа к этой организации'); return +o; };
  const canEdit = (u, row) => canScope(u, 'content.manage', row.scope_type, row.scope_id);
  const target = (u, b) => { const lvl = viewerLevel(u); const t = b.scope_type || (lvl === 'global' ? 'global' : lvl === 'territory' ? 'territory' : 'organization'); const ownTerr = (u.roles.find((r) => r.scope_type === 'territory' && r.permissions.includes('content.manage')) || {}).scope_id; const id = t === 'organization' ? (+b.scope_id || u.organization_id) : t === 'territory' ? (+b.scope_id || ownTerr) : null; if (!canScope(u, 'content.manage', t, id)) throw new E(403, 'Нет прав публиковать в этой зоне'); return [t, id]; };
  /** Прошедшие объявления и мероприятия — в архиве год, затем удаляются (поправки 22.12). */
  const purgeArchive = () => { const d = new Date(); d.setFullYear(d.getFullYear() - 1); const lim = ymd(d); db.announcements = db.announcements.filter((a) => !a.event_date || a.event_date >= lim); db.events = db.events.filter((e) => e.starts_at.slice(0, 10) >= lim); };
  /* ------------------------------------------------------------ документы ППО для Горкома (как SubmissionsController) */
  const AW = { gramota: 'Грамота', letter: 'Благодарственное письмо' };
  const OCC = { mar8: { date: '03-08' }, may7: { date: '05-07' }, teacher: { date: '10-05' }, age50: { age: 50 }, age60: { age: 60 }, age70: { age: 70 }, pension: {} };
  const AW_OCC = { gramota: ['mar8', 'may7', 'teacher'], letter: ['age50', 'age60', 'age70', 'pension'] };
  const GROUPS = { award: ['award'], finance: ['fin_report', 'fin_act'], stats: ['stat_form'] }; const KINDS = ['award', 'fin_report', 'fin_act', 'stat_form'];
  const STATS = { total: 'Всего работников', members: 'Всего членов профсоюза', pedagogues: 'Педагогов', others: 'Другие работники', leave: 'В декретном отпуске', men: 'Мужчин', women: 'Женщин', youth: 'Молодёжи до 35 лет', accepted: 'Принято за год', first_time: 'Впервые вступившие', left: 'Выбыло за год', left_move: 'Перешли в другую организацию', left_will: 'По причине нежелания', exp40: 'Общий стаж более 40 лет' };
  const FMON = { held: 'Удержано', paid: 'Перечислено', opening: 'Остаток взносов', culture: 'Культмассовые', aid: 'Материальная помощь', sport: 'Спартакиада', tour: 'Туристический слёт', camp: 'Пришкольный лагерь', office: 'Хозяйственные', other: 'Прочие расходы', rest: 'Остаток на конец года' };
  const decPerm = (k) => k === 'fin_report' ? 'finreport.manage' : 'requests.final';
  const SUB_L = { award: { draft: 'Черновик', sent: 'На согласовании', approved: 'Согласовано', rejected: 'Отказано' }, fin: { draft: 'Черновик', sent: 'Отправлен в Горком', approved: 'Принят', rejected: 'Возвращён на доработку' } };
  const subLabel = (k, s) => SUB_L[k === 'award' ? 'award' : 'fin'][s];
  const ownOrgs = (u) => u.roles.filter((r) => r.scope_type === 'organization' && r.permissions.includes('requests.review')).map((r) => r.scope_id);
  const subSee = (u, s) => ownOrgs(u).includes(s.organization_id) || (s.status !== 'draft' && (canOrg(u, 'requests.final', s.organization_id) || canOrg(u, 'requests.view', s.organization_id) || (s.kind === 'fin_report' && canOrg(u, 'finreport.manage', s.organization_id))));
  const canFix = (u, s) => ['fin_report', 'stat_form'].includes(s.kind) && ['sent', 'approved'].includes(s.status) && !ownOrgs(u).includes(s.organization_id) && canOrg(u, decPerm(s.kind), s.organization_id);
  const subLoad = (u, id) => { const s = db.subs.find((x) => x.id === +id && !x.deleted_at); if (!s || !subSee(u, s)) throw new E(404, 'Документ не найден'); return s; };
  const subShape = (s) => { const w = (id) => { const x = db.users.find((y) => y.id === id); return x ? [x.last_name, x.first_name].filter(Boolean).join(' ') : null; }; const { data, deleted_at, ...r } = s; return { ...r, status_label: subLabel(s.kind, s.status), organization: (org(s.organization_id) || {}).short_name, author: w(s.created_by), decided_by: w(s.decided_by) }; };
  const subLog = (id, status, comment, actor) => db.subHist.push({ submission_id: id, status, comment: comment || null, actor_id: actor, created_at: nowStr() });
  const plusM = (d, m) => { const x = new Date(d); x.setMonth(x.getMonth() + m); return ymd(x); };
  const subWarn = (s) => { const d = s.data; const m = db.users.find((x) => x.id === d.member_id) || {}; const base = s.sent_at && s.status !== 'rejected' ? s.sent_at.slice(0, 10) : today(); const since = m.union_joined_at || m.joined_current_at; const out = []; const ru = (x) => x.slice(0, 10).split('-').reverse().join('.');
    if (d.award === 'gramota') { if (!since || since > plusM(base, -36)) out.push('Стаж в Профсоюзе меньше 3 лет. Грамотой награждают непрерывных членов Профсоюза со стажем не менее 3 лет (п. 3.1.4 Положения)');
      const prev = db.subs.filter((x) => x.kind === 'award' && x.status === 'approved' && x.data.member_id === d.member_id && x.data.award === 'gramota' && x.id !== s.id && !x.deleted_at).map((x) => x.decided_at).sort().pop(); if (prev && prev.slice(0, 10) > plusM(base, -36)) out.push('Грамоту уже согласовали ' + ru(prev) + '. Повторно ею награждают не раньше чем через 3 года'); }
    const o = OCC[d.occasion] || {}; let due = null; if (o.date) { due = base.slice(0, 4) + '-' + o.date; if (due < base) due = (+base.slice(0, 4) + 1) + '-' + o.date; }
    if (o.age && m.birth_date) { due = (+m.birth_date.slice(0, 4) + o.age) + m.birth_date.slice(4); if (Math.abs(+due.slice(0, 4) - +base.slice(0, 4)) > 1) { out.push(`По дате рождения ${o.age} лет исполняется ${ru(due)}. Проверьте основание`); due = null; } }
    if (due && due >= base && due < plusM(base, 1)) out.push('До ' + ru(due) + ' меньше месяца. Ходатайство подают не позднее чем за 1 месяц до вручения (п. 2.2 Положения)'); return out; };
  const subPrepare = (u, oid, kind, inp, send, id, base0) => { const o = org(oid); const base = base0 || { org: o.name, chair: fullName(u) };
    if (kind === 'award') { if (!AW[inp.award]) throw new E(422, 'Выберите вид награды'); if (!OCC[inp.occasion]) throw new E(422, 'Выберите основание'); if (!AW_OCC[inp.award].includes(inp.occasion)) throw new E(422, inp.award === 'gramota' ? 'Грамотой награждают к 8 марта, 7 мая и Дню учителя. К юбилею и пенсионному возрасту выберите Благодарственное письмо' : 'Благодарственное письмо вручают к юбилею 50, 60, 70 лет и достижению пенсионного возраста. К празднику выберите Грамоту', { occasion: 'Не подходит к награде' }); const m = db.users.find((x) => x.id === +inp.member_id && x.organization_id === oid && x.member_status === 'active');
      if (!m) throw new E(422, 'Этого человека нет среди членов Профсоюза вашей организации в ЦСП. Сначала внесите его в раздел «Члены Профсоюза», потом выберите из списка', { member: 'Выберите из списка' });
      const dup = db.subs.find((x) => x.kind === 'award' && x.data.member_id === m.id && x.status === 'sent' && !x.deleted_at && x.id !== id); if (send && dup) throw new E(409, `По этому человеку ходатайство №${dup.id} уже на согласовании в Горкоме`);
      const up = upperRowTerr(o.territory_id) || {}; const data = { ...base, award: inp.award, occasion: inp.occasion, note: inp.note || null, date: inp.date || null, member_id: m.id, member: fullName(m), position: (posOf(m.position_id) || {}).name || '', upper: up.short_name || up.name || '', head: up.head_name || '' };
      return { title: `${AW[inp.award]} — ${data.member}`, doc_date: data.date, year: null, data }; }
    if (kind === 'stat_form') { if (!isDate(inp.date)) throw new E(422, 'Укажите «По состоянию на»', { date: 'Обязательно' }); const data = { ...base, date: inp.date, director: inp.director || null };
      Object.entries(STATS).forEach(([k, l]) => { const v = String(inp[k] ?? '').replace(/\s/g, ''); if (v && !/^\d{1,6}$/.test(v)) throw new E(422, `«${l}»: укажите целое число`, { [k]: 'Только цифры' }); data[k] = v === '' ? null : +v; });
      if (send) { ['total', 'members', 'first_time', 'exp40'].forEach((k) => { if (data[k] === null) throw new E(422, `Заполните: ${STATS[k]} (если таких нет, поставьте 0)`, { [k]: 'Обязательно' }); });
        const dup = db.subs.find((x) => x.kind === kind && x.organization_id === oid && x.doc_date === inp.date && ['sent', 'approved'].includes(x.status) && !x.deleted_at && x.id !== id); if (dup) throw new E(409, `Сведения на эту дату уже отправлены в Горком (№${dup.id})`); }
      return { title: 'Статистические сведения на ' + inp.date.split('-').reverse().join('.'), doc_date: inp.date, year: +inp.date.slice(0, 4), data }; }
    const year = +inp.year; if (!(year >= 2020 && year <= new Date().getFullYear())) throw new E(422, 'Укажите отчётный год');
    const sum = (k) => { const v = String(inp[k] ?? '').replace(/[\s\u00a0]/g, '').replace(',', '.'); if (v === '') return null; if (!/^\d{1,12}(\.\d{1,2})?$/.test(v)) throw new E(422, 'Укажите сумму цифрами', { [k]: 'Только цифры' }); return +v; };
    const data = { ...inp, ...base, year }; ['held', 'paid', 'opening', 'rest', 'culture', 'aid', 'sport', 'tour', 'camp', 'office', 'other'].forEach((k) => { data[k] = sum(k); });
    if (send) { if (data.held === null) throw new E(422, 'Заполните: Удержано взносов', { held: 'Обязательно' }); if (data.paid === null) throw new E(422, 'Заполните: Перечислено взносов', { paid: 'Обязательно' });
      const dup = db.subs.find((x) => x.kind === kind && x.organization_id === oid && x.year === year && ['sent', 'approved'].includes(x.status) && !x.deleted_at && x.id !== id); if (dup) throw new E(409, `Документ за ${year} год уже отправлен в Горком (№${dup.id})`); }
    return { title: `${kind === 'fin_report' ? 'Отчёт по финансам' : 'Акт Ревизионной комиссии'} за ${year} год`, doc_date: kind === 'fin_report' ? `${year}-12-31` : inp.date || null, year, data }; };
  const subSend = (u, s) => { if (!['draft', 'rejected'].includes(s.status)) throw new E(409, 'Документ уже отправлен'); Object.assign(s, { status: 'sent', sent_at: nowStr(), sent_by: u.id, decided_at: null, decided_by: null, decision_comment: null, updated_at: nowStr() }); subLog(s.id, 'sent', null, u.id);
    notifyUpper(s.organization_id, `${{ award: 'Ходатайство о награждении', stat_form: 'Статистика' }[s.kind] || 'Финансовый документ'} из ${org(s.organization_id).short_name}: ${s.title}`, '#/submissions/' + s.id, { award: 'award', stat_form: 'chart' }[s.kind] || 'wallet', s.kind === 'fin_report' ? ['finreport.manage', 'requests.final'] : ['requests.final']); };
  const subEdit = (u, s) => { if (!ownOrgs(u).includes(s.organization_id)) throw new E(403, 'Исправить документ может только Профком, который его составил'); if (!['draft', 'rejected'].includes(s.status)) throw new E(409, 'Документ уже в Горкоме: исправить его можно после возврата'); };
  on('GET', '/submissions/people', (c) => { const u = me(c); const oid = ownOrgs(u)[0]; if (!oid) throw new E(403, 'Ходатайство о награждении подаёт Председатель Профкома'); const w = String(c.q.q || '').toLowerCase().split(/\s+/).filter(Boolean);
    return { items: db.users.filter((x) => x.organization_id === oid && x.member_status === 'active' && w.every((k) => [x.last_name, x.first_name, x.middle_name].some((n) => String(n || '').toLowerCase().startsWith(k)))).sort((a, b) => fullName(a).localeCompare(fullName(b))).slice(0, 12).map((x) => ({ id: x.id, name: fullName(x), position: (posOf(x.position_id) || {}).name || null, birth_date: x.birth_date, since: x.union_joined_at || x.joined_current_at })) }; });
  on('GET', '/submissions', (c) => { const u = me(c); if (!ownOrgs(u).length && !can(u, 'requests.final') && !can(u, 'requests.view') && !can(u, 'finreport.manage')) throw new E(403, 'Недостаточно прав'); const kinds = GROUPS[c.q.group] || KINDS;
    return { items: db.subs.filter((s) => !s.deleted_at && kinds.includes(s.kind) && subSee(u, s) && (!c.q.status || s.status === c.q.status)).sort((a, b) => b.updated_at.localeCompare(a.updated_at) || b.id - a.id).map(subShape), can_create: ownOrgs(u).length > 0 }; });
  on('GET', '/submissions/{id}', (c) => { const u = me(c); const s = subLoad(u, c.p.id); const own = ownOrgs(u).includes(s.organization_id);
    return { item: { ...subShape(s), data: s.data, warnings: s.kind === 'award' ? subWarn(s) : [], can_edit: own && ['draft', 'rejected'].includes(s.status), can_delete: own && s.status === 'draft', can_fix: canFix(u, s), can_decide: !own && s.status === 'sent' && canOrg(u, decPerm(s.kind), s.organization_id),
      history: db.subHist.filter((h) => h.submission_id === s.id).map((h) => { const a = db.users.find((x) => x.id === h.actor_id) || {}; return { status: h.status, label: h.status === 'fixed' ? 'Исправлено Горкомом' : subLabel(s.kind, h.status), comment: h.comment, created_at: h.created_at, last_name: a.last_name, first_name: a.first_name }; }) } }; });
  on('POST', '/submissions', (c) => { const u = me(c); const oid = ownOrgs(u)[0]; if (!oid) throw new E(403, 'Документ составляет Председатель Профкома'); if (!KINDS.includes(c.b.kind)) throw new E(422, 'Выберите вид документа');
    const row = subPrepare(u, oid, c.b.kind, c.b.data || {}, !!c.b.send, 0); const s = { id: nextId('subs'), kind: c.b.kind, organization_id: oid, ...row, status: 'draft', created_by: u.id, created_at: nowStr(), updated_at: nowStr(), sent_at: null, decided_at: null, decided_by: null, decision_comment: null, deleted_at: null };
    db.subs.push(s); subLog(s.id, 'draft', 'Документ создан', u.id); audit(u, 'submission.create', 'submission', s.id, { kind: s.kind }); if (c.b.send) subSend(u, s); return { id: s.id }; });
  const subFix = (u, s, c) => { if (c.b.updated_at && c.b.updated_at !== s.updated_at) throw new E(409, 'Документ только что изменил другой сотрудник. Обновите страницу и внесите правку заново'); const old = s.data;
    const row = subPrepare(u, s.organization_id, s.kind, { ...(c.b.data || {}), year: old.year, date: old.date, director: old.director }, true, s.id, { org: old.org, chair: old.chair }); const sh = (v) => v === null || v === undefined ? 'пусто' : Number(v).toLocaleString('ru-RU');
    const diff = Object.entries(s.kind === 'fin_report' ? FMON : STATS).filter(([k]) => (old[k] ?? null) !== (row.data[k] ?? null)).map(([k, l]) => `${l}: ${sh(old[k])} → ${sh(row.data[k])}`); if (!diff.length) return { id: s.id, changed: false };
    Object.assign(s, row, { updated_at: nowStr() }); subLog(s.id, 'fixed', diff.join('; '), u.id); notifyAdmins(s.organization_id, 'requests.review', `Горком исправил: ${s.title}. Что изменено, видно в истории документа`, '#/submissions/' + s.id, 'edit'); audit(u, 'submission.fix', 'submission', s.id, {}); return { id: s.id, changed: true }; };
  on('GET', '/submissions/stats', (c) => { const u = me(c); const oid = +c.q.organization_id || ownOrgs(u)[0]; if (!oid) throw new E(403, 'Выберите первичную организацию'); if (c.q.organization_id && !canOrg(u, 'members.view', oid)) throw new E(403, 'Нет доступа к этой организации'); const fresh = new Set(); const day = c.q.date; if (!isDate(day)) throw new E(422, 'Укажите дату'); const from = day.slice(0, 4) + '-01-01';
    const young = (+day.slice(0, 4) - 35) + day.slice(4); const v = { members: 0, pedagogues: 0, others: 0, leave: 0, men: 0, women: 0, youth: 0 }; let no = 0;
    db.users.filter((x) => x.organization_id === oid && (!x.joined_current_at || x.joined_current_at <= day) && (x.member_status === 'active' || (x.member_status === 'left' && x.left_at > day))).forEach((x) => { v.members++; v[x.on_leave ? 'leave' : (posOf(x.position_id) || {}).group === 'Педагоги' ? 'pedagogues' : 'others']++; if (x.gender === 'm') v.men++; else if (x.gender === 'f') v.women++; else no++; if (x.birth_date > young) v.youth++; });
    const inn = new Set(), out = {}; db.mh.filter((h) => h.created_at.slice(0, 10) >= from && h.created_at.slice(0, 10) <= day).forEach((h) => { const x = db.users.find((y) => y.id === h.user_id) || {};
      if (h.event === 'joined' && h.organization_id === oid && !(/^Добавлен/.test(h.note || '') && x.union_joined_at && x.union_joined_at < from)) { inn.add(h.user_id); if (!x.previous_member && !(x.union_joined_at && x.union_joined_at < from) && !db.mh.some((y) => y !== h && y.user_id === h.user_id && ['joined', 'left', 'transferred'].includes(y.event) && y.created_at < h.created_at)) fresh.add(h.user_id); } if (h.event === 'transferred' && h.organization_id === oid) inn.add(h.user_id); if (h.event === 'transferred' && h.from_id === oid) out[h.user_id] = 'move';
      if (h.event === 'left' && h.organization_id === oid) out[h.user_id] = /переход|переш|перев/i.test(h.note || '') ? 'move' : /желан/i.test(h.note || '') ? 'will' : 'other'; });
    const by = (k) => Object.values(out).filter((z) => z === k).length; return { date: day, values: { ...v, accepted: inn.size, first_time: fresh.size, left: Object.keys(out).length, left_move: by('move'), left_will: by('will') }, no_gender: no, org: org(oid).name, director: org(oid).director_name || null, chair: (db.roles.filter((z) => z.code === 'ppo_admin' && z.scope_id === oid).map((z) => fullName(db.users.find((y) => y.id === z.user_id)))[0]) || '' }; });
  on('PATCH', '/submissions/{id}', (c) => { const u = me(c); const s = subLoad(u, c.p.id); if (canFix(u, s)) return subFix(u, s, c); subEdit(u, s); Object.assign(s, subPrepare(u, s.organization_id, s.kind, c.b.data || {}, !!c.b.send, s.id), { updated_at: nowStr() }); if (c.b.send) subSend(u, s); return { id: s.id }; });
  on('POST', '/submissions/{id}/send', (c) => { const u = me(c); const s = subLoad(u, c.p.id); subEdit(u, s); Object.assign(s, subPrepare(u, s.organization_id, s.kind, s.data, true, s.id)); subSend(u, s); return { ok: true }; });
  on('POST', '/submissions/{id}/decision', (c) => { const u = me(c); const s = subLoad(u, c.p.id); const to = c.b.status; if (!['approved', 'rejected'].includes(to)) throw new E(422, 'Выберите решение'); if (ownOrgs(u).includes(s.organization_id) || !canOrg(u, decPerm(s.kind), s.organization_id)) throw new E(403, s.kind === 'fin_report' ? 'Отчёт по финансам принимает бухгалтер Горкома' : 'Решение принимает Горком');
    if (s.status !== 'sent') throw new E(409, 'По документу уже принято решение — обновите страницу'); const cm = String(c.b.comment || '').trim(); if (to === 'rejected' && !cm) throw new E(422, 'Укажите причину', { comment: 'Обязательно' });
    Object.assign(s, { status: to, decided_at: nowStr(), decided_by: u.id, decision_comment: cm || null, updated_at: nowStr() }); subLog(s.id, to, cm, u.id);
    notifyAdmins(s.organization_id, 'requests.review', `Горком: ${s.title} — ${subLabel(s.kind, to).toLowerCase()}${to === 'rejected' ? '. Причина: ' + cm : ''}`, '#/submissions/' + s.id, to === 'approved' ? 'check-circle' : 'alert'); audit(u, 'submission.decision', 'submission', s.id, { to }); return { ok: true }; });
  on('DELETE', '/submissions/{id}', (c) => { const u = me(c); const s = subLoad(u, c.p.id); if (!ownOrgs(u).includes(s.organization_id) || s.status !== 'draft') throw new E(403, 'Удалить можно только черновик своей организации'); s.deleted_at = nowStr(); return { ok: true }; });

  on('GET', '/announcements', (c) => { const u = me(c); const o = ctxOrg(u, c); purgeArchive(); const vis = visibleFor(u, o); const isOld = (a) => !!a.event_date && a.event_date < today(); const arch = !!c.q.archive; return { archive: arch, archive_count: db.announcements.filter(vis).filter(isOld).length, items: db.announcements.filter(vis).filter((a) => isOld(a) === arch).sort((a, b) => arch ? b.event_date.localeCompare(a.event_date) : (b.pinned - a.pinned) || b.created_at.localeCompare(a.created_at)).map((a) => { const au = db.users.find((x) => x.id === a.author_id) || {}; return { ...a, pinned: !!a.pinned, scope_name: scopeName(a.scope_type, a.scope_id), author: (au.first_name || '') + ' ' + (au.last_name || ''), can_edit: canEdit(u, a) }; }), can_create: can(u, 'content.manage') }; });
  const saveAnn = (c) => { const u = me(c); const b = c.b; const d = { title: req(b, 'title', 'Заголовок'), body: req(b, 'body', 'Текст'), tag: req(b, 'tag', 'Рубрика'), pinned: !!b.pinned, event_date: b.event_date || null }; if (d.event_date && !/^\d{4}-\d{2}-\d{2}$/.test(d.event_date)) throw new E(422, 'Некорректная дата проведения', { event_date: 'ГГГГ-ММ-ДД' }); if (c.p.id) { const a = db.announcements.find((x) => x.id === +c.p.id); if (!a) throw new E(404, 'Не найдено'); if (!canEdit(u, a)) throw new E(403, 'Недостаточно прав'); Object.assign(a, d); return { id: a.id }; } const [t, sid] = target(u, b); const id = nextId('announcements'); db.announcements.push({ id, scope_type: t, scope_id: sid, ...d, author_id: u.id, created_at: nowStr() }); if (t === 'organization') db.users.filter((x) => x.organization_id === sid && x.member_status === 'active' && x.id !== u.id).forEach((x) => notify(x.id, 'Новое объявление: «' + d.title + '»', '#/announcements', 'megaphone')); audit(u, 'announcement.save', 'announcement', id); return { id }; };
  on('POST', '/announcements', saveAnn); on('PATCH', '/announcements/{id}', saveAnn);
  on('DELETE', '/announcements/{id}', (c) => { const u = me(c); const a = db.announcements.find((x) => x.id === +c.p.id); if (!a) throw new E(404, 'Не найдено'); if (!canEdit(u, a)) throw new E(403, 'Недостаточно прав'); db.announcements = db.announcements.filter((x) => x !== a); return { ok: true }; });
  on('GET', '/events', (c) => { const u = me(c); const o = ctxOrg(u, c); purgeArchive(); const vis = visibleFor(u, o); return { items: db.events.filter(vis).sort((a, b) => b.starts_at.localeCompare(a.starts_at)).map((e) => ({ ...e, registered: db.regs.filter((r) => r.event_id === e.id).length, going: db.regs.some((r) => r.event_id === e.id && r.user_id === u.id), scope_name: scopeName(e.scope_type, e.scope_id), can_edit: canEdit(u, e) })), can_create: can(u, 'content.manage') }; });
  on('POST', '/events', (c) => { const u = me(c); const b = c.b; const [t, sid] = target(u, b); const d = { title: req(b, 'title', 'Название'), category: req(b, 'category', 'Категория'), starts_at: req(b, 'starts_at', 'Дата и время').replace('T', ' ').slice(0, 16) + ':00', place: req(b, 'place', 'Место'), description: b.description || '', capacity: Math.max(1, +b.capacity || 50) }; const id = nextId('events'); db.events.push({ id, scope_type: t, scope_id: sid, ...d, author_id: u.id, created_at: nowStr() }); return { id }; });
  on('DELETE', '/events/{id}', (c) => { const u = me(c); const e = db.events.find((x) => x.id === +c.p.id); if (!e) throw new E(404, 'Не найдено'); if (!canEdit(u, e)) throw new E(403, 'Недостаточно прав'); db.events = db.events.filter((x) => x !== e); return { ok: true }; });
  on('POST', '/events/{id}/rsvp', (c) => { const u = me(c); if (u.member_status !== 'active') throw new E(403, 'Регистрация доступна действующим членам профсоюза'); const e = db.events.find((x) => x.id === +c.p.id); if (!e || !visible(u.organization_id, e)) throw new E(404, 'Мероприятие не найдено'); if (new Date(e.starts_at.replace(' ', 'T')) < new Date()) throw new E(400, 'Мероприятие уже прошло'); const i = db.regs.findIndex((r) => r.event_id === e.id && r.user_id === u.id); if (i >= 0) { db.regs.splice(i, 1); return { going: false }; } if (db.regs.filter((r) => r.event_id === e.id).length >= e.capacity) throw new E(409, 'Свободных мест нет'); db.regs.push({ event_id: e.id, user_id: u.id }); return { going: true }; });
  on('GET', '/events/{id}/participants', (c) => { const u = me(c); const e = db.events.find((x) => x.id === +c.p.id); if (!e || !canEdit(u, e)) throw new E(403, 'Недостаточно прав'); return { items: db.regs.filter((r) => r.event_id === e.id).map((r) => { const x = db.users.find((y) => y.id === r.user_id); return { id: x.id, last_name: x.last_name, first_name: x.first_name, middle_name: x.middle_name, position: (posOf(x.position_id) || {}).name, organization: (org(x.organization_id) || {}).short_name }; }) }; });
  // предложения идут на уровень выше: ЧП → ППО, ППО → Горком, Горком → ЦК, ЦК → ФПРК
  const writeTarget = (u) => { const l = viewerLevel(u); if (l === 'global') return ['fprk', null, 'ФПРК']; if (l === 'territory') return ['global', null, 'ЦК'];
    if (l === 'ppo') { const ids = orgPath(u.organization_id).split('/').filter(Boolean).map(Number); const tid = ids.slice().reverse().find((t) => db.unionOrgs.some((x) => x.territory_id === t && x.is_active)) || ids[0]; return ['territory', tid, 'Горком']; }
    return ['organization', u.organization_id, 'Профком']; };
  const canReplyP = (u, p) => p.to_type === 'organization' ? canOrg(u, 'content.manage', p.to_id) : p.to_type === 'territory' ? canTerr(u, 'content.manage', p.to_id) : p.to_type === 'global' ? viewerLevel(u) === 'global' && can(u, 'content.manage') : false;
  const shapeP = (u, p) => { const a = db.users.find((x) => x.id === p.user_id) || {}; const uo = db.unionOrgs.find((x) => x.id === a.union_org_id); const o = org(a.organization_id) || {};
    return { id: p.id, text: p.text, status: p.status, reply: p.reply, created_at: p.created_at, anon: p.anon, author: p.anon ? null : (uo ? uo.short_name : a.first_name + ' ' + a.last_name), from_org: p.to_type !== 'organization' ? (uo ? uo.short_name : o.short_name || o.name) : null,
      mine: p.user_id === u.id, votes: db.votes.filter((v) => v.proposal_id === p.id).length, voted: db.votes.some((v) => v.proposal_id === p.id && v.user_id === u.id), to_type: p.to_type, can_reply: canReplyP(u, p) }; };
  on('GET', '/proposals', (c) => { const u = me(c); const l = viewerLevel(u); const o = ctxOrg(u, c); const by = (a, b) => b.created_at.localeCompare(a.created_at);
    let items;
    if (isSuper(u) && !o) items = [...db.proposals];
    else if (l === 'global') items = db.proposals.filter((p) => p.to_type === 'global');
    else if (l === 'territory') items = db.proposals.filter((p) => p.to_type === 'territory' && canTerr(u, 'content.view', p.to_id) || (p.to_type === 'territory' && zones(u, 'content.view').paths.some((x) => x.split('/').includes(String(p.to_id)))));
    else items = db.proposals.filter((p) => (p.to_type || 'organization') === 'organization' && (p.to_id || p.organization_id) === o);
    const [wt, , label] = writeTarget(u);
    const unionOf = (p) => (db.users.find((x) => x.id === p.user_id) || {}).union_org_id;
    const sent = wt === 'organization' ? [] : db.proposals.filter((p) => p.to_type === wt && (p.user_id === u.id || (u.union_org_id && unionOf(p) === u.union_org_id)));
    return { items: items.sort(by).map((p) => shapeP(u, p)), sent: sent.sort(by).map((p) => shapeP(u, p)), can_reply: l !== 'member', can_write: !(u.union_org_id && !can(u, 'content.manage')) && !isSuper(u), write_to: label, write_type: wt }; });
  on('POST', '/proposals', (c) => { const u = me(c); const [t, tid, label] = writeTarget(u); if (u.union_org_id && !can(u, 'content.manage')) throw new E(403, 'Админ-2 только просматривает предложения'); if (t === 'organization' && (u.member_status !== 'active' || !u.organization_id)) throw new E(403, 'Предложения могут оставлять действующие члены профсоюза'); const text = req(c.b, 'text', 'Текст предложения'); if (text.length < 10) throw new E(422, 'Опишите предложение подробнее'); if ((text.trim().match(/\S+/g) || []).length > 200) throw new E(422, 'Предложение — не более 200 слов');
    const id = nextId('proposals'); db.proposals.push({ id, organization_id: u.organization_id || 0, user_id: u.id, anon: t === 'organization' && !!c.b.anon, to_type: t, to_id: tid, text, status: 'new', reply: null, created_at: nowStr() });
    if (t === 'organization') { db.votes.push({ proposal_id: id, user_id: u.id }); notifyAdmins(u.organization_id, 'content.manage', 'Новое предложение от участника', '#/proposals', 'lightbulb'); }
    return { id, to: label }; });
  on('POST', '/proposals/{id}/vote', (c) => { const u = me(c); const p = db.proposals.find((x) => x.id === +c.p.id); if (!p || (p.to_type || 'organization') !== 'organization' || p.organization_id !== u.organization_id) throw new E(404, 'Не найдено'); const i = db.votes.findIndex((v) => v.proposal_id === p.id && v.user_id === u.id); if (i >= 0) { db.votes.splice(i, 1); return { voted: false }; } db.votes.push({ proposal_id: p.id, user_id: u.id }); return { voted: true }; });
  on('POST', '/proposals/{id}/reply', (c) => { const u = me(c); const p = db.proposals.find((x) => x.id === +c.p.id); if (!p) throw new E(404, 'Не найдено'); if (!canReplyP(u, { to_type: 'organization', to_id: p.organization_id, ...p })) throw new E(403, 'Недостаточно прав'); p.status = c.b.status; p.reply = c.b.reply || null; if (p.user_id !== u.id) notify(p.user_id, ({ territory: 'Горком', global: 'ЦК' }[p.to_type] || 'Профком') + ' ответил на ваше предложение', '#/proposals', 'message'); return { ok: true }; });
  on('GET', '/documents', (c) => { const u = me(c); const o = ctxOrg(u, c); return { items: db.documents.filter((d) => visible(o, d)).map((d) => ({ ...d, has_file: !!d.file_id, scope_name: scopeName(d.scope_type, d.scope_id), can_edit: canEdit(u, d) })), organization_id: o, can_upload: o ? canOrg(u, 'content.manage', o) : false }; });
  on('POST', '/documents', (c) => {
    const u = me(c); const b = c.b; const f = c.files.file; if (!f) throw new E(422, 'Прикрепите файл документа (PDF)'); if (!/pdf/i.test(f.type + f.name)) throw new E(422, 'Документ должен быть в формате PDF');
    if (b.category === 'collective_agreement' && (!isDate(b.signed_at) || !b.reg_number || !isDate(b.reg_date))) throw new E(422, 'Для коллективного договора укажите дату подписания, № и дату регистрации в инспекции труда');
    const [t, sid] = target(u, b); if (['regulation', 'aid_rules'].includes(b.category) && t === 'organization') throw new E(403, 'Положения и правила загружает городской или республиканский уровень');
    const fid = 'd' + Date.now(); files.set(fid, { url: URL.createObjectURL(f), name: f.name, mime: f.type });
    const id = nextId('documents'); db.documents.push({ id, scope_type: t, scope_id: sid, category: b.category, title: req(b, 'title', 'Название'), description: b.description || null, lang: b.lang || 'ru', file_id: fid, file_name: f.name, size: f.size, signed_at: b.signed_at || null, reg_number: b.reg_number || null, reg_date: b.reg_date || null, created_at: nowStr() });
    audit(u, 'document.upload', 'document', id, { title: b.title }); return { id };
  });
  on('DELETE', '/documents/{id}', (c) => { const u = me(c); const d = db.documents.find((x) => x.id === +c.p.id); if (!d || !canEdit(u, d) || d.public_url) throw new E(403, 'Недостаточно прав'); db.documents = db.documents.filter((x) => x !== d); return { ok: true }; });

  // архив документов (как ArchiveController.php). Файлы архива в демо сохраняются в IndexedDB браузера,
  // чтобы открывались и после перезагрузки страницы; на сервере — в хранилище вне webroot.
  const ARCH_CATS = { protocol: 'Протоколы', resolution: 'Постановления', plan: 'Планы работы', application: 'Заявления', agreement: 'Коллективные договоры', report: 'Отчёты', finance: 'Финансовые документы', award: 'Награждение', other: 'Прочее' };
  const ARCH_TPL = ['join', 'dues', 'aidApp', 'aidPet', 'create', 'report', 'meeting', 'plan', 'award', 'finReport', 'finAct'];
  const archTargets = (u) => { const m = {}; u.roles.filter((r) => r.permissions.includes('content.manage')).forEach((r) => { m[r.scope_type + ':' + (r.scope_id || 0)] = { scope_type: r.scope_type, scope_id: r.scope_id, name: scopeName(r.scope_type, r.scope_id) }; }); return Object.values(m); };
  const archSee = (u, a) => canScope(u, 'content.manage', a.scope_type, a.scope_id);
  const archDel = (u, a) => a.created_by === u.id || (levelIn(u, a.scope_type, a.scope_id) >= 2 && archSee(u, a));
  const archShape = (u, a) => { const au = db.users.find((x) => x.id === a.created_by) || {}; return { id: a.id, title: a.title, category: a.category, category_label: ARCH_CATS[a.category], doc_date: a.doc_date, created_at: a.created_at, source: a.source, template: a.template, file_name: a.file_name, mime: a.mime, size: a.size, author: au.last_name ? au.last_name + ' ' + au.first_name : null, scope_type: a.scope_type, scope_name: scopeName(a.scope_type, a.scope_id), can_delete: archDel(u, a) }; };
  const archLoad = (u, id) => { const a = db.archive.find((x) => x.id === +id && !x.deleted_at); if (!a || !archSee(u, a)) throw new E(404, 'Документ не найден'); return a; };
  on('GET', '/archive', (c) => {
    const u = me(c); need(u, 'content.manage');
    let list = db.archive.filter((a) => !a.deleted_at && archSee(u, a));
    if (c.q.category) list = list.filter((a) => a.category === c.q.category);
    if (c.q.q) { const s = c.q.q.toLowerCase(); list = list.filter((a) => a.title.toLowerCase().includes(s)); }
    const key = (a) => (a.doc_date || a.created_at) + ' ' + String(a.id).padStart(8, '0');
    list.sort((a, b) => key(a).localeCompare(key(b)) * (c.q.sort === 'asc' ? 1 : -1));
    return { items: list.map((a) => archShape(u, a)), categories: ARCH_CATS, targets: archTargets(u) };
  });
  on('GET', '/archive/{id}', (c) => { const u = me(c); const a = archLoad(u, c.p.id); return { item: { ...archShape(u, a), data: a.data_json ? JSON.parse(a.data_json) : null } }; });
  on('POST', '/archive', (c) => {
    const u = me(c); const b = c.b; const builder = b.source === 'builder';
    const title = req(b, 'title', 'Название документа'); if (!ARCH_CATS[b.category]) throw new E(422, 'Выберите категорию', { category: 'Обязательно' });
    if (b.doc_date && !isDate(b.doc_date)) throw new E(422, 'Некорректная дата документа', { doc_date: 'Неверно' });
    if (builder) { if (!ARCH_TPL.includes(b.template)) throw new E(422, 'Некорректный шаблон'); try { JSON.parse(b.data_json); } catch (e) { throw new E(422, 'Некорректные данные документа'); } }
    let st = b.scope_type, sid = st === 'global' ? null : +b.scope_id;
    if (!st) { const t = archTargets(u)[0]; if (!t) throw new E(403, 'Недостаточно прав'); st = t.scope_type; sid = t.scope_id; }
    if (!canScope(u, 'content.manage', st, sid)) throw new E(403, 'Нет прав добавлять документы на этот уровень');
    const f = c.files.file; if (!f) throw new E(422, builder ? 'Не удалось сформировать документ' : 'Прикрепите файл документа (PDF, DOC или DOCX)', { file: 'Обязательно' });
    if (!builder && !/\.(pdf|docx?)$/i.test(f.name)) throw new E(422, 'Допустимы только PDF, DOC и DOCX: «' + f.name + '»', { file: 'Неверный формат' });
    if (f.size > 10 * 1024 * 1024) throw new E(422, 'Файл больше 10 МБ');
    const fid = 'a' + Date.now() + Math.random().toString(36).slice(2, 6);
    files.set(fid, { url: URL.createObjectURL(f), name: f.name, mime: f.type }); idbPut(fid, f);
    const mime = builder ? 'application/msword' : /\.pdf$/i.test(f.name) ? 'application/pdf' : /\.docx$/i.test(f.name) ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/msword';
    const id = nextId('archive');
    db.archive.push({ id, scope_type: st, scope_id: sid, category: b.category, title, doc_date: b.doc_date || today(), file_id: fid, file_name: f.name, mime, size: f.size, source: builder ? 'builder' : 'upload', template: builder ? b.template : null, data_json: builder ? b.data_json : null, created_by: u.id, created_at: nowStr(), deleted_at: null });
    audit(u, 'archive.create', 'archive_document', id, { title, source: builder ? 'builder' : 'upload' }); return { id };
  });
  on('DELETE', '/archive/{id}', (c) => { const u = me(c); const a = archLoad(u, c.p.id); if (!archDel(u, a)) throw new E(403, 'Удалить документ может автор или администратор этого уровня'); a.deleted_at = nowStr(); audit(u, 'archive.delete', 'archive_document', a.id, { title: a.title }); return { ok: true }; });

  // система
  on('GET', '/notifications', (c) => { const u = me(c); const list = db.notifications.filter((n) => n.user_id === u.id).sort((a, b) => b.id - a.id); return { items: list.slice(0, 50), unread: list.filter((n) => !n.read_at).length }; });
  on('POST', '/notifications/read', (c) => { const u = me(c); db.notifications.filter((n) => n.user_id === u.id && (!c.b.id || n.id === +c.b.id)).forEach((n) => { n.read_at = n.read_at || nowStr(); }); return { ok: true }; });
  on('GET', '/analytics', (c) => {
    const u = me(c); need(u, 'analytics.view');
    let ms = db.users.filter((m) => canOrg(u, 'analytics.view', m.organization_id)); let os = db.orgs.filter((o) => o.is_active && canOrg(u, 'analytics.view', o.id));
    if (c.q.territory_id) { const p = terr(c.q.territory_id).path; ms = ms.filter((m) => orgPath(m.organization_id).startsWith(p)); os = os.filter((o) => terr(o.territory_id).path.startsWith(p)); }
    if (c.q.organization_id) { ms = ms.filter((m) => m.organization_id === +c.q.organization_id); os = os.filter((o) => o.id === +c.q.organization_id); }
    const act = ms.filter((m) => m.member_status === 'active'); const status = {}; ms.forEach((m) => { status[m.member_status] = (status[m.member_status] || 0) + 1; });
    const group = (fn) => Object.entries(act.reduce((a, m) => { const k = fn(m); a[k] = (a[k] || 0) + 1; return a; }, {})).map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n);
    const growth = []; for (let i = 11; i >= 0; i--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i + 1); d.setDate(0); const end = ymd(d); growth.push({ month: end.slice(0, 7), n: ms.filter((m) => m.joined_current_at && m.joined_current_at <= end && (!m.left_at || m.left_at > end)).length }); }
    const oids = new Set(os.map((o) => o.id)); const paid = db.requests.filter((r) => oids.has(r.organization_id) && r.type === 'aid' && r.status === 'paid' && r.updated_at.slice(0, 4) === today().slice(0, 4));
    return { members: status, organizations: os.length, by_category: group((m) => catOf((posOf(m.position_id) || {}).category_id || 1).name_ru), by_type: group((m) => REF.organization_types.find((t) => t.id === org(m.organization_id).type_id).name),
      by_region: group((m) => terr(orgPath(m.organization_id).split('/').filter(Boolean)[0]).name), growth, aid_paid: { count: paid.length, sum: paid.reduce((s, r) => s + r.amount, 0) }, open_requests: db.requests.filter((r) => oids.has(r.organization_id) && ['pending', 'review'].includes(r.status)).length };
  });
  on('GET', '/audit', (c) => { const u = me(c); need(u, 'audit.view'); const z = zones(u, 'audit.view'); return { items: db.audit.filter((a) => z.global || (a.user_id && canOrg(u, 'audit.view', (db.users.find((x) => x.id === a.user_id) || {}).organization_id))).slice().reverse().slice(0, 300).map((a) => { const x = db.users.find((y) => y.id === a.user_id); return { ...a, actor: x ? x.last_name + ' ' + x.first_name : 'Система' }; }) }; });

  const handlers = { memberShow: (c) => R.find((r) => r[0] === 'GET' && r[1].test('/members/1'))[2](c) };

  /* ------------------------------------------------------------ dispatcher */
  function handle(method, fullPath, body, token) {
    load();
    const [path, qs] = fullPath.split('?');
    const q = Object.fromEntries(new URLSearchParams(qs || ''));
    let b = {}; const fl = {};
    if (body instanceof FormData) { for (const [k, v] of body.entries()) { if (v instanceof File) fl[k] = v; else b[k] = v; } }
    else b = body || {};
    const uid = token && db.sessions[token];
    const raw = uid && db.users.find((x) => x.id === uid && !x.is_blocked);
    const ctx = { q, b, files: fl, token, p: {}, user: raw ? { ...raw, roles: userRoles(raw.id) } : null };
    try {
      let allowed = false;
      for (const [m, re, fn] of R) {
        const mt = re.exec(path); if (!mt) continue; allowed = true; if (m !== method) continue;
        ctx.p = mt.groups || {};
        const data = fn(ctx);
        if (data && typeof data.then === 'function') return data.then((d) => { save(); return { status: 200, data: d || { ok: true } }; }, fail);
        save();
        return { status: 200, data: data || { ok: true } };
      }
      throw new E(allowed ? 405 : 404, allowed ? 'Метод не поддерживается' : 'Не найдено');
    } catch (e) { return fail(e); }
  }
  function fail(e) {
    if (e instanceof E) { save(); return { status: e.status, data: { error: e.message, fields: e.fields || null } }; }
    console.error(e); return { status: 500, data: { error: 'Внутренняя ошибка демо-сервера' } };
  }

  async function file(path, token) {
    load();
    const uid = token && db.sessions[token]; if (!uid) return null;
    const m1 = /^\/requests\/(\d+)\/files\/(\w+)$/.exec(path); const m2 = /^\/documents\/(\d+)\/file$/.exec(path); const m3 = /^\/archive\/(\d+)\/file$/.exec(path);
    if (m3) { // права — как на сервере
      const raw = db.users.find((x) => x.id === uid); const a = db.archive.find((x) => x.id === +m3[1] && !x.deleted_at);
      if (!raw || !a || !archSee({ ...raw, roles: userRoles(raw.id) }, a)) return null;
      if (files.get(a.file_id)) return files.get(a.file_id).url;
      const blob = await idbGet(a.file_id); if (!blob) return null;
      const url = URL.createObjectURL(blob); files.set(a.file_id, { url, name: a.file_name, mime: a.mime }); return url;
    }
    const id = m1 ? m1[2] : m2 ? (db.documents.find((d) => d.id === +m2[1]) || {}).file_id : null;
    const f = id && files.get(id); return f ? f.url : null;
  }

  window.KSDemo = { handle, file, reset() { db = seed(); save(); }, accounts: [
    ['member@demo.kz', 'Член профсоюза', 'Личный кабинет учителя'], ['ppo@demo.kz', 'Председатель ППО', 'Администратор ППО, касса: поступления и расходы'],
    ['city@demo.kz', 'Горком — Админ-1', 'Страница Горкома Астаны, все Профкомы города'], ['city2@demo.kz', 'Горком — Админ-2', 'Аппарат Горкома: только просмотр'], ['buh@demo.kz', 'Бухгалтер Горкома', 'Отчёты ППО по финансам: проверка и приём'],
    ['republic@demo.kz', 'ЦК — Админ-1', 'Страница ЦК, вся структура Казахстана'], ['republic2@demo.kz', 'ЦК — Админ-2', 'Аппарат ЦК: только просмотр'], ['admin@demo.kz', 'Главный администратор', 'Панель управления всей системой'],
  ], password: 'Demo1234' };
})();
