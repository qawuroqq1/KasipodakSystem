/* ==========================================================================
   KasipodakSystem — документы ППО для Горкома (задание 30.12.2026):
   ходатайства о награждении, отчёт по финансам, акт Ревизионной комиссии,
   статистическая форма № 1 (02.01.2027).
   Список, карточка документа, отправка и решение Горкома.
   ========================================================================== */
(function () {
  'use strict';
  const A = window.App;
  const { icon, esc, $, $$, dateRu, errMsg, can, toast, confirmDialog, downloadWord, printWord, wordBody, refresh, pages } = A;
  const { head, empty, busy } = A.ui;
  const BADGE = { draft: '', sent: 'sent', approved: 'approved', rejected: 'rejected', fixed: 'sent' };
  const badge = (x) => `<span class="badge ${BADGE[x.status]}">${esc(x.status_label)}</span>`;
  const ICON = { award: 'award', fin_report: 'wallet', fin_act: 'file', stat_form: 'chart' };
  const st = { group: 'award', status: '', q: '' };
  const TITLES = { award: ['Награждение', 'Ходатайства о Грамотах и Благодарственных письмах'], finance: ['Финансовые документы', 'Отчёты по финансам и акты Ревизионной комиссии'], stats: ['Статистические данные', 'Форма № 1: сведения о профсоюзном членстве'] };
  const GROUP_OF = { award: 'award', fin_report: 'finance', fin_act: 'finance', stat_form: 'stats' };
  const EMPTY = { award: 'Составьте ходатайство: выберите человека, награду и основание', finance: 'Начните с отчёта по финансам: акт возьмёт суммы из него', stats: 'Составьте форму № 1: цифры система посчитает по списку членов Профсоюза' };
  const PERM = ['requests.review', 'requests.final', 'requests.view', 'finreport.manage'];
  /** Бухгалтер Горкома: из всех документов ППО видит только отчёты по финансам. */
  const buh = () => can('finreport.manage') && !can('requests.review') && !can('requests.final') && !can('requests.view');

  pages.submissions = {
    title: () => buh() ? 'Отчёты по финансам' : TITLES[st.group][0], perm: PERM,
    load(ctx) { if (buh()) st.group = 'finance'; if (TITLES[ctx.query.group] && ctx.query.group !== st.group) { st.group = ctx.query.group; st.status = ''; st.q = ''; } return API.get('/submissions', { group: st.group }); },
    render(ctx, d) {
      const own = d.can_create; const q = st.q.toLowerCase();
      const list = d.items.filter((x) => (!st.status || x.status === st.status) && (!q || (x.title + ' ' + x.organization + ' ' + x.id).toLowerCase().includes(q)));
      const add = !own ? '' : st.group === 'stats' ? `<button class="btn btn-primary" data-new="statForm">${icon('plus')}Новая форма</button>` : st.group === 'award' ? `<button class="btn btn-primary" data-new="award">${icon('plus')}Новое ходатайство</button>`
        : `<button class="btn" data-new="finAct">${icon('plus')}Акт ревкомиссии</button><button class="btn btn-primary" data-new="finReport">${icon('plus')}Отчёт по финансам</button>`;
      const tabs = [['', 'Все'], ...(own ? [['draft', 'Черновики']] : []), ['sent', 'В Горкоме'], ['approved', st.group === 'award' ? 'Согласованы' : 'Приняты'], ['rejected', st.group === 'award' ? 'Отказано' : 'Возвращены']];
      return `${buh() ? head('Отчёты по финансам', 'Отчёты первичных организаций: проверьте, при необходимости исправьте и примите') : head(TITLES[st.group][0], TITLES[st.group][1], add)}${A.ui.reqTabs(st.group)}
        <div class="card"><div class="toolbar wrap"><div class="segmented">${tabs.map(([k, l]) => `<button class="${st.status === k ? 'active' : ''}" data-status="${k}">${l}</button>`).join('')}</div><span style="flex:1"></span>
          <div class="input-icon">${icon('search')}<input class="input" data-q placeholder="${st.group === 'award' ? 'ФИО или организация' : 'Организация или год'}" value="${esc(st.q)}"></div></div>
          <div class="list">${list.map((x) => `<a class="list-item" href="#/submissions/${x.id}"><span class="ico-box">${icon(ICON[x.kind])}</span><div class="grow"><div class="t">${esc(x.title)}</div><div class="s">№${x.id} · ${own ? '' : esc(x.organization) + ' · '}${x.sent_at ? 'отправлен ' + dateRu(x.sent_at) : 'изменён ' + dateRu(x.updated_at)}</div></div>${badge(x)}</a>`).join('')
            || empty({ award: 'award', stats: 'chart' }[st.group] || 'wallet', d.items.length ? 'Ничего не найдено' : 'Здесь пока пусто', d.items.length ? 'Измените поиск или статус' : own ? EMPTY[st.group] : 'Документы от Профкомов появятся здесь')}</div></div>`;
    },
    mount(root) {
      $$('[data-status]', root).forEach((b) => b.addEventListener('click', () => { st.status = b.dataset.status; refresh(); }));
      $$('[data-new]', root).forEach((b) => b.addEventListener('click', () => A.docs.open(b.dataset.new)));
      const qi = $('[data-q]', root); qi.addEventListener('input', A.debounce(() => { st.q = qi.value.trim(); refresh().then(() => { const n = $('[data-q]'); n && (n.focus(), n.setSelectionRange(n.value.length, n.value.length)); }); }, 250));
    },
  };

  pages['submissions/:id'] = {
    title: (ctx) => 'Документ №' + ctx.parts[1], parent: () => (buh() ? ['submissions', 'Отчёты по финансам'] : ['requests', 'Заявки']), perm: PERM,
    load: (ctx) => API.get('/submissions/' + ctx.parts[1]),
    render(ctx, d) {
      const x = d.item; const award = x.kind === 'award'; const t = A.docs.templates[A.docs.TPL_OF[x.kind]];
      const tl = { draft: 'edit', sent: 'send', approved: 'check', rejected: 'x', fixed: 'edit' };
      const info = x.status === 'approved' ? ['callout-success', 'check-circle', award ? 'Ходатайство согласовано' : 'Документ принят Горкомом', x.can_print_hint || (A.docs.isPpo() ? 'Распечатайте документ, подпишите, поставьте печать и передайте в Горком.' : '')]
        : x.status === 'rejected' ? ['callout-danger', 'alert', award ? 'Отказано' : 'Возвращён на доработку', 'Причина: ' + (x.decision_comment || '—') + (x.can_edit ? '. Исправьте документ и отправьте снова.' : '')]
        : x.status === 'sent' && !x.can_decide ? (A.docs.isPpo() ? ['', 'send', 'Документ в Горкоме', (x.kind === 'fin_report' ? 'Отчёт проверяют бухгалтеры Горкома. ' : '') + 'Вы получите уведомление о решении.']
          : x.kind === 'fin_report' ? ['', 'eye', 'Только просмотр', 'Отчёт проверяют, правят и принимают бухгалтеры Горкома.'] : null) : null;
      return `<div class="page-head"><div><div class="row wrap" style="gap:8px;margin-bottom:8px"><span class="subtle num">№${x.id}</span>${badge(x)}</div><h1>${esc(x.title)}</h1><p>${esc(award ? 'Ходатайство о награждении' : t.title.ru)} · ${esc(x.organization)}</p></div>
        <div class="page-actions"><button class="btn" data-print>${icon('file')}Печать</button><button class="btn" data-word>${icon('download')}Word</button>${x.can_fix ? `<button class="btn" data-fix>${icon('edit')}Исправить</button>` : ''}${can('content.manage') ? `<button class="btn" data-arch>${icon('archive')}В архив</button>` : ''}${x.can_edit ? `<button class="btn" data-edit>${icon('edit')}Исправить</button><button class="btn btn-primary" data-send>${icon('send')}${award ? 'Отправить на согласование' : 'Отправить в Горком'}</button>` : ''}</div></div>
      <div class="grid g-main"><div class="stack">
        ${info ? `<div class="callout ${info[0]}">${icon(info[1])}<div><div class="t">${info[2]}</div>${info[3] ? `<p>${esc(info[3])}</p>` : ''}</div></div>` : ''}
        ${x.warnings.length && x.status !== 'approved' ? `<div class="callout amber">${icon('alert')}<div><div class="t">Проверьте по Положению о наградах</div>${x.warnings.map((w) => `<p>${esc(w)}.</p>`).join('')}</div></div>` : ''}
        ${x.can_decide ? `<div class="card card-pad stack"><b>${x.kind === 'fin_report' ? 'Решение бухгалтера' : 'Решение Горкома'}</b><div class="field"><label for="sb-c">Комментарий или причина отказа</label><textarea class="textarea" id="sb-c" data-comment style="min-height:72px" placeholder="При отказе причина обязательна, её увидит Профком"></textarea></div>
          <div class="row wrap" style="justify-content:flex-end"><button class="btn btn-danger" data-dec="rejected">${icon('x')}${award ? 'Отказать' : 'Вернуть на доработку'}</button><button class="btn btn-success" data-dec="approved">${icon('check')}${award ? 'Согласовать' : 'Принять'}</button></div></div>` : ''}
        <div class="card sub-paper"><div class="paper">${wordBody(t.build(A.docs.clean(x.data), 'ru'))}</div></div>
        ${x.can_delete ? `<div class="row" style="justify-content:flex-end"><button class="btn btn-danger" data-del>${icon('trash')}Удалить черновик</button></div>` : ''}
      </div><div class="card"><div class="card-head"><h3>История</h3></div><div class="card-body"><div class="timeline">${x.history.slice().reverse().map((h) => `<div class="tl-item"><span class="tl-dot ${BADGE[h.status]}">${icon(tl[h.status])}</span><div><div class="t">${esc(h.label)}</div><div class="s">${dateRu(h.created_at)}${h.last_name ? ' · ' + esc([h.first_name, h.last_name].filter(Boolean).join(' ')) : ''}</div>${h.comment ? `<div class="c">${esc(h.comment)}</div>` : ''}</div></div>`).join('')}</div></div></div></div>`;
    },
    mount(root, ctx, d) {
      const x = d.item; const key = A.docs.TPL_OF[x.kind]; const t = A.docs.templates[key]; const blocks = () => t.build(A.docs.clean(x.data), 'ru');
      const name = x.kind === 'award' ? 'Ходатайство: ' + x.title : `${x.title} — ${x.organization}`;
      $('[data-print]', root).addEventListener('click', () => printWord(name, blocks()));
      $('[data-word]', root).addEventListener('click', () => { downloadWord(name, blocks()); toast('Документ сформирован', 'download'); });
      $('[data-arch]', root)?.addEventListener('click', () => A.docs.saveToArchive(key, { lang: 'ru', values: x.data }, name, t));
      $('[data-edit]', root)?.addEventListener('click', () => A.docs.open(key, { values: x.data, submission: x.id }));
      $('[data-fix]', root)?.addEventListener('click', () => A.docs.open(key, { values: x.data, submission: x.id, fix: x.updated_at }));
      const act = async (b, fn, msg, ic) => { busy(b, true); try { await fn(); toast(msg, ic || 'check'); refresh(); } catch (e) { toast(errMsg(e), 'alert'); busy(b, false); } };
      $('[data-send]', root)?.addEventListener('click', async (e) => { const b = e.currentTarget;
        if (await confirmDialog({ title: 'Отправить документ в Горком?', text: 'Исправить его можно будет только после возврата.', okText: 'Отправить' })) act(b, () => API.post(`/submissions/${x.id}/send`, {}), 'Документ отправлен в Горком', 'send'); });
      $$('[data-dec]', root).forEach((b) => b.addEventListener('click', () => { const ci = $('[data-comment]', root); const comment = ci.value.trim(); const to = b.dataset.dec;
        if (to === 'rejected' && !comment) { ci.focus(); ci.classList.add('invalid'); toast('Укажите причину', 'alert'); return; }
        act(b, () => API.post(`/submissions/${x.id}/decision`, { status: to, comment }), to === 'approved' ? (x.kind === 'award' ? 'Ходатайство согласовано' : 'Документ принят') : 'Решение отправлено Профкому'); }));
      $('[data-del]', root)?.addEventListener('click', async () => { if (!(await confirmDialog({ title: 'Удалить черновик?', text: x.title, okText: 'Удалить', danger: true }))) return;
        try { await API.del('/submissions/' + x.id); toast('Черновик удалён'); location.hash = '#/submissions?group=' + GROUP_OF[x.kind]; } catch (e) { toast(errMsg(e), 'alert'); } });
    },
  };
})();
