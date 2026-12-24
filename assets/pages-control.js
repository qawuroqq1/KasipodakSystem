/* ==========================================================================
   KasipodakSystem — панель главного администратора: состояние системы, входы
   профорганизаций и все учётные записи. Права проверяет сервер (system.admin).
   ========================================================================== */
(function () {
  'use strict';
  const A = window.App;
  const { icon, esc, $, $$, MEMBER_STATUS, statusBadge, dateRu, errMsg, me, plural, avatar, toast, openModal, confirmDialog, openMenu, go, refresh, pages } = A;
  const { head, empty, showErrors, busy } = A.ui;
  const when = (s) => (s ? `${dateRu(String(s).slice(0, 10))}, ${String(s).slice(11, 16)}` : 'ещё не входил');
  const tile = (href, ic, label, value, foot, warn) => `<a class="card stat stat-link" href="${href}"><div class="stat-label"><span class="stat-icon">${icon(ic)}</span>${label}</div><div class="stat-value" ${warn ? 'style="color:var(--amber)"' : ''}>${value}</div><div class="stat-foot">${foot}</div></a>`;

  /* ---------------------------------------------------------------- Панель управления */
  pages.control = {
    title: 'Панель управления', perm: 'system.admin',
    load: async () => { const [o, u] = await Promise.all([API.get('/admin/overview'), API.get('/union-orgs')]); return { ...o, orgs: u.items }; },
    render(ctx, d) {
      const c = d.counts; const at = d.attention; const s = d.server;
      const warn = (n, text, href, btn, ic = 'alert') => (n ? `<div class="ctl-row"><span class="ico-box amber">${icon(ic)}</span><div class="grow">${text}</div>${href ? `<a class="btn btn-sm" href="${href}">${btn}</a>` : ''}</div>` : '');
      const list = [
        s.mail ? '' : warn(1, '<b>Почта не настроена.</b> Коды для входа и письма «Забыли пароль?» не отправляются.', '', '', 'mail'),
        warn(c.pending, `<b>${c.pending} ${plural(c.pending, 'человек ждёт', 'человека ждут', 'человек ждут')} приёма</b> в Профсоюз`, '#/members?status=pending', 'Открыть', 'user-plus'),
        warn(at.no_login.length, `<b>Нет входа Админ-1:</b> ${esc(at.no_login.map((x) => x.name).join('; '))}`, '', '', 'key'),
        warn(at.no_chair, `<b>${at.no_chair} ${plural(at.no_chair, 'Профком', 'Профкома', 'Профкомов')} без председателя</b> в системе`, '#/ppo', 'Профкомы', 'building'),
        warn(at.no_app, `<b>${at.no_app} ${plural(at.no_app, 'администратор', 'администратора', 'администраторов')} без Google Authenticator</b>: пока входят по коду из письма`, '#/accounts?kind=admins', 'Показать', 'lock'),
        warn(at.locked_day, `<b>Подбор пароля:</b> за сутки вход блокировался ${at.locked_day} ${plural(at.locked_day, 'раз', 'раза', 'раз')}`, '#/audit', 'Журнал', 'shield'),
        warn(at.blocked, `<b>${at.blocked} ${plural(at.blocked, 'учётная запись заблокирована', 'учётные записи заблокированы', 'учётных записей заблокировано')}</b>`, '#/accounts?kind=blocked', 'Показать', 'lock'),
      ].join('');
      const kv = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
      const acc = (o, slot) => { const a = (o.accounts || []).find((x) => x.slot === slot); return `<div class="ctl-acc"><div class="grow"><div class="subtle">Админ-${slot}${slot === 2 ? ' · просмотр' : ''}</div>${a ? `<b>${esc(a.email)}</b><div class="subtle">${a.last_login_at ? 'вход ' + esc(when(a.last_login_at)) : 'ещё не входил'}</div>` : '<span class="muted">Вход не создан</span>'}</div><button class="btn btn-sm ${a ? '' : 'btn-primary'}" data-acc="${o.id}:${slot}">${a ? 'Изменить' : 'Создать'}</button></div>`; };
      return `${head('Панель управления', 'Вся система: ЦК, Горкомы, Профкомы и люди', `<a class="btn btn-primary" href="#/accounts">${icon('users')}Учётные записи</a>`)}
      <div class="grid g-4" style="margin-bottom:16px">
        ${tile('#/members', 'users', 'Члены профсоюза', c.members, 'действующие')}
        ${tile('#/members?status=pending', 'user-plus', 'Ждут приёма', c.pending, 'новые заявления', c.pending)}
        ${tile('#/requests', 'inbox', 'Открытые заявки', c.requests, 'в Профкомах и Горкомах')}
        ${tile('#/accounts', 'key', 'Учётные записи', c.users, `за сутки ${plural(c.active_day, 'вошёл', 'вошли', 'вошли')}: ${c.active_day}`)}
      </div>
      <div class="grid g-main">
        <div class="stack">
          <div class="card"><div class="card-head"><h3>Требует внимания</h3></div><div class="card-body ctl-list">${list || `<div class="ctl-row"><span class="ico-box accent">${icon('check')}</span><div class="grow">Всё в порядке, срочных дел нет.</div></div>`}</div></div>
          <div class="card"><div class="card-head"><h3>Входы профорганизаций</h3><a class="btn btn-sm" href="#/structure">${icon('plus', 'i-sm')}Новая — в «Структуре»</a></div><div class="card-body ctl-list">
            ${d.orgs.map((o) => `<div class="ctl-org"><div class="row" style="gap:10px"><b class="grow">${esc(o.short_name)}</b><span class="tag">${esc(o.level_label)}</span><button class="btn btn-sm btn-ghost" data-org="${o.id}" title="Изменить профиль">${icon('edit', 'i-sm')}</button></div><div class="ctl-accs">${acc(o, 1)}${acc(o, 2)}</div></div>`).join('') || empty('building', 'Профорганизаций нет', '')}
          </div></div>
        </div>
        <div class="stack">
          <div class="card"><div class="card-head"><h3>Сервер</h3></div><div class="card-body"><dl class="kv" style="grid-template-columns:auto 1fr">
            ${kv('Почта', s.mail ? '<span class="badge approved">Работает</span>' : '<span class="badge rejected">Не настроена</span>')}
            ${s.files === undefined ? '' : kv('Файлы', s.files ? '<span class="badge approved">Сохраняются</span>' : '<span class="badge rejected">Не сохраняются</span>')}
            ${s.mail_from && s.mail ? kv('Отправитель', esc(s.mail_from)) : ''}
            ${kv('Вход с кодом', { admins: 'для администраторов', all: 'для всех', none: 'выключен' }[s.two_factor] || esc(s.two_factor))}
            ${s.disk_free !== null ? kv('Свободно на диске', s.disk_free + '%') : ''}
            ${s.version ? kv('Версия', `<span class="num">${esc(s.version)}</span>`) : ''}${s.updated_at ? kv('Обновлено', esc(when(s.updated_at))) : ''}
          </dl></div></div>
          <div class="card card-pad stack" style="gap:8px"><b>Быстрые переходы</b>
            ${[['#/structure', 'tree', 'Структура'], ['#/ppo', 'building', 'Профкомы и кассы'], ['#/admins', 'key', 'Роли и права'], ['#/audit', 'history', 'Журнал действий'], ['#/analytics', 'chart', 'Аналитика']].map(([h, ic, l]) => `<a class="btn btn-block" style="justify-content:flex-start" href="${h}">${icon(ic)}${l}</a>`).join('')}</div>
        </div>
      </div>`;
    },
    mount(root, ctx, d) {
      const org = (id) => d.orgs.find((o) => o.id === +id);
      $$('[data-acc]', root).forEach((b) => b.addEventListener('click', () => { const [id, slot] = b.dataset.acc.split(':'); const o = org(id); A.ui.unionAccount(o, +slot, (o.accounts || []).find((a) => a.slot === +slot), refresh); }));
      $$('[data-org]', root).forEach((b) => b.addEventListener('click', () => A.ui.editUnionOrg(org(b.dataset.org), refresh)));
    },
  };

  /* ---------------------------------------------------------------- Учётные записи */
  const st = { q: '', kind: 'all', page: 1 };
  const KINDS = [['all', 'Все'], ['admins', 'Администраторы'], ['orgs', 'Профорганизации'], ['members', 'Члены'], ['pending', 'Ждут приёма'], ['never', 'Не входили'], ['blocked', 'Заблокированы']];
  pages.accounts = {
    title: 'Учётные записи', perm: 'system.admin', parent: ['control', 'Панель управления'],
    load: (ctx) => { if (ctx.query.kind && ctx.query.kind !== st.from) { st.kind = ctx.query.kind; st.from = ctx.query.kind; st.page = 1; } return API.get('/admin/users', { q: st.q, kind: st.kind, page: st.page }); },
    render(ctx, d) {
      return `${head('Учётные записи', 'Все, кто может войти в систему. Каждое действие записывается в журнал.')}
      <div class="card"><div class="toolbar"><input class="input" type="search" data-q value="${esc(st.q)}" placeholder="ФИО, почта, телефон или профбилет" aria-label="Поиск" style="flex:1;min-width:220px"></div>
      <div class="toolbar"><div class="segmented">${KINDS.map(([k, l]) => `<button class="${st.kind === k ? 'active' : ''}" data-kind="${k}">${l}</button>`).join('')}</div></div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Кто</th><th class="hide-m">Роль</th><th class="hide-m">Последний вход</th><th>Защита</th><th></th></tr></thead><tbody>
      ${d.items.map((a) => `<tr><td><div class="t">${esc(a.full_name)}</div><div class="subtle" style="font-size:12.5px;overflow-wrap:anywhere">${esc(a.email)} · <span class="num">${esc(a.phone)}</span></div>${a.ticket_number ? `<div class="subtle num" style="font-size:12px">${esc(a.ticket_number)}</div>` : ''}</td>
        <td class="hide-m"><span class="tag">${esc(a.role)}</span>${a.organization ? `<div class="subtle" style="font-size:12.5px;margin-top:4px">${esc(a.organization)}</div>` : ''}</td>
        <td class="hide-m subtle">${esc(when(a.last_login_at))}</td>
        <td>${a.is_blocked ? '<span class="badge rejected">Заблокирован</span>' : a.member_status === 'pending' ? statusBadge('pending', MEMBER_STATUS) : a.two_factor ? '<span class="badge approved">Код с телефона</span>' : '<span class="subtle">Пароль</span>'}</td>
        <td style="text-align:right">${a.can_edit ? `<button class="icon-btn" data-menu="${a.id}" aria-label="Действия">${icon('more')}</button>` : '<span class="subtle" style="font-size:12px">главный</span>'}</td></tr>`).join('') || `<tr><td colspan="5">${empty('users', 'Никого не нашли', 'Измените запрос или фильтр')}</td></tr>`}
      </tbody></table></div>
      <div class="pager"><span class="num">Всего: ${d.total}</span><div class="row" style="gap:6px"><button class="btn btn-sm" data-p="${d.page - 1}" ${d.page <= 1 ? 'disabled' : ''}>Назад</button><span class="num">${d.page} из ${d.pages}</span><button class="btn btn-sm" data-p="${d.page + 1}" ${d.page >= d.pages ? 'disabled' : ''}>Дальше</button></div></div></div>`;
    },
    mount(root, ctx, d) {
      const q = $('[data-q]', root); let t;
      q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(async () => { st.q = q.value.trim(); st.page = 1; const pos = q.selectionStart; await refresh(); const n = $('[data-q]'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 350); });
      $$('[data-kind]', root).forEach((b) => b.addEventListener('click', () => { st.kind = b.dataset.kind; st.page = 1; refresh(); }));
      $$('[data-p]', root).forEach((b) => b.addEventListener('click', () => { st.page = +b.dataset.p; refresh(); }));
      $$('[data-menu]', root).forEach((b) => b.addEventListener('click', () => actions(b, d.items.find((x) => x.id === +b.dataset.menu))));
    },
  };
  function actions(anchor, a) {
    const run = async (fn, ok) => { try { const r = await fn(); toast(typeof ok === 'function' ? ok(r) : ok); refresh(); } catch (e) { toast(errMsg(e), 'alert'); } };
    openMenu(anchor, [
      { label: 'Логин и телефон', icon: 'edit', action: () => editLogin(a) },
      { label: 'Отправить ссылку для пароля', icon: 'mail', action: () => run(() => API.post(`/admin/users/${a.id}/reset-link`, {}), (r) => r.message) },
      { label: 'Выдать временный пароль', icon: 'key', action: () => tempPassword(a) },
      ...(a.two_factor ? [{ label: 'Отключить потерянный телефон', icon: 'lock', action: async () => { if (await confirmDialog({ title: 'Отключить Authenticator?', text: `${a.full_name}: коды со старого телефона перестанут работать, при входе телефон подключится заново.`, okText: 'Отключить' })) run(() => API.post(`/admin/users/${a.id}/2fa-reset`, {}), 'Телефон отключён'); } }] : []),
      ...(a.is_org ? [] : [{ label: 'Карточка в «Членах профсоюза»', icon: 'user', action: () => go('#/members?open=' + a.id) }]),
      a.is_blocked ? { label: 'Разблокировать', icon: 'check', action: () => run(() => API.post(`/admin/users/${a.id}/unblock`, {}), 'Доступ возвращён') } : { label: 'Заблокировать', icon: 'lock', danger: true, action: () => block(a) },
    ]);
  }
  function form(title, desc, body, okText, send) {
    openModal({ title, desc, body: `<form class="stack" data-f novalidate>${body}</form>`, foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-ok>${okText}</button>`,
      onMount: (m, close) => { const f = $('[data-f]', m); const go_ = async (e) => { e && e.preventDefault(); const b = $('[data-ok]', m); busy(b, true); try { await send(Object.fromEntries(new FormData(f)), close); } catch (err) { showErrors(f, err); } busy(b, false); };
        f.addEventListener('submit', go_); $('[data-ok]', m).addEventListener('click', go_); } });
  }
  const editLogin = (a) => form('Логин и телефон', a.full_name, `<div class="field"><label>Электронная почта (логин)</label><input class="input" type="email" name="email" value="${esc(a.email)}" autocomplete="off"></div><div class="field"><label>Телефон</label><input class="input" name="phone" value="${esc(a.phone)}"></div><p class="hint">На эту почту приходят коды для входа и ссылка «Забыли пароль?».</p>`, 'Сохранить',
    async (b, close) => { await API.patch('/admin/users/' + a.id, b); close(); toast('Сохранено'); refresh(); });
  const block = (a) => form('Заблокировать вход', a.full_name, '<div class="field"><label>Причина</label><input class="input" name="reason" placeholder="Например, уволился"></div><p class="hint">Человек сразу выйдет из системы на всех устройствах. Его данные сохранятся.</p>', 'Заблокировать',
    async (b, close) => { await API.post(`/admin/users/${a.id}/block`, b); close(); toast('Вход заблокирован'); refresh(); });
  async function tempPassword(a) {
    if (!(await confirmDialog({ title: 'Выдать временный пароль?', text: `${a.full_name}: старый пароль перестанет работать, а подключённый телефон отключится. Если почта у человека верная, лучше отправить ссылку.`, okText: 'Выдать' }))) return;
    try {
      const r = await API.post(`/admin/users/${a.id}/password`, {});
      openModal({ title: 'Временный пароль', desc: a.full_name, body: `<div class="ctl-pw num">${esc(r.temp_password)}</div><p class="hint">Показывается один раз. Передайте лично и попросите сменить в «Моём профиле».</p>`, foot: '<button class="btn btn-primary" data-close>Готово</button>' });
      refresh();
    } catch (e) { toast(errMsg(e), 'alert'); }
  }
})();
