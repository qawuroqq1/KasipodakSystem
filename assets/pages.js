/* ==========================================================================
   Kasipodak Platform — разделы
   ========================================================================== */
(function () {
  'use strict';
  const { Store, AID_TYPES, REQUEST_TYPES, DEPARTMENTS, POSITIONS, COLORS } = window.KP;
  const A = window.App;
  const { icon, esc, fmtDate, fmtShort, fmtTime, fmtDateTime, relTime, money, compact, plural, shortName, firstName, $, $$,
    STATUS, MEMBER_STATUS, statusBadge, aidType, MONTHS, MONTHS_NOM, WEEKDAYS, me, isAdmin, user, avatar, notify, toast,
    openModal, openDrawer, confirmDialog, openMenu, chart, sparkline, downloadDoc, downloadText, go, render, pages } = A;
  const db = () => Store.db;
  const DEPT_SHORT = { 'Начальные классы': 'Нач. кл.', 'Математика и информатика': 'Матем.', 'Естественные науки': 'Ест. науки', 'Языки и литература': 'Языки', 'Общественные науки': 'Общ. науки', 'Физкультура и искусство': 'Физ-ра', 'Администрация': 'Админ.', 'Учебно-вспомогательный персонал': 'УВП' };

  /* ------------------------------ Helpers ------------------------------ */
  const head = (title, desc, actions = '') => `<div class="page-head"><div><h1>${esc(title)}</h1>${desc ? `<p>${desc}</p>` : ''}</div>${actions ? `<div class="page-actions">${actions}</div>` : ''}</div>`;
  const empty = (ic, title, text, action = '') => `<div class="empty"><span class="ico-box">${icon(ic, 'i-lg')}</span><h4>${esc(title)}</h4><p>${esc(text)}</p>${action ? `<div class="mt-8">${action}</div>` : ''}</div>`;
  const now = () => new Date();
  const iso = () => new Date().toISOString();
  const monthKey = (d) => { d = new Date(d); return d.getFullYear() * 12 + d.getMonth(); };
  const lastMonths = (n) => { const c = monthKey(now()); return Array.from({ length: n }, (_, i) => c - n + 1 + i); };
  const monthLabel = (k) => MONTHS[k % 12];
  const reqTitle = (r) => r.type === 'aid' ? aidType(r.aidType).label : REQUEST_TYPES[r.type].label;
  const reqIcon = (r) => ({ aid: 'heart', membership: 'user-plus', dues: 'percent', leave: 'logout' }[r.type]);
  const memberNo = (u) => 'ПС-61-' + String(u.id).replace(/\D/g, '').padStart(4, '0').replace(/^0000$/, u.role === 'admin' ? '0001' : '0002');
  const setHashSilently = (h) => history.replaceState(null, '', h);
  const greet = () => { const h = now().getHours(); return h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер'; };

  /* ================================================================
     Заявки: общая логика
     ================================================================ */
  function setRequestStatus(id, status, comment) {
    const actor = me();
    Store.commit((d) => {
      const r = d.requests.find((x) => x.id === id); if (!r) return;
      r.status = status; r.updated = iso();
      r.history.push({ status, date: r.updated, by: actor.id, comment: comment || { review: 'Принято в работу', approved: 'Одобрено', paid: 'Выплата произведена', rejected: 'Отклонено' }[status] });
      if (r.type === 'membership' && status === 'approved') { const m = d.members.find((x) => x.id === r.userId); if (m) { m.status = 'active'; m.joined = iso(); } }
      if (r.type === 'leave' && status === 'approved') { const m = d.members.find((x) => x.id === r.userId); if (m) { m.status = 'left'; m.dues = false; } }
      if (r.type === 'dues' && status === 'approved') { const m = d.members.find((x) => x.id === r.userId); if (m) m.dues = true; }
      notify(d, r.userId, `Заявка «${reqTitle(r)}»: ${STATUS[status].toLowerCase()}`, '#/requests/' + r.id, status === 'rejected' ? 'alert' : 'check-circle');
    });
    toast(`Статус обновлён: ${STATUS[status]}`);
  }

  function requestDoc(r) {
    const u = user(r.userId);
    const from = `от ${esc(u.name)}<br>${esc(u.position)}<br>тел. ${esc(u.phone)}`;
    if (r.type === 'aid') downloadDoc(`Заявление_матпомощь_${r.id}`, 'ЗАЯВЛЕНИЕ', [r.reason, `Вид помощи: ${aidType(r.aidType).label}. Запрашиваемая сумма: ${money(r.amount)}.`, r.files?.length ? `Приложение: ${r.files.join(', ')}.` : ''].filter(Boolean), { from });
    else if (r.type === 'membership') downloadDoc(`Заявление_вступление_${u.name.split(' ')[0]}`, 'ЗАЯВЛЕНИЕ', [`Прошу принять меня в члены ${db().org.name.toLowerCase()} ${db().org.school}.`, 'С Уставом профсоюза ознакомлен(а), обязуюсь его выполнять и своевременно уплачивать членские взносы.'], { from });
    else if (r.type === 'dues') downloadDoc(`Заявление_удержание_взносов_${u.name.split(' ')[0]}`, 'ЗАЯВЛЕНИЕ', [`Прошу ежемесячно удерживать из моей заработной платы членские профсоюзные взносы в размере ${db().org.duesPercent}% и перечислять их на счёт профсоюзной организации.`], { to: `Директору<br>${esc(db().org.school)}`, from });
    else downloadDoc(`Заявление_выход_${u.name.split(' ')[0]}`, 'ЗАЯВЛЕНИЕ', [r.reason || 'Прошу исключить меня из членов профсоюза по собственному желанию.'], { from });
    toast('Заявление скачано в формате Word', 'download');
  }

  function openRequest(id, { backHash = '#/requests' } = {}) {
    const r = db().requests.find((x) => x.id === id);
    if (!r) { toast('Заявка не найдена', 'alert'); return; }
    const admin = isAdmin(); const u = user(r.userId) || { name: 'Удалённый пользователь', position: '' };
    if (location.hash.startsWith('#/requests')) setHashSilently('#/requests/' + id);
    const tlIcon = { pending: 'plus', review: 'eye', approved: 'check', paid: 'wallet', rejected: 'x' };
    const body = `
      <div>
        <div class="row" style="gap:12px;align-items:flex-start">
          <span class="ico-box accent" style="width:42px;height:42px">${icon(reqIcon(r), 'i-lg')}</span>
          <div style="flex:1;min-width:0"><div class="subtle" style="font-size:12.5px">${esc(REQUEST_TYPES[r.type].label)}</div><h3 style="font-size:18px;margin-top:2px">${esc(reqTitle(r))}</h3></div>
        </div>
        ${r.amount ? `<div class="mt-16 row-between card card-pad" style="padding:14px 16px;background:var(--surface-2)"><span class="muted">Запрошенная сумма</span><b class="num" style="font-size:20px;letter-spacing:-.02em">${money(r.amount)}</b></div>` : ''}
      </div>
      <dl class="kv">
        <dt>Заявитель</dt><dd><span class="row" style="gap:8px">${avatar(u, 'sm')}${esc(u.name)}</span></dd>
        <dt>Должность</dt><dd>${esc(u.position || '—')}</dd>
        <dt>Создана</dt><dd>${fmtDateTime(r.created)}</dd>
        <dt>Обновлена</dt><dd>${relTime(r.updated)}</dd>
        ${r.files?.length ? `<dt>Вложения</dt><dd>${r.files.map((f) => `<span class="tag" style="margin:0 4px 4px 0">${icon('clip', 'i-sm')}&nbsp;${esc(f)}</span>`).join('')}</dd>` : ''}
      </dl>
      ${r.reason ? `<div><div class="section-title">Обоснование</div><p class="muted">${esc(r.reason)}</p></div>` : ''}
      <div><div class="section-title">История</div><div class="timeline">${r.history.slice().reverse().map((h) => { const by = user(h.by); return `<div class="tl-item"><span class="tl-dot ${h.status}">${icon(tlIcon[h.status] || 'check')}</span><div><div class="t">${esc(STATUS[h.status])}</div><div class="s">${fmtDateTime(h.date)}${by ? ' · ' + esc(shortName(by.name)) : ''}</div>${h.comment ? `<div class="c">${esc(h.comment)}</div>` : ''}</div></div>`; }).join('')}</div></div>
      ${admin && !['paid', 'rejected'].includes(r.status) && !(r.status === 'approved' && r.type !== 'aid') ? `<div class="field"><label for="rq-comment">Комментарий заявителю</label><textarea id="rq-comment" class="textarea" style="min-height:72px" placeholder="Необязательно для одобрения, обязательно при отказе"></textarea></div>` : ''}`;
    let foot = `<button class="btn" data-doc>${icon('download')}Заявление .doc</button>`;
    if (admin) {
      if (r.status === 'pending') foot += `<button class="btn" data-st="review">${icon('eye')}В работу</button>`;
      if (['pending', 'review'].includes(r.status)) foot += `<span style="flex:1"></span><button class="btn btn-danger" data-st="rejected">Отклонить</button><button class="btn btn-success" data-st="approved">${icon('check')}Одобрить</button>`;
      if (r.status === 'approved' && r.type === 'aid') foot += `<span style="flex:1"></span><button class="btn btn-primary" data-st="paid">${icon('wallet')}Отметить выплату</button>`;
    } else if (r.status === 'pending') foot += `<span style="flex:1"></span><button class="btn btn-danger" data-withdraw>Отозвать</button>`;

    openDrawer({
      title: `<span class="num subtle">#${esc(r.id.toUpperCase())}</span>${statusBadge(r.status)}`,
      body, foot,
      onMount: (d, close) => {
        const top = d; void top;
        d.querySelector('[data-doc]').addEventListener('click', () => requestDoc(r));
        d.querySelectorAll('[data-st]').forEach((b) => b.addEventListener('click', () => {
          const comment = d.querySelector('#rq-comment')?.value.trim();
          if (b.dataset.st === 'rejected' && !comment) { const t = d.querySelector('#rq-comment'); t.focus(); t.style.borderColor = 'var(--rose)'; toast('Укажите причину отказа', 'alert'); return; }
          setRequestStatus(r.id, b.dataset.st, comment);
          close(); openRequest(r.id, { backHash });
        }));
        d.querySelector('[data-withdraw]')?.addEventListener('click', async () => {
          if (!(await confirmDialog({ title: 'Отозвать заявку?', text: 'Заявка будет закрыта. При необходимости вы сможете подать новую.', okText: 'Отозвать', danger: true }))) return;
          setRequestStatus(r.id, 'rejected', 'Отозвана заявителем'); close();
        });
      },
    });
    // вернуть адрес при закрытии
    const obs = new MutationObserver(() => { if (!document.querySelector('.drawer')) { obs.disconnect(); if (location.hash.startsWith('#/requests/r') || location.hash.startsWith('#/requests/R')) setHashSilently(backHash); } });
    obs.observe(document.body, { childList: true });
  }
  A.openRequest = openRequest;

  /* ================================================================
     Вход
     ================================================================ */
  pages.login = {
    mount(root) {
      document.title = 'Вход · Kasipodak';
      const org = db().org;
      root.innerHTML = `
      <div class="auth">
        <section class="auth-side">
          <div class="grid-bg"></div>
          <div class="row" style="gap:10px"><span class="brand-mark" style="background:#fff;color:#0F2E28">${icon('logo')}</span><b style="font-size:15px">Kasipodak</b></div>
          <div>
            <h1>Цифровое пространство профсоюза</h1>
            <p class="lead">${esc(org.short)} — ${esc(org.school)}. Заявки, документы, мероприятия и связь с профкомом в одном месте.</p>
          </div>
          <div class="auth-feats">
            <div class="auth-feat">${icon('inbox')}<b>Заявки онлайн</b><span>Матпомощь и заявления без бумаги</span></div>
            <div class="auth-feat">${icon('eye')}<b>Прозрачные статусы</b><span>Видно, на каком этапе решение</span></div>
            <div class="auth-feat">${icon('calendar')}<b>Мероприятия</b><span>Регистрация в один клик</span></div>
            <div class="auth-feat">${icon('lightbulb')}<b>Голос коллектива</b><span>Предложения, можно анонимно</span></div>
          </div>
        </section>
        <section class="auth-main">
          <div class="auth-box">
            <div class="mobile-only auth-logo"><span class="brand-mark">${icon('logo')}</span><b>Kasipodak</b></div>
            <div><h2>Вход в платформу</h2><p class="muted mt-8">Демо-версия: выберите учётную запись</p></div>
            <div class="stack" style="gap:10px">
              <button class="demo-acc" data-login="u_member">${avatar(user('u_member'))}<div class="grow"><b>${esc(shortName(user('u_member').name))}</b><div class="subtle" style="font-size:12.5px">Участник профсоюза · личный кабинет</div></div>${icon('arrow-right', 'subtle')}</button>
              <button class="demo-acc" data-login="u_admin">${avatar(user('u_admin'))}<div class="grow"><b>${esc(shortName(user('u_admin').name))}</b><div class="subtle" style="font-size:12.5px">Председатель · панель администратора</div></div>${icon('arrow-right', 'subtle')}</button>
            </div>
            <div class="divider">или</div>
            <button class="btn btn-lg btn-block" data-join>${icon('user-plus')}Подать заявление на вступление</button>
            <p class="subtle" style="font-size:12.5px;text-align:center">Совет: откройте платформу в двух вкладках — участником и администратором — и смотрите, как статусы и уведомления обновляются в реальном времени.</p>
          </div>
        </section>
      </div>`;
      root.querySelectorAll('[data-login]').forEach((b) => b.addEventListener('click', () => { Store.setSession({ userId: b.dataset.login }); location.hash = '#/dashboard'; render(); }));
      root.querySelector('[data-join]').addEventListener('click', openJoin);
    },
  };

  function openJoin() {
    openModal({
      title: 'Заявление на вступление', desc: 'После одобрения профкомом вы получите полный доступ к платформе',
      body: `<div class="form-grid">
        <div class="field full"><label>ФИО полностью</label><input class="input" name="name" placeholder="Фамилия Имя Отчество" required></div>
        <div class="field"><label>Подразделение</label><select class="select" name="dept">${DEPARTMENTS.map((d) => `<option>${esc(d)}</option>`).join('')}</select></div>
        <div class="field"><label>Должность</label><input class="input" name="position" placeholder="Учитель математики" required></div>
        <div class="field"><label>Телефон</label><input class="input" name="phone" placeholder="+7 7__ ___ __ __" required></div>
        <div class="field"><label>Email</label><input class="input" name="email" type="email" placeholder="name@mail.kz"></div>
        <label class="check full"><input type="checkbox" name="agree"> С Уставом профсоюза ознакомлен(а), согласен(а) на удержание взносов ${db().org.duesPercent}%</label>
      </div>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-submit>${icon('send')}Отправить</button>`,
      onMount: (m, close) => {
        m.querySelector('[data-submit]').addEventListener('click', () => {
          const v = (n) => m.querySelector(`[name=${n}]`);
          const name = v('name').value.trim(), position = v('position').value.trim(), phone = v('phone').value.trim();
          if (name.split(/\s+/).length < 2 || !position || phone.replace(/\D/g, '').length < 10) { toast('Заполните ФИО, должность и телефон', 'alert'); return; }
          if (!v('agree').checked) { toast('Подтвердите согласие с Уставом', 'alert'); return; }
          const id = Store.uid('u');
          Store.commit((d) => {
            d.members.push({ id, name, role: 'member', position, dept: v('dept').value, phone, email: v('email').value.trim(), joined: iso(), status: 'pending', dues: false, color: COLORS[d.members.length % COLORS.length], birthday: '' });
            d.requests.push({ id: 'r' + Date.now().toString().slice(-6), type: 'membership', userId: id, status: 'pending', created: iso(), updated: iso(), reason: `Прошу принять меня в члены первичной профсоюзной организации. Должность: ${position}.`, history: [{ status: 'pending', date: iso(), by: id, comment: 'Заявление подано через платформу' }], files: [] });
            notify(d, 'admins', `Новое заявление на вступление: ${shortName(name)}`, '#/requests?type=membership', 'user-plus');
          });
          close(); Store.setSession({ userId: id }); location.hash = '#/dashboard'; render();
          toast('Заявление отправлено в профком');
        });
      },
    });
  }

  /* ================================================================
     Обзор
     ================================================================ */
  pages.dashboard = {
    title: 'Обзор',
    render() { return isAdmin() ? adminDashboard() : memberDashboard(); },
    mount(root) {
      root.querySelectorAll('[data-open-req]').forEach((el) => el.addEventListener('click', () => openRequest(el.dataset.openReq, { backHash: '#/dashboard' })));
      root.querySelectorAll('[data-quick]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); setRequestStatus(b.dataset.quick, 'approved'); }));
      root.querySelectorAll('[data-rsvp]').forEach((b) => b.addEventListener('click', () => toggleRsvp(b.dataset.rsvp)));
      root.querySelector('[data-join-again]')?.addEventListener('click', () => openJoin());
    },
  };

  function memberDashboard() {
    const u = me(); const d = db();
    const myReqs = d.requests.filter((r) => r.userId === u.id).sort((a, b) => new Date(b.updated) - new Date(a.updated));
    const upcoming = d.events.filter((e) => new Date(e.date) > now()).sort((a, b) => new Date(a.date) - new Date(b.date));
    const anns = d.announcements.slice().sort((a, b) => (b.pinned - a.pinned) || (new Date(b.date) - new Date(a.date))).slice(0, 3);
    const pendingMember = u.status === 'pending';
    const yearsIn = Math.max(0, Math.floor((now() - new Date(u.joined)) / (365.25 * 864e5)));
    const monthsIn = Math.max(0, Math.floor((now() - new Date(u.joined)) / (30.4 * 864e5)));
    const paidThisYear = myReqs.filter((r) => r.status === 'paid' && new Date(r.updated).getFullYear() === now().getFullYear()).length;

    return `
    <div class="hero mt-16">
      <div class="row-between wrap" style="gap:18px;position:relative;z-index:1">
        <div><h2>${greet()}, ${esc(firstName(u.name))}</h2><p>${pendingMember ? 'Ваше заявление на вступление передано в профком. Мы сообщим о решении здесь и в уведомлениях.' : `Вы в профсоюзе ${monthsIn < 12 ? `${monthsIn} ${plural(monthsIn, 'месяц', 'месяца', 'месяцев')}` : `${yearsIn} ${plural(yearsIn, 'год', 'года', 'лет')}`}. Здесь — ваши заявки, ближайшие события и новости коллектива.`}</p></div>
        <div class="row wrap">${pendingMember ? `<a class="btn solid" href="#/documents">${icon('file')}Устав и правила</a>` : `<a class="btn solid" href="#/requests/new">${icon('plus')}Новая заявка</a>`}<button class="btn" data-act="contact">${icon('phone')}Профком</button></div>
      </div>
    </div>

    ${pendingMember ? '' : `<div class="quick mt-16">
      <a href="#/requests/new?type=aid"><span class="ico-box rose">${icon('heart')}</span><div class="t">Матпомощь</div><div class="s">Подать заявку онлайн</div></a>
      <a href="#/events"><span class="ico-box blue">${icon('calendar')}</span><div class="t">Мероприятия</div><div class="s">${upcoming.length} ${plural(upcoming.length, 'предстоящее', 'предстоящих', 'предстоящих')}</div></a>
      <a href="#/documents"><span class="ico-box amber">${icon('file')}</span><div class="t">Документы</div><div class="s">Колдоговор, правила</div></a>
      <a href="#/proposals?compose=1"><span class="ico-box accent">${icon('lightbulb')}</span><div class="t">Предложение</div><div class="s">Можно анонимно</div></a>
    </div>`}

    <div class="grid g-main mt-16">
      <div class="stack">
        <div class="card">
          <div class="card-head"><h3>Мои заявки</h3><a class="link" href="#/requests">Все ${icon('chevron-right', 'i-sm')}</a></div>
          <div class="list mt-8">${myReqs.length ? myReqs.slice(0, 4).map((r) => `<div class="list-item clickable" data-open-req="${r.id}"><span class="ico-box">${icon(reqIcon(r))}</span><div class="grow"><div class="t">${esc(reqTitle(r))}</div><div class="s">#${r.id.toUpperCase()} · ${relTime(r.updated)}${r.amount ? ' · ' + money(r.amount) : ''}</div></div>${statusBadge(r.status)}</div>`).join('') : empty('inbox', 'Заявок пока нет', 'Подайте первую заявку — это займёт пару минут', `<a class="btn btn-primary btn-sm" href="#/requests/new">${icon('plus')}Создать</a>`)}</div>
        </div>
        <div class="card">
          <div class="card-head"><h3>Объявления</h3><a class="link" href="#/announcements">Все ${icon('chevron-right', 'i-sm')}</a></div>
          <div class="list mt-8">${anns.map((a) => `<a class="list-item" href="#/announcements?q=${encodeURIComponent(a.title)}"><span class="ico-box ${a.pinned ? 'accent' : ''}">${icon(a.pinned ? 'pin' : 'megaphone')}</span><div class="grow"><div class="t">${esc(a.title)}</div><div class="s">${esc(a.tag)} · ${relTime(a.date)}</div></div>${icon('chevron-right', 'subtle')}</a>`).join('')}</div>
        </div>
      </div>
      <div class="stack">
        <div class="card">
          <div class="card-head"><h3>Членство</h3>${statusBadge(u.status, MEMBER_STATUS)}</div>
          <div class="card-body">
            <dl class="kv" style="grid-template-columns:auto 1fr">
              <dt>Билет</dt><dd class="num">${pendingMember ? '—' : memberNo(u)}</dd>
              <dt>С нами с</dt><dd>${pendingMember ? 'на рассмотрении' : fmtDate(u.joined, true)}</dd>
              <dt>Взносы</dt><dd>${u.dues ? `<span class="badge approved">Удерживаются ${d.org.duesPercent}%</span>` : '<span class="badge pending">Не оформлены</span>'}</dd>
              <dt>Выплат в ${now().getFullYear()}</dt><dd>${paidThisYear} из 2</dd>
            </dl>
            ${!u.dues && !pendingMember ? `<a class="btn btn-sm btn-block mt-16" href="#/requests/new?type=dues">${icon('percent')}Оформить удержание взносов</a>` : ''}
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h3>Ближайшие события</h3><a class="link" href="#/events">Все ${icon('chevron-right', 'i-sm')}</a></div>
          <div class="list mt-8">${upcoming.slice(0, 3).map((e) => { const going = e.registered.includes(u.id); const dt = new Date(e.date); return `<div class="list-item"><div class="date-box"><span class="d">${dt.getDate()}</span><span class="m">${MONTHS[dt.getMonth()]}</span></div><div class="grow"><div class="t">${esc(e.title)}</div><div class="s">${WEEKDAYS[dt.getDay()]}, ${fmtTime(e.date)} · ${esc(e.place)}</div></div>${pendingMember ? '' : `<button class="btn btn-sm ${going ? '' : 'btn-primary'}" data-rsvp="${e.id}">${going ? icon('check', 'i-sm') + 'Иду' : 'Пойду'}</button>`}</div>`; }).join('') || empty('calendar', 'Событий нет', 'Скоро здесь появятся новые')}</div>
        </div>
      </div>
    </div>`;
  }

  function membershipSeries(n) {
    const d = db(); const keys = lastMonths(n);
    return keys.map((k) => d.members.filter((m) => m.status !== 'pending' && monthKey(m.joined) <= k).length - Math.round(d.members.filter((m) => m.status === 'left' && monthKey(m.joined) <= k).length * ((k - keys[0]) / n)));
  }

  function adminDashboard() {
    const d = db(); const u = me();
    const active = d.members.filter((m) => m.status === 'active');
    const newThisMonth = d.members.filter((m) => m.status === 'active' && monthKey(m.joined) === monthKey(now())).length;
    const open = d.requests.filter((r) => ['pending', 'review'].includes(r.status));
    const yearPaid = d.requests.filter((r) => r.status === 'paid' && new Date(r.updated).getFullYear() === now().getFullYear()).reduce((s, r) => s + (r.amount || 0), 0);
    const lastYearPaidMonths = lastMonths(12).map((k) => d.requests.filter((r) => r.status === 'paid' && monthKey(r.updated) === k).reduce((s, r) => s + (r.amount || 0), 0));
    const upcoming = d.events.filter((e) => new Date(e.date) > now());
    const past = d.events.filter((e) => new Date(e.date) <= now());
    const coverage = past.length ? Math.round((past.reduce((s, e) => s + e.registered.length, 0) / past.length / Math.max(active.length, 1)) * 100) : 0;
    const series = membershipSeries(12);
    const statusCounts = ['pending', 'review', 'approved', 'paid', 'rejected'].map((s) => ({ label: STATUS[s], value: d.requests.filter((r) => r.status === s).length, color: { pending: 'var(--amber)', review: 'var(--blue)', approved: 'var(--green)', paid: 'var(--accent)', rejected: 'var(--rose)' }[s] }));
    const queue = open.slice().sort((a, b) => new Date(a.created) - new Date(b.created)).slice(0, 6);
    const activity = d.requests.flatMap((r) => r.history.map((h) => ({ ...h, r }))).sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 7);
    const actText = (a) => { const who = user(a.by); const name = who ? shortName(who.name) : 'Кто-то'; const t = reqTitle(a.r); return a.status === 'pending' ? `<b>${esc(name)}</b> подал(а) заявку «${esc(t)}»` : `<b>${esc(name)}</b> → ${esc(STATUS[a.status].toLowerCase())}: «${esc(t)}»`; };

    return `
    ${head(`${greet()}, ${firstName(u.name)}`, `Сводка по организации на ${fmtDate(iso(), true)}`, `<a class="btn" href="#/announcements?compose=1">${icon('megaphone')}Объявление</a><a class="btn btn-primary" href="#/requests">${icon('inbox')}Очередь заявок</a>`)}
    <div class="grid g-4">
      <div class="card stat"><div class="stat-label"><span class="stat-icon">${icon('users')}</span>Участников</div><div class="row-between" style="align-items:flex-end"><div class="stat-value">${active.length}</div>${sparkline(series)}</div><div class="stat-foot"><span class="delta up">${icon('arrow-up', 'i-sm')}${newThisMonth}</span>новых в этом месяце</div></div>
      <div class="card stat"><div class="stat-label"><span class="stat-icon" style="background:var(--amber-soft);color:var(--amber)">${icon('inbox')}</span>Ждут решения</div><div class="stat-value">${open.length}</div><div class="stat-foot">${open.filter((r) => r.status === 'pending').length} новых · ${open.filter((r) => r.status === 'review').length} в работе</div></div>
      <div class="card stat"><div class="stat-label"><span class="stat-icon" style="background:var(--blue-soft);color:var(--blue)">${icon('wallet')}</span>Выплачено в ${now().getFullYear()}</div><div class="row-between" style="align-items:flex-end"><div class="stat-value">${compact(yearPaid)} ₸</div>${sparkline(lastYearPaidMonths, 'var(--blue)')}</div><div class="stat-foot">${d.requests.filter((r) => r.status === 'paid' && new Date(r.updated).getFullYear() === now().getFullYear()).length} выплат матпомощи</div></div>
      <div class="card stat"><div class="stat-label"><span class="stat-icon" style="background:var(--rose-soft);color:var(--rose)">${icon('calendar')}</span>Охват мероприятий</div><div class="stat-value">${coverage}%</div><div class="stat-foot">${upcoming.length} ${plural(upcoming.length, 'событие', 'события', 'событий')} впереди</div></div>
    </div>

    <div class="grid g-wide mt-16">
      <div class="card"><div class="card-head"><h3>Динамика членства</h3><span class="subtle" style="font-size:12.5px">12 месяцев</span></div><div class="card-body">${chart({ type: 'line', labels: lastMonths(12).map(monthLabel), series: [{ label: 'Участники', values: series }], height: 230, autoMin: true, format: (v) => Math.round(v), tipFormat: (v) => `${v} чел.` })}</div></div>
      <div class="card"><div class="card-head"><h3>Заявки по статусам</h3><a class="link" href="#/analytics">Аналитика ${icon('chevron-right', 'i-sm')}</a></div><div class="card-body"><div class="donut-wrap">${chart({ type: 'donut', items: statusCounts, height: 180, center: d.requests.length, centerLabel: 'заявок' })}<div class="legend" style="flex-direction:column;gap:8px">${statusCounts.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.label)} <b class="num" style="margin-left:auto;padding-left:12px">${s.value}</b></span>`).join('')}</div></div></div></div>
    </div>

    <div class="grid g-wide mt-16">
      <div class="card">
        <div class="card-head"><h3>Очередь заявок</h3><a class="link" href="#/requests">Открыть все ${icon('chevron-right', 'i-sm')}</a></div>
        <div class="table-wrap mt-8"><table class="table"><thead><tr><th>Заявитель</th><th class="hide-m">Тип</th><th>Статус</th><th class="hide-m">Ожидает</th><th></th></tr></thead><tbody>
        ${queue.map((r) => { const ru = user(r.userId); return `<tr class="clickable" data-open-req="${r.id}"><td><div class="cell-user">${avatar(ru, 'sm')}<div style="min-width:0"><div class="t">${esc(shortName(ru?.name || '—'))}</div><div class="s">${esc(reqTitle(r))}</div></div></div></td><td class="hide-m"><span class="tag">${esc(REQUEST_TYPES[r.type].short)}</span></td><td>${statusBadge(r.status)}</td><td class="hide-m subtle">${relTime(r.created)}</td><td style="text-align:right">${r.type !== 'aid' || r.status === 'review' ? `<button class="btn btn-sm" data-quick="${r.id}" title="Одобрить">${icon('check', 'i-sm')}</button>` : ''}</td></tr>`; }).join('') || `<tr><td colspan="5">${empty('check-circle', 'Очередь пуста', 'Все заявки обработаны')}</td></tr>`}
        </tbody></table></div>
      </div>
      <div class="card">
        <div class="card-head"><h3>Активность</h3></div>
        <div class="card-body"><div class="timeline">${activity.map((a) => `<div class="tl-item"><span class="tl-dot ${a.status}">${icon({ pending: 'plus', review: 'eye', approved: 'check', paid: 'wallet', rejected: 'x' }[a.status])}</span><div><div class="c" style="margin:0;color:var(--text-2)">${actText(a)}</div><div class="s">${relTime(a.date)}</div></div></div>`).join('')}</div></div>
      </div>
    </div>`;
  }

  /* ================================================================
     Объявления
     ================================================================ */
  const annState = { tag: 'Все', q: '' };
  pages.announcements = {
    title: 'Объявления',
    render(ctx) {
      if (ctx.query.q !== undefined) annState.q = ctx.query.q;
      const d = db(); const admin = isAdmin();
      const tags = ['Все', ...new Set(d.announcements.map((a) => a.tag))];
      const q = annState.q.toLowerCase();
      const list = d.announcements.filter((a) => (annState.tag === 'Все' || a.tag === annState.tag) && (!q || (a.title + ' ' + a.body).toLowerCase().includes(q))).sort((a, b) => (b.pinned - a.pinned) || (new Date(b.date) - new Date(a.date)));
      return `${head('Объявления', 'Новости и решения профкома', admin ? `<button class="btn btn-primary" data-new>${icon('plus')}Новое объявление</button>` : '')}
      <div class="row-between wrap" style="margin-bottom:16px"><div class="chips">${tags.map((t) => `<button class="chip ${annState.tag === t ? 'active' : ''}" data-tag="${esc(t)}">${esc(t)}</button>`).join('')}</div><div class="input-icon" style="width:260px;max-width:100%">${icon('search')}<input class="input" data-q placeholder="Поиск по объявлениям" value="${esc(annState.q)}"></div></div>
      <div class="stack">${list.map((a) => { const au = user(a.author); return `<article class="card ann ${a.pinned ? 'pinned' : ''}">
        <div class="row-between"><div class="row wrap" style="gap:8px">${a.pinned ? `<span class="pin">${icon('pin', 'i-sm')}Закреплено</span>` : ''}<span class="tag">${esc(a.tag)}</span><span class="subtle" style="font-size:12.5px">${fmtDate(a.date)}</span></div>${admin ? `<button class="icon-btn" data-menu="${a.id}" aria-label="Действия">${icon('more')}</button>` : ''}</div>
        <h3>${esc(a.title)}</h3><p class="body">${esc(a.body)}</p>
        <div class="row-between subtle" style="font-size:12.5px"><span class="row" style="gap:8px">${avatar(au, 'sm')}${esc(au ? shortName(au.name) : 'Профком')}</span><span class="row" style="gap:6px">${icon('eye', 'i-sm')}${a.reads}</span></div>
      </article>`; }).join('') || `<div class="card">${empty('megaphone', 'Ничего не найдено', 'Измените фильтр или поисковый запрос')}</div>`}</div>`;
    },
    mount(root, ctx) {
      root.querySelectorAll('[data-tag]').forEach((b) => b.addEventListener('click', () => { annState.tag = b.dataset.tag; render(); }));
      const qi = root.querySelector('[data-q]');
      qi.addEventListener('input', A.debounce(() => { annState.q = qi.value; setHashSilently('#/announcements'); render(); const n = $('[data-q]'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 200));
      root.querySelector('[data-new]')?.addEventListener('click', () => editAnnouncement());
      root.querySelectorAll('[data-menu]').forEach((b) => b.addEventListener('click', () => {
        const a = db().announcements.find((x) => x.id === b.dataset.menu);
        openMenu(b, [
          { label: a.pinned ? 'Открепить' : 'Закрепить', icon: 'pin', action: () => Store.commit((d) => { d.announcements.find((x) => x.id === a.id).pinned = !a.pinned; }) },
          { label: 'Редактировать', icon: 'edit', action: () => editAnnouncement(a) },
          '-',
          { label: 'Удалить', icon: 'trash', danger: true, action: async () => { if (await confirmDialog({ title: 'Удалить объявление?', text: `«${a.title}» будет удалено без возможности восстановления.`, okText: 'Удалить', danger: true })) { Store.commit((d) => { d.announcements = d.announcements.filter((x) => x.id !== a.id); }); toast('Объявление удалено'); } } },
        ]);
      }));
      if (ctx.query.compose && isAdmin()) { setHashSilently('#/announcements'); editAnnouncement(); }
      if (ctx.query.q !== undefined) setHashSilently('#/announcements');
    },
  };

  function editAnnouncement(a) {
    const tags = ['Собрания', 'Социальная поддержка', 'Документы', 'Оздоровление', 'Спорт', 'Поздравления', 'Общее'];
    openModal({
      title: a ? 'Редактировать объявление' : 'Новое объявление', desc: a ? '' : 'Все участники получат уведомление', wide: true,
      body: `<div class="field"><label>Заголовок</label><input class="input" name="title" value="${esc(a?.title || '')}" placeholder="Коротко и по делу"></div>
        <div class="field"><label>Текст</label><textarea class="textarea" name="body" style="min-height:140px" placeholder="Подробности, дата, место…">${esc(a?.body || '')}</textarea></div>
        <div class="form-grid"><div class="field"><label>Рубрика</label><select class="select" name="tag">${tags.map((t) => `<option ${a?.tag === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div class="field"><label>&nbsp;</label><label class="check" style="height:38px"><input type="checkbox" name="pinned" ${a?.pinned ? 'checked' : ''}> Закрепить вверху</label></div></div>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>${a ? 'Сохранить' : icon('send') + 'Опубликовать'}</button>`,
      onMount: (m, close) => m.querySelector('[data-save]').addEventListener('click', () => {
        const v = (n) => m.querySelector(`[name=${n}]`);
        const title = v('title').value.trim(), body = v('body').value.trim();
        if (!title || !body) { toast('Заполните заголовок и текст', 'alert'); return; }
        Store.commit((d) => {
          if (a) Object.assign(d.announcements.find((x) => x.id === a.id), { title, body, tag: v('tag').value, pinned: v('pinned').checked });
          else { d.announcements.push({ id: Store.uid('a'), title, body, tag: v('tag').value, pinned: v('pinned').checked, date: iso(), author: me().id, reads: 0 }); notify(d, 'all', `Новое объявление: «${title}»`, '#/announcements', 'megaphone'); }
        });
        close(); toast(a ? 'Изменения сохранены' : 'Объявление опубликовано');
      }),
    });
  }

  /* ================================================================
     Мероприятия
     ================================================================ */
  const evState = { tab: 'upcoming', cat: 'Все' };
  function toggleRsvp(id) {
    const uid = me().id; const e = db().events.find((x) => x.id === id);
    const going = e.registered.includes(uid);
    if (!going && e.registered.length >= e.capacity) { toast('Свободных мест нет', 'alert'); return; }
    Store.commit((d) => { const ev = d.events.find((x) => x.id === id); ev.registered = going ? ev.registered.filter((x) => x !== uid) : ev.registered.concat(uid); });
    toast(going ? 'Регистрация отменена' : `Вы зарегистрированы: ${e.title}`, going ? 'x' : 'check-circle');
  }
  pages.events = {
    title: 'Мероприятия',
    render() {
      const d = db(); const u = me(); const admin = isAdmin();
      const all = d.events.slice();
      const up = all.filter((e) => new Date(e.date) > now()).sort((a, b) => new Date(a.date) - new Date(b.date));
      const past = all.filter((e) => new Date(e.date) <= now()).sort((a, b) => new Date(b.date) - new Date(a.date));
      const cats = ['Все', ...new Set(all.map((e) => e.category))];
      const list = (evState.tab === 'upcoming' ? up : past).filter((e) => evState.cat === 'Все' || e.category === evState.cat);
      // группировка по месяцам
      const groups = [];
      list.forEach((e) => { const dt = new Date(e.date); const key = `${MONTHS_NOM[dt.getMonth()]} ${dt.getFullYear()}`; let g = groups.find((x) => x.key === key); if (!g) groups.push(g = { key, items: [] }); g.items.push(e); });
      return `${head('Мероприятия', 'План профкома: собрания, праздники, обучение и спорт', admin ? `<button class="btn btn-primary" data-new>${icon('plus')}Создать</button>` : '')}
      <div class="row-between wrap" style="margin-bottom:18px"><div class="segmented"><button class="${evState.tab === 'upcoming' ? 'active' : ''}" data-tab="upcoming">Предстоящие <span class="cnt">${up.length}</span></button><button class="${evState.tab === 'past' ? 'active' : ''}" data-tab="past">Прошедшие <span class="cnt">${past.length}</span></button></div><div class="chips">${cats.map((c) => `<button class="chip ${evState.cat === c ? 'active' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div></div>
      ${groups.length ? groups.map((g) => `<div class="section-title" style="margin:6px 0 12px">${esc(g.key)}</div><div class="grid g-3" style="margin-bottom:24px">${g.items.map((e) => {
        const dt = new Date(e.date); const going = e.registered.includes(u.id); const isPast = dt <= now(); const pct = Math.min(100, Math.round((e.registered.length / e.capacity) * 100));
        return `<article class="card event-card">
          <div class="row-between" style="align-items:flex-start"><div class="date-box"><span class="d">${dt.getDate()}</span><span class="m">${MONTHS[dt.getMonth()]}</span></div><span class="tag">${esc(e.category)}</span></div>
          <div><h3>${esc(e.title)}</h3><p class="muted mt-8" style="font-size:13px">${esc(e.desc)}</p></div>
          <div class="event-meta"><span>${icon('clock', 'i-sm')}${WEEKDAYS[dt.getDay()]}, ${fmtTime(e.date)}</span><span>${icon('map-pin', 'i-sm')}${esc(e.place)}</span></div>
          <div><div class="row-between subtle" style="font-size:12.5px;margin-bottom:6px"><span>${e.registered.length} из ${e.capacity} мест</span><span>${pct}%</span></div><div class="progress"><span style="width:${pct}%;${pct >= 90 ? 'background:var(--amber)' : ''}"></span></div></div>
          <div class="row-between" style="margin-top:auto"><div class="avatar-stack">${e.registered.slice(0, 5).map((id) => avatar(user(id), 'sm')).join('')}${e.registered.length > 5 ? `<span class="avatar sm" style="background:var(--gray-soft);color:var(--text-2)">+${e.registered.length - 5}</span>` : ''}</div>
          <div class="row" style="gap:6px">${admin ? `<button class="btn btn-sm btn-ghost" data-people="${e.id}" title="Участники">${icon('users', 'i-sm')}</button>` : ''}${isPast ? (going ? '<span class="badge approved">Вы были</span>' : '') : u.status === 'pending' ? '' : `<button class="btn btn-sm ${going ? '' : 'btn-primary'}" data-rsvp="${e.id}">${going ? icon('check', 'i-sm') + 'Вы идёте' : 'Зарегистрироваться'}</button>`}</div></div>
        </article>`; }).join('')}</div>`).join('') : `<div class="card">${empty('calendar', 'Мероприятий нет', evState.tab === 'upcoming' ? 'Новые события появятся здесь' : 'Архив пуст')}</div>`}`;
    },
    mount(root, ctx) {
      root.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { evState.tab = b.dataset.tab; render(); }));
      root.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => { evState.cat = b.dataset.cat; render(); }));
      root.querySelectorAll('[data-rsvp]').forEach((b) => b.addEventListener('click', () => toggleRsvp(b.dataset.rsvp)));
      root.querySelectorAll('[data-people]').forEach((b) => b.addEventListener('click', () => openParticipants(b.dataset.people)));
      root.querySelector('[data-new]')?.addEventListener('click', createEvent);
      if (ctx.query.open) { setHashSilently('#/events'); const e = db().events.find((x) => x.id === ctx.query.open); if (e) { evState.tab = new Date(e.date) > now() ? 'upcoming' : 'past'; isAdmin() ? openParticipants(e.id) : toast(`${e.title} — ${fmtDate(e.date)}, ${fmtTime(e.date)}`, 'calendar'); } }
    },
  };
  function openParticipants(id) {
    const e = db().events.find((x) => x.id === id);
    openDrawer({
      title: `<b>${esc(e.title)}</b>`,
      body: `<div class="row-between"><span class="muted">${fmtDate(e.date)}, ${fmtTime(e.date)} · ${esc(e.place)}</span></div>
        <div class="row-between"><div class="section-title" style="margin:0">Зарегистрированы · ${e.registered.length}</div></div>
        <div class="list card">${e.registered.map((uid) => { const u = user(uid); return u ? `<div class="list-item">${avatar(u, 'sm')}<div class="grow"><div class="t">${esc(u.name)}</div><div class="s">${esc(u.position)}</div></div></div>` : ''; }).join('') || empty('users', 'Пока никого', 'Регистрация открыта')}</div>`,
      foot: `<button class="btn" data-export>${icon('download')}Экспорт CSV</button>`,
      onMount: (d) => d.querySelector('[data-export]').addEventListener('click', () => { downloadText(`участники_${e.id}.csv`, 'ФИО;Должность;Телефон\n' + e.registered.map((uid) => { const u = user(uid); return u ? `${u.name};${u.position};${u.phone}` : ''; }).join('\n')); toast('Список выгружен', 'download'); }),
    });
  }
  function createEvent() {
    const cats = ['Собрание', 'Праздник', 'Обучение', 'Спорт', 'Культура', 'Оздоровление'];
    const def = new Date(Date.now() + 7 * 864e5); def.setHours(15, 0, 0, 0);
    const local = new Date(def.getTime() - def.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
    openModal({
      title: 'Новое мероприятие', desc: 'Участники получат уведомление и смогут зарегистрироваться', wide: true,
      body: `<div class="field"><label>Название</label><input class="input" name="title" placeholder="Например, семинар по охране труда"></div>
        <div class="form-grid"><div class="field"><label>Дата и время</label><input class="input" type="datetime-local" name="date" value="${local}"></div><div class="field"><label>Категория</label><select class="select" name="category">${cats.map((c) => `<option>${c}</option>`).join('')}</select></div>
        <div class="field"><label>Место</label><input class="input" name="place" placeholder="Актовый зал"></div><div class="field"><label>Мест</label><input class="input" type="number" name="capacity" value="50" min="1"></div></div>
        <div class="field"><label>Описание</label><textarea class="textarea" name="desc"></textarea></div>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>Создать</button>`,
      onMount: (m, close) => m.querySelector('[data-save]').addEventListener('click', () => {
        const v = (n) => m.querySelector(`[name=${n}]`).value.trim();
        if (!v('title') || !v('date') || !v('place')) { toast('Заполните название, дату и место', 'alert'); return; }
        Store.commit((d) => { d.events.push({ id: Store.uid('e'), title: v('title'), category: v('category'), date: new Date(v('date')).toISOString(), place: v('place'), desc: v('desc'), capacity: Math.max(1, +v('capacity') || 50), registered: [] }); notify(d, 'all', `Новое мероприятие: «${v('title')}»`, '#/events', 'calendar'); });
        close(); toast('Мероприятие создано');
      }),
    });
  }

  /* ================================================================
     Заявки
     ================================================================ */
  const rqState = { status: 'open', type: 'all', q: '', sel: new Set() };
  pages.requests = {
    title: () => isAdmin() ? 'Заявки' : 'Мои заявки',
    render(ctx) {
      if (ctx.query.type) { rqState.type = ctx.query.type; rqState.status = 'all'; }
      return isAdmin() ? adminRequests() : memberRequests();
    },
    mount(root, ctx) {
      if (ctx.query.type) setHashSilently('#/requests');
      root.querySelectorAll('[data-status]').forEach((b) => b.addEventListener('click', () => { rqState.status = b.dataset.status; rqState.sel.clear(); render(); }));
      root.querySelector('[data-type]')?.addEventListener('change', (e) => { rqState.type = e.target.value; render(); });
      const qi = root.querySelector('[data-q]');
      qi?.addEventListener('input', A.debounce(() => { rqState.q = qi.value; render(); const n = $('[data-q]'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 200));
      root.querySelectorAll('[data-open-req]').forEach((el) => el.addEventListener('click', (e) => { if (e.target.closest('input,button')) return; openRequest(el.dataset.openReq); }));
      root.querySelectorAll('[data-sel]').forEach((c) => c.addEventListener('change', () => { c.checked ? rqState.sel.add(c.dataset.sel) : rqState.sel.delete(c.dataset.sel); render(); }));
      root.querySelector('[data-sel-all]')?.addEventListener('change', (e) => { $$('[data-sel]', root).forEach((c) => e.target.checked ? rqState.sel.add(c.dataset.sel) : rqState.sel.delete(c.dataset.sel)); render(); });
      root.querySelector('[data-bulk="approved"]')?.addEventListener('click', async () => {
        const ids = [...rqState.sel].filter((id) => ['pending', 'review'].includes(db().requests.find((r) => r.id === id)?.status));
        if (!ids.length) { toast('Нет заявок, ожидающих решения', 'alert'); return; }
        if (!(await confirmDialog({ title: `Одобрить ${ids.length} ${plural(ids.length, 'заявку', 'заявки', 'заявок')}?`, text: 'Заявители получат уведомления о решении.', okText: 'Одобрить' }))) return;
        ids.forEach((id) => setRequestStatus(id, 'approved', 'Одобрено решением профкома')); rqState.sel.clear(); render();
      });
      root.querySelector('[data-bulk="export"]')?.addEventListener('click', () => exportRequests([...rqState.sel]));
      root.querySelector('[data-export-all]')?.addEventListener('click', () => exportRequests(filteredRequests().map((r) => r.id)));
      root.querySelector('[data-bulk="clear"]')?.addEventListener('click', () => { rqState.sel.clear(); render(); });
      if (ctx.parts[1] && ctx.parts[1] !== 'new' && !document.querySelector('.drawer')) openRequest(ctx.parts[1]);
    },
  };
  function exportRequests(ids) {
    const rows = ids.map((id) => db().requests.find((r) => r.id === id)).filter(Boolean);
    downloadText('заявки.csv', 'Номер;Тип;Вид;Заявитель;Сумма;Статус;Создана\n' + rows.map((r) => [r.id.toUpperCase(), REQUEST_TYPES[r.type].label, r.aidType ? aidType(r.aidType).label : '', user(r.userId)?.name || '', r.amount || '', STATUS[r.status], fmtDate(r.created, true)].join(';')).join('\n'));
    toast(`Выгружено: ${rows.length}`, 'download');
  }
  function filteredRequests(mine) {
    const q = rqState.q.toLowerCase();
    return db().requests.filter((r) => (!mine || r.userId === me().id)
      && (rqState.status === 'all' || (rqState.status === 'open' ? ['pending', 'review'].includes(r.status) : rqState.status === 'done' ? ['approved', 'paid'].includes(r.status) : r.status === rqState.status))
      && (rqState.type === 'all' || r.type === rqState.type)
      && (!q || (r.id + ' ' + (user(r.userId)?.name || '') + ' ' + reqTitle(r)).toLowerCase().includes(q))
    ).sort((a, b) => new Date(b.created) - new Date(a.created));
  }
  function memberRequests() {
    const u = me(); const mine = db().requests.filter((r) => r.userId === u.id);
    const counts = { all: mine.length, open: mine.filter((r) => ['pending', 'review'].includes(r.status)).length, done: mine.filter((r) => ['approved', 'paid'].includes(r.status)).length, rejected: mine.filter((r) => r.status === 'rejected').length };
    if (!['all', 'open', 'done', 'rejected'].includes(rqState.status)) rqState.status = 'all';
    const list = filteredRequests(true);
    const paidTotal = mine.filter((r) => r.status === 'paid').reduce((s, r) => s + (r.amount || 0), 0);
    return `${head('Мои заявки', 'Матпомощь, заявления и их статусы', u.status === 'pending' ? '' : `<a class="btn btn-primary" href="#/requests/new">${icon('plus')}Новая заявка</a>`)}
      <div class="grid g-3" style="margin-bottom:16px">
        <div class="card stat"><div class="stat-label">В работе</div><div class="stat-value">${counts.open}</div></div>
        <div class="card stat"><div class="stat-label">Одобрено</div><div class="stat-value">${counts.done}</div></div>
        <div class="card stat"><div class="stat-label">Получено помощи</div><div class="stat-value">${money(paidTotal)}</div></div>
      </div>
      <div class="card">
        <div class="toolbar"><div class="segmented">${[['all', 'Все'], ['open', 'В работе'], ['done', 'Одобрены'], ['rejected', 'Отклонены']].map(([k, l]) => `<button class="${rqState.status === k ? 'active' : ''}" data-status="${k}">${l} <span class="cnt">${counts[k]}</span></button>`).join('')}</div></div>
        <div class="list">${list.map((r) => `<div class="list-item clickable" data-open-req="${r.id}"><span class="ico-box">${icon(reqIcon(r))}</span><div class="grow"><div class="t">${esc(reqTitle(r))}</div><div class="s">#${r.id.toUpperCase()} · подана ${fmtDate(r.created)}${r.amount ? ' · ' + money(r.amount) : ''}</div></div><span class="subtle hide-m" style="font-size:12.5px;margin-right:8px">${relTime(r.updated)}</span>${statusBadge(r.status)}</div>`).join('') || empty('inbox', 'Здесь пусто', 'Заявок с таким статусом нет')}</div>
      </div>`;
  }
  function adminRequests() {
    const all = db().requests;
    const counts = { open: all.filter((r) => ['pending', 'review'].includes(r.status)).length, pending: all.filter((r) => r.status === 'pending').length, review: all.filter((r) => r.status === 'review').length, done: all.filter((r) => ['approved', 'paid'].includes(r.status)).length, rejected: all.filter((r) => r.status === 'rejected').length, all: all.length };
    const list = filteredRequests();
    const sel = rqState.sel;
    const allSel = list.length && list.every((r) => sel.has(r.id));
    return `${head('Заявки', 'Рассмотрение заявок участников и кандидатов', `<button class="btn" data-export-all>${icon('download')}Экспорт</button>`)}
      <div class="card">
        <div class="toolbar">
          <div class="segmented" style="overflow-x:auto;max-width:100%">${[['open', 'Ожидают'], ['pending', 'Новые'], ['review', 'В работе'], ['done', 'Одобрены'], ['rejected', 'Отклонены'], ['all', 'Все']].map(([k, l]) => `<button class="${rqState.status === k ? 'active' : ''}" data-status="${k}">${l} <span class="cnt">${counts[k]}</span></button>`).join('')}</div>
          <span style="flex:1"></span>
          <select class="select" data-type><option value="all">Все типы</option>${Object.entries(REQUEST_TYPES).map(([k, v]) => `<option value="${k}" ${rqState.type === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
          <div class="input-icon">${icon('search')}<input class="input" data-q placeholder="Имя, номер, вид помощи" value="${esc(rqState.q)}"></div>
        </div>
        ${sel.size ? `<div class="bulkbar">Выбрано: ${sel.size}<span style="flex:1"></span><button class="btn btn-sm btn-success" data-bulk="approved">${icon('check', 'i-sm')}Одобрить</button><button class="btn btn-sm" data-bulk="export">${icon('download', 'i-sm')}CSV</button><button class="btn btn-sm btn-ghost" data-bulk="clear">Снять</button></div>` : ''}
        <div class="table-wrap"><table class="table"><thead><tr><th class="w-check"><input type="checkbox" class="check" data-sel-all ${allSel ? 'checked' : ''} aria-label="Выбрать все" style="accent-color:var(--accent)"></th><th>Заявитель</th><th>Заявка</th><th class="hide-m">Сумма</th><th>Статус</th><th class="hide-m">Подана</th></tr></thead><tbody>
        ${list.slice(0, 60).map((r) => { const u = user(r.userId); return `<tr class="clickable ${sel.has(r.id) ? 'selected' : ''}" data-open-req="${r.id}"><td class="w-check"><input type="checkbox" data-sel="${r.id}" ${sel.has(r.id) ? 'checked' : ''} aria-label="Выбрать" style="accent-color:var(--accent)"></td><td><div class="cell-user">${avatar(u, 'sm')}<div style="min-width:0"><div class="t">${esc(u ? shortName(u.name) : '—')}</div><div class="s">${esc(u?.position || '')}</div></div></div></td><td><div style="font-weight:500">${esc(reqTitle(r))}</div><div class="subtle num" style="font-size:12px">#${r.id.toUpperCase()} · ${esc(REQUEST_TYPES[r.type].short)}</div></td><td class="hide-m num">${r.amount ? money(r.amount) : '—'}</td><td>${statusBadge(r.status)}</td><td class="hide-m subtle">${relTime(r.created)}</td></tr>`; }).join('') || `<tr><td colspan="6">${empty('check-circle', 'Ничего не найдено', 'Нет заявок по выбранным фильтрам')}</td></tr>`}
        </tbody></table></div>
        <div class="pager"><span>Показано ${Math.min(list.length, 60)} из ${list.length}</span><span class="subtle">Нажмите на строку, чтобы открыть заявку</span></div>
      </div>`;
  }

  /* ---------- Мастер новой заявки ---------- */
  let wiz = null;
  pages['requests/new'] = {
    title: 'Новая заявка', parent: ['requests', 'Заявки'], stable: true,
    render(ctx) {
      const u = me();
      if (!wiz || ctx.query.type || wiz.done) wiz = { step: ctx.query.type ? 2 : 1, type: ctx.query.type || '', aidType: '', amount: '', reason: '', files: [], agree: false };
      if (u.status === 'pending') return `${head('Новая заявка', '')}<div class="card">${empty('clock', 'Заявление на рассмотрении', 'Подача заявок станет доступна после вступления в профсоюз', '<a class="btn" href="#/dashboard">На главную</a>')}</div>`;
      return wizardHTML();
    },
    mount(root) { bindWizard(root); },
  };
  function wizardHTML() {
    const u = me(); const w = wiz;
    const types = [
      ['aid', 'heart', 'Материальная помощь', 'Рождение ребёнка, лечение, юбилей, ЧС и другие случаи по Правилам'],
      ['dues', 'percent', 'Удержание членских взносов', `Заявление директору об удержании ${db().org.duesPercent}% из зарплаты`],
      ['leave', 'logout', 'Выход из профсоюза', 'Заявление об исключении по собственному желанию'],
    ].filter(([k]) => !(k === 'dues' && u.dues));
    const steps = ['Тип', 'Детали', 'Проверка'];
    const at = aidType(w.aidType);
    const usedThisYear = db().requests.filter((r) => r.userId === u.id && r.type === 'aid' && r.status === 'paid' && new Date(r.updated).getFullYear() === now().getFullYear()).length;
    let body = '';
    if (w.step === 1) {
      body = `<div class="options">${types.map(([k, ic, t, ds]) => `<button class="option ${w.type === k ? 'selected' : ''}" data-type="${k}"><span class="o-icon">${icon(ic)}</span><span><div class="o-title">${t}</div><div class="o-desc">${ds}</div></span></button>`).join('')}</div>`;
    } else if (w.step === 2) {
      if (w.type === 'aid') {
        body = `${usedThisYear >= 2 ? `<div class="callout amber">${icon('alert')}<div><div class="t">Лимит выплат на год исчерпан</div><p>По Правилам — не более двух выплат в год, кроме ЧС. Заявку можно подать, профком рассмотрит её индивидуально.</p></div></div>` : ''}
          <div class="field"><span class="label">Вид помощи</span><div class="options" style="grid-template-columns:repeat(auto-fill,minmax(220px,1fr))">${AID_TYPES.map((t) => `<button class="option ${w.aidType === t.id ? 'selected' : ''}" data-aid="${t.id}" style="padding:12px"><span><div class="o-title" style="font-size:13.5px">${t.label}</div><div class="o-desc">до ${money(t.limit)}</div></span></button>`).join('')}</div></div>
          <div class="form-grid">
            <div class="field"><label for="w-amount">Сумма, ₸</label><input id="w-amount" class="input num" inputmode="numeric" data-w="amount" value="${esc(w.amount)}" placeholder="${w.aidType ? 'до ' + at.limit.toLocaleString('ru-RU') : 'Сначала выберите вид'}"><span class="hint" data-amount-hint>${w.aidType ? `Максимум по Правилам — ${money(at.limit)}` : ''}</span></div>
            <div class="field"><label>Подтверждающие документы</label><label class="btn" style="justify-content:flex-start;font-weight:500">${icon('upload')}<span>${w.files.length ? esc(w.files.join(', ')) : 'Прикрепить файлы'}</span><input type="file" multiple data-files hidden></label><span class="hint">Справка, свидетельство, акт — PDF или фото</span></div>
            <div class="field full"><label for="w-reason">Обоснование</label><textarea id="w-reason" class="textarea" data-w="reason" placeholder="Кратко опишите ситуацию">${esc(w.reason)}</textarea></div>
          </div>`;
      } else if (w.type === 'dues') {
        body = `<div class="callout">${icon('info')}<div><div class="t">Как это работает</div><p>Заявление адресовано директору школы. После подписи бухгалтерия начнёт ежемесячно удерживать ${db().org.duesPercent}% из заработной платы и перечислять на счёт профсоюза.</p></div></div>
          <div class="field"><label>Текст заявления</label><textarea class="textarea" data-w="reason">${esc(w.reason || `Прошу ежемесячно удерживать из моей заработной платы членские профсоюзные взносы в размере ${db().org.duesPercent}% и перечислять их на счёт ${db().org.short}.`)}</textarea></div>`;
      } else {
        body = `<div class="callout amber">${icon('alert')}<div><div class="t">Вы потеряете профсоюзные гарантии</div><p>Материальная помощь, юридическая защита и льготы по коллективному договору перестанут действовать. Возможно, сначала стоит обсудить вопрос с председателем?</p></div></div>
          <div class="field"><label>Причина (необязательно)</label><textarea class="textarea" data-w="reason" placeholder="Помогите нам стать лучше">${esc(w.reason)}</textarea></div>`;
      }
    } else {
      const rows = [['Тип', REQUEST_TYPES[w.type].label]];
      if (w.type === 'aid') rows.push(['Вид помощи', at.label], ['Сумма', money(+w.amount)], ['Документы', w.files.length ? w.files.join(', ') : 'не приложены']);
      rows.push(['Заявитель', `${u.name}, ${u.position}`]);
      body = `<dl class="kv card card-pad" style="background:var(--surface-2)">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
        ${w.reason ? `<div><div class="section-title">Текст</div><p class="muted">${esc(w.reason)}</p></div>` : ''}
        <label class="check"><input type="checkbox" data-agree ${w.agree ? 'checked' : ''}> Подтверждаю достоверность сведений${w.type === 'aid' ? ' и согласен(а) на обработку персональных данных' : ''}</label>`;
    }
    return `${head('Новая заявка', 'Заполните форму — профком получит её сразу')}
      <div class="grid g-main">
        <div class="card">
          <div class="card-pad" style="border-bottom:1px solid var(--border)"><div class="stepper">${steps.map((s, i) => `${i ? '<span class="step-sep"></span>' : ''}<span class="step ${w.step === i + 1 ? 'active' : w.step > i + 1 ? 'done' : ''}"><span class="n">${w.step > i + 1 ? icon('check', 'i-sm') : i + 1}</span><span class="lbl">${s}</span></span>`).join('')}</div></div>
          <div class="card-pad stack">${body}</div>
          <div class="row-between" style="padding:14px 20px;border-top:1px solid var(--border);background:var(--surface-2);border-radius:0 0 14px 14px">
            ${w.step > 1 ? `<button class="btn" data-back>${icon('chevron-left')}Назад</button>` : '<a class="btn btn-ghost" href="#/requests">Отмена</a>'}
            ${w.step < 3 ? `<button class="btn btn-primary" data-next>Далее${icon('chevron-right')}</button>` : `<button class="btn btn-primary" data-submit>${icon('send')}Отправить заявку</button>`}
          </div>
        </div>
        <div class="stack">
          <div class="card card-pad stack" style="gap:12px"><div class="row" style="gap:10px"><span class="ico-box accent">${icon('clock')}</span><div><b>Срок рассмотрения</b><div class="subtle" style="font-size:12.5px">до 10 рабочих дней</div></div></div><div class="row" style="gap:10px"><span class="ico-box blue">${icon('bell')}</span><div><b>Уведомления</b><div class="subtle" style="font-size:12.5px">о каждом изменении статуса</div></div></div><div class="row" style="gap:10px"><span class="ico-box amber">${icon('file')}</span><div><b>Документ Word</b><div class="subtle" style="font-size:12.5px">заявление можно скачать и распечатать</div></div></div></div>
          <a class="card card-pad interactive row" href="#/documents/d1" style="gap:12px"><span class="doc-icon">PDF</span><div style="flex:1"><b>Правила оказания матпомощи</b><div class="subtle" style="font-size:12.5px">Виды, лимиты и порядок</div></div>${icon('arrow-up-right', 'subtle')}</a>
        </div>
      </div>`;
  }
  function bindWizard(root) {
    const w = wiz; if (!w || !root.querySelector('.stepper')) return;
    const rerender = () => { root.querySelector('.page').innerHTML = wizardHTML(); bindWizard(root); };
    root.querySelectorAll('[data-type]').forEach((b) => b.addEventListener('click', () => { w.type = b.dataset.type; w.reason = ''; rerender(); }));
    root.querySelectorAll('[data-aid]').forEach((b) => b.addEventListener('click', () => { w.aidType = b.dataset.aid; const lim = aidType(w.aidType).limit; if (!w.amount || +w.amount > lim) w.amount = String(lim); rerender(); }));
    root.querySelectorAll('[data-w]').forEach((el) => el.addEventListener('input', () => {
      if (el.dataset.w === 'amount') { el.value = el.value.replace(/\D/g, ''); const lim = aidType(w.aidType).limit; const h = root.querySelector('[data-amount-hint]'); if (h && w.aidType) { const over = +el.value > lim; h.style.color = over ? 'var(--rose)' : ''; h.textContent = over ? `Превышает лимит ${money(lim)}` : `Максимум по Правилам — ${money(lim)}`; } }
      w[el.dataset.w] = el.value;
    }));
    root.querySelector('[data-files]')?.addEventListener('change', (e) => { w.files = [...e.target.files].map((f) => f.name); rerender(); });
    root.querySelector('[data-agree]')?.addEventListener('change', (e) => { w.agree = e.target.checked; });
    root.querySelector('[data-back]')?.addEventListener('click', () => { w.step--; rerender(); });
    root.querySelector('[data-next]')?.addEventListener('click', () => {
      if (w.step === 1 && !w.type) { toast('Выберите тип заявки', 'alert'); return; }
      if (w.step === 2 && w.type === 'aid') {
        if (!w.aidType) { toast('Выберите вид помощи', 'alert'); return; }
        if (!+w.amount) { toast('Укажите сумму', 'alert'); return; }
        if (+w.amount > aidType(w.aidType).limit) { toast('Сумма превышает лимит по Правилам', 'alert'); return; }
        if (w.reason.trim().length < 10) { toast('Опишите ситуацию подробнее', 'alert'); root.querySelector('#w-reason')?.focus(); return; }
      }
      if (w.step === 2 && w.type === 'dues' && !w.reason) w.reason = root.querySelector('[data-w="reason"]').value;
      w.step++; rerender();
    });
    root.querySelector('[data-submit]')?.addEventListener('click', () => {
      if (!w.agree) { toast('Подтвердите достоверность сведений', 'alert'); return; }
      const u = me(); const id = 'r' + Date.now().toString().slice(-6);
      Store.commit((d) => {
        d.requests.push({ id, type: w.type, userId: u.id, aidType: w.type === 'aid' ? w.aidType : undefined, amount: w.type === 'aid' ? +w.amount : undefined, reason: w.reason.trim(), status: 'pending', created: iso(), updated: iso(), files: w.files, history: [{ status: 'pending', date: iso(), by: u.id, comment: 'Заявка создана' }] });
        notify(d, 'admins', `Новая заявка: ${w.type === 'aid' ? aidType(w.aidType).label : REQUEST_TYPES[w.type].label} — ${shortName(u.name)}`, '#/requests/' + id, 'inbox');
      });
      w.done = true;
      toast('Заявка отправлена в профком');
      location.hash = '#/requests/' + id;
    });
  }

  /* ================================================================
     Участники (админ)
     ================================================================ */
  const mbState = { q: '', dept: 'all', status: 'all', sort: 'name', dir: 1, page: 0, sel: new Set() };
  const PAGE = 12;
  function filteredMembers() {
    const q = mbState.q.toLowerCase();
    return db().members.filter((m) => (mbState.dept === 'all' || m.dept === mbState.dept) && (mbState.status === 'all' || m.status === mbState.status) && (!q || (m.name + ' ' + m.position + ' ' + m.phone + ' ' + m.email).toLowerCase().includes(q)))
      .sort((a, b) => { const k = mbState.sort; const va = k === 'joined' ? new Date(a.joined) : a[k]; const vb = k === 'joined' ? new Date(b.joined) : b[k]; return (va > vb ? 1 : va < vb ? -1 : 0) * mbState.dir; });
  }
  pages.members = {
    title: 'Участники', admin: true,
    render() {
      const d = db(); const all = d.members;
      const c = { all: all.length, active: all.filter((m) => m.status === 'active').length, pending: all.filter((m) => m.status === 'pending').length, left: all.filter((m) => m.status === 'left').length };
      const duesRate = Math.round((all.filter((m) => m.status === 'active' && m.dues).length / Math.max(c.active, 1)) * 100);
      return `${head('Участники', 'Реестр членов первичной профсоюзной организации', `<button class="btn" data-export>${icon('download')}Экспорт CSV</button><button class="btn btn-primary" data-add>${icon('user-plus')}Добавить</button>`)}
        <div class="grid g-4" style="margin-bottom:16px">
          <div class="card stat"><div class="stat-label">Всего в реестре</div><div class="stat-value">${c.all}</div></div>
          <div class="card stat"><div class="stat-label">Активные</div><div class="stat-value">${c.active}</div></div>
          <div class="card stat"><div class="stat-label">Ждут вступления</div><div class="stat-value" style="color:${c.pending ? 'var(--amber)' : ''}">${c.pending}</div></div>
          <div class="card stat"><div class="stat-label">Платят взносы</div><div class="stat-value">${duesRate}%</div><div class="progress"><span style="width:${duesRate}%"></span></div></div>
        </div>
        <div class="card">
          <div class="toolbar">
            <div class="segmented">${[['all', 'Все'], ['active', 'Активные'], ['pending', 'Ожидают'], ['left', 'Выбывшие']].map(([k, l]) => `<button class="${mbState.status === k ? 'active' : ''}" data-st="${k}">${l} <span class="cnt">${c[k]}</span></button>`).join('')}</div>
            <span style="flex:1"></span>
            <select class="select" data-dept><option value="all">Все подразделения</option>${DEPARTMENTS.map((x) => `<option ${mbState.dept === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
            <div class="input-icon">${icon('search')}<input class="input" data-q placeholder="ФИО, должность, телефон" value="${esc(mbState.q)}"></div>
          </div>
          <div id="mb-table"></div>
        </div>`;
    },
    mount(root, ctx) {
      const table = root.querySelector('#mb-table');
      const draw = () => { table.innerHTML = membersTable(); bindTable(); };
      const bindTable = () => {
        table.querySelectorAll('[data-sort]').forEach((th) => th.addEventListener('click', () => { const k = th.dataset.sort; if (mbState.sort === k) mbState.dir *= -1; else { mbState.sort = k; mbState.dir = 1; } draw(); }));
        table.querySelectorAll('[data-row]').forEach((tr) => tr.addEventListener('click', (e) => { if (e.target.closest('input,button')) return; openMember(tr.dataset.row); }));
        table.querySelectorAll('[data-sel]').forEach((c) => c.addEventListener('change', () => { c.checked ? mbState.sel.add(c.dataset.sel) : mbState.sel.delete(c.dataset.sel); draw(); }));
        table.querySelector('[data-sel-all]')?.addEventListener('change', (e) => { table.querySelectorAll('[data-sel]').forEach((c) => e.target.checked ? mbState.sel.add(c.dataset.sel) : mbState.sel.delete(c.dataset.sel)); draw(); });
        table.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => { mbState.page += +b.dataset.page; draw(); }));
        table.querySelectorAll('[data-rowmenu]').forEach((b) => b.addEventListener('click', () => memberMenu(b, b.dataset.rowmenu)));
        table.querySelector('[data-bulk-dues]')?.addEventListener('click', () => { const ids = [...mbState.sel]; Store.commit((d) => d.members.forEach((m) => { if (ids.includes(m.id) && m.status === 'active') m.dues = true; })); toast('Взносы отмечены'); mbState.sel.clear(); });
        table.querySelector('[data-bulk-export]')?.addEventListener('click', () => exportMembers([...mbState.sel]));
        table.querySelector('[data-bulk-clear]')?.addEventListener('click', () => { mbState.sel.clear(); draw(); });
      };
      root.querySelectorAll('[data-st]').forEach((b) => b.addEventListener('click', () => { mbState.status = b.dataset.st; mbState.page = 0; render(); }));
      root.querySelector('[data-dept]').addEventListener('change', (e) => { mbState.dept = e.target.value; mbState.page = 0; draw(); });
      root.querySelector('[data-q]').addEventListener('input', A.debounce((e) => { mbState.q = e.target.value; mbState.page = 0; draw(); }, 150));
      root.querySelector('[data-export]').addEventListener('click', () => exportMembers(filteredMembers().map((m) => m.id)));
      root.querySelector('[data-add]').addEventListener('click', () => editMember());
      draw();
      if (ctx.query.open) { setHashSilently('#/members'); openMember(ctx.query.open); }
    },
  };
  function membersTable() {
    const list = filteredMembers(); const pages_ = Math.max(1, Math.ceil(list.length / PAGE));
    mbState.page = Math.min(Math.max(0, mbState.page), pages_ - 1);
    const slice = list.slice(mbState.page * PAGE, mbState.page * PAGE + PAGE); const sel = mbState.sel;
    const th = (k, l, cls = '') => `<th class="sortable ${mbState.sort === k ? 'sorted' : ''} ${cls}" data-sort="${k}">${l}<span class="sort">${icon(mbState.sort === k && mbState.dir < 0 ? 'arrow-down' : 'arrow-up', 'i-sm')}</span></th>`;
    return `${sel.size ? `<div class="bulkbar">Выбрано: ${sel.size}<span style="flex:1"></span><button class="btn btn-sm" data-bulk-dues>${icon('percent', 'i-sm')}Отметить взносы</button><button class="btn btn-sm" data-bulk-export>${icon('download', 'i-sm')}CSV</button><button class="btn btn-sm btn-ghost" data-bulk-clear>Снять</button></div>` : ''}
      <div class="table-wrap"><table class="table"><thead><tr><th class="w-check"><input type="checkbox" data-sel-all ${slice.length && slice.every((m) => sel.has(m.id)) ? 'checked' : ''} aria-label="Выбрать все" style="accent-color:var(--accent)"></th>${th('name', 'Участник')}${th('position', 'Должность', 'hide-m')}<th>Статус</th><th class="hide-m">Взносы</th>${th('joined', 'В профсоюзе с', 'hide-m')}<th></th></tr></thead><tbody>
      ${slice.map((m) => `<tr class="clickable ${sel.has(m.id) ? 'selected' : ''}" data-row="${m.id}"><td class="w-check"><input type="checkbox" data-sel="${m.id}" ${sel.has(m.id) ? 'checked' : ''} aria-label="Выбрать" style="accent-color:var(--accent)"></td><td><div class="cell-user">${avatar(m)}<div style="min-width:0"><div class="t">${esc(m.name)}${m.role === 'admin' ? ` <span class="tag" style="height:18px;font-size:11px">профком</span>` : ''}</div><div class="s">${esc(m.email)}</div></div></div></td><td class="hide-m"><div>${esc(m.position)}</div><div class="subtle" style="font-size:12px">${esc(m.dept)}</div></td><td>${statusBadge(m.status, MEMBER_STATUS)}</td><td class="hide-m">${m.status === 'active' ? (m.dues ? `<span class="row" style="gap:6px;color:var(--green)">${icon('check-circle', 'i-sm')}${db().org.duesPercent}%</span>` : `<span class="row" style="gap:6px;color:var(--amber)">${icon('alert', 'i-sm')}нет</span>`) : '<span class="subtle">—</span>'}</td><td class="hide-m subtle">${m.status === 'pending' ? 'заявление ' + A.relTime(m.joined) : fmtDate(m.joined, true)}</td><td style="text-align:right"><button class="icon-btn" data-rowmenu="${m.id}" aria-label="Действия">${icon('more')}</button></td></tr>`).join('') || `<tr><td colspan="7">${empty('users', 'Никого не нашли', 'Измените фильтры или запрос')}</td></tr>`}
      </tbody></table></div>
      <div class="pager"><span class="num">${list.length ? `${mbState.page * PAGE + 1}–${Math.min(list.length, (mbState.page + 1) * PAGE)} из ${list.length}` : '0 записей'}</span><div class="row" style="gap:6px"><button class="btn btn-sm" data-page="-1" ${mbState.page === 0 ? 'disabled' : ''}>${icon('chevron-left', 'i-sm')}</button><span class="num subtle">${mbState.page + 1} / ${pages_}</span><button class="btn btn-sm" data-page="1" ${mbState.page >= pages_ - 1 ? 'disabled' : ''}>${icon('chevron-right', 'i-sm')}</button></div></div>`;
  }
  function exportMembers(ids) {
    const rows = ids.map(user).filter(Boolean);
    downloadText('участники.csv', 'ФИО;Должность;Подразделение;Телефон;Email;Статус;Взносы;В профсоюзе с\n' + rows.map((m) => [m.name, m.position, m.dept, m.phone, m.email, MEMBER_STATUS[m.status], m.dues ? 'да' : 'нет', fmtDate(m.joined, true)].join(';')).join('\n'));
    toast(`Выгружено: ${rows.length}`, 'download');
  }
  function memberMenu(anchor, id) {
    const m = user(id);
    const items = [{ label: 'Открыть профиль', icon: 'user', action: () => openMember(id) }, { label: 'Редактировать', icon: 'edit', action: () => editMember(m) }];
    if (m.status === 'pending') items.push({ label: 'Принять в профсоюз', icon: 'check', action: () => acceptMember(id) });
    if (m.status === 'active') items.push({ label: m.role === 'admin' ? 'Убрать из профкома' : 'Назначить в профком', icon: 'shield', action: () => { if (m.id === me().id) { toast('Нельзя изменить собственную роль', 'alert'); return; } Store.commit((d) => { d.members.find((x) => x.id === id).role = m.role === 'admin' ? 'member' : 'admin'; }); toast('Роль обновлена'); } });
    if (m.status !== 'left' && m.id !== me().id) items.push('-', { label: 'Исключить', icon: 'logout', danger: true, action: async () => { if (await confirmDialog({ title: 'Исключить участника?', text: `${m.name} будет переведён(а) в статус «Выбыл».`, okText: 'Исключить', danger: true })) { Store.commit((d) => { const x = d.members.find((y) => y.id === id); x.status = 'left'; x.dues = false; x.role = 'member'; }); toast('Участник исключён'); } } });
    openMenu(anchor, items);
  }
  function acceptMember(id) {
    const req = db().requests.find((r) => r.userId === id && r.type === 'membership' && ['pending', 'review'].includes(r.status));
    if (req) setRequestStatus(req.id, 'approved', 'Принят(а) решением профкома');
    else { Store.commit((d) => { const m = d.members.find((x) => x.id === id); m.status = 'active'; m.joined = iso(); notify(d, id, 'Добро пожаловать в профсоюз!', '#/dashboard', 'check-circle'); }); toast('Участник принят'); }
  }
  function openMember(id) {
    const m = user(id); if (!m) return;
    const reqs = db().requests.filter((r) => r.userId === id).sort((a, b) => new Date(b.created) - new Date(a.created));
    const paid = reqs.filter((r) => r.status === 'paid').reduce((s, r) => s + (r.amount || 0), 0);
    const events = db().events.filter((e) => e.registered.includes(id)).length;
    openDrawer({
      title: `${statusBadge(m.status, MEMBER_STATUS)}${m.role === 'admin' ? '<span class="tag">Профком</span>' : ''}`,
      headExtra: `<button class="icon-btn" data-more aria-label="Действия">${icon('more')}</button>`,
      body: `<div class="row" style="gap:14px">${avatar(m, 'lg')}<div style="min-width:0"><h3 style="font-size:17px">${esc(m.name)}</h3><div class="muted">${esc(m.position)} · ${esc(m.dept)}</div></div></div>
        <div class="grid g-3" style="gap:10px"><div class="card" style="padding:12px"><div class="subtle" style="font-size:12px">Заявок</div><b class="num" style="font-size:18px">${reqs.length}</b></div><div class="card" style="padding:12px"><div class="subtle" style="font-size:12px">Получено</div><b class="num" style="font-size:18px">${compact(paid)} ₸</b></div><div class="card" style="padding:12px"><div class="subtle" style="font-size:12px">Событий</div><b class="num" style="font-size:18px">${events}</b></div></div>
        <dl class="kv"><dt>Телефон</dt><dd><a href="tel:${esc(m.phone.replace(/\s/g, ''))}" class="num">${esc(m.phone)}</a></dd><dt>Email</dt><dd>${esc(m.email || '—')}</dd><dt>Билет</dt><dd class="num">${m.status === 'pending' ? '—' : memberNo(m)}</dd><dt>${m.status === 'pending' ? 'Заявление' : 'В профсоюзе с'}</dt><dd>${fmtDate(m.joined, true)}</dd><dt>Взносы</dt><dd>${m.dues ? `Удерживаются ${db().org.duesPercent}%` : 'Не оформлены'}</dd>${m.birthday ? `<dt>День рождения</dt><dd>${fmtDate(m.birthday + 'T12:00:00').replace(/ \d{4}$/, '')}</dd>` : ''}</dl>
        <div><div class="section-title">Заявки</div><div class="card list">${reqs.slice(0, 6).map((r) => `<div class="list-item clickable" data-req="${r.id}"><span class="ico-box">${icon(reqIcon(r))}</span><div class="grow"><div class="t">${esc(reqTitle(r))}</div><div class="s">${fmtDate(r.created)}${r.amount ? ' · ' + money(r.amount) : ''}</div></div>${statusBadge(r.status)}</div>`).join('') || empty('inbox', 'Заявок нет', '')}</div></div>`,
      foot: m.status === 'pending' ? `<button class="btn btn-danger" data-reject>Отклонить</button><span style="flex:1"></span><button class="btn btn-success" data-accept>${icon('check')}Принять в профсоюз</button>` : `<a class="btn" href="tel:${esc(m.phone.replace(/\s/g, ''))}">${icon('phone')}Позвонить</a><button class="btn" data-edit>${icon('edit')}Редактировать</button>`,
      onMount: (d, close) => {
        d.querySelector('[data-more]').addEventListener('click', (e) => memberMenu(e.currentTarget, id));
        d.querySelectorAll('[data-req]').forEach((el) => el.addEventListener('click', () => { close(); openRequest(el.dataset.req, { backHash: '#/members' }); }));
        d.querySelector('[data-accept]')?.addEventListener('click', () => { acceptMember(id); close(); });
        d.querySelector('[data-reject]')?.addEventListener('click', () => { const req = db().requests.find((r) => r.userId === id && r.type === 'membership' && ['pending', 'review'].includes(r.status)); close(); if (req) openRequest(req.id, { backHash: '#/members' }); });
        d.querySelector('[data-edit]')?.addEventListener('click', () => { close(); editMember(m); });
      },
    });
  }
  function editMember(m) {
    openModal({
      title: m ? 'Редактировать участника' : 'Добавить участника', wide: true,
      body: `<div class="form-grid">
        <div class="field full"><label>ФИО</label><input class="input" name="name" value="${esc(m?.name || '')}" placeholder="Фамилия Имя Отчество"></div>
        <div class="field"><label>Подразделение</label><select class="select" name="dept">${DEPARTMENTS.map((x) => `<option ${m?.dept === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
        <div class="field"><label>Должность</label><input class="input" name="position" value="${esc(m?.position || '')}" list="positions"><datalist id="positions">${Object.values(POSITIONS).flat().map((p) => `<option>${esc(p)}</option>`).join('')}</datalist></div>
        <div class="field"><label>Телефон</label><input class="input" name="phone" value="${esc(m?.phone || '')}" placeholder="+7 7__ ___ __ __"></div>
        <div class="field"><label>Email</label><input class="input" name="email" value="${esc(m?.email || '')}"></div>
        <div class="field"><label>Статус</label><select class="select" name="status">${Object.entries(MEMBER_STATUS).map(([k, v]) => `<option value="${k}" ${(m?.status || 'active') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="field"><label>&nbsp;</label><label class="check" style="height:38px"><input type="checkbox" name="dues" ${m ? (m.dues ? 'checked' : '') : 'checked'}> Удержание взносов оформлено</label></div>
      </div>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>${m ? 'Сохранить' : 'Добавить'}</button>`,
      onMount: (md, close) => md.querySelector('[data-save]').addEventListener('click', () => {
        const v = (n) => md.querySelector(`[name=${n}]`);
        const data = { name: v('name').value.trim(), dept: v('dept').value, position: v('position').value.trim(), phone: v('phone').value.trim(), email: v('email').value.trim(), status: v('status').value, dues: v('dues').checked };
        if (data.name.split(/\s+/).length < 2 || !data.position) { toast('Укажите ФИО и должность', 'alert'); return; }
        Store.commit((d) => { if (m) Object.assign(d.members.find((x) => x.id === m.id), data); else d.members.push({ id: Store.uid('u'), role: 'member', joined: iso(), color: COLORS[d.members.length % COLORS.length], birthday: '', ...data }); });
        close(); toast(m ? 'Данные обновлены' : 'Участник добавлен');
      }),
    });
  }

  /* ================================================================
     Документы
     ================================================================ */
  const docState = { cat: 'Все', q: '' };
  pages.documents = {
    title: 'Документы',
    render() {
      const docs = db().documents; const cats = ['Все', ...new Set(docs.map((d) => d.category))];
      const q = docState.q.toLowerCase();
      const list = docs.filter((d) => (docState.cat === 'Все' || d.category === docState.cat) && (!q || (d.title + d.desc).toLowerCase().includes(q)));
      return `${head('Документы', 'Устав, коллективный договор, правила и шаблоны')}
        <div class="row-between wrap" style="margin-bottom:16px"><div class="chips">${cats.map((c) => `<button class="chip ${docState.cat === c ? 'active' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div><div class="input-icon" style="width:260px;max-width:100%">${icon('search')}<input class="input" data-q placeholder="Поиск документа" value="${esc(docState.q)}"></div></div>
        <div class="grid g-2 docs">${list.map((d) => `<a class="card interactive doc-card" href="#/documents/${d.id}"><span class="doc-icon ${d.category === 'Шаблоны' ? 'docx' : ''}">${d.category === 'Шаблоны' ? 'DOC' : 'PDF'}</span><div style="flex:1;min-width:0"><div class="row-between" style="align-items:flex-start"><h3 style="font-size:15px;line-height:1.35">${esc(d.title)}</h3>${icon('chevron-right', 'subtle')}</div><p class="muted mt-8" style="font-size:13px">${esc(d.desc)}</p><div class="row wrap mt-16" style="gap:8px"><span class="tag">${esc(d.category)}</span><span class="subtle" style="font-size:12.5px">${d.pages} ${plural(d.pages, 'страница', 'страницы', 'страниц')} · ${esc(d.size)} · обновлён ${fmtDate(d.updated, true)}</span></div></div></a>`).join('') || `<div class="card" style="grid-column:1/-1">${empty('file', 'Документы не найдены', 'Попробуйте другой запрос')}</div>`}</div>`;
    },
    mount(root) {
      root.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => { docState.cat = b.dataset.cat; render(); }));
      const qi = root.querySelector('[data-q]');
      qi.addEventListener('input', A.debounce(() => { docState.q = qi.value; render(); const n = $('[data-q]'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 200));
    },
  };
  pages['documents/:id'] = {
    parent: ['documents', 'Документы'],
    title: (ctx) => db().documents.find((d) => d.id === ctx.parts[1])?.title || 'Документ',
    render(ctx) {
      const d = db().documents.find((x) => x.id === ctx.parts[1]);
      if (!d) return `<div class="card mt-24">${empty('file', 'Документ не найден', 'Возможно, он был удалён', '<a class="btn" href="#/documents">К документам</a>')}</div>`;
      return `<div class="page-head"><div><div class="row wrap" style="gap:8px;margin-bottom:10px"><span class="tag">${esc(d.category)}</span><span class="subtle" style="font-size:12.5px">Обновлён ${fmtDate(d.updated, true)}</span></div><h1 style="max-width:760px">${esc(d.title)}</h1><p style="max-width:760px">${esc(d.desc)}</p></div></div>
        <div class="grid g-main">
          <div class="card card-pad">${d.sections.length ? `<div class="section-title">Содержание</div><div class="accordion">${d.sections.map((s, i) => `<details ${i === 0 ? 'open' : ''}><summary>${esc(s.title)}${icon('chevron-down')}</summary><div class="acc-body">${esc(s.body)}</div></details>`).join('')}</div>` : empty('file', 'Это шаблон', 'Скачайте файл или заполните заявку онлайн')}</div>
          <div class="stack">
            <div class="card card-pad stack" style="gap:10px">
              <div class="row" style="gap:12px"><span class="doc-icon ${d.category === 'Шаблоны' ? 'docx' : ''}">${d.category === 'Шаблоны' ? 'DOC' : 'PDF'}</span><div><b>${d.pages} ${plural(d.pages, 'страница', 'страницы', 'страниц')}</b><div class="subtle" style="font-size:12.5px">${esc(d.size)}</div></div></div>
              <button class="btn btn-primary btn-block" data-dl>${icon('download')}Скачать</button>
              ${d.id === 'd1' || d.id === 'd6' ? `<a class="btn btn-block" href="#/requests/new?type=aid">${icon('heart')}Подать заявку на матпомощь</a>` : ''}
            </div>
            <div class="callout">${icon('info')}<div><div class="t">Есть вопросы по документу?</div><p>Председатель профкома разъяснит любой пункт.</p><button class="btn btn-sm mt-8" data-act="contact">${icon('phone', 'i-sm')}Связаться</button></div></div>
          </div>
        </div>`;
    },
    mount(root, ctx) {
      const d = db().documents.find((x) => x.id === ctx.parts[1]);
      root.querySelector('[data-dl]')?.addEventListener('click', () => { downloadDoc(d.title, d.title.toUpperCase(), [d.desc, ...d.sections.map((s) => `${s.title}. ${s.body}`)], { to: esc(db().org.short), from: '' }); toast('Документ скачан', 'download'); });
    },
  };

  /* ================================================================
     Предложения
     ================================================================ */
  const prState = { sort: 'top' };
  const PR_STATUS = { new: 'Новое', review: 'Рассматривается', done: 'Реализовано' };
  pages.proposals = {
    title: 'Предложения',
    render() {
      const u = me(); const admin = isAdmin();
      const list = db().proposals.slice().sort((a, b) => prState.sort === 'top' ? b.votes.length - a.votes.length : new Date(b.date) - new Date(a.date));
      return `${head('Предложения', 'Идеи по улучшению работы коллектива. Голосуйте за важное — профком видит рейтинг.')}
        <div class="grid g-main">
          <div class="stack">
            <div class="row-between"><div class="segmented"><button class="${prState.sort === 'top' ? 'active' : ''}" data-sort="top">Популярные</button><button class="${prState.sort === 'new' ? 'active' : ''}" data-sort="new">Новые</button></div><span class="subtle" style="font-size:13px">${list.length} ${plural(list.length, 'предложение', 'предложения', 'предложений')}</span></div>
            ${list.map((p) => { const au = p.anon ? null : user(p.userId); const voted = p.votes.includes(u.id); return `<article class="card card-pad row" style="align-items:flex-start;gap:16px">
              <button class="vote ${voted ? 'voted' : ''}" data-vote="${p.id}" aria-label="Поддержать">${icon('arrow-up', 'i-sm')}<span>${p.votes.length}</span></button>
              <div style="flex:1;min-width:0"><div class="row-between wrap" style="gap:8px"><span class="row subtle" style="gap:8px;font-size:12.5px">${au ? avatar(au, 'sm') + esc(shortName(au.name)) : `<span class="avatar sm" style="background:var(--text-3)">${icon('user', 'i-sm')}</span>Анонимно`} · ${relTime(p.date)}</span><span class="row" style="gap:6px">${statusBadge(p.status, PR_STATUS)}${admin ? `<button class="btn btn-sm btn-ghost" data-reply="${p.id}">${icon('message', 'i-sm')}Ответить</button>` : ''}</span></div>
              <p style="margin-top:8px">${esc(p.text)}</p>${p.reply ? `<div class="reply"><b>Профком:</b> ${esc(p.reply)}</div>` : ''}</div>
            </article>`; }).join('')}
          </div>
          <div>
            <div class="card card-pad stack" id="composer" style="position:sticky;top:76px;gap:14px">
              <div><h3 style="font-size:15px">Новое предложение</h3><p class="subtle" style="font-size:12.5px;margin-top:2px">Всё, что сделает работу лучше</p></div>
              <textarea class="textarea" data-text maxlength="1500" placeholder="Например: организовать зону отдыха в учительской…" style="min-height:120px"></textarea>
              <div class="row-between"><label class="row" style="gap:8px;font-size:13px;cursor:pointer"><span class="switch"><input type="checkbox" data-anon><span></span></span>Анонимно</label><span class="subtle num" style="font-size:12px" data-count>0 / 1500</span></div>
              <button class="btn btn-primary btn-block" data-send>${icon('send')}Отправить</button>
            </div>
          </div>
        </div>`;
    },
    mount(root, ctx) {
      root.querySelectorAll('[data-sort]').forEach((b) => b.addEventListener('click', () => { prState.sort = b.dataset.sort; render(); }));
      root.querySelectorAll('[data-vote]').forEach((b) => b.addEventListener('click', () => { const id = me().id; Store.commit((d) => { const p = d.proposals.find((x) => x.id === b.dataset.vote); p.votes = p.votes.includes(id) ? p.votes.filter((x) => x !== id) : p.votes.concat(id); }); }));
      root.querySelectorAll('[data-reply]').forEach((b) => b.addEventListener('click', () => replyProposal(b.dataset.reply)));
      const ta = root.querySelector('[data-text]'); const cnt = root.querySelector('[data-count]');
      ta.addEventListener('input', () => { cnt.textContent = `${ta.value.length} / 1500`; });
      root.querySelector('[data-send]').addEventListener('click', () => {
        const text = ta.value.trim(); if (text.length < 10) { toast('Опишите предложение подробнее', 'alert'); ta.focus(); return; }
        const anon = root.querySelector('[data-anon]').checked;
        Store.commit((d) => { d.proposals.push({ id: Store.uid('p'), userId: anon ? null : me().id, anon, text, date: iso(), votes: [me().id], status: 'new', reply: '' }); notify(d, 'admins', 'Новое предложение от участника', '#/proposals', 'lightbulb'); });
        prState.sort = 'new'; toast('Спасибо! Предложение отправлено');
      });
      if (ctx.query.compose) { setHashSilently('#/proposals'); setTimeout(() => { ta.focus(); root.querySelector('#composer').scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 80); }
    },
  };
  function replyProposal(id) {
    const p = db().proposals.find((x) => x.id === id);
    openModal({
      title: 'Ответ на предложение', desc: p.text.length > 120 ? p.text.slice(0, 120) + '…' : p.text,
      body: `<div class="field"><label>Статус</label><div class="segmented" data-st>${Object.entries(PR_STATUS).map(([k, v]) => `<button type="button" class="${p.status === k ? 'active' : ''}" data-v="${k}">${v}</button>`).join('')}</div></div><div class="field"><label>Ответ профкома</label><textarea class="textarea" name="reply" placeholder="Ответ увидят все участники">${esc(p.reply)}</textarea></div>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>Сохранить</button>`,
      onMount: (m, close) => {
        let st = p.status;
        m.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => { st = b.dataset.v; m.querySelectorAll('[data-v]').forEach((x) => x.classList.toggle('active', x === b)); }));
        m.querySelector('[data-save]').addEventListener('click', () => {
          const reply = m.querySelector('[name=reply]').value.trim();
          Store.commit((d) => { const pp = d.proposals.find((x) => x.id === id); pp.status = st; pp.reply = reply; if (pp.userId) notify(d, pp.userId, 'Профком ответил на ваше предложение', '#/proposals', 'message'); });
          close(); toast('Ответ опубликован');
        });
      },
    });
  }

  /* ================================================================
     Аналитика (админ)
     ================================================================ */
  const anState = { months: 12 };
  pages.analytics = {
    title: 'Аналитика', admin: true,
    render() {
      const d = db(); const n = anState.months; const keys = lastMonths(n);
      const aid = d.requests.filter((r) => r.type === 'aid' && monthKey(r.created) >= keys[0]);
      const decided = aid.filter((r) => ['approved', 'paid', 'rejected'].includes(r.status));
      const approval = decided.length ? Math.round((decided.filter((r) => r.status !== 'rejected').length / decided.length) * 100) : 0;
      const paid = aid.filter((r) => r.status === 'paid');
      const paidSum = paid.reduce((s, r) => s + r.amount, 0);
      const avgDays = (() => { const xs = decided.map((r) => { const h = r.history.find((x) => ['approved', 'rejected'].includes(x.status)); return h ? (new Date(h.date) - new Date(r.created)) / 864e5 : null; }).filter((x) => x !== null); return xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length) : 0; })();
      const byMonth = (pred) => keys.map((k) => aid.filter((r) => monthKey(r.created) === k && pred(r)).length);
      const byType = AID_TYPES.map((t) => ({ t, sum: paid.filter((r) => r.aidType === t.id).reduce((s, r) => s + r.amount, 0), cnt: paid.filter((r) => r.aidType === t.id).length })).sort((a, b) => b.sum - a.sum);
      const maxType = Math.max(...byType.map((x) => x.sum), 1);
      const active = d.members.filter((m) => m.status === 'active');
      const byDept = DEPARTMENTS.map((dp) => ({ dp, n: active.filter((m) => m.dept === dp).length })).sort((a, b) => b.n - a.n);
      const paidByMonth = keys.map((k) => paid.filter((r) => monthKey(r.updated) === k).reduce((s, r) => s + r.amount, 0));
      return `${head('Аналитика', 'Ключевые показатели работы профсоюзной организации', `<div class="segmented">${[6, 12].map((m) => `<button class="${n === m ? 'active' : ''}" data-m="${m}">${m} мес.</button>`).join('')}</div>`)}
        <div class="grid g-4">
          <div class="card stat"><div class="stat-label"><span class="stat-icon">${icon('wallet')}</span>Выплачено</div><div class="stat-value">${money(paidSum)}</div><div class="stat-foot">${paid.length} ${plural(paid.length, 'выплата', 'выплаты', 'выплат')}</div></div>
          <div class="card stat"><div class="stat-label"><span class="stat-icon" style="background:var(--blue-soft);color:var(--blue)">${icon('trend')}</span>Средняя выплата</div><div class="stat-value">${money(paid.length ? paidSum / paid.length : 0)}</div><div class="stat-foot">по матпомощи</div></div>
          <div class="card stat"><div class="stat-label"><span class="stat-icon" style="background:var(--green-soft);color:var(--green)">${icon('check-circle')}</span>Одобряемость</div><div class="stat-value">${approval}%</div><div class="progress"><span style="width:${approval}%;background:var(--green)"></span></div></div>
          <div class="card stat"><div class="stat-label"><span class="stat-icon" style="background:var(--amber-soft);color:var(--amber)">${icon('clock')}</span>Срок решения</div><div class="stat-value">${avgDays.toFixed(1).replace('.', ',')} дн.</div><div class="stat-foot">норматив — 10 рабочих дней</div></div>
        </div>
        <div class="grid g-wide mt-16">
          <div class="card"><div class="card-head"><h3>Заявки на матпомощь по месяцам</h3><div class="legend"><span><i style="background:var(--chart-1)"></i>Одобрено</span><span><i style="background:var(--chart-3)"></i>В работе</span><span><i style="background:var(--chart-4)"></i>Отклонено</span></div></div><div class="card-body">${chart({ type: 'stack', labels: keys.map(monthLabel), series: [{ label: 'Одобрено', values: byMonth((r) => ['approved', 'paid'].includes(r.status)), color: 'var(--chart-1)' }, { label: 'В работе', values: byMonth((r) => ['pending', 'review'].includes(r.status)), color: 'var(--chart-3)' }, { label: 'Отклонено', values: byMonth((r) => r.status === 'rejected'), color: 'var(--chart-4)' }], height: 240, format: (v) => Math.round(v) })}</div></div>
          <div class="card"><div class="card-head"><h3>Выплаты по видам помощи</h3></div><div class="card-body"><div class="hbar">${byType.map((x, i) => `<div class="hbar-row"><div class="row-between"><span>${esc(x.t.label)}</span><span class="num subtle">${money(x.sum)}</span></div><div class="progress" style="height:8px"><span style="width:${(x.sum / maxType) * 100}%;background:var(--chart-${(i % 5) + 1})"></span></div></div>`).join('')}</div></div></div>
        </div>
        <div class="grid g-2 charts mt-16">
          <div class="card"><div class="card-head"><h3>Объём выплат, ₸</h3></div><div class="card-body">${chart({ type: 'line', labels: keys.map(monthLabel), series: [{ label: 'Выплаты', values: paidByMonth, color: 'var(--chart-2)' }], height: 220, tipFormat: money })}</div></div>
          <div class="card"><div class="card-head"><h3>Участники по подразделениям</h3></div><div class="card-body">${chart({ type: 'bar', labels: byDept.map((x) => DEPT_SHORT[x.dp] || x.dp), series: [{ label: 'Участников', values: byDept.map((x) => x.n), color: 'var(--chart-1)' }], height: 220, format: (v) => Math.round(v) })}</div></div>
        </div>`;
    },
    mount(root) { root.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => { anState.months = +b.dataset.m; render(); })); },
  };

  /* ================================================================
     Профиль
     ================================================================ */
  pages.profile = {
    title: 'Мой профиль', stable: true,
    render() {
      const u = me(); const d = db();
      const reqs = d.requests.filter((r) => r.userId === u.id);
      return `${head('Профиль', 'Личные данные, членство и настройки')}
        <div class="grid g-main">
          <div class="stack">
            <div class="card profile-head">${avatar(u, 'xl')}<div style="flex:1;min-width:0"><h2 style="font-size:20px">${esc(u.name)}</h2><div class="muted">${esc(u.position)} · ${esc(u.dept)}</div><div class="row wrap mt-8" style="gap:6px">${statusBadge(u.status, MEMBER_STATUS)}${u.role === 'admin' ? '<span class="tag">Профком</span>' : ''}</div></div></div>
            <div class="card">
              <div class="card-head"><h3>Личные данные</h3></div>
              <div class="card-body"><form class="form-grid" data-form>
                <div class="field"><label>Телефон</label><input class="input" name="phone" value="${esc(u.phone)}"></div>
                <div class="field"><label>Email</label><input class="input" name="email" value="${esc(u.email)}"></div>
                <div class="field"><label>Подразделение</label><select class="select" name="dept">${DEPARTMENTS.map((x) => `<option ${u.dept === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
                <div class="field"><label>Должность</label><input class="input" name="position" value="${esc(u.position)}"></div>
                <div class="full row" style="justify-content:flex-end"><button class="btn btn-primary" type="submit">Сохранить</button></div>
              </form></div>
            </div>
            <div class="card">
              <div class="card-head"><h3>Настройки</h3></div>
              <div class="list mt-8">
                <div class="list-item"><span class="ico-box">${icon('moon')}</span><div class="grow"><div class="t">Тёмная тема</div><div class="s">Интерфейс в тёмных тонах</div></div><label class="switch"><input type="checkbox" data-theme-sw ${document.documentElement.dataset.theme === 'dark' ? 'checked' : ''}><span></span></label></div>
                <div class="list-item"><span class="ico-box">${icon('bell')}</span><div class="grow"><div class="t">Уведомления о заявках</div><div class="s">Статусы и комментарии профкома</div></div><label class="switch"><input type="checkbox" checked><span></span></label></div>
                <div class="list-item"><span class="ico-box">${icon('megaphone')}</span><div class="grow"><div class="t">Объявления и события</div><div class="s">Новости организации</div></div><label class="switch"><input type="checkbox" checked><span></span></label></div>
              </div>
            </div>
          </div>
          <div class="stack">
            <div class="card card-pad" style="background:linear-gradient(135deg,#123F36,#1D6F5F 55%,#3A4F8F);color:#fff;border:0;position:relative;overflow:hidden">
              <div class="row-between"><span style="opacity:.75;font-size:12px;text-transform:uppercase;letter-spacing:.08em">Профсоюзный билет</span>${icon('logo')}</div>
              <div class="num" style="font-size:22px;font-weight:650;letter-spacing:.04em;margin:26px 0 18px">${u.status === 'pending' ? '— — —' : memberNo(u)}</div>
              <div class="row-between" style="font-size:12.5px"><div><div style="opacity:.65">Владелец</div><b>${esc(shortName(u.name))}</b></div><div style="text-align:right"><div style="opacity:.65">С</div><b>${u.status === 'pending' ? '—' : new Date(u.joined).toLocaleDateString('ru-RU')}</b></div></div>
            </div>
            <div class="card card-pad stack" style="gap:10px">
              <b>Мои документы</b>
              <button class="btn btn-block" style="justify-content:flex-start" data-doc="membership">${icon('file')}Заявление о вступлении</button>
              <button class="btn btn-block" style="justify-content:flex-start" data-doc="dues">${icon('percent')}Заявление на удержание взносов</button>
              <div class="subtle" style="font-size:12.5px">Всего заявок: ${reqs.length}</div>
            </div>
            <div class="card card-pad stack" style="gap:10px"><b>Демо-данные</b><p class="subtle" style="font-size:12.5px">Вернуть платформу к исходному состоянию — все изменения в этом браузере будут удалены.</p><button class="btn btn-danger btn-block" data-reset>${icon('refresh')}Сбросить демо</button></div>
          </div>
        </div>`;
    },
    mount(root) {
      root.querySelector('[data-form]').addEventListener('submit', (e) => {
        e.preventDefault(); const f = new FormData(e.target);
        Store.commit((d) => Object.assign(d.members.find((m) => m.id === me().id), { phone: f.get('phone').trim(), email: f.get('email').trim(), dept: f.get('dept'), position: f.get('position').trim() }));
        toast('Профиль сохранён');
      });
      root.querySelector('[data-theme-sw]').addEventListener('change', () => A.toggleTheme());
      root.querySelectorAll('[data-doc]').forEach((b) => b.addEventListener('click', () => requestDoc({ type: b.dataset.doc, userId: me().id, reason: '' })));
      root.querySelector('[data-reset]').addEventListener('click', async () => { if (await confirmDialog({ title: 'Сбросить демо-данные?', text: 'Все созданные заявки, объявления и изменения будут удалены.', okText: 'Сбросить', danger: true })) { const uid = me().id; Store.reset(); if (!user(uid)) Store.setSession({ userId: 'u_member' }); render(); toast('Данные восстановлены'); } });
    },
  };

  /* ================================================================
     Организация (админ)
     ================================================================ */
  pages.settings = {
    title: 'Организация', admin: true, stable: true,
    render() {
      const o = db().org; const admins = db().members.filter((m) => m.role === 'admin' && m.status === 'active');
      return `${head('Организация', 'Реквизиты, контакты и профсоюзный комитет')}
        <div class="grid g-main">
          <div class="card"><div class="card-head"><h3>Основные данные</h3></div><div class="card-body"><form class="form-grid" data-form>
            <div class="field full"><label>Краткое название</label><input class="input" name="short" value="${esc(o.short)}"></div>
            <div class="field full"><label>Учреждение</label><input class="input" name="school" value="${esc(o.school)}"></div>
            <div class="field full"><label>Вышестоящая организация</label><input class="input" name="parent" value="${esc(o.parent)}"></div>
            <div class="field"><label>Председатель</label><input class="input" name="chair" value="${esc(o.chair.name)}"></div>
            <div class="field"><label>Телефон председателя</label><input class="input" name="phone" value="${esc(o.chair.phone)}"></div>
            <div class="field"><label>Членский взнос, %</label><input class="input" type="number" step="0.1" min="0" name="dues" value="${o.duesPercent}"></div>
            <div class="field"><label>Девиз</label><input class="input" name="motto" value="${esc(o.motto)}"></div>
            <div class="full row" style="justify-content:flex-end"><button class="btn btn-primary" type="submit">Сохранить изменения</button></div>
          </form></div></div>
          <div class="stack">
            <div class="card"><div class="card-head"><h3>Профсоюзный комитет</h3><a class="link" href="#/members">Управлять ${icon('chevron-right', 'i-sm')}</a></div><div class="list mt-8">${admins.map((m) => `<div class="list-item">${avatar(m, 'sm')}<div class="grow"><div class="t">${esc(shortName(m.name))}</div><div class="s">${esc(m.position)}</div></div></div>`).join('')}</div></div>
            <div class="card card-pad stack" style="gap:10px"><b>Данные</b><p class="subtle" style="font-size:12.5px">Резервная копия всей базы в формате JSON — для переноса на сервер.</p><button class="btn btn-block" data-backup>${icon('download')}Скачать резервную копию</button></div>
          </div>
        </div>`;
    },
    mount(root) {
      root.querySelector('[data-form]').addEventListener('submit', (e) => {
        e.preventDefault(); const f = new FormData(e.target);
        Store.commit((d) => { Object.assign(d.org, { short: f.get('short').trim(), school: f.get('school').trim(), parent: f.get('parent').trim(), motto: f.get('motto').trim(), duesPercent: +f.get('dues') || 1 }); d.org.chair.name = f.get('chair').trim(); d.org.chair.phone = f.get('phone').trim(); });
        render(); toast('Данные организации обновлены');
      });
      root.querySelector('[data-backup]').addEventListener('click', () => { downloadText(`kasipodak-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(db(), null, 2), 'application/json'); toast('Резервная копия скачана', 'download'); });
    },
  };
})();
