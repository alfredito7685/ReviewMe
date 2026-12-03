const express = require('express');
const path = require('path');
const config = require('./config');
const { cargarSesion } = require('./lib/auth');
const { subdominios } = require('./lib/links');
const { ipReal } = require('./lib/ip-real');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // Railway y otros hostings van detrás de un proxy
app.use(ipReal); // Con Cloudflare delante: la IP real del cliente (para límites y fuerza bruta)

app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY' });
  next();
});
app.use(subdominios); // xtremechiwas.reviewme.mx → /r/xtremechiwas
app.use(express.urlencoded({ extended: false, limit: '50kb' }));
// CSS, JS, fuentes e íconos llevan ?v=<despliegue> en la URL: con versión se guardan un año (cada despliegue
// cambia la URL, así que nunca se queda uno viejo); sin versión, un día como antes.
const estaticos = path.join(__dirname, 'public');
const conVersion = express.static(estaticos, { maxAge: config.produccion ? '365d' : 0, immutable: config.produccion });
const sinVersion = express.static(estaticos, { maxAge: config.produccion ? '1d' : 0 });
app.use((req, res, next) => (req.query.v ? conVersion : sinVersion)(req, res, next));
// Logos y banners. El sandbox evita que un SVG con código haga algo si lo abren directo.
app.use('/uploads', express.static(config.uploadsDir, {
  maxAge: '7d', setHeaders: (res) => res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox"),
}));
app.use(cargarSesion);

app.get('/salud', (req, res) => res.send('ok'));
app.use('/', require('./routes/publico'));
app.use('/', require('./routes/cuenta'));
app.use('/panel', require('./routes/panel'));

app.use((req, res) => res.status(404).send('No encontrado'));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).send('Algo salió mal. Intenta de nuevo.');
});

module.exports = app;
