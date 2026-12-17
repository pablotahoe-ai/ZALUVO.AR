'use strict';
/*
 * ZALUVO — conexión del servidor de la tienda con el CRM (Firebase / Firestore, proyecto "zaluvo").
 * EL CRM MANDA: stock, reservas, precios, envíos y pedidos viven ahí. La tienda solo lee y crea pedidos.
 *
 * El servidor entra a Firebase con un usuario propio ("usuario tienda", email + contraseña) y así puede:
 *   - leer config/stock (modelos, stock, precios de packs, envíos) y config/pedidos (tablero, reservas)
 *   - agregar un pedido "Nuevo" al tablero, con el stock reservado HOLD_HOURS horas (aunque el CRM esté cerrado)
 * Plan gratis de Firebase: 2 lecturas por cada refresco de stock (máx. 1 por minuto por instancia) y 2-3 por pedido.
 *
 * Variables de entorno (Netlify):
 *   FB_API_KEY         clave web pública del proyecto Firebase (la misma que usa el CRM)
 *   FB_STORE_EMAIL     mail del usuario tienda (el mismo que figura en firestore.rules del CRM)
 *   FB_STORE_PASSWORD  contraseña del usuario tienda (SECRETA)
 * Si faltan, la tienda sigue mostrando el stock público (stock_publico/estado) pero no puede tomar pedidos.
 */
const PROJECT = process.env.FB_PROJECT || 'zaluvo';
const BASE = 'https://firestore.googleapis.com/v1/projects/' + PROJECT + '/databases/(default)/documents';
const DOCNAME = 'projects/' + PROJECT + '/databases/(default)/documents';
const HOLD_HOURS = 2;

function configured() { return !!(process.env.FB_API_KEY && process.env.FB_STORE_EMAIL && process.env.FB_STORE_PASSWORD); }

async function fx(url, opts, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(function () { ctrl.abort(); }, ms || 9000);
  try { return await fetch(url, Object.assign({}, opts, { signal: ctrl.signal })); }
  finally { clearTimeout(t); }
}

/* ---------- login del usuario tienda (el token dura 1 hora; se guarda en memoria) ---------- */
let tok = null, tokUntil = 0;
async function token() {
  const now = Date.now();
  if (tok && now < tokUntil) return tok;
  const r = await fx('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + encodeURIComponent(process.env.FB_API_KEY), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: process.env.FB_STORE_EMAIL, password: process.env.FB_STORE_PASSWORD, returnSecureToken: true })
  });
  const j = await r.json().catch(function () { return {}; });
  if (!r.ok || !j.idToken) throw Object.assign(new Error('Login tienda: ' + ((j.error && j.error.message) || r.status)), { code: 'CONFIG' });
  tok = j.idToken; tokUntil = now + Math.max(60, (Number(j.expiresIn) || 3600) - 300) * 1000;
  return tok;
}
async function authed(url, opts) {
  const h = Object.assign({ 'Authorization': 'Bearer ' + (await token()) }, (opts && opts.headers) || {});
  let r = await fx(url, Object.assign({}, opts, { headers: h }));
  if (r.status === 401) { tok = null; h.Authorization = 'Bearer ' + (await token()); r = await fx(url, Object.assign({}, opts, { headers: h })); }
  return r;
}

/* ---------- valores de Firestore (REST) <-> JSON ---------- */
function dec(v) {
  if (!v || typeof v !== 'object') return null;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return !!v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return String(v.stringValue);
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('arrayValue' in v) return ((v.arrayValue && v.arrayValue.values) || []).map(dec);
  if ('mapValue' in v) return decFields((v.mapValue && v.mapValue.fields) || {});
  return null;
}
function decFields(f) { const o = {}; Object.keys(f || {}).forEach(function (k) { o[k] = dec(f[k]); }); return o; }
function enc(x) {
  if (x === null || x === undefined) return { nullValue: null };
  if (typeof x === 'boolean') return { booleanValue: x };
  if (typeof x === 'number') return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
  if (typeof x === 'string') return { stringValue: x };
  if (Array.isArray(x)) return { arrayValue: { values: x.map(enc) } };
  return { mapValue: { fields: encFields(x) } };
}
function encFields(o) { const f = {}; Object.keys(o).forEach(function (k) { if (o[k] !== undefined) f[k] = enc(o[k]); }); return f; }

async function getDoc(path) { // → { exists, data, updateTime }
  const r = await authed(BASE + '/' + path);
  if (r.status === 404) return { exists: false, data: null, updateTime: null };
  if (!r.ok) throw new Error('Firestore ' + path + ' HTTP ' + r.status);
  const j = await r.json();
  return { exists: true, data: decFields(j.fields || {}), updateTime: j.updateTime || null };
}

