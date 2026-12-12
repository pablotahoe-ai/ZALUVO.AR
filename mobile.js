/*
 * ZALUVO · MOBILE · exhibidor hexagonal giratorio
 * ------------------------------------------------------------
 * Una cara del prisma = una colección (línea). Cada cara muestra sus modelos.
 * Solo se activa en celulares (ver MQ). En escritorio este archivo no hace nada.
 *
 * Se engancha desde app.js:
 *   ZALUVO_MOBILE.on                      → true si es celular
 *   ZALUVO_MOBILE.start({openProduct})    → arma el exhibidor en #tienda
 *   ZALUVO_MOBILE.goTo('guemes')          → gira hasta esa colección
 * Usa catalog.js (fuente única): colecciones y productos (p.collection).
 */
(function () {
  'use strict';

  var MQ = '(max-width: 640px), (max-height: 520px) and (pointer: coarse)';
  var on = false;
  try { on = !!(window.matchMedia && window.matchMedia(MQ).matches); } catch (e) { on = false; }

  var api = window.ZALUVO_MOBILE = { on: on, start: function () {}, goTo: function () {} };
  if (!on) return;
  document.documentElement.classList.add('m');

  var ASPECT = 2.3; // ancho / alto típico de las fotos frontales

  function $(s, r) { return (r || document).querySelector(s); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function fmt(n) { return '$ ' + Math.round(Number(n) || 0).toLocaleString('es-AR'); }
  function norm(a) { a = a % 360; if (a > 180) a -= 360; if (a < -180) a += 360; return a; }

  function startExhibitor(app) {
    var Z = window.ZALUVO, C = Z && Z.CATALOG;
    var section = $('#tienda');
    if (!C || !section) return;

    /* ---------- datos: una cara por colección con modelos ---------- */
    var faces = [];
    (C.collections || []).forEach(function (c) {
      var items = (C.products || []).filter(function (p) { return p.collection === c.id && p.stock !== false && p.rep !== false; }); // un lente por modelo (los colores se eligen adentro)
      if (items.length) faces.push({ col: c, items: items });
    });
    faces.sort(function (a, b) { return String(a.col.num).localeCompare(String(b.col.num)); });
    var N = faces.length;
    if (N < 3) return; // el prisma necesita 3+ lados

    var step = 360 / N;
    var reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

    /* ---------- DOM ---------- */
    section.classList.add('nogl', 'mx-on');
    var root = el('div', 'mx'); root.id = 'mx';

    var headWrap = el('div', 'wrap');
    var sh = el('div', 'sec-head');
    sh.appendChild(el('span', 'num', '02'));
    sh.appendChild(el('span', null, 'La tienda'));
    sh.appendChild(el('i'));
    sh.appendChild(el('span', 'aux', 'Girá y elegí'));
    headWrap.appendChild(sh);
    root.appendChild(headWrap);

    var scene = el('div', 'mx-scene');
    var floor = el('div', 'mx-floor');
    var prism = el('div', 'mx-prism');
    var cap = el('div', 'mx-cap');
    prism.appendChild(cap);
    scene.appendChild(floor);
    scene.appendChild(prism);
    root.appendChild(scene);

    var hint = el('div', 'mx-hint');
    hint.appendChild(el('span', null, '‹'));
    hint.appendChild(el('em', null, 'Arrastrá para girar'));
    hint.appendChild(el('span', null, '›'));
    root.appendChild(hint);

    var info = el('div', 'mx-info');
    var infoNo = el('div', 'mx-no');
    var infoName = el('h3');
    var infoSeg = el('div', 'mx-seg');
    var infoSlogan = el('p', 'mx-slogan');
    var infoDesc = el('p', 'mx-desc');
    info.appendChild(infoNo); info.appendChild(infoName); info.appendChild(infoSeg);
    info.appendChild(infoSlogan); info.appendChild(infoDesc);
    var infoWrap = el('div', 'wrap');
    infoWrap.appendChild(info);
    root.appendChild(infoWrap);

    var shades = [], grids = [];

    faces.forEach(function (f, i) {
      var face = el('div', 'mx-face');
      face.style.setProperty('--a', (i * step) + 'deg');
      var panel = el('div', 'mx-panel');
      var fh = el('div', 'mx-fhead');
      fh.appendChild(el('b', null, f.col.num));
      fh.appendChild(el('span', null, f.col.name));
      fh.appendChild(el('em', null, f.col.tag || ''));
      var grid = el('div', 'mx-grid');
      f.items.forEach(function (p) {
        var b = el('button', 'mx-lens');
        b.type = 'button';
        b.setAttribute('aria-label', p.name + ' · ' + fmt(p.price));
        var im = el('img');
        im.src = p.image; im.alt = ''; im.draggable = false; im.decoding = 'async';
        b.appendChild(im);
        b.addEventListener('click', function () {
          if (moved) return;
          if (Math.abs(norm(i * step + ang)) > 24) { rotateTo(i); return; } // cara de costado: primero se gira
          stopAuto();
          if (app && app.openProduct) app.openProduct(p.id);
        });
        grid.appendChild(b);
      });
      // pie de la cara: botón que abre la grilla con todos los modelos en grande
      var foot = el('button', 'mx-ffoot', 'Ver los ' + f.items.length + ' en grande');
      foot.type = 'button';
      foot.addEventListener('click', function () {
        if (moved) return;
        if (Math.abs(norm(i * step + ang)) > 24) { rotateTo(i); return; }
        stopAuto();
        if (app && app.openGrid) app.openGrid(f.col.id);
      });
      var shade = el('div', 'mx-shade');
      panel.appendChild(fh); panel.appendChild(grid); panel.appendChild(foot); panel.appendChild(shade);
      face.appendChild(panel);
      prism.appendChild(face);
      shades.push(shade); grids.push(grid);
    });

    section.appendChild(root);

    /* ---------- medidas ---------- */
    var W = 280, H = 480, AP = 242, R = 280;
    function measure() {
      var vw = root.clientWidth || window.innerWidth;
      var vh = window.innerHeight || 700;
      W = Math.max(216, Math.min(vw * 0.74, 330));
      H = Math.max(470, Math.min(vh * 0.74, 600));
      AP = W / (2 * Math.tan(Math.PI / N));
      R = W / (2 * Math.sin(Math.PI / N));
      root.style.setProperty('--mx-w', W + 'px');
      root.style.setProperty('--mx-h', H + 'px');
      root.style.setProperty('--mx-ap', AP + 'px');
      // tapa superior: polígono regular visto desde arriba
      cap.style.width = (2 * R) + 'px'; cap.style.height = (2 * R) + 'px';
      cap.style.left = (-R) + 'px'; cap.style.top = (-R) + 'px';
      var pts = [];
      for (var k = 0; k < N; k++) {
        var t = (k + 0.5) * step * Math.PI / 180;
        pts.push((50 + 50 * Math.sin(t)).toFixed(2) + '% ' + (50 + 50 * Math.cos(t)).toFixed(2) + '%');
      }
      cap.style.clipPath = 'polygon(' + pts.join(',') + ')';
      cap.style.webkitClipPath = cap.style.clipPath;
      // grilla de cada cara: columnas y alto de fila según la cantidad de modelos
      var headH = 64, footH = 44, padX = 14, areaH = H - headH - footH - 16, areaW = W - padX * 2;
      faces.forEach(function (f, i) {
        var n = f.items.length, cols = n <= 4 ? 1 : 2, rows = Math.ceil(n / cols);
        var cw = areaW / cols;
        var rowH = Math.min(areaH / rows, cw * 0.9 / ASPECT * 1.7);
        var lw = Math.min(cw * 0.9, rowH * 0.8 * ASPECT);
        var g = grids[i];
        g.style.setProperty('--cols', cols);
        g.style.setProperty('--rowh', rowH.toFixed(1) + 'px');
        g.style.setProperty('--lw', lw.toFixed(1) + 'px');
        g.classList.toggle('odd', cols === 2 && n % 2 === 1);
      });
    }

    /* ---------- rotación ---------- */
    var ang = 0, target = 0, vel = 0;
    var pressed = false, dragging = false, moved = false;
    var downX = 0, downY = 0, lastX = 0, lastT = 0;
    var raf = 0, lastF = 0, frontIdx = -1, visible = true, idleT = 0;

    function pvOpen() { var pv = $('#pv'), gx = $('#gx'); return !!((pv && pv.classList.contains('open')) || (gx && gx.classList.contains('open'))); }

    function setInfo(i) {
      var f = faces[i], c = f.col;
      infoNo.textContent = c.num + ' · ' + f.items.length + (f.items.length === 1 ? ' modelo' : ' modelos');
      infoName.textContent = c.name;
      infoSeg.textContent = c.segment || c.tag || '';
      infoSlogan.textContent = c.slogan || '';
      infoDesc.textContent = c.desc || '';
    }

    function apply() {
      prism.style.transform = 'translateZ(' + (-AP).toFixed(2) + 'px) rotateY(' + ang.toFixed(3) + 'deg)';
      for (var i = 0; i < N; i++) {
        var rel = Math.abs(norm(i * step + ang));
        var s = Math.min(1, rel / (step * 1.2));
        shades[i].style.opacity = (s * 0.66).toFixed(3);
      }
      var fi = (((Math.round(-ang / step)) % N) + N) % N;
      if (fi !== frontIdx) { frontIdx = fi; setInfo(fi); }
    }

    function frame(now) {
      raf = 0;
      var dt = Math.min(50, (now - lastF) || 16); lastF = now;
      if (!dragging) {
        var diff = target - ang;
        if (Math.abs(diff) < 0.03) ang = target;
        else ang += diff * (1 - Math.exp(-dt / 130));
      }
      apply();
      if (dragging || Math.abs(target - ang) >= 0.03) raf = requestAnimationFrame(frame);
    }
    function kick() { if (!raf) { lastF = performance.now(); raf = requestAnimationFrame(frame); } }

    function rotateTo(i) {
      var k = Math.round(-target / step);
      var f = ((k % N) + N) % N;
      var d = i - f;
      if (d > N / 2) d -= N;
      if (d < -N / 2) d += N;
      target = -(k + d) * step;
      scheduleAuto(6500);
      kick();
    }

    /* giro automático: cada tanto pasa a la cara siguiente */
    function stopAuto() { clearTimeout(idleT); }
    function scheduleAuto(delay) {
      clearTimeout(idleT);
      if (reduce) return;
      idleT = setTimeout(autoStep, delay || 5000);
    }
    function autoStep() {
      if (!visible || document.hidden || pvOpen() || pressed) { scheduleAuto(1500); return; }
      target = (Math.round(target / step) - 1) * step;
      kick();
      scheduleAuto(4200);
    }

    /* ---------- gestos ---------- */
    scene.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pressed = true; dragging = false; moved = false;
      downX = lastX = e.clientX; downY = e.clientY; lastT = e.timeStamp; vel = 0;
      stopAuto();
    });
    scene.addEventListener('pointermove', function (e) {
      if (!pressed) return;
      if (!dragging) {
        var ax = Math.abs(e.clientX - downX), ay = Math.abs(e.clientY - downY);
        if (ax > 8 && ax > ay) {
          dragging = true; moved = true;
          try { scene.setPointerCapture(e.pointerId); } catch (x) {}
        } else return;
      }
      var dx = e.clientX - lastX;
      var da = dx * (57.3 / W) * 1.1;
      ang += da; target = ang;
      var dt = Math.max(1, e.timeStamp - lastT);
      vel = vel * 0.7 + (da / dt) * 0.3;
      lastX = e.clientX; lastT = e.timeStamp;
      kick();
    });
    function release() {
      if (!pressed) return;
      pressed = false;
      if (dragging) {
        dragging = false;
        var go = Math.max(-step * 1.6, Math.min(step * 1.6, vel * 200));
        target = Math.round((ang + go) / step) * step;
        kick();
      }
      scheduleAuto(5000);
    }
    scene.addEventListener('pointerup', release);
    scene.addEventListener('pointercancel', release);
    // el click que sigue a un arrastre no debe abrir nada (lo filtra `moved`)

    /* ---------- vida del componente ---------- */
    var rt = 0, lastVW = window.innerWidth, lastVH = window.innerHeight;
    window.addEventListener('resize', function () {
      // la barra del navegador al scrollear cambia el alto un poco: eso no re-mide (evita que "respire")
      if (window.innerWidth === lastVW && Math.abs(window.innerHeight - lastVH) < 160) return;
      lastVW = window.innerWidth; lastVH = window.innerHeight;
      clearTimeout(rt);
      rt = setTimeout(function () { measure(); apply(); }, 120);
    });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) {
        visible = en[0].isIntersecting;
        if (visible) scheduleAuto(3000); else stopAuto();
      }, { threshold: 0.25 }).observe(root);
    }

    measure();
    apply();
    scheduleAuto(4500);

    api.goTo = function (id) {
      for (var i = 0; i < N; i++) if (faces[i].col.id === id) { rotateTo(i); return; }
    };
    api.faces = N;
  }

  /* ---------- Promos: carrusel que avanza solo y se arrastra con el dedo ---------- */
  function buildPromos() {
    var Z = window.ZALUVO, C = Z && Z.CATALOG;
    var section = $('#promos');
    var list = (C && C.promos) || [];
    var wrap = section && $('.wrap', section);
    if (!wrap || !list.length) return;

    var reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

    var root = el('div', 'mp');
    var scroller = el('div', 'mp-scroll');
    scroller.setAttribute('role', 'region');
    scroller.setAttribute('aria-label', 'Promociones');
    var dotsEl = el('div', 'mp-dots');
    var dots = [];
    var cards = list.map(function (pr, i) {
      var card = el('article', 'mp-card' + (pr.hot ? ' hot' : ''));
      card.appendChild(el('span', 'mp-num', (i < 9 ? '0' : '') + (i + 1)));
      card.appendChild(el('span', 'mp-tag', pr.tag));
      var Zt = (window.ZALUVO && window.ZALUVO.tx) || function (x) { return x; }; // precios vigentes del CRM
      var h3 = el('h3', 'mp-title', Zt(pr.title)); h3.setAttribute('data-tx', pr.title);
      var tp = el('p', 'mp-text', Zt(pr.text)); tp.setAttribute('data-tx', pr.text);
      card.appendChild(h3);
      card.appendChild(tp);
      if (pr.image) {
        var im = el('img', 'mp-img'); im.src = pr.image; im.alt = ''; im.draggable = false;
        card.appendChild(im);
      }
      var lg = el('img', 'mp-logo'); lg.src = 'assets/brand/logotipo-white.png'; lg.alt = ''; lg.draggable = false;
      card.appendChild(lg);
      scroller.appendChild(card);
      var d = el('button', 'mp-dot');
      d.type = 'button';
      d.setAttribute('aria-label', 'Promo ' + (i + 1));
      d.addEventListener('click', function () { goTo(i); schedule(6000); });
      dotsEl.appendChild(d);
      dots.push(d);
      return card;
    });
    root.appendChild(scroller);
    root.appendChild(dotsEl);
    wrap.appendChild(root);
    section.classList.add('mp-on');

    var n = cards.length, cur = 0, pressed = false, drag = null, vis = true, idleT = 0, raf = 0;

    function centerOf(i) { var k = cards[i]; return k.offsetLeft - (scroller.clientWidth - k.offsetWidth) / 2; }
    function nearest() {
      var c = scroller.scrollLeft + scroller.clientWidth / 2, best = 0, bd = 1e9;
      cards.forEach(function (k, i) { var d = Math.abs(k.offsetLeft + k.offsetWidth / 2 - c); if (d < bd) { bd = d; best = i; } });
      return best;
    }
    function mark() {
      raf = 0;
      var i = nearest();
      if (i === cur && dots[i].classList.contains('on')) return;
      cur = i;
      dots.forEach(function (d, k) { d.classList.toggle('on', k === i); });
    }
    function goTo(i) {
      scroller.scrollTo({ left: centerOf(i), behavior: reduce ? 'auto' : 'smooth' });
    }
    scroller.addEventListener('scroll', function () { if (!raf) raf = requestAnimationFrame(mark); }, { passive: true });

    /* giro automático */
    function schedule(ms) { clearTimeout(idleT); if (reduce) return; idleT = setTimeout(tick, ms || 4200); }
    function tick() {
      if (!vis || document.hidden || pressed) { schedule(1500); return; }
      goTo((cur + 1) % n);
      schedule(4200);
    }

    /* dedo: el navegador desliza solo; mouse: arrastre manual */
    scroller.addEventListener('pointerdown', function (e) {
      pressed = true; clearTimeout(idleT);
      if (e.pointerType === 'mouse' && e.button === 0) {
        drag = { x: e.clientX, l: scroller.scrollLeft };
        scroller.classList.add('drag');
      }
    });
    scroller.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x;
      if (Math.abs(dx) > 3) { try { scroller.setPointerCapture(e.pointerId); } catch (x) {} }
      scroller.scrollLeft = drag.l - dx;
    });
    function up() {
      pressed = false;
      if (drag) { drag = null; scroller.classList.remove('drag'); goTo(nearest()); }
      schedule(5500);
    }
    scroller.addEventListener('pointerup', up);
    scroller.addEventListener('pointercancel', up);

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) {
        vis = en[0].isIntersecting;
        if (vis) schedule(3000); else clearTimeout(idleT);
      }, { threshold: 0.3 }).observe(root);
    }
    mark();
    schedule(4200);
  }

  api.start = function (app) {
    try { buildPromos(); } catch (e) { if (window.console) console.error('[ZALUVO mobile] promos', e); }
    // Exhibidor 3D (el mismo de la PC, lo arma app.js). Si el celular no puede con el 3D, queda el exhibidor plano.
    var ok3d = false;
    try { ok3d = !!(app && app.sala3d && app.sala3d()); } catch (e) { if (window.console) console.error('[ZALUVO mobile] exhibidor 3D', e); }
    if (!ok3d) { try { startExhibitor(app); } catch (e2) { if (window.console) console.error('[ZALUVO mobile] exhibidor', e2); } }
  };
})();
