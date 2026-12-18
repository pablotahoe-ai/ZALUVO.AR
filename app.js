/*
 * ZALUVO — experiencia de tienda (escritorio primero)
 * Hero · 01 Promos · 02 Tienda (hall de puertas → pasillo 3D en primera persona) · 03 Carrito/Checkout · 04 Mayorista · 05 Contacto
 *
 * Seguridad en el navegador:
 *  - Nunca se inserta HTML con datos de usuario (todo por textContent / createElement).
 *  - El precio que se ve es solo informativo: el servidor recalcula todo con catalog.js.
 *  - Sin cuentas ni contraseñas. Los datos del comprador quedan solo en SU navegador (localStorage)
 *    si marca "recordar mis datos".
 */
(function () {
  'use strict';

  var Z = window.ZALUVO;
  Z.applyStock({}); // STOCK: arranca todo fuera de stock hasta que el CRM informe (ver stockReady)
  // STOCK CRM: pide el stock disponible que publica el CRM (/api/stock). Si falla, queda todo "sin stock".
  // PRUEBA LOCAL (archivo abierto con doble clic): no existe /api/stock, así que se lee directo el documento público del CRM
  // (el mismo que lee el servidor en netlify/functions/stock.js). 1 lectura por apertura. Online no se usa.
  var HOLD_HOURS = 2; // horas que el CRM reserva el stock de un pedido nuevo
  function fetchStock(fresh) {
    if (!window.fetch) return Promise.reject();
    if (location.protocol !== 'file:') return fetch('/api/stock' + (fresh ? '?t=' + Date.now() : ''), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; });
    // En local el exhibidor 3D no puede leer fotos sueltas del disco: se cargan las miniaturas embebidas (assets/img-data-crm.js).
    var thumbs = new Promise(function (res) {
      var sc = document.createElement('script'); sc.src = 'assets/img-data-crm.js'; sc.onload = sc.onerror = function () { res(); };
      document.head.appendChild(sc);
    });
    return thumbs.then(function () { return fetch('https://firestore.googleapis.com/v1/projects/zaluvo/databases/(default)/documents/stock_publico/estado'); }).then(function (r) { return r.ok ? r.json() : null; }).then(function (doc) {
      if (!doc) return null;
      function fields(v) { return (v && v.mapValue && v.mapValue.fields) || {}; }
      function num(v) { v = v || {}; var n = Number(v.integerValue != null ? v.integerValue : v.doubleValue); return isFinite(n) && n > 0 ? Math.floor(n) : 0; }
      function str(v) { return String((v && v.stringValue) || '').slice(0, 60); }
      var f = doc.fields || {}, m = fields(f.m), p = fields(f.p), stock = {}, products = {};
      Object.keys(m).forEach(function (k) { stock[k] = num(m[k]); });
      Object.keys(p).forEach(function (k) { var x = fields(p[k]); products[k] = { n: str(x.n), c: str(x.c) }; if (x.f) products[k].f = str(x.f); });
      function dec(v) { // valor de Firestore → JSON
        if (!v || typeof v !== 'object') return null;
        if ('integerValue' in v) return Number(v.integerValue);
        if ('doubleValue' in v) return Number(v.doubleValue);
        if ('stringValue' in v) return String(v.stringValue);
        if ('booleanValue' in v) return !!v.booleanValue;
        if ('arrayValue' in v) return ((v.arrayValue && v.arrayValue.values) || []).map(dec);
        if ('mapValue' in v) { var o = {}, mf = (v.mapValue && v.mapValue.fields) || {}; Object.keys(mf).forEach(function (k) { o[k] = dec(mf[k]); }); return o; }
        return null;
      }
      return { ok: true, stock: stock, products: products, web: dec(f.w), ts: Date.now() };
    });
  }
  function applyCrm(j) {
    if (!(j && j.ok)) return;
    Z.loadCrm(j); // modelos, stock, precios y envíos del CRM (si el CRM todavía no publicó modelos, queda el catálogo de respaldo en gris)
    try { if (j.web && Z.CATALOG.priced) localStorage.setItem('zlv_web', JSON.stringify(j.web)); } catch (e) {} // últimos precios del CRM, para la próxima visita
    refreshP();
    cart = sanitize(store.get(K.cart, [])); // el carrito guardado se revisa contra los modelos y el stock reales
    try { renderCart(); } catch (e) {}
    try { document.dispatchEvent(new Event('zaluvo-stock')); } catch (e) {}
  }
  var stockReady = fetchStock().then(applyCrm).catch(function () {});
  function refreshStock() { fetchStock(true).then(applyCrm).catch(function () {}); } // después de un pedido: stock con la reserva ya descontada
  var C = Z.CATALOG;
  var IMG = window.ZALUVO_IMG || {};
  // En la tienda cada COLECCIÓN es una puerta / un pasillo.
  // ALLC: todas las colecciones. CATS: las que tienen puerta (las que tienen parent viven dentro de la puerta de su parent).
  var ALLC = C.collections || [];
  var CATS = ALLC.filter(function (c) { return !c.parent && !c.nodoor; });
  // P: lo que se EXHIBE (un lente por modelo: el representante). Los demás colores se eligen dentro del producto.
  function shownP() { return C.products.filter(function (p) { return p.rep !== false && ALLC.some(function (c) { return c.id === p.collection; }); }); }
  var P = shownP();
  function refreshP() { P = shownP(); }
  function groupsOf(id) { return ALLC.filter(function (c) { return c.id === id || c.parent === id; }); }
  function byGroup(gid) { return P.filter(function (p) { return p.collection === gid; }); }
  var IS_FILE = location.protocol === 'file:';
  var IS_LOCALHOST = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var BRAND = {}; // imágenes de marca (data URI) para dibujar en el 3D
  var PIMG = {}; // fotos de producto (Image) para dibujar pósters y puertas

  /* ================= utilidades ================= */
  function $(s, r) { return (r || document).querySelector(s); }
  function byCat(id) { var ids = groupsOf(id).map(function (c) { return c.id; }); return P.filter(function (p) { return ids.indexOf(p.collection) >= 0; }); }
  function catOf(id) { return ALLC.filter(function (x) { return x.id === id; })[0] || null; }
  function catName(id) { var c = catOf(id); return c ? c.name : ''; }
  function img(p) { return p.image; }
  function tex(path) { return IMG[path] || path; }
  function fmt(n) { return '$ ' + Math.round(Number(n) || 0).toLocaleString('es-AR'); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function hexA(hex, a) {
    var h = String(hex || '#4A6FA5').replace('#', '');
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function el(tag, props) {
    var e = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (k) {
        var v = props[k];
        if (v == null || v === false) return;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k === 'style') e.style.cssText = v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v === true ? '' : v);
      });
    }
    for (var i = 2; i < arguments.length; i++) append(e, arguments[i]);
    return e;
  }
  function append(e, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { append(e, x); }); return; }
    e.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
  }
  function icon(id, cls) {
    var NS = 'http://www.w3.org/2000/svg';
    var s = document.createElementNS(NS, 'svg');
    if (cls) s.setAttribute('class', cls);
    s.setAttribute('aria-hidden', 'true');
    var u = document.createElementNS(NS, 'use');
    u.setAttribute('href', '#' + id);
    s.appendChild(u);
    return s;
  }
  // En PC abre directo WhatsApp Web (sin la pantalla que pregunta "¿abrir la app?"); en celular abre la app.
  function waUrl(num, msg) {
    var pc = !(window.ZALUVO_MOBILE && window.ZALUVO_MOBILE.on);
    return (pc ? 'https://web.whatsapp.com/send?phone=' + encodeURIComponent(num) + '&text=' : 'https://wa.me/' + encodeURIComponent(num) + '?text=') + encodeURIComponent(msg);
  }
  function waLink(msg) { return waUrl(C.store.whatsapp, msg || C.store.whatsappGreeting); }
  function waLinkPay(msg) { return waUrl(C.store.payWhatsapp || C.store.whatsapp, msg); } // comprobantes de pago
  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var a = new Uint8Array(16); crypto.getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return (b + 256).toString(16).slice(1); }).join('');
  }
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  var K = { cart: 'zaluvo.cart.v1', cust: 'zaluvo.customer.v1', last: 'zaluvo.lastOrder.v1' };
  function copyText(t) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t);
    return new Promise(function (res) {
      var ta = el('textarea', { style: 'position:fixed;opacity:0' }); ta.value = t;
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch (e) {}
      ta.remove(); res();
    });
  }
  // Salto instantáneo (sin "pasear" por el pasillo 3D).
  function jumpTo(sel, force) {
    if (!force && Store && Store.locked()) { Store.nudgeExit(); return; } // inmersivo: se sale por una puerta
    var t = typeof sel === 'string' ? $(sel) : sel;
    if (!t) return;
    var y = t.getBoundingClientRect().top + window.scrollY;
    if (t.id !== 'tienda') y -= 72; // alto del header
    window.scrollTo({ top: sel === '#top' ? 0 : Math.max(0, y), behavior: 'auto' });
  }
  function colorSwatch(p, c) {
    // "Como en la foto" usa la foto del producto como muestra.
    return c.hex ? 'background:' + c.hex : 'background-image:url("' + p.image + '")';
  }

  /* ================= carrito (estado) ================= */
  // Cada línea: {id, color, qty}. Mismo modelo en otro color = otra línea.
  var cart = sanitize(store.get(K.cart, []));
  var reqId = null; // id anti doble-envío del checkout en curso

  function keyOf(i) { return i.id + '|' + i.color; }
  function sanitize(a) {
    var out = [];
    if (!Array.isArray(a)) return out;
    a.forEach(function (i) {
      var p = i && Z.findProduct(String(i.id));
      var q = Math.floor(Number(i && i.qty));
      if (!p || !Z.inStock(p) || !(q > 0)) return;
      if (p.qty != null) q = Math.min(q, p.qty); // nunca más de lo que hay disponible en el CRM
      var c = Z.findColor(p, i.color) || Z.colorsOf(p)[0];
      var k = p.id + '|' + c.id;
      var ex = out.filter(function (o) { return keyOf(o) === k; })[0];
      if (ex) ex.qty = Math.min(ex.qty + q, C.limits.maxQtyPerItem);
      else out.push({ id: p.id, color: c.id, qty: Math.min(q, C.limits.maxQtyPerItem) });
    });
    return out.slice(0, C.limits.maxLines);
  }
  function saveCart() { store.set(K.cart, cart); reqId = null; }
  function units() { return cart.reduce(function (s, i) { return s + i.qty; }, 0); }
  function calc(delivery) { return cart.length ? Z.computeOrder(cart, delivery) : null; }

  function addToCart(id, color, qty) {
    var p = Z.findProduct(id); if (!p || !Z.inStock(p)) return;
    var c = Z.findColor(p, color); if (!c) return;
    var k = id + '|' + c.id;
    var ex = cart.filter(function (i) { return keyOf(i) === k; })[0];
    var top = Math.min(C.limits.maxQtyPerItem, p.qty == null ? Infinity : p.qty); // nunca más de lo que hay disponible en el CRM
    if (ex) ex.qty = Math.min(ex.qty + qty, top);
    else cart.push({ id: id, color: c.id, qty: Math.min(qty, top) });
    saveCart(); renderCart();
    if (window.ZT) ZT.cart(qty);
    var pill = $('#cartPill'); pill.classList.remove('bump'); void pill.offsetWidth; pill.classList.add('bump');
  }
  function setQty(k, q) {
    cart = cart.map(function (i) { var p = Z.findProduct(i.id), top = Math.min(C.limits.maxQtyPerItem, !p || p.qty == null ? Infinity : p.qty); return keyOf(i) === k ? { id: i.id, color: i.color, qty: Math.min(q, top) } : i; })
      .filter(function (i) { return i.qty > 0; });
    saveCart(); renderCart();
  }
  function clearCart() { cart = []; saveCart(); renderCart(); }

  window.addEventListener('storage', function (e) {
    if (e.key === K.cart) { cart = sanitize(store.get(K.cart, [])); renderCart(); }
  });

  function goCheckout() {
    PV.close(true); GX.close();
    if (Store && Store.locked()) Store.release();
    jumpTo('#carrito', true); // muestra la sección 03: qué compraste, cantidades y total (el envío se calcula después)
  }
  function goStore(cat) {
    if (window.ZALUVO_MOBILE && window.ZALUVO_MOBILE.on) { jumpTo('#tienda'); if (cat) window.ZALUVO_MOBILE.goTo(cat); return; } // MOBILE
    if (Store && Store.locked()) { if (cat) Store.enterAisle(cat); else Store.showHall(); return; }
    jumpTo('#tienda');
    if (!Store) return;
    if (cat) Store.enterAisle(cat); else Store.showHall();
  }

  /* ================= header / navegación / whatsapp ================= */
  function initChrome() {
    var hdr = $('#hdr');
    function onScroll() { hdr.classList.toggle('solid', window.scrollY > 40); }
    window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
    $('#cartPill').addEventListener('click', function () { jumpTo('#carrito'); });
    Array.prototype.forEach.call(document.querySelectorAll('a[data-jump]'), function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        var h = a.getAttribute('href');
        if (h === '#tienda') goStore(); else jumpTo(h);
      });
    });
    $('#waFab').href = waLink();
    $('#waFooter').href = waLink();
    $('#waWholesale').href = waLink('Hola ZALUVO! Quiero recibir la lista mayorista.');
  }

  /* ================= HERO ================= */
  function initHero() {
    var media = $('#heroMedia'), copy = $('#heroCopy'), dots = $('#heroDots');
    var slides = C.hero || [];
    var DUR = 7000, cur = -1, timer = null;
    // v3.13: SIN VIDEOS. Cada visita descargaba ~14 MB (los videos de la portada) y eso gasta los créditos de Netlify.
    // Ahora cada slide es su foto (la misma que usaba el video de portada) y se carga recién cuando se muestra.
    // Para volver a los videos: USE_VIDEO = true (cuesta ~20 créditos de Netlify cada 100 visitas).
    var USE_VIDEO = false;
    function lazyImg(src) { return el('img', { alt: '', 'data-src': src, decoding: 'async' }); }
    slides.forEach(function (s, k) {
      var sl = el('div', { class: 'slide' });
      if (!USE_VIDEO) {
        // los slides con "lite" llevan UN video liviano (~350 KB) que se descarga recién cuando se muestra; el resto, fotos
        var lite = function (poster) { var lv = el('video', { playsinline: true, preload: 'none', poster: poster, 'data-src': s.lite }); lv.muted = true; lv.loop = true; return lv; };
        if (s.videos) { sl.classList.add('pair'); s.videos.forEach(function (src, i) { var po = src.replace(/\.mp4$/, '.jpg'); sl.appendChild(i === 0 && s.lite ? lite(po) : lazyImg(po)); }); }
        else sl.appendChild(s.lite ? lite(s.image) : lazyImg(s.image));
      } else if (s.videos) { // 2 videos verticales, uno al lado del otro; el slide termina cuando termina el más largo
        sl.classList.add('pair');
        var vs = s.videos.map(function (src, i) {
          var pv = el('video', { playsinline: true, preload: i ? 'metadata' : 'auto', poster: src.replace(/\.mp4$/, '.jpg') });
          pv.muted = true;
          var so2 = el('source', { src: src, type: 'video/mp4' });
          so2.addEventListener('error', function () { if (cur === k) { clearTimeout(timer); timer = setTimeout(next, DUR); } });
          pv.appendChild(so2);
          sl.appendChild(pv);
          return pv;
        });
        vs.forEach(function (pv) {
          pv.addEventListener('ended', function () {
            if (cur !== k) return;
            var long = vs.reduce(function (a, b) { return (b.duration || 0) > (a.duration || 0) ? b : a; });
            if (pv === long || getComputedStyle(long).display === 'none') next(); // terminó el más largo (o el único visible)
            else { try { pv.currentTime = 0; } catch (e) {} var pr2 = pv.play(); if (pr2 && pr2.catch) pr2.catch(function () {}); } // el más corto vuelve a empezar
          });
        });
      } else if (s.video) {
        var v = el('video', { playsinline: true, preload: 'auto', poster: s.image });
        v.muted = true;
        // WebM (más liviano) y MP4 de respaldo: el navegador usa el que pueda reproducir.
        var srcs = [s.video.replace(/\.mp4$/, '.webm'), s.video].filter(function (x, i, a) { return a.indexOf(x) === i; });
        srcs.forEach(function (src, i) {
          var so = el('source', { src: src, type: /\.webm$/.test(src) ? 'video/webm' : 'video/mp4' });
          if (i === srcs.length - 1) so.addEventListener('error', function () { if (cur === k) { clearTimeout(timer); timer = setTimeout(next, DUR); } });
          v.appendChild(so);
        });
        v.addEventListener('ended', function () { if (cur === k) next(); });
        sl.appendChild(v);
      } else {
        sl.appendChild(el('img', { src: s.image, alt: '' }));
      }
      media.appendChild(sl);
      dots.appendChild(el('button', { role: 'tab', 'aria-label': 'Publicidad ' + (k + 1), onclick: function () { show(k); } }, el('i')));
    });

    // Bajada del slide: puede llevar precios ({p4}, {u}...) que vienen del CRM; se vuelve a escribir cuando llegan.
    function fillSub(sub, tpl) {
      sub._tpl = tpl; sub.textContent = '';
      var subTxt = Z.tx(tpl), parts = subTxt.split('. ');
      if (parts.length === 2) { sub.appendChild(document.createTextNode(parts[0] + '. ')); sub.appendChild(el('b', { text: parts[1] })); }
      else sub.textContent = subTxt;
    }
    document.addEventListener('zaluvo-stock', function () { var sb = copy.querySelector('.hero-sub'); if (sb && sb._tpl != null) fillSub(sb, sb._tpl); });
    function renderCopy(s) {
      copy.classList.remove('in');
      copy.textContent = '';
      var lines = String(s.title).split('|');
      var title = el('h1', { class: 'hero-title anim' + (lines.length > 1 ? ' small' : '') });
      if (s.title === 'ZALUVO') title.appendChild(el('img', { class: 'hero-logo', src: 'assets/brand/logotipo-white.png', alt: 'ZALUVO' }));
      else lines.forEach(function (l, j) { if (j) title.appendChild(el('br')); title.appendChild(document.createTextNode(l)); });
      var sub = el('p', { class: 'hero-sub anim' });
      fillSub(sub, s.sub);
      append(copy, [
        el('p', { class: 'eyebrow anim', text: s.kicker }),
        title, sub,
        el('div', { class: 'hero-cta anim' },
          el('button', { class: 'btn btn-light', onclick: function () { goStore(); } }, s.cta, icon('i-arrow')),
          el('button', { class: 'btn btn-ghost', onclick: function () { jumpTo('#promos'); } }, 'Ver promos'))
      ]);
      requestAnimationFrame(function () { requestAnimationFrame(function () { copy.classList.add('in'); }); });
    }
    // Orden aleatorio: al terminar, pasa a otro al azar (nunca repite el mismo seguido).
    function next() {
      if (slides.length < 2) { show(Math.max(0, cur)); return; }
      var k; do { k = Math.floor(Math.random() * slides.length); } while (k === cur);
      show(k);
    }
    function show(k) {
      var changed = k !== cur;
      cur = k;
      var dur = DUR;
      Array.prototype.forEach.call(media.children, function (c, j) {
        c.classList.toggle('on', j === k);
        if (j === k || j === (k + 1) % media.children.length) Array.prototype.forEach.call(c.querySelectorAll(j === k ? 'img[data-src],video[data-src]' : 'img[data-src]'), function (im) { im.src = im.getAttribute('data-src'); im.removeAttribute('data-src'); }); // fotos: la que se ve y la siguiente · video: solo el que se ve
        Array.prototype.forEach.call(c.querySelectorAll('video'), function (v) {
          if (j === k) {
            if (getComputedStyle(v).display === 'none') { v.pause(); return; }
            try { v.currentTime = 0; } catch (e) {}
            var pr = v.play(); if (pr && pr.catch) pr.catch(function () {});
            if (v.duration) dur = Math.max(dur === DUR ? 0 : dur, v.duration * 1000);
          } else v.pause();
        });
      });
      dots.style.setProperty('--dur', dur + 'ms');
      Array.prototype.forEach.call(dots.children, function (d, j) {
        d.classList.remove('on'); void d.offsetWidth; if (j === k) d.classList.add('on');
      });
      if (changed) renderCopy(slides[k]);
      clearTimeout(timer);
      if (!USE_VIDEO || (!slides[k].video && !slides[k].videos)) timer = setTimeout(next, DUR);
    }
    if (slides.length) show(USE_VIDEO ? Math.floor(Math.random() * slides.length) : 0); // v3.13: arranca con el video de ZALUVO
  }


  /* ================= 01 · PROMOS ================= */
  function promoAction(a) {
    if (a === 'store') goStore();
    else if (a && a.indexOf('door:') === 0) goStore(a.slice(5));
    else if (a === 'checkout') goCheckout();
    else if (a === 'whatsapp') window.open(waLink('Hola ZALUVO! Quiero recibir la lista mayorista.'), '_blank', 'noopener');
  }
  // Promos: carteles en coverflow (no son botones). Giran solos; la ruedita del costado los hace girar.
  var PromoCF = null;
  function renderPromos() {
    var track = $('#pcfTrack'), dots = $('#pcfDots'), dial = $('#pcfDial'), wheel = $('#pcfWheel');
    var list = C.promos || [];
    track.textContent = ''; dots.textContent = '';
    var cards = list.map(function (pr, i) {
      var c = el('div', { class: 'pcard' + (pr.hot ? ' hot' : ''), 'aria-hidden': 'true' },
        el('div', { class: 'pc-in' },
          el('span', { class: 'tag', text: pr.tag }),
          el('h3', { text: Z.tx(pr.title), 'data-tx': pr.title }),
          el('p', { text: Z.tx(pr.text), 'data-tx': pr.text }),
          el('img', { class: 'pc-logo', src: 'assets/brand/logotipo-white.png', alt: '' })),
        pr.image ? el('img', { class: 'pc-img', src: pr.image, alt: '' }) : null,
        el('span', { class: 'pc-num', text: pad(i + 1) }));
      track.appendChild(c);
      dots.appendChild(el('i'));
      return c;
    });
    var cur = 0, n = cards.length, rot = 0, timer = null;
    function off(i) { var d = i - cur; if (d > n / 2) d -= n; if (d < -n / 2) d += n; return d; }
    function layout() {
      cards.forEach(function (c, i) {
        var o = off(i), a = Math.abs(o);
        c.style.transform = 'translateX(' + (o * 58) + '%) translateZ(' + (a ? -260 - (a - 1) * 120 : 0) + 'px) rotateY(' + (o === 0 ? 0 : (o < 0 ? 52 : -52)) + 'deg)';
        c.style.opacity = a > 2 ? 0 : (a === 0 ? 1 : 0.7 - (a - 1) * 0.35);
        c.style.zIndex = 10 - a;
        c.classList.toggle('side', a !== 0);
      });
      Array.prototype.forEach.call(dots.children, function (d, i) { d.classList.toggle('on', i === cur); });
      wheel.style.backgroundPositionY = rot + 'px';
    }
    function step(d) { cur = (cur + d + n) % n; rot += d * 26; layout(); restart(); }
    function restart() { clearTimeout(timer); timer = setTimeout(function () { step(1); }, 3200); }
    var acc = 0;
    dial.addEventListener('wheel', function (e) {
      e.preventDefault();
      acc += e.deltaY; if (Math.abs(acc) > 60) { step(acc > 0 ? 1 : -1); acc = 0; }
    }, { passive: false });
    var dy = null;
    dial.addEventListener('pointerdown', function (e) { dy = e.clientY; try { dial.setPointerCapture(e.pointerId); } catch (x) {} });
    dial.addEventListener('pointermove', function (e) {
      if (dy == null) return;
      var d = e.clientY - dy; wheel.style.backgroundPositionY = (rot + d) + 'px';
      if (Math.abs(d) > 46) { step(d > 0 ? 1 : -1); dy = e.clientY; }
    });
    ['pointerup', 'pointercancel'].forEach(function (ev) { dial.addEventListener(ev, function () { dy = null; layout(); }); });
    layout(); restart();
    fillMarquee();
  }
  // Cinta de frases con los precios vigentes (se vuelve a armar cuando llegan los precios del CRM)
  function fillMarquee() {
    var phrase = ['No inventamos productos', 'Los hacemos deseables'].concat(C.priced ? ['1 lente ' + fmt(C.unitPrice)].concat((C.packs || []).map(function (k) { return k.units + ' por ' + fmt(k.price); })) : []).concat([C.shipping.freeFromUnits ? 'Envío gratis desde ' + C.shipping.freeFromUnits + ' lentes' : 'Envíos a todo el país', 'Onda · Precio · Volumen']);
    var mq = $('#mq'); if (!mq) return; mq.textContent = '';
    for (var r = 0; r < 4; r++) phrase.forEach(function (w) { append(mq, [w, el('i', { text: '✦' })]); });
  }
  // Llegaron stock y precios del CRM: se actualizan los textos que muestran precios
  document.addEventListener('zaluvo-stock', function () {
    Array.prototype.forEach.call(document.querySelectorAll('[data-tx]'), function (n) { n.textContent = Z.tx(n.getAttribute('data-tx')); });
    try { fillMarquee(); } catch (e) {}
  });


  /* ================= 02 · TIENDA 3D: hall de puertas + pasillos ================= */
  var Store = null;

  function renderFallback() {
    var fb = $('#storeFallback'); fb.textContent = '';
    CATS.forEach(function (c) {
      append(fb, [el('p', { class: 'eyebrow', style: 'margin-top:30px', text: c.name }),
        el('div', { class: 'fb-grid' }, byCat(c.id).map(function (p) {
          return el('button', { class: Z.inStock(p) ? '' : 'oos', onclick: function () { PV.open(p.id); } }, el('img', { src: p.image, alt: '' }), el('b', { text: p.code + ' · ' + p.name }), el('div', { text: Z.inStock(p) ? fmt(p.price) : 'Sin stock' }));
        }))]);
    });
  }

  /* ================= EXHIBIDOR 3D DE PIE (compartido: sala de PC y tienda del celular) =================
     Todo lo que dibuja el exhibidor vive acá, una sola vez, para que PC y celular muestren exactamente lo mismo. */
  var T = window.THREE;
  var XK = { envMap: null, aniso: 4 }; // reflejos y nitidez: los completa quien crea el primer renderer
  var SX_F = 6, EXH = null;
  function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function fitText(g, txt, maxW, size, weight) {
    var s = size; g.font = weight + ' ' + s + 'px Montserrat, sans-serif';
    while (g.measureText(txt).width > maxW && s > 12) { s -= 2; g.font = weight + ' ' + s + 'px Montserrat, sans-serif'; }
    return s;
  }
  function grayCanvas(im) { // copia en escala de grises y más apagada (modelo sin stock)
    var c = document.createElement('canvas'); c.width = im.naturalWidth || im.width; c.height = im.naturalHeight || im.height;
    var g = c.getContext('2d'); g.drawImage(im, 0, 0);
    try {
      var d = g.getImageData(0, 0, c.width, c.height), a = d.data;
      for (var i = 0; i < a.length; i += 4) { var l = (a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11) * 0.7 + 30; a[i] = a[i + 1] = a[i + 2] = l; a[i + 3] *= 0.75; }
      g.putImageData(d, 0, 0);
    } catch (e) {}
    return c;
  }
  function makeEnv(renderer) { // ambiente para los reflejos del metal
    var pm = new T.PMREMGenerator(renderer);
    var es = new T.Scene();
    es.background = new T.Color(0x1a1714);
    var mk = function (w, h, x, y, z, ry, rx, col) {
      var m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: col, side: T.DoubleSide }));
      m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, 0); es.add(m);
    };
    for (var i = -3; i <= 3; i++) mk(0.5, 10, i * 2.2, 5, 0, 0, Math.PI / 2, 0xfff1dd);
    mk(16, 4, 0, 1.5, -8, 0, 0, 0x6b5a48); mk(16, 4, 0, 1.5, 8, Math.PI, 0, 0x4a4038);
    mk(16, 4, -8, 1.5, 0, Math.PI / 2, 0, 0x8a8178); mk(16, 4, 8, 1.5, 0, -Math.PI / 2, 0, 0x8a8178);
    mk(16, 16, 0, -1, 0, 0, Math.PI / 2, 0x2b2622);
    var rt = pm.fromScene(es, 0.04);
    pm.dispose();
    return rt.texture;
  }
  // lee el .glb (sin librerías): mallas con POSITION + índices y los 3 materiales del modelo
  function exhModel() {
    if (EXH) return EXH;
    var b64 = window.ZALUVO_GLB; if (!b64) return null;
    var bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    var dv = new DataView(u8.buffer), jl = dv.getUint32(12, true);
    var J = JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + jl)));
    var B = u8.buffer.slice(20 + jl + 8);
    function acc(k) {
      var a = J.accessors[k], bv = J.bufferViews[a.bufferView], o = (bv.byteOffset || 0) + (a.byteOffset || 0);
      var n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
      var C = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType];
      return new C(B.slice(o, o + a.count * n * C.BYTES_PER_ELEMENT));
    }
    var mats = (J.materials || []).map(function (m) {
      var pb = m.pbrMetallicRoughness || {}, c = pb.baseColorFactor || [1, 1, 1, 1], name = m.name || '';
      if (/LED/i.test(name)) return new T.MeshBasicMaterial({ color: new T.Color(1, 0.42, 0.12), toneMapped: false });
      if (/marfil|panel/i.test(name)) return new T.MeshBasicMaterial({ color: new T.Color(0.96, 0.92, 0.86) });
      return new T.MeshStandardMaterial({ color: new T.Color(c[0], c[1], c[2]), metalness: 0.55, roughness: 0.34, envMap: XK.envMap, envMapIntensity: 0.9 });
    });
    var root = new T.Group(), fondos = [];
    J.nodes.forEach(function (n) {
      if (n.mesh == null) return;
      J.meshes[n.mesh].primitives.forEach(function (pr) {
        var g = new T.BufferGeometry();
        g.setAttribute('position', new T.BufferAttribute(acc(pr.attributes.POSITION), 3));
        if (pr.indices != null) g.setIndex(new T.BufferAttribute(acc(pr.indices), 1));
        g = g.toNonIndexed(); g.computeVertexNormals();
        var m = new T.Mesh(g, mats[pr.material] || mats[0]);
        m.name = n.name || '';
        var k = /^(Carcasa|Marco|LED panel|Fondo) (\d)$/.exec(m.name);
        if (k) m.userData.face = +k[2];
        if (k && k[1] === 'Fondo') { g.computeBoundingBox(); fondos[+k[2]] = g.boundingBox.clone(); }
        root.add(m);
      });
    });
    root.rotation.x = -Math.PI / 2; // el modelo viene con Z hacia arriba
    EXH = { root: root, fondos: fondos };
    return EXH;
  }
  // textura de una cara: panel marfil iluminado, lente sobre estante de vidrio con soportes, nombre, precio y botón
  var SXW = 512, SXH = 1478, SX_PAD = 34;
  function sxSlots(k) { return k > 1 ? (SXH - SX_PAD * 2) / k : SXH; }
  function sxLens(g, im, ok, cx, bottom, maxW, maxH) { // lente apoyado sobre 2 soportes (devuelve la altura usada)
    [cx - maxW * 0.22, cx + maxW * 0.22].forEach(function (x) {
      var sw = Math.max(16, maxW * 0.07), shh = Math.max(26, maxH * 0.3);
      g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(x - sw / 2, bottom - shh, sw, shh);
      g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 2.5; g.strokeRect(x - sw / 2, bottom - shh, sw, shh);
    });
    if (!im) return;
    var src = ok ? im : grayCanvas(im), iw = src.width, ih = src.height, lw = maxW, lh = lw * ih / iw;
    if (lh > maxH) { lh = maxH; lw = lh * iw / ih; }
    g.save(); g.shadowColor = 'rgba(60,35,15,.35)'; g.shadowBlur = 22; g.shadowOffsetY = 12;
    g.drawImage(src, cx - lw / 2, bottom - Math.max(26, maxH * 0.3) * 0.75 - lh, lw, lh); g.restore();
  }
  function sxShelf(g, x, y, w) { // estante de vidrio
    var sg = g.createLinearGradient(0, y, 0, y + 18);
    sg.addColorStop(0, '#ffffff'); sg.addColorStop(0.5, '#d8cfc6'); sg.addColorStop(1, '#9d938a');
    g.save(); g.shadowColor = 'rgba(90,55,20,.3)'; g.shadowBlur = 18; g.shadowOffsetY = 10;
    g.fillStyle = sg; g.fillRect(x, y, w, 18); g.restore();
  }
  // textura de una cara: 1 lente grande (con botón) o varios lentes en estantes, cada uno con su nombre debajo
  function sxDraw(g, list, imgs) {
    var w = SXW, h = SXH, k = list.length;
    var bg = g.createRadialGradient(w / 2, h * 0.32, 20, w / 2, h * 0.4, h * 0.75);
    bg.addColorStop(0, '#fffaf3'); bg.addColorStop(0.55, '#efe6db'); bg.addColorStop(1, '#d9cdbf');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    var ed = g.createLinearGradient(0, 0, w, 0); // brillo cálido de los bordes (LED)
    ed.addColorStop(0, 'rgba(255,150,70,.35)'); ed.addColorStop(0.12, 'rgba(255,150,70,0)'); ed.addColorStop(0.88, 'rgba(255,150,70,0)'); ed.addColorStop(1, 'rgba(255,150,70,.35)');
    g.fillStyle = ed; g.fillRect(0, 0, w, h);
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    if (!k) { // cara sin modelos
      g.fillStyle = 'rgba(20,20,20,.18)'; g.font = '900 64px Montserrat, sans-serif'; g.fillText('ZALUVO', w / 2, h / 2);
      return;
    }
    if (k === 1) {
      var p = list[0], ok = Z.inStock(p), shY = h * 0.44;
      sxLens(g, imgs && imgs[0], ok, w / 2, shY, w * 0.95, h * 0.2);
      sxShelf(g, w * 0.04, shY, w * 0.92);
      g.fillStyle = '#141414'; fitText(g, p.name, w * 0.86, 66, '900'); g.fillText(p.name, w / 2, h * 0.7);
      g.fillStyle = ok ? '#d9531c' : '#8d8781'; g.font = '700 46px Montserrat, sans-serif'; g.fillText(ok ? fmt(p.price) : 'Sin stock', w / 2, h * 0.7 + 66);
      var bw = w * 0.66, bh = 92, bx = (w - bw) / 2, by = h * 0.79;
      rrect(g, bx, by, bw, bh, bh / 2); g.fillStyle = ok ? '#ff6a2b' : '#6d6660'; g.fill();
      g.fillStyle = '#fff'; g.font = '800 34px Montserrat, sans-serif';
      g.fillText((ok ? 'VER MODELO' : 'SIN STOCK').split('').join(String.fromCharCode(8202)), w / 2, by + bh / 2 + 12);
      return;
    }
    var sh = sxSlots(k), fs = Math.max(30, Math.min(48, sh * 0.13));
    list.forEach(function (p, i) {
      var ok = Z.inStock(p), y0 = SX_PAD + i * sh, shY = y0 + sh * 0.56;
      sxLens(g, imgs && imgs[i], ok, w / 2, shY, w * 0.86, sh * 0.36);
      sxShelf(g, w * 0.05, shY, w * 0.9);
      g.fillStyle = '#141414'; fitText(g, p.name, w * 0.88, fs, '900'); g.fillText(p.name, w / 2, shY + 18 + fs * 1.15);
      g.fillStyle = ok ? '#d9531c' : '#8d8781'; g.font = '700 ' + Math.round(fs * 0.72) + 'px Montserrat, sans-serif';
      g.fillText(ok ? fmt(p.price) : 'Sin stock', w / 2, shY + 18 + fs * 1.15 + fs * 0.95);
      if (i < k - 1) { g.fillStyle = 'rgba(120,95,70,.14)'; g.fillRect(w * 0.12, y0 + sh - 1, w * 0.76, 2); }
    });
  }
  function sxHead(g, w, h, co, list) {
    g.clearRect(0, 0, w, h); g.textAlign = 'center';
    var t1 = co.num + ' ', t2 = co.name;
    fitText(g, t1 + t2, w * 0.92, 92, '900');
    var tw = g.measureText(t1 + t2).width, x0 = (w - tw) / 2;
    g.textAlign = 'left'; g.fillStyle = '#ff6a2b'; g.fillText(t1, x0, h * 0.52);
    g.fillStyle = '#f5f1ea'; g.fillText(t2, x0 + g.measureText(t1).width, h * 0.52);
    g.textAlign = 'center'; g.fillStyle = '#8f8a84'; g.font = '700 44px Montserrat, sans-serif';
    g.fillText(list.length === 1 ? list[0].code : list.length ? list.length + ' MODELOS' : '', w / 2, h * 0.86);
  }
  // arma la escena 3D del exhibidor sobre el canvas cv (S = estado de la sala). Devuelve false si no hay WebGL o modelo.
  function exhSetup(S, cv, blob) {
    var M = exhModel();
    try { S.r = new T.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); } catch (e) { S.r = null; }
    if (!S.r || !M) return false;
    if (!XK.envMap) { try { XK.envMap = makeEnv(S.r); M.root.traverse(function (m) { if (m.material && m.material.isMeshStandardMaterial) { m.material.envMap = XK.envMap; m.material.needsUpdate = true; } }); } catch (e) {} }
    S.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    S.r.outputEncoding = T.sRGBEncoding; S.r.toneMapping = T.ACESFilmicToneMapping; S.r.toneMappingExposure = 1.05;
    S.scene = new T.Scene();
    S.cam = new T.PerspectiveCamera(30, 1, 0.1, 50);
    S.scene.add(new T.HemisphereLight(0xffe6cc, 0x2a1d14, 0.75));
    var key = new T.DirectionalLight(0xffd2a8, 1.3); key.position.set(3, 4, 5); S.scene.add(key);
    var rim = new T.DirectionalLight(0xff9a5a, 0.7); rim.position.set(-4, 3, -2); S.scene.add(rim);
    S.spin = new T.Group(); S.holder = new T.Group();
    S.holder.add(S.spin); S.scene.add(S.holder);
    S.spin.add(M.root);
    var sh = new T.Mesh(new T.PlaneGeometry(2.4, 2.4), new T.MeshBasicMaterial({ map: blob, transparent: true, opacity: 0.75, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.003; S.holder.add(sh);
    // contenido de cada cara: un plano con la textura sobre el "Fondo" y el título arriba (sobre el marco)
    for (var f = 0; f < SX_F; f++) (function (f) {
      var bb = M.fondos[f]; if (!bb) return;
      var c = bb.getCenter(new T.Vector3()), az = Math.atan2(c.x, -c.y); // ángulo de la cara (modelo con Z arriba)
      var fw = 0.416, fh = bb.max.z - bb.min.z, rr = Math.hypot(c.x, c.y);
      var canvasF = document.createElement('canvas'); canvasF.width = SXW; canvasF.height = SXH;
      var texF = new T.CanvasTexture(canvasF); texF.encoding = T.sRGBEncoding; texF.anisotropy = 4;
      var pf = new T.Mesh(new T.PlaneGeometry(fw, fh), new T.MeshBasicMaterial({ map: texF, toneMapped: false }));
      var canvasH = document.createElement('canvas'); canvasH.width = 512; canvasH.height = 240;
      var texH = new T.CanvasTexture(canvasH); texH.encoding = T.sRGBEncoding; texH.anisotropy = 4;
      var ph = new T.Mesh(new T.PlaneGeometry(0.47, 0.22), new T.MeshBasicMaterial({ map: texH, transparent: true, toneMapped: false }));
      var hold = new T.Group(); hold.rotation.y = az; // en coordenadas del exhibidor ya parado (Y arriba)
      pf.position.set(0, (bb.min.z + bb.max.z) / 2, rr + 0.008);
      ph.position.set(0, 1.735, 0.527 + 0.004);
      pf.userData.face = f; ph.userData.face = f;
      hold.add(pf); hold.add(ph); S.spin.add(hold);
      S.faces.push({ f: f, cF: canvasF, tF: texF, cH: canvasH, tH: texH, key: null, list: [], pick: [pf, ph] });
    })(f);
    S.pick = [];
    S.faces.forEach(function (fc) { S.pick.push.apply(S.pick, fc.pick); });
    M.root.children.forEach(function (m) { if (m.userData.face != null) S.pick.push(m); });
    // click / hover sobre el exhibidor
    var ray = new T.Raycaster(), v2 = new T.Vector2();
    S.hitFace = function (e) {
      var r = cv.getBoundingClientRect();
      v2.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(v2, S.cam);
      var h = ray.intersectObjects(S.pick, false)[0];
      if (!h) return null;
      var f = h.object.userData.face, fc = S.faces.filter(function (x) { return x.f === f; })[0], p = null;
      if (fc && fc.list && fc.list.length) { // qué lente se tocó: según la altura en el panel
        var k = fc.list.length, i = 0;
        if (k > 1 && h.uv && h.object === fc.pick[0]) i = Math.floor(((1 - h.uv.y) * SXH - SX_PAD) / sxSlots(k));
        p = fc.list[Math.max(0, Math.min(k - 1, i))];
      }
      return { f: f, p: p };
    };
    return true;
  }
  function exhBlob() { // sombra de contacto en el piso
    var c = document.createElement('canvas'); c.width = c.height = 128; var g = c.getContext('2d');
    var gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(0,0,0,.85)'); gr.addColorStop(0.5, 'rgba(0,0,0,.4)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return new T.CanvasTexture(c);
  }
  // REPARTO: se muestran los modelos CON STOCK, repartidos parejo en las 6 caras (si son más de 6, hay varios por cara).
  // Si no hay ninguno con stock, se muestran todos en gris (para que el exhibidor no quede vacío).
  function exhPlan(S) {
    var inS = S.items.filter(function (p) { return Z.inStock(p); }), list = inS.length ? inS : S.items;
    var n = list.length, base = Math.floor(n / SX_F), extra = n % SX_F, k = 0;
    S.list = list; S.groups = []; S.starts = [];
    for (var f = 0; f < SX_F; f++) { var c = base + (f < extra ? 1 : 0); S.starts.push(k); S.groups.push(list.slice(k, k + c)); k += c; }
  }
  function exhCount(S) { // "03–04 / 11": qué modelos están al frente
    var f = ((S.idx % SX_F) + SX_F) % SX_F, gr = S.groups[f], n = S.list.length, a = S.starts[f] + 1;
    return !gr.length ? '— / ' + pad(n) : gr.length === 1 ? pad(a) + ' / ' + pad(n) : pad(a) + '–' + pad(a + gr.length - 1) + ' / ' + pad(n);
  }
  function exhFill(S, alive, render) { // dibuja cada cara con sus modelos (solo las que cambiaron)
    exhPlan(S);
    S.faces.forEach(function (fc) {
      var list = S.groups[fc.f], key = list.map(function (p) { return p.id + (Z.inStock(p) ? '+' : '-'); }).join(',');
      if (fc.key === key) return;
      fc.key = key; fc.list = list;
      sxHead(fc.cH.getContext('2d'), fc.cH.width, fc.cH.height, S.co, list); fc.tH.needsUpdate = true;
      var g = fc.cF.getContext('2d'); sxDraw(g, list, null); fc.tF.needsUpdate = true;
      Promise.all(list.map(function (p) { return loadImg(tex(p.image)); })).then(function (ims) {
        if (fc.key !== key || !alive()) return;
        sxDraw(g, list, ims); fc.tF.needsUpdate = true; render();
      });
    });
  }

  /* ================= TIENDA EN CELULAR: el mismo exhibidor 3D de la PC =================
     Una pestaña por colección con lentes. De fondo, la foto de la sala de esa colección, desenfocada.
     Deslizar o tocar los costados gira el exhibidor; tocar un lente del frente abre su ficha.
     Si el celular no tiene WebGL devuelve false y mobile.js arma el exhibidor plano de antes. */
  function initMobileStore() {
    var section = $('#tienda'); if (!section || !T) return false;
    function cols() { return ALLC.filter(function (c) { return byGroup(c.id).length; }).sort(function (a, b) { return String(a.num).localeCompare(String(b.num)); }); }
    function roomOf(c) { return c.room || (c.parent && (catOf(c.parent) || {}).room) || ''; }
    var list = cols(); if (!list.length) return false;
    var cv = el('canvas', { class: 'ms-gl', 'aria-label': 'Exhibidor de lentes' });
    var S = { co: list[0], items: [], N: 0, idx: 0, ang: 0, target: 0, raf: 0, last: 0, faces: [] };
    if (!exhSetup(S, cv, exhBlob())) return false;
    var bgA = el('img', { class: 'on', alt: '', draggable: 'false' }), bgB = el('img', { alt: '', draggable: 'false' }), bgTop = bgA;
    var tabs = el('div', { class: 'ms-tabs', role: 'tablist' });
    var cnt = el('b', { text: '' }), allBtn = el('button', { class: 'ms-all', type: 'button', onclick: function () { GX.open(S.co.id, true); } });
    // v3.12: botón para pasar a la colección siguiente (las pestañas de arriba mucha gente no las ve)
    var nextBtn = el('button', { class: 'ms-next', type: 'button', onclick: function () { var n = nextOf(S.co); if (n) show(n); } });
    function nextOf(c) { var i = list.indexOf(c); return list.length > 1 ? list[(i + 1) % list.length] : null; }
    var foot = el('div', { class: 'ms-foot' },
      el('div', { class: 'sx-ctrl ms-ctrl' },
        el('button', { class: 'sx-arrow', type: 'button', 'aria-label': 'Anterior', onclick: function () { step(-1); } }, '‹'),
        el('div', { class: 'sx-count' }, cnt, el('span', { text: 'Deslizá para girar' })),
        el('button', { class: 'sx-arrow', type: 'button', 'aria-label': 'Siguiente', onclick: function () { step(1); } }, '›')),
      allBtn, nextBtn);
    var root = el('div', { class: 'ms', id: 'ms' },
      el('div', { class: 'ms-bg' }, bgA, bgB), el('div', { class: 'ms-vig' }),
      el('div', { class: 'wrap' }, el('div', { class: 'sec-head' }, el('span', { class: 'num', text: '02' }), el('span', { text: 'La tienda' }), el('span', { class: 'rule' }), el('span', { class: 'aux', text: 'Deslizá y elegí' }))),
      tabs, cv, foot);
    section.classList.add('nogl', 'ms-on');
    section.appendChild(root);

    function render() { S.spin.rotation.y = S.ang * Math.PI / 180; S.r.render(S.scene, S.cam); }
    function measure() {
      var w = root.clientWidth || window.innerWidth, h = root.clientHeight || window.innerHeight;
      S.r.setSize(w, h, false);
      S.cam.aspect = w / h; S.cam.updateProjectionMatrix();
      // el exhibidor entero (medido del modelo) entre las pestañas y los botones
      if (!S.box) { S.box = new T.Box3().setFromObject(S.spin); S.size = S.box.getSize(new T.Vector3()); S.mid = S.box.getCenter(new T.Vector3()); }
      var tanV = Math.tan(S.cam.fov * Math.PI / 360), top = tabs.offsetTop + tabs.offsetHeight + 8, bot = foot.offsetHeight + 10, free = Math.max(0.3, (h - top - bot) / h);
      var rad = Math.max(S.size.x, S.size.z) / 2;
      var D = Math.max(rad * 1.04 / (tanV * S.cam.aspect), S.size.y * 1.03 / (2 * tanV * free)) + rad; // + rad: el frente está más cerca de la cámara
      var midPx = (top + (h - bot)) / 2 - h / 2, shift = midPx / h * 2 * (D - rad) * tanV; // el centro del exhibidor, en el medio del espacio libre
      S.cam.position.set(0, S.mid.y + shift + 0.12, D); S.cam.lookAt(0, S.mid.y + shift, 0);
      S.holder.position.set(0, 0, 0);
      render();
    }
    function frame(now) {
      S.raf = 0;
      var dt = Math.min(50, (now - S.last) || 16); S.last = now;
      var diff = S.target - S.ang;
      if (Math.abs(diff) < 0.03) S.ang = S.target; else S.ang += diff * (1 - Math.exp(-dt / 150));
      render();
      if (Math.abs(S.target - S.ang) >= 0.03) S.raf = requestAnimationFrame(frame);
    }
    function kick() { if (!S.raf) { S.last = performance.now(); S.raf = requestAnimationFrame(frame); } }
    function step(d) { S.idx += d; S.target -= d * 360 / SX_F; cnt.textContent = exhCount(S); kick(); }
    function fill() { exhFill(S, function () { return true; }, render); cnt.textContent = exhCount(S); render(); }
    function show(c, instant) {
      S.co = c; S.items = byGroup(c.id); S.N = S.items.length; S.idx = 0;
      if (window.ZT) ZT.col(c.parent || c.id);
      S.target = S.ang = 0; S.faces.forEach(function (fc) { fc.key = null; });
      fill();
      allBtn.textContent = S.N === 1 ? 'Ver el modelo en grande' : 'Ver los ' + S.N + ' en grande';
      var nx = nextOf(c); nextBtn.style.display = nx ? '' : 'none';
      if (nx) nextBtn.textContent = 'Siguiente colección: ' + String(nx.crmName || nx.name || '').toUpperCase() + ' →';
      Array.prototype.forEach.call(tabs.children, function (b) { var on = b.getAttribute('data-id') === c.id; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); if (on) tabs.scrollLeft = Math.max(0, b.offsetLeft - (tabs.clientWidth - b.offsetWidth) / 2); });
      var src = roomOf(c), nxt = bgTop === bgA ? bgB : bgA; // fondo: la foto de la sala, con fundido
      if (src && bgTop.getAttribute('src') !== src) { nxt.src = src; nxt.classList.add('on'); bgTop.classList.remove('on'); bgTop = nxt; }
    }
    function buildTabs() {
      tabs.textContent = '';
      list.forEach(function (c) {
        tabs.appendChild(el('button', { type: 'button', role: 'tab', 'data-id': c.id, onclick: function () { show(c); } }, String(c.crmName || c.name || '').toUpperCase()));
      });
    }
    // tocar: frente = abrir el lente; costado = girar. Deslizar a los lados = girar. (El scroll vertical de la página sigue libre.)
    var dn = null;
    cv.addEventListener('pointerdown', function (e) { dn = { x: e.clientX, y: e.clientY, t: Date.now() }; });
    cv.addEventListener('pointerup', function (e) {
      if (!dn) return; var dx = e.clientX - dn.x, dy = e.clientY - dn.y; dn = null;
      if (Math.abs(dx) > 28 && Math.abs(dx) > Math.abs(dy) * 1.2) { step(dx < 0 ? 1 : -1); return; }
      if (Math.abs(dx) > 10 || Math.abs(dy) > 10) return;
      var hf = S.hitFace(e); if (!hf) return;
      var d = ((hf.f - S.idx) % SX_F + SX_F) % SX_F; if (d > SX_F / 2) d -= SX_F;
      if (d === 0) { if (hf.p) PV.open(hf.p.id); } else step(d > 0 ? 1 : -1);
    });
    cv.addEventListener('pointercancel', function () { dn = null; });
    window.addEventListener('resize', measure);
    document.addEventListener('zaluvo-stock', function () { // llegó stock nuevo del CRM: se rearma con las colecciones y modelos reales
      list = cols(); if (!list.length) return;
      buildTabs();
      var cur = list.filter(function (c) { return c.id === S.co.id; })[0] || list[0], idx = S.idx, ang = S.target;
      show(cur, true);
      if (cur.id === S.co.id) { S.idx = idx; S.target = S.ang = ang; cnt.textContent = exhCount(S); render(); }
    });
    buildTabs(); measure(); show(list[0], true);
    if (window.ZALUVO_MOBILE) window.ZALUVO_MOBILE.goTo = function (id) {
      var c = list.filter(function (x) { return x.id === id; })[0] || list.filter(function (x) { return x.parent === id; })[0];
      if (c) show(c);
    };
    return true;
  }

  function initStore() {
    var section = $('#tienda'), stage = $('#storeStage'), canvas = $('#storeCanvas');
    // v3.13: la sala de puertas y el carrito (solo PC) se descargan recién acá, no en el celular
    Array.prototype.forEach.call(section.querySelectorAll('img[data-src]'), function (im) { im.src = im.getAttribute('data-src'); im.removeAttribute('data-src'); });
    var T = window.THREE;
    function fallback() { section.classList.add('nogl'); renderFallback(); return null; }
    if (!T) return fallback();
    var renderer;
    try { renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' }); }
    catch (e) { return fallback(); }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    var BG = 0x0e0c0b, H = 3.8;
    var camera = new T.PerspectiveCamera(60, 1, 0.05, 140);
    camera.rotation.order = 'YXZ';
    var maxAniso = renderer.capabilities.getMaxAnisotropy();

    /* --- utilidades de textura --- */
    function ctex(w, h, draw) {
      var c = document.createElement('canvas'); c.width = w; c.height = h;
      draw(c.getContext('2d'), w, h);
      var t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = maxAniso;
      return t;
    }
    function drawLogo(g, key, x, y, w) {
      var im = BRAND[key]; if (!im) return 0;
      var h = w * im.height / im.width; g.drawImage(im, x, y, w, h); return h;
    }
    var loader = new T.TextureLoader();
    var texCache = {}, fitList = [];
    function fitPlane(m, t) {
      var a = (t && t.zAspect) || 0.45;
      m.scale.set(m.userData.w, m.userData.w * a, 1);
      m.userData.base = m.scale.clone();
    }
    function ptex(p) {
      if (!texCache[p.id]) {
        texCache[p.id] = loader.load(tex(p.image), function (t) {
          t.zAspect = t.image.height / t.image.width;
          if (!Z.inStock(p)) { t.image = grayCanvas(t.image); t.needsUpdate = true; }
          fitList.forEach(function (m) { if (m.userData.pid === p.id) fitPlane(m, t); });
        });
        texCache[p.id].encoding = T.sRGBEncoding;
        texCache[p.id].anisotropy = maxAniso;
      }
      return texCache[p.id];
    }
    function productPlane(p, w) {
      var t = ptex(p);
      var m = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.03, side: T.DoubleSide, toneMapped: false }));
      m.userData = { pid: p.id, w: w };
      fitPlane(m, t.zAspect ? t : null);
      fitList.push(m);
      return m;
    }
    var glowTex = ctex(128, 128, function (g) {
      var gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    });
    var stripGlowTex = ctex(64, 256, function (g, w, h) {
      var gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      var v = g.createLinearGradient(0, 0, 0, h);
      v.addColorStop(0, 'rgba(0,0,0,1)'); v.addColorStop(0.15, 'rgba(0,0,0,0)'); v.addColorStop(0.85, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,1)');
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = v; g.fillRect(0, 0, w, h);
    });

    /* --- entorno para reflejos: sala neutra cálida (sin colores de neón) --- */
    var envMap = makeEnv(renderer); XK.envMap = envMap; XK.aniso = maxAniso;

    /* --- texturas realistas (jpg livianos, embebidos en img-data.js) --- */
    var TX = {};
    function rtex(name, color) {
      var k = name + (color ? '' : '_lin');
      if (!TX[k]) {
        var t = loader.load(tex('assets/tex/' + name + '.jpg'));
        t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = maxAniso;
        if (color) t.encoding = T.sRGBEncoding;
        TX[k] = t;
      }
      return TX[k];
    }
    function pbr(name, o) {
      o = o || {};
      var m = new T.MeshStandardMaterial({
        map: rtex(name, true), color: o.color || 0xffffff,
        roughness: o.rough != null ? o.rough : 0.7, metalness: o.metal || 0,
        envMap: envMap, envMapIntensity: o.env != null ? o.env : 0.5
      });
      if (o.normal) { m.normalMap = rtex(o.normal, false); m.normalScale = new T.Vector2(o.ns || 0.6, o.ns || 0.6); }
      return m;
    }
    // UV en metros (mundo) para que la textura tenga la misma escala en todas las piezas
    function WP(w, h, cx, cy, S) {
      var g = new T.PlaneGeometry(w, h), p = g.attributes.position, uv = g.attributes.uv;
      for (var i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + (cx || 0)) / S, (p.getY(i) + (cy || 0)) / S);
      uv.needsUpdate = true; return g;
    }
    var MAT = {
      floor: pbr('concrete', { color: 0xa29d97, rough: 0.38, env: 0.75, normal: 'concrete_n', ns: 0.25 }),
      cement: pbr('microcement', { color: 0xb5aea5, rough: 0.85, env: 0.25, normal: 'microcement_n', ns: 0.5 }),
      walnut: pbr('walnut', { rough: 0.6, env: 0.35, normal: 'walnut_n', ns: 0.8 }),
      oak: pbr('oak', { rough: 0.5, env: 0.4, normal: 'oak_n', ns: 0.35 }),
      ceil: pbr('ceiling', { rough: 0.95, env: 0.1 }),
      bronze: new T.MeshStandardMaterial({ color: 0x2a2622, metalness: 0.85, roughness: 0.38, envMap: envMap, envMapIntensity: 0.9 }),
      steel: new T.MeshStandardMaterial({ color: 0xc8c6c2, metalness: 1, roughness: 0.28, envMap: envMap, envMapIntensity: 1 }),
      plaster: new T.MeshStandardMaterial({ color: 0xe9e5de, roughness: 0.75, envMap: envMap, envMapIntensity: 0.3 }),
      charcoal: new T.MeshStandardMaterial({ color: 0x1c1b1a, roughness: 0.55, metalness: 0.2, envMap: envMap, envMapIntensity: 0.5 }),
      glass: new T.MeshStandardMaterial({ color: 0x2a2d30, metalness: 0.9, roughness: 0.04, transparent: true, opacity: 0.32, envMap: envMap, envMapIntensity: 1.4, depthWrite: false })
    };

    var PED = {
      body: new T.MeshStandardMaterial({ color: 0x17171a, roughness: 0.48, metalness: 0.25, envMap: envMap, envMapIntensity: 0.7 }),
      rim: new T.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.3, metalness: 0.8, envMap: envMap, envMapIntensity: 1 }),
      wood: pbr('oak', { rough: 0.45, env: 0.5, normal: 'oak_n', ns: 0.3 }),
      led: new T.MeshBasicMaterial({ color: 0xff8a3d, toneMapped: false }),
      groove: new T.MeshStandardMaterial({ color: 0x050506, roughness: 0.8 })
    };
    /* --- materiales compartidos (carrito) --- */
    var M = {
      chrome: new T.MeshStandardMaterial({ color: 0xe8edf5, metalness: 1, roughness: 0.18, envMap: envMap, envMapIntensity: 1.2 }),
      satin: MAT.bronze,
      navyGloss: new T.MeshStandardMaterial({ color: 0x0b1b33, metalness: 0.2, roughness: 0.3, envMap: envMap }),
      cream: MAT.plaster,
      orange: new T.MeshStandardMaterial({ color: 0xff6a2b, metalness: 0.1, roughness: 0.35, envMap: envMap, envMapIntensity: 0.5 }),
      dark: MAT.charcoal
    };
    function led(col) { return new T.MeshBasicMaterial({ color: col, toneMapped: false }); }

    /* sombras de contacto / oclusión horneadas (planos con degradé, cero costo) */
    var blobTex = ctex(128, 128, function (g) {
      var gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(0,0,0,.85)'); gr.addColorStop(0.5, 'rgba(0,0,0,.4)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    });
    var aoTex = ctex(8, 128, function (g, w, h) {
      var gr = g.createLinearGradient(0, h, 0, 0);
      gr.addColorStop(0, 'rgba(0,0,0,.7)'); gr.addColorStop(0.35, 'rgba(0,0,0,.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
    function shadowBlob(parent, w, d, x, y, z, op) {
      var m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: op || 0.8, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, y || 0.003, z); m.renderOrder = 1; parent.add(m); return m;
    }
    // franja de oclusión donde la pared toca el piso. (x,z)=base de la pared, (nx,nz)=normal hacia el ambiente
    var aoMat = new T.MeshBasicMaterial({ map: aoTex, transparent: true, opacity: 0.7, depthWrite: false, side: T.DoubleSide });
    function aoStrip(parent, len, x, z, nx, nz) {
      var g = new T.Group(); g.position.set(x, 0, z); g.rotation.y = Math.atan2(nx, nz); parent.add(g);
      var w = new T.Mesh(new T.PlaneGeometry(len, 0.45), aoMat); w.position.set(0, 0.225, 0.006); g.add(w);
      var f = new T.Mesh(new T.PlaneGeometry(len, 0.55), aoMat); f.rotation.x = Math.PI / 2; f.position.set(0, 0.005, 0.275); g.add(f);
      return g;
    }
    function ceilingLight(scene, x, z, len, width) {
      var l = new T.Mesh(new T.BoxGeometry(width || 0.22, 0.04, len), led(0xfff3e2));
      l.position.set(x, H - 0.03, z); scene.add(l);
      var halo = new T.Mesh(new T.PlaneGeometry((width || 0.22) * 6, len * 1.08), new T.MeshBasicMaterial({ map: stripGlowTex, color: 0xffe2bf, transparent: true, opacity: 0.25, blending: T.AdditiveBlending, depthWrite: false }));
      halo.rotation.x = Math.PI / 2; halo.position.set(x, H - 0.05, z); scene.add(halo);
      var refl = new T.Mesh(new T.PlaneGeometry((width || 0.22) * 5, len * 0.95), new T.MeshBasicMaterial({ map: stripGlowTex, color: 0xffd9b0, transparent: true, opacity: 0.12, blending: T.AdditiveBlending, depthWrite: false }));
      refl.rotation.x = -Math.PI / 2; refl.position.set(x, 0.006, z); scene.add(refl);
    }

    /* --- el carrito en primera persona (común a hall y pasillos) --- */
    var cartG = new T.Group(); camera.add(cartG);
    (function buildCart() {
      function V(x, y, z) { return new T.Vector3(x, y, z); }
      function rod(a, b, r, mat, seg) {
        var v = new T.Vector3().subVectors(b, a), len = v.length();
        var m = new T.Mesh(new T.CylinderGeometry(r, r, len, seg || 14), mat);
        m.position.copy(a).addScaledVector(v, 0.5);
        m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize());
        cartG.add(m); return m;
      }
      function ball(p, r, mat) { var s = new T.Mesh(new T.SphereGeometry(r, 16, 12), mat); s.position.copy(p); cartG.add(s); return s; }
      var hy = -0.43, hz = -0.74;
      // manija: grip negro acolchado, punteras naranjas, ZALUVO impreso
      rod(V(-0.52, hy, hz), V(0.52, hy, hz), 0.014, M.chrome);
      var gripM = new T.MeshStandardMaterial({ color: 0x141312, roughness: 0.42, metalness: 0.05, envMap: envMap, envMapIntensity: 0.55 });
      var sleeveM = new T.MeshStandardMaterial({ color: 0xff6a1f, emissive: 0xff4a00, emissiveIntensity: 0.9, roughness: 0.35, metalness: 0.05, envMap: envMap, envMapIntensity: 0.5 });
      rod(V(-0.37, hy, hz), V(0.37, hy, hz), 0.031, gripM, 32);
      [-1, 1].forEach(function (s) {
        rod(V(s * 0.37, hy, hz), V(s * 0.45, hy, hz), 0.034, sleeveM, 32);
        rod(V(s * 0.45, hy, hz), V(s * 0.47, hy, hz), 0.025, M.chrome, 24);
      });
      var logoT = ctex(512, 96, function (g, w, h) {
        if (BRAND.logotipo) { var lh = 70, lw = lh * BRAND.logotipo.width / BRAND.logotipo.height; g.drawImage(BRAND.logotipo, (w - lw) / 2, 13, lw, lh); }
      });
      var logoM = new T.Mesh(new T.PlaneGeometry(0.2, 0.0375), new T.MeshBasicMaterial({ map: logoT, transparent: true, toneMapped: false, depthWrite: false }));
      logoM.rotation.x = -0.52; logoM.position.set(0, hy + 0.0165, hz + 0.0275); cartG.add(logoM);
      var rimY = -0.5, bY = -0.9, zA = -1.02, zB = -1.98, rx = 0.47, bx = 0.4;
      [-1, 1].forEach(function (s) {
        rod(V(s * 0.52, hy, hz), V(s * rx, rimY, zA), 0.013, M.chrome);
        rod(V(s * rx, rimY, zA), V(s * rx, rimY, zB), 0.012, M.chrome);
        rod(V(s * rx, rimY, zA), V(s * bx, bY, zA - 0.06), 0.009, M.chrome);
        rod(V(s * rx, rimY, zB), V(s * bx, bY, zB + 0.06), 0.009, M.chrome);
        rod(V(s * bx, bY, zA - 0.06), V(s * bx, bY, zB + 0.06), 0.008, M.chrome);
        ball(V(s * rx, rimY, zA), 0.016, M.chrome); ball(V(s * rx, rimY, zB), 0.016, M.chrome);
      });
      rod(V(-rx, rimY, zA), V(rx, rimY, zA), 0.012, M.chrome);
      rod(V(-rx, rimY, zB), V(rx, rimY, zB), 0.012, M.chrome);
      // rejilla fina
      var wire = [];
      for (var t = 0; t <= 1.0001; t += 1 / 16) {
        var zz = zA + (zB - zA) * t, zb = zz + 0.06 * (1 - 2 * t);
        wire.push(-rx, rimY, zz, -bx, bY, zb, rx, rimY, zz, bx, bY, zb, -bx, bY, zb, bx, bY, zb);
      }
      for (var u = 0; u <= 1.0001; u += 1 / 14) {
        var xx = -rx + 2 * rx * u, xb = -bx + 2 * bx * u;
        wire.push(xx, rimY, zB, xb, bY, zB + 0.06, xx, rimY, zA, xb, bY, zA - 0.06, xb, bY, zA - 0.06, xb, bY, zB + 0.06);
      }
      for (var hh = 1; hh < 4; hh++) {
        var y = rimY + (bY - rimY) * hh / 4, xr = rx + (bx - rx) * hh / 4, za = zA - 0.06 * hh / 4, zb2 = zB + 0.06 * hh / 4;
        wire.push(-xr, y, za, xr, y, za, -xr, y, zb2, xr, y, zb2, -xr, y, za, -xr, y, zb2, xr, y, za, xr, y, zb2);
      }
      var wg = new T.BufferGeometry(); wg.setAttribute('position', new T.Float32BufferAttribute(wire, 3));
      cartG.add(new T.LineSegments(wg, new T.LineBasicMaterial({ color: 0xc9d3e2, transparent: true, opacity: 0.6 })));

      var cl = new T.PointLight(0xffffff, 0.8, 3, 2); cl.position.set(0, 0.2, -0.8); camera.add(cl);
    })();
    cartG.children.forEach(function (c) { c.visible = false; }); // el carrito se ve con la imagen (assets/ui/cart.webp)
    var basket = new T.Group(); cartG.add(basket);
    var drops = [];
    function basketAdd(pid, animate) {
      if (basket.children.length >= 16) return;
      var p = Z.findProduct(pid); if (!p) return;
      var m = productPlane(p, 0.3);
      var n = basket.children.length;
      var ty = -0.8 + Math.floor(n / 5) * 0.05;
      m.rotation.set(-1.1 + Math.random() * 0.3, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.6);
      m.position.set(-0.28 + Math.random() * 0.56, animate ? -0.25 : ty, -1.15 - Math.random() * 0.6);
      basket.add(m);
      if (animate) drops.push({ m: m, ty: ty, v: 0 });
    }
    function syncBasket() {
      while (basket.children.length) basket.remove(basket.children[0]);
      cart.forEach(function (i) { for (var q = 0; q < i.qty; q++) basketAdd(i.id, false); });
    }

    /* --- HALL DE PUERTAS: una puerta por colección + Gorras y Bolsos (apagadas) en las puntas --- */
    var UP = C.upcoming || [];
    var DOORS = [{ id: 'up-0', name: (UP[0] || 'Gorras').toUpperCase(), active: false, icon: 'cap' }]
      .concat(CATS.map(function (c) { return { id: c.id, name: c.name, active: true, col: c, icon: c.icon }; }))
      .concat([{ id: 'up-1', name: (UP[1] || 'Bolsos').toUpperCase(), active: false, icon: 'bag' }]);

    // íconos de línea dibujados en canvas (carteles, pills)
    function drawIcon(g, type, cx, cy, s, col) {
      g.save(); g.translate(cx, cy); g.scale(s / 100, s / 100);
      g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath();
      if (type === 'city') { g.rect(-44, -10, 26, 52); g.rect(-14, -42, 30, 84); g.rect(20, -22, 24, 64); g.moveTo(-2, -28); g.lineTo(4, -28); g.moveTo(-2, -12); g.lineTo(4, -12); g.moveTo(-2, 4); g.lineTo(4, 4); }
      else if (type === 'sun') { g.arc(0, -6, 22, 0, Math.PI * 2); for (var a = 0; a < 8; a++) { var r = a * Math.PI / 4; g.moveTo(Math.cos(r) * 32, -6 + Math.sin(r) * 32); g.lineTo(Math.cos(r) * 44, -6 + Math.sin(r) * 44); } g.moveTo(-46, 40); g.quadraticCurveTo(-23, 28, 0, 40); g.quadraticCurveTo(23, 52, 46, 40); }
      else if (type === 'cup') { g.moveTo(-32, -16); g.lineTo(-26, 38); g.lineTo(22, 38); g.lineTo(28, -16); g.closePath(); g.moveTo(28, -2); g.quadraticCurveTo(50, -2, 44, 16); g.quadraticCurveTo(38, 26, 24, 24); g.moveTo(-12, -30); g.quadraticCurveTo(-4, -38, -12, -46); g.moveTo(6, -30); g.quadraticCurveTo(14, -38, 6, -46); }
      else if (type === 'wave') { g.moveTo(-46, 10); g.bezierCurveTo(-30, -40, 10, -40, 14, -6); g.bezierCurveTo(4, -14, -6, -4, 4, 6); g.moveTo(-46, 32); g.quadraticCurveTo(-23, 18, 0, 32); g.quadraticCurveTo(23, 46, 46, 32); }
      else if (type === 'cliff') { g.moveTo(-46, 40); g.lineTo(-16, -30); g.lineTo(-2, -6); g.lineTo(12, -24); g.lineTo(46, 40); g.closePath(); g.moveTo(-46, 40); g.lineTo(46, 40); }
      else if (type === 'bolt') { g.moveTo(8, -46); g.lineTo(-24, 6); g.lineTo(0, 6); g.lineTo(-8, 46); g.lineTo(24, -8); g.lineTo(0, -8); g.closePath(); }
      else if (type === 'cap') { g.moveTo(-36, 12); g.bezierCurveTo(-36, -40, 30, -40, 30, 12); g.closePath(); g.moveTo(30, 12); g.lineTo(50, 18); g.moveTo(-3, -26); g.lineTo(-3, -30); }
      else if (type === 'bag') { g.rect(-34, -14, 68, 58); g.moveTo(-16, -14); g.lineTo(-16, -26); g.bezierCurveTo(-16, -46, 16, -46, 16, -26); g.lineTo(16, -14); }
      else { g.moveTo(-46, -8); g.lineTo(46, -8); g.rect(-42, -8, 34, 26); g.rect(8, -8, 34, 26); }
      g.stroke(); g.restore();
    }
    function wrapText(g, txt, x, y, maxW, lh, maxLines) {
      var words = txt.split(' '), line = '', n = 0;
      for (var i = 0; i < words.length; i++) {
        var t = line ? line + ' ' + words[i] : words[i];
        if (g.measureText(t).width > maxW && line) { g.fillText(line, x, y + n * lh); n++; line = words[i]; if (maxLines && n >= maxLines) return n; }
        else line = t;
      }
      if (line) { g.fillText(line, x, y + n * lh); n++; }
      return n;
    }
    // cartel de pie (caballete) con la explicación de la colección
    function signTexture(c) {
      return ctex(640, 900, function (g, w, h) {
        g.fillStyle = '#121010'; rrect(g, 0, 0, w, h, 34); g.fill();
        var gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,.05)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; rrect(g, 0, 0, w, h, 34); g.fill();
        g.save(); g.shadowColor = 'rgba(255,122,40,.9)'; g.shadowBlur = 24;
        g.strokeStyle = '#ff7a2a'; g.lineWidth = 7; rrect(g, 14, 14, w - 28, h - 28, 26); g.stroke(); g.restore();
        g.textAlign = 'center';
        drawIcon(g, c.icon, w / 2, 120, 92, '#f6efe6');
        g.fillStyle = '#ff8a3d'; g.font = '800 26px Montserrat, sans-serif';
        g.fillText(('COLECCIÓN ' + c.num).split('').join(String.fromCharCode(8202)), w / 2, 222);
        g.fillStyle = '#fbf6ef'; var fs = fitText(g, c.name, w - 100, 92, '900');
        g.fillText(c.name, w / 2, 222 + fs + 6);
        var y = 222 + fs + 56;
        g.fillStyle = 'rgba(246,239,230,.62)'; g.font = '700 23px Montserrat, sans-serif';
        g.fillText(c.segment.toUpperCase(), w / 2, y);
        y += 62;
        g.fillStyle = '#ff8a3d'; g.font = 'italic 800 34px Montserrat, sans-serif';
        y += wrapText(g, c.slogan, w / 2, y, w - 110, 42, 2) * 42 + 18;
        g.fillStyle = 'rgba(246,239,230,.86)'; g.font = '500 27px Montserrat, sans-serif';
        wrapText(g, c.desc, w / 2, y, w - 120, 38, 6);
        g.fillStyle = '#ff7a2a'; g.fillRect(w / 2 - 44, h - 70, 88, 6);
      });
    }
    // gradiente cónico para la luz de los apliques sobre la pared
    var coneTex = ctex(128, 256, function (g, w, h) {
      var gr = g.createRadialGradient(w / 2, 0, 2, w / 2, 0, h);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.moveTo(w / 2 - 6, 0); g.lineTo(w / 2 + 6, 0); g.lineTo(w, h); g.lineTo(0, h); g.closePath(); g.fill();
    });

    var vitTex = ctex(160, 512, function (g, w, h) {
      g.fillStyle = '#0d0b0a'; g.fillRect(0, 0, w, h);
      var rg = g.createRadialGradient(w * 0.55, h * 0.4, 4, w * 0.55, h * 0.4, h * 0.55);
      rg.addColorStop(0, 'rgba(255,190,130,.55)'); rg.addColorStop(0.35, 'rgba(160,95,50,.25)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg; g.fillRect(0, 0, w, h);
      var top = g.createLinearGradient(0, 0, 0, h * 0.25); top.addColorStop(0, 'rgba(255,220,180,.35)'); top.addColorStop(1, 'rgba(255,220,180,0)');
      g.fillStyle = top; g.fillRect(0, 0, w, h * 0.25);
    });
    var vitOffTex = ctex(16, 64, function (g, w, h) { g.fillStyle = '#080706'; g.fillRect(0, 0, w, h); });
    var reflTex = ctex(160, 512, function (g, w, h) {
      g.save(); g.translate(w / 2, h / 2); g.rotate(-0.5);
      var b = g.createLinearGradient(-60, 0, 60, 0);
      b.addColorStop(0, 'rgba(255,255,255,0)'); b.addColorStop(0.45, 'rgba(255,255,255,.22)'); b.addColorStop(0.5, 'rgba(255,255,255,.5)'); b.addColorStop(0.55, 'rgba(255,255,255,.22)'); b.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = b; g.fillRect(-60, -h, 120, h * 2);
      var b2 = g.createLinearGradient(70, 0, 100, 0); b2.addColorStop(0, 'rgba(255,255,255,0)'); b2.addColorStop(0.5, 'rgba(255,255,255,.18)'); b2.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = b2; g.fillRect(70, -h, 30, h * 2);
      g.restore();
    });
    var innerShadowTex = ctex(160, 512, function (g, w, h) {
      [[0, 0, 22, 0, 'x'], [w, 0, w - 22, 0, 'x'], [0, 0, 0, 30, 'y'], [0, h, 0, h - 30, 'y']].forEach(function (e) {
        var gr = g.createLinearGradient(e[0], e[1], e[2], e[3]); gr.addColorStop(0, 'rgba(0,0,0,.85)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
      });
    });
    var frameBlack = new T.MeshStandardMaterial({ color: 0x0e0e0f, roughness: 0.35, metalness: 0.6, envMap: envMap, envMapIntensity: 0.9 });
    var hall = (function buildHall() {
      var scene = new T.Scene();
      scene.background = new T.Color(BG);
      scene.fog = new T.Fog(BG, 18, 60);
      var WZ = -6, SPX = 3.25, n = DOORS.length, HH = 5.4, WW = 32;
      var carpetTex = ctex(512, 512, function (g, w, h) {
        g.fillStyle = '#4d4640'; g.fillRect(0, 0, w, h);
        var id = g.getImageData(0, 0, w, h), dd = id.data;
        for (var q = 0; q < dd.length; q += 4) {
          var px = (q / 4) % w, py = Math.floor(q / 4 / w);
          var loop = ((px + py) % 4 < 2 ? 6 : -6) + ((px - py + 512) % 6 < 3 ? 3 : -3); // trama de bucle fino
          var n = (Math.random() - 0.5) * 22 + loop;
          dd[q] += n; dd[q + 1] += n * 0.95; dd[q + 2] += n * 0.9;
        }
        g.putImageData(id, 0, 0);
      });
      carpetTex.wrapS = carpetTex.wrapT = T.RepeatWrapping;
      var hFloor = new T.MeshStandardMaterial({ map: carpetTex, roughness: 1, metalness: 0, color: 0xffffff });
      var floor = new T.Mesh(WP(WW, 18, 0, 0, 0.9), hFloor);
      floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, WZ + 9); floor.userData.isFloor = true; scene.add(floor);
      // pared de listones de nogal con huecos reales para cada puerta
      var DW = 2.01, DH = 3.44, DK = DW / 2.2, xs = DOORS.map(function (d, i) { return (i - (n - 1) / 2) * SPX; });
      function wallPiece(x0, x1, y0, y1) {
        if (x1 - x0 < 0.001 || y1 - y0 < 0.001) return;
        var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        var m = new T.Mesh(WP(x1 - x0, y1 - y0, cx, cy, 2), MAT.walnut);
        m.position.set(cx, cy, WZ - 0.1); scene.add(m);
      }
      wallPiece(-WW / 2, WW / 2, DH, 8);
      // zócalo LED naranja (por tramos, entre puertas) + su luz sobre pared y piso
      var baseGlowW = new T.MeshBasicMaterial({ map: aoTex, color: 0xff8a3d, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false });
      var baseGlowF = new T.MeshBasicMaterial({ map: aoTex, color: 0xff7a2a, transparent: true, opacity: 0.4, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
      function baseLed(x0, x1) {
        var L = x1 - x0, cx = (x0 + x1) / 2; if (L < 0.05) return;
        var strip = new T.Mesh(new T.BoxGeometry(L, 0.018, 0.02), led(0xffa060)); strip.position.set(cx, 0.03, WZ - 0.08); scene.add(strip);
        var gw = new T.Mesh(new T.PlaneGeometry(L, 0.9), baseGlowW); gw.position.set(cx, 0.45, WZ - 0.09); scene.add(gw);
        var gf = new T.Mesh(new T.PlaneGeometry(L, 0.9), baseGlowF); gf.rotation.x = Math.PI / 2; gf.position.set(cx, 0.007, WZ - 0.1 + 0.45); scene.add(gf);
      }
      var cx = -WW / 2, lx = -WW / 2;
      xs.forEach(function (x) {
        wallPiece(cx, x - DW / 2, 0, DH);
        baseLed(lx, x - DW / 2 - 0.14);
        cx = x + DW / 2; lx = cx + 0.14;
      });
      wallPiece(cx, WW / 2, 0, DH);
      baseLed(lx, WW / 2);
      var ceil = new T.Mesh(WP(WW, 18, 0, 0, 2.4), MAT.ceil);
      ceil.rotation.x = Math.PI / 2; ceil.position.set(0, HH, WZ + 9); scene.add(ceil);
      for (var k = -4; k <= 4; k++) {
        var st = new T.Mesh(new T.BoxGeometry(0.07, 0.03, 16), led(0xffdcb4)); st.position.set(k * 2.6, HH - 0.03, 0); scene.add(st);
        var hl = new T.Mesh(new T.PlaneGeometry(0.5, 16.5), new T.MeshBasicMaterial({ map: stripGlowTex, color: 0xffb070, transparent: true, opacity: 0.22, blending: T.AdditiveBlending, depthWrite: false }));
        hl.rotation.x = Math.PI / 2; hl.position.set(k * 2.6, HH - 0.05, 0); scene.add(hl);
        var rf = new T.Mesh(new T.PlaneGeometry(0.6, 14), new T.MeshBasicMaterial({ map: stripGlowTex, color: 0xffc58a, transparent: true, opacity: 0.06, blending: T.AdditiveBlending, depthWrite: false }));
        rf.rotation.x = -Math.PI / 2; rf.position.set(k * 2.6, 0.006, 0); // alfombra: sin reflejos
      }
      // slogan sobre las puertas
      var slog = ctex(2048, 120, function (g, w, h) {
        g.textAlign = 'center'; g.fillStyle = 'rgba(243,236,226,.95)'; g.font = '600 50px Montserrat, sans-serif';
        g.fillText('NO INVENTAMOS PRODUCTOS. LOS HACEMOS DESEABLES.'.split('').join(String.fromCharCode(8202, 8202)), w / 2, 80);
      });
      var slogM = new T.Mesh(new T.PlaneGeometry(13, 0.76), new T.MeshBasicMaterial({ map: slog, transparent: true, toneMapped: false, opacity: 0.5, depthWrite: false }));
      slogM.position.set(0, 4.72, WZ - 0.05); scene.add(slogM);
      scene.add(new T.HemisphereLight(0xfff0de, 0x2a2420, 0.4));
      scene.add(new T.AmbientLight(0xfff4e8, 0.1));
      scene.environment = null;
      var oakOff = MAT.oak.clone(); oakOff.color = new T.Color(0x6e655c);
      var doorGlass = MAT.glass.clone(); doorGlass.opacity = 0.1; doorGlass.envMapIntensity = 2.2;
      var doors = [], clickable = [];
      DOORS.forEach(function (d, i) {
        var x = xs[i], col = d.col;
        // marco de metal bronce oscuro
        [-1, 1].forEach(function (f) {
          var post = new T.Mesh(new T.BoxGeometry(0.09, 3.53, 0.26), MAT.bronze); post.position.set(x + f * (DW / 2 + 0.045), 1.765, WZ); scene.add(post);
        });
        var beam = new T.Mesh(new T.BoxGeometry(DW + 0.18, 0.09, 0.26), MAT.bronze); beam.position.set(x, 3.485, WZ); scene.add(beam);
        if (!d.active) { // sin pasillo detrás: un fondo oscuro
          var back = new T.Mesh(new T.PlaneGeometry(DW, 3.44), new T.MeshBasicMaterial({ color: 0x0b0a09 }));
          back.position.set(x, 1.72, WZ - 0.3); scene.add(back);
        }
        var cat = d.active ? byCat(d.id) : [];
        var feat = cat.filter(function (p) { return p.featured; })[0] || cat[0];
        // HOJA: roble, con mirilla vertical (adentro se ve un lente de la colección)
        var pivot = new T.Group(); pivot.position.set(x - DW / 2, 0, WZ + 0.06); pivot.scale.x = DK; scene.add(pivot); // hoja más finita
        var parts = [], dm = d.active ? MAT.oak : oakOff;
        var DIMG = d.active && col.door; // puerta diseñada (imagen) para esta colección
        if (DIMG) {
          // hoja completa con la imagen de frente; atrás y cantos en madera del mismo tono
          var dTex = loader.load(tex(col.door)); dTex.encoding = T.sRGBEncoding; dTex.anisotropy = maxAniso;
          var faceM = new T.MeshStandardMaterial({ map: dTex, emissive: 0xffffff, emissiveMap: dTex, emissiveIntensity: 0.45, roughness: 0.55, envMap: envMap, envMapIntensity: 0.25 });
          var backM = MAT.oak.clone(); backM.color = new T.Color(0xd99a5c);
          var leaf = new T.Mesh(new T.BoxGeometry(2.2, 3.44, 0.07), [backM, backM, backM, backM, faceM, backM]);
          leaf.position.set(1.1, 1.72, 0); pivot.add(leaf); parts.push(leaf);
        } else {
          function slab(w, h, px, py) {
            var geo = new T.BoxGeometry(w, h, 0.07), uv = geo.attributes.uv; // veta a escala real (1 textura = 1.4 m)
            for (var q = 0; q < uv.count; q++) uv.setXY(q, (uv.getX(q) * w + px) / 1.4, (uv.getY(q) * h + py) / 1.4);
            var m = new T.Mesh(geo, dm); m.position.set(px, py, 0); pivot.add(m); parts.push(m); return m;
          }
          var gx0 = 0.26, gx1 = 0.66, gy0 = 1.05, gy1 = 3.0, gcx = (gx0 + gx1) / 2, gcy = (gy0 + gy1) / 2, gw = gx1 - gx0, gh = gy1 - gy0;
          slab(2.2, gy0, 1.1, gy0 / 2);
          slab(2.2, 3.44 - gy1, 1.1, (3.44 + gy1) / 2);
          slab(gx0, gh, gx0 / 2, gcy);
          slab(2.2 - gx1, gh, (2.2 + gx1) / 2, gcy);
          // VITRINA en la mirilla: fondo retroiluminado, lente adentro, vidrio con reflejo y marco negro hundido
          var vit = new T.Mesh(new T.PlaneGeometry(gw, gh), new T.MeshBasicMaterial({ map: d.active ? vitTex : vitOffTex, toneMapped: false }));
          vit.position.set(gcx, gcy, -0.03); pivot.add(vit);
          if (feat) {
            var pp = productPlane(feat, 0.8); pp.position.set(gcx + 0.17, 2.15, -0.012); pp.rotation.set(0, 0, 0.12); pivot.add(pp);
          }
          var refl = new T.Mesh(new T.PlaneGeometry(gw, gh), new T.MeshBasicMaterial({ map: reflTex, transparent: true, opacity: d.active ? 0.55 : 0.3, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }));
          refl.position.set(gcx, gcy, 0.02); pivot.add(refl);
          var gl = new T.Mesh(new T.PlaneGeometry(gw, gh), doorGlass); gl.position.set(gcx, gcy, 0.019); pivot.add(gl); parts.push(gl);
          // marco interior negro (bisel): 4 listones con profundidad
          [[gw + 0.06, 0.035, gcx, gy0 - 0.012], [gw + 0.06, 0.035, gcx, gy1 + 0.012], [0.035, gh + 0.06, gx0 - 0.012, gcy], [0.035, gh + 0.06, gx1 + 0.012, gcy]].forEach(function (b) {
            var m = new T.Mesh(new T.BoxGeometry(b[0], b[1], 0.1), frameBlack); m.position.set(b[2], b[3], 0); pivot.add(m);
          });
          // sombra interior en el borde del vidrio
          var inS = new T.Mesh(new T.PlaneGeometry(gw, gh), new T.MeshBasicMaterial({ map: innerShadowTex, transparent: true, depthWrite: false }));
          inS.position.set(gcx, gcy, 0.0); pivot.add(inS);
          var bar = new T.Mesh(new T.CylinderGeometry(0.016, 0.016, 1.3, 16), MAT.steel); bar.position.set(1.95, 1.45, 0.11); pivot.add(bar);
          [0.85, 2.05].forEach(function (y) { var s2 = new T.Mesh(new T.CylinderGeometry(0.01, 0.01, 0.08, 10), MAT.steel); s2.rotation.x = Math.PI / 2; s2.position.set(1.95, y, 0.07); pivot.add(s2); });
          // placa de metal grabada
          var plq = ctex(720, 240, function (g, w, h) {
            var gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#d9d6d0'); gr.addColorStop(0.5, '#b9b6b0'); gr.addColorStop(1, '#cfccc6');
            g.fillStyle = gr; g.fillRect(0, 0, w, h);
            for (var yy = 0; yy < h; yy += 2) { g.fillStyle = 'rgba(255,255,255,' + (Math.random() * 0.06) + ')'; g.fillRect(0, yy, w, 1); }
            var tg = d.active ? (col.tag || col.segment).toUpperCase() : 'RENOVANDO STOCK';
            g.textAlign = 'center'; g.fillStyle = '#1d1b19'; var fz = fitText(g, tg, w - 60, 64, '900');
            g.fillText(tg, w / 2, 120 + fz * 0.35);
          });
          var plM = new T.MeshStandardMaterial({ map: plq, metalness: 0.75, roughness: 0.32, envMap: envMap, envMapIntensity: 1, color: d.active ? 0xffffff : 0x8a847c });
          var plate = new T.Mesh(new T.BoxGeometry(0.84, 0.28, 0.012), [MAT.steel, MAT.steel, MAT.steel, MAT.steel, plM, MAT.steel]);
          plate.position.set(1.28, 1.62, 0.042); pivot.add(plate); parts.push(plate);
        }
        // título grande sobre la puerta
        var title = ctex(1400, 320, function (g, w, h) {
          g.textAlign = 'center';
          g.fillStyle = d.active ? '#ff8a3d' : 'rgba(170,160,148,.6)'; g.font = '800 40px Montserrat, sans-serif';
          g.fillText((d.active ? 'COLECCIÓN ' + col.num : 'RENOVANDO STOCK').split('').join(String.fromCharCode(8202, 8202)), w / 2, 62);
          if (d.active) { g.shadowColor = 'rgba(255,190,130,.55)'; g.shadowBlur = 36; }
          g.fillStyle = d.active ? '#fdf8f1' : 'rgba(150,140,128,.55)'; var fs = fitText(g, d.name, w - 120, 190, '900');
          g.fillText(d.name, w / 2, 90 + fs * 0.92);
        });
        var titleM = new T.Mesh(new T.PlaneGeometry(3.0, 0.685), new T.MeshBasicMaterial({ map: title, transparent: true, toneMapped: false, depthWrite: false }));
        titleM.position.set(x, 3.98, WZ - 0.04); scene.add(titleM);
        var rec = { d: d, x: x, pivot: pivot, open: 0, target: 0, shake: 0, focus: 0 };
        if (d.active) {
          // luz bajo la puerta + charco cálido
          var th = new T.Mesh(new T.BoxGeometry(DW - 0.1, 0.012, 0.02), led(0xffa060)); th.position.set(x, 0.008, WZ + 0.12); scene.add(th);
          var pool = new T.Mesh(new T.PlaneGeometry(3.0, 1.6), new T.MeshBasicMaterial({ map: glowTex, color: 0xff8a3d, transparent: true, opacity: 0.32, blending: T.AdditiveBlending, depthWrite: false }));
          pool.rotation.x = -Math.PI / 2; pool.position.set(x, 0.009, WZ + 0.55); scene.add(pool);
          var L = new T.PointLight(0xffc893, 0.9, 7, 2); L.position.set(x, 4.0, WZ + 2.0); scene.add(L); rec.light = L;
        } else {
          // faja cruzada PRÓXIMAMENTE
          var tape = ctex(1024, 150, function (g, w, h) {
            g.fillStyle = '#16130f'; g.fillRect(0, 0, w, h);
            g.fillStyle = '#ff7a2a'; g.fillRect(0, 0, w, 12); g.fillRect(0, h - 12, w, 12);
            g.fillStyle = '#f3ece2'; g.textAlign = 'center'; g.font = '900 72px Montserrat, sans-serif';
            fitText(g, 'ESTAMOS RENOVANDO STOCK', w - 60, 62, '900'); g.fillText('ESTAMOS RENOVANDO STOCK', w / 2, 98);
          });
          var tM = new T.MeshStandardMaterial({ map: tape, roughness: 0.6, envMap: envMap, envMapIntensity: 0.3 });
          var band = new T.Mesh(new T.BoxGeometry(2.75, 0.4, 0.012), [MAT.charcoal, MAT.charcoal, MAT.charcoal, MAT.charcoal, tM, MAT.charcoal]);
          band.position.set(1.1, 1.85, 0.075); band.rotation.z = 0.5; pivot.add(band); parts.push(band);
        }
        shadowBlob(scene, DW + 0.7, 0.5, x, 0.004, WZ + 0.1, 0.55);
        parts.forEach(function (m) { m.userData = { door: i }; clickable.push(m); });
        doors.push(rec);
      });
      var root = new T.Group();
      scene.children.slice().forEach(function (c) { if (!(c.isHemisphereLight || c.isAmbientLight)) root.add(c); });
      scene.add(root);
      var copy = root.clone(); copy.visible = false; scene.add(copy);
      // la copia del hall (salida por el fondo) se superpone con el piso del pasillo: se baja apenas para que no "titile"
      copy.traverse(function (o) { if (o.userData && o.userData.isFloor) o.position.y = -0.02; });
      return { scene: scene, doors: doors, clickable: clickable, WZ: WZ, copy: copy };
    })();

    /* --- PÓSTER de cada tótem (01, 02, 03…) --- */
    function posterTexture(p, num) {
      return ctex(768, 1152, function (g, w, h) {
        var base = g.createLinearGradient(0, 0, 0, h);
        base.addColorStop(0, '#0f1e38'); base.addColorStop(1, '#060a14');
        g.fillStyle = base; g.fillRect(0, 0, w, h);
        // banda diagonal de color
        g.save(); g.translate(w / 2, h * 0.42); g.rotate(-0.42);
        var band = g.createLinearGradient(-w, 0, w, 0);
        band.addColorStop(0, hexA(p.color, 0)); band.addColorStop(0.5, hexA(p.color, 0.55)); band.addColorStop(1, hexA(p.color, 0));
        g.fillStyle = band; g.fillRect(-w * 1.2, -150, w * 2.4, 300);
        g.fillStyle = 'rgba(255,106,43,.9)'; g.fillRect(-w * 1.2, 168, w * 2.4, 10);
        g.restore();
        var rg = g.createRadialGradient(w / 2, h * 0.42, 20, w / 2, h * 0.42, w * 0.7);
        rg.addColorStop(0, hexA(p.color, 0.45)); rg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = rg; g.fillRect(0, 0, w, h);
        // número gigante
        g.textAlign = 'right'; g.font = '900 330px Montserrat, sans-serif';
        g.lineWidth = 3; g.strokeStyle = 'rgba(243,241,236,.28)'; g.strokeText(pad(num), w - 30, 330);
        // logo + código
        g.textAlign = 'left'; drawLogo(g, 'logotipo', 48, 56, 190);
        g.font = '700 22px Montserrat, sans-serif'; g.fillStyle = 'rgba(243,241,236,.6)';
        g.fillText(p.code + '  ·  ' + catName(p.collection).toUpperCase(), 48, 132);
        // producto
        var im = PIMG[p.id]; if (im && !Z.inStock(p)) im = grayCanvas(im);
        if (im) { g.save(); g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 60; g.shadowOffsetY = 40; var iw = w * 0.94, ih = iw * im.height / im.width; g.drawImage(im, (w - iw) / 2, h * 0.47 - ih / 2, iw, ih); g.restore(); }
        // nombre + precio
        g.fillStyle = '#F3F1EC';
        var fs = fitText(g, p.name.toUpperCase(), w - 96, 120, '900');
        g.fillText(p.name.toUpperCase(), 48, h * 0.78);
        g.font = '500 24px Montserrat, sans-serif'; g.fillStyle = 'rgba(243,241,236,.7)';
        g.fillText('Colección ' + catName(p.collection), 48, h * 0.78 + 44);
        g.fillStyle = Z.inStock(p) ? '#FF6A2B' : '#5a5a5a'; rrect(g, 48, h * 0.86, 290, 86, 43); g.fill();
        g.fillStyle = '#fff'; g.font = '800 44px Montserrat, sans-serif'; g.fillText(Z.inStock(p) ? fmt(p.price) : 'SIN STOCK', 76, h * 0.86 + 58);
        var best = (C.packs || [])[0];
        g.font = '800 26px Montserrat, sans-serif'; g.fillStyle = '#F3F1EC'; g.textAlign = 'right';
        if (best) g.fillText(best.units + ' por ' + fmt(best.price), w - 48, h * 0.86 + 40);
        g.font = '500 18px Montserrat, sans-serif'; g.fillStyle = 'rgba(243,241,236,.6)';
        g.fillText('mezclando modelos', w - 48, h * 0.86 + 66);
        g.strokeStyle = 'rgba(243,241,236,.18)'; g.lineWidth = 3; g.strokeRect(18, 18, w - 36, h - 36);
      });
    }

    /* --- PASILLO por categoría --- */
    var aisles = {};
    /* --- SHOWROOM: materiales del pasillo (paneles bronce, porcelanato, techo claro, estantes negros) --- */
    var SHOW = (function () {
      function shade(hex, f) { var n = parseInt(hex.slice(1), 16), r = Math.min(255, ((n >> 16) & 255) * f), gg = Math.min(255, ((n >> 8) & 255) * f), b = Math.min(255, (n & 255) * f); return 'rgb(' + (r | 0) + ',' + (gg | 0) + ',' + (b | 0) + ')'; }
      function canvasTex(w, h, draw) { var t = ctex(w, h, draw); t.wrapS = t.wrapT = T.RepeatWrapping; return t; }
      // paneles verticales: 4 por tile (2.4 m) en bronce oscuro / champagne / marrón metalizado, juntas negras finas
      var tones = ['#5a4430', '#7d6648', '#4a3828', '#6c5639'];
      var panel = canvasTex(1024, 256, function (g, w, h) {
        var pw = w / 4;
        for (var i = 0; i < 4; i++) {
          var gr = g.createLinearGradient(i * pw, 0, (i + 1) * pw, 0);
          gr.addColorStop(0, tones[i]); gr.addColorStop(0.5, shade(tones[i], 1.12)); gr.addColorStop(1, shade(tones[i], 0.9));
          g.fillStyle = gr; g.fillRect(i * pw, 0, pw, h);
          for (var k = 0; k < 900; k++) { g.fillStyle = 'rgba(255,255,255,' + (Math.random() * 0.025) + ')'; g.fillRect(i * pw + Math.random() * pw, Math.random() * h, 1, 2 + Math.random() * 10); }
          g.fillStyle = '#0a0908'; g.fillRect(i * pw, 0, 5, h);
        }
      });
      var wall = new T.MeshStandardMaterial({ map: panel, metalness: 0.55, roughness: 0.42, envMap: envMap, envMapIntensity: 0.9 });
      // porcelanato gran formato (1.2 x 1.2 m) gris topo cálido, mate, juntas discretas
      // porcelanato gran formato (1.2 x 2.4 m) gris topo, pulido brillante, juntas finas color bronce
      var tile = canvasTex(512, 1024, function (g, w, h) {
        g.fillStyle = '#5a5047'; g.fillRect(0, 0, w, h);
        for (var k = 0; k < 60; k++) { var rg = g.createRadialGradient(Math.random() * w, Math.random() * h, 0, Math.random() * w, Math.random() * h, 60 + Math.random() * 160); rg.addColorStop(0, 'rgba(255,240,220,.035)'); rg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = rg; g.fillRect(0, 0, w, h); }
        var id = g.getImageData(0, 0, w, h), d = id.data;
        for (var i = 0; i < d.length; i += 4) { var n = (Math.random() - 0.5) * 6; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
        g.putImageData(id, 0, 0);
        g.fillStyle = '#a9875a'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h);
      });
      var floor = new T.MeshStandardMaterial({ map: tile, roughness: 0.14, metalness: 0.1, envMap: envMap, envMapIntensity: 1.5 });
      var ceil = new T.MeshStandardMaterial({ color: 0xece6dd, roughness: 0.92, envMap: envMap, envMapIntensity: 0.15, emissive: 0x2a241e, emissiveIntensity: 0.6 });
      var black = new T.MeshStandardMaterial({ color: 0x0d0d0e, roughness: 0.4, metalness: 0.5, envMap: envMap, envMapIntensity: 0.7 });
      return { wall: wall, floor: floor, ceil: ceil, black: black, orange: led(0xff6a1f) };
    })();

    function buildAisle(catId) {
      var scene = new T.Group(); // el pasillo vive en el mismo mundo que el hall, detrás de su puerta
      var HALF = 2.8, SP = 5.2, Z0 = -4;
      var list = byCat(catId);
      // sala chica: solo los modelos de la colección, sin repetir. Cada estación: tótem (con su back) de un lado y estantes del otro
      var SEC = 5.6, SHELF_Z = -2.4; // cada sección: tótem destacado (derecha) + pared de estantes (izquierda)
      var sections = groupsOf(catId).map(function (g, k) {
        var gl = byGroup(g.id), ord = gl.filter(function (p) { return p.featured; }).concat(gl.filter(function (p) { return !p.featured; }));
        return { g: g, hero: ord[0], rest: ord.slice(1), z: SHELF_Z - k * SEC };
      }).filter(function (x) { return x.hero; });
      // SALA CAMPAÑA (prueba en GÜEMES): sala corta, exhibición en la pared izquierda y panel de campaña a la derecha
      var colc = catOf(catId), CAMP = colc && colc.layout === 'campaign';
      if (CAMP) { var all = byCat(catId); sections = [{ g: colc, hero: all[0], rest: all, z: -1.6, one: true }]; }
      var stations = sections.map(function (x) { return { z: x.z, side: 1, p: x.hero, skip: CAMP }; });
      var N = stations.length;
      var zEnd = CAMP ? -6.4 : stations[N - 1].z - 7.1, zFront = 8;
      var LEN = zFront - zEnd, zMid = (zFront + zEnd) / 2;
      var clickable = [], floaters = [], shelfIdx = 0;

      var floor = new T.Mesh(WP(HALF * 2, LEN, HALF, 0, 2.4), SHOW.floor);
      floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, zMid); scene.add(floor);
      var ceil = new T.Mesh(new T.PlaneGeometry(HALF * 2, LEN), SHOW.ceil);
      ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, zMid); scene.add(ceil);
      var wm = SHOW.black, PW = 0.6, CH = 0.045; // ancho de panel y del canal negro entre paneles
      var panelMats = ['#3e2f1f', '#4a3a27', '#36291b', '#443423'].map(function (c) { return new T.MeshStandardMaterial({ color: new T.Color(c), metalness: 0.65, roughness: 0.34, envMap: envMap, envMapIntensity: 0.6 }); });
      [-1, 1].forEach(function (s) {
        var w = new T.Mesh(new T.PlaneGeometry(LEN, H), wm);
        w.rotation.y = -s * Math.PI / 2; w.position.set(s * HALF, H / 2, zMid); scene.add(w);
        for (var pz = zFront, k = 0; pz > zEnd + 0.01; pz -= PW, k++) {
          var pwid = Math.min(PW, pz - zEnd) - CH;
          var pnl = new T.Mesh(new T.BoxGeometry(0.03, H, pwid), panelMats[(k * 7 + (s > 0 ? 2 : 0)) % 4]);
          pnl.position.set(s * (HALF - 0.015), H / 2, pz - CH / 2 - pwid / 2); scene.add(pnl);
        }
        aoStrip(scene, LEN, s * HALF, zMid, -s, 0);
        // zócalo negro con un filo naranja ZALUVO (acento discreto)
        var sk = new T.Mesh(new T.BoxGeometry(0.03, 0.09, LEN), SHOW.black); sk.position.set(s * (HALF - 0.015), 0.045, zMid); scene.add(sk);
        var ol = new T.Mesh(new T.BoxGeometry(0.005, 0.006, LEN), SHOW.orange); ol.position.set(s * (HALF - 0.032), 0.092, zMid); scene.add(ol);
        // riel negro longitudinal en el techo con spots orientados a la pared
        var rail = new T.Mesh(new T.BoxGeometry(0.11, 0.05, LEN - 0.4), SHOW.black); rail.position.set(s * 1.25, H - 0.025, zMid); scene.add(rail);
        for (var rz = zFront - 1.5; rz > zEnd + 1; rz -= 1.4) {
          var spot = new T.Group(); spot.position.set(s * 1.25, H - 0.05, rz); spot.rotation.z = s * 0.55; scene.add(spot);
          var can = new T.Mesh(new T.CylinderGeometry(0.045, 0.045, 0.14, 16), SHOW.black); can.position.y = -0.08; spot.add(can);
          var lens = new T.Mesh(new T.CircleGeometry(0.036, 16), led(0xfff0d8)); lens.position.y = -0.151; lens.rotation.x = Math.PI / 2; spot.add(lens);
        }
      });
      // pared de entrada (vista desde adentro) con el hueco de la puerta
      var fw = SHOW.wall;
      [[-HALF, -1.005, 0, 3.44], [1.005, HALF, 0, 3.44], [-HALF, HALF, 3.44, H]].forEach(function (r) {
        var m = new T.Mesh(WP(r[1] - r[0], r[3] - r[2], (r[0] + r[1]) / 2, (r[2] + r[3]) / 2, 2.4), fw);
        m.rotation.y = Math.PI; m.position.set((r[0] + r[1]) / 2, (r[2] + r[3]) / 2, zFront); scene.add(m);
      });

      stations.forEach(function (st, i) {
        if (st.skip) return;
        var s = st.side, p = st.p, z = st.z;
        // TÓTEM
        var totem = new T.Group();
        totem.position.set(s * 2.1, 0, z - 0.2);
        totem.rotation.y = -s * 1.05;
        scene.add(totem);
        var plinth = new T.Mesh(new T.BoxGeometry(1.3, 0.1, 0.5), MAT.bronze); plinth.position.y = 0.05; totem.add(plinth); shadowBlob(totem, 1.9, 0.9, 0, 0.004, 0, 0.75);
        var body = new T.Mesh(new T.BoxGeometry(1.18, 2.9, 0.16), MAT.walnut); body.position.y = 1.6; totem.add(body);
        var poster = posterTexture(p, i + 1);
        var face = new T.Mesh(new T.PlaneGeometry(1.1, 1.65), new T.MeshBasicMaterial({ map: poster, toneMapped: false }));
        face.position.set(0, 1.62, 0.081); face.userData = { pid: p.id }; totem.add(face); clickable.push(face);
        [-1, 1].forEach(function (k) {
          var e = new T.Mesh(new T.BoxGeometry(0.02, 1.71, 0.02), MAT.steel); e.position.set(k * 0.56, 1.62, 0.085); totem.add(e);
        });
        var cap = new T.Mesh(new T.BoxGeometry(1.2, 0.03, 0.18), MAT.bronze); cap.position.y = 3.08; totem.add(cap);

        // pedestal redondo con el lente flotando
        var px = s * 1.35;
        // TÓTEM DEL LENTE: cilindro negro mate, aros LED naranjas, línea diagonal con ranuras y tapa de madera
        var ped = new T.Group(); ped.position.set(px, 0, z + 0.6); scene.add(ped);
        var PR = 0.36;
        var body = new T.Mesh(new T.CylinderGeometry(PR, PR, 0.9, 64), PED.body); body.position.y = 0.45; body.userData = { pid: p.id }; ped.add(body); clickable.push(body);
        var rim = new T.Mesh(new T.CylinderGeometry(PR + 0.006, PR + 0.006, 0.06, 64), PED.rim); rim.position.y = 0.92; rim.userData = { pid: p.id }; ped.add(rim); clickable.push(rim);
        var wood = new T.Mesh(new T.CylinderGeometry(PR - 0.045, PR - 0.045, 0.012, 64), PED.wood); wood.position.y = 0.947; ped.add(wood);
        [0.865, 0.07].forEach(function (y) { var r = new T.Mesh(new T.TorusGeometry(PR + 0.002, 0.0045, 6, 96), PED.led); r.rotation.x = Math.PI / 2; r.position.y = y; ped.add(r); });
        // línea LED diagonal (mirando al pasillo) + ranuras paralelas
        function helix(a0, a1, y0, y1, rr) {
          var pts = [];
          for (var q = 0; q <= 24; q++) { var t = q / 24, an = a0 + (a1 - a0) * t; pts.push(new T.Vector3(Math.cos(an) * rr, y0 + (y1 - y0) * t, Math.sin(an) * rr)); }
          return new T.CatmullRomCurve3(pts);
        }
        var aMid = Math.PI / 2 + s * 0.25;
        ped.add(new T.Mesh(new T.TubeGeometry(helix(aMid - s * 0.55, aMid + s * 0.15, 0.07, 0.6, PR + 0.002), 32, 0.0045, 6, false), PED.led));
        for (var gq = 1; gq <= 6; gq++) {
          ped.add(new T.Mesh(new T.TubeGeometry(helix(aMid - s * (0.55 + gq * 0.045), aMid + s * (0.25 + gq * 0.02), 0.07, 0.62 + gq * 0.03, PR + 0.001), 32, 0.0022, 4, false), PED.groove));
        }
        var halo = new T.Mesh(new T.PlaneGeometry(1.6, 1.6), new T.MeshBasicMaterial({ map: glowTex, color: 0xff7a2a, transparent: true, opacity: 0.35, blending: T.AdditiveBlending, depthWrite: false }));
        halo.rotation.x = -Math.PI / 2; halo.position.y = 0.006; ped.add(halo);
        shadowBlob(scene, 1.2, 1.2, px, 0.004, z + 0.6, 0.7);
        shadowBlob(scene, 0.5, 0.5, px, 0.955, z + 0.6, 0.3);
        var tag = ctex(512, 200, function (g) {
          g.fillStyle = '#f4f1ea'; rrect(g, 0, 0, 512, 200, 14); g.fill();
          g.fillStyle = '#8a837a'; g.font = '700 26px Montserrat, sans-serif'; g.fillText(pad(i + 1) + ' · ' + p.code, 30, 50);
          g.fillStyle = '#1d1b19'; fitText(g, p.name.toUpperCase(), 452, 50, '900'); g.fillText(p.name.toUpperCase(), 30, 110);
          g.fillStyle = Z.inStock(p) ? '#FF6A2B' : '#8a8a8a'; g.font = '800 46px Montserrat, sans-serif'; g.fillText(Z.inStock(p) ? fmt(p.price) : 'SIN STOCK', 30, 170);
        });
        var tagM = new T.Mesh(new T.PlaneGeometry(0.5, 0.195), new T.MeshBasicMaterial({ map: tag, transparent: true, toneMapped: false }));
        tagM.position.set(px, 0.62, z + 0.6 + 0.37); tagM.userData = { pid: p.id }; scene.add(tagM); clickable.push(tagM);

        var prod = productPlane(p, 1.05);
        prod.position.set(px, 1.5, z + 0.6);
        prod.rotation.y = -s * 0.45;
        prod.userData.baseY = 1.5; prod.userData.baseRot = -s * 0.45; prod.userData.phase = i * 0.9;
        scene.add(prod); clickable.push(prod); floaters.push(prod);

        var light = new T.PointLight(0xffe4c4, 1.35, 7, 2);
        light.position.set(s * 1.1, 3.0, z + 1.2); scene.add(light);

      });

      // PARED DE ESTANTES (como la referencia): cada estante va de canal a canal (2 paneles), en hileras escalonadas
      sections.forEach(function (sec) {
        var rest = sec.rest, SHELF_Z = sec.z, PB = sec.one ? 1 : 2; // lentes por estante
        var o = -1, ROWS = sec.one ? [1.05, 1.6, 2.15] : [0.95, 1.4, 1.85, 2.3], nb = Math.ceil(rest.length / PB);
        var perRow = Math.max(1, Math.ceil(nb / ROWS.length)), width = (perRow * 2 + 1) * PW;
        var c0 = Math.round((zFront - (SHELF_Z + width / 2)) / PW); // canal donde arranca la zona
        var wash = new T.Mesh(new T.PlaneGeometry(width + 1.2, 3.2), new T.MeshBasicMaterial({ map: coneTex, color: 0xffc98f, transparent: true, opacity: 0.22, blending: T.AdditiveBlending, depthWrite: false }));
        wash.rotation.y = Math.PI / 2; wash.position.set(-HALF + 0.035, H - 1.6, SHELF_Z); scene.add(wash);
        var bi = 0;
        ROWS.forEach(function (y, r) {
          for (var j = 0; j < perRow && bi < nb; j++, bi++) {
            var cA = c0 + (r % 2) + j * 2, zA = zFront - cA * PW - CH / 2, zB = zA - 2 * PW, bz = (zA + zB) / 2;
            var board = new T.Mesh(new T.BoxGeometry(0.32, 0.028, 2 * PW - 0.06), SHOW.black); board.position.set(o * (HALF - 0.03 - 0.16), y, bz); scene.add(board);
            [zA, zB].forEach(function (cz) { // soporte: sale del canal negro entre paneles
              var br = new T.Mesh(new T.BoxGeometry(0.34, 0.07, 0.014), SHOW.black); br.position.set(o * (HALF - 0.17), y - 0.045, cz); scene.add(br);
            });
            var spill = new T.Mesh(new T.PlaneGeometry(2 * PW - 0.05, 0.5), new T.MeshBasicMaterial({ map: aoTex, color: 0xffcf96, transparent: true, opacity: 0.28, blending: T.AdditiveBlending, depthWrite: false }));
            spill.rotation.y = Math.PI / 2; spill.rotation.z = Math.PI; spill.position.set(-HALF + 0.034, y - 0.26, bz); scene.add(spill);
            var lstrip = new T.Mesh(new T.BoxGeometry(0.01, 0.004, 2 * PW - 0.12), led(0xffe2bc)); lstrip.position.set(o * (HALF - 0.08), y - 0.016, bz); scene.add(lstrip);
            rest.slice(bi * PB, bi * PB + PB).forEach(function (pp, c, arr) {
              var m = productPlane(pp, sec.one ? 0.62 : 0.46);
              m.position.set(o * (HALF - 0.2), y + 0.12, bz + (arr.length === 1 ? 0 : (c ? -0.28 : 0.28)));
              m.rotation.y = -o * 0.97;
              scene.add(m); clickable.push(m);
            });
          }
        });
        var fr = new T.Mesh(new T.PlaneGeometry(width + 0.6, 1.4), new T.MeshBasicMaterial({ map: aoTex, color: 0xffc58a, transparent: true, opacity: 0.14, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
        fr.rotation.x = Math.PI / 2; fr.rotation.z = -Math.PI / 2; fr.position.set(-HALF + 0.7, 0.007, SHELF_Z); scene.add(fr);
        // rótulo de la sección sobre los estantes (si la sala tiene más de una)
        if (sections.length > 1) {
          var lab = ctex(1024, 150, function (g, w, h) {
            g.textAlign = 'center'; g.fillStyle = '#ff8a3d'; g.font = '800 30px Montserrat, sans-serif';
            g.fillText(sec.g.segment.toUpperCase().split('').join(String.fromCharCode(8202)), w / 2, 42);
            g.fillStyle = '#f6efe6'; fitText(g, sec.g.name + (sec.g.tag ? '  ·  ' + sec.g.tag.toUpperCase() : ''), w - 60, 64, '900');
            g.fillText(sec.g.name + (sec.g.tag ? '  ·  ' + sec.g.tag.toUpperCase() : ''), w / 2, 118);
          });
          var lm = new T.Mesh(new T.PlaneGeometry(2.8, 0.41), new T.MeshBasicMaterial({ map: lab, transparent: true, toneMapped: false, depthWrite: false }));
          lm.rotation.y = Math.PI / 2; lm.position.set(-HALF + 0.05, 2.95, SHELF_Z); scene.add(lm);
        }
      });

      if (CAMP) (function () {
        var PWc = 3.0, PHc = 2.7, pz = -1.6, py = 1.75;
        var draw = function (g, w, h, im) {
          var gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#5a4330'); gr.addColorStop(1, '#2a1f17');
          g.fillStyle = gr; g.fillRect(0, 0, w, h);
          if (im) { var sc = Math.max(w / im.width, h / im.height), iw = im.width * sc, ih = im.height * sc; g.drawImage(im, (w - iw) / 2, (h - ih) / 2, iw, ih);
            var sh = g.createLinearGradient(0, 0, 0, h * 0.4); sh.addColorStop(0, 'rgba(0,0,0,.55)'); sh.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = sh; g.fillRect(0, 0, w, h * 0.4); }
          g.textAlign = 'center';
          g.fillStyle = '#ff8a3d'; g.font = '800 34px Montserrat, sans-serif';
          g.fillText(('COLECCIÓN ' + colc.num).split('').join(String.fromCharCode(8202, 8202)), w / 2, 110);
          g.fillStyle = '#fbf6ef'; g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 30;
          fitText(g, colc.name, w - 140, 190, '900'); g.fillText(colc.name, w / 2, 290);
          g.font = 'italic 700 46px Montserrat, sans-serif'; g.fillStyle = '#ffd2a8'; g.fillText(colc.slogan, w / 2, 370);
          g.shadowBlur = 0;
          if (!im) drawIcon(g, colc.icon, w / 2, h * 0.68, 260, 'rgba(255,214,170,.9)');
        };
        var ct = ctex(1200, 1080, function (g, w, h) { draw(g, w, h, null); });
        if (colc.campaign) loadImg(tex(colc.campaign)).then(function (im) { if (!im) return; draw(ct.image.getContext('2d'), ct.image.width, ct.image.height, im); ct.needsUpdate = true; });
        var fr = new T.Mesh(new T.BoxGeometry(0.06, PHc + 0.12, PWc + 0.12), SHOW.black); fr.position.set(HALF - 0.06, py, pz); scene.add(fr);
        var face = new T.Mesh(new T.PlaneGeometry(PWc, PHc), new T.MeshBasicMaterial({ map: ct, toneMapped: false }));
        face.rotation.y = -Math.PI / 2; face.position.set(HALF - 0.095, py, pz); scene.add(face);
        // filo naranja alrededor del panel + halo de retroiluminación
        [[PWc + 0.06, 0.012, 0, PHc / 2 + 0.03], [PWc + 0.06, 0.012, 0, -PHc / 2 - 0.03], [0.012, PHc + 0.06, PWc / 2 + 0.03, 0], [0.012, PHc + 0.06, -PWc / 2 - 0.03, 0]].forEach(function (b) {
          var e = new T.Mesh(new T.BoxGeometry(0.01, b[1], b[0]), led(0xff7a2a)); e.position.set(HALF - 0.1, py + b[3], pz + b[2]); scene.add(e);
        });
        var halo = new T.Mesh(new T.PlaneGeometry(PWc + 1.4, PHc + 1.2), new T.MeshBasicMaterial({ map: glowTex, color: 0xff8a3d, transparent: true, opacity: 0.28, blending: T.AdditiveBlending, depthWrite: false }));
        halo.rotation.y = -Math.PI / 2; halo.position.set(HALF - 0.03, py, pz); scene.add(halo);
        var pool = new T.Mesh(new T.PlaneGeometry(1.6, PWc + 0.6), new T.MeshBasicMaterial({ map: glowTex, color: 0xff9a50, transparent: true, opacity: 0.18, blending: T.AdditiveBlending, depthWrite: false }));
        pool.rotation.x = -Math.PI / 2; pool.position.set(HALF - 0.8, 0.008, pz); scene.add(pool);
        var L = new T.PointLight(0xffd2a0, 1.1, 6, 2); L.position.set(0.6, 3.2, pz); scene.add(L);
      })();

      // cartel de pie con la explicación de la colección, al costado de la entrada (se lee o se pasa de largo)
      (function () {
        var sg = new T.Group(); if (CAMP) { sg.position.set(-1.6, 0, 3.4); sg.rotation.y = 0.55; } else sg.position.set(-1.7, 0, 2.2); if (!CAMP) sg.rotation.y = 0.5; scene.add(sg);
        var sMat = new T.MeshBasicMaterial({ map: signTexture(catOf(catId)), toneMapped: false, color: 0xe6e6e6 });
        var board = new T.Group(); board.position.set(0, 0.05, 0.16); board.rotation.x = -0.13; sg.add(board);
        var face = new T.Mesh(new T.PlaneGeometry(1.16, 1.63), sMat); face.position.set(0, 0.93, 0.024); board.add(face);
        var fr = new T.Mesh(new T.BoxGeometry(1.24, 1.71, 0.04), MAT.charcoal); fr.position.set(0, 0.93, 0); board.add(fr);
        var bk = new T.Mesh(new T.BoxGeometry(1.24, 1.71, 0.04), MAT.charcoal); bk.position.set(0, 0.98, -0.32); bk.rotation.x = 0.26; sg.add(bk);
        [-0.58, 0.58].forEach(function (lx) { var leg = new T.Mesh(new T.BoxGeometry(0.05, 0.12, 0.05), MAT.bronze); leg.position.set(lx, 0.06, 0.2); sg.add(leg); });
        shadowBlob(sg, 1.8, 1.2, 0, 0.004, 0, 0.8);
        var pool = new T.Mesh(new T.PlaneGeometry(2.2, 1.6), new T.MeshBasicMaterial({ map: glowTex, color: 0xff7a2a, transparent: true, opacity: 0.22, blending: T.AdditiveBlending, depthWrite: false }));
        pool.rotation.x = -Math.PI / 2; pool.position.set(0, 0.006, 0.5); sg.add(pool);
      })();
      var ci = CATS.map(function (c) { return c.id; }).indexOf(catId) + 1;
      var sign = ctex(1400, 280, function (g, w, h) {
        g.fillStyle = '#1c1b1a'; rrect(g, 0, 0, w, h, 10); g.fill();
        g.fillStyle = '#a89f92'; g.font = '700 40px Montserrat, sans-serif'; g.textAlign = 'center';
        g.fillText(('COLECCIÓN ' + catOf(catId).num + '  ·  ' + catOf(catId).segment.toUpperCase()).split('').join(String.fromCharCode(8202)), w / 2, 92);
        g.fillStyle = '#f3ede4'; fitText(g, catName(catId).toUpperCase(), w - 100, 120, '900');
        g.fillText(catName(catId).toUpperCase(), w / 2, 214);
      });
      var signM = new T.Mesh(new T.PlaneGeometry(4.4, 0.88), new T.MeshBasicMaterial({ map: sign, transparent: true, toneMapped: false }));
      signM.position.set(0, H - 0.72, Z0 + 3); if (!CAMP) scene.add(signM);
      if (!CAMP) [-1, 1].forEach(function (k) { var c = new T.Mesh(new T.CylinderGeometry(0.006, 0.006, 0.3, 6), M.chrome); c.position.set(k * 2, H - 0.13, Z0 + 3); scene.add(c); });

      var endTex = ctex(1400, 280, function (g, w, h) {
        g.textAlign = 'center';
        if (BRAND.logotipo) { var lw = 360, lh = lw * BRAND.logotipo.height / BRAND.logotipo.width; g.drawImage(BRAND.logotipo, (w - lw) / 2, 30, lw, lh); }
        g.font = '800 40px Montserrat, sans-serif'; g.fillStyle = 'rgba(236,228,216,.75)';
        g.fillText('NO INVENTAMOS PRODUCTOS. LOS HACEMOS DESEABLES.', w / 2, 220);
      });
      // pared del fondo con hueco real para la puerta de salida
      var EW0 = 1.9 / 2 + 0.16, EH0 = 2.75 + 0.16;
      [[-HALF, -EW0, 0, H], [EW0, HALF, 0, H], [-EW0, EW0, EH0, H]].forEach(function (r) {
        var m = new T.Mesh(WP(r[1] - r[0], r[3] - r[2], (r[0] + r[1]) / 2, (r[2] + r[3]) / 2, 2.4), SHOW.wall);
        m.position.set((r[0] + r[1]) / 2, (r[2] + r[3]) / 2, zEnd); scene.add(m);
      });
      var endM = new T.Mesh(new T.PlaneGeometry(2.8, 0.2 * 2.8), new T.MeshBasicMaterial({ map: endTex, transparent: true, toneMapped: false }));
      endM.position.set(0, H - 0.4, zEnd + 0.03); scene.add(endM);
      // PUERTA DE SALIDA: vuelve a la elección de puertas (loop)
      var EW = 1.9, EH = 2.75, ez = zEnd + 0.08;
      [[-EW / 2 - 0.08, EH / 2 + 0.04, 0.16, EH + 0.08], [EW / 2 + 0.08, EH / 2 + 0.04, 0.16, EH + 0.08], [0, EH + 0.08, EW + 0.32, 0.16]].forEach(function (f) {
        var fr = new T.Mesh(new T.BoxGeometry(f[2], f[3], 0.22), M.satin); fr.position.set(f[0], f[1], ez); scene.add(fr);
      });
      var exTex = ctex(720, 300, function (g, w, h) {
        var gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#d9d6d0'); gr.addColorStop(0.5, '#b9b6b0'); gr.addColorStop(1, '#cfccc6');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
        for (var yy = 0; yy < h; yy += 2) { g.fillStyle = 'rgba(255,255,255,' + (Math.random() * 0.06) + ')'; g.fillRect(0, yy, w, 1); }
        g.textAlign = 'center'; g.fillStyle = '#3a3733'; g.font = '700 30px Montserrat, sans-serif';
        g.fillText('S A L I D A', w / 2, 70);
        g.fillStyle = '#1d1b19'; fitText(g, 'VOLVER A LAS PUERTAS', w - 70, 66, '900'); g.fillText('VOLVER A LAS PUERTAS', w / 2, 168);
        g.font = '600 28px Montserrat, sans-serif'; g.fillStyle = '#4a4641'; g.fillText('elegí otro pasillo', w / 2, 240);
      });
      var exPivot = new T.Group(); exPivot.position.set(-EW / 2, 0, ez + 0.02); scene.add(exPivot);
      var exMat = new T.MeshStandardMaterial({ map: exTex, metalness: 0.75, roughness: 0.32, envMap: envMap, envMapIntensity: 1 });
      var exPanel = new T.Mesh(new T.BoxGeometry(EW, EH, 0.06), MAT.oak);
      exPanel.position.set(EW / 2, EH / 2, 0); exPanel.userData = { exit: true }; exPivot.add(exPanel); clickable.push(exPanel);
      var exPlate = new T.Mesh(new T.BoxGeometry(0.84, 0.35, 0.012), [MAT.steel, MAT.steel, MAT.steel, MAT.steel, exMat, MAT.steel]);
      exPlate.position.set(EW / 2 + 0.1, 1.6, 0.037); exPlate.userData = { exit: true }; exPivot.add(exPlate); clickable.push(exPlate);
      var exBar = new T.Mesh(new T.CylinderGeometry(0.016, 0.016, 1.2, 16), MAT.steel); exBar.position.set(EW - 0.2, 1.4, 0.1); exPivot.add(exBar);
      [0.85, 1.95].forEach(function (y) { var st2 = new T.Mesh(new T.CylinderGeometry(0.01, 0.01, 0.08, 10), MAT.steel); st2.rotation.x = Math.PI / 2; st2.position.set(EW - 0.2, y, 0.06); exPivot.add(st2); });
      var exL = new T.PointLight(0xffd8ac, 1.1, 6, 2); exL.position.set(0, H - 0.3, zEnd + 1.6); scene.add(exL);
      aoStrip(scene, HALF - EW0, -(HALF + EW0) / 2, zEnd, 0, 1); aoStrip(scene, HALF - EW0, (HALF + EW0) / 2, zEnd, 0, 1);
      var exGlow = new T.Mesh(new T.PlaneGeometry(3, 2), new T.MeshBasicMaterial({ map: glowTex, color: 0xffd2a0, transparent: true, opacity: 0.14, blending: T.AdditiveBlending, depthWrite: false }));
      exGlow.rotation.x = -Math.PI / 2; exGlow.position.set(0, 0.012, zEnd + 1); scene.add(exGlow);
      var exit = { pivot: exPivot, open: 0, target: 0 };

      var door = hall.doors.filter(function (d) { return d.d.id === catId; })[0];
      var offX = door ? door.x : 0, offZ = hall.WZ - 0.12 - zFront;
      scene.position.set(offX, 0, offZ);
      scene.visible = false;
      hall.scene.add(scene);
      stations.forEach(function (st) { st.wz = st.z + offZ; });
      return { cat: catId, group: scene, door: door, exit: exit, zEnd: zEnd, offX: offX, offZ: offZ, stations: stations, N: N, Z0: Z0, CAM_START: 4, CAM_END: zEnd + 4.6, clickable: clickable, floaters: floaters };
    }

    /* --- estado: un solo mundo, recorrido continuo con el scroll (sin cortes) --- */
    var world = hall.scene; world.add(camera);
    var cur = null, visible = false, paused = false, busy = false, domMode = '';
    var phase = 0, last = performance.now();
    var mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    var anim = null; // scroll animado {from, to, t0, dur}
    var hudBar = $('#hudBar'), hudCount = $('#hudCount'), hudHint = $('#hudHint'), hudCat = $('#hudCat'), hudAisle = $('#hudAisle'), endEl = $('#aisleEnd');
    var HALL_CAM = new T.Vector3(0, 1.9, 6.4);
    // Recorrido del hall con la rueda: 0 = vista general, 1..N = frente a la puerta de cada colección
    var hallStop = 0, NSTOP = CATS.length, stepAcc = 0, stepCool = 0, edgeHold = 0;
    function stopPos(k) {
      var d = hall.doors[k];
      if (!k || !d) return HALL_CAM;
      return new T.Vector3(d.x - 0.8, 1.85, hall.WZ + 5.7);
    }
    function goStop(k, silent) {
      k = Math.max(0, Math.min(NSTOP, k));
      if (k !== hallStop) { hallStop = k; stepCool = performance.now() + 750; }
      section.setAttribute('data-stop', String(k));
      syncPills();
    }
    var camPos = HALL_CAM.clone(), camTarget = new T.Vector3();
    var ENTRY = 1.0;   // pantallas de scroll: de las puertas al inicio del pasillo
    var HOLD_A = 0.4;  // pausa al entrar al pasillo
    var HOLD_B = 0.9;  // pausa al final, frente a la puerta de salida
    var exiting = null; // animación de salida por la puerta del fondo (loop a las puertas)
    var fadeEl = $('#fade');
    camera.position.copy(HALL_CAM);

    // MODO INMERSIVO: al abrir una puerta la página queda "trabada" en la tienda.
    // La rueda del mouse / teclado mueven el carrito (scroll virtual), no la página.
    // Se sale solo cruzando una puerta: volviendo por la de entrada o por la del fondo.
    var vs = 0, locked = false, overEnd = 0, overStart = 0, hintT = null;
    function sectionTop() { return section.getBoundingClientRect().top + window.scrollY; }
    function entryPx() { return window.innerHeight * ENTRY; }
    function aislePx() { return cur ? Math.max(cur.N, 2) * 0.8 * window.innerHeight : 1; }
    function totalPx() { return cur ? window.innerHeight * (ENTRY + HOLD_A + HOLD_B) + aislePx() : 1; }
    function scrollIn() { return cur ? vs : 0; }
    function setHeight() { section.style.height = '100vh'; }
    function lock() {
      if (locked) return;
      locked = true; overEnd = 0; overStart = 0;
      window.scrollTo(0, sectionTop());
      document.documentElement.classList.add('zl-locked');
    }
    var unlockedAt = 0;
    function unlock() {
      locked = false; unlockedAt = performance.now();
      document.documentElement.classList.remove('zl-locked');
    }
    function setDomMode(m) {
      if (m === domMode) return;
      domMode = m;
      section.setAttribute('data-mode', m);
      $('#storeAux').textContent = m === 'hall' || !cur ? 'Explorá colecciones' : catName(cur.cat);
    }
    function animVs(to, dur, cb) { anim = { from: vs, to: to, t0: performance.now(), dur: dur || 1500, cb: cb }; }

    // rueda / teclado mientras está trabado
    function push(delta) {
      if (salaOn) { var tw = performance.now(); if (!busy && !PV.isOpen() && Math.abs(delta) > 8 && tw - salaWheelT > 420) { salaWheelT = tw; salaStep(delta > 0 ? 1 : -1); } return; } // SALA: la rueda gira el exhibidor
      if (!locked || !cur || exiting || busy || anim || PV.isOpen()) return;
      var tot = totalPx();
      // con la sala de puertas en imagen, el pasillo arranca en su entrada: retroceder más allá vuelve a las puertas
      if (himg && delta < 0 && vs + delta < entryPx() + 4) {
        vs = entryPx() + 4; overStart -= delta;
        if (overStart > window.innerHeight * 0.25) leaveByEntrance();
        return;
      }
      if (vs >= tot - 1 && delta > 0) { overEnd += delta; if (overEnd > window.innerHeight * 0.45) exitLoop(); return; }
      if (vs <= 1 && delta < 0) { overStart -= delta; if (overStart > window.innerHeight * 0.25) leaveByEntrance(); return; }
      overEnd = 0; overStart = 0;
      vs = Math.max(0, Math.min(tot, vs + delta));
    }
    window.addEventListener('wheel', function (e) {
      if (!locked) {
        if (performance.now() - unlockedAt < 800) { e.preventDefault(); return; } // pausa al salir: no "vuela" la página
        // PARADA en la tienda: al pasar scrolleando (bajando o subiendo) la página se frena
        // en el hall de puertas y hay que girar ~2 clicks más para seguir.
        if (PV.isOpen() || e.target.closest('.pv,.modal,.pcf-dial')) return;
        var top = section.getBoundingClientRect().top, vh = window.innerHeight, dy = e.deltaY, now = performance.now();
        if (Math.abs(top) <= 2) {
          if (edgeHold > 0) { e.preventDefault(); edgeHold -= Math.min(Math.abs(dy), 120); }
          return;
        }
        if ((dy > 0 && top > 0 && top < vh * 0.9) || (dy < 0 && top < 0 && top > -vh * 0.9)) {
          e.preventDefault();
          edgeHold = 180; // ≈ 2 clicks de rueda
          window.scrollTo({ top: sectionTop(), behavior: 'smooth' });
        } else edgeHold = 0;
        return;
      }
      if (PV.isOpen() || e.target.closest('.pv,.modal')) return;
      e.preventDefault();
      var d = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? window.innerHeight : 1);
      push(Math.max(-220, Math.min(220, d)));
    }, { passive: false });
    window.addEventListener('keydown', function (e) {
      if (!locked || PV.isOpen() || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      var k = e.key, step = window.innerHeight * 0.18;
      if (k === 'ArrowDown' || k === 'PageDown' || k === ' ') { e.preventDefault(); push(k === 'ArrowDown' ? step : step * 2.5); }
      else if (k === 'ArrowUp' || k === 'PageUp') { e.preventDefault(); push(k === 'ArrowUp' ? -step : -step * 2.5); }
      else if (k === 'Home' || k === 'End') e.preventDefault();
    });

    function selectAisle(catId) {
      var a = aisles[catId] || (aisles[catId] = buildAisle(catId));
      if (cur && cur !== a) cur.group.visible = false;
      cur = a; a.group.visible = true;
      hudCat.textContent = catName(catId).toUpperCase();
      var co = catOf(catId); hudAisle.textContent = 'Colección ' + co.num + ' · ' + co.segment;
      hall.doors.forEach(function (d) { d.target = d === a.door ? -1.75 : 0; });
      setTimeout(syncPills, 0);
      vs = 0;
      return a;
    }
    function goIn(delay) {
      busy = true;
      setTimeout(function () { busy = false; animVs(entryPx() + 4, 2000); }, delay || 0);
    }
    /* Ícono de cada puerta: un armazón distinto por colección, todos con el mismo trazo (marco hueco, como el de la sala original). */
    var DOOR_ICONS = (function () {
      function two(lens, hole, extra) { // lente izquierdo + su espejo
        var half = '<path d="' + lens + '"/>' + (hole ? '<path d="' + hole + '"/>' : '');
        return half + '<g transform="translate(72,0) scale(-1,1)">' + half + '</g>' + (extra || '');
      }
      var rivets = '<circle cx="8.6" cy="9.6" r=".9" fill="currentColor" stroke="none"/><circle cx="10.9" cy="9.6" r=".9" fill="currentColor" stroke="none"/><circle cx="63.4" cy="9.6" r=".9" fill="currentColor" stroke="none"/><circle cx="61.1" cy="9.6" r=".9" fill="currentColor" stroke="none"/>';
      return {
        // clásico (el de la sala original): marco grueso tipo wayfarer con remaches
        costera: two('M4.5 5.5 H31 q2.2 0 3.4 1.6 L36 9 v2.6 l-1.6 -.9 q-1.3 -.5 -1.7 1 L31.4 18 q-1.6 7.5 -9.6 7.5 h-4.6 q-8.2 0 -10 -7.8 L5.6 11.5 3 10.6 V7 q0 -1.5 1.5 -1.5z',
                     'M11.2 9.8 h15.6 q2.1 0 1.7 2.1 l-1.1 5.6 q-1 4.6 -5.9 4.6 h-4 q-5.2 0 -6.3 -4.8 l-1.2 -5.2 q-.5 -2.3 1.2 -2.3z', rivets),
        // deportivo marco completo: una sola pantalla envolvente
        acantilado: '<path d="M3.5 8.2 q32.5 -7 65 0 l1 2.6 -2.4 1.2 -1.6 6.6 q-1.8 6.6 -9.8 6.6 h-6.4 q-6 0 -8.4 -5.2 l-1.5 -3.2 q-1.4 -2.6 -3.4 -2.6 t-3.4 2.6 l-1.5 3.2 q-2.4 5.2 -8.4 5.2 h-6.4 q-8 0 -9.8 -6.6 L4.9 12 2.5 10.8z"/><path d="M10.4 11.6 q25.6 -4.6 51.2 0 l-1.4 5.6 q-1.2 4.4 -6.2 4.4 h-4.6 q-4.2 0 -6 -3.9 l-1.3 -2.9 q-2.2 -4.4 -6.1 -4.4 t-6.1 4.4 l-1.3 2.9 q-1.8 3.900 -6 3.9 h-4.6 q-5 0 -6.2 -4.400z"/>',
        // femenino playa: redondos
        perla: '<circle cx="20" cy="14.6" r="11.4"/><circle cx="20" cy="14.6" r="7.4"/><circle cx="52" cy="14.6" r="11.4"/><circle cx="52" cy="14.6" r="7.4"/><path d="M31 11.4 q5 -4.2 10 0"/><path d="M8.800 11.6 L3 9.800 M63.2 11.600 L69 9.800"/>',
        // femenino urbano: ojo de gato
        alem: two('M1.8 2.600 q6.200 3.400 13.200 3.400 H30.500 q3.500 0 5.500 3.200 v2.600 l-1.800 -.800 q-1.200 -.300 -1.500 1 L31.400 17.500 q-1.700 8 -10 8 h-3.600 q-8.400 0 -10.600 -8.200 L4.900 9.200z',
                  'M9.800 9.600 q3.600 .700 6.200 .700 h10.900 q1.900 0 1.600 1.900 l-.900 5 q-.900 4.500 -6 4.500 h-3.200 q-5.300 0 -6.800 -5.100z')
      };
    })();
    function doorIcon(cfg, i) {
      var d = DOORS[i] || {}, body = DOOR_ICONS[d.id] || DOOR_ICONS.costera;
      return '<svg viewBox="0 0 72 28" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';
    }
    /* --- SALA DE PUERTAS CON IMAGEN (assets/hall/hall-v2.webp, sin textos: los títulos se escriben acá): fondo fiel al diseño + puertas que se abren --- */
    // coordenadas en px de la imagen (1810 x 869): hoja de cada puerta activa, zona de las apagadas
    var HIMG = { w: 1810, h: 869, doors: [
      { hot: [285, 300, 142, 270] },
      { leaf: [494, 339, 152, 231] },
      { leaf: [731, 340, 154, 230] },
      { leaf: [967, 339, 154, 231] },
      { leaf: [1207, 339, 159, 231] },
      { hot: [1423, 300, 140, 270] }
    ] };
    var himg = $('#hall2'), hscene = himg && $('#hall2Scene'), hdoors = [], himgOn = !!himg, snapCam = false, hpar = { x: 0, y: 0 }, cartOv = $('#cartOv');
    function pct(v, t) { return (v / t * 100) + '%'; }
    if (himg) {
      HIMG.doors.forEach(function (cfg, i) {
        var r = cfg.leaf || cfg.hot, box = document.createElement('button');
        box.className = 'h2-door' + (cfg.leaf ? '' : ' off'); box.type = 'button';
        box.setAttribute('aria-label', DOORS[i] ? DOORS[i].name : 'Puerta');
        box.style.left = pct(r[0], HIMG.w); box.style.top = pct(r[1], HIMG.h); box.style.width = pct(r[2], HIMG.w); box.style.height = pct(r[3], HIMG.h);
        if (cfg.leaf) {
          var leaf = document.createElement('div'); leaf.className = 'leaf';
          var im = document.createElement('img'); im.src = 'assets/hall/hall-v2.webp'; im.alt = '';
          im.style.width = (HIMG.w / r[2] * 100) + '%'; im.style.left = (-r[0] / r[2] * 100) + '%'; im.style.top = (-r[1] / r[3] * 100) + '%';
          leaf.appendChild(im);
          // Sobre la hoja (gira con la puerta): ícono + rubro. Arriba, en el cartel negro: "COLECCIÓN 0N" y el nombre (el del CRM).
          var tagEl = document.createElement('div'); tagEl.className = 'h2-tag';
          tagEl.innerHTML = doorIcon(cfg, i) + '<span></span>';
          leaf.appendChild(tagEl); box.appendChild(leaf);
          var head = document.createElement('div'); head.className = 'h2-head';
          var lab = document.createElement('small'), nm = document.createElement('b');
          head.appendChild(lab); head.appendChild(nm); box.appendChild(head);
          box._ttl = { lab: lab, nm: nm, tag: tagEl.querySelector('span') };
        }
        box.addEventListener('click', function () { openDoor(i); });
        hscene.appendChild(box); hdoors.push(box);
      });
    }
    // Títulos de las puertas: nombre de la colección tal cual está en el CRM, número y rubro. Se reescriben cuando llega el stock.
    function himgTitles() {
      hdoors.forEach(function (box, i) {
        var d = DOORS[i], t = box._ttl; if (!d || !t || !d.col) return;
        var name = String(d.col.crmName || d.col.name || '').toUpperCase(), n = Math.max(4, name.length);
        var empty = !!C.fromCrm && !byCat(d.id).length; // el CRM ya contestó y esa colección no tiene lentes
        t.nm.textContent = name; t.nm.style.fontSize = Math.min(16.5, 90 / (n * 0.7)).toFixed(2) + 'cqw';
        t.lab.textContent = empty ? 'SIN STOCK' : 'COLECCIÓN ' + String(i).padStart(2, '0');
        t.tag.textContent = String(d.col.tag || '').toUpperCase().replace(/\s*·\s*/, ' /\n');
        box.classList.toggle('empty', empty);
        box.setAttribute('aria-label', name + (empty ? ' · sin stock' : ''));
      });
    }
    if (himg) { himgTitles(); document.addEventListener('zaluvo-stock', himgTitles); }
    function himgFocus(i) { // origen del zoom: centro de esa puerta
      var r = HIMG.doors[i].leaf || HIMG.doors[i].hot;
      hscene.style.transformOrigin = pct(r[0] + r[2] / 2, HIMG.w) + ' ' + pct(r[1] + r[3] * 0.55, HIMG.h);
    }
    // entrar: la puerta se abre, la cámara se acerca y aparece el pasillo
    function himgEnter(i, done) {
      himgFocus(i);
      hdoors.forEach(function (b, k) { b.classList.toggle('open', k === i); });
      setTimeout(function () { himg.classList.add('zoom'); }, 420);
      setTimeout(function () { himg.classList.add('fade'); }, 1150);
      setTimeout(function () { done(); snapCam = true; }, 1400);
      setTimeout(function () { himg.classList.add('gone'); }, 1650);
    }
    // volver: aparece la sala de puertas desde la puerta de esa colección (si se conoce), y la puerta se cierra
    function himgShow(i) {
      if (!himg) return;
      tip.classList.remove('on'); hovered = null; stage.style.cursor = '';
      if (i != null && i >= 0) { himgFocus(i); hdoors.forEach(function (b, k) { b.classList.toggle('open', k === i); }); himg.classList.add('zoom'); }
      himg.classList.remove('gone');
      requestAnimationFrame(function () {
        himg.classList.remove('fade');
        setTimeout(function () { himg.classList.remove('zoom'); }, 60);
        setTimeout(function () { hdoors.forEach(function (b) { b.classList.remove('open'); }); }, 700);
      });
    }
    function himgVisible() { return himg && !himg.classList.contains('gone'); }

    /* --- SALA CON FONDO + EXHIBIDOR DE PIE 3D (colecciones con `room` en catalog.js) ---
       Al tocar la puerta: se abre y se desvanece enseguida, y aparece la sala con un fade in.
       Fondo = imagen de la sala (con parallax). A la izquierda el exhibidor de pie (modelo assets/exhibidor.js = .glb),
       que gira de a un modelo con cada click (6 caras: el contenido se va cambiando atrás, así entra cualquier cantidad).
       A la derecha el carrito quieto, con los lentes que vas agregando. */
    var sala = null, salaOn = false, salaWheelT = 0;
    function hasRoom(catId) { var c = catOf(catId); return !!(c && c.room); }

    function salaBuild(catId, di) {
      var co = catOf(catId), items = byCat(catId), N = items.length;
      var S = { cat: catId, co: co, door: di, items: items, N: N, idx: 0, ang: 0, target: 0, raf: 0, last: 0, shown: 0, faces: [], hover: null };
      var root = el('div', { class: 'sala', 'aria-label': 'Sala ' + co.name });
      var bg = el('div', { class: 'sala-bg' }, el('img', { src: co.room, alt: '', draggable: 'false' }));
      var back = el('button', { class: 'sala-back', type: 'button', onclick: function () { salaClose(); } }, '← Puertas');
      // v3.12: pasar directo a la colección siguiente (sin volver a las puertas)
      var nj = salaNextDoor(di), nco = nj >= 0 ? catOf(hall.doors[nj].d.id) : null;
      var nextBtn = nco ? el('button', { class: 'sala-next', type: 'button', onclick: function () { salaSwitch(nj); } }, 'Siguiente colección: ' + String(nco.crmName || nco.name || '').toUpperCase() + ' →') : null;
      var allBtn = el('button', { class: 'sala-all', type: 'button', onclick: function () { GX.open(catId); } }, 'Ver todos en grande');
      var cv = el('canvas', { class: 'sx-gl', 'aria-label': 'Exhibidor de ' + co.name });
      var w3 = el('div', { class: 'sala-3d' }, cv);
      var cnt = el('b', { text: '01 / ' + pad(N) });
      var ctrl = el('div', { class: 'sx-ctrl' },
        el('button', { class: 'sx-arrow', type: 'button', 'aria-label': 'Anterior', onclick: function () { salaStep(-1); } }, '‹'),
        el('div', { class: 'sx-count' }, cnt, el('span', { text: 'Click para girar' })),
        el('button', { class: 'sx-arrow', type: 'button', 'aria-label': 'Siguiente', onclick: function () { salaStep(1); } }, '›'));
      var lenses = el('div', { class: 'sc-lenses' });
      var cUnits = el('b'), cTotal = el('span');
      var ccart = el('div', { class: 'sala-cart' },
        el('div', { class: 'sc-bar' }, el('div', { class: 'sc-txt' }, cUnits, cTotal),
          el('button', { class: 'sc-go', type: 'button', onclick: function () { goCheckout(); } }, 'Checkout →')),
        el('div', { class: 'sc-basket' }, lenses, el('img', { class: 'sc-img', src: 'assets/ui/cart.webp', alt: '', draggable: 'false' })));
      append(root, [bg, el('div', { class: 'sala-vig' }), nextBtn, back, allBtn, w3, ctrl, ccart].filter(Boolean));
      if (nextBtn) root.classList.add('has-next');
      section.querySelector('.store-stage').appendChild(root);
      S.root = root; S.bg = bg; S.cv = cv; S.ctrl = ctrl; S.cnt = cnt;
      S.lenses = lenses; S.cUnits = cUnits; S.cTotal = cTotal;

      /* 3D: renderer propio, transparente, sobre la foto (armado compartido con el celular: exhSetup) */
      if (!exhSetup(S, cv, blobTex)) return S;
      var hitFace = S.hitFace;
      cv.addEventListener('pointermove', function (e) { var hf = hitFace(e); cv.style.cursor = hf ? 'pointer' : ''; });
      cv.addEventListener('click', function (e) {
        var hf = hitFace(e); if (!hf || busy) return;
        var d = salaRel(hf.f);
        if (d === 0) { if (hf.p) PV.open(hf.p.id); }
        else salaStep(d > 0 ? 1 : -1);
      });
      return S;
    }
    function salaRel(f) { // posición de la cara f respecto del frente: -2..3 (0 = frente)
      var d = ((f - sala.idx) % SX_F + SX_F) % SX_F;
      return d > SX_F / 2 ? d - SX_F : d;
    }
    // REPARTO: se muestran los modelos CON STOCK, repartidos parejo en las 6 caras (si son más de 6, hay varios por cara).
    // Si no hay ninguno con stock, se muestran todos en gris (para que el exhibidor no quede vacío).
    function salaPlan() { exhPlan(sala); }
    function salaCount() { sala.cnt.textContent = exhCount(sala); }
    function salaFill() { // dibuja cada cara con sus modelos (solo las que cambiaron)
      var S = sala;
      exhFill(S, function () { return sala === S; }, salaRender);
      salaCount(); salaRender();
    }
    function salaMeasure() {
      var S = sala; if (!S || !S.r) return;
      var w = S.root.clientWidth || window.innerWidth, h = S.root.clientHeight || window.innerHeight;
      S.r.setSize(w, h, false);
      S.cam.aspect = w / h; S.cam.updateProjectionMatrix();
      // cámara a la altura de los ojos de la foto; el exhibidor parado en el piso, a la izquierda
      var CH = 1.22, tanV = Math.tan(S.cam.fov * Math.PI / 360);
      var baseY = -0.74, D = CH / (-baseY * tanV);  // la base cae a ~87% del alto de pantalla
      S.cam.position.set(0, CH, 0); S.cam.lookAt(0, CH, -1);
      var nx = (w < 900 ? -0.36 : -0.4);              // ~30% del ancho
      S.holder.position.set(nx * D * tanV * S.cam.aspect, 0, -D);
      salaRender();
    }
    function salaRender() { var S = sala; if (S && S.r) { S.spin.rotation.y = S.ang * Math.PI / 180; S.r.render(S.scene, S.cam); } }
    function salaApply() { salaRender(); }
    function salaFrame(now) {
      sala.raf = 0;
      var dt = Math.min(50, (now - sala.last) || 16); sala.last = now;
      var diff = sala.target - sala.ang;
      if (Math.abs(diff) < 0.03) sala.ang = sala.target; else sala.ang += diff * (1 - Math.exp(-dt / 150));
      salaApply();
      if (Math.abs(sala.target - sala.ang) >= 0.03) sala.raf = requestAnimationFrame(salaFrame);
    }
    function salaKick() { if (sala && !sala.raf) { sala.last = performance.now(); sala.raf = requestAnimationFrame(salaFrame); } }
    function salaStep(d) { // gira un modelo (d = 1 siguiente, -1 anterior)
      if (!sala) return;
      sala.idx += d; sala.target -= d * 360 / SX_F;
      salaCount(); salaKick();
    }
    function salaCart() { // el carrito de la sala muestra lo que ya agregaste
      if (!sala) return;
      var list = [];
      cart.forEach(function (it) { for (var q = 0; q < it.qty && list.length < 14; q++) list.push(it.id); });
      var old = sala.shown; sala.lenses.textContent = '';
      list.forEach(function (pid, k) {
        var p = Z.findProduct(pid); if (!p) return;
        var x = 14 + ((k * 37) % 70), y = 30 + ((k * 23) % 34) - Math.floor(k / 5) * 6, r = ((k * 53) % 40) - 20;
        sala.lenses.appendChild(el('img', { src: p.image, alt: '', class: k >= old ? 'new' : '', style: 'left:' + x + '%;top:' + y + '%;--r:' + r + 'deg' }));
      });
      sala.shown = list.length;
      var c = calc(null);
      sala.cUnits.textContent = units() ? units() + (units() === 1 ? ' lente' : ' lentes') : 'Tu carrito';
      sala.cTotal.textContent = c ? fmt(c.total) : 'vacío';
      sala.root.classList.toggle('has', units() > 0);
    }
    function salaOpen(i, catId) {
      busy = true; lock(); tip.classList.remove('on');
      if (sala) salaClose(true);
      sala = salaBuild(catId, i);
      if (window.ZT) ZT.col(catId);
      salaMeasure(); salaFill(); salaCart(); sala.shown = units();
      section.classList.add('sala-on');
      hdoors[i].style.backgroundImage = 'url(' + catOf(catId).room + ')';
      hdoors[i].classList.add('room');
      himgFocus(i);
      // la puerta empieza a abrirse y en ese mismo momento todo se desvanece; entra la sala con un fade in
      hdoors.forEach(function (b, k) { b.classList.toggle('open', k === i); });
      if (cartOv) cartOv.classList.add('go');
      himg.classList.add('quick');
      setTimeout(function () { himg.classList.add('zoom', 'fade'); if (sala) sala.root.classList.add('on'); }, 220);
      setTimeout(function () { himg.classList.add('gone'); himg.classList.remove('quick'); busy = false; salaOn = true; }, 1200);
    }
    // Puerta siguiente con lentes (da la vuelta). -1 si no hay otra.
    function salaNextDoor(from) {
      var n = hall.doors.length;
      for (var k = 1; k < n; k++) {
        var j = (from + k) % n, d = hall.doors[j];
        if (j === from || !d || !d.d || !d.d.active) continue;
        if (C.fromCrm && !byCat(d.d.id).length) continue;
        if (!hasRoom(d.d.id)) continue;
        return j;
      }
      return -1;
    }
    // Cambiar de sala sin pasar por las puertas: se apaga la actual y entra la otra con un fade.
    function salaSwitch(j) {
      if (!sala || busy || j < 0) return;
      var d = hall.doors[j]; if (!d) return;
      busy = true;
      var old = sala; old.root.classList.remove('on');
      if (old.raf) { cancelAnimationFrame(old.raf); old.raf = 0; }
      setTimeout(function () {
        salaDispose(old); // primero se libera el exhibidor 3D (es uno solo, compartido)
        sala = salaBuild(d.d.id, j);
        if (window.ZT) ZT.col(d.d.id);
        salaMeasure(); salaFill(); salaCart(); sala.shown = units();
        hdoors[j].style.backgroundImage = 'url(' + catOf(d.d.id).room + ')';
        hdoors[j].classList.add('room');
        requestAnimationFrame(function () { if (sala) sala.root.classList.add('on'); busy = false; salaOn = true; });
      }, 450);
    }
    function salaDispose(s) {
      if (s.raf) cancelAnimationFrame(s.raf);
      if (s.r) {
        s.faces.forEach(function (fc) { fc.tF.dispose(); fc.tH.dispose(); });
        if (EXH && EXH.root.parent) EXH.root.parent.remove(EXH.root);
        s.r.dispose();
      }
      s.root.remove();
    }
    function salaClose(now) {
      if (!sala || (busy && !now)) return;
      var s = sala; sala = null; salaOn = false;
      if (window.ZT) ZT.col(null);
      if (s.raf) { cancelAnimationFrame(s.raf); s.raf = 0; }
      s.root.classList.remove('on');
      if (cartOv) cartOv.classList.remove('go');
      if (now) { section.classList.remove('sala-on'); salaDispose(s); return; }
      busy = true;
      himgShow(s.door);
      setTimeout(function () { section.classList.remove('sala-on'); salaDispose(s); busy = false; unlock(); edgeHold = 180; }, 900);
    }
    window.addEventListener('resize', function () { if (sala) salaMeasure(); });
    document.addEventListener('zaluvo-stock', function () { if (sala) salaFill(); }); // llegó el stock del CRM
    window.addEventListener('keydown', function (e) {
      if (!salaOn || PV.isOpen() || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); salaStep(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); salaStep(1); }
      else if (e.key === 'Escape') salaClose();
    }, true); // captura: corre antes que el Escape de la ficha

    function openDoor(i) {
      var d = hall.doors[i]; if (!d || busy) return;
      if (sala) { if (sala.cat === d.d.id) return; salaClose(true); }
      if (!d.d.active || (C.fromCrm && !byCat(d.d.id).length)) { d.shake = 1; if (hdoors[i]) { hdoors[i].classList.remove('shake'); void hdoors[i].offsetWidth; hdoors[i].classList.add('shake'); } return; } // apagada o sin lentes: no se entra
      tip.classList.remove('on');
      lock();
      if (himg && !cur && hasRoom(d.d.id)) { salaOpen(i, d.d.id); return; } // SALA: fondo + exhibidor
      if (himg && !cur) {
        busy = true;
        // se prepara el pasillo y se saca una "foto" de su entrada para verla a través de la puerta abierta
        selectAisle(d.d.id); vs = entryPx() + 4;
        camPos.set(cur.offX, 1.62, cur.offZ + cur.CAM_START); camera.position.copy(camPos); camera.rotation.set(-0.05, 0, 0);
        try {
          renderer.render(world, camera);
          hdoors[i].style.backgroundImage = 'url(' + canvas.toDataURL('image/jpeg', 0.85) + ')';
          hdoors[i].classList.add('room');
        } catch (e) {}
        himgEnter(i, function () { busy = false; });
        return;
      }
      if (cur && cur.door === d) { goIn(0); return; }
      selectAisle(d.d.id); goIn(350);
    }
    function doorIndexOf(a) { var k = -1; hall.doors.forEach(function (d, j) { if (a && d === a.door) k = j; }); return k; }
    function enterAisle(catId) {
      var i = -1;
      hall.doors.forEach(function (d, k) { if (d.d.id === catId) i = k; });
      if (i < 0) return;
      window.scrollTo(0, sectionTop());
      if (cur && cur.cat === catId) { lock(); vs = entryPx() + 4; return; }
      openDoor(i);
    }
    // Se retrocede hasta las puertas: la puerta se cierra y se libera la página.
    function closeAisle() {
      if (!cur) return;
      var old = cur;
      old.door.target = 0;
      cur = null; vs = 0; anim = null;
      setTimeout(function () { if (cur !== old) old.group.visible = false; }, 900);
      setDomMode('hall');
      edgeHold = 180;
      unlock(); syncPills();
    }
    function leaveByEntrance() {
      if (exiting) return;
      if (himg) { var k = doorIndexOf(cur); himgShow(k); setTimeout(closeAisle, 350); return; }
      animVs(0, 700, closeAisle);
    }
    // Salida rápida (checkout / menú): cierra todo sin animación larga.
    function release() {
      if (sala) salaClose(true);
      if (exiting) { exiting = null; hall.copy.visible = false; }
      if (cur) {
        var old = cur;
        old.exit.target = 0; old.exit.open = 0; old.exit.pivot.rotation.y = 0;
        old.door.target = 0; old.door.open = 0; old.door.pivot.rotation.y = 0;
        old.group.visible = false;
      }
      cur = null; vs = 0; anim = null;
      goStop(0);
      camTarget.copy(HALL_CAM); camPos.copy(HALL_CAM); camera.position.copy(HALL_CAM);
      setDomMode('hall'); endEl.classList.remove('on');
      if (himg) { himg.classList.remove('zoom', 'fade', 'gone'); hdoors.forEach(function (b) { b.classList.remove('open'); }); }
      unlock();
    }
    // Loop: cruzar la puerta del fondo y volver a la elección de puertas.
    function exitLoop() {
      if (!cur || exiting) return;
      anim = null;
      if (himg) setTimeout(function () { himgShow(null); }, 1700); // al cruzar la puerta del fondo aparece la sala de puertas
      var exitZ = cur.offZ + cur.zEnd;
      hall.copy.position.set(cur.offX, 0, exitZ - 0.05 - 10);
      hall.copy.visible = true;
      exiting = { t0: performance.now(), z0: camPos.z, x0: camPos.x, y0: camPos.y, endZ: hall.copy.position.z + HALL_CAM.z };
      cur.exit.target = -1.75;
      endEl.classList.remove('on');
    }
    function finishLoop() {
      var old = cur;
      old.exit.target = 0; old.exit.open = 0; old.exit.pivot.rotation.y = 0;
      old.door.target = 0; old.door.open = 0; old.door.pivot.rotation.y = 0;
      old.group.visible = false;
      hall.copy.visible = false;
      cur = null; vs = 0;
      goStop(0);
      camTarget.set(HALL_CAM.x + mouse.x * 0.35, HALL_CAM.y, HALL_CAM.z);
      camPos.copy(camTarget); camera.position.copy(camTarget);
      setDomMode('hall');
      exiting = null;
      unlock();
    }
    function showHall() {
      if (sala) { salaClose(); return; }
      if (!cur) { goStop(0); window.scrollTo(0, sectionTop()); return; }
      if (himg) { var k = doorIndexOf(cur); himgShow(k); setTimeout(closeAisle, 350); return; }
      animVs(0, Math.min(2800, 900 + vs * 0.25), closeAisle);
    }

    // pills de puertas (con ícono): click = ir a esa puerta; si ya estás ahí, entrar
    var hd = $('#hallDoors'), pills = [];
    function pillIcon(type) {
      var c = document.createElement('canvas'); c.width = 64; c.height = 64;
      drawIcon(c.getContext('2d'), type, 32, 32, 52, '#f3ece2');
      return el('img', { src: c.toDataURL(), alt: '' });
    }
    DOORS.forEach(function (d, i) {
      var b = el('button', { disabled: !d.active, title: d.active ? d.col.segment : 'Estamos renovando stock',
        onclick: function () { window.scrollTo(0, sectionTop()); openDoor(i); } },
        pillIcon(d.icon), el('span', { text: d.name }), d.active ? null : el('em', { text: 'sin stock' }));
      hd.appendChild(b); pills.push(b);
    });
    function syncPills() { pills.forEach(function (b, i) { b.classList.toggle('on', !!(cur && cur.door === hall.doors[i])); }); }
    goStop(0);
    $('#hudBack').addEventListener('click', showHall);
    $('#endBack').addEventListener('click', exitLoop);
    $('#endCheckout').addEventListener('click', goCheckout);

    /* --- interacción --- */
    var ray = new T.Raycaster(), ndc = new T.Vector2(), hovered = null;
    var tip = $('#tip');
    function inHall() { return !cur || scrollIn() < entryPx() * 0.5; }
    function targets() { return inHall() ? hall.clickable : cur.clickable; }
    stage.addEventListener('pointermove', function (e) {
      var r = stage.getBoundingClientRect();
      ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      ndc.y = -((e.clientY - r.top) / r.height) * 2 + 1;
      mouse.tx = ndc.x; mouse.ty = ndc.y;
      if (busy || anim || exiting) return;
      if (salaOn) return;
      if (himgVisible() && !cur) { if (hovered) { hovered = null; stage.style.cursor = ''; } tip.classList.remove('on'); return; }
      ray.setFromCamera(ndc, camera);
      var hit = ray.intersectObjects(targets(), false)[0];
      var obj = hit && hit.distance < 16 ? hit.object : null;
      if (obj !== hovered) {
        if (hovered && hovered.userData.base) hovered.scale.copy(hovered.userData.base);
        hovered = obj;
        stage.style.cursor = obj ? 'pointer' : '';
        if (obj && obj.userData.pid) {
          var p = Z.findProduct(obj.userData.pid);
          tip.querySelector('small').textContent = p.code;
          tip.querySelector('b').textContent = p.name;
          tip.querySelector('span').textContent = Z.inStock(p) ? fmt(p.price) : 'Sin stock';
          tip.querySelector('em').textContent = 'Click para ver';
          tip.classList.add('on');
        } else if (obj && obj.userData.door != null) {
          var dd = DOORS[obj.userData.door];
          tip.querySelector('small').textContent = dd.active ? 'COLECCIÓN ' + dd.col.num : 'ESTAMOS RENOVANDO STOCK';
          tip.querySelector('b').textContent = dd.name;
          tip.querySelector('span').textContent = dd.active ? byCat(dd.id).length + ' modelos' : '';
          tip.querySelector('em').textContent = dd.active ? 'Click para entrar' : 'Volvé pronto';
          tip.classList.add('on');
        } else if (obj && obj.userData.exit) {
          tip.querySelector('small').textContent = 'SALIDA';
          tip.querySelector('b').textContent = 'Volver a las puertas';
          tip.querySelector('span').textContent = '';
          tip.querySelector('em').textContent = 'Click para elegir otro pasillo';
          tip.classList.add('on');
        } else tip.classList.remove('on');
      }
      if (obj) { tip.style.left = (e.clientX - r.left) + 'px'; tip.style.top = (e.clientY - r.top) + 'px'; }
    });
    stage.addEventListener('pointerleave', function () { mouse.tx = 0; mouse.ty = 0; tip.classList.remove('on'); });
    stage.addEventListener('click', function (e) {
      if (!hovered || busy || e.target.closest('button,.mini')) return;
      tip.classList.remove('on');
      if (hovered.userData.exit) exitLoop();
      else if (hovered.userData.door != null) openDoor(hovered.userData.door);
      else if (hovered.userData.pid) PV.open(hovered.userData.pid);
    });

    /* --- loop --- */
    function resize() {
      var w = stage.clientWidth, h = stage.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
      
    }
    window.addEventListener('resize', resize); resize();
    setHeight();
    new IntersectionObserver(function (en) { visible = en[0].isIntersecting; }, { rootMargin: '100px' }).observe(section);
    function ease(k) { return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; }
    function smooth(k) { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); }

    function frame(now) {
      requestAnimationFrame(frame);
      var dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (anim) {
        var ka = Math.min(1, (now - anim.t0) / anim.dur);
        vs = anim.from + (anim.to - anim.from) * ease(ka);
        if (ka >= 1) { var cb = anim.cb; anim = null; if (cb) cb(); }
      }
      if (locked && Math.abs(section.getBoundingClientRect().top) > 1) window.scrollTo(0, sectionTop());
      // PARALLAX de la sala de puertas (imagen): el fondo se inclina apenas con el mouse y el carrito se mueve distinto (profundidad)
      if (himg && visible) {
        hpar.x += (mouse.tx - hpar.x) * Math.min(1, dt * 3.5); hpar.y += (mouse.ty - hpar.y) * Math.min(1, dt * 3.5);
        var bx = hpar.x, by = hpar.y;
        himg.style.transform = 'perspective(1400px) rotateY(' + (bx * 2.2).toFixed(3) + 'deg) rotateX(' + (-by * 1.4).toFixed(3) + 'deg) scale(1.06) translate(' + (-bx * 1.2).toFixed(3) + '%,' + (by * 0.9).toFixed(3) + '%)';
        if (cartOv) cartOv.style.transform = 'translateX(calc(-50% + ' + (bx * 18).toFixed(1) + 'px)) translateY(' + (-by * 8).toFixed(1) + 'px)';
        if (sala) sala.bg.style.transform = 'translate(' + (-bx * 1.2).toFixed(3) + '%,' + (by * 0.8).toFixed(3) + '%) scale(1.02)'; // parallax del fondo de la sala
      }
      if (sala) return; // en la sala (y mientras entra) no se dibuja el 3D del hall
      if (!visible || paused || (himgVisible() && !himg.classList.contains('fade') && !cur)) return;
      var tt = now / 1000;
      mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 3);
      mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 3);

      var s = cur ? scrollIn() : 0, e = entryPx(), vh = window.innerHeight;
      var tEntry = cur ? Math.min(1, s / e) : 0; // 0 = frente a las puertas, 1 = inicio del pasillo
      var u = cur && s > e + HOLD_A * vh ? Math.min(1, (s - e - HOLD_A * vh) / aislePx()) : 0; // con pausa al entrar y al final
      var look = smooth((tEntry - 0.35) / 0.65); // cuánto "mira" como en el pasillo
      setDomMode(!cur || tEntry < 0.55 ? 'hall' : 'aisle');

      // puertas
      hall.doors.forEach(function (d) {
        var hov = hovered && hovered.userData.door != null && hall.doors[hovered.userData.door] === d;
        var tg = d.target || (hov && d.d.active ? -0.28 : 0);
        d.open += (tg - d.open) * Math.min(1, dt * 2.6);
        d.shake = Math.max(0, d.shake - dt * 2);
        d.pivot.rotation.y = d.open + Math.sin(tt * 40) * 0.03 * d.shake;
        var foc = (!cur && hall.doors[hallStop] === d) || (cur && cur.door === d) ? 1 : 0;
        d.focus += (foc - d.focus) * Math.min(1, dt * 3);
        if (d.light) d.light.intensity = 0.7 + 1.1 * d.focus;
        if (d.sign) {
          var lv = 0.42 + 0.58 * d.focus;
          d.sign.mat.color.setScalar(lv);
          d.sign.cone.opacity = 0.18 + 0.5 * d.focus;
          d.sign.bulb.color.setScalar(0.35 + 0.65 * d.focus);
        }
      });

      // cámara
      var SP = stopPos(hallStop);
      if (!cur) {
        camTarget.set(SP.x + mouse.x * (hallStop ? 0.18 : 0.35), SP.y + Math.sin(tt * 0.8) * 0.01, SP.z);
      } else if (s <= e) {
        var p1x = cur.offX, p1z = hall.WZ + 2.2, p2z = cur.offZ + cur.CAM_START;
        var k = tEntry, a = (1 - k) * (1 - k), b = 2 * (1 - k) * k, c = k * k;
        camTarget.set(
          a * (SP.x + mouse.x * 0.2 * (1 - k)) + b * p1x + c * cur.offX,
          a * SP.y + b * 1.8 + c * 1.62,
          a * SP.z + b * p1z + c * p2z);
      } else {
        var lz = cur.CAM_START + (cur.CAM_END - cur.CAM_START) * u;
        camTarget.set(cur.offX, 1.62, cur.offZ + lz);
      }
      if (cur) {
        cur.exit.open += (cur.exit.target - cur.exit.open) * Math.min(1, dt * 2.6);
        cur.exit.pivot.rotation.y = cur.exit.open;
      }
      if (exiting && cur) {
        var kx = Math.min(1, (now - exiting.t0) / 3400), ek = ease(kx), sk = smooth((kx - 0.45) / 0.55);
        camTarget.set(
          exiting.x0 + (cur.offX + mouse.x * 0.35 - exiting.x0) * sk,
          exiting.y0 + (HALL_CAM.y - exiting.y0) * sk,
          exiting.z0 + (exiting.endZ - exiting.z0) * ek);
        look = 1 - sk;
        if (kx >= 1 && !exiting.done) { exiting.done = true; finishLoop(); }
      }
      var prevZ = camPos.z;
      if (exiting || snapCam) { camPos.copy(camTarget); snapCam = false; } else camPos.lerp(camTarget, Math.min(1, dt * (cur ? 5 : 2.4)));
      var speed = Math.abs(camPos.z - prevZ) / Math.max(dt, 0.001);
      phase += dt * Math.min(speed, 6) * 1.6;
      var bob = cur ? look : 0;
      camera.position.set(camPos.x + Math.sin(phase * 0.5) * 0.02 * bob, camPos.y + Math.sin(phase) * 0.018 * bob, camPos.z);
      camera.rotation.y = -mouse.x * (0.12 + 0.3 * look);
      camera.rotation.x = mouse.y * (0.06 + 0.08 * look) - 0.02 - 0.03 * look;
      cartG.rotation.z = Math.sin(phase * 0.5) * 0.008 * bob;
      cartG.position.y = 0.07 + Math.sin(phase) * 0.004 * bob;

      if (cur) {
        cur.floaters.forEach(function (m) {
          m.position.y = m.userData.baseY + Math.sin(tt * 1.4 + m.userData.phase) * 0.06;
          m.rotation.y = m.userData.baseRot + Math.sin(tt * 0.7 + m.userData.phase) * 0.18;
        });
        hudBar.style.transform = 'scaleY(' + u.toFixed(4) + ')';
        var idx = 0, best = 1e9;
        cur.stations.forEach(function (st, j) { var dd = Math.abs(st.wz - (camera.position.z - 2.5)); if (dd < best) { best = dd; idx = j; } });
        hudCount.textContent = pad(idx + 1) + ' / ' + pad(cur.N);
        if (!hintT || hudHint.textContent.indexOf('Para salir') < 0) hudHint.style.opacity = u > 0.04 ? 0 : 1;
        endEl.classList.toggle('on', u > 0.985 && !exiting);
      }
      if (hovered && hovered.userData.base) hovered.scale.copy(hovered.userData.base).multiplyScalar(1.12);
      for (var d = drops.length - 1; d >= 0; d--) {
        var o = drops[d];
        o.v += dt * 5; o.m.position.y -= o.v * dt * 2;
        if (o.m.position.y <= o.ty) { o.m.position.y = o.ty; drops.splice(d, 1); }
      }
      renderer.render(world, camera);
    }
    setDomMode('hall');
    syncBasket();
    requestAnimationFrame(frame);
    // se arman los pasillos de antemano (ocultos) para que sus lentes ya estén cargados al abrir la puerta
    setTimeout(function () { CATS.forEach(function (c, k) { setTimeout(function () { if (!aisles[c.id]) aisles[c.id] = buildAisle(c.id); }, k * 300); }); }, 1200);

    return {
      showHall: showHall,
      release: release,
      nudgeExit: function () {
        var b = $('#hudBack'); b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash');
        hudHint.textContent = 'Para salir, volvé por la puerta o cruzá la puerta del fondo';
        hudHint.style.opacity = 1;
        clearTimeout(hintT); hintT = setTimeout(function () { hudHint.textContent = 'Scrolleá para avanzar ↓ · Tocá un lente'; }, 3200);
      },
      locked: function () { return locked; },
      enterAisle: enterAisle,
      mode: function () { return cur && !inHall() ? 'aisle' : 'hall'; },
      cat: function () { return sala ? sala.cat : (cur && !inHall() ? cur.cat : null); },
      drop: function (pid, qty) { for (var q = 0; q < Math.min(qty, 6); q++) setTimeout(function () { basketAdd(pid, true); }, 250 + q * 140); },
      sync: function () { syncBasket(); salaCart(); },
      setPaused: function (b) { paused = b; if (!b) last = performance.now(); }
    };
  }

  /* ================= VISTA DE PRODUCTO (lente en "3D", colores, agregar, volver / checkout) ================= */
  var PV = (function () {
    var root = $('#pv'), stage = $('#pvStage');
    var fImg = $('#pvFront'), sImg = $('#pvSide'), gImg = $('#pvGroup'), floorEl = $('#pvFloor');
    var p = null, color = null, qty = 1, isOpen = false, lastFocus = null;
    var ang = 0, angT = 0, tiltX = 0, tiltY = 0, tX = 0, tY = 0, drag = null, view = 'front', pending = 0;
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

    function render() {
      if (!isOpen) return;
      requestAnimationFrame(render);
      if (!drag) ang += (angT - ang) * 0.14;
      tiltX += (tX - tiltX) * 0.08; tiltY += (tY - tiltY) * 0.08;
      if (view === 'group') {
        fImg.style.opacity = 0; sImg.style.opacity = 0; gImg.style.opacity = 1;
        gImg.style.transform = 'translateY(-50%) rotateY(' + (tiltX * 0.6) + 'deg) rotateX(' + (tiltY * 0.6) + 'deg)';
        floorEl.style.transform = 'scaleX(1)';
        return;
      }
      var a = ang, abs = Math.abs(a);
      var fo = clamp(1 - (abs - 32) / 26, 0, 1), so = clamp((abs - 32) / 26, 0, 1);
      fImg.style.opacity = fo;
      fImg.style.transform = 'translateY(-50%) rotateY(' + (a + tiltX) + 'deg) rotateX(' + tiltY + 'deg)';
      var sa = a - (a >= 0 ? 90 : -90);
      sImg.style.opacity = so;
      sImg.style.transform = 'translateY(-50%) rotateY(' + (sa + tiltX) + 'deg) rotateX(' + tiltY + 'deg)' + (a < 0 ? ' scaleX(-1)' : '');
      gImg.style.opacity = 0;
      floorEl.style.transform = 'scaleX(' + (0.7 + 0.3 * Math.abs(Math.cos(a * Math.PI / 180))) + ')';
    }
    function setView(v) {
      if (v === 'side') { view = 'front'; angT = 90; }
      else if (v === 'front') { view = 'front'; angT = 0; }
      else view = 'group';
      syncViews();
    }
    function syncViews() {
      var cur = view === 'group' ? 'group' : (Math.abs(angT) > 45 ? 'side' : 'front');
      Array.prototype.forEach.call($('#pvViews').children, function (b) { b.classList.toggle('on', b.getAttribute('data-v') === cur); });
    }
    Array.prototype.forEach.call($('#pvViews').children, function (b) {
      b.addEventListener('click', function (e) { e.stopPropagation(); setView(b.getAttribute('data-v')); });
    });

    stage.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button')) return;
      if (view === 'group') view = 'front';
      drag = { x: e.clientX, a0: ang };
      try { stage.setPointerCapture(e.pointerId); } catch (x) {}
    });
    stage.addEventListener('pointermove', function (e) {
      var r = stage.getBoundingClientRect();
      tX = ((e.clientX - r.left) / r.width - 0.5) * 16;
      tY = -((e.clientY - r.top) / r.height - 0.5) * 10;
      if (drag) { ang = angT = clamp(drag.a0 + (e.clientX - drag.x) * 0.45, -100, 100); }
    });
    function endDrag() {
      if (!drag) return;
      drag = null;
      angT = Math.abs(ang) < 45 ? 0 : (ang > 0 ? 90 : -90);
      syncViews();
    }
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);
    stage.addEventListener('pointerleave', function () { tX = 0; tY = 0; });

    function renderColors() {
      var box = $('#pvColors'); box.textContent = '';
      if (p.mkey) { // modelo del CRM: cada color es un artículo real, con su foto y su stock
        Z.variantsOf(p).forEach(function (v) {
          var c = Z.colorsOf(v)[0], on = v.id === p.id, ok = Z.inStock(v);
          box.appendChild(el('button', { class: (on ? 'on' : '') + (ok ? '' : ' out'), role: 'radio', 'aria-checked': String(on), 'aria-label': c.name + (ok ? '' : ' (sin stock)'), title: c.name + (ok ? '' : ' · sin stock'),
            onclick: function () { if (v.id !== p.id) show(v); } }, el('i', { style: colorSwatch(v, c) })));
        });
      } else Z.colorsOf(p).forEach(function (c) {
        box.appendChild(el('button', { class: c.id === color.id ? 'on' : '', role: 'radio', 'aria-checked': String(c.id === color.id), 'aria-label': c.name, title: c.name,
          onclick: function () { color = c; renderColors(); } }, el('i', { style: colorSwatch(p, c) })));
      });
      $('#pvColorName').textContent = color.name;
      stage.style.setProperty('--glow', hexA(color.hex || p.color, 0.6));
    }
    function renderDeal() {
      var u = units();
      $('#pvDeal').textContent = u ? Z.dealText(u) : (C.packs || []).map(function (k) { return k.units + ' por ' + fmt(k.price); }).join(' · ');
    }
    function setQ(q) { qty = clamp(q, 1, C.limits.maxQtyPerItem); $('#pvQty').textContent = qty; }

    // show: carga un artículo en la vista (al abrir, o al cambiar de color dentro del mismo modelo)
    function show(np) {
      p = np; color = Z.colorsOf(p)[0]; setQ(1);
      ang = angT = 0; view = 'front'; syncViews();
      fImg.src = p.image; fImg.alt = p.code + ' ' + p.name + ' de frente';
      sImg.src = p.side || p.image; sImg.alt = p.name + ' de perfil';
      var hasGroup = !!p.group && !p.mkey; // artículos del CRM: no hay foto de "colores" (los colores se eligen abajo)
      if (hasGroup) { gImg.src = p.group; gImg.alt = p.name + ' colores'; }
      $('#pvViews').querySelector('[data-v="group"]').style.display = hasGroup ? '' : 'none';
      $('#pvCode').textContent = p.code + '  ·  ' + catName(p.collection);
      $('#pvName').textContent = p.name;
      $('#pvDesc').textContent = p.desc;
      $('#pvPrice').textContent = fmt(p.price);
      $('#pvAfter').classList.remove('on');
      var ok = Z.inStock(p);
      root.classList.toggle('oos', !ok); // sin stock: imagen en gris y sin botón de compra
      $('#pvAdd').disabled = !ok;
      $('#pvAdd').lastChild.textContent = ok ? 'Agregar al carrito' : 'Sin stock';
      var inAisle = Store && Store.mode() === 'aisle';
      $('#pvBack').lastChild.textContent = inAisle ? 'Volver al pasillo' : 'Volver';
      $('#pvBack2').textContent = inAisle ? 'Volver al pasillo' : 'Seguir mirando';
      renderColors(); renderDeal();
    }
    function open(pid) {
      var np = Z.findProduct(pid); if (!np) return;
      if (window.ZT) ZT.mod(np.code || np.id);
      pending = 0;
      show(np);
      lastFocus = document.activeElement;
      isOpen = true;
      root.classList.add('open'); root.setAttribute('aria-hidden', 'false');
      document.documentElement.style.overflow = 'hidden';
      if (Store) Store.setPaused(true);
      requestAnimationFrame(render);
      setTimeout(function () { $('#pvAdd').focus(); }, 60);
    }
    function close(skipDrop) {
      if (!isOpen) return;
      isOpen = false;
      root.classList.remove('open'); root.setAttribute('aria-hidden', 'true');
      document.documentElement.style.overflow = '';
      if (Store) {
        if (!GX.isOpen()) Store.setPaused(false);
        if (pending && !skipDrop && Store.mode() === 'aisle') Store.drop(p.id, pending);
        else if (pending) Store.sync();
      }
      if (pending) { var m = $('#mini'); m.classList.remove('bump'); void m.offsetWidth; m.classList.add('bump'); }
      pending = 0;
      if (lastFocus && lastFocus.focus && !skipDrop) lastFocus.focus();
    }
    function add() {
      if (!Z.inStock(p)) return;
      addToCart(p.id, color.id, qty);
      pending += qty;
      $('#pvAfterTxt').textContent = 'Agregado: ' + qty + ' × ' + p.name + ' · ' + color.name;
      $('#pvAfter').classList.remove('on'); void $('#pvAfter').offsetWidth; $('#pvAfter').classList.add('on');
      $('#pvAdd').lastChild.textContent = 'Agregar otro';
      setQ(1); renderDeal();
    }
    $('#pvMinus').addEventListener('click', function () { setQ(qty - 1); });
    $('#pvPlus').addEventListener('click', function () { setQ(qty + 1); });
    $('#pvAdd').addEventListener('click', add);
    $('#pvBack').addEventListener('click', function () { close(); });
    $('#pvBack2').addEventListener('click', function () { close(); });
    $('#pvClose').addEventListener('click', function () { close(); });
    $('#pvCheckout').addEventListener('click', goCheckout);
    document.addEventListener('keydown', function (e) {
      if (!isOpen) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft') { view = 'front'; angT = angT <= -45 ? -90 : (angT >= 45 ? 0 : -90); syncViews(); }
      else if (e.key === 'ArrowRight') { view = 'front'; angT = angT >= 45 ? 90 : (angT <= -45 ? 0 : 90); syncViews(); }
    });
    return { open: open, close: close, isOpen: function () { return isOpen || GX.isOpen(); } };
  })();

  /* ================= GRILLA "VER TODOS": todos los modelos de una colección, en grande ================= */
  // Una tarjeta por modelo (foto grande, nombre, puntitos con sus colores reales). Tocar = abrir el producto.
  var GX = (function () {
    var root = null, body = null, title = null, isOpen = false, lastFocus = null, curId = null, only = false;
    function build() {
      title = el('h2', { id: 'gxTitle' });
      body = el('div', { class: 'gx-body' });
      root = el('div', { class: 'gx', id: 'gx', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'gxTitle', 'aria-hidden': 'true' },
        el('div', { class: 'gx-top' }, title, el('button', { class: 'pv-x', type: 'button', 'aria-label': 'Cerrar', onclick: close }, icon('i-x'))),
        body);
      document.body.appendChild(root);
      document.addEventListener('keydown', function (e) { if (isOpen && e.key === 'Escape' && !$('#pv').classList.contains('open')) close(); }, true); // captura: corre antes que el Escape de la ficha (que solo cierra la ficha)
    }
    function card(p) {
      var vars = Z.variantsOf(p), ok = vars.some(function (v) { return Z.inStock(v); });
      var dots = el('div', { class: 'gx-dots' }, vars.map(function (v) {
        return el('i', { class: Z.inStock(v) ? '' : 'out', title: Z.colorsOf(v)[0].name, style: colorSwatch(v, Z.colorsOf(v)[0]) });
      }));
      return el('button', { class: 'gx-card' + (ok ? '' : ' oos'), type: 'button', 'aria-label': p.name + ' · ' + (ok ? fmt(p.price) : 'sin stock'), onclick: function () { PV.open(p.id); } },
        el('span', { class: 'gx-ph' }, el('img', { src: p.image, alt: '', loading: 'lazy', draggable: 'false' })),
        el('b', { text: p.name }),
        el('span', { class: 'gx-meta' }, dots, el('em', { text: ok ? fmt(p.price) : 'Sin stock' })));
    }
    function fill() {
      var co = catOf(curId); if (!co) return;
      var groups = (only ? [co] : groupsOf(curId)).map(function (g) { return { g: g, list: byGroup(g.id) }; }).filter(function (x) { return x.list.length; });
      var n = groups.reduce(function (a, x) { return a + x.list.length; }, 0);
      title.textContent = co.name + ' · ' + n + (n === 1 ? ' modelo' : ' modelos');
      body.textContent = '';
      groups.forEach(function (x) {
        if (groups.length > 1) body.appendChild(el('p', { class: 'gx-sub' }, el('b', { text: x.g.num }), ' ' + x.g.name, el('span', { text: x.g.tag || '' })));
        body.appendChild(el('div', { class: 'gx-grid' }, x.list.map(card)));
      });
    }
    function open(catId, single) { // single: solo esa colección (celular: una cara = una colección), sin las que cuelgan de ella
      if (!catOf(catId)) return;
      if (!root) build();
      curId = catId; only = !!single; fill();
      lastFocus = document.activeElement;
      isOpen = true; root.classList.add('open'); root.setAttribute('aria-hidden', 'false');
      body.scrollTop = 0;
      document.documentElement.classList.add('gx-lock');
      if (Store) Store.setPaused(true);
    }
    function close() {
      if (!isOpen) return;
      isOpen = false; root.classList.remove('open'); root.setAttribute('aria-hidden', 'true');
      document.documentElement.classList.remove('gx-lock');
      if (Store) Store.setPaused(false);
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }
    document.addEventListener('zaluvo-stock', function () { if (isOpen) fill(); });
    return { open: open, close: close, isOpen: function () { return isOpen; } };
  })();

  /* ================= 03 · CARRITO ================= */
  function renderCart() {
    var c = calc(null);
    $('#pillCount').textContent = units();
    $('#pillTotal').textContent = fmt(c ? c.total : 0);

    var lines = $('#lines'); lines.textContent = '';
    if (!cart.length) {
      append(lines, el('div', { class: 'empty' },
        el('b', { text: 'Tu carrito está vacío' }),
        'Entrá a un pasillo y elegí tus lentes. Llevando más, pagás menos.',
        el('div', null, el('button', { class: 'btn btn-dark', onclick: function () { goStore(); } }, 'Ir a la tienda', icon('i-arrow')))));
    } else {
      c.lines.forEach(function (l) {
        var p = Z.findProduct(l.id), col = Z.findColor(p, l.color), k = l.id + '|' + l.color;
        append(lines, el('div', { class: 'line' },
          el('div', { class: 'th' }, el('img', { src: img(p), alt: '' })),
          el('div', { class: 'nm' }, el('small', { text: p.code }), el('b', { text: p.name }),
            el('span', null, el('i', { style: colorSwatch(p, col) }), col.name + ' · ' + fmt(p.price) + ' c/u')),
          el('div', { class: 'step' },
            el('button', { 'aria-label': 'Menos', text: '−', onclick: function () { setQty(k, l.qty - 1); } }),
            el('output', { text: l.qty }),
            el('button', { 'aria-label': 'Más', text: '+', onclick: function () { setQty(k, l.qty + 1); } })),
          el('div', { class: 'lt money', text: fmt(l.total) }),
          el('button', { class: 'rm', 'aria-label': 'Quitar ' + p.name, onclick: function () { setQty(k, 0); } }, icon('i-trash'))));
      });
    }
    var more = $('#cartMore'); more.textContent = '';
    CATS.forEach(function (cat) { more.appendChild(el('button', { text: '+ ' + cat.name, onclick: function () { goStore(cat.id); } })); });

    var sum = $('#sum'); sum.textContent = '';
    var u = units();
    var nudge = null;
    if (c) {
      var packTxt = c.packs.filter(function (k) { return k.name !== 'Unidad'; }).map(function (k) { return k.count + '× ' + k.name; }).join(' + ');
      if (c.deal) nudge = el('div', { class: 'nudge' + (/gratis a todo/.test(c.deal) && !/Sumá/.test(c.deal) ? ' done' : '') }, packTxt ? el('b', { text: 'Tenés ' + packTxt + '. ' }) : null, c.deal + '.');
      else if (packTxt) nudge = el('div', { class: 'nudge done', text: 'Tenés ' + packTxt + '. Ahorrás ' + fmt(c.discount) + '.' });
    }
    append(sum, [
      el('h3', { text: 'Resumen' }),
      el('div', { class: 'r' }, el('span', { text: 'Subtotal (' + u + (u === 1 ? ' unidad)' : ' unidades)') }), el('span', { class: 'money', text: fmt(c ? c.subtotal : 0) })),
      c && c.discount ? el('div', { class: 'r dis' }, el('span', { text: 'Precio pack (ahorrás ' + c.discountPct + '%)' }), el('span', { class: 'money', text: '− ' + fmt(c.discount) })) : null,
      el('div', { class: 'r' }, el('span', { text: 'Envío' }), el('span', { text: u >= (C.shipping.freeFromUnits || Infinity) ? 'Gratis a todo el país' : 'Se calcula en el checkout' })),
      el('div', { class: 'r tot' }, el('span', { text: 'Total' }), el('span', { class: 'money', text: fmt(c ? c.total : 0) })),
      nudge,
      el('button', { class: 'btn btn-accent', disabled: !cart.length, onclick: function () { Checkout.open(); } }, 'Checkout', icon('i-arrow')),
      el('p', { class: 'note', text: 'Sin cuentas ni contraseñas. Pagás por transferencia y reservamos tus lentes ' + HOLD_HOURS + ' horas.' }),
      el('div', { class: 'pays' }, el('span', { text: 'Transferencia' }))
    ]);

    renderLastOrder();
    renderMini(c);
    if (Store && Store.sync && !(PV && PV.isOpen())) Store.sync();
  }

  function renderMini(c) {
    var m = $('#mini'); m.textContent = '';
    if (!cart.length) { m.classList.remove('on'); return; }
    var u = units();
    var ul = el('ul');
    c.lines.slice(0, 3).forEach(function (l) {
      var p = Z.findProduct(l.id), k = l.id + '|' + l.color;
      ul.appendChild(el('li', null,
        el('img', { src: p.image, alt: '' }),
        el('div', { class: 'nm' }, el('b', { text: p.name }), el('small', { text: p.code + ' · ' + l.colorName })),
        el('div', { class: 'st' },
          el('button', { 'aria-label': 'Menos', text: '−', onclick: function () { setQty(k, l.qty - 1); } }),
          el('output', { text: l.qty }),
          el('button', { 'aria-label': 'Más', text: '+', onclick: function () { setQty(k, l.qty + 1); } })),
        el('div', { class: 'pr money', text: fmt(l.total) }),
        el('button', { class: 'x', 'aria-label': 'Quitar ' + p.name, onclick: function () { setQty(k, 0); } }, icon('i-x'))));
    });
    if (c.lines.length > 3) ul.appendChild(el('li', { class: 'more', text: '+ ' + (c.lines.length - 3) + ' más en el carrito' }));
    append(m, [
      el('h4', null, 'Tu carrito', el('span', { text: u + (u === 1 ? ' unidad' : ' unidades') })),
      ul,
      el('div', { class: 'tot' }, 'Total', el('b', { class: 'money', text: fmt(c.total) })),
      c.deal ? el('div', { class: 'deal' }, icon('i-tag'), el('span', { text: c.deal })) : null,
      el('button', { class: 'btn btn-accent', onclick: goCheckout }, 'Checkout', icon('i-arrow'))
    ]);
    m.classList.add('on');
  }

  function renderLastOrder() {
    var box = $('#lastOrder'); box.textContent = '';
    var lo = store.get(K.last, null);
    if (!lo || !lo.id) return;
    var d = new Date(lo.date || Date.now());
    append(box, el('div', { class: 'lastorder' },
      el('div', null, 'Tu último pedido: ', el('b', { text: lo.id }), ' · ' + fmt(lo.total) + ' · ' + (lo.method === 'mp' ? 'Mercado Pago' : 'Transferencia') + ' · ' + d.toLocaleDateString('es-AR')),
      lo.method === 'transfer'
        ? el('button', { text: 'Ver datos de pago', onclick: function () { Checkout.showTransfer(lo.id, lo.total); } })
        : el('a', { href: waLink('Hola! Consulto por mi pedido ' + lo.id), target: '_blank', rel: 'noopener noreferrer', text: 'Consultar' })));
  }

  /* ================= CHECKOUT ================= */
  var Checkout = (function () {
    var modal = $('#modal'), sheet = $('#sheet');
    var st = { method: 'ship', pay: 'transfer', busy: false, calc: null };
    var cust = Object.assign({ name: '', email: '', phone: '', dni: '', province: 'Buenos Aires', city: '', cp: '', address: '', notes: '' }, store.get(K.cust, {}) || {});
    cust.dni = ''; // el DNI ya no se pide
    var remember = !!store.get(K.cust, null) || true;
    if (store.get('zaluvo.method', null) === 'pickup') st.method = 'pickup';

    function openModal() {
      modal.classList.add('open'); modal.setAttribute('aria-hidden', 'false');
      document.documentElement.style.overflow = 'hidden';
      if (Store) Store.setPaused(true);
    }
    function close() {
      if (st.busy) return;
      modal.classList.remove('open'); modal.setAttribute('aria-hidden', 'true');
      document.documentElement.style.overflow = '';
      if (Store) Store.setPaused(false);
    }
    modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && modal.classList.contains('open')) close(); });

    function frame(stepN, title, sub) {
      sheet.textContent = '';
      append(sheet, el('button', { class: 'x', 'aria-label': 'Cerrar', onclick: close }, icon('i-x')));
      if (stepN) {
        var s = el('div', { class: 'steps', 'aria-hidden': 'true' });
        for (var i = 1; i <= 3; i++) s.appendChild(el('i', { class: i <= stepN ? 'on' : '' }));
        sheet.appendChild(s);
      }
      if (title) sheet.appendChild(el('h2', { id: 'mTitle', text: title }));
      if (sub) sheet.appendChild(el('p', { class: 'sub', text: sub }));
    }

    /* --- paso 1: datos --- */
    function field(name, label, opts) {
      opts = opts || {};
      var input;
      if (opts.select) {
        input = el('select', { id: 'f_' + name, name: name });
        opts.select.forEach(function (o) { input.appendChild(el('option', { value: o, text: o, selected: o === cust[name] })); });
      } else if (opts.area) {
        input = el('textarea', { id: 'f_' + name, name: name, maxlength: opts.max || 300, placeholder: opts.ph || '' });
        input.value = cust[name] || '';
      } else {
        input = el('input', { id: 'f_' + name, name: name, type: opts.type || 'text', autocomplete: opts.ac || 'on', inputmode: opts.im || null, maxlength: opts.max || 120, placeholder: opts.ph || '' });
        input.value = cust[name] || '';
      }
      input.addEventListener('input', function () { setErr(name, ''); }); // al corregir, se va el cartel de error
      return el('div', { class: 'f' + (opts.full ? ' full' : ''), 'data-f': name },
        el('label', { for: 'f_' + name, text: label }), input, el('div', { class: 'e' }));
    }
    /* --- paso 1: quién sos (nombre, celular y mail opcional) --- */
    function stepData() {
      openModal();
      frame(1, 'Tus datos', 'Sin cuentas ni contraseñas. Solo para avisarte por tu pedido.');
      var fields = el('div', { class: 'fields' },
        field('name', 'Nombre y apellido', { full: true, ac: 'name', max: 80 }),
        field('phone', 'Celular (WhatsApp)', { full: true, type: 'tel', ac: 'tel', im: 'tel', max: 30, ph: '223 1234567' }),
        field('email', 'Email (opcional)', { full: true, type: 'email', ac: 'email', max: 120 }));
      var hp = el('div', { class: 'hp', 'aria-hidden': 'true' }, el('label', { for: 'f_company', text: 'Empresa' }), el('input', { id: 'f_company', name: 'company', tabindex: '-1', autocomplete: 'off' }));
      var chk = el('input', { type: 'checkbox', id: 'f_remember' }); chk.checked = remember;
      append(sheet, [fields, hp,
        el('label', { class: 'chk', for: 'f_remember' }, chk, 'Recordar mis datos en este dispositivo'),
        el('div', { class: 'acts' },
          el('button', { class: 'linkbtn', text: 'Seguir comprando', onclick: close }),
          el('button', { class: 'btn btn-dark', onclick: toDelivery }, 'Continuar', icon('i-arrow')))]);
      var first = sheet.querySelector('input'); if (first && !first.value) setTimeout(function () { first.focus(); }, 60);
    }
    function readForm() {
      ['name', 'email', 'phone', 'cp', 'province', 'city', 'address', 'notes'].forEach(function (k) {
        var f = $('#f_' + k); if (f) cust[k] = f.value.trim();
      });
      var r = $('#f_remember'); if (r) remember = r.checked;
      var h = $('#f_company'); if (h) st.honeypot = h.value || '';
    }
    function setErr(name, msg) {
      var f = sheet.querySelector('[data-f="' + name + '"]'); if (!f) return;
      f.classList.toggle('err', !!msg); f.querySelector('.e').textContent = msg || '';
    }
    function focusErr() { var e = sheet.querySelector('.f.err input,.f.err select'); if (e) e.focus(); }
    function validateData() {
      var ok = true;
      function chk(name, cond, msg) { setErr(name, cond ? '' : msg); if (!cond) ok = false; }
      chk('name', cust.name.length >= 3, 'Ingresá tu nombre y apellido');
      var d = cust.phone.replace(/\D/g, '');
      chk('phone', d.length >= 8 && d.length <= 15, 'Ingresá tu celular con característica');
      chk('email', !cust.email || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cust.email), 'Email inválido');
      return ok;
    }
    function validateShip() {
      var ok = true;
      function chk(name, cond, msg) { setErr(name, cond ? '' : msg); if (!cond) ok = false; }
      chk('cp', !!Z.shippingZone(cust.cp), 'Código postal inválido');
      chk('city', cust.city.length >= 2, 'Ingresá la ciudad');
      chk('address', cust.address.length >= 4, 'Ingresá la dirección');
      return ok;
    }
    function saveCust() { if (remember) { store.set(K.cust, cust); store.set('zaluvo.method', st.method); } else { store.del(K.cust); store.del('zaluvo.method'); } }
    function toDelivery() {
      readForm();
      if (!validateData()) { focusErr(); return; }
      saveCust();
      stepDelivery();
    }

    /* --- paso 2: cómo lo recibís (envío a domicilio o retiro). Los datos de envío se piden solo si elige envío. --- */
    function mapsUrl(addr) { return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(addr); }
    function stepDelivery() {
      frame(2, '¿Cómo lo recibís?', 'Elegí envío a domicilio o retiro.');
      var pk = C.shipping.pickup || {};
      var seg = el('div', { class: 'seg', role: 'radiogroup' },
        el('button', { class: st.method === 'ship' ? 'on' : '', role: 'radio', 'aria-checked': String(st.method === 'ship'), onclick: function () { readForm(); st.method = 'ship'; stepDelivery(); } },
          'Envío a domicilio', el('small', { text: 'A todo el país' })),
        el('button', { class: st.method === 'pickup' ? 'on' : '', role: 'radio', 'aria-checked': String(st.method === 'pickup'), onclick: function () { readForm(); st.method = 'pickup'; stepDelivery(); } },
          'Retiro', el('small', { text: pk.cost ? fmt(pk.cost) + ' · Mar del Plata' : 'Sin costo · Mar del Plata' })));
      var body;
      if (st.method === 'ship') {
        var quote = el('p', { class: 'ship-quote', id: 'shipQuote' });
        body = el('div', null,
          el('div', { class: 'fields' },
            field('cp', 'Código postal', { ac: 'postal-code', max: 10, ph: '7600' }),
            field('province', 'Provincia', { select: C.provinces }),
            field('city', 'Ciudad', { full: true, ac: 'address-level2', max: 60 }),
            field('address', 'Calle, número, piso/depto', { full: true, ac: 'street-address', max: 120 }),
            field('notes', 'Notas (opcional)', { full: true, area: true, max: 300, ph: 'Horario, referencias…' })),
          quote);
        var showQuote = function () { // costo del envío, apenas el código postal es válido
          var cp = ($('#f_cp') || {}).value || '', txt = '', cls = 'ship-quote';
          if (cp.trim().length >= 4) {
            try { var c = calc({ method: 'ship', cp: cp.trim() }); txt = 'Envío a ' + c.zone.label + ': ' + (c.shipping === 0 ? 'gratis' : fmt(c.shipping)); cls += ' on'; }
            catch (e) { txt = ''; }
          }
          quote.textContent = txt; quote.className = cls;
        };
        setTimeout(function () { var f = $('#f_cp'); if (f) { f.addEventListener('input', showQuote); showQuote(); } }, 0);
      } else {
        body = pk.address
          ? el('a', { class: 'pick-card', href: mapsUrl(pk.address), target: '_blank', rel: 'noopener noreferrer' },
              el('span', { class: 'pc-ic', 'aria-hidden': 'true', text: '📍' }),
              el('span', { class: 'pc-tx' }, el('b', { text: pk.address }), el('small', { text: 'Tocá para ver cómo llegar en Google Maps' })),
              icon('i-arrow'))
          : el('div', { class: 'pick-card' },
              el('span', { class: 'pc-ic', 'aria-hidden': 'true', text: '📍' }),
              el('span', { class: 'pc-tx' }, el('b', { text: 'Retiro en Mar del Plata' }), el('small', { text: 'Coordinamos el punto y el horario por WhatsApp.' })));
      }
      append(sheet, [seg, body,
        el('div', { class: 'acts' },
          el('button', { class: 'linkbtn', text: '← Mis datos', onclick: function () { readForm(); stepData(); } }),
          el('button', { class: 'btn btn-dark', onclick: toSummary }, 'Continuar', icon('i-arrow')))]);
    }
    function toSummary() {
      readForm();
      if (st.method === 'ship' && !validateShip()) { focusErr(); return; }
      saveCust();
      try { st.calc = calc({ method: st.method, cp: cust.cp }); }
      catch (e) { if (st.method === 'ship') setErr('cp', e.message); else stepError(e.message); return; }
      stepSummary();
    }

    /* --- paso 3: resumen y pago --- */
    function stepSummary() {
      var c = st.calc;
      frame(3, 'Revisá y pagá', st.method === 'ship' ? 'Envío a ' + cust.address + ', ' + cust.city + ' (' + c.zone.label + ')' : 'Retiro' + (C.shipping.pickup.address ? ' en ' + C.shipping.pickup.address : ' en Mar del Plata'));
      var rs = el('div', { class: 'rs' });
      c.lines.forEach(function (l) {
        append(rs, el('div', { class: 'r' }, el('span', { text: l.qty + ' × ' + l.code + ' ' + l.name + ' · ' + l.colorName }), el('span', { class: 'money', text: fmt(l.total) })));
      });
      if (c.discount) append(rs, el('div', { class: 'r dis' }, el('span', { text: 'Precio pack (ahorrás ' + c.discountPct + '%)' }), el('span', { class: 'money', text: '− ' + fmt(c.discount) })));
      append(rs, el('div', { class: 'r' }, el('span', { text: st.method === 'ship' ? 'Envío' : 'Retiro' }), el('span', { class: 'money', text: c.shipping === 0 ? (st.method === 'ship' ? 'Gratis' : 'Sin costo') : fmt(c.shipping) })));
      append(rs, el('div', { class: 'r tot' }, el('span', { text: 'Total' }), el('span', { class: 'money', text: fmt(c.total) })));
      function payBtn(id, ic, icCls, title, sub) {
        return el('button', { class: st.pay === id ? 'on' : '', role: 'radio', 'aria-checked': String(st.pay === id), onclick: function () { st.pay = id; stepSummary(); } },
          el('span', { class: 'ic' + (icCls ? ' ' + icCls : ''), text: ic }), el('b', { text: title }), el('small', { text: sub }));
      }
      var payBtnEl = el('button', { class: 'btn btn-accent', id: 'payNow', onclick: pay },
        'Checkout · ' + fmt(c.total), icon('i-arrow'));
      append(sheet, [rs,
        el('div', { class: 'paysel', role: 'radiogroup', 'aria-label': 'Medio de pago' },
          payBtn('transfer', '$', 'tr', 'Transferencia', 'Te damos alias, ' + ((C.store.transfer && C.store.transfer.cbuLabel) || 'CBU') + ' y un código de pedido.')),
        el('p', { class: 'hold-note' }, icon('i-clock'), 'Al confirmar reservamos tus lentes por ' + HOLD_HOURS + ' horas. En ese tiempo transferís y nos mandás el comprobante por WhatsApp.'),
        el('div', { class: 'acts' },
          el('button', { class: 'linkbtn', text: '← Cambiar entrega', onclick: stepDelivery }),
          payBtnEl)]);
    }

    function localDemo() {
      return IS_FILE;
    }
    function localOrderId() {
      var a = new Uint8Array(3); crypto.getRandomValues(a);
      return 'ZLV-LOCAL-' + Array.prototype.map.call(a, function (b) { return (b + 256).toString(16).slice(1); }).join('').toUpperCase();
    }

    function pay() {
      if (st.busy) return;
      var btn = $('#payNow');
      st.busy = true; btn.disabled = true; btn.textContent = ''; btn.appendChild(el('span', { class: 'spin' })); btn.appendChild(document.createTextNode(' Procesando…'));
      if (!reqId) reqId = uid();
      var body = {
        items: cart.map(function (i) { return { id: i.id, color: i.color, qty: i.qty }; }),
        delivery: { method: st.method },
        customer: st.method === 'ship' ? cust : Object.assign({}, cust, { cp: '', city: '', address: '', notes: '', province: '' }), // retiro: no se mandan datos de envío
        payment: st.pay,
        expectedTotal: st.calc.total,
        clientRequestId: reqId,
        company: st.honeypot
      };
      if (localDemo()) { setTimeout(function () { st.busy = false; demoResult(); }, 900); return; }

      fetch('api/create-order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' })
        .then(function (r) {
          if (r.status === 404 && (IS_LOCALHOST || /\.netlify\.app$/.test(location.hostname))) return { demo: true }; // vista previa sin servidor de pagos
          return r.json().catch(function () { return { ok: false, error: 'Respuesta inválida del servidor' }; }).then(function (d) { d.status = r.status; return d; });
        })
        .then(function (d) {
          st.busy = false;
          if (d.demo) return demoResult();
          if (d.status === 409 && d.calc) { st.calc = d.calc; stepSummary(); return; }
          if (!d.ok) return stepError(d.error || 'No pudimos registrar el pedido.');
          var lo = { id: d.orderId, total: d.total, method: st.pay, date: Date.now() };
          store.set(K.last, lo);
          if (st.pay === 'mp') {
            if (typeof d.redirect === 'string' && /^https:\/\/([a-z0-9-]+\.)*mercadopago\.com(\.ar)?\//i.test(d.redirect)) {
              location.href = d.redirect;
            } else stepError('No pudimos abrir Mercado Pago.');
          } else {
            clearCart();
            if (window.ZT) ZT.ped(d.orderId);
            showTransfer(d.orderId, d.total, d.transfer, false, d.holdUntil);
            refreshStock(); // los lentes de este pedido quedaron reservados
          }
        })
        .catch(function () { st.busy = false; stepError('No hay conexión con la tienda. Probá de nuevo en un momento.'); });
    }

    // MODO LOCAL (abriendo index.html directo): no hay servidor, se simula para probar la experiencia.
    function demoResult() {
      var id = localOrderId(), total = st.calc.total;
      store.set(K.last, { id: id, total: total, method: st.pay, date: Date.now() });
      if (st.pay === 'transfer') { clearCart(); showTransfer(id, total, null, true, Date.now() + HOLD_HOURS * 3600000); return; }
      frame(3, 'Modo prueba local', 'Acá se abriría Mercado Pago. En Netlify esto es real; ahora solo simulamos el resultado.');
      append(sheet, el('div', { class: 'acts' },
        el('button', { class: 'btn btn-ghost', style: 'color:var(--ink);border-color:#d8d4ca', text: 'Simular rechazo', onclick: function () { result('rechazado', id); } }),
        el('button', { class: 'btn btn-dark', text: 'Simular pago aprobado', onclick: function () { result('aprobado', id); } })));
    }

    function stepError(msg) {
      frame(0, 'Algo no salió', msg);
      sheet.insertBefore(el('div', { class: 'big-ok e' }, icon('i-alert')), sheet.querySelector('h2'));
      var list = cart.map(function (i) { var p = Z.findProduct(i.id), cc = Z.findColor(p, i.color); return i.qty + 'x ' + p.code + ' ' + p.name + ' (' + (cc ? cc.name : '') + ')'; }).join(', ');
      append(sheet, el('div', { class: 'acts' },
        el('a', { class: 'wa-inline', href: waLink('Hola ZALUVO! Quiero comprar: ' + list), target: '_blank', rel: 'noopener noreferrer' }, icon('i-wa'), 'Comprar por WhatsApp'),
        el('button', { class: 'btn btn-dark', text: 'Reintentar', onclick: stepSummary })));
    }

    /* --- transferencia --- */
    function showTransfer(id, total, tr, demo, holdUntil) {
      tr = tr || C.store.transfer;
      openModal();
      var hd = holdUntil ? new Date(holdUntil) : null, hasta = hd ? pad(hd.getHours()) + ':' + pad(hd.getMinutes()) : '';
      frame(3, '¡Gracias por tu compra!', 'Tu pedido quedó reservado por ' + HOLD_HOURS + ' horas' + (hasta ? ' (hasta las ' + hasta + ' hs)' : '') + '. Transferí y mandale el comprobante a Matías por WhatsApp: ahí lo confirmamos.');
      sheet.appendChild(el('p', { class: 'hold-note warn' }, icon('i-clock'), 'Si en ' + HOLD_HOURS + ' horas no recibimos el comprobante, el pedido se cancela solo y los lentes vuelven a la tienda.'));
      sheet.insertBefore(el('div', { class: 'big-ok w' }, icon('i-clock')), sheet.querySelector('h2'));
      function kv(label, value, copy) {
        var b = copy ? el('button', { text: 'Copiar' }) : null;
        if (b) b.addEventListener('click', function () { copyText(String(copy)).then(function () { b.textContent = 'Copiado'; b.classList.add('ok'); setTimeout(function () { b.textContent = 'Copiar'; b.classList.remove('ok'); }, 1800); }); });
        return el('div', { class: 'kv' }, el('div', null, el('small', { text: label }), el('b', { text: value })), b);
      }
      var hasBank = !!(tr && tr.cbu && !/^0+$/.test(String(tr.cbu)) && !/completar/i.test(String(tr.bank || '')));
      var waMsg = 'Hola Matías! Hice el pedido ' + id + ' por ' + fmt(total) + '. Te paso el comprobante de pago.';
      var data = el('div', null,
        kv('Pedido (poné este código en el concepto)', id, id),
        kv('Monto exacto', fmt(total), String(Math.round(total))),
        hasBank ? kv('Alias', tr.alias, tr.alias) : null,
        hasBank ? kv(tr.cbuLabel || 'CBU', tr.cbu, tr.cbu) : null,
        hasBank ? kv('Titular · Banco', tr.holder + ' · ' + tr.bank, null) : null,
        kv('WhatsApp de Matías (comprobante)', C.store.payWhatsappLabel || '', C.store.payWhatsappLabel || ''));
      var box = el('div', { class: 'tbox' });
      var isPhone = window.matchMedia('(max-width: 900px)').matches;
      if (!isPhone && window.qrcode && !IS_FILE) {
        var qr = window.qrcode(0, 'M'); qr.addData(waLinkPay(waMsg)); qr.make();
        box.appendChild(el('div', null, el('div', { class: 'qr' }, el('img', { src: qr.createDataURL(6, 2), alt: 'QR para enviar el comprobante por WhatsApp' })),
          el('p', { class: 'qr-cap', text: 'Escaneá con el celu y mandale el comprobante a Matías por WhatsApp' })));
      } else if (!isPhone) {
        box.appendChild(el('div', null, el('div', { class: 'qr' }, el('b', { style: 'font-size:13px;text-align:center;color:#6b7386', text: 'El QR aparece cuando la tienda está online' }))));
      } else box.style.gridTemplateColumns = '1fr';
      box.appendChild(data);
      append(sheet, [box,
        demo ? el('p', { class: 'sub', style: 'margin-top:14px;color:#d14b12', text: 'Modo prueba local: el pedido no se registró en la planilla.' }) : null,
        el('div', { class: 'acts' },
          el('a', { class: 'wa-inline', href: waLinkPay(waMsg), target: '_blank', rel: 'noopener noreferrer' }, icon('i-wa'), 'Enviar comprobante a Matías'),
          el('button', { class: 'btn btn-dark', text: 'Listo', onclick: close }))]);
    }

    /* --- resultado Mercado Pago --- */
    function result(estado, id) {
      openModal();
      var lo = store.get(K.last, null);
      if (estado === 'aprobado') {
        clearCart();
        if (lo && lo.id === id) { lo.status = 'aprobado'; store.set(K.last, lo); }
        frame(3, '¡Listo, es tuyo!', 'Recibimos tu pago. Te escribimos por WhatsApp para coordinar la entrega.');
        sheet.insertBefore(el('div', { class: 'big-ok' }, icon('i-check')), sheet.querySelector('h2'));
      } else if (estado === 'pendiente') {
        frame(3, 'Pago en proceso', 'Mercado Pago está procesando tu pago. Te avisamos cuando se acredite.');
        sheet.insertBefore(el('div', { class: 'big-ok w' }, icon('i-clock')), sheet.querySelector('h2'));
      } else {
        frame(0, 'El pago no se completó', 'No se cobró nada. Tu carrito sigue guardado: podés intentar de nuevo o pagar por transferencia.');
        sheet.insertBefore(el('div', { class: 'big-ok e' }, icon('i-alert')), sheet.querySelector('h2'));
      }
      append(sheet, [
        el('div', { class: 'kv' }, el('div', null, el('small', { text: 'Pedido' }), el('b', { text: id }))),
        el('div', { class: 'acts' },
          el('a', { class: 'wa-inline', href: waLink('Hola ZALUVO! Consulto por mi pedido ' + id), target: '_blank', rel: 'noopener noreferrer' }, icon('i-wa'), 'WhatsApp'),
          estado === 'rechazado' && cart.length
            ? el('button', { class: 'btn btn-dark', text: 'Reintentar', onclick: function () { stepData(); } })
            : el('button', { class: 'btn btn-dark', text: 'Seguir mirando', onclick: close }))]);
    }

    return {
      open: function () { if (!cart.length) return; if (window.ZT) ZT.co(); stepData(); },
      showTransfer: showTransfer,
      result: result
    };
  })();


  /* ================= parámetros de URL (vuelta de MP / QR) ================= */
  function handleParams() {
    var q = new URLSearchParams(location.search);
    var pedido = q.get('pedido'), estado = q.get('estado');
    var tr = q.get('transferencia'), monto = q.get('monto');
    var validId = function (s) { return /^ZLV-[A-Z0-9-]{4,24}$/.test(s || ''); };
    if (validId(pedido) && /^(aprobado|pendiente|rechazado)$/.test(estado || '')) {
      Checkout.result(estado, pedido);
    } else if (validId(tr) && /^\d{1,9}$/.test(monto || '')) {
      Checkout.showTransfer(tr, Number(monto));
    }
    if (pedido || tr) history.replaceState(null, '', location.pathname + location.hash);
  }

  /* ================= reveal ================= */
  function initReveal() {
    var io = new IntersectionObserver(function (en) {
      en.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.15 });
    Array.prototype.forEach.call(document.querySelectorAll('.rv'), function (n) { io.observe(n); });
  }

  /* ================= arranque ================= */
  initChrome();
  initHero();
  renderPromos();
  renderCart();
  initReveal();
  handleParams();
  // v3.12: links directos a la tienda (para Facebook/Instagram): zaluvo.com.ar/costera, /perla, /alem, /acantilado, /tienda (Netlify los manda a /?col=...)
  function linkCol() { // null = entrada normal · '' = la tienda · 'costera' = esa colección abierta
    var q = (location.search.match(/[?&]col=([a-z]+)/i) || [])[1];
    if (!q) return null;
    q = q.toLowerCase();
    return ALLC.some(function (c) { return c.id === q; }) ? q : '';
  }
  var LINK = linkCol();
  function goLink() { if (LINK === null) return; setTimeout(function () { goStore(LINK || undefined); }, 300); }
  if (window.ZALUVO_MOBILE && window.ZALUVO_MOBILE.on) Promise.race([stockReady, new Promise(function (r) { setTimeout(r, 2500); })]).then(function () { window.ZALUVO_MOBILE.start({ sala3d: initMobileStore, openProduct: PV.open, openGrid: function (id) { GX.open(id, true); }, goCheckout: goCheckout }); goLink(); }); // MOBILE: exhibidor hexagonal (mobile.js), con los modelos del CRM
  function loadImg(src) {
    return new Promise(function (res) {
      if (!src) return res(null);
      var im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { res(null); }; im.src = src;
    });
  }
  var fontsReady = document.fonts && document.fonts.load ? Promise.all([document.fonts.load('900 60px Montserrat'), document.fonts.load('800 60px Montserrat'), document.fonts.load('700 30px Montserrat')]) : Promise.resolve();
  var brandReady = Promise.all(['logotipo', 'isologo', 'isotipo'].map(function (k) {
    return loadImg(IMG['brand/' + k]).then(function (im) { if (im) BRAND[k] = im; });
  }));
  // v3.13: ya no se descargan todas las fotos de producto al entrar (eran ~1,5 MB por visita, del catálogo viejo):
  // solo las usaban los pósters de los pasillos viejos, y hoy todas las colecciones tienen sala. El exhibidor carga las suyas.
  var doorsReady = Promise.resolve();
  Promise.race([Promise.all([fontsReady, brandReady, doorsReady, stockReady]), new Promise(function (r) { setTimeout(r, 2500); })]).then(function () {
    if (!(window.ZALUVO_MOBILE && window.ZALUVO_MOBILE.on)) { Store = initStore(); goLink(); } // MOBILE: sin tienda 3D
    renderCart();
  });
})();
