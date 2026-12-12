'use strict';
/*
 * Aviso "te quedan 30 minutos" (Telegram). Netlify la corre sola cada 10 minutos (ver netlify.toml).
 * Lee el tablero del CRM (1 lectura de Firestore por vuelta = 144 por día, dentro de lo gratis) y,
 * por cada pedido web que sigue en "Nuevo" (sin "Pago recibido") y al que le quedan entre 20 y 30 minutos
 * de reserva, manda un mensaje al grupo con el link al WhatsApp del cliente y el texto ya escrito.
 * No escribe nada en el CRM: como la ventana (10 min) es igual a la frecuencia, cada pedido avisa una sola vez.
 */
const L = require('../../server/lib.js');
const CRM = require('../../server/crm.js');

const WIN_HI = 30 * 60000, WIN_LO = 20 * 60000;

function money(n) { return '$' + Math.round(Number(n) || 0).toLocaleString('es-AR'); }
function hora(ts) { return new Date(ts).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Argentina/Buenos_Aires' }); }
function waNum(phone) { const d = String(phone || '').replace(/\D/g, ''); return d.length === 10 ? '549' + d : d; }

function pendientes(lista, now) {
  return (lista || []).filter(function (p) {
    if (!p || !p.web || p.estado !== 'nuevo' || !p.reservaHasta) return false;
    const falta = p.reservaHasta - now;
    return falta > WIN_LO && falta <= WIN_HI;
  });
}

function mensaje(p) {
  const nombre = String(p.nombre || '').split(' ')[0];
  const id = p.pedidoWeb || p.id;
  const txt = 'Hola ' + nombre + '! Te escribimos de ZALUVO por tu pedido ' + id + ' de ' + money(p.monto) +
    '. La reserva vence a las ' + hora(p.reservaHasta) + ' hs. ¿Pudiste hacer la transferencia? Si ya la hiciste, mandanos el comprobante por acá. ¡Gracias!';
  return [
    '⏰ QUEDAN 30 MIN · ' + id + ' · ' + money(p.monto),
    String(p.nombre || '') + ' · ' + String(p.wsp || ''),
    'Todavía no figura "Pago recibido". La reserva vence a las ' + hora(p.reservaHasta) + ' hs.',
    'Escribile (mensaje ya armado):',
    'https://wa.me/' + waNum(p.wsp) + '?text=' + encodeURIComponent(txt)
  ].join('\n');
}

exports.pendientes = pendientes;
exports.mensaje = mensaje;
exports.handler = async function () {
  if (!CRM.configured() || !process.env.TG_BOT_TOKEN || !process.env.TG_CHAT_ID) return { statusCode: 200, body: 'sin configurar' };
  try {
    const st = await CRM.readPedidos();
    const ps = pendientes(st, Date.now());
    for (let i = 0; i < ps.length; i++) await L.notify(mensaje(ps[i]));
    return { statusCode: 200, body: 'avisos: ' + ps.length };
  } catch (e) {
    console.error('hold-reminder', e && e.message);
    return { statusCode: 200, body: 'error' };
  }
};
