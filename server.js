const app = require('./app');
const config = require('./config');
const { smtpListo } = require('./mailer');
const suscripcion = require('./lib/suscripcion');

const server = app.listen(config.port, () => {
  console.log(`ReviewMe listo en el puerto ${config.port}`);
  console.log(`  Panel:  ${config.baseUrl}/entrar`);
  console.log(`  Datos:  ${config.dataDir}`);
  if (!smtpListo) console.log('  Aviso: SMTP no configurado; los correos se muestran aquí en la terminal.');
  if (!config.superadminEmail) console.log('  Aviso: falta SUPERADMIN_EMAIL en el .env.');
});

// Avisos de suscripción (por vencer / suspendida): al arrancar y cada hora
const alertas = require('./lib/alertas');
const revisar = async () => {
  await suscripcion.revisarAvisos().catch((e) => console.error('Error revisando suscripciones:', e.message));
  // Reintenta los avisos de quejas que fallaron (si se enviaron, ya no se repiten)
  const r = await alertas.reintentar().catch((e) => ({ error: e.message }));
  if (r.enviados || r.fallidos) console.log(`Reintento de avisos: ${r.enviados} enviados, ${r.fallidos} fallidos`);
};
setTimeout(revisar, 30e3);

// Una vez al arrancar: reduce los logos y banners que se subieron antes de que existiera la optimización.
// Las que ya están optimizadas se saltan, así que en los siguientes arranques casi no hace nada.
setTimeout(async () => {
  const path = require('path');
  const { optimizar } = require('./lib/imagenes');
  let n = 0;
  try {
    for (const { logo, banner } of require('./db').imagenesNegocios()) {
      if (logo && await optimizar(path.join(config.uploadsDir, path.basename(logo)), 'logo')) n++;
      if (banner && await optimizar(path.join(config.uploadsDir, path.basename(banner)), 'banner')) n++;
    }
  } catch (e) { console.error('Error optimizando imágenes:', e.message); }
  if (n) console.log(`Imágenes optimizadas: ${n}`);
}, 10e3).unref();
setInterval(revisar, 60 * 60e3);

// Apagado limpio: Railway manda SIGTERM al reemplazar el servidor en cada actualización.
// Se deja de aceptar visitas, se terminan las que están en curso, se cierra la base de datos y se sale con código 0.
function apagar(senal) {
  console.log(`${senal} recibido: apagando ReviewMe...`);
  server.close(() => {
    try { require('./db').cerrar(); } catch { /* ya estaba cerrada */ }
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 8000).unref(); // por si alguna conexión se queda abierta
}
process.on('SIGTERM', () => apagar('SIGTERM'));
process.on('SIGINT', () => apagar('SIGINT'));
