# ZALUVO — Tienda online (guía para Codex y Claude)

## Qué es
Tienda de accesorios (hoy: lentes de sol) con experiencia inmersiva, **escritorio primero**:
1. **Hero** con publicidades/videos (config en `catalog.js → hero`). Slogan: "No inventamos productos. Los hacemos deseables."
2. **01 Promos** (`catalog.js → promos`), acciones: store / door:<cat> / checkout / whatsapp.
3. **02 Tienda 3D** (Three.js r128, `vendor/three.min.js`): primero un **hall de puertas** (una por categoría + `upcoming` como "Próximamente"). Al abrir una puerta se entra al **pasillo** de esa categoría: scrollear = avanzar con el carrito. Exhibidores con destacados (`featured: true`) y estanterías con todos los modelos. Hall y pasillos son UN mismo mundo 3D: el scroll lleva de las puertas al pasillo sin cortes (y hacia atrás vuelve a las puertas). Pausas al entrar y al final. Al fondo hay una puerta naranja de salida que hace el loop de vuelta a la elección de puertas. También: checkout. Mini carrito flotante dentro del pasillo.
4. **Vista de producto**: un solo modelo, "3D" (arrastrar gira frente↔perfil), colores (`defaultColors` o `colors` por producto), cantidad, agregar → volver al pasillo (el lente cae en la canasta) o checkout.
5. **03 Carrito + checkout sin login**: datos → envío → Mercado Pago o transferencia. Cada color es una línea distinta.
6. **04 Mayorista**, **05 Contacto**. La navegación salta directo (sin recorrer el pasillo).
WhatsApp flotante siempre visible.

