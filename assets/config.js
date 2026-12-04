/*
 * KasipodakSystem — настройки фронтенда.
 *
 * apiBase — адрес API на сервере, например 'https://cabinet.bilimkasipodaq.kz/api'
 *           или '/api', если фронтенд и API лежат на одном домене.
 * Пустая строка — ДЕМО-РЕЖИМ: данные живут только в этом браузере и не сохраняются на сервере.
 * Демо-режим нужен для показа на GitHub Pages, пока сервер не подключён.
 *
 * unionLogo — путь к официальному логотипу РК Профсоюза для электронного профбилета (PNG/SVG).
 *             Пусто — на билете только логотип Kasipodak.
 */
window.KS_CONFIG = {
  apiBase: '',
  unionLogo: 'assets/img/rk-union-logo.png',
};
