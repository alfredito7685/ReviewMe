const app = require('./app');
const config = require('./config');
const { smtpListo } = require('./mailer');

app.listen(config.port, () => {
  console.log(`ReviewMe listo en el puerto ${config.port}`);
  console.log(`  Panel:  ${config.baseUrl}/entrar`);
  console.log(`  Datos:  ${config.dataDir}`);
  if (!smtpListo) console.log('  Aviso: SMTP no configurado; los correos se muestran aquí en la terminal.');
  if (!config.superadminEmail) console.log('  Aviso: falta SUPERADMIN_EMAIL en el .env.');
});
