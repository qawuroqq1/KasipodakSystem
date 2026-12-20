/* ==========================================================================
   KasipodakSystem — клиент API.
   Все данные приходят с сервера (PHP + MySQL). Токен сессии хранится в
   sessionStorage (вкладка) с копией в localStorage, чтобы не входить заново.
   Если apiBase не задан, запросы обрабатывает встроенный демо-сервер.
   ========================================================================== */
(function () {
  'use strict';
  const TOKEN_KEY = 'ks.token';
  const base = (window.KS_CONFIG && window.KS_CONFIG.apiBase || '').replace(/\/$/, '');
  const demo = !base;

  class ApiError extends Error {
    constructor(status, message, fields) { super(message); this.status = status; this.fields = fields || null; }
  }

  const token = {
    get() { try { return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY); } catch (e) { return null; } },
    set(t) { try { if (t) { sessionStorage.setItem(TOKEN_KEY, t); localStorage.setItem(TOKEN_KEY, t); } else { sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY); } } catch (e) {} },
  };

  async function request(method, path, body) {
    const t = token.get();
    if (demo) {
      // в демо тот же контракт API, но обработка — в браузере
      await new Promise((r) => setTimeout(r, 60));
      const res = await window.KSDemo.handle(method, path, body, t);
      if (res.status === 401) token.set(null);
      if (res.status >= 400) throw new ApiError(res.status, res.data.error || 'Ошибка', res.data.fields);
      return res.data;
    }
    const headers = {};
    if (t) headers.Authorization = 'Bearer ' + t;
    let payload;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    let resp;
    try { resp = await fetch(base + path, { method, headers, body: payload, credentials: 'omit' }); }
    catch (e) { throw new ApiError(0, 'Сервер недоступен. Проверьте подключение к интернету.'); }
    if (resp.status === 401) token.set(null);
    const ctype = resp.headers.get('Content-Type') || '';
    if (!ctype.includes('json')) {
      if (!resp.ok) throw new ApiError(resp.status, 'Ошибка сервера (' + resp.status + ')');
      return resp.blob();
    }
    const data = await resp.json();
    if (!resp.ok) throw new ApiError(resp.status, data.error || 'Ошибка', data.fields);
    return data;
  }

  /** Файлы (PDF, вложения) — загружаются с токеном и открываются как blob-ссылка. */
  async function blobUrl(path) {
    if (demo) {
      const res = await window.KSDemo.file(path, token.get());
      if (!res) throw new ApiError(404, 'Файл недоступен в демо-режиме после перезагрузки страницы');
      return res;
    }
    const b = await request('GET', path);
    return URL.createObjectURL(b);
  }

  const qs = (o) => { const p = Object.entries(o || {}).filter(([, v]) => v !== undefined && v !== null && v !== ''); return p.length ? '?' + p.map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&') : ''; };

  window.API = {
    demo, base, token, ApiError, qs, blobUrl,
    get: (p, q) => request('GET', p + qs(q)),
    post: (p, b) => request('POST', p, b === undefined ? {} : b),
    patch: (p, b) => request('PATCH', p, b),
    del: (p, b) => request('DELETE', p, b),
  };
})();
