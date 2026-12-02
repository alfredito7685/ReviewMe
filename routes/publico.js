// Embudo público de cada negocio: /r/:slug
const express = require('express');
const db = require('../db');
const config = require('../config');
const views = require('../views/publico');
const { conArchivos, archivo, borrarSubidos } = require('../lib/uploads');
const { validarSencilla, validarRestaurante } = require('../lib/encuesta');
const { enviarAviso } = require('../lib/alertas');
const { limite } = require('../lib/auth');
const suscripcion = require('../lib/suscripcion');

const router = express.Router();

function cargarNegocio(req, res, next) {
  const n = db.negocioPorSlug(req.params.slug);
  if (!n) {
    borrarSubidos(req);
    return res.status(404).send(views.noEncontrado());
  }
  // Si la cuenta del dueño está suspendida por falta de pago: aviso neutral, sin mencionar pagos
  if (suscripcion.suspendida(db.usuarioPorId(n.usuario_id))) {
    borrarSubidos(req);
    return res.status(503).send(views.noDisponible(n));
  }
  req.negocio = n;
  next();
}

router.get('/privacidad', (req, res) => res.send(views.privacidad()));

// Paso 1: tocar las estrellas
router.get('/r/:slug', cargarNegocio, (req, res) => {
  // Contar la visita (QR, tarjeta NFC o link); una por persona cada 30 minutos para no inflar con recargas
  const n = req.negocio;
  const galleta = `rm_v${n.id}`;
  if (!String(req.headers.cookie || '').includes(`${galleta}=1`) && !/bot|crawl|spider|preview|facebookexternalhit|whatsapp/i.test(req.get('user-agent') || '')) {
    const o = String(req.query.o || '').toLowerCase();
    try { db.registrarVisita(n.id, o === 'qr' || o === 'nfc' ? o : 'link'); } catch { /* el contador nunca debe tumbar la encuesta */ }
    res.cookie(galleta, '1', { maxAge: 30 * 60e3, httpOnly: true, sameSite: 'lax', secure: req.secure });
  }
  res.send(views.estrellas(n));
});

router.post('/r/:slug', limite('calificar', 60, 10 * 60e3), cargarNegocio, (req, res) => {
  const n = req.negocio;
  const b = req.body || {};
  if (b.sitio_web) return res.redirect(303, `/r/${n.slug}/gracias`); // bot
  const estrellas = Number(b.estrellas);
  if (!Number.isInteger(estrellas) || estrellas < 1 || estrellas > 5) {
    return res.status(400).send(views.estrellas(n, { error: 'Toca de 1 a 5 estrellas.' }));
  }
  // 4 o 5 estrellas: directo al perfil de Google, sin encuesta
  if (estrellas >= config.minEstrellasGoogle) {
    db.registrarCalificacion(n.id, estrellas, 'google');
    return res.redirect(303, n.google_url);
  }
  // 1 a 3 estrellas: al formulario de queja
  const token = db.registrarCalificacion(n.id, estrellas, 'queja');
  res.redirect(303, `/r/${n.slug}/opinion?c=${token}`);
});

// Paso 2 (solo 1 a 3 estrellas): formulario de queja
function calificacionValida(req, res) {
  const c = db.calificacionPorToken(req.negocio.id, req.method === 'GET' ? req.query.c : req.body?.c);
  if (!c || c.destino !== 'queja') {
    res.redirect(303, `/r/${req.negocio.slug}`);
    return null;
  }
  if (c.queja_id) {
    res.redirect(303, `/r/${req.negocio.slug}/gracias`);
    return null;
  }
  return c;
}

const formulario = (n, opciones) => (n.tipo_encuesta === 'restaurante' ? views.restaurante(n, opciones) : views.sencilla(n, opciones));

router.get('/r/:slug/opinion', cargarNegocio, (req, res) => {
  const c = calificacionValida(req, res);
  if (c) res.send(formulario(req.negocio, { token: c.token }));
});

router.post('/r/:slug/opinion', limite('queja', 10, 10 * 60e3), conArchivos(['foto']), cargarNegocio, (req, res) => {
  const n = req.negocio;
  const b = req.body || {};
  if (b.sitio_web) {
    borrarSubidos(req);
    return res.redirect(303, `/r/${n.slug}/gracias`);
  }
  const c = calificacionValida(req, res);
  if (!c) return borrarSubidos(req);

  const restaurante = n.tipo_encuesta === 'restaurante';
  const r = restaurante ? validarRestaurante(b, n.sucursales) : validarSencilla(b);
  if (req.errorArchivo && restaurante) {
    r.errores.push(req.errorArchivo);
    r.campos.foto = req.errorArchivo;
  }
  if (r.errores.length) {
    borrarSubidos(req);
    return res.status(400).send(formulario(n, { token: c.token, valores: b, errores: r.errores, campos: r.campos }));
  }

  const foto = restaurante ? archivo(req, 'foto') : null;
  if (!restaurante) borrarSubidos(req);
  const urgente = restaurante && r.datos.sintio === 'Sí';
  const id = db.crearQueja({ negocioId: n.id, calificacionId: c.id, estrellas: c.estrellas, tipo: n.tipo_encuesta, datos: r.datos, urgente, foto });

  // El correo sale en segundo plano para que el cliente no espere. Si falla, se reintenta solo cada hora.
  enviarAviso(db.quejaPorId(id), n).then((r) => {
    if (!r.ok) console.error('No se pudo enviar la alerta:', r.error);
  });

  res.redirect(303, `/r/${n.slug}/gracias`);
});

router.get('/r/:slug/gracias', cargarNegocio, (req, res) => res.send(views.gracias(req.negocio)));

module.exports = router;