## Archivos
- `index.html` — estructura + CSS. `app.js` — toda la lógica del front.
- `catalog.js` — **fuente única de verdad**: productos, precios, descuentos por cantidad, envíos, datos de transferencia. Lo usa el navegador (mostrar) y el servidor (cobrar).
- `assets/img-data.js` — texturas embebidas (data URI) para que el 3D funcione abriendo `index.html` directo (file://). Regenerar si cambian las fotos.
- `assets/products/{front,side,group}/` — fotos recortadas de los catálogos PDF. `assets/brand/` — logos.
- `netlify/functions/create-order.js` — crea el pedido (recalcula precios), lo guarda en la Sheet y crea la preferencia de MP.
- `netlify/functions/mp-webhook.js` — confirma pagos (firma x-signature + consulta a la API de MP).
- `server/lib.js` — validación y helpers del servidor. `apps-script/Code.gs` — backend de la Google Sheet.
- `netlify.toml` — headers de seguridad (CSP estricta: solo scripts propios), redirects.

## Modo local
Abrir `index.html` con doble clic. El pago se **simula** (se indica en pantalla). Nada se registra.

## Reglas de seguridad (NO romper)
1. El precio lo decide SOLO el servidor (`computeOrder` de `catalog.js`). Nunca confiar en montos del navegador.
2. Nunca `innerHTML` con datos de usuario: usar `el()` / `textContent`.
3. Sin CDNs externos para scripts (CSP `script-src 'self'`). Librerías en `vendor/`.
4. Access Token de MP y claves solo en variables de entorno de Netlify, jamás en el front.
5. Pago aprobado = solo por webhook consultando a la API de MP. El `?estado=aprobado` de la URL es solo visual.
6. Sheet: clave compartida `SECRET`, anti-inyección de fórmulas, dedupe por `clientRequestId`.
7. Sin diálogos nativos (`alert/confirm/prompt`): siempre modales propios.
8. Verificar JS con `node --check` después de cada cambio.

## Checklist de auditoría para Codex
- [ ] `create-order`: validar todos los campos, límites de cantidad, método de pago/entrega, origen.
- [ ] `mp-webhook`: firma, idempotencia, montos (Apps Script compara pagado vs total).
- [ ] CSP y headers en `netlify.toml`.
- [ ] Que ningún archivo interno se publique (`server/`, `apps-script/`, `netlify/`, `AGENTS.md`).
- [ ] Rate limiting de `create-order` (pendiente).

## Variables de entorno (Netlify)
`SITE_URL`, `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `SHEETS_WEBHOOK_URL`, `SHEETS_SECRET`.

## Pendientes (TODO Pablo)
Nombres y precios reales · WhatsApp oficial · datos de transferencia · valores de descuento y envío · videos del hero (Higgsfield) · versión mobile · IA de WhatsApp 24/7.

## Precios (PRECIOS POR PACK)
1 lente $35.000 (con estuche de cartón) · Pack Dúo 2 por $40.000 · Pack x4 por $55.000. Se mezclan modelos. `catalog.js → packPlan()` arma la combinación más barata (se usa en navegador y servidor). Envío gratis a todo el país desde 8 lentes (`shipping.freeFromUnits`).

## Modelos y colores (v3.5)
- El CRM publica un artículo por color (código `Y2396SD AMARILLO`, nombre `Costera 07 Amarillo`). `catalog.js → loadCrm()` los agrupa por **modelo** (mismo código base en la misma colección): `p.name` = modelo ("Costera 07"), `p.colorName`, `p.hex`, `p.mkey`, `p.rep` (representante = primer color con stock).
- **Exhibidores** (celular `mobile.js` y escritorio `app.js`): muestran solo los `rep` (un lente por modelo). **Ficha de producto**: el selector de color son los artículos reales del modelo (`Z.variantsOf(p)`), cada uno con su foto y stock. El carrito y el servidor siguen trabajando por artículo (id por código); el color del carrito es siempre `'foto'`.
- **Grilla "Ver todos"** (`app.js → GX`): todos los modelos de una colección en grande. Se abre desde el botón naranja del exhibidor (celular: pie de cada cara; escritorio: "Ver todos en grande" en la sala).
- **Prueba local** (abrir `index.html` con doble clic): el stock se lee directo del documento público del CRM (`fetchStock` en `app.js`), el pago se simula. El exhibidor 3D usa en local las miniaturas de `assets/img-data-crm.js` (generado con `python server/gen-img-crm.py`; **volver a generarlo cuando cambien las fotos de `assets/products/crm/`**). Online ese archivo no se carga.

## El CRM manda (v3.6)
- **Stock, reservas, precios, envíos y pedidos viven en el CRM** (Firebase proyecto `zaluvo`, repo `crm-zaluvo`). La tienda no decide nada.
- `server/crm.js`: el servidor entra a Firebase con el **usuario tienda** (`FB_API_KEY`, `FB_STORE_EMAIL`, `FB_STORE_PASSWORD` en Netlify) y lee `config/stock` + `config/pedidos` en vivo.
- `/api/stock` devuelve stock disponible (descontadas las reservas vigentes, aunque el CRM esté cerrado), modelos y `web` = precios de packs y envíos de la pestaña **Precios web** del CRM. `catalog.js → applyWeb()` los aplica; los valores escritos en `catalog.js` son solo respaldo. Textos con precio = plantillas `{u} {p2} {p4} {envio}` (`Z.tx`).
- `/api/create-order` agrega el pedido al **tablero del CRM como "Nuevo"** con el stock **reservado 2 horas** (`reservaHasta`). Pago por transferencia: el cliente manda el comprobante por WhatsApp y en el CRM se pasa a "En preparación" a mano. Si vence, el stock vuelve solo.
- **No se usa más**: Google Sheets (`apps-script/`, `L.sheets`) ni Mercado Pago automático (`mp-webhook.js`), quedan en el repo sin uso.
- Variables de Netlify hoy: `SITE_URL`, `FB_API_KEY`, `FB_STORE_EMAIL`, `FB_STORE_PASSWORD`.

## Dominio propio (v3.7)
- El checkout (`/api/create-order`) solo acepta pedidos cuyo `Origin` esté en `SITE_URL`.
- `SITE_URL` (variable de Netlify) admite varias direcciones separadas por coma; la primera es la principal.
  Hoy (v3.10): `https://zaluvo.com.ar,https://www.zaluvo.com.ar`.
- Si se agrega otra dirección a la web y no está en `SITE_URL`, el checkout responde "Origen no permitido".

## v3.8 — precios solo del CRM, 4 puertas, celular con exhibidor 3D
- **Precios:** en el código no hay ningún precio (`unitPrice: 0`, `packs: []`, `priced: false`). `applyWeb()` los carga del CRM. Sin precios, `tx()` devuelve vacío y `computeOrder()` rechaza. `localStorage zlv_web` guarda los últimos precios del CRM para la próxima visita.
- **Puertas (PC):** el orden de `collections` en `catalog.js` es el orden de las puertas: ACANTILADO, PERLA, ALEM, COSTERA. `nodoor: true` = sin puerta (GÜEMES). La imagen `assets/hall/hall-v2.webp` no tiene textos: los títulos los escribe `himgTitles()` con el nombre del CRM (`col.crmName`). Colección sin lentes = puerta apagada ("SIN STOCK").
- **El nombre de la colección tiene que ser igual en el CRM y en `catalog.js`** (se comparan sin acentos ni mayúsculas): es lo que une los lentes con su puerta.
- **Exhibidor 3D compartido:** todo lo que dibuja el exhibidor está fuera de `initStore()` (bloque "EXHIBIDOR 3D DE PIE"): `exhModel`, `exhSetup`, `exhPlan`, `exhFill`, `exhCount`, `sx*`. Lo usan la sala de PC (`salaBuild`) y el celular (`initMobileStore`). Cambiarlo ahí cambia los dos.
- **Celular:** `initMobileStore()` (app.js) arma pestañas por colección + el exhibidor 3D + la foto de la sala desenfocada. Si no hay WebGL, `mobile.js` usa el exhibidor plano de antes.
- **Fondos de sala** (`assets/rooms/*.webp`) tienen el nombre pintado en la imagen: si cambia el nombre de una colección hay que rehacer la imagen.

## v3.9 — checkout en 3 pasos, WhatsApp, íconos de puertas
- **Checkout:** 1) Tus datos (nombre, celular obligatorio, mail opcional) · 2) Entrega (envío a domicilio: CP, provincia, ciudad, dirección, notas, con el costo al instante · retiro: muestra la dirección y abre Google Maps) · 3) Revisá y pagá. El DNI ya no se pide. En retiro no se mandan datos de envío.
- **Dirección de retiro:** viene del CRM (Precios web → "Dirección de retiro", campo `envio.retiroDir`, publicado como `web.retiroDir`). Vacía = "coordinamos por WhatsApp".
- **WhatsApp:** `store.whatsapp` = el de Matías (por ahora, todo va ahí). En PC los links abren `web.whatsapp.com/send`; en celular `wa.me` (`waUrl()` en app.js).
- **Mercado Pago:** no hay link ni botón (decisión del 12/12/2026). Solo transferencia.
- **Íconos de las puertas:** `DOOR_ICONS` en app.js, uno por colección (id). Colección nueva sin ícono usa el clásico.


