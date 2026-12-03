'use strict';
/*
 * GET /api/stock
 * Devuelve el stock disponible que publica el CRM (documento público stock_publico/estado, solo código → unidades).
 * Se guarda en memoria 60 s y el CDN lo cachea: aunque entre mucha gente, Firebase recibe pocas lecturas.
 * Si algo falla responde ok:false y la web deja todo "sin stock" (nunca vende lo que no sabe si hay).
 */
const L = require('../../server/lib.js');

const PROJECT = process.env.FB_PROJECT || 'zaluvo';
const KEY = process.env.FB_API_KEY || ''; // opcional: el documento stock_publico/estado es de lectura pública, no hace falta clave (y sin clave escrita Netlify no frena el deploy)
const URL = 'https://firestore.googleapis.com/v1/projects/' + PROJECT + '/databases/(default)/documents/stock_publico/estado' + (KEY ? '?key=' + KEY : '');
const TTL = 60 * 1000;
let cache = null, cacheAt = 0;

function parse(doc) {
  const f = (doc && doc.fields && doc.fields.m && doc.fields.m.mapValue && doc.fields.m.mapValue.fields) || {};
  const out = {};
  Object.keys(f).forEach(function (k) {
    const v = f[k] || {};
    const n = Number(v.integerValue != null ? v.integerValue : v.doubleValue);
    out[k] = isFinite(n) && n > 0 ? Math.floor(n) : 0;
  });
  return out;
}

exports.parse = parse;
exports.handler = async function (event) {
  if (event && event.httpMethod && event.httpMethod !== 'GET') return L.json(405, { ok: false, error: 'Método no permitido' });
  const now = Date.now();
  let res;
  if (cache && now - cacheAt < TTL) res = cache;
  else {
    try {
      const r = await fetch(URL);
      if (r.status === 404) res = { ok: true, stock: {}, ts: now };
      else if (!r.ok) throw new Error('HTTP ' + r.status);
      else res = { ok: true, stock: parse(await r.json()), ts: now };
      cache = res; cacheAt = now;
    } catch (e) {
      if (cache) res = cache; // si Firebase falla, se usa lo último que se supo
      else return L.json(502, { ok: false });
    }
  }
  const out = L.json(200, res);
  out.headers = Object.assign({}, out.headers, { 'Cache-Control': 'public, max-age=30, s-maxage=60', 'Netlify-CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' });
  return out;
};
