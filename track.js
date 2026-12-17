/*
 * ZALUVO — contador de visitas ANÓNIMO (v3.11). Sin cookies y sin guardar la IP.
 * Cada visita junta: tiempo en la página (solo con la pestaña a la vista), tiempo por colección (con la tienda a la vista),
 * modelos que abrió, cuántos lentes agregó al carrito, si abrió el checkout y si hizo el pedido.
 * Se manda a /api/track al irse (o al cambiar de pestaña). La ciudad la pone el servidor (Netlify), no el navegador.
 * Persona = número al azar guardado en este navegador (zlv_vid). Visita nueva si estuvo más de 30 min sin volver.
 * No contar este dispositivo (Pablo / Matías): abrir una vez https://zaluvo.com.ar/?nocontar=1  (deshacer: ?contar=1)
 * app.js avisa con ZT.col(id) / ZT.mod(codigo) / ZT.cart(n) / ZT.co() / ZT.ped(id).
 */
(function () {
  'use strict';
  var noop = function () {};
  var api = { col: noop, mod: noop, cart: noop, co: noop, ped: noop };
  window.ZT = api;

  var ls = { get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
             set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
             del: function (k) { try { localStorage.removeItem(k); } catch (e) {} } };
  function rid(n) {
    var a = new Uint8Array(n), s = '';
    try { crypto.getRandomValues(a); } catch (e) { for (var i = 0; i < n; i++) a[i] = Math.random() * 256; }
    for (var j = 0; j < n; j++) s += (a[j] % 36).toString(36);
    return s;
  }
  function toast(t) {
    var d = document.createElement('div');
    d.textContent = t;
    d.setAttribute('style', 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:99999;background:#07090f;color:#f3f1ec;padding:12px 18px;border-radius:999px;font:600 14px/1.3 Montserrat,system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.35)');
    document.body.appendChild(d); setTimeout(function () { d.remove(); }, 4000);
  }

  // ?nocontar=1 / ?contar=1
  var q = location.search;
  if (/[?&]nocontar=1\b/.test(q)) { ls.set('zlv_nocount', '1'); document.addEventListener('DOMContentLoaded', function () { toast('Listo: las visitas de este dispositivo no se cuentan.'); }); }
  if (/[?&]contar=1\b/.test(q)) { ls.del('zlv_nocount'); document.addEventListener('DOMContentLoaded', function () { toast('Listo: este dispositivo se vuelve a contar.'); }); }
  if (ls.get('zlv_nocount') === '1') return;
  if (location.protocol === 'file:' || navigator.webdriver) return; // prueba local con doble clic o robots
  if (/bot|crawl|spider|headless|lighthouse|preview|facebookexternalhit|whatsapp/i.test(navigator.userAgent || '')) return;

  var vid = ls.get('zlv_vid');
  if (!vid || !/^[a-z0-9]{10}$/.test(vid)) { vid = rid(10); ls.set('zlv_vid', vid); }

  function origen() {
    var u = new URLSearchParams(location.search), s = (u.get('utm_source') || '').toLowerCase();
    var r = ''; try { r = document.referrer ? new URL(document.referrer).hostname.toLowerCase() : ''; } catch (e) {}
    if (r === location.hostname) r = '';
    var t = s || r;
    if (/instagram|^ig$/.test(t)) return 'Instagram';
    if (/facebook|fb\.|^fb$|messenger/.test(t)) return 'Facebook';
    if (/whatsapp|wa\.me|^wa$/.test(t)) return 'WhatsApp';
    if (/google/.test(t)) return 'Google';
    if (/tiktok/.test(t)) return 'TikTok';
    if (!t) return 'Directo';
    return t.replace(/^www\./, '').slice(0, 40);
  }
  var V;
  function nueva() {
    V = { k: rid(12), v: vid, t: Date.now(), o: origen(), d: (matchMedia('(pointer:coarse)').matches || innerWidth < 760) ? 'm' : 'pc',
          ms: 0, cols: {}, mods: [], car: 0, co: 0, pe: '' , sent: 0 };
  }
  nueva();

  var visible = document.visibilityState !== 'hidden', storeVis = false, cur = null, last = Date.now(), hiddenAt = 0;
  function tick() { // suma el tiempo desde la última marca
    var now = Date.now(), dt = Math.min(now - last, 60000); last = now;
    if (!visible || dt <= 0) return;
    V.ms += dt;
    if (cur && storeVis) V.cols[cur] = (V.cols[cur] || 0) + dt;
  }
  setInterval(tick, 5000);

  function payload() {
    var cols = {};
    Object.keys(V.cols).forEach(function (k) { var s = Math.round(V.cols[k] / 1000); if (s > 0) cols[k] = s; });
    return JSON.stringify({ k: V.k, v: V.v, t: V.t, o: V.o, d: V.d, s: Math.round(V.ms / 1000), cols: cols, mods: V.mods.slice(0, 30), car: V.car, co: V.co, pe: V.pe });
  }
  function send() {
    tick();
    if (V.ms < 2000 && !V.car) return; // menos de 2 segundos: rebote, no se cuenta
    if (V.sent >= 8) return;
    V.sent++;
    var body = payload();
    try {
      if (navigator.sendBeacon && navigator.sendBeacon('/api/track', new Blob([body], { type: 'text/plain' }))) return;
    } catch (e) {}
    try { fetch('/api/track', { method: 'POST', body: body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }); } catch (e) {}
  }
  document.addEventListener('visibilitychange', function () {
    tick();
    if (document.visibilityState === 'hidden') { visible = false; hiddenAt = Date.now(); send(); }
    else {
      visible = true; last = Date.now();
      if (hiddenAt && Date.now() - hiddenAt > 30 * 60000) nueva(); // volvió después de 30 min: visita nueva
    }
  });
  window.addEventListener('pagehide', function () { if (visible) { send(); } });

  document.addEventListener('DOMContentLoaded', function () {
    var t = document.getElementById('tienda');
    if (t && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { tick(); storeVis = es[0].isIntersecting; }, { threshold: 0.35 }).observe(t);
    } else storeVis = true;
  });

  api.col = function (id) { tick(); cur = id ? String(id).slice(0, 30) : null; };
  api.mod = function (code) { code = String(code || '').slice(0, 40); if (code && V.mods.indexOf(code) < 0) V.mods.push(code); };
  api.cart = function (n) { V.car += Math.max(0, Math.min(99, Number(n) || 0)); };
  api.co = function () { V.co = 1; };
  api.ped = function (id) { V.pe = String(id || '').slice(0, 30); send(); }; // pedido hecho: se manda en el momento
})();
