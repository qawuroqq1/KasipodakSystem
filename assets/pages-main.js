/* ==========================================================================
   KasipodakSystem — вход, регистрация, личный кабинет ЧП
   (обзор, профиль, объявления, мероприятия, предложения, заявки, документы)
   ========================================================================== */
(function () {
  'use strict';
  const A = window.App;
  const { icon, brandMark, esc, fmtDate, fmtTime, relTime, money, plural, $, $$, STATUS, MEMBER_STATUS, statusBadge, aidType, position, category, ref, MONTHS, MONTHS_NOM, WEEKDAYS,
    stazh, dateRu, errMsg, me, can, fullName, avatar, toast, openModal, openDrawer, confirmDialog, openMenu, downloadWord, downloadText, csvCell, viewPdf, go, render, refresh,
    setHashSilently, pages } = A;

  /* ------------------------------------------------------------ общие помощники */
  const head = (title, desc, actions = '') => `<div class="page-head"><div><h1>${esc(title)}</h1>${desc ? `<p>${desc}</p>` : ''}</div>${actions ? `<div class="page-actions">${actions}</div>` : ''}</div>`;
  const empty = (ic, title, text, action = '') => `<div class="empty"><span class="ico-box">${icon(ic, 'i-lg')}</span><h4>${esc(title)}</h4><p>${esc(text)}</p>${action ? `<div class="mt-8">${action}</div>` : ''}</div>`;
  const dt = (s) => new Date(String(s).replace(' ', 'T'));
  const greet = () => { const h = new Date().getHours(); return h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер'; };
  const GORKOM = 'Горком (Профсоюз работников образования города Астаны)';
  const REQ_TYPES = { aid: 'Материальная помощь', join: 'Заявление о вступлении в Профсоюз', dues: 'Заявление на удержание членских профсоюзных взносов', leave: 'Выход из Профсоюза' };
  const reqTitle = (r) => r.type === 'aid' ? (r.aid_label || 'Материальная помощь') : REQ_TYPES[r.type];
  const reqIcon = (r) => ({ aid: 'heart', join: 'user-plus', dues: 'percent', leave: 'logout' }[r.type] || 'inbox');
  /** Заявления (не матпомощь) после одобрения — «Подтверждено», как просил заказчик. */
  const reqBadge = (r) => r.withdrawn ? '<span class="badge">Отозвана</span>' : r.type !== 'aid' && r.status === 'approved' ? '<span class="badge approved">Подтверждено</span>' : statusBadge(r.status);
  const UNION = 'ОО «Профессиональный союз работников образования города Астаны»';
  const OFFICIAL_ACTS = 'https://bilimkasipodaq.kz/#page/legal-acts';

  /** Подсветка ошибок полей формы из ответа API (422). */
  function showErrors(form, e) {
    $$('.field.has-error', form).forEach((f) => { f.classList.remove('has-error'); $('.err', f)?.remove(); });
    if (e && e.fields) Object.entries(e.fields).forEach(([k, msg]) => {
      const el = form.querySelector(`[name="${k}"]`); const f = el && el.closest('.field');
      if (f) { f.classList.add('has-error'); f.insertAdjacentHTML('beforeend', `<span class="err">${esc(msg)}</span>`); }
    });
    const first = form.querySelector('.field.has-error input, .field.has-error select'); first && first.focus();
    toast(errMsg(e), 'alert');
  }
  const busy = (btn, on) => { if (!btn) return; btn.disabled = on; btn.classList.toggle('is-busy', on); };
  A.ui = { head, empty, showErrors, busy, dt, reqTitle, reqBadge };

  /**
   * Поле с поиском по справочнику (должности, организации). Свободный ввод не принимается:
   * значение — только id выбранного элемента.
   */
  function combo(root, { name, placeholder, items, fetch, render: renderItem, label: labelOf, group, value, onChange, emptyText }) {
    root.classList.add('combo');
    root.innerHTML = `<div class="input-icon">${icon('search')}<input class="input" autocomplete="off" placeholder="${esc(placeholder)}"></div><input type="hidden" name="${esc(name)}"><div class="combo-list" hidden></div>`;
    const input = $('input.input', root), hidden = $('input[type=hidden]', root), list = $('.combo-list', root);
    let cur = []; let active = 0; let seq = 0; let selected = null;
    const set = (it) => { selected = it; hidden.value = it ? it.id : ''; input.value = it ? labelOf(it) : ''; root.classList.toggle('chosen', !!it); onChange && onChange(it); };
    const draw = () => {
      if (!cur.length) { list.innerHTML = `<div class="combo-empty">${esc(emptyText || 'Ничего не найдено')}</div>`; return; }
      let last = null;
      list.innerHTML = cur.slice(0, 200).map((it, i) => { const g = group ? group(it) : null; const gh = g && g !== last ? `<div class="combo-group">${esc(g)}</div>` : ''; last = g; return gh + `<div class="combo-item ${i === active ? 'active' : ''}" data-i="${i}">${renderItem ? renderItem(it) : esc(labelOf(it))}</div>`; }).join('');
    };
    const search = async () => {
      const q = input.value.trim().toLowerCase(); const my = ++seq;
      if (fetch) { try { const r = await fetch(q); if (my !== seq) return; cur = r; } catch (e) { cur = []; } }
      else cur = items().filter((it) => !q || labelOf(it).toLowerCase().includes(q) || (group && String(group(it)).toLowerCase().includes(q)));
      active = 0; list.hidden = false; draw();
    };
    input.addEventListener('focus', () => { input.select(); search(); });
    input.addEventListener('input', A.debounce(() => { if (selected && input.value !== labelOf(selected)) { selected = null; hidden.value = ''; root.classList.remove('chosen'); onChange && onChange(null); } search(); }, fetch ? 220 : 60));
    input.addEventListener('keydown', (e) => {
      if (list.hidden) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(cur.length - 1, active + 1); draw(); $('.combo-item.active', list)?.scrollIntoView({ block: 'nearest' }); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); draw(); $('.combo-item.active', list)?.scrollIntoView({ block: 'nearest' }); }
      else if (e.key === 'Enter') { e.preventDefault(); if (cur[active]) { set(cur[active]); list.hidden = true; } }
      else if (e.key === 'Escape') list.hidden = true;
    });
    list.addEventListener('mousedown', (e) => { const it = e.target.closest('[data-i]'); if (!it) return; e.preventDefault(); set(cur[+it.dataset.i]); list.hidden = true; });
    input.addEventListener('blur', () => setTimeout(() => { list.hidden = true; if (!selected) input.value = ''; }, 120));
    if (value) set(value);
    return { set, get: () => selected, reset: () => set(null), refresh: search };
  }
  /** Поиск должности по справочнику: категория («Персонал по реестру») видна в списке. */
  function positionCombo(root, value, onChange) {
    const R = ref();
    return combo(root, { name: 'position_id', placeholder: 'Начните вводить должность…', items: () => R.positions,
      label: (p) => p.name, group: (p) => category(p.category_id).name_ru + (p.group ? ' · ' + p.group : ''),
      value: value ? position(value) : null, onChange, emptyText: 'Должность не найдена в справочнике' });
  }
  /**
   * «Реестр» → «Должность». Шесть реестров (категорий персонала) из Excel заказчика; список должностей строится
   * только по выбранному реестру (с подгруппами: Педагоги, Медицинский персонал…), поэтому выбрать должность
   * из другого реестра нельзя. Сервер дополнительно проверяет соответствие.
   */
  function registryFields({ full = true } = {}) {
    const R = ref();
    return `<div class="field ${full ? 'full' : ''}"><label>Реестр <span class="subtle">(персонал по реестру)</span></label><select class="select" name="registry_category_id" data-registry required><option value="">Выберите реестр…</option>${R.position_categories.map((c, i) => `<option value="${c.id}">${i + 1}. ${esc(c.name_ru)}</option>`).join('')}</select></div>
      <div class="field ${full ? 'full' : ''}"><label>Должность</label><select class="select" name="position_id" data-position required disabled><option value="">Сначала выберите реестр</option></select><span class="hint" data-pos-hint>Список должностей откроется после выбора реестра.</span></div>`;
  }
  function mountRegistry(root, positionId) {
    const R = ref(); const reg = $('[data-registry]', root); const sel = $('[data-position]', root); const hint = $('[data-pos-hint]', root);
    const fill = (catId, posId) => {
      const list = R.positions.filter((p) => p.category_id === +catId);
      if (!catId) { sel.innerHTML = '<option value="">Сначала выберите реестр</option>'; sel.disabled = true; if (hint) hint.textContent = 'Список должностей откроется после выбора реестра.'; return; }
      const groups = []; list.forEach((p) => { const g = p.group || ''; let x = groups.find((y) => y.g === g); if (!x) groups.push(x = { g, items: [] }); x.items.push(p); });
      const opt = (p) => `<option value="${p.id}" ${p.id === +posId ? 'selected' : ''}>${esc(p.name)}</option>`;
      sel.innerHTML = '<option value="">Выберите должность…</option>' + groups.map((x) => x.g ? `<optgroup label="${esc(x.g)}">${x.items.map(opt).join('')}</optgroup>` : x.items.map(opt).join('')).join('');
      sel.disabled = false; if (hint) hint.textContent = `Должностей в реестре: ${list.length}`;
    };
    reg.addEventListener('change', () => fill(reg.value, null));
    const cur = positionId ? position(positionId) : null;
    if (cur) { reg.value = String(cur.category_id); fill(cur.category_id, cur.id); }
    return { get: () => ({ registry_category_id: reg.value, position_id: sel.value }) };
  }
  A.ui.combo = combo; A.ui.positionCombo = positionCombo; A.ui.registryFields = registryFields; A.ui.mountRegistry = mountRegistry;

  /** Каскад «область/город респ. значения → город → район». Возвращает id самого глубокого уровня. */
  async function territoryPicker(root, onChange) {
    root.innerHTML = `<div class="terr-row"><select class="select" data-l="0"><option value="">Регион…</option></select><select class="select" data-l="1" hidden></select><select class="select" data-l="2" hidden></select></div>`;
    const sels = $$('select', root);
    const fill = async (sel, parent) => {
      const r = await API.get('/ref/territories', parent ? { parent_id: parent } : {});
      if (!r.items.length) { sel.hidden = true; sel.innerHTML = ''; return; }
      sel.innerHTML = `<option value="">${sel.dataset.l === '1' ? 'Город…' : 'Район (необязательно)…'}</option>` + r.items.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('');
      sel.hidden = false;
    };
    const roots = await API.get('/ref/territories');
    sels[0].innerHTML = '<option value="">Регион…</option>' + [['city_republican', 'Города республиканского значения'], ['oblast', 'Области']].map(([k, l]) => `<optgroup label="${l}">${roots.items.filter((t) => t.kind === k).map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</optgroup>`).join('');
    const current = () => { for (let i = 2; i >= 0; i--) if (!sels[i].hidden && sels[i].value) return +sels[i].value; return null; };
    sels.forEach((s, i) => s.addEventListener('change', async () => {
      for (let j = i + 1; j < 3; j++) { sels[j].hidden = true; sels[j].innerHTML = ''; }
      if (s.value && i < 2) await fill(sels[i + 1], s.value);
      // у города республиканского значения сразу выбираем единственный город
      if (i === 0 && sels[1].options.length === 2) { sels[1].value = sels[1].options[1].value; await fill(sels[2], sels[1].value); }
      onChange(current());
    }));
    return { current };
  }
  A.ui.territoryPicker = territoryPicker;

  /* ================================================================
     Вход, регистрация, восстановление пароля
     ================================================================ */
  const authShell = (inner) => `
    <div class="auth">
      <section class="auth-side">
        <div class="grid-bg"></div>
        <div class="row" style="gap:10px"><span class="brand-mark" style="background:#fff">${brandMark()}</span><span><b style="font-size:15px;display:block">Kasipodak</b><span style="font-size:12px;opacity:.75">Цифровая система Профсоюза</span></span></div>
        <div><h1>Kasipodak — Цифровая система Профсоюза</h1>
          <p class="lead">Регистрация членов профсоюза, заявки на материальную помощь, документы ППО и управление структурой — от первичной организации до республики.</p></div>
        <div class="auth-feats">
          <div class="auth-feat">${icon('id')}<b>Профбилет онлайн</b><span>Один билет на всю жизнь</span></div>
          <div class="auth-feat">${icon('heart')}<b>Матпомощь</b><span>Заявка и документы без бумаги</span></div>
          <div class="auth-feat">${icon('tree')}<b>Вся структура</b><span>ППО → город → республика</span></div>
          <div class="auth-feat">${icon('shield')}<b>Защита данных</b><span>Доступ строго по ролям</span></div>
        </div>
      </section>
      <section class="auth-main"><div class="auth-box">${API.demo ? `<div class="demo-pill">${icon('info', 'i-sm')}Демо-режим: данные вымышлены и хранятся в браузере</div>` : ''}${inner}</div></section>
    </div>`;

  pages['public:login'] = {
    mount(root) {
      document.title = 'Вход · Kasipodak';
      root.innerHTML = authShell(`
        <div class="mobile-only auth-logo"><span class="brand-mark">${brandMark()}</span><span><b>Kasipodak</b><span class="subtle" style="display:block;font-size:12px;font-weight:400">Цифровая система Профсоюза</span></span></div>
        <div><h2>Вход в систему</h2><p class="muted mt-8">Используйте email или номер телефона, указанные при регистрации</p></div>
        <form class="stack" data-form novalidate>
          <div class="field"><label for="l-login">Email или телефон</label><input id="l-login" class="input" name="login" autocomplete="username" required></div>
          <div class="field"><div class="row-between"><label for="l-pw">Пароль</label><a href="#/forgot" class="link-sm">Забыли пароль?</a></div><input id="l-pw" class="input" type="password" name="password" autocomplete="current-password" required></div>
          <button class="btn btn-primary btn-lg btn-block" type="submit">Войти</button>
        </form>
        ${API.demo ? `<div class="divider">демо-аккаунты · пароль ${esc(window.KSDemo.password)}</div><div class="stack" style="gap:8px">${window.KSDemo.accounts.map(([email, role, desc]) => `<button class="demo-acc" data-demo="${esc(email)}"><span class="ico-box accent">${icon(role.includes('Финанс') ? 'coins' : role.includes('Республ') ? 'map' : role.includes('Город') ? 'building' : role.includes('ППО') ? 'shield' : 'user')}</span><div class="grow"><b>${esc(role)}</b><div class="subtle" style="font-size:12.5px">${esc(desc)}</div></div>${icon('arrow-right', 'subtle')}</button>`).join('')}</div>` : ''}
        <div class="divider">нет аккаунта?</div>
        <a class="btn btn-lg btn-block" href="#/register">${icon('user-plus')}Регистрация члена Профсоюза</a>`);
      const form = $('[data-form]', root);
      const submit = async (login, password) => {
        const btn = $('button[type=submit]', form); busy(btn, true);
        try { const r = await API.post('/auth/login', { login, password }); await A.setUser(r.user, r.token); location.hash = '#/' + A.homeRoute(); render(); }
        catch (e) { showErrors(form, e); } finally { busy(btn, false); }
      };
      form.addEventListener('submit', (e) => { e.preventDefault(); submit(form.login.value.trim(), form.password.value); });
      $$('[data-demo]', root).forEach((b) => b.addEventListener('click', () => { form.login.value = b.dataset.demo; form.password.value = window.KSDemo.password; submit(b.dataset.demo, window.KSDemo.password); }));
    },
  };

  pages['public:register'] = {
    async mount(root) {
      document.title = 'Регистрация · Kasipodak';
      const R = ref();
      root.innerHTML = authShell(`
        <div class="mobile-only auth-logo"><span class="brand-mark">${brandMark()}</span><span><b>Kasipodak</b><span class="subtle" style="display:block;font-size:12px;font-weight:400">Цифровая система Профсоюза</span></span></div>
        <div><a href="#/login" class="link-sm">${icon('chevron-left', 'i-sm')} Ко входу</a><h2 class="mt-8">Регистрация члена Профсоюза</h2><p class="muted mt-8">После проверки Профкомом вашей организации вы получите профбилет и полный доступ</p></div>
        <form class="stack reg-form" data-form novalidate>
          <fieldset><legend>Личные данные</legend><div class="form-grid">
            <div class="field"><label>Фамилия</label><input class="input" name="last_name" autocomplete="family-name" required></div>
            <div class="field"><label>Имя</label><input class="input" name="first_name" autocomplete="given-name" required></div>
            <div class="field"><label>Отчество <span class="subtle">(необязательно)</span></label><input class="input" name="middle_name" autocomplete="additional-name"></div>
            <div class="field"><label>Дата рождения</label><input class="input" type="date" name="birth_date" required max="${new Date(Date.now() - 16 * 365.25 * 864e5).toISOString().slice(0, 10)}" min="1930-01-01"></div>
          </div></fieldset>
          <fieldset><legend>Контакты</legend><div class="form-grid">
            <div class="field"><label>Электронная почта</label><input class="input" type="email" name="email" autocomplete="email" required></div>
            <div class="field"><label>Номер телефона</label><input class="input" type="tel" name="phone" autocomplete="tel" placeholder="+7 7__ ___ __ __" required></div>
          </div></fieldset>
          <fieldset><legend>Место работы</legend>
            <div class="field"><label>Населённый пункт</label><div data-terr></div></div>
            <div class="field mt-16"><label>Вид организации образования</label><select class="select" name="organization_type_id" required><option value="">Выберите из справочника…</option>${R.organization_types.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></div>
            <div class="field mt-16"><label>Организация образования</label><div data-org></div><span class="hint">Если вашей организации нет в списке, обратитесь в Профком — её добавит уполномоченный администратор.</span></div>
            <div class="form-grid mt-16">${registryFields()}</div>
          </fieldset>
          <fieldset><legend>Членство в Профсоюзе</legend>
            <label class="check"><input type="checkbox" name="previous_member" data-prev> Я ранее состоял(а) в Профсоюзе (в другой организации образования)</label>
            <div class="form-grid mt-16" data-prev-fields hidden>
              <div class="field"><label>Дата первого вступления в Профсоюз</label><input class="input" type="date" name="union_joined_at" max="${new Date().toISOString().slice(0, 10)}"></div>
              <div class="field"><label>№ прежнего профбилета <span class="subtle">(если есть)</span></label><input class="input" name="previous_ticket" maxlength="20" autocomplete="off"></div>
              <p class="hint full">Дата нужна, чтобы стаж членства не прерывался — это важно при оказании материальной помощи. Профком проверит сведения при приёме.</p>
            </div>
          </fieldset>
          <fieldset><legend>Пароль</legend><div class="form-grid">
            <div class="field"><label>Пароль</label><input class="input" type="password" name="password" autocomplete="new-password" required minlength="8"><span class="hint">${esc(A.PW_RULE)}</span></div>
            <div class="field"><label>Повторите пароль</label><input class="input" type="password" name="password2" autocomplete="new-password" required></div>
          </div></fieldset>
          <label class="check"><input type="checkbox" name="consent"> Даю согласие на сбор и обработку персональных данных в соответствии с Законом РК «О персональных данных и их защите»</label>
          <button class="btn btn-primary btn-lg btn-block" type="submit">${icon('send')}Отправить заявление</button>
        </form>`);
      const form = $('[data-form]', root);
      let territory = null;
      const orgCombo = combo($('[data-org]', root), { name: 'organization_id', placeholder: 'Сначала выберите вид и населённый пункт', label: (o) => o.name,
        render: (o) => `<div>${esc(o.name)}</div><div class="subtle" style="font-size:12px">${esc(o.territory)}</div>`,
        fetch: async (q) => { const type = form.organization_type_id.value; if (!type || !territory) return []; return (await API.get('/ref/organizations', { type_id: type, territory_id: territory, q })).items; },
        emptyText: 'Организация не найдена. Обратитесь в Профком.' });
      await territoryPicker($('[data-terr]', root), (t) => { territory = t; orgCombo.reset(); });
      form.organization_type_id.addEventListener('change', () => orgCombo.reset());
      mountRegistry(root, null);
      $('[data-prev]', root).addEventListener('change', (e) => { $('[data-prev-fields]', root).hidden = !e.target.checked; });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(form));
        const pw = A.pwProblem(f.password); if (pw) { showErrors(form, { message: pw, fields: { password: pw } }); return; }
        if (f.password !== f.password2) { showErrors(form, { message: 'Пароли не совпадают', fields: { password2: 'Не совпадает' } }); return; }
        const body = { last_name: f.last_name, first_name: f.first_name, middle_name: f.middle_name, birth_date: f.birth_date, email: f.email, phone: f.phone, password: f.password,
          organization_type_id: f.organization_type_id, organization_id: f.organization_id, registry_category_id: f.registry_category_id || '', position_id: f.position_id || '', previous_member: !!f.previous_member,
          union_joined_at: f.union_joined_at || '', previous_ticket: f.previous_ticket || '', consent: !!f.consent };
        const btn = $('button[type=submit]', form); busy(btn, true);
        try { const r = await API.post('/auth/register', body); await A.setUser(r.user, r.token); location.hash = '#/' + A.homeRoute(); render(); toast('Заявление отправлено в Профком'); }
        catch (err) { showErrors(form, err); } finally { busy(btn, false); }
      });
    },
  };

  pages['public:forgot'] = {
    mount(root) {
      root.innerHTML = authShell(`<div><a href="#/login" class="link-sm">${icon('chevron-left', 'i-sm')} Ко входу</a><h2 class="mt-8">Восстановление пароля</h2><p class="muted mt-8">Мы отправим ссылку для смены пароля на вашу почту</p></div>
        <form class="stack" data-form novalidate><div class="field"><label>Электронная почта</label><input class="input" type="email" name="email" required></div><button class="btn btn-primary btn-lg btn-block" type="submit">Отправить ссылку</button></form>`);
      const form = $('[data-form]', root);
      form.addEventListener('submit', async (e) => { e.preventDefault(); try { const r = await API.post('/auth/password/forgot', { email: form.email.value }); form.outerHTML = `<div class="callout">${icon('mail')}<div><div class="t">Проверьте почту</div><p>${esc(r.message)}</p></div></div>`; } catch (err) { showErrors(form, err); } });
    },
  };
  pages['public:reset'] = {
    mount(root, ctx) {
      root.innerHTML = authShell(`<div><h2>Новый пароль</h2><p class="muted mt-8">Придумайте новый пароль для входа</p></div>
        <form class="stack" data-form novalidate><div class="field"><label>Новый пароль</label><input class="input" type="password" name="password" autocomplete="new-password"><span class="hint">${esc(A.PW_RULE)}</span></div><button class="btn btn-primary btn-lg btn-block" type="submit">Сохранить</button></form>`);
      const form = $('[data-form]', root);
      form.addEventListener('submit', async (e) => { e.preventDefault(); try { await API.post('/auth/password/reset', { token: ctx.query.token, password: form.password.value }); toast('Пароль изменён. Войдите с новым паролем.'); location.hash = '#/login'; } catch (err) { showErrors(form, err); } });
    },
  };

  /* ================================================================
     Обзор
     ================================================================ */
  pages.dashboard = {
    title: 'Обзор',
    async load() {
      const u = me(); const active = u.member_status === 'active';
      const [reqs, events, anns, bdays, an] = await Promise.all([
        API.get('/requests'), API.get('/events'), API.get('/announcements'),
        active && can('birthdays.view') ? API.get('/birthdays', can('members.view') && u.organization ? { organization_id: u.organization.id } : {}).catch(() => null) : null,
        can('analytics.view') ? API.get('/analytics') : null,
      ]);
      const pending = can('members.manage') ? await API.get('/members', { status: 'pending', per_page: 5 }) : null;
      // Горком в первую очередь видит заявки, отправленные профкомами
      const queue = can('requests.review') || can('requests.final') ? await API.get('/requests', { scope: 'org', status: can('requests.final') ? 'city' : 'open' }) : null;
      return { reqs: reqs.items, events: events.items, anns: anns.items, bdays, an, pending, queue };
    },
    render(ctx, d) {
      const u = me();
      const isPending = u.member_status === 'pending' || u.member_status === 'rejected';
      const upcoming = d.events.filter((e) => dt(e.starts_at) > new Date()).sort((a, b) => dt(a.starts_at) - dt(b.starts_at));
      const s = stazh(u.union_joined_at || u.joined_current_at);
      const heroText = u.member_status === 'pending' ? 'Ваше заявление на вступление передано в Профком. Мы сообщим о решении здесь и в уведомлениях.'
        : u.member_status === 'rejected' ? 'Заявление на вступление отклонено Профкомом. Подробности — в уведомлениях.'
        : u.member_status === 'left' ? 'Вы вышли из Профсоюза. Профбилет сохранён за вами — вы можете вступить повторно в разделе «Мой профиль».'
        : `Вы в Профсоюзе ${s}.<br>Здесь ваши заявки, ближайшие события и новости Профкома.`;
      const admin = d.an ? adminBlock(d) : '';
      return `
      <div class="hero mt-16"><div class="row-between wrap" style="gap:18px;position:relative;z-index:1">
        <div><h2>${greet()}, ${esc(u.first_name)}</h2><p>${heroText}</p></div>
        <div class="row wrap">${u.member_status === 'active' ? `<a class="btn solid" href="#/requests/new">${icon('plus')}Новая заявка</a>` : `<a class="btn solid" href="#/profile">${icon('user')}Мой профиль</a>`}${u.roles.some((r) => r.code !== 'member') ? (can('members.manage') ? `<a class="btn" href="#/ppo">${icon('building')}Профком</a>` : '') : `<button class="btn" data-act="contact">${icon('phone')}Профком</button>`}</div>
      </div></div>
      ${admin}
      ${u.member_status === 'active' ? `<div class="quick mt-16">
        <a href="#/requests/new?type=aid"><span class="ico-box rose">${icon('heart')}</span><div class="t">Матпомощь</div><div class="s">Заявка по Положению</div></a>
        <a href="#/events"><span class="ico-box blue">${icon('calendar')}</span><div class="t">Мероприятия</div><div class="s">${upcoming.length} ${plural(upcoming.length, 'предстоящее', 'предстоящих', 'предстоящих')}</div></a>
        <a href="#/documents"><span class="ico-box amber">${icon('file')}</span><div class="t">Документы</div><div class="s">Положения, КД, образцы</div></a>
        <a href="#/proposals"><span class="ico-box accent">${icon('lightbulb')}</span><div class="t">Предложения</div><div class="s">Идеи для коллектива и Профкома</div></a>
      </div>` : ''}
      <div class="grid g-main mt-16">
        <div class="stack">
          <div class="card"><div class="card-head"><h3>Мои заявки</h3><a class="link" href="#/requests">Все ${icon('chevron-right', 'i-sm')}</a></div>
            <div class="list mt-8">${d.reqs.length ? d.reqs.slice(0, 4).map((r) => `<a class="list-item" href="#/requests/${r.id}"><span class="ico-box">${icon(reqIcon(r))}</span><div class="grow"><div class="t">${esc(reqTitle(r))}</div><div class="s">№${r.id} · ${relTime(dt(r.updated_at))}${r.amount ? ' · ' + money(r.amount) : ''}</div></div>${reqBadge(r)}</a>`).join('') : empty('inbox', 'Заявок пока нет', isPending ? 'Подача заявок станет доступна после вступления' : 'Подайте первую заявку — это займёт пару минут')}</div></div>
          <div class="card"><div class="card-head"><h3>Объявления</h3><a class="link" href="#/announcements">Все ${icon('chevron-right', 'i-sm')}</a></div>
            <div class="list mt-8">${d.anns.slice(0, 4).map((a) => `<a class="list-item" href="#/announcements"><span class="ico-box ${a.pinned ? 'accent' : ''}">${icon(a.pinned ? 'pin' : 'megaphone')}</span><div class="grow"><div class="t">${esc(a.title)}</div><div class="s">${esc(a.scope_name)} · ${relTime(dt(a.created_at))}</div></div>${icon('chevron-right', 'subtle')}</a>`).join('') || empty('megaphone', 'Объявлений нет', 'Новости Профкома появятся здесь')}</div></div>
        </div>
        <div class="stack">
          ${ticketCard(u)}
          <div class="card"><div class="card-head"><h3>Ближайшие события</h3><a class="link" href="#/events">Все ${icon('chevron-right', 'i-sm')}</a></div>
            <div class="list mt-8">${upcoming.slice(0, 3).map((e) => { const x = dt(e.starts_at); return `<div class="list-item"><div class="date-box"><span class="d">${x.getDate()}</span><span class="m">${MONTHS[x.getMonth()]}</span></div><div class="grow"><div class="t">${esc(e.title)}</div><div class="s">${WEEKDAYS[x.getDay()]}, ${fmtTime(x)} · ${esc(e.place)}</div></div>${u.member_status === 'active' ? `<button class="btn btn-sm ${e.going ? '' : 'btn-primary'}" data-rsvp="${e.id}">${e.going ? icon('check', 'i-sm') + 'Иду' : 'Пойду'}</button>` : ''}</div>`; }).join('') || empty('calendar', 'Событий нет', 'Скоро здесь появятся новые')}</div></div>
          ${d.bdays && d.bdays.upcoming.length ? `<div class="card"><div class="card-head"><h3>Дни рождения</h3><a class="link" href="#/birthdays">Все ${icon('chevron-right', 'i-sm')}</a></div><div class="list mt-8">${d.bdays.upcoming.slice(0, 4).map((b) => `<div class="list-item">${avatar({ id: b.id, full_name: b.full_name }, 'sm')}<div class="grow"><div class="t">${esc(b.full_name)}</div><div class="s">${b.day} ${A.MONTHS_FULL[b.month - 1]}</div></div><span class="tag">${b.days_until === 0 ? 'сегодня' : b.days_until === 1 ? 'завтра' : 'через ' + b.days_until + ' дн.'}</span></div>`).join('')}</div></div>` : ''}
        </div>
      </div>`;
    },
    mount(root, ctx, d) {
      $$('[data-rsvp]', root).forEach((b) => b.addEventListener('click', () => rsvp(b.dataset.rsvp)));
      $$('[data-approve]', root).forEach((b) => b.addEventListener('click', async () => { try { await API.post(`/members/${b.dataset.approve}/approve`, {}); toast('Участник принят в Профсоюз'); refresh(); } catch (e) { toast(errMsg(e), 'alert'); } }));
    },
  };
  /* Электронный профсоюзный билет: вверху — логотип и название платформы Kasipodak, справа — официальный
     логотип РК Профсоюза (файл assets/img/rk-union-logo.png). Номер — «01 01 000001». */
  const UNION_LOGO = (window.KS_CONFIG && window.KS_CONFIG.unionLogo) || '';
  // орнамент «қошқар мүйіз» для левой полосы билета
  const ORN = (() => { const curl = (y) => `<g transform="translate(31 ${y})"><path d="M0 0c0-9 10-12 13-6 2 4-2 8-6 6"/><path d="M0 0c0-9-10-12-13-6-2 4 2 8 6 6"/><path d="M0 0v16"/><path d="M0 16c0 9 10 12 13 6 2-4-2-8-6-6"/><path d="M0 16c0 9-10 12-13 6-2-4 2-8 6-6"/></g>`;
    let g = ''; for (let y = 12; y < 300; y += 46) g += curl(y);
    return `<svg viewBox="0 0 62 290" preserveAspectRatio="xMidYMin slice" aria-hidden="true"><line x1="6" y1="0" x2="6" y2="290" class="ol"/><line x1="56" y1="0" x2="56" y2="290" class="ol"/><g class="oc">${g}</g></svg>`; })();
  // чип билета: золотые контакты и шаңырақ в центре
  const CHIP = `<svg viewBox="0 0 46 36" aria-hidden="true"><defs><linearGradient id="ks-chip" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0b8"/><stop offset=".45" stop-color="#e9b930"/><stop offset="1" stop-color="#b8861a"/></linearGradient></defs><rect x="1" y="1" width="44" height="34" rx="7" fill="url(#ks-chip)"/><g fill="none" stroke="#8a6410" stroke-width="1.1" opacity=".75"><path d="M1 12h11M1 24h11M34 12h11M34 24h11M23 1v6M23 29v6"/><circle cx="23" cy="18" r="9"/><path d="M19 10.5c2.5 4 2.5 11 0 15M27 10.5c-2.5 4-2.5 11 0 15M15 15c5 2 11 2 16 0M15 21c5-2 11-2 16 0"/></g></svg>`;
  function ticketHTML(u) {
    const orgName = u.organization ? (u.organization.short_name || u.organization.name) : '—';
    return `<div class="ticket" data-ticket>
      <div class="ticket-orn">${ORN}</div>
      <div class="ticket-in">
        <div class="ticket-top"><span class="ticket-brand"><span class="ticket-mark">${brandMark()}</span><span><b>Kasipodak</b><span class="ticket-label">Кәсіподақ билеті</span></span></span>
          ${UNION_LOGO ? `<div class="ticket-union"><img src="${esc(UNION_LOGO)}" alt="Логотип Профсоюза Республики Казахстан" onerror="this.closest('.ticket-union').classList.add('missing')"></div>` : ''}</div>
        <div class="ticket-person"><span class="ticket-chip">${CHIP}</span><div class="ticket-who"><div class="ticket-name">${esc(fullName(u))}</div><div class="ticket-org">${esc(orgName)}</div></div></div>
        <div class="ticket-no num" aria-label="Кәсіподақ билетінің нөмірі">${esc(A.ticketNo(u.ticket_number) || '—')}</div>
        <div class="ticket-since">Астана қаласының білім беру қызметкерлерінің Кәсіподағында ${dateRu(u.union_joined_at || u.joined_current_at)} жылдан бастап</div>
      </div>
      <div class="ticket-fx ticket-holo" aria-hidden="true"></div><div class="ticket-fx ticket-shine" aria-hidden="true"></div><div class="ticket-fx ticket-light" aria-hidden="true"></div></div>`;
  }
  function ticketCard(u) {
    if (u.member_status !== 'active') return `<div class="card card-pad"><div class="row" style="gap:12px"><span class="ico-box amber">${icon('clock')}</span><div><b>${esc(MEMBER_STATUS[u.member_status])}</b><div class="subtle" style="font-size:12.5px">${u.ticket_number ? 'Профбилет № ' + esc(A.ticketNo(u.ticket_number)) + (u.member_status === 'pending' ? ' — начнёт действовать после приёма Профкомом' : ' (неактивен)') : 'Профбилет будет выдан после приёма'}</div></div></div></div>`;
    return `<div class="ticket-wrap">${ticketHTML(u)}<button class="btn btn-sm ticket-print" type="button" data-ticket-print>${icon('download', 'i-sm')}Печать / сохранить в PDF</button></div>`;
  }
  /** Печать билета (105 × 66 мм, пропорции банковской карты); «Сохранить как PDF» — в диалоге печати браузера. */
  function printTicket(u) {
    const css = Array.from(document.styleSheets).map((sh) => { try { return Array.from(sh.cssRules).map((r) => r.cssText).join('\n'); } catch (e) { return ''; } }).join('\n');
    const w = window.open('', '_blank'); if (!w) { toast('Разрешите всплывающие окна для печати', 'alert'); return; }
    const logo = UNION_LOGO ? new URL(UNION_LOGO, location.href).href : '';
    w.document.write(`<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Профбилет ${esc(A.ticketNo(u.ticket_number))}</title><style>${css}
      @page { size: A4; margin: 20mm; } body { background: #fff; padding: 0; } .ticket { width: 105mm; min-height: 66mm; box-shadow: none; animation: none !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; } .ticket-fx { display: none !important; } .ticket-no { animation: none !important; color: #fff !important; -webkit-text-fill-color: #fff !important; background: none !important; }
      </style></head><body>${UNION_LOGO ? ticketHTML(u).replace(esc(UNION_LOGO), esc(logo)) : ticketHTML(u)}<script>window.onload=()=>{setTimeout(()=>{window.print();},300)}<\/script></body></html>`);
    w.document.close();
  }
  document.addEventListener('click', (e) => { if (e.target.closest('[data-ticket-print]')) printTicket(me()); });
  // наклон и блик билета за курсором / пальцем
  const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.addEventListener('pointermove', (e) => {
    const t = e.target.closest && e.target.closest('[data-ticket]'); if (!t || reduceMotion()) return;
    const r = t.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    t.style.transform = `perspective(1000px) rotateY(${((x - 0.5) * 12).toFixed(2)}deg) rotateX(${((0.5 - y) * 9).toFixed(2)}deg)`;
    t.style.setProperty('--tx', (x * 100).toFixed(1) + '%'); t.style.setProperty('--ty', (y * 100).toFixed(1) + '%');
  });
  document.addEventListener('pointerout', (e) => { const t = e.target.closest && e.target.closest('[data-ticket]'); if (t && !t.contains(e.relatedTarget)) t.style.transform = ''; });
  A.ui.ticketCard = ticketCard;
  function adminBlock(d) {
    const an = d.an; const act = an.members.active || 0; const pend = an.members.pending || 0;
    return `<div class="grid g-4 mt-16">
      <div class="card stat"><div class="stat-label"><span class="stat-icon">${icon('users')}</span>Членов профсоюза</div><div class="stat-value">${act}</div><div class="stat-foot">${an.organizations} ${plural(an.organizations, 'организация', 'организации', 'организаций')} в зоне</div></div>
      <div class="card stat"><div class="stat-label"><span class="stat-icon" style="background:var(--amber-soft);color:var(--amber)">${icon('user-plus')}</span>Ждут вступления</div><div class="stat-value">${pend}</div><div class="stat-foot"><a href="#/members?status=pending" class="link-sm">Рассмотреть</a></div></div>
      <div class="card stat"><div class="stat-label"><span class="stat-icon" style="background:var(--blue-soft);color:var(--blue)">${icon('inbox')}</span>Заявки в работе</div><div class="stat-value">${an.open_requests}</div><div class="stat-foot"><a href="#/requests?scope=org" class="link-sm">Открыть очередь</a>${d.queue && can('requests.final') ? ` · в Горкоме: ${d.queue.items.length}` : ''}</div></div>
      <div class="card stat"><div class="stat-label"><span class="stat-icon" style="background:var(--rose-soft);color:var(--rose)">${icon('heart')}</span>Матпомощь в ${new Date().getFullYear()}</div><div class="stat-value">${A.compact(an.aid_paid.sum)} ₸</div><div class="stat-foot">${an.aid_paid.count} ${plural(an.aid_paid.count, 'выплата', 'выплаты', 'выплат')}</div></div>
    </div>
    ${d.pending && d.pending.items.length ? `<div class="card mt-16"><div class="card-head"><h3>Заявления на вступление</h3><a class="link" href="#/members?status=pending">Все ${icon('chevron-right', 'i-sm')}</a></div><div class="list mt-8">${d.pending.items.map((m) => `<div class="list-item">${avatar(m, 'sm')}<div class="grow"><div class="t">${esc(m.full_name)}</div><div class="s">${esc(m.position || '')} · ${esc(m.organization || '')}${m.previous_member ? ' · ранее состоял(а)' : ''}</div></div><a class="btn btn-sm" href="#/members?open=${m.id}">Открыть</a><button class="btn btn-sm btn-success" data-approve="${m.id}">${icon('check', 'i-sm')}Принять</button></div>`).join('')}</div></div>` : ''}`;
  }
  async function rsvp(id) { try { const r = await API.post(`/events/${id}/rsvp`, {}); toast(r.going ? 'Вы зарегистрированы' : 'Регистрация отменена', r.going ? 'check-circle' : 'x'); refresh(); } catch (e) { toast(errMsg(e), 'alert'); } }

  /* ================================================================
     Мой профиль
     ================================================================ */
  pages.profile = {
    title: 'Мой профиль',
    load: () => API.get('/profile'),
    render(ctx, d) {
      const p = d.profile; const u = d.user;
      const row = (k, v) => `<dt>${esc(k)}</dt><dd>${v}</dd>`;
      return `${head('Мой профиль', 'Личные данные, членство в Профсоюзе и безопасность')}
      <div class="grid g-main">
        <div class="stack">
          <div class="card profile-head">${avatar(p, 'xl')}<div style="flex:1;min-width:0"><h2 style="font-size:20px">${esc(p.full_name)}</h2><div class="muted">${esc(p.position || '—')}</div><div class="row wrap mt-8" style="gap:6px">${statusBadge(p.member_status, MEMBER_STATUS)}${u.roles.filter((r) => r.code !== 'member').map((r) => `<span class="tag">${esc(r.name)} · ${esc(r.scope_name || '')}</span>`).join('')}</div></div></div>
          <div class="card"><div class="card-head"><h3>Личные данные</h3><button class="btn btn-sm" data-edit>${icon('edit', 'i-sm')}Изменить</button></div>
            <div class="card-body"><dl class="kv">
              ${row('Фамилия', esc(p.last_name))}${row('Имя', esc(p.first_name))}${row('Отчество', esc(p.middle_name || '—'))}
              ${row('Дата рождения', dateRu(p.birth_date))}${row('Электронная почта', esc(p.email))}${row('Телефон', `<span class="num">${esc(p.phone)}</span>`)}
            </dl></div></div>
          <div class="card"><div class="card-head"><h3>Место работы</h3></div>
            <div class="card-body"><dl class="kv">
              ${row('Наименование организации', esc(p.organization_full || '—'))}${row('Вид организации', esc(u.organization ? u.organization.type_name : '—'))}${row('Населённый пункт', esc(p.territory || '—'))}
              ${row('Должность', esc(p.position || '—'))}${row('Персонал по реестру', p.registry_category ? `<span class="badge plain">${esc(p.registry_category)}</span>` : '—')}
            </dl><p class="hint mt-16">ФИО, дату рождения и организацию изменяет Профком по документам. Контакты и должность вы можете изменить сами.</p></div></div>
          <div class="card"><div class="card-head"><h3>Безопасность</h3></div><div class="card-body"><form class="form-grid" data-pw novalidate>
            <div class="field"><label>Текущий пароль</label><input class="input" type="password" name="current" autocomplete="current-password"></div>
            <div class="field"><label>Новый пароль</label><input class="input" type="password" name="password" autocomplete="new-password"><span class="hint">${esc(A.PW_RULE)}</span></div>
            <div class="full row" style="justify-content:flex-end"><button class="btn" type="submit">${icon('lock')}Сменить пароль</button></div>
          </form><p class="hint">После смены пароля все остальные сеансы будут завершены.</p></div></div>
        </div>
        <div class="stack">
          ${ticketCard(u)}
          <div class="card"><div class="card-head"><h3>Членство</h3></div><div class="card-body"><dl class="kv" style="grid-template-columns:auto 1fr">
            ${row('Статус', statusBadge(p.member_status, MEMBER_STATUS))}${row('Первое вступление', dateRu(p.union_joined_at))}${row('Стаж', esc(stazh(p.union_joined_at || p.joined_current_at)))}
            ${row('В этой ППО с', dateRu(p.joined_current_at))}${row('Взносы', p.dues_deduction ? '<span class="badge approved">Удерживаются 1%</span>' : '<span class="badge pending">Не оформлены</span>')}
          </dl>
          ${p.member_status === 'active' && !p.dues_deduction ? `<button class="btn btn-sm btn-block mt-16" data-doc="dues">${icon('percent')}Оформить удержание взносов</button>` : ''}
          ${p.member_status === 'left' ? `<button class="btn btn-primary btn-block mt-16" data-rejoin>${icon('user-plus')}Вступить повторно</button>` : ''}
          </div></div>
          <div class="card card-pad stack" style="gap:10px"><b>Заявления по утверждённым формам</b>
            <button class="btn btn-block btn-wrap" data-doc="join">${icon('file')}<span>Заявление о вступлении в Профсоюз</span></button>
            <button class="btn btn-block btn-wrap" data-doc="dues">${icon('percent')}<span>Заявление на удержание членских профсоюзных взносов</span></button></div>
          ${d.history && d.history.length ? `<div class="card"><div class="card-head"><h3>История членства</h3></div><div class="card-body"><div class="timeline">${d.history.map((h) => `<div class="tl-item"><span class="tl-dot ${h.event === 'joined' ? 'approved' : h.event === 'left' || h.event === 'rejected' ? 'rejected' : 'pending'}">${icon(h.event === 'joined' ? 'check' : h.event === 'left' ? 'logout' : 'plus')}</span><div><div class="t">${esc({ applied: 'Заявление', joined: 'Принят(а)', left: 'Выбыл(а)', rejected: 'Отклонено', transferred: 'Перевод', ticket: 'Профбилет' }[h.event] || h.event)}</div><div class="s">${dateRu(h.created_at)}</div>${h.note ? `<div class="c">${esc(h.note)}</div>` : ''}</div></div>`).join('')}</div></div></div>` : ''}
        </div>
      </div>`;
    },
    mount(root, ctx, d) {
      $('[data-edit]', root).addEventListener('click', () => editProfile(d.profile));
      $('[data-pw]', root).addEventListener('submit', async (e) => { e.preventDefault(); const f = e.target; try { await API.post('/auth/password/change', { current: f.current.value, password: f.password.value }); f.reset(); toast('Пароль изменён'); } catch (err) { showErrors(f, err); } });
      $$('[data-doc]', root).forEach((b) => b.addEventListener('click', () => A.docs.open(b.dataset.doc, { lang: b.dataset.lang || 'ru' })));
      $('[data-rejoin]', root)?.addEventListener('click', () => rejoin(d.profile));
    },
  };
  function editProfile(p) {
    openModal({ title: 'Изменить данные', desc: 'Изменения сохраняются на сервере', wide: true,
      body: `<form class="form-grid" data-f novalidate>
        <div class="field"><label>Электронная почта</label><input class="input" type="email" name="email" value="${esc(p.email)}"></div>
        <div class="field"><label>Телефон</label><input class="input" name="phone" value="${esc(p.phone)}"></div>
        <div class="field"><label>Отчество</label><input class="input" name="middle_name" value="${esc(p.middle_name || '')}"></div>
        ${registryFields()}
        <div class="callout full">${icon('lock')}<div><div class="t">ФИО, дата рождения, организация</div><p>Эти данные изменяет Профком на основании документов.</p></div></div></form>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>Сохранить</button>`,
      onMount: (m, close) => {
        mountRegistry(m, p.position_id);
        $('[data-save]', m).addEventListener('click', async () => {
          const f = Object.fromEntries(new FormData($('[data-f]', m)));
          try { if (!f.position_id) { showErrors($('[data-f]', m), { message: 'Выберите реестр и должность', fields: { position_id: 'Обязательно' } }); return; }
          await API.patch('/profile', { email: f.email, phone: f.phone, middle_name: f.middle_name, registry_category_id: f.registry_category_id, position_id: f.position_id }); await A.reloadMe(); close(); toast('Данные сохранены'); refresh(); }
          catch (e) { showErrors($('[data-f]', m), e); }
        });
      } });
  }
  function rejoin(p) {
    openModal({ title: 'Повторное вступление', desc: 'Профбилет сохранится прежним', body: `<div class="field"><label>Организация образования</label><div data-org></div></div>`, foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-ok>Отправить заявление</button>`,
      onMount: (m, close) => {
        const c = combo($('[data-org]', m), { name: 'organization_id', placeholder: 'Название организации…', label: (o) => o.name, fetch: async (q) => (await API.get('/ref/organizations', { q })).items, value: null });
        $('[data-ok]', m).addEventListener('click', async () => { const o = c.get(); if (!o) { toast('Выберите организацию', 'alert'); return; } try { await API.post('/profile/rejoin', { organization_id: o.id }); await A.reloadMe(); close(); toast('Заявление отправлено в Профком'); refresh(); } catch (e) { toast(errMsg(e), 'alert'); } });
      } });
  }

  /* ---------- Документы по утверждённым формам (Заявление рус.doc, Положение о матпомощи) ---------- */
  /** Приложение № 2 к Положению: заявление члена Профсоюза. */
  function docAidApplication(r, chairName) {
    const t = aidType(r.aid_type);
    downloadWord('Заявление на благотворительную помощь №' + r.id, [
      { right: `Председателю<br>первичной организации ${esc(UNION)}<br><u>${esc(r.organization || '')}</u><br><small>(наименование организации образования)</small><br><u>${esc(chairName || '_______________________')}</u><br><small>(ФИО)</small>` },
      { right: `от члена Профсоюза,<br><u>${esc(r.position || '')}</u><br><small>(должность)</small><br><u>${esc(r.applicant)}</u><br><small>(ФИО)</small>` },
      { title: 'Заявление' },
      { p: `Прошу Вас оказать благотворительную помощь в связи с (со) ${t.label.toLowerCase()}.` },
      { raw: `<p>Приложение:</p>${['копия документа, удостоверяющую личность', 'копия профсоюзного билета'].concat(t.docs.filter((x) => !/удостоверение личности/i.test(x)).map((x) => 'копия: ' + x.charAt(0).toLowerCase() + x.slice(1))).map((x) => `<p>- ${esc(x)};</p>`).join('')}` },
      { sign: `${esc(r.applicant)} &nbsp;&nbsp;&nbsp; ____________ (подпись) &nbsp;&nbsp;&nbsp; «___» ____________ 20___ г.` },
    ]);
  }
  /** Приложение № 1 к Положению: ходатайство председателя ППО. */
  function docAidPetition(r) {
    const t = aidType(r.aid_type); const u = me();
    downloadWord('Ходатайство на благотворительную помощь №' + r.id, [
      { right: `Председателю<br>${esc(UNION)}` },
      { right: `от председателя первичной организации Профсоюза<br><u>${esc(r.organization || '')}</u><br><small>(наименование организации образования)</small><br><u>${esc(fullName(u))}</u><br><small>(ФИО)</small>` },
      { title: 'Ходатайство' },
      { p: `Прошу Вас оказать благотворительную помощь члену Профсоюза, ${r.position ? r.position.toLowerCase() + ', ' : ''}${r.applicant}, в связи с (со) ${t.label.toLowerCase()}.` },
      { p: 'Основание – заявление члена Профсоюза.' },
      { sign: `${esc(fullName(u))} &nbsp;&nbsp;&nbsp; ____________ (подпись) &nbsp;&nbsp;&nbsp; «___» ____________ 20___ г.<br>М.П.` },
    ]);
  }

  /* ================================================================
     Объявления
     ================================================================ */
  const annState = { tag: 'Все', q: '' };
  pages.announcements = {
    title: 'Объявления',
    load: () => API.get('/announcements'),
    render(ctx, d) {
      const tags = ['Все', ...new Set(d.items.map((a) => a.tag))]; const q = annState.q.toLowerCase();
      const list = d.items.filter((a) => (annState.tag === 'Все' || a.tag === annState.tag) && (!q || (a.title + ' ' + a.body).toLowerCase().includes(q)));
      return `${head('Объявления', 'Новости и решения Профкома, Горкома и ЦК', d.can_create ? `<button class="btn btn-primary" data-new>${icon('plus')}Новое объявление</button>` : '')}
      <div class="row-between wrap" style="margin-bottom:16px"><div class="chips">${tags.map((t) => `<button class="chip ${annState.tag === t ? 'active' : ''}" data-tag="${esc(t)}">${esc(t)}</button>`).join('')}</div><div class="input-icon" style="width:260px;max-width:100%">${icon('search')}<input class="input" data-q placeholder="Поиск по объявлениям" value="${esc(annState.q)}"></div></div>
      <div class="stack">${list.map((a) => `<article class="card ann ${a.pinned ? 'pinned' : ''}">
        <div class="row-between"><div class="row wrap" style="gap:8px">${a.pinned ? `<span class="pin">${icon('pin', 'i-sm')}Закреплено</span>` : ''}<span class="tag">${esc(a.tag)}</span><span class="tag tag-scope">${esc(a.scope_name)}</span><span class="subtle" style="font-size:12.5px">${fmtDate(dt(a.created_at))}</span></div>${a.can_edit ? `<button class="icon-btn" data-menu="${a.id}" aria-label="Действия">${icon('more')}</button>` : ''}</div>
        <h3>${esc(a.title)}</h3><p class="body">${esc(a.body)}</p><div class="subtle" style="font-size:12.5px">${esc(a.author)}</div></article>`).join('') || `<div class="card">${empty('megaphone', 'Ничего не найдено', 'Измените фильтр или поисковый запрос')}</div>`}</div>`;
    },
    mount(root, ctx, d) {
      $$('[data-tag]', root).forEach((b) => b.addEventListener('click', () => { annState.tag = b.dataset.tag; refresh(); }));
      const qi = $('[data-q]', root); qi.addEventListener('input', A.debounce(() => { annState.q = qi.value; refresh().then(() => { const n = $('[data-q]'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }); }, 250));
      $('[data-new]', root)?.addEventListener('click', () => editAnnouncement());
      $$('[data-menu]', root).forEach((b) => b.addEventListener('click', () => {
        const a = d.items.find((x) => x.id === +b.dataset.menu);
        openMenu(b, [
          { label: a.pinned ? 'Открепить' : 'Закрепить', icon: 'pin', action: async () => { await API.patch('/announcements/' + a.id, { ...a, pinned: !a.pinned }); refresh(); } },
          { label: 'Редактировать', icon: 'edit', action: () => editAnnouncement(a) }, '-',
          { label: 'Удалить', icon: 'trash', danger: true, action: async () => { if (await confirmDialog({ title: 'Удалить объявление?', text: `«${a.title}» будет удалено.`, okText: 'Удалить', danger: true })) { await API.del('/announcements/' + a.id); toast('Объявление удалено'); refresh(); } } },
        ]);
      }));
    },
  };
  /** Выбор зоны публикации: своя ППО / территория / республика — только доступные по ролям. */
  function scopeOptions(perm) {
    const u = me(); const opts = [];
    u.roles.forEach((r) => { if (r.code === 'member') return; if (r.scope_type === 'organization') opts.push(['organization', r.scope_id, r.scope_name]); if (r.scope_type === 'territory') opts.push(['territory', r.scope_id, r.scope_name]); if (r.scope_type === 'global') opts.push(['global', '', 'Вся республика']); });
    return opts;
  }
  const scopeSelect = () => { const o = scopeOptions(); return o.length > 1 ? `<div class="field"><label>Кому адресовано</label><select class="select" name="scope">${o.map(([t, id, n]) => `<option value="${t}:${id}">${esc(n)}</option>`).join('')}</select></div>` : (o[0] ? `<input type="hidden" name="scope" value="${o[0][0]}:${o[0][1]}">` : ''); };
  const scopeBody = (v) => { const [scope_type, scope_id] = String(v || 'organization:').split(':'); return { scope_type, scope_id: scope_id || null }; };
  function editAnnouncement(a) {
    const tags = ['Собрания', 'Социальная поддержка', 'Документы', 'Оздоровление', 'Спорт', 'Поздравления', 'Общее'];
    openModal({ title: a ? 'Редактировать объявление' : 'Новое объявление', desc: a ? '' : 'Члены профсоюза получат уведомление', wide: true,
      body: `<form class="stack" data-f novalidate><div class="field"><label>Заголовок</label><input class="input" name="title" value="${esc(a?.title || '')}"></div>
        <div class="field"><label>Текст</label><textarea class="textarea" name="body" style="min-height:140px">${esc(a?.body || '')}</textarea></div>
        <div class="form-grid"><div class="field"><label>Рубрика</label><select class="select" name="tag">${tags.map((t) => `<option ${a?.tag === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>${a ? '' : scopeSelect()}
        <label class="check"><input type="checkbox" name="pinned" ${a?.pinned ? 'checked' : ''}> Закрепить вверху</label></div></form>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>${a ? 'Сохранить' : 'Опубликовать'}</button>`,
      onMount: (m, close) => $('[data-save]', m).addEventListener('click', async () => {
        const form = $('[data-f]', m); const f = Object.fromEntries(new FormData(form));
        const body = { title: f.title, body: f.body, tag: f.tag, pinned: !!f.pinned, ...(a ? {} : scopeBody(f.scope)) };
        try { a ? await API.patch('/announcements/' + a.id, body) : await API.post('/announcements', body); close(); toast(a ? 'Изменения сохранены' : 'Объявление опубликовано'); refresh(); } catch (e) { showErrors(form, e); }
      }) });
  }
  A.ui.scopeSelect = scopeSelect; A.ui.scopeBody = scopeBody;

  /* ================================================================
     Мероприятия
     ================================================================ */
  const evState = { tab: 'upcoming' };
  pages.events = {
    title: 'Мероприятия',
    load: () => API.get('/events'),
    render(ctx, d) {
      const u = me(); const now = new Date();
      const up = d.items.filter((e) => dt(e.starts_at) > now).sort((a, b) => dt(a.starts_at) - dt(b.starts_at));
      const past = d.items.filter((e) => dt(e.starts_at) <= now);
      const list = evState.tab === 'upcoming' ? up : past;
      return `${head('Мероприятия', 'План Профкома: собрания, обучение, праздники и спартакиада', d.can_create ? `<button class="btn btn-primary" data-new>${icon('plus')}Создать</button>` : '')}
      <div class="segmented" style="margin-bottom:18px"><button class="${evState.tab === 'upcoming' ? 'active' : ''}" data-tab="upcoming">Предстоящие <span class="cnt">${up.length}</span></button><button class="${evState.tab === 'past' ? 'active' : ''}" data-tab="past">Прошедшие <span class="cnt">${past.length}</span></button></div>
      ${list.length ? `<div class="grid g-3">${list.map((e) => { const x = dt(e.starts_at); const pct = Math.min(100, Math.round((e.registered / e.capacity) * 100)); const isPast = x <= now; return `<article class="card event-card">
        <div class="row-between" style="align-items:flex-start"><div class="date-box"><span class="d">${x.getDate()}</span><span class="m">${MONTHS[x.getMonth()]}</span></div><div class="row" style="gap:6px"><span class="tag">${esc(e.category)}</span>${e.can_edit ? `<button class="icon-btn" data-menu="${e.id}" aria-label="Действия">${icon('more')}</button>` : ''}</div></div>
        <div><h3>${esc(e.title)}</h3>${e.description ? `<p class="muted mt-8" style="font-size:13px">${esc(e.description)}</p>` : ''}</div>
        <div class="event-meta"><span>${icon('clock', 'i-sm')}${WEEKDAYS[x.getDay()]}, ${fmtDate(x)}, ${fmtTime(x)}</span><span>${icon('map-pin', 'i-sm')}${esc(e.place)}</span><span>${icon('users', 'i-sm')}${esc(e.scope_name)}</span></div>
        <div><div class="row-between subtle" style="font-size:12.5px;margin-bottom:6px"><span>${e.registered} из ${e.capacity} мест</span><span>${pct}%</span></div><div class="progress"><span style="width:${pct}%;${pct >= 90 ? 'background:var(--amber)' : ''}"></span></div></div>
        <div class="row" style="margin-top:auto;justify-content:flex-end">${isPast ? (e.going ? '<span class="badge approved">Вы были</span>' : '') : u.member_status === 'active' ? `<button class="btn btn-sm ${e.going ? '' : 'btn-primary'}" data-rsvp="${e.id}">${e.going ? icon('check', 'i-sm') + 'Вы идёте' : 'Зарегистрироваться'}</button>` : ''}</div>
      </article>`; }).join('')}</div>` : `<div class="card">${empty('calendar', 'Мероприятий нет', evState.tab === 'upcoming' ? 'Новые события появятся здесь' : 'Архив пуст')}</div>`}`;
    },
    mount(root, ctx, d) {
      $$('[data-tab]', root).forEach((b) => b.addEventListener('click', () => { evState.tab = b.dataset.tab; refresh(); }));
      $$('[data-rsvp]', root).forEach((b) => b.addEventListener('click', () => rsvp(b.dataset.rsvp)));
      $('[data-new]', root)?.addEventListener('click', createEvent);
      $$('[data-menu]', root).forEach((b) => b.addEventListener('click', () => { const e = d.items.find((x) => x.id === +b.dataset.menu); openMenu(b, [
        { label: 'Участники', icon: 'users', action: () => participants(e) },
        { label: 'Удалить', icon: 'trash', danger: true, action: async () => { if (await confirmDialog({ title: 'Удалить мероприятие?', text: e.title, okText: 'Удалить', danger: true })) { await API.del('/events/' + e.id); refresh(); } } },
      ]); }));
    },
  };
  async function participants(e) {
    const r = await API.get(`/events/${e.id}/participants`);
    openDrawer({ title: `<b>${esc(e.title)}</b>`, body: `<div class="section-title">Зарегистрированы · ${r.items.length}</div><div class="list card">${r.items.map((p) => `<div class="list-item">${avatar({ id: p.id, full_name: p.last_name + ' ' + p.first_name }, 'sm')}<div class="grow"><div class="t">${esc(p.last_name + ' ' + p.first_name + ' ' + (p.middle_name || ''))}</div><div class="s">${esc(p.position || '')} · ${esc(p.organization || '')}</div></div></div>`).join('') || empty('users', 'Пока никого', 'Регистрация открыта')}</div>`,
      foot: `<button class="btn" data-x>${icon('download')}Экспорт в PDF</button>`, onMount: (d) => $('[data-x]', d).addEventListener('click', () => A.exportPdf('Участники: ' + e.title, { subtitle: e.starts_at ? fmtDate(dt(e.starts_at)) : '', columns: [{ label: '№' }, { label: 'ФИО' }, { label: 'Должность' }, { label: 'Организация' }], rows: r.items.map((p, i) => [i + 1, p.last_name + ' ' + p.first_name + ' ' + (p.middle_name || ''), p.position, p.organization]) })) });
  }
  function createEvent() {
    const cats = ['Собрание', 'Обучение', 'Праздник', 'Спартакиада', 'Культура', 'Оздоровление'];
    const def = new Date(Date.now() + 7 * 864e5); def.setHours(15, 0, 0, 0);
    const local = new Date(def.getTime() - def.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
    openModal({ title: 'Новое мероприятие', desc: 'Члены профсоюза получат уведомление', wide: true,
      body: `<form class="stack" data-f novalidate><div class="field"><label>Название</label><input class="input" name="title"></div>
        <div class="form-grid"><div class="field"><label>Дата и время</label><input class="input" type="datetime-local" name="starts_at" value="${local}"></div><div class="field"><label>Категория</label><select class="select" name="category">${cats.map((c) => `<option>${c}</option>`).join('')}</select></div>
        <div class="field"><label>Место</label><input class="input" name="place"></div><div class="field"><label>Количество мест</label><input class="input" type="number" name="capacity" value="50" min="1"></div>${scopeSelect()}</div>
        <div class="field"><label>Описание</label><textarea class="textarea" name="description"></textarea></div></form>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>Создать</button>`,
      onMount: (m, close) => $('[data-save]', m).addEventListener('click', async () => { const form = $('[data-f]', m); const f = Object.fromEntries(new FormData(form)); try { await API.post('/events', { ...f, starts_at: (f.starts_at || '').replace('T', ' ') + ':00', ...scopeBody(f.scope) }); close(); toast('Мероприятие создано'); refresh(); } catch (e) { showErrors(form, e); } }) });
  }

  /* ================================================================
     Предложения
     ================================================================ */
  const PR_STATUS = { new: 'Новое', review: 'Рассматривается', done: 'Реализовано' };
  const prState = { tab: 'list' };
  /* Подсчёт слов: «Предложения» — до 200, комментарий к заявке на матпомощь — до 100 (проверяется и на сервере) */
  const PROPOSAL_WORDS = 200; const AID_COMMENT_WORDS = 100;
  const countWords = (s) => (String(s || '').trim().match(/\S+/g) || []).length;
  const wordsLeftText = (n, max) => n <= max ? `Осталось слов: ${max - n}` : `Лимит превышен на ${n - max} ${plural(n - max, 'слово', 'слова', 'слов')}`;
  function wordCounter(ta, out, max) { const n = countWords(ta.value); out.textContent = wordsLeftText(n, max); out.style.color = n > max ? 'var(--rose)' : ''; }
  pages.proposals = {
    title: 'Предложения',
    load: () => API.get('/proposals'),
    render(ctx, d) {
      if (ctx.query.compose) prState.tab = 'write';
      const tab = prState.tab === 'write' ? 'write' : 'list';
      const list = d.items.slice().sort((a, b) => dt(b.created_at) - dt(a.created_at));
      const active = me().member_status === 'active';
      const tabs = `<div class="segmented pr-tabs" role="tablist"><button role="tab" class="${tab === 'list' ? 'active' : ''}" data-tab="list">${icon('inbox', 'i-sm')}Поступившие предложения<span class="cnt">${list.length}</span></button><button role="tab" class="${tab === 'write' ? 'active' : ''}" data-tab="write">${icon('edit', 'i-sm')}Написать предложение</button></div>`;
      const listHTML = list.map((p) => `<article class="card card-pad row" style="align-items:flex-start;gap:16px"><button class="vote ${p.voted ? 'voted' : ''}" data-vote="${p.id}" ${active ? '' : 'disabled'} title="Поддержать">${icon('arrow-up', 'i-sm')}<span>${p.votes}</span></button>
          <div style="flex:1;min-width:0"><div class="row-between wrap" style="gap:8px"><span class="subtle" style="font-size:12.5px">${p.anon ? 'Анонимно' : esc(p.author)} · ${relTime(dt(p.created_at))}</span><span class="row" style="gap:6px">${statusBadge(p.status === 'done' ? 'approved' : p.status === 'review' ? 'review' : 'new', { approved: 'Реализовано', review: 'Рассматривается', new: 'Новое' })}${d.can_reply ? `<button class="btn btn-sm btn-ghost" data-reply="${p.id}">${icon('message', 'i-sm')}Ответить</button>` : ''}</span></div>
          <p style="margin-top:8px">${esc(p.text)}</p>${p.reply ? `<div class="reply"><b>Профком:</b> ${esc(p.reply)}</div>` : ''}</div></article>`).join('')
        || `<div class="card">${empty('lightbulb', 'Предложений пока нет', active ? 'Будьте первым — откройте вкладку «Написать предложение»' : '')}</div>`;
      const writeHTML = active ? `<div class="card card-pad stack pr-composer" style="gap:14px"><div><h3 style="font-size:15px">Новое предложение</h3><p class="subtle" style="font-size:12.5px;margin-top:2px">Всё, что сделает работу коллектива и Профкома лучше</p></div>
        <textarea class="textarea" data-text maxlength="3000" placeholder="Например: организовать зону отдыха в учительской…" style="min-height:160px"></textarea>
        <div class="row-between"><label class="row" style="gap:8px;font-size:13px;cursor:pointer"><span class="switch"><input type="checkbox" data-anon><span></span></span>Анонимно</label><span class="subtle num" style="font-size:12px" data-count>${wordsLeftText(0, PROPOSAL_WORDS)}</span></div>
        <div class="row" style="justify-content:flex-end"><button class="btn btn-primary" data-send>${icon('send')}Отправить предложение</button></div><p class="hint">При анонимной отправке автор не виден никому, включая Профком.</p></div>`
        : `<div class="card">${empty('lock', 'Писать предложения могут действующие члены Профсоюза', '')}</div>`;
      return `${head('Предложения', 'Идеи по улучшению работы коллектива и Профкома.')}
      <div class="stack">${tabs}${tab === 'list' ? `<div class="stack pr-list">${listHTML}</div>` : writeHTML}</div>`;
    },
    mount(root, ctx, d) {
      if (ctx.query.compose) setHashSilently('#/proposals');
      $$('[data-tab]', root).forEach((b) => b.addEventListener('click', () => { prState.tab = b.dataset.tab; refresh(); }));
      $$('[data-vote]', root).forEach((b) => b.addEventListener('click', async () => { try { await API.post(`/proposals/${b.dataset.vote}/vote`, {}); refresh(); } catch (e) { toast(errMsg(e), 'alert'); } }));
      $$('[data-reply]', root).forEach((b) => b.addEventListener('click', () => replyProposal(d.items.find((x) => x.id === +b.dataset.reply))));
      const ta = $('[data-text]', root);
      if (ta) {
        ta.addEventListener('input', () => wordCounter(ta, $('[data-count]', root), PROPOSAL_WORDS));
        $('[data-send]', root).addEventListener('click', async () => { if (!ta.value.trim()) { ta.focus(); return; } if (countWords(ta.value) > PROPOSAL_WORDS) { toast(`Предложение — не более ${PROPOSAL_WORDS} слов`, 'alert'); return; } try { await API.post('/proposals', { text: ta.value, anon: $('[data-anon]', root).checked }); prState.tab = 'list'; toast('Спасибо! Предложение отправлено'); refresh(); } catch (e) { toast(errMsg(e), 'alert'); } });
        setTimeout(() => ta.focus(), 80);
      }
    },
  };
  function replyProposal(p) {
    openModal({ title: 'Ответ на предложение', desc: p.text.length > 120 ? p.text.slice(0, 120) + '…' : p.text,
      body: `<div class="field"><label>Статус</label><select class="select" name="status">${Object.entries(PR_STATUS).map(([k, v]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div><div class="field"><label>Ответ Профкома</label><textarea class="textarea" name="reply">${esc(p.reply || '')}</textarea></div>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>Сохранить</button>`,
      onMount: (m, close) => $('[data-save]', m).addEventListener('click', async () => { try { await API.post(`/proposals/${p.id}/reply`, { status: $('[name=status]', m).value, reply: $('[name=reply]', m).value }); close(); toast('Ответ опубликован'); refresh(); } catch (e) { toast(errMsg(e), 'alert'); } }) });
  }

  /* ================================================================
     Заявки
     ================================================================ */
  const rqState = { scope: 'mine', status: 'all', q: '', year: new Date().getFullYear(), org: '', type: '' };
  pages.requests = {
    title: () => can('requests.review') ? 'Заявки' : 'Мои заявки',
    async load(ctx) {
      // администратор (ППО, Горком) по умолчанию видит заявки на рассмотрение, а не свои
      if (rqState.uid !== me().id) { rqState.uid = me().id; rqState.scope = can('requests.review') || can('requests.final') ? 'org' : 'mine'; }
      if (ctx.query.scope) rqState.scope = ctx.query.scope;
      if (ctx.query.scope) { rqState.org = ctx.query.organization_id || ''; rqState.type = ctx.query.type || ''; }
      if (!can('requests.review') && !can('requests.final')) rqState.scope = 'mine';
      const org = rqState.scope === 'org';
      // заявки ППО распределяются по годам автоматически: по умолчанию — текущий год
      return API.get('/requests', { scope: org ? 'org' : undefined, status: rqState.status === 'all' ? undefined : rqState.status,
        year: org && rqState.year ? rqState.year : undefined, organization_id: org && rqState.org ? rqState.org : undefined, type: org && rqState.type ? rqState.type : undefined });
    },
    render(ctx, d) {
      const u = me(); const org = rqState.scope === 'org';
      const q = rqState.q.toLowerCase();
      const list = d.items.filter((r) => !q || (r.applicant + ' ' + reqTitle(r) + ' ' + r.id).toLowerCase().includes(q));
      const years = [...new Set([new Date().getFullYear(), ...(d.years || [])])].sort((a, b) => b - a);
      const row = (r) => `<a class="list-item" href="#/requests/${r.id}"><span class="ico-box">${icon(reqIcon(r))}</span><div class="grow"><div class="t">${org ? esc(r.applicant) + ' · ' : ''}${esc(reqTitle(r))}</div><div class="s">№${r.id} · ${org ? esc(r.organization || '') + ' · ' : ''}подана ${fmtDate(dt(r.created_at))}${r.amount ? ' · ' + money(r.amount) : ''}</div>${r.reviewed_note && r.user_id === me().id ? `<div class="s ${r.status === 'rejected' ? 'text-danger' : 'text-success'}" style="margin-top:4px;white-space:normal">${icon(r.status === 'rejected' ? 'alert' : 'check-circle', 'i-sm')} ${esc(r.reviewed_note)}</div>` : ''}</div>${reqBadge(r)}</a>`;
      const byYear = !org || rqState.year ? null : list.reduce((a, r) => { const y = r.created_at.slice(0, 4); (a[y] = a[y] || []).push(r); return a; }, {});
      return `${head(org ? 'Заявки членов профсоюза' : 'Мои заявки', org ? 'Рассмотрение заявок на материальную помощь и заявлений' : 'Материальная помощь, заявления и их статусы', u.member_status === 'active' ? `<a class="btn btn-primary" href="#/requests/new">${icon('plus')}Новая заявка</a>` : '')}
      ${can('requests.review') || can('requests.final') ? `<div class="segmented" style="margin-bottom:16px"><button class="${!org ? 'active' : ''}" data-scope="mine">Мои</button><button class="${org ? 'active' : ''}" data-scope="org">На рассмотрение</button></div>` : ''}
      <div class="card"><div class="toolbar"><div class="segmented">${[['all', 'Все'], ['open', 'В работе'], ...(org && can('requests.final') ? [['city', 'В Горкоме']] : []), ['done', 'Одобрены'], ['rejected', 'Отказано']].map(([k, l]) => `<button class="${rqState.status === k ? 'active' : ''}" data-status="${k}">${l}</button>`).join('')}</div><span style="flex:1"></span>${org ? `<div class="input-icon">${icon('search')}<input class="input" data-q placeholder="ФИО или номер" value="${esc(rqState.q)}"></div>` : ''}${org ? `<button class="btn btn-sm" data-export>${icon('download', 'i-sm')}PDF</button>` : ''}</div>
        ${org ? `<div class="toolbar" style="border-top:0;padding-top:0"><div class="segmented year-tabs">${years.map((y) => `<button class="${+rqState.year === y ? 'active' : ''}" data-year="${y}">${y}</button>`).join('')}<button class="${!rqState.year ? 'active' : ''}" data-year="">Все годы</button></div>${rqState.org || rqState.type ? `<span class="tag">${rqState.type === 'aid' ? 'Матпомощь · ' : ''}${rqState.org ? 'одна ППО' : ''}<button class="icon-btn" data-clear-org aria-label="Сбросить" style="width:22px;height:22px;margin-left:4px">${icon('x', 'i-sm')}</button></span>` : ''}</div>` : ''}
        ${byYear ? Object.keys(byYear).sort().reverse().map((y) => `<div class="list-year">${y} <span class="subtle">· ${byYear[y].length}</span></div><div class="list">${byYear[y].map(row).join('')}</div>`).join('') || `<div class="list">${empty('inbox', 'Здесь пусто', 'Заявок с таким статусом нет')}</div>`
          : `<div class="list">${list.map(row).join('') || empty('inbox', 'Здесь пусто', org && rqState.year ? `За ${rqState.year} год заявок с таким статусом нет` : 'Заявок с таким статусом нет')}</div>`}</div>`;
    },
    mount(root, ctx, d) {
      $$('[data-scope]', root).forEach((b) => b.addEventListener('click', () => { rqState.scope = b.dataset.scope; setHashSilently('#/requests'); refresh(); }));
      $$('[data-status]', root).forEach((b) => b.addEventListener('click', () => { rqState.status = b.dataset.status; refresh(); }));
      $$('[data-year]', root).forEach((b) => b.addEventListener('click', () => { rqState.year = b.dataset.year ? +b.dataset.year : ''; refresh(); }));
      $('[data-clear-org]', root)?.addEventListener('click', (e) => { e.preventDefault(); rqState.org = ''; rqState.type = ''; refresh(); });
      if (ctx.query.scope) setHashSilently('#/requests');
      const qi = $('[data-q]', root); qi && qi.addEventListener('input', A.debounce(() => { rqState.q = qi.value; refresh().then(() => { const n = $('[data-q]'); n && (n.focus(), n.setSelectionRange(n.value.length, n.value.length)); }); }, 250));
      $('[data-export]', root)?.addEventListener('click', () => A.exportPdf('Заявки членов профсоюза', { subtitle: (rqState.year ? rqState.year + ' год' : 'все годы') + (rqState.status !== 'all' ? ' · ' + ({ open: 'в работе', city: 'в Горкоме', done: 'одобрены', rejected: 'отказано' }[rqState.status] || '') : ''),
        columns: [{ label: '№' }, { label: 'Заявитель' }, { label: 'Организация' }, { label: 'Заявка' }, { label: 'Сумма', right: true }, { label: 'Статус' }, { label: 'Подана' }],
        rows: d.items.map((r) => [r.id, r.applicant, r.organization, reqTitle(r), r.amount ? money(r.amount) : '', r.type !== 'aid' && r.status === 'approved' ? 'Подтверждено' : STATUS[r.status], dateRu(r.created_at)]) }));
    },
  };
  pages['requests/:id'] = {
    title: (ctx) => 'Заявка №' + ctx.parts[1], parent: ['requests', 'Заявки'],
    load: (ctx) => API.get('/requests/' + ctx.parts[1]),
    render(ctx, d) {
      const r = d.request; const u = me(); const t = r.aid_type ? aidType(r.aid_type) : null;
      const tl = { pending: 'plus', review: 'eye', sent: 'send', approved: 'check', paid: 'wallet', rejected: 'x' };
      const acts = (r.actions || []).filter(() => r.user_id !== u.id); const canAct = acts.length > 0;
      const has = (st) => acts.includes(st);
      const upper = r.type === 'aid' || !!r.sent_at;                         // заявка проходит через Горком
      const city = upper && (has('approved') || has('paid'));               // решение принимает Горком
      const ppoStage = r.type === 'aid' && has('sent');                     // профком отправляет в Горком
      const who = (x) => x ? esc(x.first_name + ' ' + x.last_name) : '';
      const stageInfo = (r.sent_at || r.decided_at) ? `<div class="card"><div class="card-head"><h3>Рассмотрение</h3></div><div class="card-body"><dl class="kv">
          ${r.sent_at ? `<dt>Отправлена в Горком</dt><dd>${dateRu(r.sent_at)}${r.sent_by ? ' · ' + who(r.sent_by) : ''}</dd>` : ''}${r.petition ? `<dt>Ходатайство профкома</dt><dd>${esc(r.petition)}</dd>` : ''}
          ${r.decided_at ? `<dt>${upper ? 'Решение Горкома' : 'Решение профкома'}</dt><dd>${r.status === 'paid' ? statusBadge('approved') : reqBadge(r)} ${dateRu(r.decided_at)}${r.decided_by ? ' · ' + who(r.decided_by) : ''}</dd>` : ''}
          ${r.reject_reason ? `<dt>Причина отказа</dt><dd>${esc(r.reject_reason)}</dd>` : ''}</dl></div></div>` : '';
      const btns = [
        has('review') ? `<button class="btn" data-st="review">${icon('eye')}Взять в работу</button>` : '',
        has('rejected') ? `<button class="btn btn-danger" data-st="rejected">${icon('x')}Отказать</button>` : '',
        has('sent') ? `<button class="btn btn-primary" data-st="sent">${icon('send')}Отправить заявку</button>` : '',
        has('approved') ? `<button class="btn btn-success" data-st="approved">${icon('check')}${r.type === 'aid' ? 'Одобрить' : 'Подтвердить'}</button>` : '',
        has('paid') ? `<button class="btn btn-primary" data-st="paid">${icon('wallet')}Отметить выплату</button>` : '',
      ].join('');
      const decisionCard = canAct ? `<div class="card card-pad stack"><b>${ppoStage ? 'Решение профкома' : city ? 'Решение Горкома' : 'Решение'}</b>
          ${ppoStage ? `<p class="subtle" style="font-size:13px;margin:-4px 0 0">Профком рассматривает заявку и отправляет её в Горком. Окончательное решение (одобрить или отказать) принимает Горком.</p>
            <div class="field"><label>Ходатайство профкома <span class="subtle">(необязательно, увидит Горком)</span></label><textarea class="textarea" data-petition style="min-height:72px" placeholder="Например: Профком ходатайствует об оказании благотворительной помощи…"></textarea><span class="hint">Форму ходатайства (Прил. 1) можно скачать кнопкой вверху страницы.</span></div>` : ''}
          ${has('approved') || has('rejected') || !ppoStage ? `<div class="field"><label>${has('rejected') ? 'Комментарий / причина отказа' : 'Комментарий'}</label><textarea class="textarea" data-comment style="min-height:72px" placeholder="${has('rejected') ? 'При отказе причина обязательна — её увидит заявитель' : 'Необязательно'}"></textarea></div>` : ''}
          <div class="row wrap" style="justify-content:flex-end">${btns}</div></div>` : '';
      return `<div class="page-head"><div><div class="row wrap" style="gap:8px;margin-bottom:8px"><span class="subtle num">№${r.id}</span>${reqBadge(r)}</div><h1>${esc(reqTitle(r))}</h1><p>${esc(r.type === 'aid' ? REQ_TYPES.aid : 'ЧП → Профком ППО' + (r.sent_at ? ' → Горком' : ''))}</p></div>
        <div class="page-actions">${r.type === 'aid' ? `<button class="btn" data-doc="app">${icon('download')}Заявление (Прил. 2)</button>${canAct ? `<button class="btn" data-doc="pet">${icon('download')}Ходатайство (Прил. 1)</button>` : ''}` : ''}</div></div>
      <div class="grid g-main"><div class="stack">
        ${r.amount ? `<div class="card card-pad row-between"><span class="muted">Размер помощи по Положению</span><div style="text-align:right"><b class="num" style="font-size:22px;letter-spacing:-.02em">${money(r.amount)}</b>${t && t.amount_note ? `<div class="subtle" style="font-size:12px">${esc(t.amount_note)}</div>` : ''}</div></div>` : ''}
        <div class="card"><div class="card-head"><h3>Сведения</h3></div><div class="card-body"><dl class="kv"><dt>Заявитель</dt><dd>${esc(r.applicant)}</dd><dt>Должность</dt><dd>${esc(r.position || '—')}</dd><dt>Организация</dt><dd>${esc(r.organization || '—')}</dd><dt>Подана</dt><dd>${dateRu(r.created_at)}</dd>${r.reason ? `<dt>Обоснование</dt><dd>${esc(r.reason)}</dd>` : ''}</dl></div></div>
        ${r.files.length ? `<div class="card"><div class="card-head"><h3>Приложенные документы</h3></div><div class="list mt-8">${r.files.map((f) => `<div class="list-item clickable" data-file="${f.id}" data-name="${esc(f.original_name)}"><span class="doc-icon" style="width:32px;height:38px;font-size:8px">${/pdf/i.test(f.mime) ? 'PDF' : /word|msword/i.test(f.mime) ? 'DOC' : 'IMG'}</span><div class="grow"><div class="t">${esc(f.doc_label)}</div><div class="s">${esc(f.original_name)}</div></div>${icon('eye', 'subtle')}</div>`).join('')}</div></div>` : ''}
        ${r.user_id === u.id && r.reviewed_note ? `<div class="callout ${r.status === 'rejected' ? 'callout-danger' : 'callout-success'}">${icon(r.status === 'rejected' ? 'alert' : 'check-circle')}<div><div class="t">${r.status === 'rejected' ? 'Отказано' : r.type === 'aid' ? esc(STATUS[r.status]) : 'Подтверждено'}</div><p>${esc(r.reviewed_note)}</p>${r.reject_reason ? `<p class="subtle">Причина отказа: ${esc(r.reject_reason)}</p>` : ''}</div></div>` : ''}
        ${r.user_id === u.id && r.status === 'sent' ? `<div class="callout">${icon('send')}<div><div class="t">Заявление в Горкоме</div><p>Рассматривает ${GORKOM}. Вы получите уведомление о решении.</p></div></div>` : ''}
        ${stageInfo}${upper && r.status === 'sent' && !canAct && r.user_id !== u.id ? `<div class="callout">${icon('send')}<div><div class="t">Заявка в Горкоме</div><p>Решение примет ${GORKOM}. Вы получите уведомление.</p></div></div>` : ''}
        ${decisionCard}
        ${r.user_id === u.id && r.status === 'pending' ? `<div class="row" style="justify-content:flex-end"><button class="btn btn-danger" data-withdraw>Отозвать заявку</button></div>` : ''}
      </div><div class="card"><div class="card-head"><h3>История</h3></div><div class="card-body"><div class="timeline">${r.history.slice().reverse().map((h) => `<div class="tl-item"><span class="tl-dot ${h.status}">${icon(tl[h.status] || 'check')}</span><div><div class="t">${esc(h.status === 'approved' && r.type !== 'aid' ? 'Подтверждено' : STATUS[h.status])}</div><div class="s">${dateRu(h.created_at)}${h.last_name ? ' · ' + esc(h.first_name + ' ' + h.last_name) : ''}</div>${h.comment ? `<div class="c">${esc(h.comment)}</div>` : ''}</div></div>`).join('')}</div></div></div></div>`;
    },
    mount(root, ctx, d) {
      const r = d.request;
      $$('[data-file]', root).forEach((el) => el.addEventListener('click', async () => {
        const f = r.files.find((x) => String(x.id) === el.dataset.file) || {}; const path = `/requests/${r.id}/files/${el.dataset.file}`;
        if (!/word|msword/i.test(f.mime || '')) return viewPdf(el.dataset.name, { apiPath: path });
        try { const url = await API.blobUrl(path); const a = document.createElement('a'); a.href = url; a.download = el.dataset.name; document.body.appendChild(a); a.click(); setTimeout(() => a.remove(), 300); } catch (e) { toast(errMsg(e), 'alert'); }
      }));
      $$('[data-doc]', root).forEach((b) => b.addEventListener('click', () => { if (b.dataset.doc === 'app') { const ch = (me().organization && me().organization.committee || [])[0]; docAidApplication(r, ch && ch.name); } else docAidPetition(r); toast('Документ сформирован по форме Положения', 'download'); }));
      $$('[data-st]', root).forEach((b) => b.addEventListener('click', async () => {
        const st = b.dataset.st; const ci = $('[data-comment]', root); const comment = ci ? ci.value.trim() : ''; const petition = ($('[data-petition]', root) || {}).value || '';
        if (st === 'rejected' && !comment) { if (ci) { ci.focus(); ci.classList.add('invalid'); } toast('Укажите причину отказа', 'alert'); return; }
        if (st === 'sent' && !(await confirmDialog({ title: 'Отправить заявку в Горком?', text: 'Заявка со всеми документами поступит в городской профсоюз. Статус изменится на «Отправлена в Горком».', okText: 'Отправить' }))) return;
        busy(b, true);
        try { await API.post(`/requests/${r.id}/status`, { status: st, comment, petition: petition.trim() }); toast(st === 'sent' ? 'Заявка отправлена в Горком' : 'Статус обновлён: ' + STATUS[st]); refresh(); } catch (e) { toast(errMsg(e), 'alert'); busy(b, false); }
      }));
      $('[data-withdraw]', root)?.addEventListener('click', async () => { if (!(await confirmDialog({ title: 'Отозвать заявку?', text: 'Заявка будет закрыта.', okText: 'Отозвать', danger: true }))) return; try { await API.post(`/requests/${r.id}/status`, { status: 'rejected' }); refresh(); } catch (e) { toast(errMsg(e), 'alert'); } });
    },
  };

  /* ---------- Новая заявка ---------- */
  let wiz = null;
  pages['requests/new'] = {
    title: 'Новая заявка', parent: ['requests', 'Заявки'],
    // ограничения Положения (стаж, «не чаще раза в год по одному основанию») — заранее, чтобы не собирать документы зря
    load: () => me().member_status === 'active' ? API.get('/requests/aid-eligibility').catch(() => ({ items: [] })) : { items: [] },
    render(ctx, d) {
      const u = me();
      if (u.member_status !== 'active' && u.member_status === 'left') return `${head('Новая заявка', '')}<div class="card">${empty('clock', 'Подача заявок недоступна', 'Заявки могут подавать действующие члены Профсоюза', '<a class="btn" href="#/dashboard">На главную</a>')}</div>`;
      if (!wiz || ctx.query.type || wiz.done) wiz = { step: ctx.query.type ? 2 : 1, type: ctx.query.type || '', aid: '', reason: '', files: {}, agree: false };
      wiz.elig = Object.fromEntries(((d && d.items) || []).map((x) => [x.aid_type, x.problem]));
      return wizardHTML();
    },
    mount(root) { bindWizard(root); },
  };
  function wizardHTML() {
    const u = me(); const w = wiz; const R = ref();
    // заявления по утверждённым формам продублированы здесь: открываются в конструкторе с кнопкой «Отправить заявление»
    // все утверждённые заявления продублированы здесь (поправки 13.12, п. 2); матпомощь — только действующим членам
    const active = u.member_status === 'active';
    const types = [['aid', 'heart', 'Материальная (благотворительная) помощь', 'По Положению от 19.12.2025: лечение, онкология, смерть близких, ЧС'],
      ['join', 'user-plus', 'Заявление о вступлении в Профсоюз', active ? 'Вы уже член Профсоюза — форму можно открыть и распечатать' : 'Утверждённая форма — заполняется и отправляется в Профком'],
      ['dues', 'percent', 'Заявление на удержание членских профсоюзных взносов', u.dues_deduction ? 'Удержание уже оформлено — форму можно открыть и распечатать' : 'Утверждённая форма — удержание 1% из заработной платы, отправляется в Профком']]
      .filter(([k]) => k !== 'aid' || active);
    const t = w.aid ? aidType(w.aid) : null;
    let body = '';
    if (w.step === 1) body = `<div class="options">${types.map(([k, ic, ti, ds]) => `<button class="option ${w.type === k ? 'selected' : ''}" data-type="${k}"><span class="o-icon">${icon(ic)}</span><span><div class="o-title">${ti}</div><div class="o-desc">${ds}</div></span></button>`).join('')}</div>`;
    else if (w.step === 2 && w.type === 'aid') body = `<div class="callout">${icon('info')}<div><p style="color:var(--text)">${esc(R.aid_rule)}</p>${R.aid_deadline ? `<p style="color:var(--text);margin-top:6px">${esc(R.aid_deadline)}</p>` : ''}</div></div>
      <div class="field"><span class="label">Вид помощи</span><div class="options">${R.aid_types.map((x) => { const pr = (w.elig || {})[x.id]; return `<button class="option ${w.aid === x.id ? 'selected' : ''} ${pr ? 'unavailable' : ''}" data-aid="${x.id}" ${pr ? 'aria-disabled="true"' : ''}><span style="flex:1"><div class="o-title">${esc(x.label)}</div><div class="o-desc">${esc(x.amount_note)}</div>${pr ? `<div class="o-block">${icon('lock', 'i-sm')}${esc(pr)}</div>` : ''}</span></button>`; }).join('')}</div></div>
      ${t ? `<div class="field"><span class="label">Подтверждающие документы <span class="subtle">(обязательно, PDF/JPG/PNG)</span></span><div class="stack" style="gap:8px">${t.docs.map((label, i) => `<label class="upload ${w.files[i] ? 'done' : ''}">${icon(w.files[i] ? 'check-circle' : 'upload')}<span class="grow"><b>${esc(label)}</b><span class="subtle">${w.files[i] ? esc(w.files[i].name) : 'Выберите файл'}</span></span><input type="file" accept=".pdf,.jpg,.jpeg,.png" data-file="${i}" hidden></label>`).join('')}</div></div>
      <div class="field"><label for="w-reason">Комментарий <span class="subtle">(необязательно)</span></label><textarea id="w-reason" class="textarea" data-w="reason" data-words="${AID_COMMENT_WORDS}" placeholder="Кратко опишите ситуацию (не более ${AID_COMMENT_WORDS} слов)">${esc(w.reason)}</textarea><div class="subtle num" style="font-size:12px;text-align:right;margin-top:4px" data-wcount>${wordsLeftText(countWords(w.reason), AID_COMMENT_WORDS)}</div></div>` : ''}`;
    else if (w.step === 2 && w.type === 'dues') body = `<div class="callout">${icon('info')}<div><div class="t">Как это работает</div><p>Заявление адресовано директору организации образования. После подписи бухгалтерия начнёт ежемесячно удерживать 1% из заработной платы и перечислять на счёт Профсоюза. Бумажный экземпляр можно скачать в профиле.</p></div></div>`;
    else if (w.step === 2) body = `<div class="callout amber">${icon('alert')}<div><div class="t">Вы потеряете профсоюзные гарантии</div><p>Благотворительная помощь, правовая защита и льготы по коллективному договору перестанут действовать. Профбилет сохранится за вами на случай повторного вступления.</p></div></div><div class="field"><label>Причина (необязательно)</label><textarea class="textarea" data-w="reason">${esc(w.reason)}</textarea></div>`;
    else body = `<dl class="kv card card-pad" style="background:var(--surface-2)"><dt>Тип</dt><dd>${esc(REQ_TYPES[w.type])}</dd>${t ? `<dt>Вид помощи</dt><dd>${esc(t.label)}</dd><dt>Размер</dt><dd>${esc(t.amount_note)}</dd><dt>Документы</dt><dd>${t.docs.map((l, i) => esc(l) + ': ' + esc(w.files[i].name)).join('<br>')}</dd>` : ''}<dt>Заявитель</dt><dd>${esc(fullName(u))}, ${esc(u.position ? u.position.name : '')}</dd></dl>
      <label class="check"><input type="checkbox" data-agree ${w.agree ? 'checked' : ''}> Подтверждаю достоверность сведений и согласие на обработку персональных данных</label>`;
    return `${head('Новая заявка', 'Заполните форму – Профком получит её сразу')}
      <div class="grid g-main"><div class="card">
        <div class="card-pad" style="border-bottom:1px solid var(--border)"><div class="stepper">${['Тип', 'Детали', 'Проверка'].map((s, i) => `${i ? '<span class="step-sep"></span>' : ''}<span class="step ${w.step === i + 1 ? 'active' : w.step > i + 1 ? 'done' : ''}"><span class="n">${w.step > i + 1 ? icon('check', 'i-sm') : i + 1}</span><span class="lbl">${s}</span></span>`).join('')}</div></div>
        <div class="card-pad stack">${body}</div>
        <div class="row-between" style="padding:14px 20px;border-top:1px solid var(--border);background:var(--surface-2);border-radius:0 0 14px 14px">${w.step > 1 ? `<button class="btn" data-back>${icon('chevron-left')}Назад</button>` : '<a class="btn btn-ghost" href="#/requests">Отмена</a>'}${w.step < 3 ? `<button class="btn btn-primary" data-next>Далее${icon('chevron-right')}</button>` : `<button class="btn btn-primary" data-submit>${icon('send')}Отправить заявку</button>`}</div>
      </div><div class="stack">
        <div class="card card-pad stack" style="gap:12px"><div class="row" style="gap:10px"><span class="ico-box accent">${icon('clock')}</span><div><b>Срок выплаты</b><div class="subtle" style="font-size:12.5px">10 рабочих дней после рассмотрения ходатайства</div></div></div><div class="row" style="gap:10px"><span class="ico-box blue">${icon('bell')}</span><div><b>Уведомления</b><div class="subtle" style="font-size:12.5px">о каждом изменении статуса</div></div></div><div class="row" style="gap:10px"><span class="ico-box amber">${icon('file')}</span><div><b>Заявление по форме</b><div class="subtle" style="font-size:12.5px">формируется автоматически</div></div></div></div>
      </div></div>`;
  }
  function bindWizard(root) {
    const w = wiz; if (!w || !$('.stepper', root)) return;
    const re = () => { $('.page', root).innerHTML = wizardHTML(); bindWizard(root); };
    $$('[data-type]', root).forEach((b) => b.addEventListener('click', () => {
      // заявление на удержание взносов — утверждённая форма в конструкторе с кнопкой «Отправить заявление»
      if (b.dataset.type === 'dues' || b.dataset.type === 'join') { A.docs.open(b.dataset.type); return; }
      w.type = b.dataset.type; re(); }));
    $$('[data-aid]', root).forEach((b) => b.addEventListener('click', () => { const pr = (w.elig || {})[b.dataset.aid]; if (pr) { toast(pr, 'alert'); return; } w.aid = b.dataset.aid; w.files = {}; re(); }));
    $$('[data-w]', root).forEach((el) => el.addEventListener('input', () => { w[el.dataset.w] = el.value; if (el.dataset.words) wordCounter(el, $('[data-wcount]', root), +el.dataset.words); }));
    $$('[data-file]', root).forEach((el) => el.addEventListener('change', () => { const f = el.files[0]; if (!f) return; if (!/\.(pdf|jpe?g|png)$/i.test(f.name)) { toast('Допустимы PDF, JPG и PNG', 'alert'); return; } if (f.size > 10 * 1024 * 1024) { toast('Файл больше 10 МБ', 'alert'); return; } w.files[+el.dataset.file] = f; re(); }));
    $('[data-agree]', root)?.addEventListener('change', (e) => { w.agree = e.target.checked; });
    $('[data-back]', root)?.addEventListener('click', () => { w.step--; re(); });
    $('[data-next]', root)?.addEventListener('click', () => {
      if (w.step === 1 && !w.type) { toast('Выберите тип заявки', 'alert'); return; }
      if (w.step === 2 && w.type === 'aid') { if (!w.aid) { toast('Выберите вид помощи', 'alert'); return; } const miss = aidType(w.aid).docs.find((l, i) => !w.files[i]); if (miss) { toast('Приложите документ: ' + miss, 'alert'); return; } if (countWords(w.reason) > AID_COMMENT_WORDS) { toast(`Комментарий — не более ${AID_COMMENT_WORDS} слов`, 'alert'); return; } }
      w.step++; re();
    });
    $('[data-submit]', root)?.addEventListener('click', async (e) => {
      if (!w.agree) { toast('Подтвердите достоверность сведений', 'alert'); return; }
      const fd = new FormData(); fd.append('type', w.type); fd.append('reason', w.reason || '');
      if (w.type === 'aid') { fd.append('aid_type', w.aid); Object.entries(w.files).forEach(([i, f]) => fd.append(`files[${i}]`, f, f.name)); }
      busy(e.currentTarget, true);
      try { const r = await API.post('/requests', fd); w.done = true; toast('Заявка отправлена в Профком'); location.hash = '#/requests/' + r.id; } catch (err) { toast(errMsg(err), 'alert'); busy(e.currentTarget, false); }
    });
  }

})();
