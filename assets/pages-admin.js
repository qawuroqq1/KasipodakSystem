/* ==========================================================================
   KasipodakSystem — дни рождения, управление: члены профсоюза, структура,
   финансы, аналитика, администраторы, журнал; шаблоны документов Профкома
   ========================================================================== */
(function () {
  'use strict';
  const A = window.App;
  const { icon, esc, money, compact, plural, $, $$, MEMBER_STATUS, statusBadge, category, ref, MONTHS_NOM, MONTHS_FULL, dateRu, errMsg, me, can, fullName, avatar, toast,
    openModal, openDrawer, confirmDialog, openMenu, chart, downloadWord, downloadText, csvCell, go, refresh, setHashSilently, pages } = A;
  const { head, empty, showErrors, busy, combo, positionCombo, territoryPicker, scopeBody } = A.ui;
  const ddmm = (d, m) => `${d} ${MONTHS_FULL[m - 1]}`;
  const ORG_CACHE = { list: null };
  // кэш списка организаций — отдельно для каждого пользователя (смена аккаунта в той же вкладке)
  /** Районы зоны Горкома — по справочнику территорий (а не по тем, где уже есть ППО): так видны и новые районы, например Сарайшык. */
  async function zoneDistricts(orgs) {
    const uid = me() && me().id; if (ORG_CACHE.dUid === uid && ORG_CACHE.districts) return ORG_CACHE.districts;
    const terr = me().roles.find((r) => r.scope_type === 'territory' && r.code !== 'city_accountant');
    let list;
    if (terr) { try { list = (await API.get('/ref/territories', { parent_id: terr.scope_id })).items.map((t) => [t.id, t.name]); } catch (e) { list = null; } }
    if (!list) list = [...new Map(orgs.map((o) => [o.territory_id, o.territory_name])).entries()];
    list.sort((a, b) => String(a[1]).localeCompare(String(b[1]), 'ru'));
    ORG_CACHE.districts = list; ORG_CACHE.dUid = uid; return list;
  }
  async function zoneOrgs() { const uid = me() && me().id; if (!ORG_CACHE.list || ORG_CACHE.uid !== uid) { ORG_CACHE.list = (await API.get('/organizations')).items; ORG_CACHE.uid = uid; } return ORG_CACHE.list; }
  const orgOptions = (list, sel) => list.map((o) => `<option value="${o.id}" ${+sel === o.id ? 'selected' : ''}>${esc(o.short_name || o.name)}</option>`).join('');
  const KIND = { oblast: 'Область', city_republican: 'Город республиканского значения', city_regional: 'Город', city_district: 'Город районного значения', district: 'Район', branches: 'Филиалы ЦК', branch: 'Филиал', central_ppo: 'Профкомы ЦК' };
  /** Коды регионов — как в номерах профбилетов (поправки 14.12); по ним упорядочен перечень Обкомов, «Филиалы» — в конце. */
  const REGION_CODE = { 'Астана': '01', 'Алматы': '02', 'Шымкент': '03', 'Абайская область': '04', 'Акмолинская область': '05', 'Актюбинская область': '06', 'Алматинская область': '07', 'Атырауская область': '08', 'Западно-Казахстанская область': '09', 'Жамбылская область': '10',
    'Жетысуская область': '11', 'Карагандинская область': '12', 'Костанайская область': '13', 'Кызылординская область': '14', 'Мангистауская область': '15', 'Павлодарская область': '16', 'Северо-Казахстанская область': '17', 'Туркестанская область': '18', 'Улытауская область': '19', 'Восточно-Казахстанская область': '20' };
  const regionOrder = (t) => (t.kind === 'branches' ? 900 : t.kind === 'central_ppo' ? 950 : REGION_CODE[t.name] ? +REGION_CODE[t.name] : 500);

  /* ================================================================
     Дни рождения
     ================================================================ */
  const bdState = { month: new Date().getMonth() + 1, q: '', org: '', view: 'calendar' };
  pages.birthdays = {
    title: 'Дни рождения', perm: 'birthdays.view',
    async load() {
      const [r, orgs] = await Promise.all([API.get('/birthdays', { month: bdState.month, q: bdState.q, organization_id: bdState.org }), can('members.view') ? zoneOrgs() : null]);
      return { ...r, orgs };
    },
    render(ctx, d) {
      const m = bdState.month; const year = new Date().getFullYear();
      const first = new Date(year, m - 1, 1); const days = new Date(year, m, 0).getDate(); const shift = (first.getDay() + 6) % 7;
      const byDay = {}; d.items.forEach((x) => { (byDay[x.day] = byDay[x.day] || []).push(x); });
      const today = new Date(); const isCur = today.getMonth() + 1 === m;
      const scope = can('members.view') ? (me().roles.some((r) => r.scope_type === 'global') ? 'всей республики' : me().roles.some((r) => r.code === 'city_admin') ? 'вашего города' : 'вашей организации') : 'вашей организации';
      return `${head('Дни рождения', `Именинники ${scope}. Данные берутся из профилей членов Профсоюза, год рождения не показывается.`)}
      <div class="grid g-main"><div class="stack">
        <div class="card"><div class="toolbar" style="gap:10px">
          <div class="row" style="gap:4px"><button class="icon-btn" data-m="-1" aria-label="Предыдущий месяц">${icon('chevron-left')}</button><b class="month-title">${MONTHS_NOM[m - 1]}</b><button class="icon-btn" data-m="1" aria-label="Следующий месяц">${icon('chevron-right')}</button>${!isCur ? `<button class="btn btn-sm btn-ghost" data-today>Текущий месяц</button>` : ''}</div>
          <span style="flex:1"></span>
          ${d.orgs && d.orgs.length > 1 ? `<select class="select" data-org data-search><option value="">Все организации</option>${orgOptions(d.orgs, bdState.org)}</select>` : ''}
          <div class="input-icon">${icon('search')}<input class="input" data-q placeholder="Поиск по имени" value="${esc(bdState.q)}"></div>
          <div class="segmented"><button class="${bdState.view === 'calendar' ? 'active' : ''}" data-view="calendar">${icon('calendar', 'i-sm')}</button><button class="${bdState.view === 'list' ? 'active' : ''}" data-view="list">${icon('menu', 'i-sm')}</button></div>
        </div>
        <div class="month-strip">${MONTHS_NOM.map((n, i) => `<button class="${i + 1 === m ? 'active' : ''}" data-month="${i + 1}">${n.slice(0, 3)}</button>`).join('')}</div>
        ${bdState.view === 'calendar' ? `<div class="cal"><div class="cal-head">${['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((x) => `<span>${x}</span>`).join('')}</div><div class="cal-grid">${'<span class="cal-cell blank"></span>'.repeat(shift)}${Array.from({ length: days }, (_, i) => { const day = i + 1; const ppl = byDay[day] || []; return `<div class="cal-cell ${ppl.length ? 'has' : ''} ${isCur && today.getDate() === day ? 'today' : ''}" ${ppl.length ? `data-day="${day}"` : ''}><span class="cal-d">${day}</span>${ppl.length ? `<div class="avatar-stack">${ppl.slice(0, 3).map((p) => avatar({ id: p.id, full_name: p.full_name }, 'sm')).join('')}${ppl.length > 3 ? `<span class="avatar sm" style="background:var(--gray-soft);color:var(--text-2)">+${ppl.length - 3}</span>` : ''}</div>` : ''}</div>`; }).join('')}</div></div>` : ''}
        </div>
        <div class="card"><div class="card-head"><h3>${MONTHS_NOM[m - 1]}: ${d.items.length} ${plural(d.items.length, 'именинник', 'именинника', 'именинников')}</h3></div>
          <div class="list mt-8">${d.items.map((p) => `<div class="list-item" id="bd-${p.day}">${avatar({ id: p.id, full_name: p.full_name })}<div class="grow"><div class="t">${esc(p.full_name)}</div><div class="s">${esc(p.organization)}</div></div><div style="text-align:right"><b class="num">${ddmm(p.day, p.month)}</b><div class="subtle" style="font-size:12px">${p.days_until === 0 ? '🎉 сегодня' : p.days_until <= 30 ? 'через ' + p.days_until + ' ' + plural(p.days_until, 'день', 'дня', 'дней') : ''}</div></div></div>`).join('') || empty('cake', 'В этом месяце именинников нет', 'Выберите другой месяц')}</div></div>
      </div>
      <div class="stack"><div class="card"><div class="card-head"><h3>Ближайшие 30 дней</h3></div><div class="list mt-8">${d.upcoming.map((p) => `<div class="list-item">${avatar({ id: p.id, full_name: p.full_name }, 'sm')}<div class="grow"><div class="t">${esc(p.full_name)}</div><div class="s">${ddmm(p.day, p.month)} · ${esc(p.organization)}</div></div><span class="tag ${p.days_until === 0 ? 'tag-hot' : ''}">${p.days_until === 0 ? 'сегодня' : p.days_until === 1 ? 'завтра' : p.days_until + ' дн.'}</span></div>`).join('') || empty('cake', 'Ближайших дней рождения нет', '')}</div></div>
        <div class="callout">${icon('shield')}<div><div class="t">Конфиденциальность</div><p>Вы видите только тех, к кому у вас есть доступ по роли. Год рождения и контакты не отображаются.</p></div></div></div></div>`;
    },
    mount(root) {
      $$('[data-m]', root).forEach((b) => b.addEventListener('click', () => { bdState.month = ((bdState.month - 1 + +b.dataset.m + 12) % 12) + 1; refresh(); }));
      $$('[data-month]', root).forEach((b) => b.addEventListener('click', () => { bdState.month = +b.dataset.month; refresh(); }));
      $('[data-today]', root)?.addEventListener('click', () => { bdState.month = new Date().getMonth() + 1; refresh(); });
      $$('[data-view]', root).forEach((b) => b.addEventListener('click', () => { bdState.view = b.dataset.view; refresh(); }));
      $('[data-org]', root)?.addEventListener('change', (e) => { bdState.org = e.target.value; refresh(); });
      const qi = $('[data-q]', root); qi.addEventListener('input', A.debounce(() => { bdState.q = qi.value; refresh().then(() => { const n = $('[data-q]'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }); }, 300));
      $$('[data-day]', root).forEach((c) => c.addEventListener('click', () => { const el = $('#bd-' + c.dataset.day); el && el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el && el.classList.add('flash'); }));
    },
  };

  /* ================================================================
     Члены профсоюза
     ================================================================ */
  const mbState = { status: '', q: '', org: '', cat: '', page: 1, sort: 'name', dir: 'asc' };
  pages.members = {
    title: 'Члены профсоюза', perm: 'members.view',
    async load(ctx) {
      if (ctx.query.status !== undefined) mbState.status = ctx.query.status;
      if (ctx.query.organization_id) mbState.org = ctx.query.organization_id;
      const [list, orgs] = await Promise.all([API.get('/members', { status: mbState.status, q: mbState.q, organization_id: mbState.org, category_id: mbState.cat, page: mbState.page, per_page: 25, sort: mbState.sort, dir: mbState.dir }), zoneOrgs()]);
      return { ...list, orgs };
    },
    render(ctx, d) {
      const c = d.counts; const total = Object.values(c).reduce((a, b) => a + b, 0); const pages_ = Math.max(1, Math.ceil(d.total / d.per_page));
      const one = d.orgs.length <= 1; // председатель ППО: только своя организация
      const th = (k, l, cls = '') => `<th class="sortable ${mbState.sort === k ? 'sorted' : ''} ${cls}" data-sort="${k}">${l}<span class="sort">${icon(mbState.sort === k && mbState.dir === 'desc' ? 'arrow-down' : 'arrow-up', 'i-sm')}</span></th>`;
      return `${head('Члены профсоюза', 'Реестр в пределах вашей зоны доступа', `${can('members.import') ? `<button class="btn" data-import>${icon('upload')}Загрузить из Excel</button>` : ''}<button class="btn" data-export>${icon('download')}Экспорт в PDF</button>${can('members.manage') ? `<button class="btn btn-primary" data-add>${icon('user-plus')}Добавить</button>` : ''}`)}
      <div class="grid g-4" style="margin-bottom:16px">
        <div class="card stat"><div class="stat-label">Всего в реестре</div><div class="stat-value">${total}</div></div>
        <div class="card stat"><div class="stat-label">Действующие</div><div class="stat-value">${c.active || 0}</div></div>
        <div class="card stat"><div class="stat-label">Ждут вступления</div><div class="stat-value" style="color:${c.pending ? 'var(--amber)' : ''}">${c.pending || 0}</div></div>
        <div class="card stat"><div class="stat-label">Выбывшие</div><div class="stat-value">${c.left || 0}</div></div>
      </div>
      <div class="card"><div class="toolbar">
        <div class="segmented">${[['', 'Все'], ['active', 'Действующие'], ['pending', 'Ожидают'], ['left', 'Выбывшие']].map(([k, l]) => `<button class="${mbState.status === k ? 'active' : ''}" data-st="${k}">${l}${k && c[k] ? ` <span class="cnt">${c[k]}</span>` : ''}</button>`).join('')}</div>
        <span style="flex:1"></span>
        ${d.orgs.length > 1 ? `<select class="select" data-org data-search><option value="">Все организации</option>${orgOptions(d.orgs, mbState.org)}</select>` : ''}
        <select class="select" data-cat><option value="">Персонал по реестру: все</option>${ref().position_categories.map((x) => `<option value="${x.id}" ${+mbState.cat === x.id ? 'selected' : ''}>${esc(x.name_ru)}</option>`).join('')}</select>
        <div class="input-icon">${icon('search')}<input class="input" data-q placeholder="ФИО, телефон, email, № билета" value="${esc(mbState.q)}"></div>
      </div>
      <div class="table-wrap"><table class="table"><thead><tr>${th('name', 'Член профсоюза')}<th class="hide-m">Должность</th>${one ? '' : th('org', 'Организация', 'hide-m')}<th>Статус</th><th class="hide-m">Пол</th>${th('birth', 'Дата рождения', 'hide-m')}<th class="hide-m">Профбилет</th><th></th></tr></thead><tbody>
      ${d.items.map((m) => `<tr class="clickable" data-row="${m.id}"><td><div class="cell-user">${avatar(m)}<div style="min-width:0"><div class="t">${esc(m.full_name)}${m.is_blocked ? ' <span class="tag tag-hot">заблокирован</span>' : ''}</div><div class="s">${esc(m.phone || '')}</div></div></div></td>
        <td class="hide-m"><div>${esc(m.position || '—')}</div><div class="subtle" style="font-size:12px">${esc(m.registry_category || '')}</div></td>${one ? '' : `<td class="hide-m">${esc(m.organization || '—')}</td>`}
        <td>${statusBadge(m.member_status, MEMBER_STATUS)}</td><td class="hide-m" title="${m.gender === 'm' ? 'Мужской' : m.gender === 'f' ? 'Женский' : 'Пол не указан'}">${A.GENDER[m.gender] || '—'}</td><td class="hide-m num">${dateRu(m.birth_date)}</td><td class="hide-m num subtle">${esc(m.ticket_number || '—')}</td><td style="text-align:right">${icon('chevron-right', 'subtle')}</td></tr>`).join('') || `<tr><td colspan="8">${empty('users', 'Никого не нашли', 'Измените фильтры или запрос')}</td></tr>`}
      </tbody></table></div>
      <div class="pager"><span class="num">${d.total ? `${(d.page - 1) * d.per_page + 1}–${Math.min(d.total, d.page * d.per_page)} из ${d.total}` : '0 записей'}</span><div class="row" style="gap:6px"><button class="btn btn-sm" data-page="-1" ${d.page <= 1 ? 'disabled' : ''}>${icon('chevron-left', 'i-sm')}</button><span class="num subtle">${d.page} / ${pages_}</span><button class="btn btn-sm" data-page="1" ${d.page >= pages_ ? 'disabled' : ''}>${icon('chevron-right', 'i-sm')}</button></div></div></div>`;
    },
    mount(root, ctx, d) {
      if (ctx.query.status !== undefined || ctx.query.organization_id || ctx.query.open) setHashSilently('#/members');
      $$('[data-st]', root).forEach((b) => b.addEventListener('click', () => { mbState.status = b.dataset.st; mbState.page = 1; refresh(); }));
      $('[data-org]', root)?.addEventListener('change', (e) => { mbState.org = e.target.value; mbState.page = 1; refresh(); });
      $('[data-cat]', root).addEventListener('change', (e) => { mbState.cat = e.target.value; mbState.page = 1; refresh(); });
      const qi = $('[data-q]', root); qi.addEventListener('input', A.debounce(() => { mbState.q = qi.value; mbState.page = 1; refresh().then(() => { const n = $('[data-q]'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }); }, 300));
      $$('[data-sort]', root).forEach((th) => th.addEventListener('click', () => { const k = th.dataset.sort; mbState.dir = mbState.sort === k && mbState.dir === 'asc' ? 'desc' : 'asc'; mbState.sort = k; refresh(); }));
      $$('[data-page]', root).forEach((b) => b.addEventListener('click', () => { mbState.page += +b.dataset.page; refresh(); }));
      $$('[data-row]', root).forEach((tr) => tr.addEventListener('click', () => openMember(+tr.dataset.row)));
      $('[data-add]', root)?.addEventListener('click', () => memberForm(null, d.orgs));
      $('[data-import]', root)?.addEventListener('click', () => importMembersExcel(d.orgs));
      $('[data-export]', root).addEventListener('click', async () => {
        const all = []; let page = 1;
        try { for (;;) { const r = await API.get('/members', { status: mbState.status, q: mbState.q, organization_id: mbState.org, category_id: mbState.cat, page, per_page: 100 }); all.push(...r.items); if (all.length >= r.total || !r.items.length) break; page++; } }
        catch (e) { toast(errMsg(e), 'alert'); return; }
        const orgName = mbState.org ? ((d.orgs.find((o) => +o.id === +mbState.org) || {}).name || '') : '';
        // название организации — над таблицей, а не колонкой (поправки 14.12); при выгрузке нескольких организаций — таблица на каждую
        const byOrg = new Map(); all.forEach((m) => { const k = m.organization_full || m.organization || '—'; if (!byOrg.has(k)) byOrg.set(k, []); byOrg.get(k).push(m); });
        A.exportPdf('Члены Профсоюза', { subtitle: [orgName || (byOrg.size === 1 ? '' : 'Все организации зоны доступа'), mbState.status ? MEMBER_STATUS[mbState.status] : 'все статусы'].filter(Boolean).join(' · '),
          columns: [{ label: '№' }, { label: 'ФИО' }, { label: 'Пол' }, { label: 'Дата рождения' }, { label: 'Телефон' }, { label: 'Должность' }, { label: 'Статус' }, { label: 'Профбилет' }, { label: 'Вступление' }],
          groups: [...byOrg.entries()].map(([title, ms]) => ({ title, rows: ms.map((m, i) => [i + 1, m.full_name, A.GENDER[m.gender] || '—', dateRu(m.birth_date), m.phone, m.position, MEMBER_STATUS[m.member_status], A.ticketNo(m.ticket_number), dateRu(m.union_joined_at)]) })) });
      });
      if (ctx.query.open) openMember(+ctx.query.open);
    },
  };

  async function openMember(id) {
    let d; try { d = await API.get('/members/' + id); } catch (e) { toast(errMsg(e), 'alert'); return; }
    const m = d.member; const manage = can('members.manage');
    const reqLabel = (r) => r.type === 'aid' ? (A.aidType(r.aid_type).label) : ({ join: 'Вступление в Профсоюз', dues: 'Удержание взносов', leave: 'Выход из Профсоюза' }[r.type] || r.type);
    openDrawer({
      title: `${statusBadge(m.member_status, MEMBER_STATUS)}${m.is_blocked ? '<span class="tag tag-hot">заблокирован</span>' : ''}`,
      headExtra: manage ? `<button class="icon-btn" data-more aria-label="Действия">${icon('more')}</button>` : '',
      body: `<div class="row" style="gap:14px">${avatar(m, 'lg')}<div style="min-width:0"><h3 style="font-size:17px">${esc(m.full_name)}</h3><div class="muted">${esc(m.position || '—')}</div><div class="subtle" style="font-size:12.5px">${esc(m.organization_full || '')}</div></div></div>
        ${m.member_status === 'pending' && m.previous_member ? `<div class="callout amber">${icon('history')}<div><div class="t">Ранее состоял(а) в Профсоюзе</div><p>Первое вступление: ${dateRu(m.union_joined_at)}${m.previous_ticket ? ', прежний профбилет № ' + esc(m.previous_ticket) : ''}. Проверьте общий стаж членства перед приёмом.</p></div></div>` : ''}
        <dl class="kv"><dt>Дата рождения</dt><dd>${dateRu(m.birth_date)}</dd><dt>Пол</dt><dd>${m.gender === 'm' ? 'Мужской' : m.gender === 'f' ? 'Женский' : 'Не указан'}</dd>${m.on_leave ? '<dt>Работа</dt><dd>В декретном отпуске</dd>' : ''}<dt>Телефон</dt><dd><a href="tel:${esc(m.phone)}" class="num">${esc(m.phone)}</a></dd><dt>Email</dt><dd>${esc(m.email)}</dd>
          <dt>Персонал по реестру</dt><dd>${esc(m.registry_category || '—')}</dd><dt>Вышестоящая организация</dt><dd>${m.organization ? 'ППО: ' + esc(m.organization) : '—'}</dd><dt>Населённый пункт</dt><dd>${esc(m.territory || '—')}</dd>
          <dt>Профбилет</dt><dd class="num">${esc(m.ticket_number || '—')}</dd><dt>Первое вступление</dt><dd>${dateRu(m.union_joined_at)}</dd><dt>В этой ППО с</dt><dd>${dateRu(m.joined_current_at)}</dd>
          <dt>Взносы</dt><dd>${m.dues_deduction ? 'Удерживаются 1%' : 'Не оформлены'}</dd><dt>Последний вход</dt><dd>${m.last_login_at ? dateRu(m.last_login_at) : '—'}</dd></dl>
        ${d.roles.filter((r) => r.code !== 'member').length ? `<div><div class="section-title">Роли</div>${d.roles.filter((r) => r.code !== 'member').map((r) => `<span class="tag" style="margin:0 6px 6px 0">${esc(r.name)}</span>`).join('')}</div>` : ''}
        <div><div class="section-title">Заявки</div><div class="card list">${d.requests.map((r) => `<a class="list-item" href="#/requests/${r.id}"><div class="grow"><div class="t">${esc(reqLabel(r))}</div><div class="s">${dateRu(r.created_at)}${r.amount ? ' · ' + money(r.amount) : ''}</div></div>${A.ui.reqBadge(r)}</a>`).join('') || empty('inbox', 'Заявок нет', '')}</div></div>
        <div><div class="section-title">История членства</div><div class="timeline">${d.history.map((h) => `<div class="tl-item"><span class="tl-dot ${h.event === 'joined' ? 'approved' : ['left', 'rejected'].includes(h.event) ? 'rejected' : 'pending'}">${icon('check')}</span><div><div class="t">${esc({ applied: 'Заявление', joined: 'Принят(а)', left: 'Выбыл(а)', rejected: 'Отклонено', transferred: 'Перевод', ticket: 'Профбилет' }[h.event] || h.event)}</div><div class="s">${dateRu(h.created_at)}</div>${h.note ? `<div class="c">${esc(h.note)}</div>` : ''}</div></div>`).join('')}</div></div>`,
      foot: !manage ? '' : m.member_status === 'pending' || m.member_status === 'rejected' ? `<button class="btn btn-danger" data-reject ${m.member_status === 'rejected' ? 'hidden' : ''}>Отклонить</button><span style="flex:1"></span><button class="btn btn-success" data-approve>${icon('check')}Принять в Профсоюз</button>` : `<button class="btn" data-edit>${icon('edit')}Редактировать</button>`,
      onMount: (dr, close) => {
        const act = async (fn, msg) => { try { await fn(); toast(msg); close(); refresh(); } catch (e) { toast(errMsg(e), 'alert'); } };
        $('[data-approve]', dr)?.addEventListener('click', () => openModal({ title: 'Приём в Профсоюз', desc: m.full_name,
          body: `<div class="field"><label>Дата первого вступления в Профсоюз</label><input class="input" type="date" name="u" value="${esc(m.union_joined_at || new Date().toISOString().slice(0, 10))}"><span class="hint">Если человек ранее состоял в Профсоюзе — укажите исходную дату, чтобы стаж не прерывался.</span></div>${A.ticketOwn(m.previous_ticket) ? `<label class="check"><input type="checkbox" name="t" checked> Сохранить прежний профбилет № ${esc(A.ticketNo(m.previous_ticket))}</label>` : m.previous_ticket ? `<span class="hint">Прежний билет № ${esc(m.previous_ticket)} — старой нумерации; будет выдан новый билет ЦСП.</span>` : ''}`,
          foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-success" data-ok>${icon('check')}Принять</button>`,
          onMount: (md, cl) => $('[data-ok]', md).addEventListener('click', () => { cl(); act(() => API.post(`/members/${m.id}/approve`, { union_joined_at: $('[name=u]', md).value, use_previous_ticket: !!($('[name=t]', md) || {}).checked }), 'Принят(а) в Профсоюз, профбилет выдан'); }) }));
        $('[data-reject]', dr)?.addEventListener('click', () => askReason('Отклонить заявление', 'Причина отказа', (reason) => act(() => API.post(`/members/${m.id}/reject`, { reason }), 'Заявление отклонено')));
        $('[data-edit]', dr)?.addEventListener('click', async () => { close(); memberForm(m, await zoneOrgs()); });
        $('[data-more]', dr)?.addEventListener('click', (e) => openMenu(e.currentTarget, [
          { label: 'Редактировать', icon: 'edit', action: async () => { close(); memberForm(m, await zoneOrgs()); } },
          can('roles.assign') ? { label: 'Назначить роль', icon: 'key', action: () => { close(); assignRole({ user: m }); } } : null,
          m.is_blocked ? { label: 'Разблокировать', icon: 'lock', action: () => act(() => API.post(`/members/${m.id}/unblock`, {}), 'Аккаунт разблокирован') } : { label: 'Заблокировать вход', icon: 'lock', action: () => askReason('Блокировка аккаунта', 'Причина блокировки', (reason) => act(() => API.post(`/members/${m.id}/block`, { reason }), 'Аккаунт заблокирован')) },
          m.member_status === 'active' ? '-' : null,
          m.member_status === 'active' ? { label: 'Исключить из Профсоюза', icon: 'logout', danger: true, action: () => askLeave((reason) => act(() => API.post(`/members/${m.id}/exclude`, { reason }), 'Участник исключён. Профбилет сохранён за ним.')) } : null,
        ].filter(Boolean)));
      },
    });
  }
  /** Причина выбытия: первые две идут отдельными строками в статистику (форма № 1). */
  function askLeave(cb) {
    openModal({ title: 'Исключение из Профсоюза', body: `<div class="stack"><div class="field"><label>Причина</label><select class="select" name="w"><option>Переход в другую организацию</option><option>Нежелание состоять в Профсоюзе</option><option value="">Другая причина</option></select></div><div class="field"><label>Основание (решение профкома, заявление)</label><textarea class="textarea" name="r" style="min-height:80px"></textarea></div></div>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-ok>Подтвердить</button>`,
      onMount: (m, close) => $('[data-ok]', m).addEventListener('click', () => { const w = $('[name=w]', m).value; const r = $('[name=r]', m).value.trim(); if (!w && !r) { toast('Укажите причину и основание', 'alert'); $('[name=r]', m).focus(); return; } close(); cb([w, r].filter(Boolean).join('. ').slice(0, 255)); }) });
  }
  function askReason(title, label, cb) {
    openModal({ title, body: `<div class="field"><label>${esc(label)}</label><textarea class="textarea" name="r" style="min-height:80px"></textarea></div>`, foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-ok>Подтвердить</button>`,
      onMount: (m, close) => $('[data-ok]', m).addEventListener('click', () => { const v = $('[name=r]', m).value.trim(); if (!v) { toast('Укажите ' + label.toLowerCase(), 'alert'); return; } close(); cb(v); }) });
  }
  function memberForm(m, orgs) {
    openModal({ title: m ? 'Редактировать данные' : 'Добавить члена профсоюза', desc: m ? 'Изменения сохраняются в базе и журнале действий' : 'Будет создан аккаунт с временным паролем', wide: true,
      body: `<form class="form-grid" data-f novalidate>
        <div class="field"><label>Фамилия</label><input class="input" name="last_name" value="${esc(m?.last_name || '')}"></div><div class="field"><label>Имя</label><input class="input" name="first_name" value="${esc(m?.first_name || '')}"></div>
        <div class="field"><label>Отчество</label><input class="input" name="middle_name" value="${esc(m?.middle_name || '')}"></div><div class="field"><label>Дата рождения</label><input class="input" type="date" name="birth_date" value="${esc(m?.birth_date || '')}"></div>
        ${A.genderField(m?.gender || '')}<label class="check" style="align-self:end;height:38px"><input type="checkbox" name="on_leave" ${m?.on_leave ? 'checked' : ''}> В декретном отпуске</label>
        <div class="field"><label>Email</label><input class="input" name="email" value="${esc(m?.email || '')}"></div><div class="field"><label>Телефон</label><input class="input" name="phone" value="${esc(m?.phone || '')}"></div>
        ${orgs.length > 1 ? `<div class="field full"><label>Организация образования</label><select class="select" name="organization_id">${orgOptions(orgs, m?.organization_id)}</select></div>` : `<input type="hidden" name="organization_id" value="${(orgs[0] || {}).id || m?.organization_id || ''}">`}
        ${A.ui.registryFields()}
        <div class="field"><label>Дата первого вступления</label><input class="input" type="date" name="union_joined_at" value="${esc(m?.union_joined_at || '')}"></div>
        <label class="check" style="align-self:end;height:38px"><input type="checkbox" name="dues_deduction" ${m?.dues_deduction ? 'checked' : ''}> Удержание взносов оформлено</label></form>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>${m ? 'Сохранить' : 'Добавить'}</button>`,
      onMount: (md, close) => {
        A.ui.mountRegistry(md, m?.position_id); A.mountGender($('[data-f]', md));
        $('[data-save]', md).addEventListener('click', async () => {
          const form = $('[data-f]', md); const f = Object.fromEntries(new FormData(form)); f.dues_deduction = !!f.dues_deduction; f.on_leave = !!f.on_leave; if (!f.union_joined_at) delete f.union_joined_at;
          try {
            if (m) { await API.patch('/members/' + m.id, f); close(); toast('Данные обновлены'); refresh(); }
            else { const r = await API.post('/members', f); close(); refresh(); openModal({ title: 'Член профсоюза добавлен', body: `<p class="muted">${esc(r.message)}</p><div class="temp-pw num">${esc(r.temp_password)}</div><p class="hint">Пароль показывается один раз. Логин — email или телефон.</p>`, foot: '<button class="btn btn-primary" data-close>Готово</button>' }); }
          } catch (e) { showErrors(form, e); }
        });
      } });
  }
  /* Загрузка членов профсоюза из Excel (.xlsx) по шаблону: ППО — в свою организацию, Горком — указывает код организации. */
  const XL_OPT = ['middle_name', 'gender', 'union_joined_at'];   // столбцы, которых может не быть в файле
  const XL_COLS = [['last_name', 'Фамилия', 18], ['first_name', 'Имя', 16], ['middle_name', 'Отчество', 18], ['gender', 'Пол (М или Ж)', 10], ['birth_date', 'Дата рождения (ДД.ММ.ГГГГ)', 16], ['phone', 'Телефон', 16], ['email', 'Email', 26], ['position', 'Должность (как в справочнике)', 40], ['union_joined_at', 'Дата вступления в Профсоюз (ДД.ММ.ГГГГ)', 22]];
  function importMembersExcel(orgs) {
    const upper = can('organizations.manage');
    const myOrg = upper ? null : (me().roles.find((r) => r.code === 'ppo_admin' && r.scope_type === 'organization') || {}).scope_id || (me().organization && me().organization.id);
    // поправки 21.12: Горком указывает ППО кодом или наименованием из листа «Организации» — каждая строка попадает в свою ППО
    const cols = upper ? [...XL_COLS, ['organization_id', 'Организация (выберите из списка)', 58]] : XL_COLS;
    const norm = (x) => String(x || '').toLowerCase().replace(/[«»"'`]/g, '').replace(/\s+/g, ' ').trim();
    const orgLabel = (o) => `${o.id} — ${o.short_name || o.name}${o.territory_name ? ` (${o.territory_name})` : ''}`;
    // «12», «12 — Школа № 5 (район Есиль)» или точное наименование; если одинаковых наименований несколько — просим выбрать из списка
    const resolveOrg = (v) => {
      const t = String(v || '').trim(); if (!t) return { why: 'ППО не указана' };
      const code = /^(\d+)(?:\.0+)?(?:\s*[—–-]\s.*)?$/.exec(t);
      if (code) { const o = orgs.find((x) => +x.id === +code[1]); return o ? { org: o } : { why: 'нет ППО с кодом ' + code[1] }; }
      const n = norm(t); const hit = orgs.filter((x) => norm(x.name) === n || norm(x.short_name) === n);
      return hit.length === 1 ? { org: hit[0] } : { why: hit.length ? `ППО «${t}» несколько — выберите из списка` : `нет ППО «${t}»` };
    };
    openModal({ title: 'Загрузить членов профсоюза из Excel', desc: upper ? 'Каждый человек попадёт в ППО, указанную в его строке' : 'В вашу ППО: ' + ((orgs.find((o) => +o.id === +myOrg) || {}).name || ''), wide: true,
      body: `<div class="callout">${icon('info')}<div><div class="t">Как загрузить</div><p>1. Скачайте шаблон Excel и заполните по строке на человека. 2. Должность${upper ? ' и ППО выбираются' : ' выбирается'} из выпадающего списка прямо в ячейке. 3. Загрузите файл и проверьте предпросмотр${upper ? ': там видно, сколько человек попадёт в каждую ППО' : ''}. Только формат Excel (.xlsx), до 1000 строк.</p></div></div>
        <button class="btn btn-sm" data-tpl>${icon('download', 'i-sm')}Скачать шаблон Excel</button>
        <label class="upload" data-drop>${icon('upload')}<span class="grow"><b data-fname>Выберите файл Excel (.xlsx)</b><span class="subtle" data-finfo>или перетащите его сюда</span></span><input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" name="file" hidden></label>
        <div data-preview></div><div data-result></div>`,
      foot: `<button class="btn" data-close>Закрыть</button><button class="btn btn-primary" data-go disabled>${icon('upload')}Загрузить</button>`,
      onMount: (m) => {
        let rows = null;
        $('[data-tpl]', m).addEventListener('click', () => {
          const sample = cols.map((c) => ({ last_name: 'Иванова', first_name: 'Айгерим', middle_name: 'Сериковна', gender: 'Ж', union_joined_at: '01.09.2015', birth_date: '15.03.1990', phone: '+77011234567', email: 'aigerim@example.kz', position: (ref().positions.find((x) => /учител/i.test(x.name)) || ref().positions[0] || {}).name || '', organization_id: orgs[0] ? orgLabel(orgs[0]) : '' }[c[0]]));
          const at = (k) => cols.findIndex((c) => c[0] === k);
          const lists = [{ col: at('position'), title: 'Должность', prompt: 'Выберите из списка (лист «Должности»)', ref: `'Должности'!$A$2:$A$${ref().positions.length + 1}` }];
          if (upper && orgs.length) lists.push({ col: at('organization_id'), title: 'Организация', prompt: 'Выберите ППО из списка (лист «Организации»)', ref: `'Организации'!$A$2:$A$${orgs.length + 1}` });
          // лист 1 — для заполнения (только заголовки), пример — на отдельном листе, чтобы не загрузить его случайно
          const sheets = [{ name: 'Члены профсоюза', rows: [cols.map((c) => c[1])], widths: cols.map((c) => c[2]), text: true, lists }, { name: 'Пример заполнения', rows: [cols.map((c) => c[1]), sample], widths: cols.map((c) => c[2]) },
            { name: 'Как заполнять', widths: [30, 90], rows: [['Столбец', 'Что указать'], ['Фамилия, Имя, Отчество', 'Как в удостоверении личности. Отчество — если есть.'], ['Пол', 'М или Ж. Если не указать, система определит по отчеству.'], ['Дата рождения', 'ДД.ММ.ГГГГ, например 15.03.1990'], ['Телефон', '+7 и 10 цифр, например +77011234567. У каждого свой: по нему входят в систему.'], ['Email', 'Личная почта. У каждого своя: на неё приходит ссылка для смены пароля.'], ['Должность', 'Выберите из выпадающего списка в ячейке.'], ['Дата вступления в Профсоюз', 'ДД.ММ.ГГГГ. Нужна для стажа. Если не указать, будет стоять дата загрузки.'], ...(upper ? [['Организация', 'Выберите ППО из выпадающего списка в ячейке. Человек попадёт именно в эту ППО.']] : []), ['Сколько строк', 'До 1000 за одну загрузку. Заполняется только первый лист.']] },
            { name: 'Должности', rows: [['Должность', 'Персонал по реестру'], ...ref().positions.map((p) => [p.name, (ref().position_categories.find((c) => c.id === p.category_id) || {}).name_ru || ''])], widths: [70, 40] }];
          if (upper) sheets.push({ name: 'Организации', rows: [['Организация (для списка)', 'Полное наименование', 'Район', 'Код'], ...orgs.map((o) => [orgLabel(o), o.name, o.territory_name || '', o.id])], widths: [58, 70, 26, 8] });
          A.writeXlsx('Шаблон_загрузки_членов_профсоюза', sheets);
        });
        const input = $('[name=file]', m);
        const take = async (f) => {
          if (!f) return; $('[data-fname]', m).textContent = f.name; rows = null; $('[data-go]', m).disabled = true; $('[data-result]', m).innerHTML = '';
          try {
            const all = (await A.readXlsx(f)).filter((r) => r.some((v) => String(v ?? '').trim() !== ''));
            if (all.length < 2) throw new Error('В файле нет строк с данными');
            const head = all[0].map((h) => String(h).trim().toLowerCase());
            const idx = cols.map(([k, label]) => head.findIndex((h) => h === label.toLowerCase() || h.startsWith(label.toLowerCase().split(' (')[0])));
            const missing = cols.filter((c, i) => idx[i] < 0 && !XL_OPT.includes(c[0])).map((c) => c[1]);
            if (missing.length) throw new Error('Нет столбцов: ' + missing.join(', ') + '. Скачайте шаблон и заполните его.');
            rows = all.slice(1).map((r) => Object.assign({ no: r.no }, Object.fromEntries(cols.map(([k], i) => [k, idx[i] < 0 ? '' : (k === 'birth_date' || k === 'union_joined_at' ? A.excelDate(r[idx[i]]) : String(r[idx[i]] ?? '').trim())]))));
            if (rows.length > 1000) throw new Error('Не более 1000 строк за одну загрузку');
            if (!upper) rows.forEach((r) => { r.organization_id = myOrg; });
            else rows.forEach((r) => { const { org: o, why } = resolveOrg(r.organization_id); r.org_label = o ? o.short_name || o.name : why; r.organization_id = o ? o.id : ''; });
            const badRows = upper ? rows.filter((r) => !r.organization_id) : []; const bad = badRows.length;
            const byOrg = new Map(); if (upper) rows.forEach((r) => { if (r.organization_id) byOrg.set(r.org_label, (byOrg.get(r.org_label) || 0) + 1); });
            $('[data-finfo]', m).textContent = 'строк с данными: ' + rows.length;
            $('[data-preview]', m).innerHTML = `${bad ? `<div class="callout amber" style="margin-bottom:8px">${icon('alert')}<div><div class="t">У ${bad} ${plural(bad, 'строки', 'строк', 'строк')} не найдена ППО</div>${badRows.slice(0, 20).map((r) => `<p>Строка ${r.no}: ${esc([r.last_name, r.first_name].join(' ').trim())} — ${esc(r.org_label)}</p>`).join('')}<p>Эти строки не загрузятся. Исправьте файл и выберите его снова${bad < rows.length ? ' или загрузите остальных' : ''}.</p></div></div>` : ''}${byOrg.size ? `<div class="callout">${icon('building')}<div><div class="t">Куда попадут члены профсоюза</div>${[...byOrg].map(([n, k]) => `<p>${esc(n)} — <b>${k}</b> чел.</p>`).join('')}</div></div>` : ''}<div class="table-wrap mt-8"><table class="table"><thead><tr><th>ФИО</th><th>Дата рождения</th><th>Телефон</th><th class="hide-m">Должность</th>${upper ? '<th>ППО</th>' : ''}</tr></thead><tbody>${rows.slice(0, 5).map((r) => `<tr><td>${esc([r.last_name, r.first_name, r.middle_name].join(' '))}</td><td class="num">${esc(dateRu(r.birth_date) || r.birth_date)}</td><td class="num">${esc(r.phone)}</td><td class="hide-m subtle">${esc(r.position)}</td>${upper ? `<td class="${r.organization_id ? '' : 'text-rose'}">${esc(r.org_label)}</td>` : ''}</tr>`).join('')}</tbody></table></div>${rows.length > 5 ? `<p class="subtle" style="font-size:12.5px">…и ещё ${rows.length - 5}</p>` : ''}`;
            $('[data-go]', m).disabled = bad === rows.length;
          } catch (err) { $('[data-finfo]', m).textContent = 'или перетащите его сюда'; $('[data-preview]', m).innerHTML = ''; toast(errMsg(err), 'alert'); }
        };
        input.addEventListener('change', () => take(input.files[0]));
        const drop = $('[data-drop]', m); drop.addEventListener('dragover', (e) => { e.preventDefault(); }); drop.addEventListener('drop', (e) => { e.preventDefault(); take(e.dataTransfer.files[0]); });
        $('[data-go]', m).addEventListener('click', async (e) => {
          if (!rows) return;
          // на сервер строки уходят служебным CSV; формат загрузки для пользователя — только Excel
          const keys = ['last_name', 'first_name', 'middle_name', 'gender', 'union_joined_at', 'birth_date', 'email', 'phone', 'organization_id', 'position'];
          const send = upper ? rows.filter((r) => r.organization_id) : rows;
          if (!send.length) { toast('Нет строк с найденной ППО', 'alert'); return; }
          const csv = keys.join(';') + '\n' + send.map((r) => keys.map((k) => csvCell(r[k])).join(';')).join('\n');
          const fd = new FormData(); fd.append('file', new Blob(['\ufeff', csv], { type: 'text/csv' }), 'excel.csv'); busy(e.currentTarget, true);
          try {
            const r = await API.post('/members/import', fd); const created = r.created || [];
            $('[data-result]', m).innerHTML = `<div class="callout ${r.errors.length ? 'amber' : 'callout-success'}">${icon(r.errors.length ? 'alert' : 'check-circle')}<div><div class="t">Добавлено: ${created.length}, с ошибками: ${r.errors.length}</div>${r.errors.slice(0, 30).map((x) => `<p>Строка ${send[x.row - 2] ? send[x.row - 2].no : x.row}: ${esc(x.error)}</p>`).join('')}</div></div>${created.length ? `<button class="btn btn-sm" data-pw>${icon('download', 'i-sm')}Временные пароли (PDF)</button>` : ''}`;
            $('[data-pw]', m)?.addEventListener('click', () => A.exportPdf('Временные пароли для входа', { subtitle: 'Передайте каждому лично; при первом входе пароль нужно сменить', columns: [{ label: '№' }, { label: 'ФИО' }, { label: 'Временный пароль' }], rows: created.map((x, i) => [i + 1, x.name, x.temp_password]) }));
            ORG_CACHE.list = null; rows = null; $('[data-go]', m).disabled = true; refresh();
          } catch (err) { toast(errMsg(err), 'alert'); } finally { busy(e.currentTarget, false); }
        });
      } });
  }

  /* ================================================================
     Структура профсоюза
     ================================================================ */
  pages.structure = {
    title: 'Структура', perm: 'structure.view',
    async load(ctx) {
      const central = me().roles.some((r) => r.scope_type === 'global');
      let t = ctx.query.t;
      let st = await API.get('/structure', { territory_id: t });
      // поправки 21.12: Горком сразу видит свои районы; Астана, Алматы, Шымкент открываются сразу на районах
      if (!t && !central && st.children.length === 1 && !st.organizations.length) { t = st.children[0].id; st = await API.get('/structure', { territory_id: t }); }
      if (t && st.node && st.node.level === 'region' && st.node.kind === 'city_republican' && st.children.length === 1 && st.children[0].kind === 'city_republican') { t = st.children[0].id; st = await API.get('/structure', { territory_id: t }); }
      if (t && +t !== +ctx.query.t) setHashSilently('#/structure?t=' + t);
      const uoOf = async (id) => id ? ((await API.get('/union-orgs', { territory_id: id }).catch(() => ({ items: [] }))).items[0] || null) : null;
      let unionOrg = t ? await uoOf(t) : null;
      if (!unionOrg && st.node && st.node.kind === 'city_republican' && st.node.level === 'city') unionOrg = await uoOf(st.node.parent_id);
      const summary = !t && central ? await API.get('/structure/summary').catch(() => null) : null;
      // 24.12: «Удалённые Профкомы» появляются, только когда в своей зоне есть что восстанавливать
      const deleted = can('organizations.manage') && (st.can_manage || st.can_manage_orgs) ? (await API.get('/organizations/deleted').catch(() => ({ items: [] }))).items.length : 0;
      await A.loadRef();
      return { ...st, central, unionOrg, summary, deleted };
    },
    render(ctx, d) {
      const node = d.node; const title = node ? node.name : d.central ? 'Членские организации ЦК' : 'Структура профсоюза';
      if (!node) d.children = [...d.children].sort((a, b) => regionOrder(a) - regionOrder(b) || String(a.name).localeCompare(String(b.name), 'ru'));
      const totals = node || d.children.reduce((a, c) => ({ organizations: a.organizations + c.organizations, members: a.members + c.members }), { organizations: d.organizations.length, members: d.organizations.reduce((s, o) => s + +o.members, 0) });
      return `${head(title, node ? KIND[node.kind] || '' : 'Республика → области и города → районы → организации образования → члены профсоюза',
        `${d.deleted ? `<button class="btn" data-deleted>${icon('history')}Удалённые Профкомы · ${d.deleted}</button>` : ''}${d.can_manage && !(node && node.kind === 'central_ppo') ? `<button class="btn ${node && node.kind === 'branches' ? 'btn-primary' : ''}" data-addt>${icon('plus')}${node ? (node.kind === 'branches' ? 'Добавить филиал' : 'Добавить уровень') : 'Добавить регион'}</button>` : ''}${node && d.can_manage_orgs ? `<button class="btn btn-primary" data-addo>${icon('building')}Добавить организацию</button>` : ''}`)}
      <nav class="tree-crumbs"><a href="#/structure">${icon('map', 'i-sm')}${d.central ? 'Казахстан' : 'Моя зона'}</a>${d.breadcrumbs.map((b) => `${icon('chevron-right', 'i-sm subtle')}<a href="#/structure?t=${b.id}" class="${node && b.id === node.id ? 'cur' : ''}">${esc(b.name)}</a>`).join('')}</nav>
      ${!node && d.summary ? `<div style="margin-bottom:16px">${A.ui.summaryTiles(d.summary).replace('mt-16', '')}</div>` : `<div class="grid g-2" style="margin-bottom:16px">
        <div class="card stat"><div class="stat-label"><span class="stat-icon">${icon('building')}</span>${node && node.kind === 'branches' ? 'Филиалы ЦК' : 'Первичные организации профсоюза'}</div><div class="stat-value">${node && node.kind === 'branches' ? d.children.length : totals.organizations}</div><div class="stat-foot">${node && ['branches', 'central_ppo'].includes(node.kind) ? 'всего у ЦК' : node ? 'всего · ' + esc(node.name) : 'всего по зоне'}</div></div>
        <div class="card stat"><div class="stat-label"><span class="stat-icon" style="background:var(--blue-soft);color:var(--blue)">${icon('users')}</span>Члены профсоюза</div><div class="stat-value">${totals.members}</div><div class="stat-foot">действующие</div></div>
      </div>`}
      ${node ? unionOrgCard(d, node) : ''}
      ${d.children.length ? `<div class="section-title">${node ? (d.children.every((c) => c.level === 'district') ? 'Районы' : node.kind === 'branches' ? 'Филиалы' : 'Входит в состав') : d.central ? 'Членские организации ЦК' : 'Обкомы и Горкомы — по кодам регионов'}</div><div class="tree-grid">${d.children.map((c) => `<a class="tree-node" href="#/structure?t=${c.id}"><div class="row-between"><span class="tag" style="white-space:nowrap">${!node && REGION_CODE[c.name] ? `<b class="num">${REGION_CODE[c.name]}</b>&nbsp;· ` : ''}${esc(!node ? ({ oblast: 'Обком', city_republican: 'Горком', branches: 'Филиалы ЦК', central_ppo: 'Профкомы ЦК' }[c.kind] || KIND[c.kind] || c.level) : KIND[c.kind] || c.level)}</span>${c.children ? `<span class="subtle" style="font-size:12px">${c.children} ${plural(c.children, 'уровень', 'уровня', 'уровней')}</span>` : ''}</div><b>${esc(c.name)}</b><div class="tree-stats"><span>${icon('building', 'i-sm')}${c.organizations}</span><span>${icon('users', 'i-sm')}${c.members}</span></div>${d.can_manage && !['branches', 'central_ppo'].includes(c.kind) && !c.children && !c.organizations ? `<span class="tree-act" data-del-t="${c.id}" title="Удалить пустой уровень">${icon('trash', 'i-sm')}</span>` : ''}</a>`).join('')}</div>` : ''}
      ${node && node.kind === 'branches' ? (d.children.length ? '' : `<div class="card">${empty('building', 'Филиалов пока нет', d.can_manage ? 'Добавьте первый кнопкой «Добавить филиал»' : '')}</div>`) : d.organizations.length || (node && !d.children.length) ? ppoPicker(d) : ''}`;
    },
    mount(root, ctx, d) {
      // выбор ППО: «Организация образования» → «Первичная профсоюзная организация»
      $$('[data-st-type]', root).forEach((b) => b.addEventListener('click', () => { stState.type = b.dataset.stType; refresh(); }));
      $$('[data-st-org]', root).forEach((b) => b.addEventListener('click', () => openOrg(+b.dataset.stOrg)));
      bindPpoSearch(root);
      $('[data-uo-view]', root)?.addEventListener('click', () => viewUnionOrg(d.unionOrg));
      $('[data-addt]', root)?.addEventListener('click', () => addTerritory(d.node, d));
      $('[data-addo]', root)?.addEventListener('click', () => orgForm(null, d.node, d.upper_name));
      $('[data-deleted]', root)?.addEventListener('click', deletedOrgs);
      $('[data-uo-create]', root)?.addEventListener('click', () => A.ui.editUnionOrg({ level: d.node.level === 'region' ? 'oblast' : 'city', upper_name: d.upper_name }, refresh, d.node));
      $('[data-uo-edit]', root)?.addEventListener('click', () => A.ui.editUnionOrg(d.unionOrg, refresh));
      $$('[data-uo-acc]', root).forEach((b) => b.addEventListener('click', () => A.ui.unionAccount(d.unionOrg, +b.dataset.uoAcc, (d.unionOrg.accounts || []).find((a) => a.slot === +b.dataset.uoAcc), refresh)));
      $$('[data-del-t]', root).forEach((b) => b.addEventListener('click', async (e) => { e.preventDefault(); e.stopPropagation(); if (!(await confirmDialog({ title: 'Удалить уровень?', text: 'Удалить можно только пустой уровень без вложенных территорий и организаций.', okText: 'Удалить', danger: true }))) return; try { await API.del('/territories/' + b.dataset.delT); toast('Уровень удалён'); refresh(); } catch (err) { toast(errMsg(err), 'alert'); } }));
      if (ctx.query.org) { setHashSilently('#/structure' + (ctx.query.t ? '?t=' + ctx.query.t : '')); openOrg(+ctx.query.org); }
    },
  };
  /** Плашки видов организаций образования: видны все виды справочника, у каждого — сколько ППО (поправки 22.12). */
  function typeChips(orgs, cur, attr) {
    const R = ref().organization_types; const cnt = (t) => orgs.filter((o) => (o.type_name || (R.find((x) => +x.id === +o.type_id) || {}).name) === t.name).length;
    return `<div class="chips type-chips mt-8"><button type="button" class="chip ${!cur ? 'active' : ''}" ${attr}="">Все <span class="cnt">${orgs.length}</span></button>${R.map((t) => { const n = cnt(t); return `<button type="button" class="chip ${+cur === +t.id ? 'active' : ''} ${n ? '' : 'chip-empty'}" ${attr}="${t.id}">${esc(t.name)} <span class="cnt">${n}</span></button>`; }).join('')}</div>`;
  }
  /** ППО плашками, по видам организаций; при большом списке — поиск по названию. */
  function ppoTiles(list, cur, attr = 'data-ppo') {
    if (!list.length) return `<p class="hint mt-8">Организаций этого вида здесь нет.</p>`;
    return `${list.length > 12 ? `<div class="input-icon mt-8" style="max-width:360px">${icon('search')}<input class="input" data-ppo-q placeholder="Найти ППО по названию…"></div>` : ''}${groupByType(list).map(([g, os]) => `<div class="group-title">${esc(g)} · ${os.length}</div><div class="ppo-tiles">${os.map((o) => `<button type="button" class="ppo-tile ${o.id === cur ? 'active' : ''}" ${attr}="${o.id}" data-name="${esc((o.short_name || o.name).toLowerCase())}"><b>${esc(o.short_name || o.name)}</b><span class="subtle">${o.members != null ? o.members + ' чл.' : esc(o.territory_name || '')}${+o.pending ? ` · <span class="badge pending">${o.pending}</span>` : ''}</span></button>`).join('')}</div>`).join('')}`;
  }
  /** Поиск по плашкам ППО прячет неподходящие. */
  function bindPpoSearch(root) {
    $('[data-ppo-q]', root)?.addEventListener('input', (e) => { const q = e.target.value.trim().toLowerCase(); $$('.ppo-tile', root).forEach((t) => { t.hidden = q && !t.dataset.name.includes(q); }); $$('.ppo-tiles', root).forEach((g) => { const any = [...g.children].some((t) => !t.hidden); g.hidden = !any; g.previousElementSibling.hidden = !any; }); });
  }
  /** Выбор ППО на странице района (поправки 21.12/22.12): плашки вида организации и плашки ППО. */
  const stState = { type: '' };
  function ppoPicker(d) {
    const nid = d.node ? d.node.id : 0; if (stState.node !== nid) { stState.node = nid; stState.type = ''; }
    const list = d.organizations.filter((o) => !stState.type || o.type_name === (ref().organization_types.find((t) => +t.id === +stState.type) || {}).name);
    return `<div class="card card-pad mt-16"><div class="field-label">Организация образования</div>${typeChips(d.organizations, stState.type, 'data-st-type')}
      <div class="field-label mt-16">Первичная профсоюзная организация <span class="subtle">· ${list.length}</span></div>${ppoTiles(list, null, 'data-st-org')}
      ${d.organizations.length ? '' : `<p class="hint mt-8">${d.can_manage_orgs ? 'Добавьте организацию кнопкой «Добавить организацию».' : 'На этом уровне организаций нет.'}</p>`}</div>`;
  }
  /** Страница Горкома / Обкома глазами ЦК: карточка с БИН и профиль. */
  function viewUnionOrg(o) {
    const row = (k, v) => `<dt>${esc(k)}</dt><dd>${v ? esc(v) : '—'}</dd>`;
    openDrawer({ title: `<b>${esc(o.level_label)}: ${esc(o.short_name || o.name)}</b>`,
      body: `<div class="ticket-wrap">${A.ui.orgTicketHTML(o)}</div><div class="card mt-16"><div class="card-head"><h3>Профиль профсоюзной организации</h3></div><div class="card-body"><dl class="kv">
        ${row('Наименование', o.name)}${row('БИН', o.bin && A.ui.fmtBin(o.bin))}${row('Вид организации', o.kind_label)}${row('Председатель', o.head_name)}${row('Город', o.city)}${row('Улица', o.street)}${row('Дом', o.house)}${row('Офис', o.office)}${row('Телефон', o.phone)}${row('Электронная почта', o.email)}${row('Вышестоящая организация', o.upper_name)}
      </dl></div></div>` });
  }
  /** ППО сгруппированы по виду организации образования (поправки 18.12). */
  function groupByType(list) {
    const m = new Map(); list.forEach((o) => { const k = o.type_name || 'Прочие'; if (!m.has(k)) m.set(k, []); m.get(k).push(o); });
    const ord = (n) => { const i = ref().organization_types.findIndex((t) => t.name === n); return i < 0 ? 99 : i; };   // по справочнику: садик, школа, колледж…
    return [...m.entries()].sort((a, b) => ord(a[0]) - ord(b[0]));
  }
  /** Страница профорганизации территории (Обком, Горком, Райком): профиль и входы Админ-1 / Админ-2. */
  function unionOrgCard(d, node) {
    const o = d.unionOrg; // ЦК заводит страницы Обкомов и Горкомов республиканского значения; Обком — своих Горкомов и Райкомов (поправки 22.12)
    const mine = me().union_org; const canCreate = !o && can('structure.manage') && (d.central ? node.level === 'region' && ['oblast', 'city_republican'].includes(node.kind) : !!mine && mine.level_label === 'Обком' && ['city', 'district'].includes(node.level));
    if (!o) return canCreate ? `<div class="card card-pad row-between wrap" style="gap:12px;margin-bottom:16px"><div class="row" style="gap:12px"><span class="ico-box">${icon('building')}</span><div><b>Страница профорганизации не создана</b><div class="subtle" style="font-size:12.5px">Создайте профиль ${node.level === 'region' ? 'Обкома (Горкома)' : 'Горкома / Райкома'} и задайте входы Админ-1 и Админ-2.</div></div></div><button class="btn btn-primary" data-uo-create>${icon('plus')}Создать страницу</button></div>` : '';
    const acc = (slot) => (o.accounts || []).find((a) => a.slot === slot);
    const lg = A.uoLogo(o);
    return `<div class="card" style="margin-bottom:16px"><div class="card-head"><h3>${esc(o.level_label)}: профиль организации</h3><span class="row" style="gap:6px"><button class="btn btn-sm" data-uo-view>${icon('id', 'i-sm')}Страница</button>${o.can_manage ? `<button class="btn btn-sm" data-uo-edit>${icon('edit', 'i-sm')}Изменить</button>` : ''}</span></div>
      <div class="card-body"><div class="row" style="gap:14px;align-items:flex-start"><span class="avatar avatar-logo lg">${lg ? `<img src="${esc(lg)}" alt="">` : A.brandMark()}</span>
        <div style="flex:1;min-width:0"><b>${esc(o.name)}</b><div class="subtle" style="font-size:12.5px">${esc(o.kind_label || '')}${o.bin ? ' · БИН ' + esc(A.ui.fmtBin(o.bin)) : ''}</div>
        <div class="subtle" style="font-size:12.5px">${esc([o.city, o.street, o.house && '№ ' + o.house, o.office && 'оф. ' + o.office].filter(Boolean).join(', '))}${o.phone ? ' · ' + esc(o.phone) : ''}</div></div></div>
        ${o.can_issue ? `<div class="grid g-2 mt-16" style="gap:10px">${[1, 2].map((sl) => { const a = acc(sl); return `<div class="card" style="padding:12px"><div class="row-between"><b>${sl === 1 ? 'Админ-1' : 'Админ-2 (просмотр)'}</b>${a && !o.can_manage ? '<span class="badge approved">Создан</span>' : `<button class="btn btn-sm" data-uo-acc="${sl}">${icon('key', 'i-sm')}${a ? 'Изменить' : 'Создать вход'}</button>`}</div><div class="subtle" style="font-size:12.5px;margin-top:4px">${a ? esc(a.email) + ' · ' + esc(a.phone) : 'Вход не создан'}</div></div>`; }).join('')}</div>${o.can_manage ? '' : '<p class="hint mt-8">ЦК создаёт входы. Наименование, логин и пароль дальше меняет сама организация.</p>'}` : ''}
      </div></div>`;
  }
  /** Удалённые Профкомы — можно вернуть в структуру. */
  async function deletedOrgs() {
    let r; try { r = await API.get('/organizations/deleted'); } catch (e) { toast(errMsg(e), 'alert'); return; }
    openDrawer({ title: '<b>Удалённые Профкомы</b>',
      body: r.items.length ? `<div class="list card">${r.items.map((o) => `<div class="list-item"><span class="ico-box">${icon('building')}</span><div class="grow"><div class="t">${esc(o.short_name || o.name)}</div><div class="s">${esc(o.territory_name)} · ${esc(o.type_name)} · удалён ${A.fmtDate(String(o.deleted_at).replace(' ', 'T'))}</div></div><button class="btn btn-sm" data-restore="${o.id}">${icon('history', 'i-sm')}Восстановить</button></div>`).join('')}</div>`
        : empty('check-circle', 'Удалённых Профкомов нет', 'Если Профком удалят по ошибке, его можно будет вернуть здесь.'),
      onMount: (dr, close) => $$('[data-restore]', dr).forEach((b) => b.addEventListener('click', async () => { try { await API.post(`/organizations/${b.dataset.restore}/restore`, {}); ORG_CACHE.list = null; close(); toast('Профком восстановлен'); refresh(); } catch (e) { toast(errMsg(e), 'alert'); } })) });
  }
  /** История изменений организации: можно вернуть версию до любого изменения. */
  const HIST_ACT = { update: 'Изменение', delete: 'Удаление', restore: 'Восстановление', revert: 'Возврат версии' };
  async function orgHistory(o) {
    let r; try { r = await API.get(`/organizations/${o.id}/history`); } catch (e) { toast(errMsg(e), 'alert'); return; }
    const typeName = (id) => (ref().organization_types.find((t) => t.id === +id) || {}).name || '—';
    openDrawer({ title: `<b>История: ${esc(o.short_name || o.name)}</b>`,
      body: r.items.length ? `<p class="subtle" style="font-size:12.5px">Показаны данные организации <b>до</b> каждого изменения.</p><div class="stack" style="gap:10px">${r.items.map((h) => `<div class="card" style="padding:12px"><div class="row-between wrap" style="gap:8px"><div><b>${esc(HIST_ACT[h.action] || h.action)}</b><div class="subtle" style="font-size:12px">${A.fmtDateTime(String(h.created_at).replace(' ', 'T'))}${h.actor ? ' · ' + esc(h.actor) : ''}</div></div>${h.action === 'update' || h.action === 'revert' ? `<button class="btn btn-sm" data-revert="${h.id}">${icon('history', 'i-sm')}Вернуть эту версию</button>` : ''}</div>
        <dl class="kv mt-8" style="font-size:12.5px"><dt>Наименование</dt><dd>${esc(h.before.name || '—')}</dd><dt>Вид</dt><dd>${esc(typeName(h.before.type_id))}</dd><dt>Адрес</dt><dd>${esc(h.before.address || '—')}${h.before.office ? ', оф. ' + esc(h.before.office) : ''}</dd><dt>БИН</dt><dd>${esc(h.before.bin || '—')}</dd><dt>Руководитель</dt><dd>${esc(h.before.director_name || '—')}</dd></dl></div>`).join('')}</div>`
        : empty('history', 'Изменений не было', 'Здесь появятся прежние версии после изменения данных организации.'),
      onMount: (dr, close) => $$('[data-revert]', dr).forEach((b) => b.addEventListener('click', async () => { if (!(await confirmDialog({ title: 'Вернуть эту версию?', text: 'Данные организации станут такими, как до выбранного изменения. Текущая версия сохранится в истории.', okText: 'Вернуть' }))) return; try { await API.post(`/organizations/${o.id}/history/${b.dataset.revert}/revert`, {}); ORG_CACHE.list = null; close(); toast('Версия восстановлена'); refresh(); } catch (e) { toast(errMsg(e), 'alert'); } })) });
  }
  async function openOrg(id) {
    let d; try { d = await API.get('/organizations/' + id); } catch (e) { toast(errMsg(e), 'alert'); return; }
    const o = d.organization; const st = Object.fromEntries(d.stats.map((s) => [s.member_status, +s.n]));
    const total = d.by_category.reduce((s, c) => s + +c.n, 0) || 1;
    openDrawer({ title: `<span class="tag">${esc(o.type_name)}</span>`,
      body: `<div><h3 style="font-size:18px">${esc(o.name)}</h3><div class="muted mt-8">${esc(o.territory_name)}${o.address ? ' · ' + esc(o.address) : ''}${o.bin ? ' · БИН ' + esc(o.bin) : ''}</div></div>
        <div class="card card-pad row-between" style="gap:10px"><div><div class="subtle" style="font-size:12px">Руководитель (директор)</div><b>${o.director_name ? esc(o.director_name) : '<span class="subtle">не указан</span>'}</b><div class="subtle" style="font-size:12px">Подставляется в заявление на удержание взносов</div></div>${d.can_set_director ? `<button class="btn btn-sm" data-director>${icon('edit', 'i-sm')}${o.director_name ? 'Изменить' : 'Указать'}</button>` : ''}</div>
        <div class="card card-pad row-between" style="gap:10px"><div><div class="subtle" style="font-size:12px">Председатель ППО</div><b>${d.admins.filter((x) => x.code === 'ppo_admin').map((x) => esc([x.last_name, x.first_name, x.middle_name].filter(Boolean).join(' '))).join(', ') || '<span class="subtle">не назначен</span>'}</b><div class="subtle" style="font-size:12px">Указывается автоматически при назначении роли</div></div>${d.can_assign ? `<button class="btn btn-sm" data-assign>${icon('key', 'i-sm')}${d.admins.some((x) => x.code === 'ppo_admin') ? 'Сменить' : 'Назначить'}</button>` : ''}</div>
        <div class="grid g-3" style="gap:10px"><div class="card" style="padding:12px"><div class="subtle" style="font-size:12px">Действующих</div><b class="num" style="font-size:20px">${st.active || 0}</b></div><div class="card" style="padding:12px"><div class="subtle" style="font-size:12px">Ожидают</div><b class="num" style="font-size:20px">${st.pending || 0}</b></div><div class="card" style="padding:12px"><div class="subtle" style="font-size:12px">Выбыли</div><b class="num" style="font-size:20px">${st.left || 0}</b></div></div>
        <div><div class="section-title">Персонал по реестру</div><div class="hbar">${d.by_category.map((c) => `<div class="hbar-row"><div class="row-between"><span>${esc(c.category)}</span><span class="num subtle">${c.n}</span></div><div class="progress"><span style="width:${(c.n / total) * 100}%"></span></div></div>`).join('') || '<p class="subtle">Нет данных</p>'}</div></div>
        <div><div class="section-title">Администраторы ППО</div><div class="card list">${d.admins.map((a) => `<div class="list-item">${avatar({ id: a.id, full_name: a.last_name + ' ' + a.first_name }, 'sm')}<div class="grow"><div class="t">${esc(a.last_name + ' ' + a.first_name + ' ' + (a.middle_name || ''))}</div><div class="s">${esc(a.role)}</div></div></div>`).join('') || empty('key', 'Администратор не назначен', d.can_assign ? 'Назначьте председателя ППО' : '')}</div></div>`,
      foot: `<a class="btn" href="#/ppo?org=${o.id}">${icon('building')}Открыть Профком</a><a class="btn" href="#/members?organization_id=${o.id}">${icon('users')}Члены профсоюза</a>${d.can_manage ? `<button class="btn" data-edit>${icon('edit')}Редактировать</button><button class="btn" data-hist>${icon('history')}История</button><button class="btn btn-danger" data-del-org>${icon('trash')}Удалить Профком</button>` : ''}`,
      onMount: (dr, close) => {
        $('[data-del-org]', dr)?.addEventListener('click', () => { close(); deleteOrg(o, (st.active || 0) + (st.pending || 0)); });
        $('[data-assign]', dr)?.addEventListener('click', () => { close(); assignRole({ org: o, chair: true }); });
        $('[data-edit]', dr)?.addEventListener('click', () => { close(); orgForm(o); });
        $('[data-hist]', dr)?.addEventListener('click', () => { close(); orgHistory(o); });
        $('[data-director]', dr)?.addEventListener('click', () => { close(); directorForm(o); });
      } });
  }
  function directorForm(o) {
    openModal({ title: 'Руководитель организации', desc: o.short_name || o.name,
      body: `<form class="stack" data-f novalidate><div class="field"><label>ФИО руководителя (директора) полностью</label><input class="input" name="director_name" value="${esc(o.director_name || '')}" placeholder="Фамилия Имя Отчество" maxlength="190"><span class="hint">Подставляется в заявления членов Профсоюза — единое написание для всех.</span></div></form>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>Сохранить</button>`,
      onMount: (m, close) => $('[data-save]', m).addEventListener('click', async () => { const form = $('[data-f]', m); try { await API.patch('/organizations/' + o.id + '/director', { director_name: form.director_name.value.trim() }); await A.reloadMe().catch(() => null); close(); toast('Руководитель указан'); if (location.hash.startsWith('#/structure')) openOrg(o.id); else refresh(); } catch (e) { showErrors(form, e); } }) });
  }
  /** «Удалить Профком»: при объединении — перевод членов профсоюза в другой Профком; история и документы сохраняются. */
  async function deleteOrg(o, count) {
    const orgs = (await zoneOrgs()).filter((x) => x.id !== o.id);
    openModal({ title: 'Удалить Профком', desc: o.name,
      body: `<div class="stack">
        <div class="callout callout-danger">${icon('alert')}<div><div class="t">Профком будет удалён из структуры</div><p>Организация пропадёт из списков, роли её администраторов будут сняты. История членства, заявки и финансы сохраняются.</p></div></div>
        ${count ? `<div class="field"><label>Члены профсоюза (${count} чел.)</label><select class="select" name="mode"><option value="move">Перевести в другой Профком (объединение)</option><option value="keep">Не переводить (Профком закрыт)</option></select></div>
        <div class="field" data-to><label>Профком, в который переводятся</label><select class="select" name="to"><option value="">— выберите —</option>${orgOptions(orgs, '')}</select></div>` : '<p class="subtle">В этом Профкоме нет действующих членов профсоюза.</p>'}
        <div class="field"><label>Для подтверждения введите слово «УДАЛИТЬ»</label><input class="input" name="confirm" autocomplete="off"></div></div>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-danger" data-ok>${icon('trash')}Удалить Профком</button>`,
      onMount: (m, close) => {
        const mode = $('[name=mode]', m); mode?.addEventListener('change', () => { $('[data-to]', m).hidden = mode.value !== 'move'; });
        $('[data-ok]', m).addEventListener('click', async (e) => {
          if ($('[name=confirm]', m).value.trim().toUpperCase() !== 'УДАЛИТЬ') { toast('Введите слово «УДАЛИТЬ»', 'alert'); return; }
          const body = {};
          if (count) { if (mode.value === 'move') { body.transfer_to = +$('[name=to]', m).value; if (!body.transfer_to) { toast('Выберите Профком для перевода', 'alert'); return; } } else body.keep_members = true; }
          busy(e.currentTarget, true);
          try { const r = await API.del('/organizations/' + o.id, body); close(); ORG_CACHE.uid = null; toast(r.moved ? `Профком удалён, переведено: ${r.moved} чел.` : 'Профком удалён'); refresh(); }
          catch (err) { toast(errMsg(err), 'alert'); busy(e.currentTarget, false); }
        });
      } });
  }
  async function orgForm(o, node, upperName, presetName) {
    const upper = (o && o.upper_name) || upperName || '';
    // «Район» — списком: районы города, в котором создаётся/находится организация
    const ids = String((o ? o.path : node && node.path) || '').split('/').filter(Boolean).map(Number);
    const parentId = o ? ids[ids.length - 2] : node ? (node.level === 'district' ? node.parent_id : node.id) : null;
    let districts = [];
    if (parentId) { try { districts = (await API.get('/ref/territories', { parent_id: parentId })).items; } catch (e) { districts = []; } }
    const cur = o ? o.territory_id : node ? node.id : '';
    // адрес хранится одной строкой «улица, № дома»; в форме — два поля
    const adr = (() => { const a = String(o?.address || '').trim(); const m = /^(.*?),\s*(?:№\s*|д\.\s*)?([^,]+)$/.exec(a); return m ? { street: m[1], house: m[2] } : { street: a, house: '' }; })();
    const terrField = districts.length ? `<div class="field"><label>Район</label><select class="select" name="territory_id">${!o && node && node.level !== 'district' ? '<option value="">— выберите район —</option>' : ''}${districts.map((t) => `<option value="${t.id}" ${+cur === +t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>`
      : `<input type="hidden" name="territory_id" value="${cur}">`;
    openModal({ title: o ? 'Изменить организацию' : 'Новая организация образования (ППО)', desc: o ? '' : (node ? node.name : ''), wide: true,
      body: `<form class="form-grid" data-f novalidate><div class="field full"><label>Полное наименование (по Уставу)</label><input class="input" name="name" value="${esc(o?.name || presetName || '')}"></div>
        <div class="field"><label>Краткое наименование</label><input class="input" name="short_name" value="${esc(o?.short_name || '')}"></div>
        ${terrField}
        <div class="field"><label>Вид организации образования</label><select class="select" name="type_id">${ref().organization_types.map((t) => `<option value="${t.id}" ${o?.type_id == t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>
        <div class="field"><label>ФИО руководителя (директора)</label><input class="input" name="director_name" value="${esc(o?.director_name || '')}"></div>
        <div class="field"><label>Улица (проспект, переулок)</label><input class="input" name="street" value="${esc(adr.street)}" placeholder="например: проспект Абая"></div><div class="field"><label>№ дома (здания)</label><input class="input" name="house" value="${esc(adr.house)}" placeholder="например: 12/1"></div>
        <div class="field"><label>Офис</label><input class="input" name="office" value="${esc(o?.office || '')}"></div>
        <div class="field"><label>БИН</label><input class="input num" name="bin" maxlength="12" value="${esc(o?.bin || '')}"></div>
        <div class="field"><label>Телефон</label><input class="input" name="phone" value="${esc(o?.phone || '')}"></div>
        <div class="field"><label>Электронная почта</label><input class="input" type="email" name="email" value="${esc(o?.email || '')}"></div>
        <div class="field full"><label>Вышестоящая организация</label><input class="input" value="${esc(upper)}" readonly tabindex="-1"><span class="hint">Определяется автоматически по структуре Профсоюза.</span></div>
        <p class="hint full">Председатель ППО указывается автоматически, когда Горком назначает ему роль «Председатель / администратор ППО».</p></form>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>${o ? 'Сохранить' : 'Добавить'}</button>`,
      onMount: (m, close) => $('[data-save]', m).addEventListener('click', async () => { const form = $('[data-f]', m); const f = Object.fromEntries(new FormData(form)); if (!f.territory_id) { toast('Выберите район', 'alert'); return; }
        f.address = [f.street.trim(), f.house.trim() ? '№ ' + f.house.trim().replace(/^№\s*/, '') : ''].filter(Boolean).join(', '); delete f.street; delete f.house; try { o ? await API.patch('/organizations/' + o.id, f) : await API.post('/organizations', f); ORG_CACHE.list = null; close(); toast(o ? 'Изменения сохранены' : 'Организация добавлена'); refresh(); } catch (e) { showErrors(form, e); } }) });
  }
  function addTerritory(node, d) {
    // поправки 22.12: при создании региона в «Тип» есть «Филиал» и «Профком» ЦК — они попадают в свои разделы
    const root = (k) => ((d && d.children) || []).find((c) => c.kind === k);
    const lv = !node ? [['region', 'oblast', 'Область'], ['region', 'city_republican', 'Город республиканского значения'], ...(root('branches') ? [['city', 'branch', 'Филиал ЦК']] : []), ...(root('central_ppo') ? [['ppo', 'ppo', 'Профком ЦК (ППО)']] : [])] : node.kind === 'branches' ? [['city', 'branch', 'Филиал']] : node.kind === 'branch' ? [['district', 'district', 'Подразделение']] : node.level === 'region' ? [['city', 'city_regional', 'Город'], ['district', 'district', 'Район']] : [['district', 'district', 'Район'], ['city', 'city_district', 'Город районного значения']];
    openModal({ title: node ? (node.kind === 'branches' ? 'Новый филиал ЦК' : 'Новый уровень в «' + node.name + '»') : 'Добавить в структуру', body: `<form class="stack" data-f><div class="field"><label>Тип</label><select class="select" name="t">${lv.map(([l, k, n]) => `<option value="${l}:${k}">${n}</option>`).join('')}</select></div><div class="field"><label>Название</label><input class="input" name="name" placeholder="${node && node.kind !== 'branches' ? 'Например, район Есиль' : ''}"></div></form>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>Добавить</button>`,
      onMount: (m, close) => $('[data-save]', m).addEventListener('click', async () => { const form = $('[data-f]', m); const [level, kind] = form.t.value.split(':');
        if (kind === 'ppo') { const nm = form.name.value.trim(); close(); orgForm(null, root('central_ppo'), me().union_org && me().union_org.short_name, nm); return; }
        const parent = node ? node.id : kind === 'branch' ? root('branches').id : null;
        try { await API.post('/territories', { name: form.name.value, level, kind, parent_id: parent }); close(); toast(kind === 'branch' ? 'Филиал добавлен' : 'Уровень добавлен'); refresh(); } catch (e) { showErrors(form, e); } }) });
  }

  /* ================================================================
     Профком: «админка» ППО. Председатель ППО видит свою организацию,
     Горком — любую ППО своей зоны целиком (профиль, члены, заявки, финансы).
     ================================================================ */
  const pkState = { org: null, district: '', region: '', type: '' };
  /** Районы для фильтра: у города республиканского значения — районы самого города. */
  async function districtsOf(regionId) {
    if (!regionId) return [];
    let items = (await API.get('/ref/territories', { parent_id: regionId })).items;
    if (items.length === 1 && items[0].kind === 'city_republican') items = (await API.get('/ref/territories', { parent_id: items[0].id })).items;
    return items.map((t) => [t.id, t.name]).sort((a, b) => String(a[1]).localeCompare(String(b[1]), 'ru'));
  }
  const ownPpo = () => { const r = me().roles.find((x) => x.code === 'ppo_admin' && x.scope_type === 'organization'); return r ? +r.scope_id : null; };
  pages.ppo = {
    title: 'Профком', perm: ['members.manage', 'structure.view'],
    async load(ctx) {
      if (ctx.query.org) pkState.org = +ctx.query.org;
      await A.loadRef();
      // поправки 18.12: Горком — Район → Организация образования → ППО; ЦК — Область → Район → Организация образования → ППО
      const upper = can('structure.view') && !ownPpo();
      const central = me().roles.some((r) => r.scope_type === 'global');
      let regions = [], districts = [], orgs = [];
      if (upper && central) {
        regions = (await API.get('/ref/territories')).items.filter((t) => t.kind !== 'branches').sort((a, b) => regionOrder(a) - regionOrder(b));
        districts = await districtsOf(pkState.region);
        orgs = pkState.region ? (await API.get('/organizations', { territory_id: pkState.district || pkState.region })).items : [];
      } else if (upper) {
        const all = await zoneOrgs(); districts = await zoneDistricts(all);
        orgs = pkState.district ? (await API.get('/organizations', { territory_id: pkState.district })).items : all;
      }
      if (!upper) pkState.org = ownPpo() || (me().organization && me().organization.id);
      if (upper && pkState.org && !orgs.some((o) => o.id === pkState.org) && !ctx.query.org) pkState.org = null;
      if (!pkState.org) return { orgs, upper, central, regions, districts };
      const year = new Date().getFullYear();
      const [org, req, fin] = await Promise.all([API.get('/organizations/' + pkState.org),
        API.get('/requests', { scope: 'org', organization_id: pkState.org, status: 'open' }).catch(() => ({ items: [] })),
        API.get('/finance/summary', { unit: 'organization:' + pkState.org, from: year + '-01-01', to: year + '-12-31' }).catch(() => null)]);
      return { orgs, upper, central, regions, districts, org, openReq: req.items.length, fin };
    },
    render(ctx, d) {
      const districts = d.districts;
      const typeName = (id) => (ref().organization_types.find((t) => +t.id === +id) || {}).name;
      const shown = d.orgs.filter((o) => !pkState.type || (o.type_name || typeName(o.type_id)) === typeName(pkState.type));
      const off = d.central && !pkState.region;
      const fld = (label, inner, grow = 1) => `<div class="field" style="min-width:200px;flex:${grow}"><label>${label}</label>${inner}</div>`;
      const picker = d.upper ? `<div class="card card-pad row wrap" style="gap:10px;margin-bottom:16px">
        ${d.central ? fld('Область', `<select class="select" data-region><option value="">— выберите область —</option>${d.regions.map((t) => `<option value="${t.id}" ${+pkState.region === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>`) : ''}
        ${fld('Район', `<select class="select" data-district ${d.central && !pkState.region ? 'disabled' : ''}><option value="">Все районы</option>${districts.map(([id, n]) => `<option value="${id}" ${+pkState.district === +id ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`)}
        </div>
        ${off ? '' : `<div class="card card-pad" style="margin-bottom:16px"><div class="field-label">Организация образования</div>${typeChips(d.orgs, pkState.type, 'data-type')}
          <div class="field-label mt-16">Первичная профсоюзная организация <span class="subtle">· ${shown.length}</span></div>${ppoTiles(shown, pkState.org)}</div>`}` : '';
      if (!d.org) return `${head('Профком', 'Профиль, члены профсоюза, заявки и финансы первичной профсоюзной организации')}${picker}<div class="card">${empty('building', 'Выберите ППО', d.central ? 'Выберите область, район и вид организации образования — затем ППО' : 'Горком видит профиль, членов, заявки и финансы любой ППО своей зоны')}</div>`;
      const o = d.org.organization; const st = Object.fromEntries(d.org.stats.map((x) => [x.member_status, +x.n]));
      const chairs = d.org.admins.filter((a) => a.code === 'ppo_admin');
      const fin = d.fin; const total = d.org.by_category.reduce((a, c) => a + +c.n, 0) || 1;
      const tile = (href, ic, title, value, sub, color) => `<a class="card stat clickable-card" href="${href}"><div class="stat-label"><span class="stat-icon" ${color ? `style="background:var(--${color}-soft);color:var(--${color})"` : ''}>${icon(ic)}</span>${title}</div><div class="stat-value">${value}</div><div class="stat-foot">${sub}${icon('chevron-right', 'i-sm')}</div></a>`;
      return `${head('Профком', esc(o.name))}${picker}
        <div class="grid g-4">
          ${tile('#/members?organization_id=' + o.id, 'users', 'Члены профсоюза', st.active || 0, (st.pending ? st.pending + ' ожидают приёма · ' : '') + 'открыть список')}
          ${tile('#/requests?scope=org&organization_id=' + o.id, 'inbox', 'Заявки в работе', d.openReq, 'все заявки ППО по годам', 'amber')}
          ${fin ? tile('#/finance?unit=organization:' + o.id, 'wallet', 'Остаток кассы', money(fin.total.balance), 'с начала года: +' + money(fin.period.income) + ' / −' + money(fin.period.expense), 'green') : tile('#/finance', 'wallet', 'Финансы', '—', 'нет доступа', 'green')}
          ${tile('#/requests?scope=org&organization_id=' + o.id + '&type=aid', 'heart', 'Матпомощь', '', 'заявки и выплаты', 'rose')}
        </div>
        <div class="row wrap mt-16" style="gap:8px">
          <a class="btn" href="#/members?organization_id=${o.id}">${icon('users')}Члены профсоюза</a>
          ${fin ? `<a class="btn" href="#/finance?unit=organization:${o.id}">${icon('wallet')}Финансы</a>` : ''}
          <a class="btn" href="#/analytics?organization_id=${o.id}">${icon('chart')}Аналитика</a>
          <a class="btn" href="#/requests?scope=org&organization_id=${o.id}">${icon('inbox')}Заявки по годам</a>
        </div>
        ${committeeCard(d.org)}
        <div class="grid g-wide mt-16">
          <div class="card"><div class="card-head"><h3>Профиль ППО</h3>${d.org.can_manage ? `<button class="btn btn-sm" data-edit>${icon('edit', 'i-sm')}Изменить</button>` : ''}</div><div class="card-body">
            <dl class="kv"><dt>Наименование</dt><dd>${esc(o.name)}</dd>${o.short_name ? `<dt>Краткое</dt><dd>${esc(o.short_name)}</dd>` : ''}<dt>Вид организации</dt><dd>${esc(o.type_name)}</dd><dt>Вышестоящая организация</dt><dd>${esc(o.upper_name || '—')}</dd><dt>Район</dt><dd>${esc(o.territory_name)}</dd><dt>Адрес</dt><dd>${o.address ? esc(o.address) : '<span class="subtle">не указан</span>'}</dd>${o.bin ? `<dt>БИН</dt><dd class="num">${esc(o.bin)}</dd>` : ''}
              <dt>Руководитель</dt><dd>${o.director_name ? esc(o.director_name) : '<span class="subtle">не указан</span>'}${d.org.can_set_director ? ` <button class="btn btn-sm btn-ghost" data-director>${icon('edit', 'i-sm')}${o.director_name ? 'Изменить' : 'Указать'}</button>` : ''}</dd>
              <dt>Председатель ППО</dt><dd>${chairs.length ? chairs.map((a) => esc([a.last_name, a.first_name, a.middle_name].filter(Boolean).join(' '))).join('<br>') : '<span class="subtle">не назначен</span>'}${d.org.can_assign ? ` <button class="btn btn-sm btn-ghost" data-assign>${icon('key', 'i-sm')}${chairs.length ? 'Сменить' : 'Назначить'}</button>` : ''}<div class="subtle" style="font-size:12px">Назначается Горкомом: ${chairs.length ? 'указан' : 'будет указан'} автоматически при назначении роли</div></dd></dl></div></div>
          <div class="card"><div class="card-head"><h3>Состав по реестру должностей</h3></div><div class="card-body"><div class="hbar">${d.org.by_category.map((c) => `<div class="hbar-row"><div class="row-between"><span>${esc(c.category)}</span><span class="num subtle">${c.n}</span></div><div class="progress"><span style="width:${(c.n / total) * 100}%"></span></div></div>`).join('') || '<p class="subtle">Нет данных</p>'}</div>
            <div class="grid g-3 mt-16 mini-stats" style="gap:10px"><div class="card" style="padding:12px"><div class="subtle" style="font-size:12px">Действующих</div><b class="num" style="font-size:20px">${st.active || 0}</b></div><div class="card" style="padding:12px"><div class="subtle" style="font-size:12px">Ожидают</div><b class="num" style="font-size:20px">${st.pending || 0}</b></div><div class="card" style="padding:12px"><div class="subtle" style="font-size:12px">Выбыли</div><b class="num" style="font-size:20px">${st.left || 0}</b></div></div></div></div>
        </div>`;
    },
    mount(root, ctx, d) {
      if (ctx.query.org) setHashSilently('#/ppo');
      $('[data-region]', root)?.addEventListener('change', (e) => { pkState.region = e.target.value; pkState.district = ''; pkState.org = null; refresh(); });
      $('[data-district]', root)?.addEventListener('change', (e) => { pkState.district = e.target.value; pkState.org = null; refresh(); });
      $$('[data-type]', root).forEach((b) => b.addEventListener('click', () => { pkState.type = b.dataset.type; refresh(); }));
      $$('[data-ppo]', root).forEach((b) => b.addEventListener('click', () => { pkState.org = +b.dataset.ppo; refresh(); }));
      bindPpoSearch(root);
      if (!d.org) return;
      const o = d.org.organization;
      $('[data-edit]', root)?.addEventListener('click', () => orgForm(o));
      $('[data-director]', root)?.addEventListener('click', () => directorForm(o));
      $('[data-assign]', root)?.addEventListener('click', () => assignRole({ org: o, chair: true }));
      $$('[data-ctab]', root).forEach((b) => b.addEventListener('click', () => { pkState.ctab = b.dataset.ctab; $$('[data-ctab]', root).forEach((x) => x.classList.toggle('active', x === b)); $$('[data-cpane]', root).forEach((x) => { x.hidden = x.dataset.cpane !== b.dataset.ctab; }); }));
      $$('[data-cadd]', root).forEach((b) => b.addEventListener('click', () => assignRole({ org: o, role: b.dataset.cadd })));
    },
  };
  /** Состав Профкома (ответ заказчика 14.12): председатель — первым, остальные по алфавиту. Роли — только статус. */
  const COMMITTEE = [
    ['committee', 'Члены Профкома', ['ppo_admin', 'ppo_committee'], 'ppo_committee'],
    ['revision', 'Члены Ревкома', ['revision_chair', 'revision_member'], 'revision_member'],
    ['inspector', 'Техинспектор по ОТ', ['labor_inspector'], 'labor_inspector'],
  ];
  function committeeCard(org) {
    const cur = pkState.ctab || 'committee';
    const fio = (a) => [a.last_name, a.first_name, a.middle_name].filter(Boolean).join(' ');
    const pane = ([key, , codes, addRole]) => {
      const seen = new Set();
      const list = org.admins.filter((a) => codes.includes(a.code) && !seen.has(a.code + ':' + a.id) && seen.add(a.code + ':' + a.id))
        .sort((x, y) => codes.indexOf(x.code) - codes.indexOf(y.code) || fio(x).localeCompare(fio(y), 'ru'));
      const add = org.can_assign ? `<div class="mt-8">${codes.length > 1 && key === 'revision' && !list.some((a) => a.code === 'revision_chair') ? `<button class="btn btn-sm" data-cadd="revision_chair">${icon('plus', 'i-sm')}Председатель Ревкома</button> ` : ''}<button class="btn btn-sm" data-cadd="${addRole}">${icon('plus', 'i-sm')}${key === 'inspector' ? 'Назначить' : 'Добавить'}</button></div>` : '';
      return `<div data-cpane="${key}" ${key === cur ? '' : 'hidden'}>${list.length ? `<div class="list">${list.map((a, i) => `<div class="list-item">${avatar({ id: a.id, full_name: fio(a) }, 'sm')}<div class="grow"><div class="t">${i + 1}. ${esc(fio(a))}</div><div class="s">${esc(a.role)}</div></div></div>`).join('')}</div>` : '<p class="subtle">Пока никто не назначен.</p>'}${add}</div>`;
    };
    return `<div class="card mt-16"><div class="card-head"><h3>Состав Профкома</h3><div class="segmented">${COMMITTEE.map(([k, t]) => `<button class="${k === cur ? 'active' : ''}" data-ctab="${k}">${t}</button>`).join('')}</div></div>
      <div class="card-body">${COMMITTEE.map(pane).join('')}</div></div>`;
  }

  /* ================================================================
     Администраторы (роли)
     ================================================================ */
  pages.admins = {
    title: 'Администраторы', perm: 'roles.assign',
    load: async () => { const [a, r] = await Promise.all([API.get('/role-assignments'), API.get('/roles')]); return { items: a.items, roles: r.roles }; },
    render(ctx, d) {
      return `${head('Администраторы', (!me().is_super && me().roles.some((r) => r.scope_type === 'global')) ? 'Роли и права в системе. Входы Админ-1 и Админ-2 профорганизаций выдаёт главный администратор системы.' : 'Роли назначает только Горком (и вышестоящий уровень). Председатель Профкома, члены Профкома и Ревизионной комиссии, технический инспектор по охране труда, бухгалтер Горкома.', (!me().is_super && me().roles.some((r) => r.scope_type === 'global')) ? '' : `<button class="btn btn-primary" data-assign-chair>${icon('plus')}Назначение роли</button>`)}
      ${(!me().is_super && me().roles.some((r) => r.scope_type === 'global')) ? '' : `<div class="card"><div class="table-wrap"><table class="table"><thead><tr><th>Сотрудник</th><th>Роль</th><th class="hide-m">Зона</th><th></th></tr></thead><tbody>
        ${d.items.filter((a) => !me().is_super || a.scope_type === 'organization').map((a) => `<tr><td><div class="cell-user">${avatar({ id: a.user_id, full_name: a.full_name }, 'sm')}<div class="t">${esc(a.full_name)}</div></div></td><td><span class="tag">${esc(a.role)}</span></td><td class="hide-m subtle">${esc(a.scope_name)}</td><td style="text-align:right">${a.user_id !== me().id ? `<button class="btn btn-sm btn-danger" data-revoke="${a.id}">Снять</button>` : '<span class="subtle" style="font-size:12px">вы</span>'}</td></tr>`).join('') || `<tr><td colspan="4">${empty('key', 'Назначений нет', '')}</td></tr>`}
      </tbody></table></div></div>`}
      <div class="section-title ${(!me().is_super && me().roles.some((r) => r.scope_type === 'global')) ? '' : 'mt-24'}">Роли и права</div><div class="grid g-3">${d.roles.filter((r) => r.code !== 'member').map((r) => `<div class="card card-pad"><b>${esc(r.name)}</b><div class="subtle" style="font-size:12.5px;margin:2px 0 10px">Уровень: ${{ global: 'республика', territory: 'территория (город, область)', organization: 'ППО', any: 'любая касса — ППО, территория или республика' }[r.scope_type]}</div><ul class="perm-list">${r.permissions.map((p) => `<li>${icon('check', 'i-sm')}${esc(p.name)}</li>`).join('')}</ul></div>`).join('')}</div>`;
    },
    mount(root, ctx, d) {
      $('[data-assign]', root)?.addEventListener('click', () => assignRole({}));
      $('[data-assign-chair]', root)?.addEventListener('click', () => assignRole({ chair: true }));
      $$('[data-revoke]', root).forEach((b) => b.addEventListener('click', async () => { if (!(await confirmDialog({ title: 'Снять роль?', text: 'Пользователь потеряет связанные права.', okText: 'Снять', danger: true }))) return; try { await API.del('/role-assignments/' + b.dataset.revoke); toast('Роль снята'); refresh(); } catch (e) { toast(errMsg(e), 'alert'); } }));
    },
  };
  /** Назначение роли: кому, какую, где. Сервер дополнительно проверяет зону и уровень. */
  async function assignRole({ user, org, chair, role: preRole }) {
    const my = Math.max(...me().roles.filter((r) => r.code !== 'member').map((r) => r.level), 0);
    const roles = (await API.get('/roles')).roles.filter((r) => r.code !== 'member' && r.level < my);
    if (!roles.length) { toast('В вашей зоне нет ролей для назначения: администраторов ППО назначает городской профсоюз', 'alert'); return; }
    const orgs = await zoneOrgs(); const districts = await zoneDistricts(orgs);
    const terrs = me().roles.filter((r) => ['city_admin', 'city_viewer', 'republic_admin', 'republic_viewer'].includes(r.code));
    openModal({ title: 'Назначение роли', wide: true,
      body: `<form class="stack" data-f novalidate>
        <div class="field"><label>Сотрудник (действующий член профсоюза)</label><div data-user></div></div>
        <div class="field"><label>Роль</label><select class="select" name="role">${roles.map((r) => `<option value="${r.code}" data-scope="${r.scope_type}" ${(preRole ? r.code === preRole : (chair || !user) && r.code === 'ppo_admin') ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></div>
        <div class="form-grid" data-scope-org style="gap:12px">
          ${org ? '' : `<div class="field"><label>Вид организации</label><select class="select" name="otype"><option value="">Все виды</option>${ref().organization_types.map((t) => `<option value="${t.id}" ${t.id === 2 ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>
          <div class="field"><label>Район</label><select class="select" name="odistrict"><option value="">Все районы</option>${districts.map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join('')}</select></div>`}
          <div class="field full"><label>Организация (ППО)</label><select class="select" name="org">${orgOptions(org ? orgs.filter((o) => o.id === org.id) : orgs.filter((o) => +o.type_id === 2), org ? org.id : user ? user.organization_id : '')}</select></div></div>
        <div class="field" data-scope-terr hidden><label>Территория</label><div data-terr></div>${terrs.some((r) => r.scope_type === 'territory') ? '<span class="hint">Только в пределах вашей территории.</span>' : ''}</div>
        <div class="field" data-scope-fin hidden><label>Касса</label><select class="select" name="fin"><option value="organization">Касса ППО (выбранная выше организация)</option>${terrs.map((r) => `<option value="${r.scope_type}:${r.scope_id || ''}">${esc(r.scope_type === 'global' ? 'Республиканская касса' : 'Касса: ' + r.scope_name)}</option>`).join('')}</select></div>
        <div class="callout">${icon('shield')}<div><p>Финансы ППО ведёт председатель (администратор) ППО — отдельная финансовая роль не назначается.</p></div></div></form>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>Назначить</button>`,
      onMount: async (m, close) => {
        const form = $('[data-f]', m);
        const uc = combo($('[data-user]', m), { name: 'user_id', placeholder: 'ФИО или телефон…', label: (x) => x.full_name, render: (x) => `<div>${esc(x.full_name)}</div><div class="subtle" style="font-size:12px">${esc(x.organization || '')} · ${esc(x.position || '')}</div>`,
          fetch: async (q) => (await API.get('/members', { q, status: 'active', per_page: 20, organization_id: org ? org.id : (!$('[data-scope-org]', m).hidden && form.org.value) || undefined })).items, value: user || null });
        let terrId = null; let picker = null;
        const sync = async () => {
          const scope = form.role.selectedOptions[0]?.dataset.scope;
          $('[data-scope-org]', m).hidden = !(scope === 'organization' || (scope === 'any' && form.fin.value === 'organization'));
          $('[data-scope-terr]', m).hidden = scope !== 'territory';
          $('[data-scope-fin]', m).hidden = scope !== 'any';
          if (scope === 'territory' && !picker) picker = await territoryPicker($('[data-terr]', m), (t) => { terrId = t; });
        };
        form.role.addEventListener('change', sync); form.fin.addEventListener('change', sync); sync();
        // фильтр организаций: по умолчанию — школы
        const refilter = () => { if (!form.otype) return; const list = orgs.filter((o) => (!form.otype.value || +o.type_id === +form.otype.value) && (!form.odistrict.value || +o.territory_id === +form.odistrict.value)); form.org.innerHTML = list.length ? orgOptions(list, '') : '<option value="">Нет организаций</option>'; };
        form.otype?.addEventListener('change', refilter); form.odistrict?.addEventListener('change', refilter);
        $('[data-save]', m).addEventListener('click', async () => {
          const u = uc.get(); if (!u) { toast('Выберите сотрудника', 'alert'); return; }
          const scope = form.role.selectedOptions[0].dataset.scope; let body = { user_id: u.id, role: form.role.value };
          if (scope === 'organization') body = { ...body, scope_type: 'organization', scope_id: form.org.value };
          else if (scope === 'territory') body = { ...body, scope_type: 'territory', scope_id: terrId };
          else if (scope === 'global') body = { ...body, scope_type: 'global' };
          else body = { ...body, ...(form.fin.value === 'organization' ? { scope_type: 'organization', scope_id: form.org.value } : scopeBody(form.fin.value)) };
          try { await API.post('/role-assignments', body); close(); toast('Роль назначена'); refresh(); } catch (e) { toast(errMsg(e), 'alert'); }
        });
      } });
  }

  /* ================================================================
     Финансы
     ================================================================ */
  const fnState = { unit: '', from: '', to: '', type: '', cat: '', q: '', period: '12m' };
  const periodRange = (p) => { const t = new Date(); const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; if (p === 'month') return [iso(new Date(t.getFullYear(), t.getMonth(), 1)), iso(t)]; if (p === 'year') return [t.getFullYear() + '-01-01', iso(t)]; if (p === 'all') return ['2000-01-01', iso(t)]; const s = new Date(t.getFullYear(), t.getMonth() - 11, 1); return [iso(s), iso(t)]; };
  pages.finance = {
    title: 'Финансы', perm: ['finance.view', 'finance.audit'], parent: () => (can('finance.view') ? null : ['ppo', 'Профком']),
    async load(ctx) {
      if (ctx.query.unit) fnState.unit = ctx.query.unit;
      const units = can('finance.view') ? (await API.get('/finance/units')).items : [];
      // Горком: просмотр кассы ППО своей зоны (только чтение) — касса выбирается в разделе «Профком»
      const m = /^organization:(\d+)$/.exec(fnState.unit || '');
      if (m && !units.some((u) => u.key === fnState.unit) && can('finance.audit')) {
        const o = (await zoneOrgs()).find((x) => x.id === +m[1]);
        if (o) units.push({ key: fnState.unit, type: 'organization', id: o.id, name: 'Касса ППО: ' + (o.short_name || o.name), can_manage: false, audit: true });
      }
      if (!fnState.unit || !units.some((u) => u.key === fnState.unit)) fnState.unit = units[0] && units[0].key;
      if (!fnState.unit) return { noUnit: true };
      if (fnState.period !== 'custom') [fnState.from, fnState.to] = periodRange(fnState.period);
      const [cats, sum, tx] = await Promise.all([API.get('/finance/categories'), API.get('/finance/summary', { unit: fnState.unit, from: fnState.from, to: fnState.to }),
        API.get('/finance/transactions', { unit: fnState.unit, from: fnState.from, to: fnState.to, type: fnState.type, category_id: fnState.cat, q: fnState.q })]);
      return { units, cats: cats.items, sum, tx: tx.items, unit: units.find((u) => u.key === fnState.unit) };
    },
    render(ctx, d) {
      if (d.noUnit) return `${head('Финансы', 'Кассы первичных профсоюзных организаций')}<div class="card">${empty('wallet', 'Выберите ППО', 'Финансы ППО открываются из раздела «Профком»: выберите организацию и нажмите «Остаток кассы».')}<div style="text-align:center;padding:0 0 24px"><a class="btn btn-primary" href="#/ppo">${icon('building')}Открыть «Профком»</a></div></div>`;
      const s = d.sum; const exp = s.by_category.filter((c) => c.type === 'expense'); const inc = s.by_category.filter((c) => c.type === 'income');
      const maxE = Math.max(1, ...exp.map((c) => c.sum)); const maxI = Math.max(1, ...inc.map((c) => c.sum));
      const lbl = (ym) => A.MONTHS[+ym.slice(5, 7) - 1];
      return `${head('Финансы', 'Поступления и расходы кассы. Все показатели рассчитываются по операциям в базе данных.', `${d.units.length > 1 ? `<select class="select" data-unit>${d.units.map((u) => `<option value="${esc(u.key)}" ${u.key === fnState.unit ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select>` : `<span class="tag" style="height:36px">${icon('coins', 'i-sm')}&nbsp;${esc(d.unit.name)}</span>`}${d.unit.can_manage ? `<button class="btn btn-primary" data-add>${icon('plus')}Операция</button>` : ''}`)}
      <div class="grid g-4">
        <div class="card stat"><div class="stat-label"><span class="stat-icon" style="background:var(--green-soft);color:var(--green)">${icon('arrow-down')}</span>Поступления (всего)</div><div class="stat-value">${money(s.total.income)}</div><div class="stat-foot">за месяц: ${money(s.month.income)}</div></div>
        <div class="card stat"><div class="stat-label"><span class="stat-icon" style="background:var(--rose-soft);color:var(--rose)">${icon('arrow-up')}</span>Расходы (всего)</div><div class="stat-value">${money(s.total.expense)}</div><div class="stat-foot">за месяц: ${money(s.month.expense)}</div></div>
        <div class="card stat"><div class="stat-label"><span class="stat-icon">${icon('wallet')}</span>Текущий остаток</div><div class="stat-value" style="color:${s.total.balance < 0 ? 'var(--rose)' : ''}">${money(s.total.balance)}</div><div class="stat-foot">поступления − расходы</div></div>
        <div class="card stat"><div class="stat-label"><span class="stat-icon" style="background:var(--blue-soft);color:var(--blue)">${icon('calendar')}</span>За выбранный период</div><div class="stat-value" style="font-size:20px">${s.period.income - s.period.expense >= 0 ? '+' : ''}${money(s.period.income - s.period.expense)}</div><div class="stat-foot">${s.period.count} ${plural(s.period.count, 'операция', 'операции', 'операций')}</div></div>
      </div>
      <div class="segmented mt-16">${[['month', 'Месяц'], ['year', 'С начала года'], ['12m', '12 месяцев'], ['all', 'Всё время'], ['custom', 'Период']].map(([k, l]) => `<button class="${fnState.period === k ? 'active' : ''}" data-period="${k}">${l}</button>`).join('')}</div>
      ${fnState.period === 'custom' ? `<div class="row mt-8" style="gap:8px"><input class="input" type="date" data-from value="${fnState.from}" style="width:auto"><span class="subtle">—</span><input class="input" type="date" data-to value="${fnState.to}" style="width:auto"></div>` : ''}
      <div class="grid g-wide mt-16">
        <div class="card"><div class="card-head"><h3>Динамика поступлений и расходов</h3><div class="legend"><span><i style="background:var(--chart-1)"></i>Поступления</span><span><i style="background:var(--chart-4)"></i>Расходы</span></div></div><div class="card-body">${s.series.length ? chart({ type: 'bar', labels: s.series.map((x) => lbl(x.month)), series: [{ label: 'Поступления', values: s.series.map((x) => x.income), color: 'var(--chart-1)' }, { label: 'Расходы', values: s.series.map((x) => x.expense), color: 'var(--chart-4)' }], height: 240, tipFormat: money }) : empty('chart', 'Нет данных', '')}</div></div>
        <div class="card"><div class="card-head"><h3>Расходы по категориям</h3></div><div class="card-body"><div class="hbar">${exp.map((c, i) => `<div class="hbar-row"><div class="row-between"><span>${esc(c.category)}</span><span class="num subtle">${money(c.sum)}</span></div><div class="progress" style="height:8px"><span style="width:${(c.sum / maxE) * 100}%;background:var(--chart-${(i % 5) + 2})"></span></div></div>`).join('') || '<p class="subtle">Расходов за период нет</p>'}</div>
          ${inc.length ? `<div class="section-title mt-24">Поступления по категориям</div><div class="hbar">${inc.map((c) => `<div class="hbar-row"><div class="row-between"><span>${esc(c.category)}</span><span class="num subtle">${money(c.sum)}</span></div><div class="progress" style="height:8px"><span style="width:${(c.sum / maxI) * 100}%"></span></div></div>`).join('')}</div>` : ''}</div></div>
      </div>
      <div class="card mt-16"><div class="toolbar">
        <div class="segmented">${[['', 'Все'], ['income', 'Поступления'], ['expense', 'Расходы']].map(([k, l]) => `<button class="${fnState.type === k ? 'active' : ''}" data-type="${k}">${l}</button>`).join('')}</div><span style="flex:1"></span>
        <select class="select" data-cat><option value="">Все категории</option>${d.cats.filter((c) => !fnState.type || c.type === fnState.type).map((c) => `<option value="${c.id}" ${+fnState.cat === +c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
        <div class="input-icon">${icon('search')}<input class="input" data-q placeholder="Назначение, комментарий" value="${esc(fnState.q)}"></div>
        <button class="btn btn-sm" data-export>${icon('download', 'i-sm')}PDF</button>${d.unit.can_manage ? `<button class="btn btn-sm" data-cat-add>${icon('plus', 'i-sm')}Категория</button>` : ''}
      </div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Дата</th><th>Назначение</th><th class="hide-m">Категория</th><th style="text-align:right">Сумма</th><th class="hide-m">Внёс</th><th></th></tr></thead><tbody>
        ${d.tx.map((t) => `<tr><td class="num">${dateRu(t.op_date)}</td><td><div style="font-weight:500">${esc(t.purpose)}</div>${t.comment ? `<div class="subtle" style="font-size:12px">${esc(t.comment)}</div>` : ''}</td><td class="hide-m subtle">${esc(t.category)}</td><td class="num" style="text-align:right;font-weight:600;color:${t.type === 'income' ? 'var(--green)' : 'var(--rose)'}">${t.type === 'income' ? '+' : '−'}${money(t.amount)}</td><td class="hide-m subtle">${esc(t.author || '')}</td><td style="text-align:right">${d.unit.can_manage ? `<button class="icon-btn" data-menu="${t.id}" aria-label="Действия">${icon('more')}</button>` : ''}</td></tr>`).join('') || `<tr><td colspan="6">${empty('coins', 'Операций нет', d.unit.can_manage ? 'Добавьте первое поступление или расход' : 'За выбранный период операций нет')}</td></tr>`}
      </tbody></table></div></div>`;
    },
    mount(root, ctx, d) {
      if (d.noUnit) return;
      if (ctx.query.unit) setHashSilently('#/finance');
      $('[data-unit]', root)?.addEventListener('change', (e) => { fnState.unit = e.target.value; refresh(); });
      $$('[data-period]', root).forEach((b) => b.addEventListener('click', () => { fnState.period = b.dataset.period; refresh(); }));
      $('[data-from]', root)?.addEventListener('change', (e) => { fnState.from = e.target.value; refresh(); });
      $('[data-to]', root)?.addEventListener('change', (e) => { fnState.to = e.target.value; refresh(); });
      $$('[data-type]', root).forEach((b) => b.addEventListener('click', () => { fnState.type = b.dataset.type; fnState.cat = ''; refresh(); }));
      $('[data-cat]', root).addEventListener('change', (e) => { fnState.cat = e.target.value; refresh(); });
      const qi = $('[data-q]', root); qi.addEventListener('input', A.debounce(() => { fnState.q = qi.value; refresh().then(() => { const n = $('[data-q]'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }); }, 300));
      $('[data-add]', root)?.addEventListener('click', () => txForm(null, d.cats));
      $('[data-cat-add]', root)?.addEventListener('click', () => catForm());
      $('[data-export]', root).addEventListener('click', () => { const inc = d.tx.filter((t) => t.type === 'income').reduce((a, t) => a + +t.amount, 0), ex = d.tx.filter((t) => t.type === 'expense').reduce((a, t) => a + +t.amount, 0);
        A.exportPdf('Финансы: ' + d.unit.name, { subtitle: `Период: ${dateRu(fnState.from)} — ${dateRu(fnState.to)}`, columns: [{ label: 'Дата' }, { label: 'Тип' }, { label: 'Категория' }, { label: 'Назначение' }, { label: 'Сумма', right: true }, { label: 'Комментарий' }, { label: 'Внёс' }],
          rows: d.tx.map((t) => [dateRu(t.op_date), t.type === 'income' ? 'Поступление' : 'Расход', t.category, t.purpose, (t.type === 'income' ? '+' : '−') + money(t.amount), t.comment || '', t.author || '']),
          note: `Поступления: ${money(inc)} · Расходы: ${money(ex)} · Итого за период: ${money(inc - ex)}` }); });
      $$('[data-menu]', root).forEach((b) => b.addEventListener('click', () => { const t = d.tx.find((x) => x.id === +b.dataset.menu); openMenu(b, [
        { label: 'Редактировать', icon: 'edit', action: () => txForm(t, d.cats) },
        { label: 'Удалить', icon: 'trash', danger: true, action: async () => { if (!(await confirmDialog({ title: 'Удалить операцию?', text: `${t.purpose} — ${money(t.amount)}. Операция исчезнет из учёта; запись останется в журнале действий.`, okText: 'Удалить', danger: true }))) return; try { await API.del('/finance/transactions/' + t.id); toast('Операция удалена'); refresh(); } catch (e) { toast(errMsg(e), 'alert'); } } },
      ]); }));
    },
  };
  function txForm(t, cats) {
    const n0 = new Date(); const today = `${n0.getFullYear()}-${String(n0.getMonth() + 1).padStart(2, '0')}-${String(n0.getDate()).padStart(2, '0')}`;
    openModal({ title: t ? 'Редактировать операцию' : 'Новая операция', wide: true,
      body: `<form class="form-grid" data-f novalidate><div class="field full"><div class="segmented" data-tt>${[['income', 'Поступление'], ['expense', 'Расход']].map(([k, l]) => `<button type="button" class="${(t ? t.type : 'income') === k ? 'active' : ''}" data-v="${k}">${l}</button>`).join('')}</div><input type="hidden" name="type" value="${t ? t.type : 'income'}"></div>
        <div class="field"><label>Сумма, ₸</label><input class="input num" name="amount" inputmode="decimal" value="${t ? t.amount : ''}"></div><div class="field"><label>Дата операции</label><input class="input" type="date" name="op_date" value="${t ? t.op_date : today}"></div>
        <div class="field full"><label>Категория</label><select class="select" name="category_id"></select></div>
        <div class="field full"><label>Назначение платежа</label><input class="input" name="purpose" value="${esc(t?.purpose || '')}"></div>
        <div class="field full"><label>Комментарий</label><textarea class="textarea" name="comment" style="min-height:70px">${esc(t?.comment || '')}</textarea></div></form>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>${t ? 'Сохранить' : 'Добавить'}</button>`,
      onMount: (m, close) => {
        const form = $('[data-f]', m);
        const fill = () => { form.category_id.innerHTML = cats.filter((c) => c.type === form.type.value).map((c) => `<option value="${c.id}" ${t && +t.category_id === +c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join(''); };
        $$('[data-v]', m).forEach((b) => b.addEventListener('click', () => { form.type.value = b.dataset.v; $$('[data-v]', m).forEach((x) => x.classList.toggle('active', x === b)); fill(); }));
        fill();
        $('[data-save]', m).addEventListener('click', async () => { const f = Object.fromEntries(new FormData(form)); f.amount = String(f.amount).replace(/\s/g, '').replace(',', '.'); f.unit = fnState.unit; try { t ? await API.patch('/finance/transactions/' + t.id, f) : await API.post('/finance/transactions', f); close(); toast(t ? 'Операция изменена' : 'Операция добавлена'); refresh(); } catch (e) { showErrors(form, e); } });
      } });
  }
  function catForm() {
    openModal({ title: 'Новая категория', body: `<form class="stack" data-f><div class="field"><label>Тип</label><select class="select" name="type"><option value="income">Поступление</option><option value="expense">Расход</option></select></div><div class="field"><label>Название</label><input class="input" name="name"></div></form>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>Добавить</button>`,
      onMount: (m, close) => $('[data-save]', m).addEventListener('click', async () => { const form = $('[data-f]', m); try { await API.post('/finance/categories', Object.fromEntries(new FormData(form))); close(); toast('Категория добавлена'); refresh(); } catch (e) { showErrors(form, e); } }) });
  }

  /* ================================================================
     Аналитика
     ================================================================ */
  const anState = { territory: '', aidYear: new Date().getFullYear(), aidType: '' };
  /* Аналитика матпомощи: расширенный просмотр того, что было выплачено (по дате выплаты). */
  const aidPaidRows = (paid) => {
    const rows = paid.filter((r) => +String(r.updated_at).slice(0, 4) === anState.aidYear && (!anState.aidType || r.aid_type === anState.aidType)).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
    return { rows, sum: rows.reduce((s, r) => s + (+r.amount || 0), 0) };
  };
  function aidPaidSection(paid) {
    if (!anState.aidYear) anState.aidYear = new Date().getFullYear();
    const years = [...new Set([new Date().getFullYear(), ...paid.map((r) => +String(r.updated_at).slice(0, 4))])].sort((a, b) => b - a);
    const { rows, sum } = aidPaidRows(paid);
    const byType = Object.values(rows.reduce((a, r) => { const k = r.aid_type || '-'; a[k] = a[k] || { label: r.aid_label || '—', n: 0, sum: 0 }; a[k].n++; a[k].sum += +r.amount || 0; return a; }, {})).sort((a, b) => b.sum - a.sum);
    const byOrg = Object.values(rows.reduce((a, r) => { const k = r.organization || '—'; a[k] = a[k] || { label: k, n: 0, sum: 0 }; a[k].n++; a[k].sum += +r.amount || 0; return a; }, {})).sort((a, b) => b.sum - a.sum);
    const maxT = Math.max(1, ...byType.map((x) => x.sum));
    const byMonth = Array.from({ length: 12 }, (_, i) => rows.filter((r) => +String(r.updated_at).slice(5, 7) === i + 1).reduce((s, r) => s + (+r.amount || 0), 0));
    return `<div class="section-title mt-24">Материальная помощь — что выплачено</div>
      <div class="card"><div class="toolbar"><select class="select" data-aid-year style="width:auto">${years.map((y) => `<option value="${y}" ${y === anState.aidYear ? 'selected' : ''}>${y} год</option>`).join('')}</select>
        <select class="select" data-aid-type style="width:auto"><option value="">Все виды помощи</option>${ref().aid_types.map((t) => `<option value="${t.id}" ${anState.aidType === t.id ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select><span style="flex:1"></span>
        <button class="btn btn-sm" data-aid-pdf>${icon('download', 'i-sm')}PDF</button></div>
        <div class="card-body"><div class="grid g-3" style="gap:10px;margin-bottom:16px">
          <div class="card" style="padding:12px"><div class="subtle" style="font-size:12px">Выплачено всего</div><b class="num" style="font-size:20px">${money(sum)}</b></div>
          <div class="card" style="padding:12px"><div class="subtle" style="font-size:12px">Выплат</div><b class="num" style="font-size:20px">${rows.length}</b></div>
          <div class="card" style="padding:12px"><div class="subtle" style="font-size:12px">Средняя выплата</div><b class="num" style="font-size:20px">${money(rows.length ? sum / rows.length : 0)}</b></div></div>
          <div class="grid g-2 charts"><div><div class="subtle" style="font-size:12.5px;margin-bottom:8px">По видам помощи</div><div class="hbar">${byType.map((x, i) => `<div class="hbar-row"><div class="row-between"><span>${esc(x.label)} <span class="subtle">· ${x.n}</span></span><span class="num subtle">${money(x.sum)}</span></div><div class="progress" style="height:8px"><span style="width:${(x.sum / maxT) * 100}%;background:var(--chart-${(i % 5) + 1})"></span></div></div>`).join('') || '<p class="subtle">Выплат за выбранный год нет</p>'}</div></div>
            <div><div class="subtle" style="font-size:12.5px;margin-bottom:8px">По месяцам</div>${rows.length ? chart({ type: 'bar', labels: A.MONTHS, series: [{ label: 'Выплачено', values: byMonth, color: 'var(--chart-4)' }], height: 200, tipFormat: money }) : '<p class="subtle">Нет данных</p>'}</div></div>
          ${byOrg.length > 1 ? `<div class="subtle" style="font-size:12.5px;margin:16px 0 8px">По организациям</div><div class="hbar">${byOrg.slice(0, 10).map((x) => `<div class="hbar-row"><div class="row-between"><span>${esc(x.label)} <span class="subtle">· ${x.n}</span></span><span class="num subtle">${money(x.sum)}</span></div><div class="progress" style="height:8px"><span style="width:${(x.sum / Math.max(1, byOrg[0].sum)) * 100}%"></span></div></div>`).join('')}</div>` : ''}
        </div>
        <div class="table-wrap"><table class="table"><thead><tr><th>Дата выплаты</th><th>Член Профсоюза</th><th class="hide-m">Организация</th><th class="hide-m">Вид помощи</th><th style="text-align:right">Сумма</th></tr></thead><tbody>
          ${rows.map((r) => `<tr class="clickable" data-aid-row="${r.id}"><td class="num">${dateRu(r.updated_at)}</td><td>${esc(r.applicant)}</td><td class="hide-m subtle">${esc(r.organization || '')}</td><td class="hide-m">${esc(r.aid_label || '')}</td><td class="num" style="text-align:right;font-weight:600">${money(r.amount)}</td></tr>`).join('') || `<tr><td colspan="5">${empty('heart', 'Выплат нет', 'За выбранный год выплаченной матпомощи нет')}</td></tr>`}
        </tbody>${rows.length ? `<tfoot><tr><td colspan="4" style="text-align:right;font-weight:600">Итого</td><td class="num" style="text-align:right;font-weight:700">${money(sum)}</td></tr></tfoot>` : ''}</table></div></div>`;
  }
  pages.analytics = {
    title: 'Аналитика', perm: 'analytics.view',
    async load(ctx) {
      // Горком открывает аналитику конкретной ППО из раздела «Профком»
      if (ctx.query.organization_id) anState.org = +ctx.query.organization_id;
      if (anState.uid !== me().id) { anState.uid = me().id; if (!ctx.query.organization_id) anState.org = ''; }
      const isRep = me().roles.some((r) => r.scope_type === 'global');
      const oid = anState.org || undefined;
      const [an, roots, paid, orgs, sum] = await Promise.all([API.get('/analytics', { territory_id: oid ? undefined : anState.territory, organization_id: oid }), isRep ? API.get('/ref/territories') : null,
        can('requests.review') || can('requests.final') ? API.get('/requests', { scope: 'org', type: 'aid', status: 'paid', organization_id: oid }).catch(() => ({ items: [] })) : { items: [] },
        oid ? zoneOrgs() : [], isRep && !oid ? API.get('/structure/summary').catch(() => null) : null]);
      return { an, isRep, sum, roots: roots ? roots.items : null, paid: paid.items, orgName: oid ? ((orgs.find((o) => o.id === oid) || {}).name || '') : '' };
    },
    render(ctx, d) {
      const a = d.an; const act = a.members.active || 0;
      const bars = (rows, color) => { const max = Math.max(1, ...rows.map((r) => +r.n)); return `<div class="hbar">${rows.map((r, i) => `<div class="hbar-row"><div class="row-between"><span>${esc(r.label)}</span><span class="num subtle">${r.n}</span></div><div class="progress" style="height:8px"><span style="width:${(r.n / max) * 100}%;background:${color || `var(--chart-${(i % 5) + 1})`}"></span></div></div>`).join('') || '<p class="subtle">Нет данных</p>'}</div>`; };
      return `${head('Аналитика численности', d.orgName ? `ППО: ${esc(d.orgName)} <button class="btn btn-sm btn-ghost" data-all-orgs>${icon('x', 'i-sm')}Вся зона</button>` : 'Показатели в пределах вашей зоны доступа', d.orgName ? `<a class="btn" href="#/ppo?org=${anState.org}">${icon('building')}Профком этой ППО</a>` : d.roots ? `<select class="select" data-terr><option value="">Весь Казахстан</option>${d.roots.map((t) => `<option value="${t.id}" ${+anState.territory === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>` : '')}
      ${d.isRep && d.sum ? A.ui.summaryTiles(d.sum).replace('mt-16', '') : `<div class="grid g-4">
        <div class="card stat"><div class="stat-label"><span class="stat-icon">${icon('users')}</span>Действующих членов</div><div class="stat-value">${act}</div><div class="stat-foot">ожидают: ${a.members.pending || 0} · выбыли: ${a.members.left || 0}</div></div>
        <div class="card stat"><div class="stat-label"><span class="stat-icon" style="background:var(--blue-soft);color:var(--blue)">${icon('building')}</span>Организаций</div><div class="stat-value">${a.organizations}</div><div class="stat-foot">в среднем ${a.organizations ? Math.round(act / a.organizations) : 0} членов на ППО</div></div>
        <div class="card stat"><div class="stat-label"><span class="stat-icon" style="background:var(--amber-soft);color:var(--amber)">${icon('inbox')}</span>Заявки в работе</div><div class="stat-value">${a.open_requests}</div></div>
        <div class="card stat"><div class="stat-label"><span class="stat-icon" style="background:var(--rose-soft);color:var(--rose)">${icon('heart')}</span>Матпомощь в ${new Date().getFullYear()}</div><div class="stat-value">${compact(a.aid_paid.sum)} ₸</div><div class="stat-foot">${a.aid_paid.count} выплат</div></div>
      </div>`}
      <div class="grid g-wide mt-16">
        <div class="card"><div class="card-head"><h3>Динамика численности</h3><span class="subtle" style="font-size:12.5px">12 месяцев</span></div><div class="card-body">${chart({ type: 'line', labels: a.growth.map((g) => A.MONTHS[+g.month.slice(5, 7) - 1]), series: [{ label: 'Члены', values: a.growth.map((g) => g.n) }], height: 240, autoMin: true, format: (v) => Math.round(v), tipFormat: (v) => v + ' чел.' })}</div></div>
        <div class="card"><div class="card-head"><h3>По регионам</h3></div><div class="card-body">${bars(a.by_region, 'var(--chart-1)')}</div></div>
      </div>
      <div class="grid g-2 charts mt-16">
        <div class="card"><div class="card-head"><h3>Персонал по реестру</h3></div><div class="card-body">${bars(a.by_category)}</div></div>
        <div class="card"><div class="card-head"><h3>По видам организаций образования</h3></div><div class="card-body">${bars(a.by_type)}</div></div>
      </div>
      ${d.isRep ? '' : aidPaidSection(d.paid)}`;
    },
    mount(root, ctx, d) {
      if (ctx.query.organization_id) setHashSilently('#/analytics');
      $('[data-all-orgs]', root)?.addEventListener('click', () => { anState.org = ''; refresh(); });
      $('[data-terr]', root)?.addEventListener('change', (e) => { anState.territory = e.target.value; refresh(); });
      $('[data-aid-year]', root)?.addEventListener('change', (e) => { anState.aidYear = +e.target.value; refresh(); });
      $('[data-aid-type]', root)?.addEventListener('change', (e) => { anState.aidType = e.target.value; refresh(); });
      $('[data-aid-pdf]', root)?.addEventListener('click', () => { const v = aidPaidRows(d.paid); A.exportPdf('Материальная помощь — выплачено', { subtitle: `${anState.aidYear} год${anState.aidType ? ' · ' + ((ref().aid_types.find((t) => t.id === anState.aidType) || {}).label || '') : ''}`,
        columns: [{ label: '№' }, { label: 'Дата выплаты' }, { label: 'Член Профсоюза' }, { label: 'Организация' }, { label: 'Вид помощи' }, { label: 'Сумма', right: true }],
        rows: v.rows.map((r, i) => [i + 1, dateRu(r.updated_at), r.applicant, r.organization, r.aid_label, money(r.amount)]), total: ['', '', '', '', 'Итого', money(v.sum)] }); });
      $$('[data-aid-row]', root).forEach((tr) => tr.addEventListener('click', () => go('#/requests/' + tr.dataset.aidRow)));
    },
  };

  /* ================================================================
     Журнал действий
     ================================================================ */
  const ACTIONS = { 'auth.login': 'Вход в систему', 'auth.register': 'Регистрация', 'auth.locked': 'Блокировка после неудачных попыток', 'auth.2fa_on': 'Включён вход с кодом', 'auth.2fa_off': 'Выключен вход с кодом', 'auth.password_changed': 'Смена пароля', 'auth.password_reset': 'Сброс пароля', 'auth.reset_requested': 'Запрос сброса пароля',
    'profile.update': 'Правка профиля', 'member.create': 'Добавлен член профсоюза', 'member.update': 'Изменены данные члена', 'member.approve': 'Приём в Профсоюз', 'member.reject': 'Отказ в приёме', 'member.exclude': 'Исключение', 'member.block': 'Блокировка аккаунта', 'member.unblock': 'Разблокировка', 'member.import': 'Импорт членов',
    'structure.create': 'Добавлен уровень структуры', 'structure.update': 'Изменён уровень структуры', 'structure.delete': 'Удалён уровень структуры', 'organization.create': 'Добавлена организация', 'organization.update': 'Изменена организация', 'organization.import': 'Импорт организаций',
    'role.assign': 'Назначена роль', 'role.revoke': 'Снята роль', 'finance.create': 'Финансовая операция', 'finance.update': 'Изменена финансовая операция', 'finance.delete': 'Удалена финансовая операция', 'finance.category_create': 'Новая категория финансов',
    'request.create': 'Подана заявка', 'request.status': 'Решение по заявке', 'announcement.save': 'Объявление', 'announcement.delete': 'Удалено объявление', 'event.create': 'Мероприятие', 'event.delete': 'Удалено мероприятие', 'proposal.reply': 'Ответ на предложение', 'document.upload': 'Загружен документ', 'document.delete': 'Удалён документ', 'cli.create_admin': 'Создан администратор (сервер)', 'admin.contacts': 'Изменён логин', 'admin.password': 'Выдан временный пароль', 'admin.reset_link': 'Отправлена ссылка для пароля', 'admin.2fa_reset': 'Отключён телефон с кодами' };
  pages.audit = {
    title: 'Журнал действий', perm: 'audit.view',
    load: () => API.get('/audit'),
    render(ctx, d) {
      return `${head('Журнал действий', 'Важные административные действия: кто, когда и что изменил')}
      <div class="card"><div class="table-wrap"><table class="table"><thead><tr><th>Когда</th><th>Кто</th><th>Действие</th><th class="hide-m">Подробности</th></tr></thead><tbody>
      ${d.items.map((a) => `<tr><td class="num subtle" style="white-space:nowrap">${esc(String(a.created_at).slice(0, 16).replace('T', ' '))}</td><td>${esc(a.actor)}</td><td>${esc(ACTIONS[a.action] || a.action)}</td><td class="hide-m subtle" style="font-size:12.5px">${a.details ? esc(Object.entries(a.details).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', ')).slice(0, 160) : ''}</td></tr>`).join('') || `<tr><td colspan="4">${empty('history', 'Записей нет', '')}</td></tr>`}
      </tbody></table></div></div>`;
    },
  };

})();
