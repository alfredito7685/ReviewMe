const app = require('./app');
const config = require('./config');
const { smtpListo } = require('./mailer');
const suscripcion = require('./lib/suscripcion');

app.listen(config.port, () => {
  console.log(`ReviewMe listo en el puerto ${config.port}`);
  console.log(`  Panel:  ${config.baseUrl}/entrar`);
  console.log(`  Datos:  ${config.dataDir}`);
  if (!smtpListo) console.log('  Aviso: SMTP no configurado; los correos se muestran aquí en la terminal.');
  if (!config.superadminEmail) console.log('  Aviso: falta SUPERADMIN_EMAIL en el .env.');
});

// Avisos de suscripción (por vencer / suspendida): al arrancar y cada hora
const revisar = () => suscripcion.revisarAvisos().catch((e) => console.error('Error revisando suscripciones:', e.message));
setTimeout(revisar, 30e3);
setInterval(revisar, 60 * 60e3);
