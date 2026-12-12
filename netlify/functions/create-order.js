'use strict';
/*
 * POST /api/create-order
 * EL CRM MANDA. Esta función:
 *   1) valida el pedido y lee el CRM en vivo (stock, reservas, precios y envíos de "Precios web")
 *   2) recalcula el total en el servidor (nunca confía en montos del navegador)
 *   3) agrega el pedido al TABLERO del CRM como "Nuevo", con el stock RESERVADO 2 horas (aunque el CRM esté cerrado)
 *   4) devuelve los datos de transferencia y hasta qué hora queda reservado
 * El pago es por transferencia: el cliente manda el comprobante por WhatsApp y en el CRM se pasa a "En preparación" a mano.
 * Si no paga en 2 horas, la reserva vence sola y el stock vuelve a la tienda.
 * (Mercado Pago automático queda para más adelante: netlify/functions/mp-webhook.js no se usa hoy.)
 */
const crypto = require('crypto');
const Z = require('../../catalog.js');
const L = require('../../server/lib.js');
const CRM = require('../../server/crm.js');
const S = require('./stock.js');

const PAY_METHODS = ['transfer'];
const DELIVERY = ['ship', 'pickup'];

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return L.json(405, { ok: false, error: 'Método no permitido' });

  try {
    if (!L.sameOrigin(event)) return L.json(403, { ok: false, error: 'Origen no permitido' });
    const ct = String((event.headers && (event.headers['content-type'] || event.headers['Content-Type'])) || '');
    if (ct.indexOf('application/json') !== 0) return L.json(415, { ok: false, error: 'Formato no soportado' });

    const body = L.parseBody(event);

    // Anti-bots: campo trampa invisible. Si viene lleno, respondemos "ok" falso sin hacer nada.
    if (body.company) return L.json(200, { ok: true, orderId: 'ZLV-000000-000000', total: 0 });

    const method = String(body.delivery && body.delivery.method);
    const pay = String(body.payment);
    if (DELIVERY.indexOf(method) < 0) throw L.bad('Método de entrega inválido');
    if (PAY_METHODS.indexOf(pay) < 0) throw L.bad('Medio de pago inválido');

    const customer = L.validateCustomer(body.customer, method);
    const items = (Array.isArray(body.items) ? body.items : []).map(function (i) {
      return { id: L.clean(i && i.id, 20), color: L.clean(i && i.color, 20), qty: Number(i && i.qty) };
    });
    const clientRequestId = L.clean(body.clientRequestId, 64).replace(/[^\w-]/g, '');

    if (!CRM.configured()) { console.error('Falta el usuario tienda (FB_API_KEY / FB_STORE_EMAIL / FB_STORE_PASSWORD)'); return L.json(503, { ok: false, error: 'La tienda está en configuración. Escribinos por WhatsApp.' }); }

    for (let attempt = 0; attempt < 4; attempt++) {
      // CRM en vivo: si no se puede leer, no se vende (nunca se vende lo que no sabemos si hay).
      let st;
      try { st = await CRM.readCrm(); }
      catch (e) { console.error('CRM', e && e.message); return L.json(503, { ok: false, error: 'No pudimos verificar el stock. Probá en un minuto.' }); }
      Z.loadCrm({ stock: st.stock, products: st.products, web: st.web });

      // Doble clic / reintento: mismo pedido.
      if (clientRequestId) {
        const dup = st.lista.filter(function (p) { return p && p.reqId === clientRequestId; })[0];
        if (dup) return L.json(200, { ok: true, orderId: dup.pedidoWeb || dup.id, total: dup.monto, transfer: Z.CATALOG.store.transfer, holdUntil: dup.reservaHasta || null, holdHours: CRM.HOLD_HOURS, duplicate: true });
      }

      let calc;
      try { calc = Z.computeOrder(items, { method: method, cp: customer.cp }); }
      catch (e) { throw L.bad(e.message); }

      // Stock real por artículo (descontadas las reservas vigentes).
      const lines = [];
      for (let k = 0; k < calc.lines.length; k++) {
        const l = calc.lines[k], it = st.byCode[l.code], disp = st.stock[l.code] || 0;
        if (!it) throw L.bad('Producto inexistente');
        if (disp < l.qty) return L.json(409, { ok: false, error: disp > 0 ? 'De ' + l.name + ' ' + l.colorName + ' quedan ' + disp + '. Ajustá la cantidad.' : l.name + ' ' + l.colorName + ' se quedó sin stock.', stock: true });
        lines.push({ id: it.id, n: it.n, c: it.c, cod: it.cod, cant: l.qty });
      }

      // Si el navegador mostró otro total (precios cambiados en el CRM), avisamos en vez de cobrar distinto.
      if (body.expectedTotal != null && Number(body.expectedTotal) !== calc.total) {
        return L.json(409, { ok: false, error: 'Los precios se actualizaron. Revisá el total.', total: calc.total, calc: calc });
      }

      const now = Date.now(), orderId = L.newOrderId();
      const digits = customer.phone.replace(/\D/g, ''), cliId = 'web_' + digits;
      const np = {
        id: 'w' + crypto.randomBytes(5).toString('hex'),
        web: true, pedidoWeb: orderId, reqId: clientRequestId || null,
        cli: cliId, nombre: customer.name, wsp: customer.phone, email: customer.email,
        pack: 'Web · ' + calc.units + (calc.units === 1 ? ' lente' : ' lentes'), cant: calc.units,
        items: lines, monto: calc.total, medio: 'Transferencia',
        estado: 'nuevo', creado: now, reservaHasta: now + CRM.HOLD_HOURS * 3600000, desc: false,
        detalle: { subtotal: calc.subtotal, descuento: calc.discount, envio: calc.shipping || 0 },
        entrega: {
          tipo: method === 'pickup' ? 'Retiro' : 'Envío', zona: calc.zone ? calc.zone.label : '',
          provincia: customer.province, ciudad: customer.city, cp: customer.cp, direccion: customer.address, dni: customer.dni, notas: customer.notes
        },
        hist: [{ ts: now, q: 'Web', t: 'Pedido ' + orderId + ' creado en la web (reserva de ' + CRM.HOLD_HOURS + ' h)' }]
      };

      try { await CRM.appendPedido(np, st); }
      catch (e) { if (e && e.code === 'RETRY') continue; throw e; } // entró otro pedido al mismo tiempo: releer y verificar de nuevo

      S.bust();
      await CRM.ensureCliente(cliId, customer);
      // Aviso al teléfono (Telegram). No frena ni rompe el pedido si falla.
      const money = function (n) { return '$' + Math.round(n).toLocaleString('es-AR'); };
      const hh = new Date(np.reservaHasta).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Argentina/Buenos_Aires' });
      await L.notify([
        '🕶 PEDIDO NUEVO ' + orderId + ' · ' + money(calc.total),
        customer.name + ' · ' + customer.phone,
        lines.map(function (l) { return l.cant + '× ' + l.n + (l.cod ? ' (' + l.cod + ')' : ''); }).join('\n'),
        method === 'pickup' ? 'Retiro' : 'Envío a ' + customer.address + ', ' + customer.city + ' (CP ' + customer.cp + ') · ' + money(calc.shipping || 0),
        customer.notes ? 'Nota: ' + customer.notes : '',
        'Transferencia · reservado hasta las ' + hh + ' hs',
        'https://wa.me/' + (digits.length === 10 ? '549' + digits : digits)
      ].filter(Boolean).join('\n'));
      return L.json(200, { ok: true, orderId: orderId, total: calc.total, transfer: Z.CATALOG.store.transfer, holdUntil: np.reservaHasta, holdHours: CRM.HOLD_HOURS });
    }
    return L.json(503, { ok: false, error: 'Hay muchos pedidos en este momento. Probá de nuevo.' });

  } catch (e) {
    if (e.code === 'INPUT') return L.json(400, { ok: false, error: e.message });
    if (e.code === 'CONFIG') { console.error(e.message); return L.json(503, { ok: false, error: 'La tienda está en configuración. Escribinos por WhatsApp.' }); }
    console.error('create-order', e && e.message);
    return L.json(500, { ok: false, error: 'No pudimos registrar el pedido. Probá de nuevo.' });
  }
};