## v3.10 — avisos por Telegram
- **Pedido nuevo:** `create-order` manda al grupo "Zaluvo pedidos" (Telegram) quién compró, qué, cuánto, entrega y link a su WhatsApp (`L.notify`).
- **Quedan 30 minutos:** `netlify/functions/hold-reminder.js` corre sola cada 10 min (`netlify.toml`). Pedido web en "Nuevo" (sin "Pago recibido") al que le quedan 20–30 min de reserva → mensaje al grupo con link a WhatsApp del cliente con el texto ya escrito. 1 lectura de Firestore por vuelta, no escribe nada.
- Variables de Netlify: `TG_BOT_TOKEN` (secreta, bot @Zaluvo_pedidos_bot) y `TG_CHAT_ID` (-5205450835). Si faltan, no se avisa y todo lo demás funciona igual.
- El bot avisa la **reserva**, no el pago: el pago lo confirma Matías en el CRM ("Pago recibido").
- **Dirección única:** `zaluvo.netlify.app` redirige (301, mismo camino) a `https://zaluvo.com.ar` (`netlify.toml`, primera regla) y ya no está en `SITE_URL`: no se vende desde ahí. `www` → dominio lo hace Netlify (dominio principal).
- **Celular (v3.10):** botones del hero y "Checkout · $" del paso 3 bajan de línea si no entran (antes se cortaban en pantallas de 360–390 px); los montos del resumen no se parten.

