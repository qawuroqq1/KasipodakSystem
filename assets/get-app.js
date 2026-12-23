// QR-код ведёт сюда: открываем магазин своего телефона, на Huawei без Google Play и на компьютере остаётся выбор
(function () {
  var ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua), android = /Android/.test(ua), own = ios ? 'ios' : android ? 'android' : '';
  if (!own) return;
  document.querySelector('[data-store="' + (ios ? 'android' : 'ios') + '"]').remove();
  if (/HuaweiBrowser|HMSCore/i.test(ua)) return;
  // страница остаётся в истории: из магазина можно вернуться и прочитать, что делать дальше
  try { if (sessionStorage.getItem('ks.app')) return; sessionStorage.setItem('ks.app', '1'); } catch (e) { return; }
  location.assign(document.querySelector('[data-store="' + own + '"]').href);
})();
