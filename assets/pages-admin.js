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
  async function zoneOrgs() { if (!ORG_CACHE.list) ORG_CACHE.list = (await API.get('/organizations')).items; return ORG_CACHE.list; }
  const orgOptions = (list, sel) => list.map((o) => `<option value="${o.id}" ${+sel === o.id ? 'selected' : ''}>${esc(o.short_name || o.name)}</option>`).join('');
  const KIND = { oblast: 'Область', city_republican: 'Город республиканского значения', city_regional: 'Город', city_district: 'Город районного значения', district: 'Район' };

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
      const scope = can('members.view') ? (me().roles.some((r) => r.code === 'republic_admin') ? 'всей республики' : me().roles.some((r) => r.code === 'city_admin') ? 'вашего города' : 'вашей организации') : 'вашей организации';
      return `${head('Дни рождения', `Именинники ${scope}. Данные берутся из профилей членов Профсоюза, год рождения не показывается.`)}
      <div class="grid g-main"><div class="stack">
        <div class="card"><div class="toolbar" style="gap:10px">
          <div class="row" style="gap:4px"><button class="icon-btn" data-m="-1" aria-label="Предыдущий месяц">${icon('chevron-left')}</button><b class="month-title">${MONTHS_NOM[m - 1]}</b><button class="icon-btn" data-m="1" aria-label="Следующий месяц">${icon('chevron-right')}</button>${!isCur ? `<button class="btn btn-sm btn-ghost" data-today>Текущий месяц</button>` : ''}</div>
          <span style="flex:1"></span>
          ${d.orgs && d.orgs.length > 1 ? `<select class="select" data-org><option value="">Все организации</option>${orgOptions(d.orgs, bdState.org)}</select>` : ''}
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
      const th = (k, l, cls = '') => `<th class="sortable ${mbState.sort === k ? 'sorted' : ''} ${cls}" data-sort="${k}">${l}<span class="sort">${icon(mbState.sort === k && mbState.dir === 'desc' ? 'arrow-down' : 'arrow-up', 'i-sm')}</span></th>`;
      return `${head('Члены профсоюза', 'Реестр в пределах вашей зоны доступа', `${can('members.import') ? `<button class="btn" data-import>${icon('upload')}Импорт CSV</button>` : ''}<button class="btn" data-export>${icon('download')}Экспорт</button>${can('members.manage') ? `<button class="btn btn-primary" data-add>${icon('user-plus')}Добавить</button>` : ''}`)}
      <div class="grid g-4" style="margin-bottom:16px">
        <div class="card stat"><div class="stat-label">Всего в реестре</div><div class="stat-value">${total}</div></div>
        <div class="card stat"><div class="stat-label">Действующие</div><div class="stat-value">${c.active || 0}</div></div>
        <div class="card stat"><div class="stat-label">Ждут вступления</div><div class="stat-value" style="color:${c.pending ? 'var(--amber)' : ''}">${c.pending || 0}</div></div>
        <div class="card stat"><div class="stat-label">Выбывшие</div><div class="stat-value">${c.left || 0}</div></div>
      </div>
      <div class="card"><div class="toolbar">
        <div class="segmented">${[['', 'Все'], ['active', 'Действующие'], ['pending', 'Ожидают'], ['left', 'Выбывшие']].map(([k, l]) => `<button class="${mbState.status === k ? 'active' : ''}" data-st="${k}">${l}${k && c[k] ? ` <span class="cnt">${c[k]}</span>` : ''}</button>`).join('')}</div>
        <span style="flex:1"></span>
        ${d.orgs.length > 1 ? `<select class="select" data-org><option value="">Все организации</option>${orgOptions(d.orgs, mbState.org)}</select>` : ''}
        <select class="select" data-cat><option value="">Персонал по реестру: все</option>${ref().position_categories.map((x) => `<option value="${x.id}" ${+mbState.cat === x.id ? 'selected' : ''}>${esc(x.name_ru)}</option>`).join('')}</select>
        <div class="input-icon">${icon('search')}<input class="input" data-q placeholder="ФИО, телефон, email, № билета" value="${esc(mbState.q)}"></div>
      </div>
      <div class="table-wrap"><table class="table"><thead><tr>${th('name', 'Член профсоюза')}<th class="hide-m">Должность</th>${th('org', 'Организация', 'hide-m')}<th>Статус</th>${th('birth', 'Дата рождения', 'hide-m')}<th class="hide-m">Профбилет</th><th></th></tr></thead><tbody>
      ${d.items.map((m) => `<tr class="clickable" data-row="${m.id}"><td><div class="cell-user">${avatar(m)}<div style="min-width:0"><div class="t">${esc(m.full_name)}${m.is_blocked ? ' <span class="tag tag-hot">заблокирован</span>' : ''}</div><div class="s">${esc(m.phone || '')}</div></div></div></td>
        <td class="hide-m"><div>${esc(m.position || '—')}</div><div class="subtle" style="font-size:12px">${esc(m.registry_category || '')}</div></td><td class="hide-m">${esc(m.organization || '—')}</td>
        <td>${statusBadge(m.member_status, MEMBER_STATUS)}</td><td class="hide-m num">${dateRu(m.birth_date)}</td><td class="hide-m num subtle">${esc(m.ticket_number || '—')}</td><td style="text-align:right">${icon('chevron-right', 'subtle')}</td></tr>`).join('') || `<tr><td colspan="7">${empty('users', 'Никого не нашли', 'Измените фильтры или запрос')}</td></tr>`}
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
      $('[data-import]', root)?.addEventListener('click', () => importCsv('/members/import', 'last_name;first_name;middle_name;birth_date;email;phone;organization_id;position', 'Должность указывается точно как в справочнике. organization_id — номер организации из раздела «Структура».'));
      $('[data-export]', root).addEventListener('click', async () => {
        const all = []; let page = 1;
        try { for (;;) { const r = await API.get('/members', { status: mbState.status, q: mbState.q, organization_id: mbState.org, category_id: mbState.cat, page, per_page: 100 }); all.push(...r.items); if (all.length >= r.total || !r.items.length) break; page++; } }
        catch (e) { toast(errMsg(e), 'alert'); return; }
        downloadText('члены_профсоюза.csv', 'ФИО;Дата рождения;Телефон;Email;Организация;Должность;Персонал по реестру;Статус;Профбилет;Первое вступление\n' + all.map((m) => [m.full_name, dateRu(m.birth_date), m.phone, m.email, m.organization_full, m.position, m.registry_category, MEMBER_STATUS[m.member_status], m.ticket_number, dateRu(m.union_joined_at)].map(csvCell).join(';')).join('\n'));
        toast(`Выгружено: ${all.length}`, 'download');
      });
      if (ctx.query.open) openMember(+ctx.query.open);
    },
  };

  async function openMember(id) {
    let d; try { d = await API.get('/members/' + id); } catch (e) { toast(errMsg(e), 'alert'); return; }
    const m = d.member; const manage = can('members.manage');
    const reqLabel = (r) => r.type === 'aid' ? (A.aidType(r.aid_type).label) : ({ dues: 'Удержание взносов', leave: 'Выход из Профсоюза' }[r.type] || r.type);
    openDrawer({
      title: `${statusBadge(m.member_status, MEMBER_STATUS)}${m.is_blocked ? '<span class="tag tag-hot">заблокирован</span>' : ''}`,
      headExtra: manage ? `<button class="icon-btn" data-more aria-label="Действия">${icon('more')}</button>` : '',
      body: `<div class="row" style="gap:14px">${avatar(m, 'lg')}<div style="min-width:0"><h3 style="font-size:17px">${esc(m.full_name)}</h3><div class="muted">${esc(m.position || '—')}</div><div class="subtle" style="font-size:12.5px">${esc(m.organization_full || '')}</div></div></div>
        ${m.member_status === 'pending' && m.previous_member ? `<div class="callout amber">${icon('history')}<div><div class="t">Ранее состоял(а) в Профсоюзе</div><p>Первое вступление: ${dateRu(m.union_joined_at)}${m.previous_ticket ? ', прежний профбилет № ' + esc(m.previous_ticket) : ''}. Проверьте общий стаж членства перед приёмом.</p></div></div>` : ''}
        <dl class="kv"><dt>Дата рождения</dt><dd>${dateRu(m.birth_date)}</dd><dt>Телефон</dt><dd><a href="tel:${esc(m.phone)}" class="num">${esc(m.phone)}</a></dd><dt>Email</dt><dd>${esc(m.email)}</dd>
          <dt>Персонал по реестру</dt><dd>${esc(m.registry_category || '—')}</dd><dt>Населённый пункт</dt><dd>${esc(m.territory || '—')}</dd>
          <dt>Профбилет</dt><dd class="num">${esc(m.ticket_number || '—')}</dd><dt>Первое вступление</dt><dd>${dateRu(m.union_joined_at)}</dd><dt>В этой ППО с</dt><dd>${dateRu(m.joined_current_at)}</dd>
          <dt>Взносы</dt><dd>${m.dues_deduction ? 'Удерживаются 1%' : 'Не оформлены'}</dd><dt>Последний вход</dt><dd>${m.last_login_at ? dateRu(m.last_login_at) : '—'}</dd></dl>
        ${d.roles.filter((r) => r.code !== 'member').length ? `<div><div class="section-title">Роли</div>${d.roles.filter((r) => r.code !== 'member').map((r) => `<span class="tag" style="margin:0 6px 6px 0">${esc(r.name)}</span>`).join('')}</div>` : ''}
        <div><div class="section-title">Заявки</div><div class="card list">${d.requests.map((r) => `<a class="list-item" href="#/requests/${r.id}"><div class="grow"><div class="t">${esc(reqLabel(r))}</div><div class="s">${dateRu(r.created_at)}${r.amount ? ' · ' + money(r.amount) : ''}</div></div>${statusBadge(r.status)}</a>`).join('') || empty('inbox', 'Заявок нет', '')}</div></div>
        <div><div class="section-title">История членства</div><div class="timeline">${d.history.map((h) => `<div class="tl-item"><span class="tl-dot ${h.event === 'joined' ? 'approved' : ['left', 'rejected'].includes(h.event) ? 'rejected' : 'pending'}">${icon('check')}</span><div><div class="t">${esc({ applied: 'Заявление', joined: 'Принят(а)', left: 'Выбыл(а)', rejected: 'Отклонено', transferred: 'Перевод' }[h.event] || h.event)}</div><div class="s">${dateRu(h.created_at)}</div>${h.note ? `<div class="c">${esc(h.note)}</div>` : ''}</div></div>`).join('')}</div></div>`,
      foot: !manage ? '' : m.member_status === 'pending' || m.member_status === 'rejected' ? `<button class="btn btn-danger" data-reject ${m.member_status === 'rejected' ? 'hidden' : ''}>Отклонить</button><span style="flex:1"></span><button class="btn btn-success" data-approve>${icon('check')}Принять в Профсоюз</button>` : `<button class="btn" data-edit>${icon('edit')}Редактировать</button>`,
      onMount: (dr, close) => {
        const act = async (fn, msg) => { try { await fn(); toast(msg); close(); refresh(); } catch (e) { toast(errMsg(e), 'alert'); } };
        $('[data-approve]', dr)?.addEventListener('click', () => openModal({ title: 'Приём в Профсоюз', desc: m.full_name,
          body: `<div class="field"><label>Дата первого вступления в Профсоюз</label><input class="input" type="date" name="u" value="${esc(m.union_joined_at || new Date().toISOString().slice(0, 10))}"><span class="hint">Если человек ранее состоял в Профсоюзе — укажите исходную дату, чтобы стаж не прерывался.</span></div>${m.previous_ticket ? `<label class="check"><input type="checkbox" name="t" checked> Сохранить прежний профбилет № ${esc(m.previous_ticket)}</label>` : ''}`,
          foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-success" data-ok>${icon('check')}Принять</button>`,
          onMount: (md, cl) => $('[data-ok]', md).addEventListener('click', () => { cl(); act(() => API.post(`/members/${m.id}/approve`, { union_joined_at: $('[name=u]', md).value, use_previous_ticket: !!($('[name=t]', md) || {}).checked }), 'Принят(а) в Профсоюз, профбилет выдан'); }) }));
        $('[data-reject]', dr)?.addEventListener('click', () => askReason('Отклонить заявление', 'Причина отказа', (reason) => act(() => API.post(`/members/${m.id}/reject`, { reason }), 'Заявление отклонено')));
        $('[data-edit]', dr)?.addEventListener('click', async () => { close(); memberForm(m, await zoneOrgs()); });
        $('[data-more]', dr)?.addEventListener('click', (e) => openMenu(e.currentTarget, [
          { label: 'Редактировать', icon: 'edit', action: async () => { close(); memberForm(m, await zoneOrgs()); } },
          can('roles.assign') ? { label: 'Назначить роль', icon: 'key', action: () => { close(); assignRole({ user: m }); } } : null,
          m.is_blocked ? { label: 'Разблокировать', icon: 'lock', action: () => act(() => API.post(`/members/${m.id}/unblock`, {}), 'Аккаунт разблокирован') } : { label: 'Заблокировать вход', icon: 'lock', action: () => askReason('Блокировка аккаунта', 'Причина блокировки', (reason) => act(() => API.post(`/members/${m.id}/block`, { reason }), 'Аккаунт заблокирован')) },
          m.member_status === 'active' ? '-' : null,
          m.member_status === 'active' ? { label: 'Исключить из Профсоюза', icon: 'logout', danger: true, action: () => askReason('Исключение из Профсоюза', 'Основание (решение профкома, заявление)', (reason) => act(() => API.post(`/members/${m.id}/exclude`, { reason }), 'Участник исключён. Профбилет сохранён за ним.')) } : null,
        ].filter(Boolean)));
      },
    });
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
        <div class="field"><label>Email</label><input class="input" name="email" value="${esc(m?.email || '')}"></div><div class="field"><label>Телефон</label><input class="input" name="phone" value="${esc(m?.phone || '')}"></div>
        <div class="field full"><label>Организация образования</label><select class="select" name="organization_id">${orgOptions(orgs, m?.organization_id)}</select></div>
        <div class="field full"><label>Должность</label><div data-pos></div></div>
        <div class="field"><label>Дата первого вступления</label><input class="input" type="date" name="union_joined_at" value="${esc(m?.union_joined_at || '')}"></div>
        <label class="check" style="align-self:end;height:38px"><input type="checkbox" name="dues_deduction" ${m?.dues_deduction ? 'checked' : ''}> Удержание взносов оформлено</label></form>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>${m ? 'Сохранить' : 'Добавить'}</button>`,
      onMount: (md, close) => {
        positionCombo($('[data-pos]', md), m?.position_id);
        $('[data-save]', md).addEventListener('click', async () => {
          const form = $('[data-f]', md); const f = Object.fromEntries(new FormData(form)); f.dues_deduction = !!f.dues_deduction; if (!f.union_joined_at) delete f.union_joined_at;
          try {
            if (m) { await API.patch('/members/' + m.id, f); close(); toast('Данные обновлены'); refresh(); }
            else { const r = await API.post('/members', f); close(); refresh(); openModal({ title: 'Член профсоюза добавлен', body: `<p class="muted">${esc(r.message)}</p><div class="temp-pw num">${esc(r.temp_password)}</div><p class="hint">Пароль показывается один раз. Логин — email или телефон.</p>`, foot: '<button class="btn btn-primary" data-close>Готово</button>' }); }
          } catch (e) { showErrors(form, e); }
        });
      } });
  }
  function importCsv(path, header, hint) {
    openModal({ title: 'Импорт из CSV', desc: 'Файл UTF-8, разделитель «;», до 1000 строк', wide: true,
      body: `<div class="callout">${icon('info')}<div><div class="t">Столбцы</div><p class="num" style="word-break:break-all">${esc(header)}</p><p>${esc(hint)}</p></div></div>
        <button class="btn btn-sm" data-tpl>${icon('download', 'i-sm')}Скачать шаблон</button><div class="field"><label>Файл CSV</label><input class="input" type="file" accept=".csv,text/csv" name="file" style="padding-top:7px"></div><div data-result></div>`,
      foot: `<button class="btn" data-close>Закрыть</button><button class="btn btn-primary" data-go>${icon('upload')}Импортировать</button>`,
      onMount: (m) => {
        $('[data-tpl]', m).addEventListener('click', () => downloadText('шаблон.csv', header + '\n'));
        $('[data-go]', m).addEventListener('click', async (e) => {
          const f = $('[name=file]', m).files[0]; if (!f) { toast('Выберите файл', 'alert'); return; }
          const fd = new FormData(); fd.append('file', f); busy(e.currentTarget, true);
          try {
            const r = await API.post(path, fd); const created = Array.isArray(r.created) ? r.created : [];
            $('[data-result]', m).innerHTML = `<div class="callout">${icon('check-circle')}<div><div class="t">Добавлено: ${Array.isArray(r.created) ? created.length : r.created}, с ошибками: ${r.errors.length}</div>${r.errors.slice(0, 20).map((x) => `<p>Строка ${x.row}: ${esc(x.error)}</p>`).join('')}</div></div>${created.length ? `<button class="btn btn-sm" data-pw>${icon('download', 'i-sm')}Скачать временные пароли</button>` : ''}`;
            $('[data-pw]', m)?.addEventListener('click', () => downloadText('временные_пароли.csv', 'ФИО;Временный пароль\n' + created.map((x) => [x.name, x.temp_password].map(csvCell).join(';')).join('\n')));
            ORG_CACHE.list = null; refresh();
          } catch (err) { toast(errMsg(err), 'alert'); } finally { busy(e.currentTarget, false); }
        });
      } });
  }

  /* ================================================================
     Структура профсоюза
     ================================================================ */
  pages.structure = {
    title: 'Структура', perm: 'structure.view',
    load: (ctx) => API.get('/structure', { territory_id: ctx.query.t }),
    render(ctx, d) {
      const node = d.node; const title = node ? node.name : 'Структура профсоюза';
      const totals = node || d.children.reduce((a, c) => ({ organizations: a.organizations + c.organizations, members: a.members + c.members }), { organizations: d.organizations.length, members: d.organizations.reduce((s, o) => s + +o.members, 0) });
      return `${head(title, node ? KIND[node.kind] || '' : 'Республика → области и города → районы → организации образования → члены профсоюза',
        `${can('organizations.manage') ? `<button class="btn" data-import>${icon('upload')}Импорт организаций</button>` : ''}${d.can_manage ? `<button class="btn" data-addt>${icon('plus')}${node ? 'Добавить уровень' : 'Добавить регион'}</button>` : ''}${node && d.can_manage_orgs ? `<button class="btn btn-primary" data-addo>${icon('building')}Добавить организацию</button>` : ''}`)}
      <nav class="tree-crumbs"><a href="#/structure">${icon('map', 'i-sm')}${me().roles.some((r) => r.code === 'republic_admin') ? 'Казахстан' : 'Моя зона'}</a>${d.breadcrumbs.map((b) => `${icon('chevron-right', 'i-sm subtle')}<a href="#/structure?t=${b.id}" class="${node && b.id === node.id ? 'cur' : ''}">${esc(b.name)}</a>`).join('')}</nav>
      <div class="grid g-3" style="margin-bottom:16px">
        <div class="card stat"><div class="stat-label"><span class="stat-icon">${icon('building')}</span>Организаций образования</div><div class="stat-value">${totals.organizations}</div></div>
        <div class="card stat"><div class="stat-label"><span class="stat-icon" style="background:var(--blue-soft);color:var(--blue)">${icon('users')}</span>Членов профсоюза</div><div class="stat-value">${totals.members}</div></div>
        <div class="card stat"><div class="stat-label"><span class="stat-icon" style="background:var(--amber-soft);color:var(--amber)">${icon('tree')}</span>Вложенных уровней</div><div class="stat-value">${d.children.length}</div></div>
      </div>
      ${d.children.length ? `<div class="section-title">${node ? 'Входит в состав' : 'Регионы'}</div><div class="tree-grid">${d.children.map((c) => `<a class="tree-node" href="#/structure?t=${c.id}"><div class="row-between"><span class="tag">${esc(KIND[c.kind] || c.level)}</span>${c.children ? `<span class="subtle" style="font-size:12px">${c.children} ${plural(c.children, 'уровень', 'уровня', 'уровней')}</span>` : ''}</div><b>${esc(c.name)}</b><div class="tree-stats"><span>${icon('building', 'i-sm')}${c.organizations}</span><span>${icon('users', 'i-sm')}${c.members}</span></div>${d.can_manage ? `<span class="tree-act" data-del-t="${c.id}" title="Удалить пустой уровень">${icon('trash', 'i-sm')}</span>` : ''}</a>`).join('')}</div>` : ''}
      ${d.organizations.length || node ? `<div class="card mt-16"><div class="card-head"><h3>Организации образования${node ? ' — ' + esc(node.name) : ''}</h3></div>
        <div class="table-wrap mt-8"><table class="table"><thead><tr><th>Организация</th><th class="hide-m">Вид</th><th>Членов</th><th class="hide-m">Ожидают</th><th></th></tr></thead><tbody>
        ${d.organizations.map((o) => `<tr class="clickable" data-org="${o.id}"><td><div class="t" style="font-weight:550">${esc(o.name)}</div></td><td class="hide-m subtle">${esc(o.type_name)}</td><td class="num">${o.members}</td><td class="hide-m num">${+o.pending ? `<span class="badge pending">${o.pending}</span>` : '—'}</td><td style="text-align:right">${icon('chevron-right', 'subtle')}</td></tr>`).join('') || `<tr><td colspan="5">${empty('building', 'Организаций на этом уровне нет', node && d.can_manage_orgs ? 'Добавьте организацию или откройте вложенный уровень' : 'Откройте вложенный уровень')}</td></tr>`}
        </tbody></table></div></div>` : ''}`;
    },
    mount(root, ctx, d) {
      $$('[data-org]', root).forEach((tr) => tr.addEventListener('click', () => openOrg(+tr.dataset.org)));
      $('[data-addt]', root)?.addEventListener('click', () => addTerritory(d.node));
      $('[data-addo]', root)?.addEventListener('click', () => orgForm(null, d.node));
      $('[data-import]', root)?.addEventListener('click', () => importCsv('/organizations/import', 'name;short_name;type_id;territory_id;bin;address', `type_id — номер вида организации (1–${ref().organization_types.length}) по справочнику; territory_id — номер населённого пункта/района из раздела «Структура» (видно в адресной строке).`));
      $$('[data-del-t]', root).forEach((b) => b.addEventListener('click', async (e) => { e.preventDefault(); e.stopPropagation(); if (!(await confirmDialog({ title: 'Удалить уровень?', text: 'Удалить можно только пустой уровень без вложенных территорий и организаций.', okText: 'Удалить', danger: true }))) return; try { await API.del('/territories/' + b.dataset.delT); toast('Уровень удалён'); refresh(); } catch (err) { toast(errMsg(err), 'alert'); } }));
      if (ctx.query.org) { setHashSilently('#/structure' + (ctx.query.t ? '?t=' + ctx.query.t : '')); openOrg(+ctx.query.org); }
    },
  };
  async function openOrg(id) {
    let d; try { d = await API.get('/organizations/' + id); } catch (e) { toast(errMsg(e), 'alert'); return; }
    const o = d.organization; const st = Object.fromEntries(d.stats.map((s) => [s.member_status, +s.n]));
    const total = d.by_category.reduce((s, c) => s + +c.n, 0) || 1;
    openDrawer({ title: `<span class="tag">${esc(o.type_name)}</span>`,
      body: `<div><h3 style="font-size:18px">${esc(o.name)}</h3><div class="muted mt-8">${esc(o.territory_name)}${o.address ? ' · ' + esc(o.address) : ''}${o.bin ? ' · БИН ' + esc(o.bin) : ''}</div></div>
        <div class="grid g-3" style="gap:10px"><div class="card" style="padding:12px"><div class="subtle" style="font-size:12px">Действующих</div><b class="num" style="font-size:20px">${st.active || 0}</b></div><div class="card" style="padding:12px"><div class="subtle" style="font-size:12px">Ожидают</div><b class="num" style="font-size:20px">${st.pending || 0}</b></div><div class="card" style="padding:12px"><div class="subtle" style="font-size:12px">Выбыли</div><b class="num" style="font-size:20px">${st.left || 0}</b></div></div>
        <div><div class="section-title">Персонал по реестру</div><div class="hbar">${d.by_category.map((c) => `<div class="hbar-row"><div class="row-between"><span>${esc(c.category)}</span><span class="num subtle">${c.n}</span></div><div class="progress"><span style="width:${(c.n / total) * 100}%"></span></div></div>`).join('') || '<p class="subtle">Нет данных</p>'}</div></div>
        <div><div class="section-title">Администраторы ППО</div><div class="card list">${d.admins.map((a) => `<div class="list-item">${avatar({ id: a.id, full_name: a.last_name + ' ' + a.first_name }, 'sm')}<div class="grow"><div class="t">${esc(a.last_name + ' ' + a.first_name + ' ' + (a.middle_name || ''))}</div><div class="s">${esc(a.role)}</div></div></div>`).join('') || empty('key', 'Администратор не назначен', d.can_assign ? 'Назначьте председателя ППО' : '')}</div></div>`,
      foot: `<a class="btn" href="#/members?organization_id=${o.id}">${icon('users')}Члены профсоюза</a>${d.can_assign ? `<button class="btn" data-assign>${icon('key')}Назначить администратора</button>` : ''}${d.can_manage ? `<button class="btn" data-edit>${icon('edit')}Изменить</button>` : ''}`,
      onMount: (dr, close) => {
        $('[data-assign]', dr)?.addEventListener('click', () => { close(); assignRole({ org: o }); });
        $('[data-edit]', dr)?.addEventListener('click', () => { close(); orgForm(o); });
      } });
  }
  function orgForm(o, node) {
    openModal({ title: o ? 'Изменить организацию' : 'Новая организация образования', desc: o ? '' : (node ? node.name : ''), wide: true,
      body: `<form class="form-grid" data-f novalidate><div class="field full"><label>Полное наименование (по Уставу)</label><input class="input" name="name" value="${esc(o?.name || '')}"></div>
        <div class="field"><label>Краткое наименование</label><input class="input" name="short_name" value="${esc(o?.short_name || '')}"></div>
        <div class="field"><label>Вид организации образования</label><select class="select" name="type_id">${ref().organization_types.map((t) => `<option value="${t.id}" ${o?.type_id == t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>
        <div class="field"><label>БИН</label><input class="input num" name="bin" maxlength="12" value="${esc(o?.bin || '')}"></div><div class="field"><label>Адрес</label><input class="input" name="address" value="${esc(o?.address || '')}"></div>
        <input type="hidden" name="territory_id" value="${o ? o.territory_id : node.id}"></form>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>${o ? 'Сохранить' : 'Добавить'}</button>`,
      onMount: (m, close) => $('[data-save]', m).addEventListener('click', async () => { const form = $('[data-f]', m); const f = Object.fromEntries(new FormData(form)); try { o ? await API.patch('/organizations/' + o.id, f) : await API.post('/organizations', f); ORG_CACHE.list = null; close(); toast(o ? 'Изменения сохранены' : 'Организация добавлена'); refresh(); } catch (e) { showErrors(form, e); } }) });
  }
  function addTerritory(node) {
    const lv = !node ? [['region', 'oblast', 'Область'], ['region', 'city_republican', 'Город республиканского значения']] : node.level === 'region' ? [['city', 'city_regional', 'Город'], ['district', 'district', 'Район']] : [['district', 'district', 'Район'], ['city', 'city_district', 'Город районного значения']];
    openModal({ title: node ? 'Новый уровень в «' + node.name + '»' : 'Новый регион', body: `<form class="stack" data-f><div class="field"><label>Тип</label><select class="select" name="t">${lv.map(([l, k, n]) => `<option value="${l}:${k}">${n}</option>`).join('')}</select></div><div class="field"><label>Название</label><input class="input" name="name" placeholder="Например, район Есиль"></div></form>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>Добавить</button>`,
      onMount: (m, close) => $('[data-save]', m).addEventListener('click', async () => { const form = $('[data-f]', m); const [level, kind] = form.t.value.split(':'); try { await API.post('/territories', { name: form.name.value, level, kind, parent_id: node ? node.id : null }); close(); toast('Уровень добавлен'); refresh(); } catch (e) { showErrors(form, e); } }) });
  }

  /* ================================================================
     Администраторы (роли)
     ================================================================ */
  pages.admins = {
    title: 'Администраторы', perm: 'roles.assign',
    load: async () => { const [a, r] = await Promise.all([API.get('/role-assignments'), API.get('/roles')]); return { items: a.items, roles: r.roles }; },
    render(ctx, d) {
      return `${head('Администраторы', 'Назначение ролей в пределах вашей зоны. Можно назначать только роли ниже своего уровня.', `<button class="btn btn-primary" data-assign>${icon('key')}Назначить роль</button>`)}
      <div class="card"><div class="table-wrap"><table class="table"><thead><tr><th>Сотрудник</th><th>Роль</th><th class="hide-m">Зона</th><th></th></tr></thead><tbody>
        ${d.items.map((a) => `<tr><td><div class="cell-user">${avatar({ id: a.user_id, full_name: a.full_name }, 'sm')}<div class="t">${esc(a.full_name)}</div></div></td><td><span class="tag">${esc(a.role)}</span></td><td class="hide-m subtle">${esc(a.scope_name)}</td><td style="text-align:right">${a.user_id !== me().id ? `<button class="btn btn-sm btn-danger" data-revoke="${a.id}">Снять</button>` : '<span class="subtle" style="font-size:12px">вы</span>'}</td></tr>`).join('') || `<tr><td colspan="4">${empty('key', 'Назначений нет', '')}</td></tr>`}
      </tbody></table></div></div>
      <div class="section-title mt-24">Роли и права</div><div class="grid g-3">${d.roles.filter((r) => r.code !== 'member').map((r) => `<div class="card card-pad"><b>${esc(r.name)}</b><div class="subtle" style="font-size:12.5px;margin:2px 0 10px">Уровень: ${{ global: 'республика', territory: 'территория (город, область)', organization: 'ППО', any: 'любая касса — ППО, территория или республика' }[r.scope_type]}</div><ul class="perm-list">${r.permissions.map((p) => `<li>${icon('check', 'i-sm')}${esc(p.name)}</li>`).join('')}</ul></div>`).join('')}</div>`;
    },
    mount(root, ctx, d) {
      $('[data-assign]', root).addEventListener('click', () => assignRole({}));
      $$('[data-revoke]', root).forEach((b) => b.addEventListener('click', async () => { if (!(await confirmDialog({ title: 'Снять роль?', text: 'Пользователь потеряет связанные права.', okText: 'Снять', danger: true }))) return; try { await API.del('/role-assignments/' + b.dataset.revoke); toast('Роль снята'); refresh(); } catch (e) { toast(errMsg(e), 'alert'); } }));
    },
  };
  /** Назначение роли: кому, какую, где. Сервер дополнительно проверяет зону и уровень. */
  async function assignRole({ user, org }) {
    const my = Math.max(...me().roles.filter((r) => r.code !== 'member' && r.code !== 'finance').map((r) => r.level), 0);
    const roles = (await API.get('/roles')).roles.filter((r) => r.code !== 'member' && r.level < my);
    const orgs = await zoneOrgs();
    const terrs = me().roles.filter((r) => ['city_admin', 'republic_admin'].includes(r.code));
    openModal({ title: 'Назначить роль', wide: true,
      body: `<form class="stack" data-f novalidate>
        <div class="field"><label>Сотрудник (действующий член профсоюза)</label><div data-user></div></div>
        <div class="field"><label>Роль</label><select class="select" name="role">${roles.map((r) => `<option value="${r.code}" data-scope="${r.scope_type}">${esc(r.name)}</option>`).join('')}</select></div>
        <div class="field" data-scope-org><label>Организация (ППО)</label><select class="select" name="org">${orgOptions(orgs, org ? org.id : user ? user.organization_id : '')}</select></div>
        <div class="field" data-scope-terr hidden><label>Территория</label><div data-terr></div>${terrs.some((r) => r.scope_type === 'territory') ? '<span class="hint">Только в пределах вашей территории.</span>' : ''}</div>
        <div class="field" data-scope-fin hidden><label>Касса</label><select class="select" name="fin"><option value="organization">Касса ППО (выбранная выше организация)</option>${terrs.map((r) => `<option value="${r.scope_type}:${r.scope_id || ''}">${esc(r.scope_type === 'global' ? 'Республиканская касса' : 'Касса: ' + r.scope_name)}</option>`).join('')}</select></div>
        <div class="callout">${icon('shield')}<div><p>Финансовый раздел открывается только по роли «Финансовый пользователь» — другим администраторам он не доступен автоматически.</p></div></div></form>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>Назначить</button>`,
      onMount: async (m, close) => {
        const form = $('[data-f]', m);
        const uc = combo($('[data-user]', m), { name: 'user_id', placeholder: 'ФИО или телефон…', label: (x) => x.full_name, render: (x) => `<div>${esc(x.full_name)}</div><div class="subtle" style="font-size:12px">${esc(x.organization || '')} · ${esc(x.position || '')}</div>`,
          fetch: async (q) => (await API.get('/members', { q, status: 'active', per_page: 20, organization_id: org ? org.id : undefined })).items, value: user || null });
        let terrId = null; let picker = null;
        const sync = async () => {
          const scope = form.role.selectedOptions[0]?.dataset.scope;
          $('[data-scope-org]', m).hidden = !(scope === 'organization' || (scope === 'any' && form.fin.value === 'organization'));
          $('[data-scope-terr]', m).hidden = scope !== 'territory';
          $('[data-scope-fin]', m).hidden = scope !== 'any';
          if (scope === 'territory' && !picker) picker = await territoryPicker($('[data-terr]', m), (t) => { terrId = t; });
        };
        form.role.addEventListener('change', sync); form.fin.addEventListener('change', sync); sync();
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
    title: 'Финансы', perm: 'finance.view',
    async load() {
      const units = (await API.get('/finance/units')).items;
      if (!fnState.unit || !units.some((u) => u.key === fnState.unit)) fnState.unit = units[0] && units[0].key;
      if (fnState.period !== 'custom') [fnState.from, fnState.to] = periodRange(fnState.period);
      const [cats, sum, tx] = await Promise.all([API.get('/finance/categories'), API.get('/finance/summary', { unit: fnState.unit, from: fnState.from, to: fnState.to }),
        API.get('/finance/transactions', { unit: fnState.unit, from: fnState.from, to: fnState.to, type: fnState.type, category_id: fnState.cat, q: fnState.q })]);
      return { units, cats: cats.items, sum, tx: tx.items, unit: units.find((u) => u.key === fnState.unit) };
    },
    render(ctx, d) {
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
        <button class="btn btn-sm" data-export>${icon('download', 'i-sm')}CSV</button>${d.unit.can_manage ? `<button class="btn btn-sm" data-cat-add>${icon('plus', 'i-sm')}Категория</button>` : ''}
      </div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Дата</th><th>Назначение</th><th class="hide-m">Категория</th><th style="text-align:right">Сумма</th><th class="hide-m">Внёс</th><th></th></tr></thead><tbody>
        ${d.tx.map((t) => `<tr><td class="num">${dateRu(t.op_date)}</td><td><div style="font-weight:500">${esc(t.purpose)}</div>${t.comment ? `<div class="subtle" style="font-size:12px">${esc(t.comment)}</div>` : ''}</td><td class="hide-m subtle">${esc(t.category)}</td><td class="num" style="text-align:right;font-weight:600;color:${t.type === 'income' ? 'var(--green)' : 'var(--rose)'}">${t.type === 'income' ? '+' : '−'}${money(t.amount)}</td><td class="hide-m subtle">${esc(t.author || '')}</td><td style="text-align:right">${d.unit.can_manage ? `<button class="icon-btn" data-menu="${t.id}" aria-label="Действия">${icon('more')}</button>` : ''}</td></tr>`).join('') || `<tr><td colspan="6">${empty('coins', 'Операций нет', d.unit.can_manage ? 'Добавьте первое поступление или расход' : 'За выбранный период операций нет')}</td></tr>`}
      </tbody></table></div></div>`;
    },
    mount(root, ctx, d) {
      $('[data-unit]', root)?.addEventListener('change', (e) => { fnState.unit = e.target.value; refresh(); });
      $$('[data-period]', root).forEach((b) => b.addEventListener('click', () => { fnState.period = b.dataset.period; refresh(); }));
      $('[data-from]', root)?.addEventListener('change', (e) => { fnState.from = e.target.value; refresh(); });
      $('[data-to]', root)?.addEventListener('change', (e) => { fnState.to = e.target.value; refresh(); });
      $$('[data-type]', root).forEach((b) => b.addEventListener('click', () => { fnState.type = b.dataset.type; fnState.cat = ''; refresh(); }));
      $('[data-cat]', root).addEventListener('change', (e) => { fnState.cat = e.target.value; refresh(); });
      const qi = $('[data-q]', root); qi.addEventListener('input', A.debounce(() => { fnState.q = qi.value; refresh().then(() => { const n = $('[data-q]'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }); }, 300));
      $('[data-add]', root)?.addEventListener('click', () => txForm(null, d.cats));
      $('[data-cat-add]', root)?.addEventListener('click', () => catForm());
      $('[data-export]', root).addEventListener('click', () => downloadText('финансы.csv', 'Дата;Тип;Категория;Назначение;Сумма;Комментарий;Внёс\n' + d.tx.map((t) => [dateRu(t.op_date), t.type === 'income' ? 'Поступление' : 'Расход', t.category, t.purpose, String(t.amount).replace('.', ','), t.comment || '', t.author || ''].map(csvCell).join(';')).join('\n')));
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
  const anState = { territory: '' };
  pages.analytics = {
    title: 'Аналитика', perm: 'analytics.view',
    async load() {
      const isRep = me().roles.some((r) => r.code === 'republic_admin');
      const [an, roots] = await Promise.all([API.get('/analytics', { territory_id: anState.territory }), isRep ? API.get('/ref/territories') : null]);
      return { an, roots: roots ? roots.items : null };
    },
    render(ctx, d) {
      const a = d.an; const act = a.members.active || 0;
      const bars = (rows, color) => { const max = Math.max(1, ...rows.map((r) => +r.n)); return `<div class="hbar">${rows.map((r, i) => `<div class="hbar-row"><div class="row-between"><span>${esc(r.label)}</span><span class="num subtle">${r.n}</span></div><div class="progress" style="height:8px"><span style="width:${(r.n / max) * 100}%;background:${color || `var(--chart-${(i % 5) + 1})`}"></span></div></div>`).join('') || '<p class="subtle">Нет данных</p>'}</div>`; };
      return `${head('Аналитика численности', 'Показатели в пределах вашей зоны доступа', d.roots ? `<select class="select" data-terr><option value="">Весь Казахстан</option>${d.roots.map((t) => `<option value="${t.id}" ${+anState.territory === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>` : '')}
      <div class="grid g-4">
        <div class="card stat"><div class="stat-label"><span class="stat-icon">${icon('users')}</span>Действующих членов</div><div class="stat-value">${act}</div><div class="stat-foot">ожидают: ${a.members.pending || 0} · выбыли: ${a.members.left || 0}</div></div>
        <div class="card stat"><div class="stat-label"><span class="stat-icon" style="background:var(--blue-soft);color:var(--blue)">${icon('building')}</span>Организаций</div><div class="stat-value">${a.organizations}</div><div class="stat-foot">в среднем ${a.organizations ? Math.round(act / a.organizations) : 0} членов на ППО</div></div>
        <div class="card stat"><div class="stat-label"><span class="stat-icon" style="background:var(--amber-soft);color:var(--amber)">${icon('inbox')}</span>Заявки в работе</div><div class="stat-value">${a.open_requests}</div></div>
        <div class="card stat"><div class="stat-label"><span class="stat-icon" style="background:var(--rose-soft);color:var(--rose)">${icon('heart')}</span>Матпомощь в ${new Date().getFullYear()}</div><div class="stat-value">${compact(a.aid_paid.sum)} ₸</div><div class="stat-foot">${a.aid_paid.count} выплат</div></div>
      </div>
      <div class="grid g-wide mt-16">
        <div class="card"><div class="card-head"><h3>Динамика численности</h3><span class="subtle" style="font-size:12.5px">12 месяцев</span></div><div class="card-body">${chart({ type: 'line', labels: a.growth.map((g) => A.MONTHS[+g.month.slice(5, 7) - 1]), series: [{ label: 'Члены', values: a.growth.map((g) => g.n) }], height: 240, autoMin: true, format: (v) => Math.round(v), tipFormat: (v) => v + ' чел.' })}</div></div>
        <div class="card"><div class="card-head"><h3>По регионам</h3></div><div class="card-body">${bars(a.by_region, 'var(--chart-1)')}</div></div>
      </div>
      <div class="grid g-2 charts mt-16">
        <div class="card"><div class="card-head"><h3>Персонал по реестру</h3></div><div class="card-body">${bars(a.by_category)}</div></div>
        <div class="card"><div class="card-head"><h3>По видам организаций образования</h3></div><div class="card-body">${bars(a.by_type)}</div></div>
      </div>`;
    },
    mount(root) { $('[data-terr]', root)?.addEventListener('change', (e) => { anState.territory = e.target.value; refresh(); }); },
  };

  /* ================================================================
     Журнал действий
     ================================================================ */
  const ACTIONS = { 'auth.login': 'Вход в систему', 'auth.register': 'Регистрация', 'auth.locked': 'Блокировка после неудачных попыток', 'auth.password_changed': 'Смена пароля', 'auth.password_reset': 'Сброс пароля', 'auth.reset_requested': 'Запрос сброса пароля',
    'profile.update': 'Правка профиля', 'member.create': 'Добавлен член профсоюза', 'member.update': 'Изменены данные члена', 'member.approve': 'Приём в Профсоюз', 'member.reject': 'Отказ в приёме', 'member.exclude': 'Исключение', 'member.block': 'Блокировка аккаунта', 'member.unblock': 'Разблокировка', 'member.import': 'Импорт членов',
    'structure.create': 'Добавлен уровень структуры', 'structure.update': 'Изменён уровень структуры', 'structure.delete': 'Удалён уровень структуры', 'organization.create': 'Добавлена организация', 'organization.update': 'Изменена организация', 'organization.import': 'Импорт организаций',
    'role.assign': 'Назначена роль', 'role.revoke': 'Снята роль', 'finance.create': 'Финансовая операция', 'finance.update': 'Изменена финансовая операция', 'finance.delete': 'Удалена финансовая операция', 'finance.category_create': 'Новая категория финансов',
    'request.create': 'Подана заявка', 'request.status': 'Решение по заявке', 'announcement.save': 'Объявление', 'announcement.delete': 'Удалено объявление', 'event.create': 'Мероприятие', 'event.delete': 'Удалено мероприятие', 'proposal.reply': 'Ответ на предложение', 'document.upload': 'Загружен документ', 'document.delete': 'Удалён документ', 'cli.create_admin': 'Создан администратор (сервер)' };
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

  /* ================================================================
     Шаблоны документов Профкома (по образцам профсоюза)
     ================================================================ */
  const votes = (f) => { const za = f.za || f.present || '____'; const pr = f.pr || '0'; const vz = f.vz || '0'; return `Голосовали: «за» – «${za}», «против» – «${pr}», «воздержались» – «${vz}», решение принято ${+pr === 0 && +vz === 0 ? 'единогласно' : 'большинством голосов'}.`; };
  const lines = (txt) => String(txt || '').split('\n').map((s) => s.trim()).filter(Boolean);
  const listBlock = (txt) => { const l = lines(txt); return (l.length ? l : ['_______________________________________']).map((x, i) => ({ p: `${i + 1}. ${x}${i === l.length - 1 ? '.' : ';'}` })); };
  const dateWords = (iso) => { if (!iso) return '«___» ____________ 20___ г.'; const d = new Date(iso); return `«${String(d.getDate()).padStart(2, '0')}» ${MONTHS_FULL[d.getMonth()]} ${d.getFullYear()} г.`; };
  const myOrg = () => (me().organization ? me().organization.name : '');
  const commonFields = (extra = '') => `<div class="form-grid"><div class="field full"><label>Полное наименование организации образования (по Уставу)</label><input class="input" name="org" value="${esc(myOrg())}"></div>
    <div class="field"><label>№ протокола</label><input class="input" name="no" value="1"></div><div class="field"><label>Дата</label><input class="input" type="date" name="date" value="${new Date().toISOString().slice(0, 10)}"></div>
    <div class="field"><label>Город</label><input class="input" name="city" value="г. Астана"></div><div class="field"><label>Присутствовало, чел.</label><input class="input" type="number" name="present" min="1"></div>
    <div class="field"><label>Председатель собрания (ФИО)</label><input class="input" name="chair"></div><div class="field"><label>Секретарь собрания (ФИО)</label><input class="input" name="secretary"></div>
    <div class="field"><label>Голосовали «против»</label><input class="input" type="number" name="pr" value="0" min="0"></div><div class="field"><label>«Воздержались»</label><input class="input" type="number" name="vz" value="0" min="0"></div>${extra}</div>
    <p class="hint">По умолчанию «за» — все присутствующие. Если «против» и «воздержались» равны нулю, формулировка — «решение принято единогласно».</p>`;
  function tplModal(title, body, build) {
    openModal({ title, desc: 'Заполните поля — документ Word сформируется по образцу', wide: true, body: `<form class="stack tpl-form" data-f>${body}</form>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-go>${icon('download')}Сформировать документ</button>`,
      onMount: (m, close) => $('[data-go]', m).addEventListener('click', () => { const f = Object.fromEntries(new FormData($('[data-f]', m))); f.za = f.present; build(f); close(); toast('Документ сформирован', 'download'); }) });
  }
  const protoHead = (f, title, subtitle) => [{ center: title }, { center: subtitle }, { center: `${f.org || '____________________________________'}` }, { raw: '<p class="cc"><small>(полное наименование организации образования, в соответствии с Уставом)</small></p>' }, { center: `№ ${f.no || '____'}` },
    { raw: `<p>${esc(f.city || 'г. Астана')}<span style="float:right">${dateWords(f.date)}</span></p>` }];
  A.templates = {
    join: () => A.ui.docs.docJoin({ full_name: fullName(me()), position: me().position ? me().position.name : '', organization_full: myOrg() }),
    dues: () => A.ui.docs.docDues({ full_name: fullName(me()), position: me().position ? me().position.name : '', organization_full: myOrg() }),
    create: () => tplModal('Протокол собрания о создании ППО', commonFields(`<div class="field full"><label>Состав Профсоюзного комитета (каждый с новой строки: ФИО, должность)</label><textarea class="textarea" name="committee"></textarea></div>
      <div class="field full"><label>Председатель Профсоюзного комитета (ФИО, должность)</label><input class="input" name="pchair"></div>
      <div class="field full"><label>Контрольно-ревизионная комиссия (каждый с новой строки: ФИО, должность)</label><textarea class="textarea" name="krk"></textarea></div>`), (f) => {
      const v = votes(f); const chair = f.chair || '_________________________';
      downloadWord('Протокол о создании ППО', [...protoHead(f, 'ПРОТОКОЛ', 'собрания работников'), { p: `Присутствовало: ${f.present || '_____'} человек.` }, { p: `Председатель собрания: ${chair}.` }, { p: `Секретарь собрания: ${f.secretary || '_________________________'}.` },
        { p: `От присутствующих поступило предложение избрать председателем собрания ${chair}.` }, { p: v }, { p: `Слушали председателя собрания ${chair}:` },
        { p: `Уважаемые коллеги! По данным регистрации, на собрании присутствуют ${f.present || '_____'} человек. Есть предложение открыть собрание. Прошу голосовать.` }, { p: v }, { p: 'Собрание считается открытым.' },
        { p: 'Уважаемые коллеги! На рассмотрение собрания выносится следующая повестка дня:' },
        ...['О создании Первичной организации Профсоюза работников образования г. Астаны.', 'О принятии Положения о Первичной организации профсоюза.', 'Выборы Профсоюзного комитета Первичной организации профсоюза.', 'Выборы председателя Профсоюзного комитета Первичной организации профсоюза.', 'Выборы Контрольно-ревизионной комиссии Первичной организации профсоюза.', 'О порядке уплаты членских профсоюзных взносов.'].map((x, i) => ({ p: `${i + 1}. ${x}` })),
        { p: 'Есть предложение утвердить повестку дня. Прошу голосовать.' }, { p: v }, { p: 'Повестка дня утверждена.' },
        { p: '1. По первому вопросу повестки дня: О создании Первичной организации Профсоюза работников образования г. Астаны.' }, { p: `Слушали председателя собрания ${chair}.` }, { p: `Решили: Создать в ${f.org || '__________'} Первичную организацию Профсоюза работников образования г. Астаны.` }, { p: v },
        { p: '2. По второму вопросу повестки дня: О принятии Положения о Первичной организации профсоюза.' }, { p: `Слушали председателя собрания ${chair}.` }, { p: 'Решили: Принять Положение о Первичной организации профсоюза.' }, { p: v },
        { p: '3. По третьему вопросу повестки дня: Выборы Профсоюзного комитета Первичной организации профсоюза.' }, { p: `Слушали председателя собрания ${chair}.` }, { p: 'Решили: После обсуждения кандидатур, выбрать Профсоюзный комитет Первичной организации профсоюза в следующем составе:' }, ...listBlock(f.committee), { p: v },
        { p: '4. По четвертому вопросу повестки дня: Выборы председателя Профсоюзного комитета Первичной организации профсоюза.' }, { p: `Слушали председателя собрания ${chair}.` }, { p: `Решили: После обсуждения кандидатур, из состава Профсоюзного комитета Первичной организации профсоюза, выбрать председателем Профсоюзного комитета Первичной организации профсоюза: ${f.pchair || '__________________________'}, с полной материальной ответственностью за поступление и расходование профсоюзных взносов.` }, { p: v },
        { p: '5. По пятому вопросу повестки дня: Выборы Контрольно-ревизионной комиссии первичной организации профсоюза.' }, { p: `Слушали председателя собрания ${chair}.` }, { p: 'Решили: Выбрать Контрольно-ревизионную комиссию Первичной организации профсоюза в следующем составе:' }, ...listBlock(f.krk), { p: v },
        { p: '6. По шестому вопросу повестки дня: О порядке уплаты членских профсоюзных взносов.' }, { p: `Слушали председателя собрания ${chair}.` }, { p: 'Решили: Установить безналичную форму оплаты членских профсоюзных взносов, путем перечисления с расчетного счета организации образования на расчетный счет Профсоюза работников образования г. Астаны, на основании письменного заявления члена профсоюза.' }, { p: v },
        { sign: `Председатель собрания &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; _________________________ ${esc(f.chair || '')}<br><br>Секретарь собрания &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; _________________________ ${esc(f.secretary || '')}` }]);
    }),
    report: () => tplModal('Протокол отчётно-выборного собрания', commonFields(`<div class="field"><label>Отчётный период</label><input class="input" name="period" value="2019-2024"></div><div class="field"><label>Оценка работы профкома</label><select class="select" name="mark"><option value="удовлетворительной">Удовлетворительно</option><option value="неудовлетворительной">Неудовлетворительно</option></select></div>
      <div class="field"><label>Председатель профкома (докладчик, ФИО)</label><input class="input" name="pchairOld"></div><div class="field"><label>Председатель КРК (докладчик, ФИО)</label><input class="input" name="krkChair"></div>
      <div class="field full"><label>Новый состав профкома (нечётное количество, каждый с новой строки: ФИО, должность)</label><textarea class="textarea" name="committee"></textarea></div>
      <div class="field full"><label>Новый председатель профкома (ФИО, должность)</label><input class="input" name="pchair"></div>
      <div class="field full"><label>Новый состав КРК (нечётное количество, с новой строки)</label><textarea class="textarea" name="krk"></textarea></div>
      <div class="field full"><label>Краткое содержание отчётного доклада (для постановления)</label><textarea class="textarea" name="summary"></textarea></div>`), (f) => {
      const v = votes(f); const ch = f.pchairOld || '_________________________'; const per = f.period || '____';
      const odd = (txt) => { const n = lines(txt).length; return n && n % 2 === 0 ? ' (внимание: количество должно быть нечётным)' : ''; };
      downloadWord('Протокол отчетно-выборного собрания', [...protoHead(f, 'ПРОТОКОЛ', 'Отчетно-выборного собрания Первичной организации профсоюза'),
        { p: `Присутствовало ${f.present || '_____'} человек:` }, { p: `Председатель: ${f.chair || '_________________________'}.` }, { p: `Секретарь: ${f.secretary || '_________________________'}.` },
        { p: `Слушали председателя Профсоюзного комитета Первичной организации профсоюза ${ch}:` }, { p: `Уважаемые коллеги! По данным регистрации, на Собрании присутствуют ${f.present || '_____'} человек. Кворум имеется. Есть предложение открыть Собрание. Прошу голосовать.` }, { p: v }, { p: 'Заседание считается открытым.' },
        { p: 'Уважаемые коллеги! На Собрание выносится следующая повестка дня:' },
        ...[`Отчет о работе Профсоюзного комитета Первичной организации профсоюза за ${per} годы.`, `Отчет о работе Контрольно-ревизионной комиссии Первичной организации профсоюза за ${per} годы.`, 'О выборах Профсоюзного комитета Первичной организации профсоюза.', 'О выборах председателя Профсоюзного комитета Первичной организации профсоюза.', 'О выборе Контрольно-ревизионной комиссии Первичной организации профсоюза.'].map((x, i) => ({ p: `${i + 1}. ${x}` })),
        { p: 'Есть предложение утвердить повестку дня. Прошу голосовать.' }, { p: v }, { p: 'Повестка дня утверждена.' },
        { p: 'Уважаемые коллеги! Нам необходимо утвердить регламент Собрания. Предлагается предоставить время для докладов – до двадцати минут; выступающим в прениях – до пяти минут, при обсуждении кандидатур – до трех минут, для справок и вопросов – до двух минут. Прошу голосовать.' }, { p: v },
        { p: `1. По первому вопросу повестки дня: Отчет о работе Профсоюзного комитета Первичной организации профсоюза за ${per} годы.` }, { p: `Слушали председателя Профсоюзного комитета Первичной организации профсоюза ${ch}.` }, { p: `Решили: Работу Профсоюзного комитета Первичной организации профсоюза за ${per} годы признать ${f.mark}.` }, { p: v },
        { p: `2. По второму вопросу повестки дня: Отчет о работе Контрольно-ревизионной комиссии Первичной организации профсоюза за ${per} годы.` }, { p: `Слушали председателя Контрольно-ревизионной комиссии Первичной организации профсоюза ${f.krkChair || '_________________________'}.` }, { p: `Решили: Работу Контрольно-ревизионной комиссии Первичной организации профсоюза за ${per} годы признать удовлетворительной.` }, { p: v },
        { p: `Слушали председателя Профсоюзного комитета Первичной организации профсоюза ${ch}:` }, { p: 'Уважаемые коллеги! Перед тем, как перейти к рассмотрению следующего вопроса повестки дня, нам необходимо утвердить форму голосования при принятии решений (тайное или открытое). Есть предложение утвердить открытую форму голосования. Прошу голосовать.' }, { p: v },
        { p: '3. По третьему вопросу повестки дня: О выборах Профсоюзного комитета Первичной организации профсоюза.' }, { p: `Слушали председателя Профсоюзного комитета Первичной организации профсоюза ${ch}.` }, { p: 'Решили: После обсуждения кандидатур, избрать Профсоюзный комитет Первичной организации профсоюза в следующем составе:' + odd(f.committee) }, ...listBlock(f.committee), { p: v },
        { p: '4. По четвертому вопросу повестки дня: О выборах председателя Профсоюзного комитета Первичной организации профсоюза.' }, { p: `Слушали председателя Профсоюзного комитета Первичной организации профсоюза ${ch}.` }, { p: `Решили: После обсуждения кандидатур, из состава Профсоюзного комитета Первичной организации профсоюза, избрать председателем Профсоюзного комитета Первичной организации профсоюза: ${f.pchair || '__________________________'}, с полной материальной ответственностью за поступление и расходование профсоюзных взносов.` }, { p: v },
        { p: '5. По пятому вопросу повестки дня: О выборе Контрольно-ревизионной комиссии Первичной организации профсоюза.' }, { p: `Слушали председателя Профсоюзного комитета Первичной организации профсоюза ${ch}.` }, { p: 'Решили: После обсуждения кандидатур, избрать Контрольно-ревизионную комиссию Первичной организации профсоюза в следующем составе:' + odd(f.krk) }, ...listBlock(f.krk), { p: v },
        { sign: `Председатель &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; _________________________ ${esc(f.chair || '')}<br><br>Секретарь &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; _________________________ ${esc(f.secretary || '')}` },
        { raw: '<br style="page-break-before:always">' }, { title: 'ПОСТАНОВЛЕНИЕ №' + (f.no || '__') }, { center: 'отчётно-выборного собрания первичной профсоюзной организации' }, { center: f.org || '' }, { raw: `<p>${dateWords(f.date)}<span style="float:right">${esc(f.city || 'г. Астана')}</span></p>` },
        { p: `Заслушав и обсудив доклад председателя профкома ${ch}, собрание первичной профсоюзной организации отмечает, что профкомом за отчетный период проведена работа${f.summary ? ': ' + f.summary : '.'}` },
        { p: 'Профсоюзное собрание ПОСТАНОВЛЯЕТ:' }, { p: `1. Отчетный доклад председателя профкома за отчетный период признать ${f.mark === 'удовлетворительной' ? 'удовлетворительным' : 'неудовлетворительным'}.` }, { p: '2. Отчет ревизионной комиссии принять к сведению.' },
        { p: '3. Избрать в новый состав профкома: ' + (lines(f.committee).join('; ') || '__________') + '.' }, { p: `4. Избрать председателем профкома ${f.pchair || '__________'}.` }, { p: '5. Избрать ревизионную комиссию в составе: ' + (lines(f.krk).join('; ') || '__________') + '.' },
        { p: '6. Обязать профком активизировать работу первичной профсоюзной организации, систематически проводить профсоюзные собрания.' }, { p: '7. Рекомендовать профкому для стимулирования членов профсоюза проводить различные смотры и конкурсы в коллективе.' }, { p: '8. Профкому обратить внимание на выполнение обязательств коллективного договора.' },
        { sign: `Председатель собрания &nbsp;&nbsp;&nbsp;&nbsp; _____________________<br><br>Секретарь собрания &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; _____________________` }]);
    }),
    meeting: () => tplModal('Протокол заседания профкома', commonFields(`<div class="field full"><label>Приглашённые (необязательно)</label><input class="input" name="invited"></div><div class="field full"><label>Вопросы повестки дня</label><div data-items class="stack" style="gap:10px"></div><button type="button" class="btn btn-sm mt-8" data-add-item>${icon('plus', 'i-sm')}Добавить вопрос</button></div>`), (f) => {
      const items = []; for (let i = 0; f['q' + i] !== undefined; i++) if (f['q' + i]) items.push({ q: f['q' + i], s: f['s' + i], r: f['r' + i] });
      const v = votes(f);
      downloadWord('Протокол заседания профкома', [...protoHead(f, 'ПРОТОКОЛ', 'заседания Профсоюзного комитета Первичной организации профсоюза'), { p: `Присутствовали: ${f.present || '_____'} членов профкома.` }, f.invited ? { p: `Приглашены: ${f.invited}.` } : { raw: '' },
        { p: `Председательствующий: ${f.chair || '__________'}. Секретарь: ${f.secretary || '__________'}.` }, { p: 'ПОВЕСТКА ДНЯ:' }, ...items.map((x, i) => ({ p: `${i + 1}. ${x.q}` })),
        ...items.flatMap((x, i) => [{ p: `${i + 1}. По ${i + 1}-му вопросу: ${x.q}` }, { p: `Слушали: ${x.s || '__________'}.` }, { p: `Решили: ${x.r || '__________'}.` }, { p: v }]),
        { sign: `Председательствующий &nbsp;&nbsp;&nbsp; _________________ ${esc(f.chair || '')}<br><br>Секретарь &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; _________________ ${esc(f.secretary || '')}` }]);
    }),
    plan: () => {
      const presets = ['Отчётное профсоюзное собрание', 'Заседание профкома (ежемесячно)', 'Сверка списков членов профсоюза', 'Мероприятия к 8 Марта и Наурызу', 'Оздоровление членов профсоюза', 'Спартакиада работников образования', 'День учителя', 'Новогодние мероприятия для детей членов профсоюза', 'Контроль выполнения коллективного договора', 'Отчёт КРК о расходовании средств'];
      openModal({ title: 'План работы Профкома', desc: 'Выберите мероприятия и сроки — документ сформируется таблицей', wide: true,
        body: `<form class="stack tpl-form" data-f><div class="form-grid"><div class="field"><label>Год</label><input class="input" name="year" value="${new Date().getFullYear() + (new Date().getMonth() > 9 ? 1 : 0)}"></div><div class="field"><label>Утверждён протоколом №</label><input class="input" name="no"></div><div class="field full"><label>Организация</label><input class="input" name="org" value="${esc(myOrg())}"></div></div>
          <div class="plan-rows" data-rows>${presets.map((p, i) => `<div class="plan-row"><input class="input" name="w${i}" value="${esc(p)}"><input class="input" name="t${i}" placeholder="Срок"><input class="input" name="r${i}" placeholder="Ответственный" value="Председатель профкома"></div>`).join('')}</div><button type="button" class="btn btn-sm" data-add-row>${icon('plus', 'i-sm')}Добавить строку</button></form>`,
        foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-go>${icon('download')}Сформировать документ</button>`,
        onMount: (m, close) => {
          let n = presets.length;
          $('[data-add-row]', m).addEventListener('click', () => { $('[data-rows]', m).insertAdjacentHTML('beforeend', `<div class="plan-row"><input class="input" name="w${n}" placeholder="Мероприятие"><input class="input" name="t${n}" placeholder="Срок"><input class="input" name="r${n}" placeholder="Ответственный"></div>`); n++; });
          $('[data-go]', m).addEventListener('click', () => {
            const f = Object.fromEntries(new FormData($('[data-f]', m))); const rows = [];
            for (let i = 0; i < n; i++) if ((f['w' + i] || '').trim()) rows.push([f['w' + i], f['t' + i], f['r' + i]]);
            downloadWord('План работы Профкома ' + f.year, [{ right: `УТВЕРЖДЁН<br>на заседании Профсоюзного комитета<br>протокол № ${esc(f.no || '___')} от «___» ________ 20__ г.` }, { title: `ПЛАН РАБОТЫ ПРОФСОЮЗНОГО КОМИТЕТА НА ${f.year} ГОД` }, { center: f.org },
              { raw: `<table><tr><th style="width:6%">№</th><th>Мероприятие</th><th style="width:20%">Срок</th><th style="width:26%">Ответственный</th></tr>${rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r[0])}</td><td>${esc(r[1] || '')}</td><td>${esc(r[2] || '')}</td></tr>`).join('')}</table>` },
              { sign: 'Председатель профкома &nbsp;&nbsp;&nbsp;&nbsp; _____________________' }]);
            close(); toast('План сформирован', 'download');
          });
        } });
    },
  };
  // динамические вопросы для протокола заседания
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-add-item]'); if (!b) return;
    const box = b.parentElement.querySelector('[data-items]'); const i = box.children.length;
    box.insertAdjacentHTML('beforeend', `<div class="card" style="padding:12px"><div class="field"><label>Вопрос ${i + 1}</label><input class="input" name="q${i}"></div><div class="form-grid mt-8"><div class="field"><label>Слушали</label><input class="input" name="s${i}"></div><div class="field"><label>Решили</label><input class="input" name="r${i}"></div></div></div>`);
  });
  const _meeting = A.templates.meeting; A.templates.meeting = () => { _meeting(); setTimeout(() => { const b = document.querySelector('[data-add-item]'); b && b.click(); }, 50); };
})();