## v3.11 — visitas anónimas (se ven en el CRM, pestaña "Visitas")
- `track.js` (se carga antes de `mobile.js`/`app.js`): `window.ZT`. Junta por visita: tiempo con la pestaña a la vista, tiempo por colección (solo con `#tienda` en pantalla), modelos abiertos (código CRM), lentes agregados, checkout abierto, pedido hecho. Persona = id al azar en `localStorage zlv_vid`; visita nueva tras 30 min sin volver. Rebote < 2 s no se manda. Se manda con `sendBeacon` al ocultar la página (máx. 8 envíos por visita; el CRM se queda con el último de cada visita `k`).
- Ganchos en app.js: `ZT.col` (salaOpen/salaClose en PC, `show()` del celular), `ZT.mod` (PV.open), `ZT.cart` (addToCart), `ZT.co` (Checkout.open), `ZT.ped` (pedido creado).
- **No contar un dispositivo:** `https://zaluvo.com.ar/?nocontar=1` (deshacer `?contar=1`). Tampoco cuenta: archivo local, robots, `navigator.webdriver` (pruebas automáticas: forzarlo a false).
- `/api/track` → `netlify/functions/track.js`: acepta solo origen de `SITE_URL` (o sin origen), agrega ciudad/provincia/país de Netlify (`x-nf-geo`, aproximado; no guarda IP), 1 escritura con `CRM.appendVisita` en `visitas/AAAA-MM-DD` (hora AR): `lista` (appendMissingElements) + `n` (increment). Topes por instancia: 4000/día y 20/min por conexión.
- Regla de Firestore (repo crm-zaluvo, `firestore.rules`): el usuario tienda solo puede crear/actualizar `visitas/{dia}` tocando `lista` y `n`. **Las reglas se pegan a mano en la consola de Firebase** (el deploy automático del CRM solo sube el hosting).
- El CRM (v0.37) lee 1 documento por día del rango (máx. 30) al abrir la pestaña, y una vez por día resume los días de hace 91–120 días (borra `lista`, deja `res`).

## v3.12 — orden de puertas, siguiente colección, links directos
- **Orden:** COSTERA (01), PERLA (02), ALEM (03), ACANTILADO (04) — pedido de Matías (Costera = lo más nuevo; con Acantilado primero la gente miraba solo esa). El orden y el `num` de `catalog.js → collections` mandan en puertas (PC) y pestañas (celular).
- **Siguiente colección:** PC: botón claro arriba a la izquierda de la sala (`.sala-next`, `salaNextDoor` / `salaSwitch`: apaga la sala, libera el exhibidor 3D compartido y arma la siguiente, sin volver a las puertas; "← Puertas" queda chico abajo). Celular: botón `.ms-next` debajo de "Ver los N en grande" (va a la pestaña siguiente, da la vuelta).
- **Links directos:** `zaluvo.com.ar/costera`, `/perla`, `/alem`, `/acantilado` (301 a `/?col=...`, en `netlify.toml`) abren la tienda en esa colección; `/tienda` abre la tienda. `linkCol()`/`goLink()` en app.js usan `goStore()`.

## v3.13 — web liviana (ahorro de créditos de Netlify)
- Antes cada visita descargaba ~14 MB (videos de portada + `assets/img-data.js` de 2,3 MB + fotos del catálogo viejo). Ahora ~2 MB en celular.
- **Portada sin videos** (`USE_VIDEO = false` en `initHero`): cada slide usa su foto (`.jpg` del video) y se carga recién cuando se muestra (la actual y la siguiente).
- `assets/img-data.js` ya no se carga online: `assets/img-brand.js` (solo logos) + `local.js` (en `file://` carga img-data.js para la prueba local).
- No se precargan las fotos de todos los productos (`doorsReady`): solo las usaban los pósters de los pasillos viejos.
- La imagen de la sala de puertas y la del carrito (solo PC) usan `data-src` y se cargan en `initStore()`; el celular no las baja.
- **Videos livianos (v3.13):** quedan 2 videos comprimidos (`hero-1-lite.mp4` ~330 KB y `v-perla-lite.mp4` ~380 KB, campo `lite` en `catalog.js → hero`), con `preload: none`: se descargan solo cuando ese slide se muestra. La portada arranca siempre en el video de ZALUVO. Los videos originales siguen en el repo (USE_VIDEO = true los vuelve a usar).
