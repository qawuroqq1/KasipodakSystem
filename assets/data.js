/* ==========================================================================
   Kasipodak Platform — слой данных
   Сейчас: демо-данные в localStorage. Чтобы подключить реальный бэкенд,
   замените методы Store.load / Store.commit на запросы к API — интерфейс
   остального приложения при этом не меняется.
   ========================================================================== */
(function () {
  'use strict';

  const DB_KEY = 'kp.db.v1';
  const SESSION_KEY = 'kp.session.v1';

  const DAY = 864e5;
  const now = () => Date.now();
  const daysAgo = (d, h = 10, m = 0) => {
    const t = new Date(now() - d * DAY);
    t.setHours(h, m, 0, 0);
    if (d >= 0 && t.getTime() > now()) return new Date(now() - (d + 1) * 7 * 6e4).toISOString();
    return t.toISOString();
  };
  const daysAhead = (d, h = 15, m = 0) => daysAgo(-d, h, m);
  const uid = (p = 'id') => p + '_' + Math.random().toString(36).slice(2, 9);

  // Детерминированный генератор, чтобы демо-набор был одинаковым у всех
  let seedN = 61;
  const rnd = () => ((seedN = (seedN * 16807) % 2147483647) / 2147483647);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

  const ORG = {
    name: 'Первичная профсоюзная организация',
    short: 'ППО школы-лицея №61',
    school: 'Школа-лицей №61 имени Каныша Сатпаева',
    parent: 'Профсоюз работников образования г. Астаны',
    motto: 'Единство — сила, открытость — доверие',
    chair: { name: 'Зинабдинова Самал Сериковна', role: 'Председатель профкома', phone: '+7 778 162 67 24' },
    duesPercent: 1,
    city: 'Астана',
  };

  const DEPARTMENTS = [
    'Начальные классы', 'Математика и информатика', 'Естественные науки',
    'Языки и литература', 'Общественные науки', 'Физкультура и искусство',
    'Администрация', 'Учебно-вспомогательный персонал',
  ];
  const POSITIONS = {
    'Начальные классы': ['Учитель начальных классов'],
    'Математика и информатика': ['Учитель математики', 'Учитель информатики'],
    'Естественные науки': ['Учитель химии', 'Учитель биологии', 'Учитель физики', 'Учитель географии'],
    'Языки и литература': ['Учитель казахского языка', 'Учитель русского языка', 'Учитель английского языка'],
    'Общественные науки': ['Учитель истории', 'Учитель права'],
    'Физкультура и искусство': ['Учитель физкультуры', 'Учитель музыки', 'Учитель художественного труда'],
    'Администрация': ['Заместитель директора', 'Педагог-психолог', 'Социальный педагог'],
    'Учебно-вспомогательный персонал': ['Библиотекарь', 'Лаборант', 'Секретарь'],
  };

  const FIRST_F = ['Айгуль', 'Динара', 'Гульнар', 'Асель', 'Жанар', 'Сауле', 'Мадина', 'Алия', 'Айжан', 'Назира', 'Елена', 'Ольга', 'Камила', 'Ботагоз', 'Индира', 'Татьяна', 'Ляззат', 'Карлыгаш', 'Анара', 'Дана'];
  const FIRST_M = ['Ерлан', 'Арман', 'Нурлан', 'Данияр', 'Бауыржан', 'Тимур', 'Сергей', 'Асхат', 'Ержан', 'Руслан'];
  const LAST = ['Сейткали', 'Ахметова', 'Жумабаева', 'Касымова', 'Нурпеисова', 'Абенова', 'Тулеуова', 'Иванова', 'Омарова', 'Бекова', 'Садыкова', 'Мухамеджанова', 'Есенова', 'Калиева', 'Ким', 'Утепова', 'Байжанова', 'Смагулова', 'Рахимова', 'Петрова', 'Искакова', 'Шарипова', 'Аманжолова', 'Досова'];
  const LAST_M = (s) => s.replace(/ова$/, 'ов').replace(/ева$/, 'ев').replace(/ина$/, 'ин');

  const COLORS = ['#1D6F5F', '#5B6CD9', '#C98A2B', '#C2566B', '#3D8BB8', '#7A5BC7', '#4F8A3C', '#B5603A'];

  function makeMembers() {
    const list = [];
    // Демо-аккаунты
    list.push({ id: 'u_admin', name: ORG.chair.name, role: 'admin', position: 'Учитель начальных классов', dept: 'Начальные классы', phone: ORG.chair.phone, email: 'chair@kasipodak61.kz', joined: daysAgo(2900), status: 'active', dues: true, color: COLORS[0], birthday: '1984-03-14' });
    list.push({ id: 'u_member', name: 'Сейткали Айгуль Маратовна', role: 'member', position: 'Учитель начальных классов', dept: 'Начальные классы', phone: '+7 701 555 12 40', email: 'a.seitkali@kasipodak61.kz', joined: daysAgo(640), status: 'active', dues: true, color: COLORS[1], birthday: '1991-12-02' });
    for (let i = 0; i < 62; i++) {
      const male = rnd() < 0.18;
      const first = male ? pick(FIRST_M) : pick(FIRST_F);
      let last = pick(LAST);
      if (male) last = LAST_M(last);
      const patr = male ? pick(['Ерланович', 'Маратович', 'Серикович', 'Канатович', 'Александрович']) : pick(['Ерлановна', 'Маратовна', 'Сериковна', 'Канатовна', 'Болатовна', 'Александровна']);
      const dept = pick(DEPARTMENTS);
      const joinedDays = Math.floor(rnd() * 3200) + 5;
      let status = 'active';
      const r = rnd();
      if (i > 57) status = 'pending';
      else if (r < 0.06) status = 'left';
      list.push({
        id: 'u' + (i + 1),
        name: `${last} ${first} ${patr}`,
        role: i === 3 || i === 11 ? 'admin' : 'member',
        position: pick(POSITIONS[dept]),
        dept,
        phone: `+7 7${Math.floor(rnd() * 3) + 0}${Math.floor(rnd() * 9)} ${100 + Math.floor(rnd() * 899)} ${10 + Math.floor(rnd() * 89)} ${10 + Math.floor(rnd() * 89)}`,
        email: `user${i + 1}@kasipodak61.kz`,
        joined: daysAgo(status === 'pending' ? Math.floor(rnd() * 6) : joinedDays),
        status,
        dues: status === 'active' ? rnd() > 0.05 : false,
        color: COLORS[i % COLORS.length],
        birthday: `19${70 + Math.floor(rnd() * 28)}-${String(1 + Math.floor(rnd() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rnd() * 27)).padStart(2, '0')}`,
      });
    }
    // Ровно два "профкома" кроме председателя
    list.forEach((u) => { if (u.id === 'u4' || u.id === 'u12') u.role = 'admin'; });
    return list;
  }

  const AID_TYPES = [
    { id: 'birth', label: 'Рождение ребёнка', limit: 50000 },
    { id: 'treatment', label: 'Лечение и операция', limit: 80000 },
    { id: 'loss', label: 'Смерть близкого родственника', limit: 60000 },
    { id: 'wedding', label: 'Бракосочетание', limit: 30000 },
    { id: 'jubilee', label: 'Юбилей (50, 60 лет)', limit: 25000 },
    { id: 'emergency', label: 'Чрезвычайная ситуация', limit: 100000 },
    { id: 'other', label: 'Трудная жизненная ситуация', limit: 40000 },
  ];

  const REQUEST_TYPES = {
    aid: { label: 'Материальная помощь', short: 'Матпомощь', icon: 'heart' },
    membership: { label: 'Вступление в профсоюз', short: 'Вступление', icon: 'user-plus' },
    dues: { label: 'Удержание членских взносов', short: 'Взносы', icon: 'percent' },
    leave: { label: 'Выход из профсоюза', short: 'Выход', icon: 'log-out' },
  };

  function makeRequests(members) {
    const reqs = [];
    const active = members.filter((m) => m.status === 'active' && m.id !== 'u_admin');
    const reasons = {
      birth: 'Прошу оказать материальную помощь в связи с рождением сына.',
      treatment: 'Прошу оказать помощь на оплату плановой операции, справка прилагается.',
      loss: 'Прошу оказать материальную помощь в связи со смертью отца.',
      wedding: 'Прошу оказать помощь в связи с регистрацией брака.',
      jubilee: 'В связи с 50-летним юбилеем.',
      emergency: 'Затопление квартиры, акт управляющей компании прилагается.',
      other: 'Сложная семейная ситуация, подробности готова сообщить лично.',
    };
    for (let i = 0; i < 46; i++) {
      const u = pick(active);
      const t = pick(AID_TYPES);
      const age = Math.floor(rnd() * 330) + 1;
      let status;
      if (age < 6) status = pick(['pending', 'pending', 'review']);
      else if (age < 20) status = pick(['review', 'approved', 'paid', 'rejected']);
      else status = rnd() < 0.85 ? 'paid' : 'rejected';
      const amount = Math.round((t.limit * (0.5 + rnd() * 0.5)) / 1000) * 1000;
      const created = daysAgo(age, 9 + Math.floor(rnd() * 8), Math.floor(rnd() * 59));
      const history = [{ status: 'pending', date: created, by: u.id, comment: 'Заявка создана' }];
      if (status !== 'pending') history.push({ status: 'review', date: daysAgo(Math.max(age - 1, 0), 12), by: 'u_admin', comment: 'Принято в работу' });
      if (['approved', 'paid'].includes(status)) history.push({ status: 'approved', date: daysAgo(Math.max(age - 3, 0), 16), by: 'u_admin', comment: 'Одобрено решением профкома' });
      if (status === 'paid') history.push({ status: 'paid', date: daysAgo(Math.max(age - 6, 0), 11), by: 'u_admin', comment: 'Перечислено на карту' });
      if (status === 'rejected') history.push({ status: 'rejected', date: daysAgo(Math.max(age - 3, 0), 15), by: 'u_admin', comment: 'Не предоставлены подтверждающие документы' });
      reqs.push({ id: 'r' + (1000 + i), type: 'aid', userId: u.id, aidType: t.id, amount, reason: reasons[t.id], status, created, updated: history[history.length - 1].date, history, files: rnd() > 0.3 ? ['справка.pdf'] : [] });
    }
    // Заявки демо-участника
    reqs.push({ id: 'r2001', type: 'aid', userId: 'u_member', aidType: 'treatment', amount: 60000, reason: 'Прошу оказать помощь на лечение, справка из поликлиники прилагается.', status: 'review', created: daysAgo(3, 11, 20), updated: daysAgo(2, 9), history: [{ status: 'pending', date: daysAgo(3, 11, 20), by: 'u_member', comment: 'Заявка создана' }, { status: 'review', date: daysAgo(2, 9), by: 'u_admin', comment: 'Принято в работу, рассмотрим на заседании профкома' }], files: ['справка_поликлиника.pdf'] });
    reqs.push({ id: 'r2002', type: 'aid', userId: 'u_member', aidType: 'jubilee', amount: 25000, reason: 'В связи с юбилеем мамы.', status: 'paid', created: daysAgo(120), updated: daysAgo(110), history: [{ status: 'pending', date: daysAgo(120), by: 'u_member', comment: 'Заявка создана' }, { status: 'approved', date: daysAgo(115), by: 'u_admin', comment: 'Одобрено' }, { status: 'paid', date: daysAgo(110), by: 'u_admin', comment: 'Перечислено на карту' }], files: [] });
    reqs.push({ id: 'r2003', type: 'dues', userId: 'u_member', status: 'approved', created: daysAgo(640), updated: daysAgo(638), reason: 'Прошу ежемесячно удерживать 1% из заработной платы в качестве членских взносов.', history: [{ status: 'pending', date: daysAgo(640), by: 'u_member', comment: 'Заявление подано' }, { status: 'approved', date: daysAgo(638), by: 'u_admin', comment: 'Передано в бухгалтерию' }], files: [] });
    // Вступление — от ожидающих
    members.filter((m) => m.status === 'pending').forEach((m, i) => {
      reqs.push({ id: 'r3' + i, type: 'membership', userId: m.id, status: 'pending', created: m.joined, updated: m.joined, reason: `Прошу принять меня в члены первичной профсоюзной организации. Должность: ${m.position}.`, history: [{ status: 'pending', date: m.joined, by: m.id, comment: 'Заявление подано через платформу' }], files: [] });
    });
    return reqs;
  }

  function makeAnnouncements() {
    return [
      { id: 'a1', title: 'Заседание профкома 4 декабря', body: 'Повестка: рассмотрение заявок на материальную помощь, план новогодних мероприятий, отчёт по оздоровлению. Начало в 15:30, кабинет 214. Приглашаются все члены профкома и желающие.', tag: 'Собрания', date: daysAgo(1, 9, 30), pinned: true, author: 'u_admin', reads: 38 },
      { id: 'a2', title: 'Новогодние подарки для детей сотрудников', body: 'До 10 декабря просим внести данные детей до 14 лет в форму в разделе «Заявки → Прочее» или передать председателю. Подарки будут вручены на утреннике 26 декабря.', tag: 'Социальная поддержка', date: daysAgo(2, 14), pinned: true, author: 'u_admin', reads: 51 },
      { id: 'a3', title: 'Обновлены правила оказания материальной помощи', body: 'Утверждена новая редакция Правил (протокол №7 от 19.12.2025). Изменены лимиты выплат и перечень подтверждающих документов. Полный текст доступен в разделе «Документы».', tag: 'Документы', date: daysAgo(6, 11), pinned: false, author: 'u_admin', reads: 44 },
      { id: 'a4', title: 'Путёвки в санаторий «Окжетпес» — весенний заезд', body: 'Профсоюз компенсирует 50% стоимости путёвки. Приём заявок до 20 января. Приоритет — сотрудники со стажем от 3 лет, не получавшие путёвку в текущем году.', tag: 'Оздоровление', date: daysAgo(9, 10), pinned: false, author: 'u4', reads: 29 },
      { id: 'a5', title: 'Поздравляем коллег с Днём учителя!', body: 'Спасибо каждому за труд и терпение. Отдельная благодарность участникам концерта и организаторам праздничного чаепития.', tag: 'Поздравления', date: daysAgo(54, 9), pinned: false, author: 'u_admin', reads: 63 },
      { id: 'a6', title: 'Итоги спартакиады работников образования', body: 'Наша команда заняла 2 место по волейболу и 3 место в эстафете. Поздравляем! Фотографии — в общем чате.', tag: 'Спорт', date: daysAgo(70, 16), pinned: false, author: 'u12', reads: 40 },
    ];
  }

  function makeEvents(members) {
    const ids = members.filter((m) => m.status === 'active').map((m) => m.id);
    const take = (n) => ids.slice().sort(() => rnd() - 0.5).slice(0, n);
    return [
      { id: 'e1', title: 'Заседание профкома', category: 'Собрание', date: daysAhead(7, 15, 30), place: 'Кабинет 214', desc: 'Рассмотрение заявок на матпомощь, утверждение плана новогодних мероприятий.', capacity: 30, registered: take(11) },
      { id: 'e2', title: 'Новогодний утренник для детей сотрудников', category: 'Праздник', date: daysAhead(29, 11, 0), place: 'Актовый зал', desc: 'Представление, Дед Мороз и вручение подарков детям до 14 лет.', capacity: 120, registered: take(34).concat(['u_member']) },
      { id: 'e3', title: 'Семинар: трудовые права педагога', category: 'Обучение', date: daysAhead(12, 16, 0), place: 'Онлайн (Zoom)', desc: 'Юрист городского профсоюза разберёт изменения в Трудовом кодексе, нагрузку и аттестацию.', capacity: 80, registered: take(27) },
      { id: 'e4', title: 'Турнир по волейболу среди коллективов', category: 'Спорт', date: daysAhead(19, 10, 0), place: 'Спортзал школы', desc: 'Командный турнир, сбор заявок от кафедр. Нужна форма и хорошее настроение.', capacity: 40, registered: take(18) },
      { id: 'e5', title: 'Посещение театра им. Г. Мусрепова', category: 'Культура', date: daysAgo(18, 19, 0), place: 'Театр им. Г. Мусрепова', desc: 'Коллективный выход на спектакль, билеты за счёт профсоюза.', capacity: 45, registered: take(45) },
      { id: 'e6', title: 'Праздничный концерт ко Дню учителя', category: 'Праздник', date: daysAgo(55, 14, 0), place: 'Актовый зал', desc: 'Концерт учеников и чаепитие для коллектива.', capacity: 150, registered: take(58) },
    ];
  }

  function makeProposals() {
    return [
      { id: 'p1', userId: null, anon: true, text: 'Предлагаю организовать в учительской зону отдыха с кулером и удобными креслами — сейчас негде выдохнуть между уроками.', date: daysAgo(4, 13), votes: ['u1', 'u5', 'u7', 'u9', 'u14', 'u20', 'u22', 'u_member'], status: 'review', reply: 'Обсудим с администрацией школы на ближайшей встрече.' },
      { id: 'p2', userId: 'u7', anon: false, text: 'Давайте проведём весной общий выезд на природу (Бурабай) для сотрудников с семьями.', date: daysAgo(10, 18), votes: ['u2', 'u3', 'u8', 'u10', 'u15'], status: 'new', reply: '' },
      { id: 'p3', userId: 'u15', anon: false, text: 'Нужны курсы по работе с ИИ-инструментами для подготовки к урокам.', date: daysAgo(21, 10), votes: ['u1', 'u2', 'u6', 'u9', 'u11', 'u18', 'u19', 'u23', 'u30', 'u31', 'u_admin'], status: 'done', reply: 'Семинар согласован с городским профсоюзом, дата — в разделе «Мероприятия».' },
      { id: 'p4', userId: null, anon: true, text: 'Прошу пересмотреть график дежурств: молодые специалисты дежурят заметно чаще.', date: daysAgo(30, 9), votes: ['u4', 'u16', 'u21'], status: 'review', reply: '' },
    ];
  }

  const DOCUMENTS = [
    {
      id: 'd1', title: 'Правила оказания материальной помощи членам профсоюза', category: 'Правила', updated: daysAgo(340), size: '412 КБ', pages: 9,
      desc: 'Утверждены Президиумом профсоюза работников образования г. Астаны, протокол №7 от 19.12.2025. Действуют с 1 января 2026 года.',
      sections: [
        { title: 'Кто имеет право на помощь', body: 'Члены профсоюза со стажем членства не менее 6 месяцев, своевременно уплачивающие членские взносы.' },
        { title: 'Виды помощи и лимиты', body: 'Рождение ребёнка — до 50 000 ₸; лечение — до 80 000 ₸; смерть близкого родственника — до 60 000 ₸; бракосочетание — до 30 000 ₸; юбилей — до 25 000 ₸; ЧС — до 100 000 ₸.' },
        { title: 'Порядок подачи', body: 'Заявление подаётся через платформу или председателю профкома с приложением подтверждающих документов. Срок рассмотрения — до 10 рабочих дней.' },
        { title: 'Периодичность', body: 'Не более двух выплат в календарном году на одного члена профсоюза, за исключением ЧС.' },
      ],
    },
    {
      id: 'd2', title: 'Коллективный договор 2025–2027', category: 'Договоры', updated: daysAgo(400), size: '1,2 МБ', pages: 24,
      desc: 'Заключён между работодателем и первичной профсоюзной организацией. 13 глав, 16 приложений.',
      sections: [
        { title: 'Рабочее время и отдых', body: 'Продолжительность рабочего времени, порядок предоставления отпусков и дополнительных дней отдыха.' },
        { title: 'Оплата труда', body: 'Доплаты за классное руководство, проверку тетрадей, заведование кабинетом; порядок премирования.' },
        { title: 'Социальные гарантии', body: 'Оздоровление, материальная помощь, поддержка молодых специалистов и ветеранов труда.' },
        { title: 'Охрана труда', body: 'Обязательства работодателя по безопасным условиям труда, медосмотры, спецодежда.' },
      ],
    },
    { id: 'd3', title: 'Устав профсоюза работников образования', category: 'Устав', updated: daysAgo(900), size: '860 КБ', pages: 18, desc: 'Цели, права и обязанности членов профсоюза, структура и органы управления.', sections: [{ title: 'Права члена профсоюза', body: 'Защита трудовых прав, бесплатная юридическая консультация, участие в работе профсоюза, материальная поддержка.' }, { title: 'Обязанности', body: 'Соблюдать Устав, уплачивать членские взносы, участвовать в собраниях.' }] },
    { id: 'd4', title: 'Положение о первичной профсоюзной организации', category: 'Правила', updated: daysAgo(520), size: '290 КБ', pages: 6, desc: 'Порядок работы профкома, ревизионной комиссии и общего собрания.', sections: [{ title: 'Профсоюзный комитет', body: 'Избирается на 5 лет, собирается не реже одного раза в квартал.' }] },
    { id: 'd5', title: 'План работы профкома на 2026 год', category: 'Планы', updated: daysAgo(330), size: '180 КБ', pages: 4, desc: 'Помесячный план мероприятий, собраний и отчётов.', sections: [{ title: 'I квартал', body: 'Отчётное собрание, оздоровление, 8 Марта, Наурыз.' }, { title: 'IV квартал', body: 'День учителя, спартакиада, новогодние мероприятия.' }] },
    { id: 'd6', title: 'Образец заявления на материальную помощь', category: 'Шаблоны', updated: daysAgo(200), size: '24 КБ', pages: 1, desc: 'Можно заполнить вручную или подать онлайн в разделе «Заявки».', sections: [] },
  ];

  function makeNotifications() {
    return [
      { id: 'n1', to: 'u_member', text: 'Ваша заявка на матпомощь принята в работу', date: daysAgo(2, 9), read: false, link: '#/requests/r2001', icon: 'inbox' },
      { id: 'n2', to: 'all', text: 'Новое объявление: «Заседание профкома 4 декабря»', date: daysAgo(1, 9, 30), read: false, link: '#/announcements', icon: 'megaphone' },
      { id: 'n3', to: 'all', text: 'Открыта регистрация на семинар «Трудовые права педагога»', date: daysAgo(3, 12), read: true, link: '#/events', icon: 'calendar' },
      { id: 'n4', to: 'admins', text: '4 новых заявления на вступление ожидают решения', date: daysAgo(0, 8, 15), read: false, link: '#/requests?type=membership', icon: 'user-plus' },
      { id: 'n5', to: 'admins', text: 'Новое предложение от участника', date: daysAgo(4, 13), read: true, link: '#/proposals', icon: 'lightbulb' },
    ];
  }

  function seed() {
    seedN = 61;
    const members = makeMembers();
    return {
      version: 1,
      org: ORG,
      members,
      requests: makeRequests(members),
      announcements: makeAnnouncements(),
      events: makeEvents(members),
      proposals: makeProposals(),
      documents: DOCUMENTS,
      notifications: makeNotifications(),
      activity: [],
    };
  }

  /* ---------------------------- Store ---------------------------- */
  const listeners = new Set();
  let db = null;

  const Store = {
    get db() { return db; },
    load() {
      try { db = JSON.parse(localStorage.getItem(DB_KEY)); } catch (e) { db = null; }
      if (!db || db.version !== 1) { db = seed(); this.persist(); }
      return db;
    },
    persist() {
      try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch (e) { /* приватный режим */ }
    },
    /** Изменить данные: fn(db) мутирует, затем сохраняем и оповещаем */
    commit(fn, meta = {}) {
      fn(db);
      this.persist();
      listeners.forEach((l) => l({ local: true, ...meta }));
    },
    reset() { db = seed(); this.persist(); listeners.forEach((l) => l({ local: true, reset: true })); },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    // Сессия
    // Сессия хранится отдельно для каждой вкладки (sessionStorage), поэтому
    // в соседних вкладках можно работать под разными ролями. localStorage —
    // только чтобы новая вкладка открылась под последней учётной записью.
    session() {
      try { const s = sessionStorage.getItem(SESSION_KEY) ?? localStorage.getItem(SESSION_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; }
    },
    setSession(s) {
      try {
        if (s) { const v = JSON.stringify(s); sessionStorage.setItem(SESSION_KEY, v); localStorage.setItem(SESSION_KEY, v); }
        else { sessionStorage.removeItem(SESSION_KEY); localStorage.removeItem(SESSION_KEY); }
      } catch (e) {}
    },
    uid,
  };

  // Синхронизация между вкладками (имитация realtime)
  window.addEventListener('storage', (e) => {
    if (e.key !== DB_KEY || !e.newValue) return;
    const prev = db;
    try { db = JSON.parse(e.newValue); } catch (err) { return; }
    listeners.forEach((l) => l({ local: false, prev }));
  });

  window.KP = { Store, AID_TYPES, REQUEST_TYPES, DEPARTMENTS, POSITIONS, COLORS };
})();
