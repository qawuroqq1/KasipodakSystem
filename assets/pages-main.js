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
        <div class="row auth-brand"><span class="brand-mark auth-logo">${brandMark()}</span><span><b>Kasipodak</b><span>Цифровая система Профсоюза</span></span></div>
        <div><h1>Kasipodak — Цифровая система Профсоюза</h1>
          <p class="lead">Регистрация членов профсоюза, заявки на материальную помощь, локальные документы и управление профсоюзными организациями.</p></div>
        <div class="auth-feats auth-feats-3">
          <div class="auth-feat">${icon('id')}<b>Электронный профсоюзный билет</b></div>
          <div class="auth-feat">${icon('heart')}<b>Материальная помощь</b><span>Онлайн-заявка</span></div>
          <div class="auth-feat">${icon('tree')}<b>Структура профсоюзных организаций</b></div>
        </div>
      </section>
      <section class="auth-main"><div class="auth-box">${API.demo ? `<div class="demo-pill">${icon('info', 'i-sm')}Демо-режим: данные вымышлены и хранятся в браузере</div>` : ''}${inner}</div></section>
    </div>`;

  /* ---------- вход с кодом (24.12): Google Authenticator, запасной — код на почту ---------- */
  const enter = async (r) => { await A.setUser(r.user, r.token); location.hash = '#/' + A.homeRoute(); render(); };
  /** «Не спрашивать на этом компьютере»: отметка хранится в браузере отдельно для каждого входа. */
  const devices = {
    all() { try { return JSON.parse(localStorage.getItem('ks.devices')) || {}; } catch (e) { return {}; } },
    get(login) { return this.all()[String(login).toLowerCase()] || ''; },
    set(login, t) { try { localStorage.setItem('ks.devices', JSON.stringify({ ...this.all(), [String(login).toLowerCase()]: t })); } catch (e) {} },
  };
  let qrLib = null;
  /** QR-код рисуется в браузере: ключ никуда не отправляется. */
  async function drawQr(el, text) {
    qrLib = qrLib || new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'assets/vendor/qrcode.js?v=1'; s.onload = res; s.onerror = () => rej(new Error('Не удалось загрузить QR-код')); document.head.appendChild(s); });
    try { await qrLib; const q = window.qrcode(0, 'M'); q.addData(text, 'Byte'); q.make(); el.innerHTML = q.createSvgTag({ cellSize: 4, margin: 8, scalable: true }); } catch (e) { qrLib = null; el.innerHTML = '<p class="hint">QR-код не загрузился. Введите ключ вручную.</p>'; }
  }
  const STORES = { android: 'https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2', ios: 'https://apps.apple.com/app/google-authenticator/id388497605' };
  /** Подключение телефона в два шага, чтобы на экране всегда был только один QR-код: сначала приложение, потом ключ. */
  const pairBlock = (r) => `<div class="pair" data-pair="app">
    <div class="pair-app"><div class="pair-head"><span>Шаг 1 из 2</span><b>Скачайте приложение Google Authenticator</b></div>
      <p class="muted pair-desk">Наведите камеру телефона на код, откроется магазин приложений. Оно бесплатное.</p>
      <p class="muted pair-phone">Выберите свой телефон. Приложение бесплатное.</p>
      <div class="qr pair-desk" data-qr-app></div>
      <div class="pair-stores"><a class="btn" href="${STORES.android}" target="_blank" rel="noopener">Для Android</a><a class="btn" href="${STORES.ios}" target="_blank" rel="noopener">Для iPhone</a></div>
      <button class="btn btn-primary btn-lg btn-block" type="button" data-pair-next>Приложение есть, дальше</button></div>
    <div class="pair-key"><div class="pair-head"><span>Шаг 2 из 2</span><b>Добавьте Kasipodak в приложение</b></div>
      <p class="muted pair-desk">Откройте Google Authenticator, нажмите «+» и отсканируйте этот код.</p>
      <p class="muted pair-phone">Нажмите кнопку: приложение откроется и добавит Kasipodak. Потом вернитесь сюда с кодом.</p>
      <div class="qr pair-desk" data-qr></div>
      <a class="btn btn-primary btn-lg btn-block pair-phone" href="${esc(r.uri)}">Открыть в приложении</a>
      <details class="hint"><summary>Не получается?</summary><p>Выберите в приложении «Ввести ключ настройки», имя — Kasipodak, ключ:</p><code class="qr-key">${esc(r.secret.replace(/(.{4})/g, '$1 ').trim())}</code></details>
      <button class="link-sm pair-back" type="button" data-pair-back>${icon('chevron-left', 'i-sm')} Нет приложения? Скачать</button></div></div>`;
  function pairMount(root, r, onStep) {
    const box = $('[data-pair]', root);
    const go = (step) => { box.dataset.pair = step; onStep(step === 'key'); };
    drawQr($('[data-qr-app]', box), new URL('app.html', location.href.split('#')[0]).href.split('?')[0]); drawQr($('[data-qr]', box), r.uri);
    $('[data-pair-next]', box).addEventListener('click', () => go('key')); $('[data-pair-back]', box).addEventListener('click', () => go('app')); go('app');
  }
  const codeInput = `<input class="input num code-input" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="000 000" required>`;
  function codeStep(root, login, r, stay) {
    const by = { totp: ['Код из приложения', 'Откройте Google Authenticator на телефоне и введите 6 цифр для Kasipodak.'], mail: ['Код из письма', `Мы отправили 6 цифр на ${esc(r.to || '')}. Письмо приходит за минуту, проверьте и «Спам».`], enroll: ['Подключите телефон', 'Для вашей роли вход защищён кодом. Это делается один раз.'] }[r.step];
    root.innerHTML = authShell(`<div><a href="#/login" class="link-sm" data-again>${icon('chevron-left', 'i-sm')} Войти заново</a><h2 class="mt-8">${by[0]}</h2><p class="muted mt-8" data-lead>${by[1]}</p></div>
      ${r.step === 'enroll' ? pairBlock(r) : ''}
      <form class="stack" data-code novalidate>
        <div class="field"><label>${r.step === 'enroll' ? 'Введите код, который показало приложение' : 'Код'}</label>${codeInput}</div>
        <label class="check"><input type="checkbox" name="remember" ${stay ? 'checked' : ''}> Не спрашивать код на этом компьютере 30 дней</label>
        <button class="btn btn-primary btn-lg btn-block" type="submit">Войти</button>
        ${r.step === 'mail' ? '<button class="btn btn-block" type="button" data-mail>Отправить письмо ещё раз</button>' : r.can_mail ? '<button class="btn btn-block btn-wrap" type="button" data-mail>Телефона нет под рукой — прислать код на почту</button>' : ''}
        ${API.demo ? '<button class="btn btn-ghost btn-block" type="button" data-demo-reset>Демо: нет кода — сбросить демо</button>' : r.step === 'totp' && !r.can_mail ? '<p class="hint">Потеряли телефон? Обратитесь к администратору системы.</p>' : ''}
      </form>`);
    const form = $('[data-code]', root);
    if (r.step === 'enroll') pairMount(root, r, (key) => { form.hidden = !key; if (key) form.code.focus(); }); else form.code.focus();
    $('[data-again]', root).addEventListener('click', (e) => { e.preventDefault(); pages['public:login'].mount(root); });
    $('[data-demo-reset]', root)?.addEventListener('click', () => { window.KSDemo.reset(); toast('Демо сброшено'); pages['public:login'].mount(root); });
    $('[data-mail]', root)?.addEventListener('click', async (e) => { busy(e.currentTarget, true); try { const x = await API.post('/auth/login/mail', { ticket: r.ticket }); $('[data-lead]', root).textContent = 'Код отправлен на ' + x.to + '. Действует 10 минут.'; form.code.value = ''; form.code.focus(); toast('Письмо отправлено'); } catch (err) { toast(errMsg(err), 'alert'); } finally { busy(e.target.closest('button'), false); } });
    const send = async () => {
      const btn = $('button[type=submit]', form); if (btn.disabled) return; busy(btn, true);
      try { const x = await API.post('/auth/login/code', { ticket: r.ticket, code: form.code.value, remember: form.remember.checked, stay }); if (x.device) devices.set(login, x.device); await enter(x); }
      catch (err) { if (err.status === 410 || err.status === 429) { toast(errMsg(err), 'alert'); pages['public:login'].mount(root); return; } form.code.value = ''; showErrors(form, err); form.code.focus(); } finally { busy(btn, false); }
    };
    form.addEventListener('submit', (e) => { e.preventDefault(); send(); });
  }
  /** Блок «Вход с кодом» в «Безопасности» профиля. */
  function twoFactorBlock(u) {
    const t = u.two_factor || {};
    const mail = !t.enabled && t.required && t.mail;
    return `<div class="tfa ${t.enabled ? 'on' : ''}"><span class="tfa-ico">${icon(t.enabled ? 'shield' : 'lock')}</span>
      <div class="tfa-text"><div class="tfa-title">Вход с кодом <span class="tfa-state">${t.enabled ? 'Включён' : mail ? 'Код на почту' : 'Выключен'}</span></div>
        <p>${t.enabled ? 'При входе нужен код из Google Authenticator.' : t.required ? 'Код приходит на почту. Приложение на телефоне надёжнее и работает без интернета.' : 'Кроме пароля понадобится код с телефона: чужой не войдёт, даже если узнает пароль.'}</p>${t.required ? '' : `<button class="tfa-video" type="button" data-act="video" data-video="vhod-s-kodom">${icon('play', 'i-sm')}Смотреть, как подключить</button>`}</div>
      <div class="tfa-act">${t.enabled && !t.required ? '<button class="btn btn-lg" type="button" data-tfa-off>Выключить</button>' : ''}<button class="btn btn-lg tfa-go" type="button" data-tfa-on>${t.enabled ? 'Сменить телефон' : 'Подключить'}</button></div></div>`;
  }
  function twoFactorMount(root) {
    const on = !!(me().two_factor || {}).enabled;
    const ask = (title, okText, path, next) => openModal({ title, desc: 'Подтвердите, что это вы',
      body: `<form class="stack" data-f novalidate><div class="field"><label>Пароль от Kasipodak</label><input class="input" type="password" name="password" autocomplete="current-password"></div>${on ? `<div class="field"><label>Текущий код из приложения</label>${codeInput}</div>` : ''}</form>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-ok>${okText}</button>`,
      onMount: (m, close) => { const f = $('[data-f]', m); const go = async () => { try { const r = await API.post(path, { password: f.password.value, code: f.code ? f.code.value : '' }); close(); next(r); } catch (e) { showErrors(f, e); } }; f.addEventListener('submit', (e) => { e.preventDefault(); go(); }); $('[data-ok]', m).addEventListener('click', go); f.password.focus(); } });
    const done = async (text) => { await A.reloadMe(); toast(text); refresh(); };
    $('[data-tfa-off]', root)?.addEventListener('click', () => ask('Выключить вход с кодом', 'Выключить', '/auth/2fa/disable', () => done('Вход с кодом выключен')));
    $('[data-tfa-on]', root)?.addEventListener('click', () => ask(on ? 'Сменить телефон' : 'Подключить Google Authenticator', 'Далее', '/auth/2fa/setup', (r) => openModal({ title: 'Подключить Google Authenticator',
      body: `${pairBlock(r)}<form class="stack mt-16" data-f novalidate><div class="field"><label>Введите код, который показало приложение</label>${codeInput}</div></form>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-ok>Подключить</button>`,
      onMount: (m, close) => { const f = $('[data-f]', m); pairMount(m, r, (key) => { f.hidden = !key; $('[data-ok]', m).hidden = !key; if (key) f.code.focus(); }); const go = async () => { try { await API.post('/auth/2fa/enable', { ticket: r.ticket, code: f.code.value }); close(); done('Готово: теперь при входе нужен код'); } catch (e) { showErrors(f, e); } }; f.addEventListener('submit', (e) => { e.preventDefault(); go(); }); $('[data-ok]', m).addEventListener('click', go); } })));
  }

  pages['public:login'] = {
    mount(root) {
      document.title = 'Вход · Kasipodak';
      root.innerHTML = authShell(`
        <div class="mobile-only auth-logo"><span class="brand-mark">${brandMark()}</span><span><b>Kasipodak</b><span class="subtle" style="display:block;font-size:12px;font-weight:400">Цифровая система Профсоюза</span></span></div>
        <div><h2>Вход в систему</h2><p class="muted mt-8">Используйте email или номер телефона, указанные при регистрации</p></div>
        <form class="stack" data-form novalidate>
          <div class="field"><label for="l-login">Email или телефон</label><input id="l-login" class="input" name="login" autocomplete="username" required></div>
          <div class="field"><div class="row-between"><label for="l-pw">Пароль</label><a href="#/forgot" class="link-sm">Забыли пароль?</a></div><input id="l-pw" class="input" type="password" name="password" autocomplete="current-password" required></div>
          <div><label class="check"><input type="checkbox" name="stay"> Не выходить из системы 30 дней</label><p class="hint" style="margin-top:4px;padding-left:24px">Не отмечайте на чужом или общем компьютере</p></div>
          <button class="btn btn-primary btn-lg btn-block" type="submit">Войти</button>
        </form>
        ${API.demo ? `<div class="divider">демо-аккаунты · пароль ${esc(window.KSDemo.password)}</div><div class="stack" style="gap:8px">${window.KSDemo.accounts.map(([email, role, desc]) => `<button class="demo-acc" data-demo="${esc(email)}"><span class="ico-box accent">${icon(role.includes('Финанс') ? 'coins' : role.includes('ЦК') ? 'map' : role.includes('Горком') ? 'building' : role.includes('ППО') ? 'shield' : 'user')}</span><div class="grow"><b>${esc(role)}</b><div class="subtle" style="font-size:12.5px">${esc(desc)}</div></div>${icon('arrow-right', 'subtle')}</button>`).join('')}</div>` : ''}
        <div class="divider">нет аккаунта?</div>
        <a class="btn btn-lg btn-block" href="#/register">${icon('user-plus')}Регистрация члена Профсоюза</a>
        <button class="btn btn-ghost btn-block" type="button" data-act="video">${icon('play')}Как пользоваться: видео</button>`);
      const form = $('[data-form]', root);
      const submit = async (login, password) => {
        const btn = $('button[type=submit]', form); busy(btn, true);
        try { const r = await API.post('/auth/login', { login, password, stay: form.stay.checked, device: devices.get(login) }); if (r.step) codeStep(root, login, r, form.stay.checked); else await enter(r); }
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
            ${A.genderField('', true)}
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
      mountRegistry(root, null); A.mountGender(form);
      $('[data-prev]', root).addEventListener('change', (e) => { $('[data-prev-fields]', root).hidden = !e.target.checked; });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(form));
        const pw = A.pwProblem(f.password); if (pw) { showErrors(form, { message: pw, fields: { password: pw } }); return; }
        if (f.password !== f.password2) { showErrors(form, { message: 'Пароли не совпадают', fields: { password2: 'Не совпадает' } }); return; }
        if (!f.gender) { showErrors(form, { message: 'Укажите пол', fields: { gender: 'Выберите' } }); return; }
        const body = { last_name: f.last_name, first_name: f.first_name, middle_name: f.middle_name, birth_date: f.birth_date, gender: f.gender, email: f.email, phone: f.phone, password: f.password,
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
      if (u.union_org) return orgDashLoad(u);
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
      if (d.org) return orgDashRender(u, d);
      const isPending = u.member_status === 'pending' || u.member_status === 'rejected';
      const upcoming = d.events.filter((e) => dt(e.starts_at) > new Date()).sort((a, b) => dt(a.starts_at) - dt(b.starts_at));
      const s = stazh(u.union_joined_at || u.joined_current_at);
      const heroText = u.member_status === 'pending' ? 'Ваше заявление на вступление передано в Профком. Мы сообщим о решении здесь и в уведомлениях.'
        : u.member_status === 'rejected' ? 'Заявление на вступление отклонено Профкомом. Подробности — в уведомлениях.'
        : u.member_status === 'left' ? 'Вы вышли из Профсоюза. Профбилет сохранён за вами — вы можете вступить повторно в разделе «Мой профиль».'
        : `Вы в Профсоюзе ${s}.<br>${can('members.manage') ? 'Вы можете ознакомиться с заявками членов профсоюза, ближайшими мероприятиями и новостями Горкома' : 'Вы можете ознакомиться с Вашими заявками, ближайшими мероприятиями и новостями Профкома'}`;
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
  // узор «қошқар мүйіз» (выбор заказчика 24.12): золотая полоса слева и крупный знак водяным рисунком справа
  const HORN = `<path d="M-4.2 -0.0L-4.2 -2.6 -4.1 -5.2 -4.0 -7.8 -3.9 -10.4 -3.7 -13.1 -3.4 -15.8 -3.1 -18.5 -2.6 -21.2 -2.0 -23.9 -1.2 -26.6 -0.3 -29.2 0.9 -31.8 2.3 -34.3 3.9 -36.7 5.8 -38.9 8.0 -40.9 10.4 -42.7 13.0 -44.1 15.8 -45.1 18.7 -45.7 21.8 -45.8 24.8 -45.4 27.7 -44.4 30.3 -42.9 32.6 -40.8 34.4 -38.3 35.6 -35.4 36.1 -32.4 35.7 -29.3 34.6 -26.4 32.8 -23.9 30.3 -22.0 27.3 -20.9 24.2 -20.8 21.2 -21.7 18.7 -23.6 16.9 -26.1 16.2 -29.1 16.6 -32.2 18.1 -34.9 20.5 -36.8 23.5 -37.6 26.5 -37.1 29.0 -35.3 30.6 -32.7 30.8 -29.7 28.9 -30.4 28.5 -32.5 27.2 -34.1 25.3 -35.1 23.2 -35.1 21.3 -34.3 19.9 -32.9 19.1 -31.0 19.1 -28.9 19.9 -27.0 21.2 -25.5 23.0 -24.5 25.0 -24.2 27.0 -24.5 28.8 -25.5 30.3 -26.9 31.3 -28.6 31.8 -30.6 31.8 -32.6 31.2 -34.6 30.2 -36.4 28.9 -37.9 27.2 -39.1 25.3 -39.9 23.3 -40.4 21.2 -40.5 19.1 -40.3 17.1 -39.7 15.2 -38.8 13.3 -37.6 11.7 -36.2 10.2 -34.5 8.9 -32.8 7.8 -30.8 6.8 -28.8 6.0 -26.6 5.4 -24.4 4.9 -22.1 4.5 -19.8 4.3 -17.4 4.1 -15.0 4.0 -12.6 4.0 -10.1 4.0 -7.6 4.1 -5.1 4.2 -2.6 4.2 0.0Z"/><circle cx="29.8" cy="-30.0" r="2.9"/>`;
  let ornSeq = 0;
  const ORN = () => { const k = 'orn' + (++ornSeq); const pair = `<use href="#${k}h"/><use href="#${k}h" transform="scale(-1 1)"/>`;
    const unit = (y) => `<g transform="translate(37 ${y}) scale(.6)"><g transform="translate(0 -6)">${pair}</g><g transform="translate(0 6) scale(1 -1)">${pair}</g><path d="M0-10L9 0L0 10L-9 0Z"/></g><path d="M37 ${y + 40.3}l4 5l-4 5l-4-5Z"/>`;
    return `<svg viewBox="0 0 74 720" preserveAspectRatio="xMidYMin slice" aria-hidden="true"><defs><linearGradient id="${k}g" gradientUnits="userSpaceOnUse" x1="-30" y1="-40" x2="30" y2="40"><stop offset="0" stop-color="#ffeaa0"/><stop offset=".5" stop-color="#eab93a"/><stop offset="1" stop-color="#c48d1c"/></linearGradient><g id="${k}h">${HORN}</g></defs><g fill="url(#${k}g)">${Array.from({ length: 8 }, (_, i) => unit(+(i * 90.6).toFixed(1))).join('')}</g></svg>`; };
  const WATER = () => { const k = 'orn' + (++ornSeq); return `<svg class="ticket-water" viewBox="-100 -100 200 200" aria-hidden="true"><defs><g id="${k}h">${HORN}</g></defs><g fill="#fff">${[0, 90, 180, 270].map((r) => `<g transform="rotate(${r}) translate(0 -8)"><use href="#${k}h"/><use href="#${k}h" transform="scale(-1 1)"/></g>`).join('')}<path d="M0-7L7 0L0 7L-7 0Z"/></g></svg>`; };
  /** Блики карточки: радужный слой, бегущая полоса света, искра у логотипа Профсоюза и свет за курсором. */
  const TICKET_FX = '<div class="ticket-fx ticket-holo" aria-hidden="true"></div><div class="ticket-fx ticket-shine" aria-hidden="true"></div><div class="ticket-fx ticket-light" aria-hidden="true"></div>';
  const SPARK = '<svg class="ticket-spark" viewBox="-10 -10 20 20" aria-hidden="true"><path d="M0-9C.8-2.4 2.4-.8 9 0C2.4 .8 .8 2.4 0 9C-.8 2.4-2.4 .8-9 0C-2.4-.8-.8-2.4 0-9Z" fill="#fff"/></svg>';
  const noBreakHyphen = (s) => String(s || '').replace(/([^\s\d])-(?=[^\s\d])/g, '$1\u2011');
  function ticketHTML(u) {
    const orgName = u.organization ? (u.organization.short_name || u.organization.name) : '—';
    return `<div class="ticket" data-ticket>
      <div class="ticket-orn">${ORN()}</div>${WATER()}
      <div class="ticket-in">
        <div class="ticket-top"><span class="ticket-brand"><span class="ticket-mark">${brandMark()}</span><span><b>Kasipodak</b><span class="ticket-label">Кәсіподақ билеті</span></span></span>
          ${UNION_LOGO ? `<div class="ticket-union"><img src="${esc(UNION_LOGO)}" alt="Логотип Профсоюза Республики Казахстан">${SPARK}</div>` : ''}</div>
        <div class="ticket-person"><div class="ticket-who"><div class="ticket-name">${esc(fullName(u))}</div><div class="ticket-org">${esc(orgName)}</div></div></div>
        <div class="ticket-no num" aria-label="Кәсіподақ билетінің нөмірі">${esc(A.ticketNo(u.ticket_number) || '—')}</div>
        <div class="ticket-since">Астана қаласының білім беру қызметкерлерінің Кәсіподағында ${dateRu(u.union_joined_at || u.joined_current_at)} жылдан бастап</div>
      </div>
      ${TICKET_FX}</div>`;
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
      </style></head><body>${UNION_LOGO ? ticketHTML(u).replace(esc(UNION_LOGO), esc(logo)) : ticketHTML(u)}</body></html>`);
    w.document.close();
    // печать запускает основная страница: встроенные скрипты запрещены защитой (CSP)
    let printed = false; const go = () => { if (printed) return; printed = true; setTimeout(() => { w.focus(); w.print(); }, 300); };
    if (w.document.readyState === 'complete') go(); else { w.addEventListener('load', go); setTimeout(go, 2500); }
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
  // логотип Профсоюза не загрузился — прячем пустой круг
  document.addEventListener('error', (e) => { const b = e.target.closest && e.target.closest('.ticket-union'); if (b) b.classList.add('missing'); }, true);
  A.ui.ticketCard = ticketCard;
  /* ---------- Обзор Горкома и ЦК (поправки 18.12) ---------- */
  async function orgDashLoad(u) {
    const central = u.union_org.level === 'central';
    const [events, anns, an, sum, queue] = await Promise.all([
      API.get('/events'), API.get('/announcements'), can('analytics.view') ? API.get('/analytics') : null,
      central ? API.get('/structure/summary').catch(() => null) : null,
      !central && (can('requests.final') || can('requests.view')) ? API.get('/requests', { scope: 'org', status: 'city' }).catch(() => null) : null,
    ]);
    const pending = !central && can('members.view') ? await API.get('/members', { status: 'pending', per_page: 5 }).catch(() => null) : null;
    return { org: true, central, events: events.items, anns: anns.items, an, sum, queue, pending };
  }
  const yearsWord = (n) => `${n} ${plural(n, 'год', 'года', 'лет')}`;
  function summaryTiles(sm) {
    if (!sm) return '';
    const t = [['Областные организации', sm.oblast_orgs, 'tree', '#/structure'], ['Районные организации', sm.district_orgs, 'map', '#/structure'], ['Первичные организации', sm.primary_orgs, 'building', '#/ppo'], ['Филиалы ЦК', sm.branches, 'git-branch', '#/structure'], ['Профкомы ЦК', sm.central_ppo, 'building', '#/structure'], ['Члены профсоюза', sm.members, 'users', '#/members']];
    return `<div class="grid g-3 mt-16">${t.map(([l, n, ic, h]) => `<a class="card stat stat-link" href="${h}"><div class="stat-label"><span class="stat-icon">${icon(ic)}</span>${esc(l)}</div><div class="stat-value">${Number(n || 0).toLocaleString('ru-RU')}</div></a>`).join('')}</div>`;
  }
  A.ui.summaryTiles = summaryTiles;
  function orgDashRender(u, d) {
    const o = u.union_org;
    const upcoming = d.events.filter((e) => dt(e.starts_at) > new Date()).sort((a, b) => dt(a.starts_at) - dt(b.starts_at));
    const lead = d.central ? 'Вы можете ознакомиться с работой ваших членских организаций.'
      : `${o.member_years != null ? `Вы в Казахстанском отраслевом Профсоюзе работников просвещения, науки и высшего образования ${yearsWord(o.member_years)}.<br>` : ''}Вы можете ознакомиться с работой ваших Профкомов.`;
    return `
      <div class="hero mt-16"><div class="row-between wrap" style="gap:18px;position:relative;z-index:1">
        <div><h2>${greet()}, ${esc(o.name)}</h2><p>${lead}</p></div>
        <div class="row wrap"><a class="btn solid" href="#/profile">${icon('user')}Мой профиль</a><a class="btn" href="#/${d.central ? 'structure' : 'ppo'}">${icon(d.central ? 'tree' : 'building')}${d.central ? 'Структура' : 'Профкомы'}</a></div>
      </div></div>
      ${d.central ? summaryTiles(d.sum) : d.an ? adminBlock({ an: d.an, pending: d.pending }) : ''}
      <div class="grid g-main mt-16">
        <div class="stack">
          ${d.queue ? `<div class="card"><div class="card-head"><h3>Заявки от Профкомов</h3><a class="link" href="#/requests?scope=org">Все ${icon('chevron-right', 'i-sm')}</a></div>
            <div class="list mt-8">${d.queue.items.length ? d.queue.items.slice(0, 5).map((r) => `<a class="list-item" href="#/requests/${r.id}"><span class="ico-box">${icon(reqIcon(r))}</span><div class="grow"><div class="t">${esc(reqTitle(r))} · ${esc(r.applicant)}</div><div class="s">${esc(r.organization || '')} · ${relTime(dt(r.updated_at))}</div></div>${reqBadge(r)}</a>`).join('') : empty('inbox', 'Новых заявок нет', 'Заявки, отправленные Профкомами, появятся здесь.')}</div></div>` : ''}
          <div class="card"><div class="card-head"><h3>Объявления</h3><a class="link" href="#/announcements">Все ${icon('chevron-right', 'i-sm')}</a></div>
            <div class="list mt-8">${d.anns.length ? d.anns.slice(0, 5).map((a) => `<a class="list-item" href="#/announcements"><span class="ico-box ${a.pinned ? 'accent' : ''}">${icon(a.pinned ? 'pin' : 'megaphone')}</span><div class="grow"><div class="t">${esc(a.title)}</div><div class="s">${esc(a.scope_name || '')}${a.event_date ? ' · ' + dateRu(a.event_date) : ''}</div></div></a>`).join('') : empty('megaphone', 'Объявлений нет', d.central ? 'Опубликуйте объявление для членских организаций.' : 'Здесь появятся ваши объявления и объявления ЦК.')}</div></div>
        </div>
        <div class="stack">
          ${orgTicketCard(u)}
          <div class="card"><div class="card-head"><h3>Ближайшие мероприятия</h3><a class="link" href="#/events">Все ${icon('chevron-right', 'i-sm')}</a></div>
            <div class="list mt-8">${upcoming.length ? upcoming.slice(0, 3).map((e) => { const x = dt(e.starts_at); return `<div class="list-item"><div class="date-box"><span class="d">${x.getDate()}</span><span class="m">${MONTHS[x.getMonth()]}</span></div><div class="grow"><div class="t">${esc(e.title)}</div><div class="s">${esc(e.place || '')}</div></div></div>`; }).join('') : empty('calendar', 'Мероприятий нет', 'Запланированные мероприятия появятся здесь.')}</div></div>
        </div>
      </div>`;
  }
  /* «Профбилет» профорганизации: вместо номера — БИН, под ним — с какого года в отраслевом Профсоюзе (Горком) или членство в ФПРК (ЦК). */
  const fmtBin = (b) => String(b || '').replace(/\D/g, '').replace(/(\d{3})(?=\d)/g, '$1 ');
  const LEVEL_KZ = { 'ЦК': 'Орталық комитет', 'Горком': 'Қалалық комитет', 'Обком': 'Облыстық комитет', 'Райком': 'Аудандық комитет' };
  function orgTicketHTML(o) {
    // поправки 21.12: на карточке только наименование (у ЦК — на казахском) и БИН, без вида организации и текста под номером
    return `<div class="ticket ticket-uo" data-ticket>
      <div class="ticket-orn">${ORN()}</div>${WATER()}
      <div class="ticket-in">
        <div class="ticket-top"><span class="ticket-brand"><span class="ticket-mark">${brandMark()}</span><span><b>Kasipodak</b></span></span>
          ${UNION_LOGO ? `<div class="ticket-union"><img src="${esc(UNION_LOGO)}" alt="Логотип Профсоюза">${SPARK}</div>` : ''}</div>
        <div class="ticket-person"><div class="ticket-who"><div class="ticket-level">${esc(LEVEL_KZ[o.level_label] || '')}</div><div class="ticket-name">${esc(noBreakHyphen(o.name_kz || o.short_name || o.name))}</div></div></div>
        <div class="ticket-no num" aria-label="БИН">${esc(fmtBin(o.bin) || '—')}</div>
      </div>
      ${TICKET_FX}</div>`;
  }
  /** Карта главного администратора: не профбилет, поэтому номер из нулей и без логотипа Профсоюза. */
  const ceoTicketCard = (u) => `<div class="ticket-wrap"><div class="ticket ticket-uo ticket-ceo" data-ticket>
      <div class="ticket-orn">${ORN()}</div>${WATER()}
      <div class="ticket-in">
        <div class="ticket-top"><span class="ticket-brand"><span class="ticket-mark">${brandMark()}</span><span><b>Kasipodak</b><span class="ticket-label">Цифровая система<br>Профсоюза</span></span></span>
          <div class="ticket-ceo-mark">CEO${SPARK}</div></div>
        <div class="ticket-person"><div class="ticket-who"><div class="ticket-name">${esc(u.first_name + ' ' + u.last_name)}</div></div></div>
        <div class="ticket-no num" aria-label="Номер карты">00 00 000000</div>
      </div>
      ${TICKET_FX}</div></div>`;
  const orgTicketCard = (u) => `<div class="ticket-wrap">${orgTicketHTML(u.union_org)}</div>`;
  A.ui.orgTicketHTML = orgTicketHTML; A.ui.fmtBin = fmtBin;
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
  /** Вышестоящая организация (24.12): член профсоюза относится к своей ППО, председатель ППО (сама ППО) — к Горкому. */
  const upperOf = (u) => { const o = u.organization; if (!o) return ''; return (u.roles || []).some((r) => r.code === 'ppo_admin') ? o.upper_name : 'ППО: ' + (o.short_name || o.name); };
  pages.profile = {
    title: 'Мой профиль',
    load: async () => { const u = me(); if (u.union_org) return { org: true, item: (await API.get(`/union-orgs/${u.union_org.id}`)).item }; return API.get('/profile'); },
    render(ctx, d) {
      if (d.org) return orgProfileRender(d.item);
      if (me().is_super) return superProfileRender(me());
      const p = d.profile; const u = d.user;
      const row = (k, v) => `<dt>${esc(k)}</dt><dd>${v}</dd>`;
      return `${head('Мой профиль', 'Личные данные, членство в Профсоюзе и безопасность')}
      <div class="grid g-main">
        <div class="stack">
          <div class="card profile-head">${avatar(p, 'xl')}<div style="flex:1;min-width:0"><h2 style="font-size:20px">${esc(p.full_name)}</h2><div class="muted">${esc(p.position || '—')}</div><div class="row wrap mt-8" style="gap:6px">${statusBadge(p.member_status, MEMBER_STATUS)}${u.roles.filter((r) => r.code !== 'member').map((r) => `<span class="tag">${esc(r.name)} · ${esc(r.scope_name || '')}</span>`).join('')}</div></div></div>
          <div class="card"><div class="card-head"><h3>Личные данные</h3><button class="btn btn-sm" data-edit>${icon('edit', 'i-sm')}Изменить</button></div>
            <div class="card-body"><dl class="kv">
              ${row('Фамилия', esc(p.last_name))}${row('Имя', esc(p.first_name))}${row('Отчество', esc(p.middle_name || '—'))}
              ${row('Дата рождения', dateRu(p.birth_date))}${row('Пол', p.gender === 'm' ? 'Мужской' : p.gender === 'f' ? 'Женский' : '—')}${row('Телефон', `<span class="num">${esc(p.phone)}</span>`)}${row('Электронная почта', esc(p.email))}
              ${row('Персонал по реестру', p.registry_category ? `<span class="badge plain">${esc(p.registry_category)}</span>` : '—')}${row('Должность', esc(p.position || '—'))}
            </dl></div></div>
          <div class="card"><div class="card-head"><h3>Место работы</h3></div>
            <div class="card-body"><dl class="kv">
              ${(() => { const o = u.organization || {}; const v = (x) => esc(x || '—'); return row('Наименование организации', v(p.organization_full)) + row('Вышестоящая организация', v(upperOf(u))) + row('БИН', o.bin ? `<span class="num">${esc(fmtBin(o.bin))}</span>` : '—') + row('Вид организации', v(o.type_name))
                + row('Область', v(o.region_name)) + row('Район', v(o.district_name)) + row('Город', v(o.city_name)) + row('Улица (проспект, переулок)', v(o.street)) + row('Дом', v(o.house)) + row('Офис', v(o.office))
                + row('Телефон', o.phone ? `<span class="num">${esc(o.phone)}</span>` : '—') + row('Электронная почта', v(o.email)); })()}
            </dl><p class="hint mt-16">ФИО, дату рождения и организацию изменяет Профком по документам. Контакты и должность вы можете изменить сами.</p></div></div>
          <div class="card"><div class="card-head"><h3>Безопасность</h3></div><div class="card-body">${twoFactorBlock(u)}<form class="form-grid" data-pw novalidate>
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
      if (d.org) { orgProfileMount(root, d.item); return; }
      $('[data-edit]', root)?.addEventListener('click', () => editProfile(d.profile));
      $('[data-myphone]', root)?.addEventListener('click', editMyPhone);
      twoFactorMount(root);
      $('[data-pw]', root).addEventListener('submit', async (e) => { e.preventDefault(); const f = e.target; try { await API.post('/auth/password/change', { current: f.current.value, password: f.password.value }); f.reset(); toast('Пароль изменён'); } catch (err) { showErrors(f, err); } });
      $$('[data-doc]', root).forEach((b) => b.addEventListener('click', () => A.docs.open(b.dataset.doc, { lang: b.dataset.lang || 'ru' })));
      $('[data-rejoin]', root)?.addEventListener('click', () => rejoin(d.profile));
    },
  };
  function editMyPhone() {
    openModal({ title: 'Изменить телефон', desc: 'По этому номеру тоже можно входить в систему.', body: `<form class="stack" data-f novalidate><div class="field"><label>Новый телефон</label><input class="input" type="tel" name="phone" placeholder="+7 7XX XXX XX XX" autocomplete="tel"></div>
      <div class="field"><label>Текущий пароль</label><input class="input" type="password" name="current" autocomplete="current-password"></div></form>`, foot: '<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-ok>Сохранить</button>',
      onMount: (m, close) => { const f = $('[data-f]', m); const send = async (e) => { e.preventDefault(); const b = $('[data-ok]', m); busy(b, true); try { await API.post('/admin/me/phone', { phone: f.phone.value, current: f.current.value }); await A.reloadMe(); close(); toast('Телефон изменён'); refresh(); } catch (err) { showErrors(f, err); } busy(b, false); };
        f.addEventListener('submit', send); $('[data-ok]', m).addEventListener('click', send); } });
  }
  /** «Мой профиль» главного администратора: только вход и защита, без профбилета. */
  function superProfileRender(u) {
    const row = (k, v) => `<dt>${esc(k)}</dt><dd>${v}</dd>`;
    return `<div class="grid g-main"><div class="stack">
      <div class="card profile-head">${avatar(u, 'xl')}<div style="flex:1;min-width:0"><h2 style="font-size:20px">${esc(u.first_name + ' ' + u.last_name)}</h2><div class="muted">Главный администратор системы</div></div></div>
      <div class="card"><div class="card-head"><h3>Вход</h3><button class="btn btn-sm" data-myphone>${icon('edit', 'i-sm')}Изменить телефон</button></div><div class="card-body"><dl class="kv">${row('Логин', esc(u.email))}${row('Телефон', `<span class="num">${esc(u.phone)}</span>`)}</dl></div></div>
      <div class="card"><div class="card-head"><h3>Безопасность</h3></div><div class="card-body">${twoFactorBlock(u)}<form class="form-grid" data-pw novalidate>
        <div class="field"><label>Текущий пароль</label><input class="input" type="password" name="current" autocomplete="current-password"></div>
        <div class="field"><label>Новый пароль</label><input class="input" type="password" name="password" autocomplete="new-password"><span class="hint">${esc(A.PW_RULE)}</span></div>
        <div class="full row" style="justify-content:flex-end"><button class="btn" type="submit">${icon('lock')}Сменить пароль</button></div>
      </form><p class="hint">После смены пароля все остальные сеансы будут завершены.</p></div></div></div>
      <div class="stack">${ceoTicketCard(u)}</div></div>`;
  }
  /* ---------- «Мой профиль» Горкома и ЦК (поправки 18.12): страница профорганизации ---------- */
  function orgProfileRender(o) {
    const u = me(); const admin1 = u.admin_slot !== 2 && o.can_manage;
    const row = (k, v) => `<dt>${esc(k)}</dt><dd>${v}</dd>`; const v = (x) => esc(x || '—');
    const lg = A.uoLogo(o);
    const ava = `<span class="avatar avatar-logo xl">${lg ? `<img src="${esc(lg)}" alt="">` : brandMark()}</span>`;
    const acc2 = (o.accounts || []).find((a) => a.slot === 2);
    return `${head('Мой профиль', 'Профиль профсоюзной организации')}
      <div class="grid g-main">
        <div class="stack">
          <div class="card profile-head">${admin1 ? `<button class="logo-edit" type="button" data-logo title="Загрузить логотип">${ava}<span class="logo-cam">${icon('image')}</span></button><input type="file" accept="image/png,image/jpeg" data-logo-file hidden>` : ava}
            <div style="flex:1;min-width:0"><h2 style="font-size:20px">${esc(o.name)}</h2><div class="muted">${esc(o.kind_label || o.level_label)}</div><div class="row wrap mt-8" style="gap:6px"><span class="badge plain">${esc(A.roleLabel(u))}</span></div></div></div>
          <div class="card"><div class="card-head"><h3>Профиль профсоюзной организации</h3>${admin1 ? `<button class="btn btn-sm" data-org-edit>${icon('edit', 'i-sm')}Изменить</button>` : ''}</div>
            <div class="card-body"><dl class="kv">
              ${row('Наименование', v(o.name))}${row('БИН', o.bin ? `<span class="num">${esc(fmtBin(o.bin))}</span>` : '—')}${row('Вид организации', v(o.kind_label))}${row('Председатель', v(o.head_name))}
              ${row('Город', v(o.city))}${row('Улица', v(o.street))}${row('Дом', v(o.house))}${row('Офис', v(o.office))}
              ${row('Телефон', o.phone ? `<span class="num">${esc(o.phone)}</span>` : '—')}${row('Электронная почта', v(o.email))}${row('Вышестоящая организация', v(o.upper_name))}
            </dl></div></div>
          ${u.admin_slot !== 2 ? `<div class="card"><div class="card-head"><h3>Безопасность</h3></div><div class="card-body">${twoFactorBlock(u)}<form class="form-grid" data-pw novalidate>
            <div class="field"><label>Текущий пароль</label><input class="input" type="password" name="current" autocomplete="current-password"></div>
            <div class="field"><label>Новый пароль</label><input class="input" type="password" name="password" autocomplete="new-password"><span class="hint">${esc(A.PW_RULE)}</span></div>
            <div class="full row" style="justify-content:flex-end"><button class="btn" type="submit">${icon('lock')}Сменить пароль</button></div>
          </form><p class="hint">Вход Админ-1: <b>${esc(u.email)}</b>. После смены пароля все остальные сеансы будут завершены.</p></div></div>` : ''}
        </div>
        <div class="stack">
          ${orgTicketCard({ union_org: o })}
          ${admin1 ? `<div class="card"><div class="card-head"><h3>Вход Админ-2</h3></div><div class="card-body">
            <p class="muted" style="font-size:13px">Админ-2 — для аппарата: видит всё, но ничего не меняет.</p>
            ${acc2 ? `<dl class="kv mt-8" style="grid-template-columns:auto 1fr">${row('Логин', esc(acc2.email))}${row('Телефон', `<span class="num">${esc(acc2.phone)}</span>`)}${row('Последний вход', acc2.last_login_at ? esc(A.fmtDateTime ? A.fmtDateTime(acc2.last_login_at) : acc2.last_login_at) : 'ещё не входил')}</dl>` : '<p class="hint mt-8">Вход ещё не создан.</p>'}
            <button class="btn btn-block mt-16" data-acc2>${icon('key')}${acc2 ? 'Изменить логин или пароль' : 'Создать вход Админ-2'}</button></div></div>` : ''}
        </div>
      </div>`;
  }
  function orgProfileMount(root, o) {
    twoFactorMount(root);
    $('[data-pw]', root)?.addEventListener('submit', async (e) => { e.preventDefault(); const f = e.target; try { await API.post('/auth/password/change', { current: f.current.value, password: f.password.value }); f.reset(); toast('Пароль изменён'); } catch (err) { showErrors(f, err); } });
    $('[data-org-edit]', root)?.addEventListener('click', () => editUnionOrg(o, async () => { await A.reloadMe(); refresh(); }));
    $('[data-acc2]', root)?.addEventListener('click', () => unionAccount(o, 2, (o.accounts || []).find((a) => a.slot === 2), refresh));
    const file = $('[data-logo-file]', root);
    $('[data-logo]', root)?.addEventListener('click', () => file.click());
    file?.addEventListener('change', async () => { const f = file.files[0]; if (!f) return; try { await uploadUnionLogo(o.id, f); await A.reloadMe(); toast('Логотип обновлён'); refresh(); } catch (e) { toast(errMsg(e), 'alert'); } });
  }
  /** Логотип уменьшается в браузере до 512 px (PNG), чтобы страница грузилась быстро. */
  async function uploadUnionLogo(id, file) {
    if (!/^image\/(png|jpeg)$/.test(file.type)) throw new Error('Логотип должен быть в формате PNG или JPG');
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Не удалось открыть изображение')); i.src = URL.createObjectURL(file); });
    const k = Math.min(1, 512 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
    const fd = new FormData(); fd.append('file', new File([blob], 'logo.png', { type: 'image/png' }));
    await API.post(`/union-orgs/${id}/logo`, fd);
  }
  /** Правка профиля профорганизации (Админ-1 своей страницы или вышестоящий уровень). */
  function editUnionOrg(o, done, create) {
    const f = (name, label, val, attrs = '') => `<div class="field"><label>${esc(label)}</label><input class="input" name="${name}" value="${esc(val || '')}" ${attrs}></div>`;
    openModal({ title: create ? 'Новая страница профорганизации' : 'Профиль профсоюзной организации', desc: create ? esc(create.name) : '', wide: true,
      body: `<form class="form-grid" data-f novalidate>
        <div class="field full"><label>Наименование</label><input class="input" name="name" value="${esc(o.name || '')}" required></div>
        <div class="field full"><label>Краткое наименование <span class="subtle">(в меню и приветствии)</span></label><input class="input" name="short_name" value="${esc(o.short_name || '')}"></div>
        <div class="field full"><label>Наименование на казахском <span class="subtle">(на карточке; если пусто — краткое наименование)</span></label><input class="input" name="name_kz" value="${esc(o.name_kz || '')}"></div>
        <div class="field full"><label>Председатель <span class="subtle">(ФИО полностью, ему адресуют ходатайства)</span></label><input class="input" name="head_name" value="${esc(o.head_name || '')}" placeholder="Фамилия Имя Отчество"></div>
        ${f('bin', 'БИН', o.bin ? fmtBin(o.bin) : '', 'inputmode="numeric" placeholder="000 000 000 000"')}${f('kind_label', 'Вид организации', o.kind_label)}
        ${f('city', 'Город', o.city)}${f('street', 'Улица (проспект, переулок)', o.street)}${f('house', 'Дом', o.house)}${f('office', 'Офис', o.office)}
        ${f('phone', 'Телефон', o.phone)}${f('email', 'Электронная почта', o.email, 'type="email"')}
        <div class="field full"><label>Вышестоящая организация</label><input class="input" value="${esc(o.upper_name || '')}" readonly tabindex="-1"><span class="hint">Определяется автоматически по структуре Профсоюза.</span></div>
        ${o.level === 'central' ? '' : `<div class="field"><label>В отраслевом Профсоюзе с</label><input class="input" type="date" name="member_since" value="${esc(o.member_since || '')}"></div>`}
      </form>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>Сохранить</button>`,
      onMount: (m, close) => $('[data-save]', m).addEventListener('click', async () => {
        const form = $('[data-f]', m); const b = Object.fromEntries(new FormData(form)); b.bin = (b.bin || '').replace(/\s/g, '');
        try { if (create) await API.post('/union-orgs', { ...b, territory_id: create.id }); else await API.patch(`/union-orgs/${o.id}`, b); close(); toast('Сохранено'); done && done(); } catch (e) { showErrors(form, e); }
      }) });
  }
  /** Вход Админ-1 / Админ-2 для страницы профорганизации: логин (email), телефон и пароль. Пароль вводит сам администратор. */
  function unionAccount(o, slot, acc, done) {
    openModal({ title: `${slot === 1 ? 'Админ-1' : 'Админ-2'} — ${o.short_name || o.name}`, desc: slot === 1 ? 'Управление страницей и Профкомами' : 'Только просмотр (для аппарата)',
      body: `<form class="form-grid" data-f novalidate>
        <div class="field"><label>Логин (электронная почта)</label><input class="input" type="email" name="email" value="${esc(acc ? acc.email : '')}" autocomplete="off"></div>
        <div class="field"><label>Телефон</label><input class="input" name="phone" value="${esc(acc ? acc.phone : '')}" placeholder="+7 7XX XXX XX XX"></div>
        <div class="field full"><label>${acc ? 'Новый пароль <span class="subtle">(оставьте пустым, чтобы не менять)</span>' : 'Пароль'}</label><input class="input" type="password" name="password" autocomplete="new-password"><span class="hint">${esc(A.PW_RULE)}</span></div>
      </form>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>Сохранить</button>`,
      onMount: (m, close) => $('[data-save]', m).addEventListener('click', async () => {
        const form = $('[data-f]', m); const b = Object.fromEntries(new FormData(form));
        try { await API.post(`/union-orgs/${o.id}/accounts`, { slot, ...b }); close(); toast('Вход сохранён'); done && done(); } catch (e) { showErrors(form, e); }
      }) });
  }
  A.ui.editUnionOrg = editUnionOrg; A.ui.unionAccount = unionAccount;
  function editProfile(p) {
    openModal({ title: 'Изменить данные', desc: 'Изменения сохраняются на сервере', wide: true,
      body: `<form class="form-grid" data-f novalidate>
        <div class="field"><label>Электронная почта</label><input class="input" type="email" name="email" value="${esc(p.email)}"></div>
        <div class="field"><label>Телефон</label><input class="input" name="phone" value="${esc(p.phone)}"></div>
        <div class="field"><label>Отчество</label><input class="input" name="middle_name" value="${esc(p.middle_name || '')}"></div>
        ${registryFields()}
        <div class="field full"><label>Вышестоящая организация</label><input class="input" value="${esc(upperOf(me()))}" readonly tabindex="-1"><span class="hint">Определяется автоматически по структуре Профсоюза.</span></div>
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
  // поправки 18.12/21.12: рубрики по алфавиту, общие для объявлений и мероприятий
  const CONTENT_TAGS = ['Документы', 'Заседание коллегиального органа', 'Обучение', 'Общее', 'Поздравления', 'Собрания', 'Социальная поддержка', 'Спорт'];
  pages.announcements = {
    title: 'Объявления',
    load: () => API.get('/announcements', annState.archive ? { archive: 1 } : {}),
    render(ctx, d) {
      const tags = ['Все', ...new Set(d.items.map((a) => a.tag))]; const q = annState.q.toLowerCase();
      const list = d.items.filter((a) => (annState.tag === 'Все' || a.tag === annState.tag) && (!q || (a.title + ' ' + a.body).toLowerCase().includes(q)));
      return `${head('Объявления', me().union_org ? (me().union_org.level === 'central' ? 'Объявления ЦК для членских организаций' : 'Ваши объявления и объявления ЦК') : can('members.manage') ? 'Объявления Профкома и Горкома' : 'Объявления вашего Профкома', d.can_create ? `<button class="btn btn-primary" data-new>${icon('plus')}Новое объявление</button>` : '')}
      <div class="segmented" style="margin-bottom:16px"><button class="${annState.archive ? '' : 'active'}" data-arch="">Текущие</button><button class="${annState.archive ? 'active' : ''}" data-arch="1">Архив <span class="cnt">${d.archive_count || 0}</span></button></div>
      ${annState.archive ? '<p class="hint" style="margin-bottom:14px">Прошедшие объявления хранятся здесь один год, затем удаляются.</p>' : ''}
      <div class="row-between wrap" style="margin-bottom:16px"><div class="chips">${tags.map((t) => `<button class="chip ${annState.tag === t ? 'active' : ''}" data-tag="${esc(t)}">${esc(t)}</button>`).join('')}</div><div class="input-icon" style="width:260px;max-width:100%">${icon('search')}<input class="input" data-q placeholder="Поиск по объявлениям" value="${esc(annState.q)}"></div></div>
      <div class="stack">${list.map((a) => `<article class="card ann ${a.pinned ? 'pinned' : ''}">
        <div class="row-between"><div class="row wrap" style="gap:8px">${a.pinned ? `<span class="pin">${icon('pin', 'i-sm')}Закреплено</span>` : ''}<span class="tag">${esc(a.tag)}</span><span class="tag tag-scope">${esc(a.scope_name)}</span>${a.event_date ? `<span class="tag tag-date" title="Дата проведения; после неё объявление уходит в архив">${icon('calendar', 'i-sm')}Дата проведения: ${dateRu(a.event_date)}</span>` : ''}<span class="subtle" style="font-size:12.5px">опубликовано ${fmtDate(dt(a.created_at))}</span></div>${a.can_edit ? `<button class="icon-btn" data-menu="${a.id}" aria-label="Действия">${icon('more')}</button>` : ''}</div>
        <h3>${esc(a.title)}</h3><p class="body">${esc(a.body)}</p><div class="subtle" style="font-size:12.5px">${esc(a.author)}</div></article>`).join('') || `<div class="card">${d.items.length ? empty('megaphone', 'Ничего не найдено', 'Измените фильтр или поисковый запрос') : annState.archive ? empty('megaphone', 'Архив пуст', 'Объявления попадают сюда на следующий день после даты проведения') : empty('megaphone', 'Объявлений нет', 'Новые объявления появятся здесь')}</div>`}</div>`;
    },
    mount(root, ctx, d) {
      $$('[data-arch]', root).forEach((b) => b.addEventListener('click', () => { annState.archive = !!b.dataset.arch; annState.tag = 'Все'; refresh(); }));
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
    u.roles.forEach((r) => { if (r.code === 'member' || r.code === 'city_accountant') return; if (r.scope_type === 'organization') opts.push(['organization', r.scope_id, r.scope_name]); if (r.scope_type === 'territory') opts.push(['territory', r.scope_id, r.scope_name]); if (r.scope_type === 'global') opts.push(['global', '', 'Вся республика']); });
    return opts;
  }
  const scopeSelect = () => { const o = scopeOptions(); return o.length > 1 ? `<div class="field"><label>Кому адресовано</label><select class="select" name="scope">${o.map(([t, id, n]) => `<option value="${t}:${id}">${esc(n)}</option>`).join('')}</select></div>` : (o[0] ? `<input type="hidden" name="scope" value="${o[0][0]}:${o[0][1]}">` : ''); };
  const scopeBody = (v) => { const [scope_type, scope_id] = String(v || 'organization:').split(':'); return { scope_type, scope_id: scope_id || null }; };
  function editAnnouncement(a) {
    // поправки 18.12: рубрики по алфавиту, «Оздоровление» убрано
    const tags = CONTENT_TAGS;
    openModal({ title: a ? 'Редактировать объявление' : 'Новое объявление', desc: a ? '' : 'Члены профсоюза получат уведомление', wide: true,
      body: `<form class="stack" data-f novalidate><div class="field"><label>Заголовок</label><input class="input" name="title" value="${esc(a?.title || '')}"></div>
        <div class="field"><label>Текст</label><textarea class="textarea" name="body" style="min-height:140px">${esc(a?.body || '')}</textarea></div>
        <div class="form-grid"><div class="field"><label>Рубрика</label><select class="select" name="tag">${tags.map((t) => `<option ${a?.tag === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div class="field"><label>Дата проведения <span class="subtle">(необязательно)</span></label><input class="input" type="date" name="event_date" value="${esc(a?.event_date || '')}"><span class="hint">После этой даты объявление само уйдёт в архив и будет храниться там год.</span></div>${a ? '' : scopeSelect()}
        <label class="check"><input type="checkbox" name="pinned" ${a?.pinned ? 'checked' : ''}> Закрепить вверху</label></div></form>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>${a ? 'Сохранить' : 'Опубликовать'}</button>`,
      onMount: (m, close) => $('[data-save]', m).addEventListener('click', async () => {
        const form = $('[data-f]', m); const f = Object.fromEntries(new FormData(form));
        const body = { title: f.title, body: f.body, tag: f.tag, pinned: !!f.pinned, event_date: f.event_date || null, ...(a ? {} : scopeBody(f.scope)) };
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
      <div class="segmented" style="margin-bottom:18px"><button class="${evState.tab === 'upcoming' ? 'active' : ''}" data-tab="upcoming">Предстоящие <span class="cnt">${up.length}</span></button><button class="${evState.tab === 'past' ? 'active' : ''}" data-tab="past">Архив <span class="cnt">${past.length}</span></button></div>
      ${evState.tab === 'past' ? '<p class="hint" style="margin-bottom:14px">Прошедшие мероприятия хранятся здесь один год, затем удаляются.</p>' : ''}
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
    // поправки 21.12: категории мероприятий — те же, что рубрики объявлений
    const cats = CONTENT_TAGS;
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
      // поправки 18.12: предложения идут на уровень выше — ЧП → Профком, Профком → Горком, Горком → ЦК, ЦК → ФПРК
      const member = (d.write_type || 'organization') === 'organization';
      const to = d.write_to || 'Профком';
      const toDat = { 'Профком': 'Профком', 'Горком': 'Горком', 'ЦК': 'ЦК', 'ФПРК': 'ФПРК' }[to] || to;
      const canWrite = d.can_write !== false;   // Админ-2 только смотрит (поправки 21.12)
      const tab = ['write', 'sent'].includes(prState.tab) && (prState.tab !== 'sent' || !member) && (prState.tab !== 'write' || canWrite) ? prState.tab : 'list';
      const by = (a, b) => dt(b.created_at) - dt(a.created_at);
      const list = d.items.slice().sort(by); const sent = (d.sent || []).slice().sort(by);
      const active = member ? me().member_status === 'active' : true;
      const incomingLabel = member ? 'Предложения коллектива' : 'Поступившие предложения';
      const tabs = `<div class="segmented pr-tabs" role="tablist"><button role="tab" class="${tab === 'list' ? 'active' : ''}" data-tab="list">${icon('inbox', 'i-sm')}${incomingLabel}<span class="cnt">${list.length}</span></button>${member ? '' : `<button role="tab" class="${tab === 'sent' ? 'active' : ''}" data-tab="sent">${icon('send', 'i-sm')}Отправленные в ${esc(toDat)}<span class="cnt">${sent.length}</span></button>`}${canWrite ? `<button role="tab" class="${tab === 'write' ? 'active' : ''}" data-tab="write">${icon('edit', 'i-sm')}Написать предложение</button>` : ''}</div>`;
      const replyWho = (p) => ({ organization: 'Профком', territory: 'Горком', global: 'ЦК', fprk: 'ФПРК' }[p.to_type] || 'Профком');
      const card = (p, mode) => {
        const voteable = (p.to_type || 'organization') === 'organization';
        const who = mode === 'sent' ? `${p.mine ? 'Вы' : esc(p.author || '')} → ${esc(replyWho(p))}` : p.anon ? 'Анонимно' : esc(p.from_org || p.author || '');
        return `<article class="card card-pad row" style="align-items:flex-start;gap:16px">${voteable ? `<button class="vote ${p.voted ? 'voted' : ''}" data-vote="${p.id}" ${active && member ? '' : 'disabled'} title="Поддержать">${icon('arrow-up', 'i-sm')}<span>${p.votes}</span></button>` : `<span class="ico-box">${icon(mode === 'sent' ? 'send' : 'lightbulb')}</span>`}
          <div style="flex:1;min-width:0"><div class="row-between wrap" style="gap:8px"><span class="subtle" style="font-size:12.5px">${who} · ${relTime(dt(p.created_at))}</span><span class="row" style="gap:6px">${statusBadge(p.status === 'done' ? 'approved' : p.status === 'review' ? 'review' : 'new', { approved: 'Реализовано', review: 'Рассматривается', new: 'Новое' })}${mode !== 'sent' && p.can_reply ? `<button class="btn btn-sm btn-ghost" data-reply="${p.id}">${icon('message', 'i-sm')}Ответить</button>` : ''}</span></div>
          <p style="margin-top:8px">${esc(p.text)}</p>${p.reply ? `<div class="reply"><b>${esc(replyWho(p))}:</b> ${esc(p.reply)}</div>` : ''}</div></article>`;
      };
      const emptyList = member ? empty('lightbulb', 'Предложений пока нет', active ? 'Будьте первым — откройте вкладку «Написать предложение»' : '')
        : empty('inbox', 'Поступивших предложений нет', 'Здесь появятся предложения от организаций уровнем ниже.');
      const listHTML = list.map((p) => card(p, 'in')).join('') || `<div class="card">${emptyList}</div>`;
      const sentHTML = sent.map((p) => card(p, 'sent')).join('') || `<div class="card">${empty('send', 'Вы ещё ничего не отправляли', `Предложения уходят в ${toDat}.`)}</div>`;
      const writeHTML = active ? `<div class="card card-pad stack pr-composer" style="gap:14px"><div><h3 style="font-size:15px">Новое предложение</h3><p class="subtle" style="font-size:12.5px;margin-top:2px">Предложение получит ${esc(toDat)}</p></div>
        <textarea class="textarea" data-text maxlength="3000" placeholder="Опишите предложение…" style="min-height:160px"></textarea>
        <div class="row-between">${member ? `<label class="row" style="gap:8px;font-size:13px;cursor:pointer"><span class="switch"><input type="checkbox" data-anon><span></span></span>Анонимно</label>` : '<span></span>'}<span class="subtle num" style="font-size:12px" data-count>${wordsLeftText(0, PROPOSAL_WORDS)}</span></div>
        <div class="row" style="justify-content:flex-end"><button class="btn btn-primary" data-send>${icon('send')}Отправить в ${esc(toDat)}</button></div>${member ? '<p class="hint">При анонимной отправке автор не виден никому, включая Профком.</p>' : ''}</div>`
        : `<div class="card">${empty('lock', 'Писать предложения могут действующие члены Профсоюза', '')}</div>`;
      return `${head('Предложения', member ? 'Идеи по улучшению работы коллектива и Профкома.' : `Предложения организаций уровнем ниже и ваши предложения в ${esc(toDat)}.`)}
      <div class="stack">${tabs}${tab === 'list' ? `<div class="stack pr-list">${listHTML}</div>` : tab === 'sent' ? `<div class="stack pr-list">${sentHTML}</div>` : writeHTML}</div>`;
    },
    mount(root, ctx, d) {
      if (ctx.query.compose) setHashSilently('#/proposals');
      $$('[data-tab]', root).forEach((b) => b.addEventListener('click', () => { prState.tab = b.dataset.tab; refresh(); }));
      $$('[data-vote]', root).forEach((b) => b.addEventListener('click', async () => { try { await API.post(`/proposals/${b.dataset.vote}/vote`, {}); refresh(); } catch (e) { toast(errMsg(e), 'alert'); } }));
      $$('[data-reply]', root).forEach((b) => b.addEventListener('click', () => replyProposal(d.items.find((x) => x.id === +b.dataset.reply))));
      const ta = $('[data-text]', root);
      if (ta) {
        ta.addEventListener('input', () => wordCounter(ta, $('[data-count]', root), PROPOSAL_WORDS));
        $('[data-send]', root).addEventListener('click', async () => { if (!ta.value.trim()) { ta.focus(); return; } if (countWords(ta.value) > PROPOSAL_WORDS) { toast(`Предложение — не более ${PROPOSAL_WORDS} слов`, 'alert'); return; } try { const r = await API.post('/proposals', { text: ta.value, anon: !!$('[data-anon]', root)?.checked }); prState.tab = (d.write_type || 'organization') === 'organization' ? 'list' : 'sent'; toast(`Спасибо! Предложение отправлено${r.to ? ' в ' + r.to : ''}`); refresh(); } catch (e) { toast(errMsg(e), 'alert'); } });
        setTimeout(() => ta.focus(), 80);
      }
    },
  };
  function replyProposal(p) {
    openModal({ title: 'Ответ на предложение', desc: p.text.length > 120 ? p.text.slice(0, 120) + '…' : p.text,
      body: `<div class="field"><label>Статус</label><select class="select" name="status">${Object.entries(PR_STATUS).map(([k, v]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div><div class="field"><label>Ответ</label><textarea class="textarea" name="reply">${esc(p.reply || '')}</textarea></div>`,
      foot: `<button class="btn" data-close>Отмена</button><button class="btn btn-primary" data-save>Сохранить</button>`,
      onMount: (m, close) => $('[data-save]', m).addEventListener('click', async () => { try { await API.post(`/proposals/${p.id}/reply`, { status: $('[name=status]', m).value, reply: $('[name=reply]', m).value }); close(); toast('Ответ опубликован'); refresh(); } catch (e) { toast(errMsg(e), 'alert'); } }) });
  }

  /* ================================================================
     Заявки
     ================================================================ */
  /** Вкладки «Заявок»: заявки членов, награждение, финансовые документы (30.12). mine — есть ли у пользователя свои заявки. */
  function reqTabs(active) {
    const u = me(); if (!can('requests.review') && !can('requests.final') && !can('requests.view')) return '';
    const mine = !u.union_org && !u.is_super; const tab = (k, l, href) => `<a class="${active === k ? 'active' : ''}" href="${href}">${l}</a>`;
    return `<div class="segmented req-tabs">${mine ? tab('mine', 'Мои', '#/requests?scope=mine') : ''}${tab('org', mine ? 'На рассмотрение' : 'Заявки членов', '#/requests?scope=org')}${tab('award', 'Награждение', '#/submissions?group=award')}${tab('finance', 'Финансовые документы', '#/submissions?group=finance')}${tab('stats', 'Статистика', '#/submissions?group=stats')}</div>`;
  }
  A.ui.reqTabs = reqTabs;
  const rqState = { scope: 'mine', status: 'all', q: '', year: new Date().getFullYear(), org: '', type: '' };
  pages.requests = {
    title: () => can('requests.review') || can('requests.view') ? 'Заявки' : 'Мои заявки',
    async load(ctx) {
      const staff = can('requests.review') || can('requests.final') || can('requests.view');
      // администратор (ППО, Горком) по умолчанию видит заявки на рассмотрение, а не свои
      if (rqState.uid !== me().id) { rqState.uid = me().id; rqState.scope = staff ? 'org' : 'mine'; }
      if (ctx.query.scope) rqState.scope = ctx.query.scope;
      if (ctx.query.scope) { rqState.org = ctx.query.organization_id || ''; rqState.type = ctx.query.type || ''; }
      if (!staff) rqState.scope = 'mine';
      if (me().union_org || me().is_super) rqState.scope = 'org';   // у Горкома нет «своих» заявок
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
      ${reqTabs(org ? 'org' : 'mine')}
      <div class="card"><div class="toolbar"><div class="segmented">${[['all', 'Все'], ['open', 'В работе'], ...(org && (can('requests.final') || can('requests.view')) ? [['city', 'В Горкоме']] : []), ['done', 'Одобрены'], ['rejected', 'Отказано']].map(([k, l]) => `<button class="${rqState.status === k ? 'active' : ''}" data-status="${k}">${l}</button>`).join('')}</div><span style="flex:1"></span>${org ? `<div class="input-icon">${icon('search')}<input class="input" data-q placeholder="ФИО или номер" value="${esc(rqState.q)}"></div>` : ''}${org ? `<button class="btn btn-sm" data-export>${icon('download', 'i-sm')}PDF</button>` : ''}</div>
        ${org ? `<div class="toolbar" style="border-top:0;padding-top:0"><div class="segmented year-tabs">${years.map((y) => `<button class="${+rqState.year === y ? 'active' : ''}" data-year="${y}">${y}</button>`).join('')}<button class="${!rqState.year ? 'active' : ''}" data-year="">Все годы</button></div>${rqState.org || rqState.type ? `<span class="tag">${rqState.type === 'aid' ? 'Матпомощь · ' : ''}${rqState.org ? 'одна ППО' : ''}<button class="icon-btn" data-clear-org aria-label="Сбросить" style="width:22px;height:22px;margin-left:4px">${icon('x', 'i-sm')}</button></span>` : ''}</div>` : ''}
        ${byYear ? Object.keys(byYear).sort().reverse().map((y) => `<div class="list-year">${y} <span class="subtle">· ${byYear[y].length}</span></div><div class="list">${byYear[y].map(row).join('')}</div>`).join('') || `<div class="list">${empty('inbox', 'Здесь пусто', 'Заявок с таким статусом нет')}</div>`
          : `<div class="list">${list.map(row).join('') || empty('inbox', 'Здесь пусто', org && rqState.year ? `За ${rqState.year} год заявок с таким статусом нет` : 'Заявок с таким статусом нет')}</div>`}</div>`;
    },
    mount(root, ctx, d) {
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
    if (A.docs.isPpo()) types.push(['award', 'award', 'Ходатайство о награждении', 'Грамота или Благодарственное письмо: выберите человека и основание, документ уйдёт в Горком']);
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
      if (['dues', 'join', 'award'].includes(b.dataset.type)) { A.docs.open(b.dataset.type); return; }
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
