'use strict';
/*
 * GET /api/stock
 * Devuelve lo que publica el CRM (documento público stock_publico/estado):
 *   stock:    { código → unidades disponibles }
 *   products: { código → { n: nombre, c: colección, f: foto opcional } }
 * Se guarda en memoria 60 s y el CDN lo cachea: aunque entre mucha gente, Firebase recibe pocas lecturas.
 * Si algo falla responde ok:false y la web deja todo "sin stock" (nunca vende lo que no sabe si hay).
 * create-order usa getStock() para validar cada pedido contra el CRM.
 */
const L = require('../../server/lib.js');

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
  return { stock: stock, products: products };
}

async function getStock() {
  const now = Date.now();
  if (cache && now - cacheAt < TTL) return cache;
  try {
    const r = await fetch(URL);
    let res;
    if (r.status === 404) res = { ok: true, stock: {}, products: {}, ts: now };
    else if (!r.ok) throw new Error('HTTP ' + r.status);
    else { const d = parse(await r.json()); res = { ok: true, stock: d.stock, products: d.products, ts: now }; }
    cache = res; cacheAt = now;
    return res;
  } catch (e) {
    if (cache) return cache; // si Firebase falla, se usa lo último que se supo
    return null;
  }
}

exports.parse = parse;
exports.getStock = getStock;
exports.handler = async function (event) {
  if (event && event.httpMethod && event.httpMethod !== 'GET') return L.json(405, { ok: false, error: 'Método no permitido' });
  const res = await getStock();
  if (!res) return L.json(502, { ok: false });
  const out = L.json(200, res);
  out.headers = Object.assign({}, out.headers, { 'Cache-Control': 'public, max-age=30, s-maxage=60', 'Netlify-CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' });
  return out;
};
