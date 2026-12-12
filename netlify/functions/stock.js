'use strict';
/*
 * GET /api/stock
 * Devuelve lo que publica el CRM (documento público stock_publico/estado):
 *   stock:    { código → unidades disponibles }
 *   products: { código → { n: nombre, c: colección, f: foto opcional } }
 * Se guarda en memoria 60 s y el CDN lo cachea: aunque entre mucha gente, Firebase recibe pocas lecturas.
 * Si algo falla responde ok:false y la web deja todo "sin stock" (nunca vende lo que no sabe si hay).
 * create-order usa getStock() para validar cada pedido contra el CRM.
 *
 * v3.6: si el servidor tiene el "usuario tienda" configurado (server/crm.js), lee el CRM EN VIVO (config/stock + config/pedidos):
 *   el stock disponible descuenta las reservas vigentes aunque el CRM esté cerrado, y también trae
 *   web: { packs, gratis, retiro, zonas } = precios y envíos de la pestaña "Precios web" del CRM.
 * Sin usuario tienda cae al documento público (stock_publico/estado), que el CRM actualiza cuando está abierto.
 */
const L = require('../../server/lib.js');
const CRM = require('../../server/crm.js');

const PROJECT = process.env.FB_PROJECT || 'zaluvo';
const KEY = process.env.FB_API_KEY || ''; // opcional: el documento stock_publico/estado es de lectura pública, no hace falta clave (y sin clave escrita Netlify no frena el deploy)
const URL = 'https://firestore.googleapis.com/v1/projects/' + PROJECT + '/databases/(default)/documents/stock_publico/estado' + (KEY ? '?key=' + KEY : '');
const TTL = 60 * 1000;
let cache = null, cacheAt = 0;

function fields(v) { return (v && v.mapValue && v.mapValue.fields) || {}; }
function num(v) { v = v || {}; const n = Number(v.integerValue != null ? v.integerValue : v.doubleValue); return isFinite(n) && n > 0 ? Math.floor(n) : 0; }
function str(v) { return String((v && v.stringValue) || '').slice(0, 60); }

function parse(doc) {
  const f = (doc && doc.fields) || {};
  const m = fields(f.m), p = fields(f.p);
  const stock = {}, products = {};
  Object.keys(m).forEach(function (k) { stock[k] = num(m[k]); });
  Object.keys(p).forEach(function (k) {
    const x = fields(p[k]);
    products[k] = { n: str(x.n), c: str(x.c) };
    if (x.f) products[k].f = str(x.f);
  });
  return { stock: stock, products: products, web: parseWeb(f.w) };
}
// Precios y envíos publicados por el CRM (campo w del documento público)
function parseWeb(v) {
  const w = CRM.dec(v);
  if (!w || !Array.isArray(w.packs) || !w.packs.length) return null;
  return {
    packs: w.packs.map(function (k) { return { n: String((k && k.n) || '').slice(0, 30), cant: Number(k && k.cant) || 1, precio: Number(k && k.precio) || 0 }; }),
    gratis: w.gratis == null ? null : Number(w.gratis) || 0, retiro: w.retiro == null ? null : Number(w.retiro) || 0, retiroDir: String(w.retiroDir || '').slice(0, 120),
    zonas: Array.isArray(w.zonas) ? w.zonas.map(function (z) { return { n: String((z && z.n) || '').slice(0, 40), cp: Array.isArray(z && z.cp) ? z.cp.map(String) : [], costo: Number(z && z.costo) || 0 }; }) : null,
    ts: Number(w.ts) || 0
  };
}

async function getStock() {
  const now = Date.now();
  if (cache && now - cacheAt < TTL) return cache;
  try {
    let res = null;
    if (CRM.configured()) { // CRM en vivo: descuenta las reservas vigentes
      try { const c = await CRM.readCrm(); res = { ok: true, stock: c.stock, products: c.products, web: c.web, ts: now, live: true }; }
      catch (e) { console.error('stock en vivo', e && e.message); } // si falla, se muestra el stock público
    }
    if (!res) {
      const r = await fetch(URL);
      if (r.status === 404) res = { ok: true, stock: {}, products: {}, web: null, ts: now };
      else if (!r.ok) throw new Error('HTTP ' + r.status);
      else { const d = parse(await r.json()); res = { ok: true, stock: d.stock, products: d.products, web: d.web, ts: now }; }
    }
    cache = res; cacheAt = now;
    return res;
  } catch (e) {
    if (cache) return cache; // si Firebase falla, se usa lo último que se supo
    return null;
  }
}

exports.parse = parse;
exports.getStock = getStock;
exports.bust = function () { cache = null; cacheAt = 0; }; // después de un pedido: el próximo /api/stock relee el CRM
exports.handler = async function (event) {
  if (event && event.httpMethod && event.httpMethod !== 'GET') return L.json(405, { ok: false, error: 'Método no permitido' });
  const res = await getStock();
  if (!res) return L.json(502, { ok: false });
  const out = L.json(200, res);
  out.headers = Object.assign({}, out.headers, { 'Cache-Control': 'public, max-age=30, s-maxage=60', 'Netlify-CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' });
  return out;
};
