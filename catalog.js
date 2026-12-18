/*
 * ZALUVO — Catálogo y reglas de precio (FUENTE ÚNICA DE VERDAD)
 * ------------------------------------------------------------
 * Este archivo lo usan DOS lados:
 *   1) El navegador (index.html lo carga con <script src="catalog.js">) → solo para MOSTRAR.
 *   2) El servidor (netlify/functions/create-order.js lo importa) → es quien COBRA.
 * El navegador nunca decide el precio final: el servidor recalcula todo con esta misma función.
 *
 * Para editar productos, precios, descuentos por cantidad o envíos: cambiar SOLO este archivo.
 * Precios en pesos argentinos, enteros (sin centavos).
 */
(function (root) {
  'use strict';

  var CATALOG = {
    version: 1,

    store: {
      name: 'ZALUVO',
      city: 'Mar del Plata',
      currency: 'ARS',
      // TODO(Pablo): reemplazar por el WhatsApp oficial de la tienda (formato internacional sin +).
      whatsapp: '5491158310854', // por ahora todo el WhatsApp de la web va al de Matías
      // WhatsApp de Matías: a este número el cliente manda el comprobante de pago (formato internacional sin +).
      payWhatsapp: '5491158310854',
      payWhatsappLabel: '+54 9 11 5831-0854',
      whatsappGreeting: 'Hola ZALUVO! Quiero hacer una consulta.',
      instagram: '',
      email: '',
      // Datos públicos de transferencia (se muestran al cliente). Cuenta de Mercado Pago de Matías.
      transfer: {
        alias: 'zaluvo.arg',
        cbu: '0000003100049309480979',
        cbuLabel: 'CVU',
        holder: 'Matias Miguel Dopazo',
        bank: 'Mercado Pago'
      }
    },

    // HERO: publicidades. Se reproducen en orden aleatorio y en loop (cuando termina un video pasa a otro al azar).
    // Videos en assets/video/ (1920x1080, sin audio). Los verticales se combinan de a dos en uno horizontal.
    // "image" se usa como póster mientras carga el video (o solo, si no hay video).
    // v3.13: online solo se usan los videos "lite" (comprimidos, ~350 KB): el resto de los slides es su foto.
    hero: [
      { video: 'assets/video/hero-1.mp4', lite: 'assets/video/hero-1-lite.mp4', image: 'assets/video/hero-1.jpg', kicker: 'Nuevos ingresos · Temporada 26/27', title: 'ZALUVO', sub: 'No inventamos productos. Los hacemos deseables.', cta: 'Entrar a la tienda' },
      { video: 'assets/video/hero-2.mp4', image: 'assets/video/hero-2.jpg', kicker: 'Modelo de volumen', title: '1 es una elección.|4, una oportunidad.', sub: '4 lentes por {p4}. Mezclá modelos.', cta: 'Arrancar el recorrido' },
      // Videos verticales: van de a 2, uno al lado del otro (en celular se ve uno solo, a pantalla completa)
      { videos: ['assets/video/v-perla.mp4', 'assets/video/v-guemes.mp4'], lite: 'assets/video/v-perla-lite.mp4', image: 'assets/video/v-perla.jpg', kicker: 'Colección PERLA', title: 'ZALUVO', sub: 'No inventamos productos. Los hacemos deseables.', cta: 'Entrar a la tienda' },
      { videos: ['assets/video/v-alem.mp4', 'assets/video/v-atlantico.mp4'], image: 'assets/video/v-alem.jpg', kicker: 'Colección ALEM', title: '1 es una elección.|4, una oportunidad.', sub: '4 lentes por {p4}. Mezclá modelos.', cta: 'Arrancar el recorrido' },
      { videos: ['assets/video/v-amigos.mp4', 'assets/video/v-pareja.mp4'], image: 'assets/video/v-amigos.jpg', kicker: 'Temporada 26/27', title: 'ZALUVO', sub: 'No inventamos productos. Los hacemos deseables.', cta: 'Entrar a la tienda' },
      { videos: ['assets/video/v-ciclista.mp4', 'assets/video/v-lente.mp4'], image: 'assets/video/v-ciclista.jpg', kicker: 'Modelo de volumen', title: '1 es una elección.|4, una oportunidad.', sub: '4 lentes por {p4}. Mezclá modelos.', cta: 'Arrancar el recorrido' }
    ],

    // PROMOCIONES (sección debajo del hero, antes de la tienda). Sirven para cualquier accesorio.
    // action: 'store' (abre las puertas) · 'door:<colección>' (entra directo a ese pasillo) · 'checkout' · 'whatsapp'
    promos: [
      { tag: 'Pack x4', title: '4 lentes por {p4}', text: 'Mezclá modelos y categorías. El carrito arma el pack solo.', image: 'assets/products/front/D25.webp', cta: 'Armar mi pack', action: 'store', hot: true },
      { tag: 'Pack Dúo', title: '2 lentes por {p2}', text: 'Uno para vos, otro para regalar. O para compartir.', image: 'assets/products/front/U05.webp', cta: 'Ver PERLA', action: 'door:perla' },
      { tag: 'Envíos', title: '{envio}', text: 'A todo el país, sea donde sea. Retiro sin cargo en Mar del Plata.', image: 'assets/products/front/D27.webp', cta: 'Ver ATLÁNTICO', action: 'door:atlantico' },
      { tag: '1 lente', title: '{u} con estuche', text: 'Cada lente viene con su estuche de cartón ZALUVO.', image: 'assets/products/front/U24.webp', cta: 'Entrar a la tienda', action: 'store' }
    ],

    // Colores por categoría (provisorios hasta tener la lista real). Un producto puede tener "colors" propio.
    // TODO(Pablo): cargar los colores reales de cada modelo.
    defaultColors: {
      deportivos: [
        { id: 'foto', name: 'Como en la foto', hex: '' },
        { id: 'humo', name: 'Humo', hex: '#3b4150' },
        { id: 'azul', name: 'Espejado azul', hex: '#2f8cff' },
        { id: 'fuego', name: 'Espejado fuego', hex: '#ff5a2c' }
      ],
      urbanos: [
        { id: 'foto', name: 'Como en la foto', hex: '' },
        { id: 'negro', name: 'Negro', hex: '#16181d' },
        { id: 'carey', name: 'Carey', hex: '#8a5a2b' }
      ]
    },

    // COLECCIONES (una puerta por colección en la tienda).
    // TODO(Pablo): asignación de modelos PROVISORIA. Cuando estén las fotos con códigos,
    // poner en cada producto  collection: 'guemes' | 'perla' | 'alem' | 'costera' | 'acantilado' | 'atlantico'.
    collections: [
      // Con puerta en la sala (PC), de izquierda a derecha: COSTERA, PERLA, ALEM, ACANTILADO (el orden de acá = el orden de las puertas; v3.12: Costera primera por pedido de Matías).
      // El NOMBRE tiene que ser el mismo que el de la colección en el CRM: así se unen los lentes con su puerta.
      { id: 'costera', room: 'assets/rooms/costera-v2.webp', count: 4, door: 'assets/doors/costera.webp', tag: 'Deportivo · Unisex', num: '01', name: 'COSTERA', segment: 'Unisex / Deportivo casual', icon: 'wave', from: 'deportivos',
        slogan: 'El mar marca el ritmo.',
        desc: 'Inspirada en el viento, el mar y la energía de la costa marplatense, COSTERA es una colección de lentes de sol unisex con personalidad y espíritu libre.' },
      { id: 'perla', room: 'assets/rooms/perla.webp', count: 8, door: 'assets/doors/perla.webp', tag: 'Femenino · Playa', num: '02', name: 'PERLA', segment: 'Femenino / Verano y playa', icon: 'sun', from: 'urbanos',
        slogan: 'El verano te queda bien.',
        desc: 'Inspirada en La Perla, uno de los rincones más emblemáticos de la costa marplatense, PERLA es la colección más fresca y veraniega de ZALUVO.' },
      { id: 'alem', room: 'assets/rooms/alem.webp', count: 6, door: 'assets/doors/alem.webp', tag: 'Femenino · Urbano', num: '03', name: 'ALEM', segment: 'Femenino / Urbano cotidiano', icon: 'cup', from: 'urbanos',
        slogan: 'Todos los días, tu estilo.',
        desc: 'Inspirada en Alem, una de las zonas más reconocidas de Mar del Plata, ALEM es la colección urbana femenina de ZALUVO.' },
      { id: 'acantilado', room: 'assets/rooms/acantilado.webp', count: 9, door: 'assets/doors/acantilado.webp', tag: 'Deportivo · Full Frame', num: '04', name: 'ACANTILADO', segment: 'Unisex / Deportivo marco completo', icon: 'cliff', from: 'deportivos',
        slogan: 'Seguí tu ritmo.',
        desc: 'Inspirada en los acantilados del sur de Mar del Plata, ACANTILADO es la colección deportiva de ZALUVO.' },
      // Sin puerta propia (hoy no tienen lentes en el CRM). nodoor: no se dibuja puerta; parent: se ve dentro de la puerta de esa colección.
      { id: 'guemes', nodoor: true, room: 'assets/rooms/guemes.webp', layout: 'campaign', campaign: 'assets/campaign/guemes.webp', count: 7, door: 'assets/doors/guemes.webp', tag: 'Urbano · Unisex', num: '05', name: 'GÜEMES', segment: 'Urbano / Unisex masculino', icon: 'city', from: 'urbanos',
        slogan: 'La ciudad tiene su estilo.',
        desc: 'Inspirada en el movimiento, las calles y la personalidad de Mar del Plata, GÜEMES es la colección urbana de ZALUVO.' },
      { id: 'atlantico', parent: 'costera', count: 12, door: 'assets/doors/atlantico.webp', tag: 'Deportivo · XL', num: '06', name: 'ATLÁNTICO', segment: 'Unisex / Deportivo gran formato', icon: 'bolt', from: 'deportivos',
        slogan: 'Que nada te detenga.',
        desc: 'Inspirada en la fuerza del océano Atlántico y la energía de la costa marplatense, ATLÁNTICO es la colección deportiva de gran formato de ZALUVO.' }
    ],

    // Categorías de producto (colores por defecto). Para sumar gorras/bolsos: agregar acá y en products.
    categories: [
      { id: 'deportivos', name: 'Deportivos', active: true },
      { id: 'urbanos', name: 'Unisex & Dama', active: true }
    ],
    // Se muestran como "pronto" en el selector. Pasarlas a categories cuando haya productos.
    upcoming: ['Gorras', 'Bolsos'],

    // TODO(Pablo): nombres y precios PROVISORIOS. Fotos recortadas de los catálogos PDF.
    products: [
      { id: 'd01', code: 'ZLV D01', name: 'Biología', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: true, image: 'assets/products/front/D01.webp', side: 'assets/products/side/D01.webp', group: 'assets/products/group/D01.webp', color: '#64afee' },
      { id: 'd02', code: 'ZLV D02', name: 'Waikiki', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D02.webp', side: 'assets/products/side/D02.webp', group: 'assets/products/group/D02.webp', color: '#788caa' },
      { id: 'd03', code: 'ZLV D03', name: 'Serena', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D03.webp', side: 'assets/products/side/D03.webp', group: 'assets/products/group/D03.webp', color: '#dc9c55' },
      { id: 'd04', code: 'ZLV D04', name: 'Mogotes', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D04.webp', side: 'assets/products/side/D04.webp', group: 'assets/products/group/D04.webp', color: '#6ebbf3' },
      { id: 'd05', code: 'ZLV D05', name: 'Chapadmalal', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: true, image: 'assets/products/front/D05.webp', side: 'assets/products/side/D05.webp', group: 'assets/products/group/D05.webp', color: '#8962d3' },
      { id: 'd06', code: 'ZLV D06', name: 'Varese', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D06.webp', side: 'assets/products/side/D06.webp', group: 'assets/products/group/D06.webp', color: '#ddcf9b' },
      { id: 'd07', code: 'ZLV D07', name: 'La Perla', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D07.webp', side: 'assets/products/side/D07.webp', group: 'assets/products/group/D07.webp', color: '#788caa' },
      { id: 'd08', code: 'ZLV D08', name: 'Playa Grande', category: 'deportivos', desc: 'Lentes de sol deportivos · con estuche', price: 0, stock: true, featured: false, image: 'assets/products/front/D08.webp', side: 'assets/products/side/D08.webp', group: null, color: '#788caa' },
      { id: 'd09', code: 'ZLV D09', name: 'Cardiel', category: 'deportivos', desc: 'Lentes de sol deportivos · con estuche', price: 0, stock: true, featured: false, image: 'assets/products/front/D09.webp', side: 'assets/products/side/D09.webp', group: null, color: '#a8c8e9' },
      { id: 'd10', code: 'ZLV D10', name: 'Estrada', category: 'deportivos', desc: 'Lentes de sol deportivos · con estuche', price: 0, stock: true, featured: false, image: 'assets/products/front/D10.webp', side: 'assets/products/side/D10.webp', group: null, color: '#788caa' },
      { id: 'd11', code: 'ZLV D11', name: 'Bristol', category: 'deportivos', desc: 'Lentes de sol deportivos · con estuche', price: 0, stock: true, featured: false, image: 'assets/products/front/D11.webp', side: 'assets/products/side/D11.webp', group: null, color: '#788caa' },
      { id: 'd12', code: 'ZLV D12', name: 'Torreón', category: 'deportivos', desc: 'Lentes de sol deportivos · con estuche', price: 0, stock: true, featured: false, image: 'assets/products/front/D12.webp', side: 'assets/products/side/D12.webp', group: null, color: '#788caa' },
      { id: 'd13', code: 'ZLV D13', name: 'Alfar', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D13.webp', side: 'assets/products/side/D13.webp', group: 'assets/products/group/D13.webp', color: '#788caa' },
      { id: 'd14', code: 'ZLV D14', name: 'Faro', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D14.webp', side: 'assets/products/side/D14.webp', group: 'assets/products/group/D14.webp', color: '#788caa' },
      { id: 'd15', code: 'ZLV D15', name: 'Constitución', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D15.webp', side: 'assets/products/side/D15.webp', group: 'assets/products/group/D15.webp', color: '#f9f665' },
      { id: 'd16', code: 'ZLV D16', name: 'Sun Rider', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D16.webp', side: 'assets/products/side/D16.webp', group: 'assets/products/group/D16.webp', color: '#f8f762' },
      { id: 'd17', code: 'ZLV D17', name: 'Acantilados', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D17.webp', side: 'assets/products/side/D17.webp', group: 'assets/products/group/D17.webp', color: '#788caa' },
      { id: 'd18', code: 'ZLV D18', name: 'Lobería', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D18.webp', side: 'assets/products/side/D18.webp', group: 'assets/products/group/D18.webp', color: '#788caa' },
      { id: 'd19', code: 'ZLV D19', name: 'Mar Chiquita', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D19.webp', side: 'assets/products/side/D19.webp', group: 'assets/products/group/D19.webp', color: '#f7f673' },
      { id: 'd20', code: 'ZLV D20', name: 'Santa Clara', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D20.webp', side: 'assets/products/side/D20.webp', group: 'assets/products/group/D20.webp', color: '#788caa' },
      { id: 'd21', code: 'ZLV D21', name: 'Camet', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D21.webp', side: 'assets/products/side/D21.webp', group: 'assets/products/group/D21.webp', color: '#45a7fa' },
      { id: 'd22', code: 'ZLV D22', name: 'Punta Cantera', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: true, image: 'assets/products/front/D22.webp', side: 'assets/products/side/D22.webp', group: 'assets/products/group/D22.webp', color: '#c4c596' },
      { id: 'd23', code: 'ZLV D23', name: 'Horizonte', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D23.webp', side: 'assets/products/side/D23.webp', group: 'assets/products/group/D23.webp', color: '#d9824a' },
      { id: 'd24', code: 'ZLV D24', name: 'Escollera', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D24.webp', side: 'assets/products/side/D24.webp', group: 'assets/products/group/D24.webp', color: '#72a1da' },
      { id: 'd25', code: 'ZLV D25', name: 'Muelle', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: true, image: 'assets/products/front/D25.webp', side: 'assets/products/side/D25.webp', group: 'assets/products/group/D25.webp', color: '#f0a751' },
      { id: 'd26', code: 'ZLV D26', name: 'Puerto', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D26.webp', side: 'assets/products/side/D26.webp', group: 'assets/products/group/D26.webp', color: '#788caa' },
      { id: 'd27', code: 'ZLV D27', name: 'Banquina', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: true, image: 'assets/products/front/D27.webp', side: 'assets/products/side/D27.webp', group: 'assets/products/group/D27.webp', color: '#3394f0' },
      { id: 'd28', code: 'ZLV D28', name: 'Lobo', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D28.webp', side: 'assets/products/side/D28.webp', group: 'assets/products/group/D28.webp', color: '#788caa' },
      { id: 'd29', code: 'ZLV D29', name: 'Gaviota', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D29.webp', side: 'assets/products/side/D29.webp', group: 'assets/products/group/D29.webp', color: '#f0a543' },
      { id: 'd30', code: 'ZLV D30', name: 'Médano', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D30.webp', side: 'assets/products/side/D30.webp', group: 'assets/products/group/D30.webp', color: '#f3b152' },
      { id: 'd31', code: 'ZLV D31', name: 'Rompiente', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D31.webp', side: 'assets/products/side/D31.webp', group: 'assets/products/group/D31.webp', color: '#788caa' },
      { id: 'd32', code: 'ZLV D32', name: 'Barlovento', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D32.webp', side: 'assets/products/side/D32.webp', group: 'assets/products/group/D32.webp', color: '#2e84ea' },
      { id: 'd33', code: 'ZLV D33', name: 'Sotavento', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D33.webp', side: 'assets/products/side/D33.webp', group: 'assets/products/group/D33.webp', color: '#efb053' },
      { id: 'd34', code: 'ZLV D34', name: 'Marea', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D34.webp', side: 'assets/products/side/D34.webp', group: 'assets/products/group/D34.webp', color: '#788caa' },
      { id: 'd35', code: 'ZLV D35', name: 'Oleaje', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/D35.webp', side: 'assets/products/side/D35.webp', group: 'assets/products/group/D35.webp', color: '#69b3eb' },
      { id: 'd36', code: 'ZLV D36', name: 'Brisa', category: 'deportivos', desc: 'Lentes de sol deportivos · varios colores', price: 0, stock: true, featured: true, image: 'assets/products/front/D36.webp', side: 'assets/products/side/D36.webp', group: 'assets/products/group/D36.webp', color: '#f3c772' },
      { id: 'u01', code: 'ZLV U01', name: 'Güemes', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U01.webp', side: 'assets/products/side/U01.webp', group: 'assets/products/group/U01.webp', color: '#788caa' },
      { id: 'u02', code: 'ZLV U02', name: 'Alem', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U02.webp', side: 'assets/products/side/U02.webp', group: 'assets/products/group/U02.webp', color: '#788caa' },
      { id: 'u03', code: 'ZLV U03', name: 'Colón', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U03.webp', side: 'assets/products/side/U03.webp', group: 'assets/products/group/U03.webp', color: '#447627' },
      { id: 'u04', code: 'ZLV U04', name: 'Rambla', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: true, image: 'assets/products/front/U04.webp', side: 'assets/products/side/U04.webp', group: 'assets/products/group/U04.webp', color: '#b5c2d7' },
      { id: 'u05', code: 'ZLV U05', name: 'Casino', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: true, image: 'assets/products/front/U05.webp', side: 'assets/products/side/U05.webp', group: 'assets/products/group/U05.webp', color: '#586c7c' },
      { id: 'u06', code: 'ZLV U06', name: 'Hermitage', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U06.webp', side: 'assets/products/side/U06.webp', group: 'assets/products/group/U06.webp', color: '#788caa' },
      { id: 'u07', code: 'ZLV U07', name: 'Los Troncos', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U07.webp', side: 'assets/products/side/U07.webp', group: 'assets/products/group/U07.webp', color: '#788caa' },
      { id: 'u08', code: 'ZLV U08', name: 'Stella Maris', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: true, image: 'assets/products/front/U08.webp', side: 'assets/products/side/U08.webp', group: 'assets/products/group/U08.webp', color: '#8c5c38' },
      { id: 'u09', code: 'ZLV U09', name: 'Chauvín', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U09.webp', side: 'assets/products/side/U09.webp', group: 'assets/products/group/U09.webp', color: '#925f37' },
      { id: 'u10', code: 'ZLV U10', name: 'Mitre', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U10.webp', side: 'assets/products/side/U10.webp', group: 'assets/products/group/U10.webp', color: '#788caa' },
      { id: 'u11', code: 'ZLV U11', name: 'San Carlos', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U11.webp', side: 'assets/products/side/U11.webp', group: 'assets/products/group/U11.webp', color: '#788caa' },
      { id: 'u12', code: 'ZLV U12', name: 'Luro', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U12.webp', side: 'assets/products/side/U12.webp', group: 'assets/products/group/U12.webp', color: '#845633' },
      { id: 'u13', code: 'ZLV U13', name: 'Independencia', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U13.webp', side: 'assets/products/side/U13.webp', group: 'assets/products/group/U13.webp', color: '#9b693d' },
      { id: 'u14', code: 'ZLV U14', name: 'Olavarría', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U14.webp', side: 'assets/products/side/U14.webp', group: 'assets/products/group/U14.webp', color: '#98623a' },
      { id: 'u15', code: 'ZLV U15', name: 'Lomas', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U15.webp', side: 'assets/products/side/U15.webp', group: 'assets/products/group/U15.webp', color: '#976b31' },
      { id: 'u16', code: 'ZLV U16', name: 'Peralta Ramos', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: true, image: 'assets/products/front/U16.webp', side: 'assets/products/side/U16.webp', group: 'assets/products/group/U16.webp', color: '#855b2b' },
      { id: 'u17', code: 'ZLV U17', name: 'Sierra', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U17.webp', side: 'assets/products/side/U17.webp', group: 'assets/products/group/U17.webp', color: '#788caa' },
      { id: 'u18', code: 'ZLV U18', name: 'Laguna', category: 'urbanos', desc: 'Lentes de sol unisex & dama · con estuche', price: 0, stock: true, featured: false, image: 'assets/products/front/U18.webp', side: 'assets/products/side/U18.webp', group: null, color: '#788caa' },
      { id: 'u19', code: 'ZLV U19', name: 'Atlántico', category: 'urbanos', desc: 'Lentes de sol unisex & dama · con estuche', price: 0, stock: true, featured: false, image: 'assets/products/front/U19.webp', side: 'assets/products/side/U19.webp', group: null, color: '#788caa' },
      { id: 'u20', code: 'ZLV U20', name: 'Pinar', category: 'urbanos', desc: 'Lentes de sol unisex & dama · con estuche', price: 0, stock: true, featured: false, image: 'assets/products/front/U20.webp', side: 'assets/products/side/U20.webp', group: null, color: '#788caa' },
      { id: 'u21', code: 'ZLV U21', name: 'Terraza', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U21.webp', side: 'assets/products/side/U21.webp', group: 'assets/products/group/U21.webp', color: '#788caa' },
      { id: 'u22', code: 'ZLV U22', name: 'Mirador', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U22.webp', side: 'assets/products/side/U22.webp', group: 'assets/products/group/U22.webp', color: '#825831' },
      { id: 'u23', code: 'ZLV U23', name: 'Palmera', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U23.webp', side: 'assets/products/side/U23.webp', group: 'assets/products/group/U23.webp', color: '#8d5e3c' },
      { id: 'u24', code: 'ZLV U24', name: 'Aurora', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: true, image: 'assets/products/front/U24.webp', side: 'assets/products/side/U24.webp', group: 'assets/products/group/U24.webp', color: '#788caa' },
      { id: 'u25', code: 'ZLV U25', name: 'Duna', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U25.webp', side: 'assets/products/side/U25.webp', group: 'assets/products/group/U25.webp', color: '#788caa' },
      { id: 'u26', code: 'ZLV U26', name: 'Coral', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U26.webp', side: 'assets/products/side/U26.webp', group: 'assets/products/group/U26.webp', color: '#788caa' },
      { id: 'u27', code: 'ZLV U27', name: 'Nácar', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U27.webp', side: 'assets/products/side/U27.webp', group: 'assets/products/group/U27.webp', color: '#f9f89d' },
      { id: 'u28', code: 'ZLV U28', name: 'Arena', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U28.webp', side: 'assets/products/side/U28.webp', group: 'assets/products/group/U28.webp', color: '#788caa' },
      { id: 'u29', code: 'ZLV U29', name: 'Salitre', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U29.webp', side: 'assets/products/side/U29.webp', group: 'assets/products/group/U29.webp', color: '#788caa' },
      { id: 'u30', code: 'ZLV U30', name: 'Ámbar', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U30.webp', side: 'assets/products/side/U30.webp', group: 'assets/products/group/U30.webp', color: '#788caa' },
      { id: 'u31', code: 'ZLV U31', name: 'Carey', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U31.webp', side: 'assets/products/side/U31.webp', group: 'assets/products/group/U31.webp', color: '#fcfa89' },
      { id: 'u32', code: 'ZLV U32', name: 'Bruma', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: true, image: 'assets/products/front/U32.webp', side: 'assets/products/side/U32.webp', group: 'assets/products/group/U32.webp', color: '#99d2ef' },
      { id: 'u33', code: 'ZLV U33', name: 'Ocaso', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U33.webp', side: 'assets/products/side/U33.webp', group: 'assets/products/group/U33.webp', color: '#788caa' },
      { id: 'u34', code: 'ZLV U34', name: 'Faro Norte', category: 'urbanos', desc: 'Lentes de sol unisex & dama · varios colores', price: 0, stock: true, featured: false, image: 'assets/products/front/U34.webp', side: 'assets/products/side/U34.webp', group: 'assets/products/group/U34.webp', color: '#eca189' }
    ],

    // PRECIOS POR PACK (se mezclan modelos y categorías). El carrito arma solo la combinación más barata.
    // En el código NO hay precios: vienen siempre del CRM (pestaña "Precios web") y los aplica applyWeb().
    // Hasta que llegan (priced = false) la web no muestra ningún precio ni deja comprar.
    // Los textos usan plantillas: {u} = 1 lente, {p2} {p4} = packs, {envio} = envío gratis.
    unitPrice: 0,
    packs: [],
    priced: false,

    limits: { maxQtyPerItem: 20, maxLines: 20 },

    // Envío. TODO(Pablo): valores de ejemplo. Luego se puede reemplazar por cotización real (Andreani / MP Envíos).
    shipping: {
      freeFromUnits: 8, // envío GRATIS a todo el país desde esta cantidad de lentes
      pickup: { label: 'Retiro en Mar del Plata', cost: 0, address: '' },
      zones: [
        { id: 'mdp',  label: 'Mar del Plata',              cost: 3500, cp: [[7600, 7609]] },
        { id: 'amba', label: 'CABA y Gran Buenos Aires',   cost: 6500, cp: [[1000, 1999]] },
        { id: 'pba',  label: 'Provincia de Buenos Aires',  cost: 6500, cp: [[2700, 2999], [6000, 8199]] },
        { id: 'arg',  label: 'Resto del país',             cost: 8900, cp: [[1000, 9999]] }
      ]
    },

    provinces: [
      'Buenos Aires', 'CABA', 'Catamarca', 'Chaco', 'Chubut', 'Córdoba', 'Corrientes', 'Entre Ríos',
      'Formosa', 'Jujuy', 'La Pampa', 'La Rioja', 'Mendoza', 'Misiones', 'Neuquén', 'Río Negro', 'Salta',
      'San Juan', 'San Luis', 'Santa Cruz', 'Santa Fe', 'Santiago del Estero', 'Tierra del Fuego', 'Tucumán'
    ]
  };

  // Asignación PROVISORIA de colección: toma de cada categoría la cantidad de modelos de cada colección (count).
  // Los productos que sobran quedan fuera de la tienda hasta tener las fotos reales con sus códigos.
  (function () {
    var cols = CATALOG.collections || [], used = {};
    cols.forEach(function (c) {
      var n = 0;
      CATALOG.products.forEach(function (p) {
        if (n >= (c.count || 0) || used[p.id]) return;
        if (p.collection ? p.collection === c.id : p.category === c.from) { p.collection = c.id; used[p.id] = 1; n++; }
      });
    });
  })();

  function findProduct(id) {
    for (var i = 0; i < CATALOG.products.length; i++) {
      if (CATALOG.products[i].id === id) return CATALOG.products[i];
    }
    return null;
  }

  function colorsOf(p) {
    // Artículo del CRM: cada artículo ES un color (ej. "Costera 07" + "Amarillo"). El id 'foto' se mantiene para no romper carritos guardados.
    if (p && p.colorName) return [{ id: 'foto', name: p.colorName, hex: p.hex || '' }];
    return (p && (p.colors || CATALOG.defaultColors[p.category])) || [{ id: 'foto', name: 'Como en la foto', hex: '' }];
  }
  // Variantes de un modelo: los artículos del CRM con el mismo código de proveedor en la misma colección (uno por color).
  function variantsOf(p) {
    if (!p) return [];
    if (!p.mkey) return [p];
    return CATALOG.products.filter(function (x) { return x.mkey === p.mkey; });
  }
  function findColor(p, id) {
    var list = colorsOf(p);
    if (id == null || id === '') return list[0];
    for (var i = 0; i < list.length; i++) if (list[i].id === String(id)) return list[i];
    return null;
  }

  // Mejor precio para n lentes combinando packs (programación dinámica: siempre la opción más barata).
  function packPlan(n) {
    var U = CATALOG.unitPrice, best = [0], how = [null];
    var opts = [{ units: 1, price: U, name: 'Unidad' }].concat(CATALOG.packs || []);
    for (var i = 1; i <= n; i++) {
      best[i] = Infinity;
      for (var k = 0; k < opts.length; k++) {
        var o = opts[k];
        if (o.units <= i && best[i - o.units] + o.price < best[i]) { best[i] = best[i - o.units] + o.price; how[i] = o; }
      }
    }
    var parts = {}, j = n;
    while (j > 0) { var o2 = how[j]; parts[o2.name] = (parts[o2.name] || 0) + 1; j -= o2.units; }
    var list = [];
    opts.slice().reverse().forEach(function (o) { if (parts[o.name]) list.push({ name: o.name, units: o.units, price: o.price, count: parts[o.name] }); });
    list.sort(function (x, y) { return y.units - x.units; });
    return { total: best[n] || 0, parts: list };
  }
  function packPrice(n) { return packPlan(n).total; }

  /* PRECIOS Y ENVÍOS DEL CRM (pestaña "Precios web"): w = { packs:[{n,cant,precio}], gratis, retiro, zonas:[{n,cp:["7600-7609"],costo}] }.
     El CRM manda: si viene w, pisa los valores de respaldo de este archivo. Lo usan el navegador y el servidor. */
  function applyWeb(w) {
    if (!w || !Array.isArray(w.packs) || !w.packs.length) return false;
    var one = 0, packs = [];
    w.packs.forEach(function (k) {
      var c = Math.floor(Number(k && k.cant)), p = Math.round(Number(k && k.precio));
      if (!(c >= 1) || !(p > 0)) return;
      if (c === 1) one = p; else packs.push({ units: c, price: p, name: String(k.n || ('Pack x' + c)).slice(0, 30) });
    });
    if (!one) return false;
    packs.sort(function (a, b) { return b.units - a.units; });
    CATALOG.unitPrice = one; CATALOG.packs = packs; CATALOG.priced = true;
    BASE.concat(CATALOG.products).forEach(function (p) { p.price = one; });
    var sh = CATALOG.shipping;
    if (w.gratis != null) sh.freeFromUnits = Math.max(0, Math.floor(Number(w.gratis) || 0));
    if (w.retiro != null) sh.pickup.cost = Math.max(0, Math.round(Number(w.retiro) || 0));
    sh.pickup.address = String(w.retiroDir || '').trim().slice(0, 120); // dirección de retiro (la carga el CRM); vacía = se coordina por WhatsApp
    if (Array.isArray(w.zonas) && w.zonas.length) {
      var zones = [];
      w.zonas.forEach(function (z, i) {
        var cp = [];
        (Array.isArray(z && z.cp) ? z.cp : []).forEach(function (r) { var m = String(r).match(/^(\d{4})-(\d{4})$/); if (m) cp.push([Math.min(+m[1], +m[2]), Math.max(+m[1], +m[2])]); });
        if (cp.length) zones.push({ id: 'z' + (i + 1), label: String(z.n || ('Zona ' + (i + 1))).slice(0, 40), cost: Math.max(0, Math.round(Number(z.costo) || 0)), cp: cp });
      });
      if (zones.length) sh.zones = zones;
    }
    CATALOG.pricesFromCrm = true;
    return true;
  }
  // Completa las plantillas de los textos con los precios vigentes: {u} {p2} {p4} {gratis} {envio}
  function tx(s) {
    if (!CATALOG.priced && /\{(u|p\d+)\}/.test(String(s == null ? '' : s))) return ''; // sin precios del CRM no se muestra el texto
    var fm = function (v) { return '$' + Math.round(v).toLocaleString('es-AR'); };
    return String(s == null ? '' : s).replace(/\{(u|gratis|envio|p(\d+))\}/g, function (m, k, n) {
      var f = CATALOG.shipping.freeFromUnits;
      if (k === 'u') return fm(CATALOG.unitPrice);
      if (k === 'gratis') return String(f || '');
      if (k === 'envio') return f ? 'Gratis desde ' + f + ' lentes' : 'A todo el país';
      return fm(packPrice(Number(n)));
    });
  }

  // Sugerencia para llevar más: "Sumá 1 y llevás 2 por $40.000", o envío gratis.
  function nextDeal(n) {
    if (!CATALOG.priced) return null;
    var cur = n ? packPrice(n) / n : Infinity;
    for (var k = 1; k <= 4; k++) {
      var m = n + k, avg = packPrice(m) / m;
      if (avg < cur - 1) return { add: k, units: m, price: packPrice(m), cheaper: packPrice(m) <= packPrice(n) };
    }
    var f = CATALOG.shipping.freeFromUnits;
    if (f && n < f) return { add: f - n, units: f, price: packPrice(f), freeShipping: true };
    return null;
  }
  function dealText(n) {
    var d = nextDeal(n);
    if (!d) return n >= (CATALOG.shipping.freeFromUnits || Infinity) ? 'Tenés envío gratis a todo el país' : '';
    var fm = function (v) { return '$' + Math.round(v).toLocaleString('es-AR'); };
    if (d.freeShipping) return 'Sumá ' + d.add + ' y el envío es gratis a todo el país';
    if (d.cheaper) return 'Sumá ' + d.add + ' y pagás MENOS: ' + d.units + ' por ' + fm(d.price);
    return 'Sumá ' + d.add + ' y llevás ' + d.units + ' por ' + fm(d.price);
  }

  // Código postal argentino: acepta "7600" o CPA "B7600ABC". Devuelve número de 4 dígitos o null.
  function parseCP(cp) {
    var m = String(cp || '').toUpperCase().match(/^[A-Z]?(\d{4})[A-Z]{0,3}$/);
    return m ? parseInt(m[1], 10) : null;
  }

  function shippingZone(cp) {
    var n = parseCP(cp);
    if (n === null) return null;
    var zones = CATALOG.shipping.zones;
    for (var i = 0; i < zones.length; i++) {
      for (var j = 0; j < zones[i].cp.length; j++) {
        if (n >= zones[i].cp[j][0] && n <= zones[i].cp[j][1]) return zones[i];
      }
    }
    return null;
  }

  /**
   * Calcula el pedido. Lanza Error si algo es inválido.
   * items: [{id, color, qty}] · delivery: {method:'ship'|'pickup', cp}
   */
  function computeOrder(items, delivery) {
    if (!CATALOG.priced) throw new Error('Todavía no llegaron los precios. Probá de nuevo en un momento.');
    if (!Array.isArray(items) || items.length === 0) throw new Error('Carrito vacío');
    if (items.length > CATALOG.limits.maxLines) throw new Error('Demasiados productos');
    var merged = {};
    var order = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i] || {};
      var p = findProduct(String(it.id));
      var q = Number(it.qty);
      if (!p) throw new Error('Producto inexistente');
      if (!inStock(p)) throw new Error('Sin stock: ' + p.code);
      if (!Number.isInteger(q) || q < 1 || q > CATALOG.limits.maxQtyPerItem) throw new Error('Cantidad inválida');
      var col = findColor(p, it.color);
      if (!col) throw new Error('Color inválido: ' + p.code);
      var key = p.id + '|' + col.id;
      if (!merged[key]) { merged[key] = 0; order.push({ key: key, p: p, c: col }); }
      merged[key] += q;
      if (merged[key] > CATALOG.limits.maxQtyPerItem) throw new Error('Cantidad inválida');
    }
    var lines = [], subtotal = 0, units = 0;
    for (var k = 0; k < order.length; k++) {
      var prod = order[k].p, color = order[k].c;
      var qty = merged[order[k].key];
      lines.push({ id: prod.id, color: color.id, colorName: color.name, code: prod.code, name: prod.name, qty: qty, unit: prod.price, total: prod.price * qty });
      subtotal += prod.price * qty;
      units += qty;
    }
    var plan = packPlan(units);
    var discount = Math.max(0, subtotal - plan.total);
    var discountPct = subtotal ? Math.round(discount * 100 / subtotal) : 0;
    var afterDiscount = subtotal - discount;

    var shipping = null, zone = null;
    if (delivery && delivery.method === 'pickup') {
      shipping = CATALOG.shipping.pickup.cost;
      zone = { id: 'pickup', label: CATALOG.shipping.pickup.label };
    } else if (delivery && delivery.method === 'ship') {
      var z = shippingZone(delivery.cp);
      if (!z) throw new Error('Código postal inválido');
      zone = { id: z.id, label: z.label };
      shipping = (CATALOG.shipping.freeFromUnits && units >= CATALOG.shipping.freeFromUnits) ? 0 : z.cost;
    }

    return {
      lines: lines,
      units: units,
      subtotal: subtotal,
      discountPct: discountPct,
      discount: discount,
      shipping: shipping,
      zone: zone,
      total: afterDiscount + (shipping || 0),
      packs: plan.parts,
      deal: dealText(units)
    };
  }

  /* STOCK: viene del CRM (Firebase). p.qty = unidades disponibles (null = sin dato, ej. en el servidor).
     En la web se arranca con todo en 0 hasta que el CRM informe el stock real. */
  function inStock(p) { return !!p && p.stock !== false && (p.qty == null || p.qty > 0); }
  function applyStock(map) { // map: { codigo: unidades }
    map = map || {};
    CATALOG.products.forEach(function (p) { var n = Number(map[p.code]); p.qty = isFinite(n) && n > 0 ? Math.floor(n) : 0; });
  }

  /* MODELOS DEL CRM: el CRM publica (stock_publico/estado) por cada código de proveedor su nombre (n), colección (c),
     foto opcional (f, ej. "U05" = foto de estudio de la web) y unidades disponibles (m). Si el CRM tiene modelos,
     la tienda muestra SOLO esos (no hay lentes cargados a mano); si todavía no publicó ninguno, queda el catálogo
     de respaldo todo "sin stock". Lo usan la web y el servidor (create-order) para validar cada pedido. */
  var BASE = CATALOG.products.slice();
  var NO_PHOTO = 'assets/products/sin-foto.webp';
  // Colores reales (el color sale del código del proveedor: "Y2396SD AMARILLO"). Sin hex = la muestra usa la foto.
  var COLOR_HEX = { NEGRO: '#16181d', BLANCO: '#f2f2ee', AMARILLO: '#f2c21a', NARANJA: '#ff7a2c', CELESTE: '#5db7f0', AZUL: '#2f6bff',
    ROSA: '#f08ab5', VIOLETA: '#8a5ad6', VERDE: '#3fa66b', ROJO: '#d8362f', GRIS: '#8b9099', MARRON: '#7a4a25', CAREY: '#8a5a2b', TRANSPARENTE: '#dfe7ee' };
  function titleCase(s) { return String(s || '').toLowerCase().replace(/(^|\s)\S/g, function (m) { return m.toUpperCase(); }); }
  function normName(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim(); }
  function loadCrm(pub) {
    pub = pub || {};
    applyWeb(pub.web); // precios y envíos del CRM, antes de armar los productos
    var units = pub.stock || {}, info = pub.products || {}, codes = Object.keys(info);
    if (!codes.length) { CATALOG.products = BASE; CATALOG.fromCrm = false; applyStock(units); return false; }
    var colBy = {}, used = {}, firstOf = {}, list = [];
    (CATALOG.collections || []).forEach(function (c) { colBy[normName(c.name)] = c; });
    codes.sort().forEach(function (code) {
      var it = info[code] || {}, col = colBy[normName(it.c)];
      if (!col) return; // colección que la web no tiene (ej. gorras): no se muestra
      col.crmName = String(it.c || '').trim(); // el nombre tal cual está en el CRM (es el que se escribe en la puerta)
      var dep = col.from === 'deportivos', f = String(it.f || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      var key = /^[DU]\d{2}$/.test(f) ? f : '';
      var crmKey = /^[A-Z0-9]+(_[A-Z0-9]+)+$/.test(String(it.f || '').toUpperCase()) ? String(it.f).toUpperCase() : ''; // foto propia (assets/products/crm/<CODIGO>_<COLOR>_front|side.webp)
      var id = 'c' + String(code).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16), k = 2;
      while (used[id]) id = id.slice(0, 16) + '-' + (k++);
      used[id] = 1;
      var n = Number(units[code]);
      // MODELO + COLOR: "Y2396SD AMARILLO" → código base Y2396SD, color Amarillo. "Costera 07 Amarillo" → modelo "Costera 07".
      var parts = String(code).trim().split(/\s+/), base = parts[0], colorRaw = parts.slice(1).join(' ');
      var full = String(it.n || code).slice(0, 40), model = full;
      if (colorRaw && normName(full).slice(-colorRaw.length - 1) === ' ' + normName(colorRaw)) model = full.slice(0, full.length - colorRaw.length).trim();
      list.push({
        id: id, code: String(code), name: model || full, fullName: full, base: base, mkey: col.id + '|' + base,
        colorName: colorRaw ? titleCase(colorRaw) : 'Único', hex: COLOR_HEX[normName(colorRaw)] || '', category: dep ? 'deportivos' : 'urbanos', collection: col.id,
        desc: 'Lentes de sol · ' + (col.segment || col.tag || col.name), price: CATALOG.unitPrice, stock: true,
        featured: false, qty: isFinite(n) && n > 0 ? Math.floor(n) : 0,
        image: crmKey ? 'assets/products/crm/' + crmKey + '_front.webp' : key ? 'assets/products/front/' + key + '.webp' : NO_PHOTO,
        side: crmKey ? 'assets/products/crm/' + crmKey + '_side.webp' : key ? 'assets/products/side/' + key + '.webp' : NO_PHOTO,
        group: crmKey ? 'assets/products/crm/' + crmKey + '_front.webp' : key ? 'assets/products/group/' + key + '.webp' : NO_PHOTO,
        color: dep ? '#64afee' : '#c8a27a'
      });
    });
    // Un REPRESENTANTE por modelo (rep): el primer color con stock. Exhibidores y estantes muestran solo los rep;
    // los demás colores se eligen dentro del producto. El destacado de cada colección es su primer modelo.
    // orden de vidriera: por colección (en el orden de la web) y dentro de cada una por nombre de modelo (Costera 01, 02, …)
    var colIdx = {}; (CATALOG.collections || []).forEach(function (c, i) { colIdx[c.id] = i; });
    list.sort(function (a, b) {
      return (colIdx[a.collection] - colIdx[b.collection]) || a.name.localeCompare(b.name, 'es', { numeric: true }) || a.code.localeCompare(b.code);
    });
    var groups = {}, order = [];
    list.forEach(function (p) { if (!groups[p.mkey]) { groups[p.mkey] = []; order.push(p.mkey); } groups[p.mkey].push(p); });
    order.forEach(function (k) {
      var g = groups[k], rep = g.filter(function (p) { return p.qty > 0; })[0] || g[0];
      g.forEach(function (p) { p.rep = p === rep; p.nColors = g.length; });
      if (!firstOf[rep.collection]) { rep.featured = true; firstOf[rep.collection] = 1; }
    });
    CATALOG.products = list; CATALOG.fromCrm = true;
    return true;
  }

  // En el navegador: mientras llega el CRM se usan los últimos precios que el CRM informó en esta misma compu
  // (guardados por app.js). Nunca un precio escrito en el código.
  try { if (typeof localStorage !== 'undefined') { var cw = JSON.parse(localStorage.getItem('zlv_web') || 'null'); if (cw) applyWeb(cw); } } catch (e) {}

  var API = {
    CATALOG: CATALOG,
    inStock: inStock,
    applyStock: applyStock,
    loadCrm: loadCrm,
    applyWeb: applyWeb,
    tx: tx,
    findProduct: findProduct,
    colorsOf: colorsOf,
    variantsOf: variantsOf,
    findColor: findColor,
    computeOrder: computeOrder,
    shippingZone: shippingZone,
    parseCP: parseCP,
    packPlan: packPlan,
    packPrice: packPrice,
    nextDeal: nextDeal,
    dealText: dealText
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.ZALUVO = API;
})(typeof window !== 'undefined' ? window : this);
