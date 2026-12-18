/* Prueba local (index.html abierto con doble clic): carga las texturas embebidas, que online no hacen falta (v3.13, ahorro de Netlify). */
if (location.protocol === 'file:') document.write('<script src="assets/img-data.js"><\/script>');
