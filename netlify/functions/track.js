'use strict';
/*
 * POST /api/track — guarda UNA visita anónima en el CRM (Firestore visitas/AAAA-MM-DD, hora de Argentina).
 * La ciudad/provincia/país salen de Netlify (encabezado x-nf-geo, por la conexión; aproximado). No se guarda la IP.
 * 1 escritura por envío, sin lecturas: se agrega la visita a la lista del día (si la misma visita se manda de nuevo,
 * el CRM se queda con la última). Límite por instancia para que nadie gaste la cuota gratis de Firebase.
 */
const L = require('../../server/lib.js');
const CRM = require('../../server/crm.js');

const MAX_PER_DAY = 4000;      // por instancia: tope de seguridad (Firebase gratis = 20.000 escrituras por día)
const MAX_PER_MIN_IP = 20;     // por instancia y conexión
let day = '', count = 0;
const perIp = new Map();

function hoyAR(ts) { return new Date(ts - 3 * 3600000).toISOString().slice(0, 10); }
function txt(x, n) { return String(x == null ? '' : x).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n); }
function num(x, max) { const v = Math.floor(Number(x) || 0); return Math.max(0, Math.min(max, v)); }
function geo(h) {
  try {
    const raw = h['x-nf-geo'] || h['X-Nf-Geo'];
    if (raw) {
      const g = JSON.parse(Buffer.from(String(raw), 'base64').toString('utf8'));
      return { c: txt(g.city, 50), p: txt(g.subdivision && g.subdivision.name, 50), pa: txt(g.country && g.country.code, 3) };
    }
  } catch (e) {}
  return { c: '', p: '', pa: txt(h['x-country'] || h['X-Country'], 3) };
}
function clean(b, g, now) {
  const cols = {};
  if (b.cols && typeof b.cols === 'object') Object.keys(b.cols).slice(0, 12).forEach(function (k) {
    const id = txt(k, 30).replace(/[^\w-]/g, ''); if (id) cols[id] = num(b.cols[k], 86400);
  });
  const mods = (Array.isArray(b.mods) ? b.mods : []).slice(0, 30).map(function (m) { return txt(m, 40); }).filter(Boolean);
  const t = num(b.t, 9e15);
  return {
    k: txt(b.k, 16).replace(/[^a-z0-9]/g, ''), v: txt(b.v, 12).replace(/[^a-z0-9]/g, ''),
    t: (t && Math.abs(now - t) < 86400000) ? t : now, f: now,
    o: txt(b.o, 40), d: b.d === 'm' ? 'm' : 'pc', s: num(b.s, 86400),
    cols: cols, mods: mods, car: num(b.car, 999), co: b.co ? 1 : 0, pe: txt(b.pe, 30).replace(/[^\w-]/g, ''),
    c: g.c, p: g.p, pa: g.pa
  };
}

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: '' };
  const h = event.headers || {};
  // Solo desde la tienda: si el navegador dice de dónde viene, tiene que ser nuestro dominio.
  const from = h.origin || h.Origin || h.referer || h.Referer || '';
  if (from) { try { const o = new URL(from).origin; if (L.siteUrls().indexOf(o) < 0) return { statusCode: 403, body: '' }; } catch (e) { return { statusCode: 403, body: '' }; } }
  if (/bot|crawl|spider|headless/i.test(h['user-agent'] || '')) return { statusCode: 204, body: '' };
  if (!CRM.configured()) return { statusCode: 204, body: '' };
  const raw = String(event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : (event.body || ''));
  if (raw.length > 6000) return { statusCode: 413, body: '' };

  const now = Date.now(), d = hoyAR(now);
  if (d !== day) { day = d; count = 0; perIp.clear(); }
  if (++count > MAX_PER_DAY) return { statusCode: 204, body: '' };
  const ip = String(h['x-nf-client-connection-ip'] || h['client-ip'] || '');
  const m = Math.floor(now / 60000), key = ip + '|' + m, n = (perIp.get(key) || 0) + 1;
  perIp.set(key, n); if (perIp.size > 5000) perIp.clear();
  if (n > MAX_PER_MIN_IP) return { statusCode: 429, body: '' };

  let b; try { b = JSON.parse(raw); } catch (e) { return { statusCode: 400, body: '' }; }
  const rec = clean(b || {}, geo(h), now);
  if (!rec.k || !rec.v) return { statusCode: 400, body: '' };
  try { await CRM.appendVisita(d, rec); }
  catch (e) { console.error('track', e && e.message); }
  return { statusCode: 204, body: '' };
};
exports._clean = clean; exports._geo = geo; exports._hoyAR = hoyAR;