/* ---------- estado del CRM → lo que la tienda necesita ---------- */
// Un pedido reserva stock si está "nuevo" y la reserva no venció, o si está "en preparación" (igual que pedReserva() del CRM).
function reserva(p, now) {
  if (!p) return false;
  if (p.estado === 'prep') return true;
  return p.estado === 'nuevo' && !(p.reservaHasta && p.reservaHasta <= now);
}
function cpRanges(t) { // "7600-7609, 7000" → ["7600-7609","7000-7000"]
  const out = [];
  String(t || '').split(/[,;]+/).forEach(function (x) {
    const m = x.trim().match(/^(\d{4})(?:\s*[-a]\s*(\d{4}))?$/);
    if (m) { const a = +m[1], b = +(m[2] || m[1]); out.push(Math.min(a, b) + '-' + Math.max(a, b)); }
  });
  return out;
}
// stockData: documento config/stock · lista: config/pedidos.lista
function build(stockData, lista, now) {
  const d = stockData || {}, items = Array.isArray(d.items) ? d.items : [], cols = Array.isArray(d.cols) ? d.cols : [];
  const colName = {}; cols.forEach(function (c) { colName[c.id] = String(c.n || ''); });
  const held = {};
  (lista || []).forEach(function (p) {
    if (!reserva(p, now)) return;
    (p.items || []).forEach(function (l) { held[l.id] = (held[l.id] || 0) + (Number(l.cant) || 1); });
  });
  const stock = {}, products = {}, byCode = {};
  items.forEach(function (i) {
    if (!i || !i.cod) return;
    const cod = String(i.cod);
    stock[cod] = Math.max(0, Math.floor((Number(i.stock) || 0) - (held[i.id] || 0)));
    byCode[cod] = { id: i.id, n: String(i.n || ''), c: colName[i.col] || '', cod: cod };
    if (!i.sinNombre) { products[cod] = { n: String(i.n || '').slice(0, 60), c: (colName[i.col] || '').slice(0, 60) }; if (i.foto) products[cod].f = String(i.foto).slice(0, 60); }
  });
  let web = null;
  if (Array.isArray(d.packs) && d.packs.length) {
    const e = (d.envio && Array.isArray(d.envio.zonas)) ? d.envio : null;
    web = {
      packs: d.packs.map(function (k) { return { n: String(k.n || ''), cant: Number(k.cant) || 1, precio: Number(k.precio) || 0 }; }),
      gratis: e ? Number(e.gratis) || 0 : null, retiro: e ? Number(e.retiro) || 0 : null, retiroDir: e ? String(e.retiroDir || '').slice(0, 120) : '',
      zonas: e ? e.zonas.map(function (z) { return { n: String(z.n || ''), cp: cpRanges(z.cp), costo: Number(z.costo) || 0 }; }) : null,
      ts: Number(d.webTs) || 0
    };
  }
  return { stock: stock, products: products, web: web, byCode: byCode };
}

// Lee el CRM en vivo (2 lecturas). Devuelve lo público + lo necesario para crear pedidos.
async function readCrm() {
  const got = await Promise.all([getDoc('config/stock'), getDoc('config/pedidos')]);
  const st = got[0], pe = got[1];
  const lista = (pe.exists && Array.isArray(pe.data.lista)) ? pe.data.lista : [];
  const b = build(st.exists ? st.data : {}, lista, Date.now());
  return { stock: b.stock, products: b.products, web: b.web, byCode: b.byCode, lista: lista, pedidosExists: pe.exists, pedidosTime: pe.updateTime };
}

// Solo el tablero (1 lectura). Lo usa el aviso de "quedan 30 minutos".
async function readPedidos() {
  const pe = await getDoc('config/pedidos');
  return (pe.exists && Array.isArray(pe.data.lista)) ? pe.data.lista : [];
}

// Agrega un pedido al tablero SIN tocar los demás (arrayUnion). Falla con code 'RETRY' si el tablero cambió desde que se leyó
// (otro pedido al mismo tiempo): quien llama vuelve a leer y a verificar el stock.
async function appendPedido(np, state) {
  const name = DOCNAME + '/config/pedidos';
  const write = state.pedidosExists
    ? { transform: { document: name, fieldTransforms: [{ fieldPath: 'lista', appendMissingElements: { values: [enc(np)] } }] }, currentDocument: { updateTime: state.pedidosTime } }
    : { update: { name: name, fields: { lista: enc([np]) } }, currentDocument: { exists: false } };
  const r = await authed(BASE + ':commit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: [write] }) });
  if (r.ok) return true;
  const j = await r.json().catch(function () { return {}; });
  const st = (j.error && j.error.status) || '';
  if (r.status === 409 || r.status === 412 || st === 'FAILED_PRECONDITION' || st === 'ABORTED' || st === 'ALREADY_EXISTS') throw Object.assign(new Error('El tablero cambió'), { code: 'RETRY' });
  throw new Error('Firestore commit HTTP ' + r.status + ' ' + st);
}

// Ficha del cliente en el CRM (una por teléfono). Si ya existe, no se toca. Nunca frena el pedido.
async function ensureCliente(id, c) {
  try {
    let etapa = '';
    try { const e = await getDoc('config/etapas'); if (e.exists && Array.isArray(e.data.lista) && e.data.lista[0]) etapa = String(e.data.lista[0].id || ''); } catch (x) {}
    const r = await authed(BASE + '/clientes?documentId=' + encodeURIComponent(id), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: encFields({ nombre: c.name, wsp: c.phone, email: c.email, etapa: etapa, origen: 'web', creado: Date.now(), creadoPor: 'Web' }) })
    });
    return r.ok || r.status === 409;
  } catch (e) { return false; }
}

// Visitas de la tienda (v3.11): agrega una visita a la lista del día visitas/AAAA-MM-DD y suma 1 al contador.
// 1 escritura, sin leer nada. Si el documento no existe, se crea.
async function appendVisita(dia, rec) {
  const name = DOCNAME + '/visitas/' + dia;
  const write = { update: { name: name, fields: {} }, updateMask: { fieldPaths: [] },
    updateTransforms: [{ fieldPath: 'lista', appendMissingElements: { values: [enc(rec)] } }, { fieldPath: 'n', increment: { integerValue: '1' } }] };
  const r = await authed(BASE + ':commit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: [write] }) });
  if (!r.ok) { const j = await r.json().catch(function () { return {}; }); throw new Error('visitas HTTP ' + r.status + ' ' + ((j.error && j.error.status) || '')); }
  return true;
}

module.exports = { HOLD_HOURS, configured, readCrm, readPedidos, appendPedido, appendVisita, ensureCliente, build, reserva, dec, decFields, enc, encFields, cpRanges };
