// Panel del dueño: /panel
const express = require('express');
const path = require('path');
const QRCode = require('qrcode');
const db = require('../db');
const config = require('../config');
const views = require('../views/panel');
const { requiereLogin, verificarCsrf, verificarPassword, hashPassword, limite } = require('../lib/auth');
const fb = require('../lib/fuerza-bruta');
const { conArchivos, archivo, borrar, borrarSubidos } = require('../lib/uploads');
const { resumenTexto } = require('../lib/encuesta');
const mailer = require('../mailer');
const correos = require('../lib/correos');

const suscripcion = require('../lib/suscripcion');
const alertas = require('../lib/alertas');

const router = express.Router();
router.use(requiereLogin);
// Suscripción: si está suspendida, el panel solo muestra el aviso para pagar
router.use((req, res, next) => {
  req.suscripcion = suscripcion.estado(req.usuario);
  // Aunque esté suspendida, puede escribirle a soporte
  if (req.suscripcion.estado === 'suspendida' && !req.path.startsWith('/soporte')) {
    return res.status(402).send(views.suspendida(req, req.suscripcion, suscripcion.contacto()));
  }
  next();
});

// ----- Soporte: el cliente nos escribe; se guarda en el panel de admin y nos llega por correo -----
const TIPOS_SOPORTE = { duda: 'Tengo una duda', mejora: 'Idea o mejora', pago: 'Pagos y suscripción', problema: 'Algo no funciona', baja: 'Borrar mi cuenta', otro: 'Otro tema' };
const { MOTIVOS_BAJA, CUANDO_BAJA } = require('../lib/baja');

router.get('/soporte', (req, res) => res.send(views.soporte(req, db.mensajesSoporteDe(req.usuario.id), { tipos: TIPOS_SOPORTE, tipo: req.query.tema })));

router.post('/soporte', limite('soporte', 10, 60 * 60e3), verificarCsrf, async (req, res) => {
  const tipo = TIPOS_SOPORTE[req.body.tipo] ? req.body.tipo : 'otro';
  let mensaje = String(req.body.mensaje || '').trim().slice(0, 3000);
  // Pagos: el cliente elige cuánto tiempo y qué plan quiere, así se le contesta en un solo correo
  const periodo = tipo === 'pago' && suscripcion.PERIODOS[req.body.periodo] ? req.body.periodo : null;
  const plan = tipo === 'pago' && config.planes[req.body.plan] ? req.body.plan : null;
  // Baja: por qué se va y qué quiere que pase (no se borra nada hasta que lo hagamos nosotros)
  const motivo = tipo === 'baja' && MOTIVOS_BAJA[req.body.motivo] ? req.body.motivo : null;
  const cuando = tipo === 'baja' && CUANDO_BAJA[req.body.cuando] ? req.body.cuando : null;
  const vista = (extra) => views.soporte(req, db.mensajesSoporteDe(req.usuario.id), { tipos: TIPOS_SOPORTE, ...extra });
  if (tipo === 'baja' && (!motivo || !cuando)) {
    return res.status(400).send(vista({ tipo, mensaje, motivo, cuando, errores: ['Dinos por qué quieres borrar tu cuenta y qué quieres que pase con ella.'] }));
  }
  if (motivo === 'otro' && mensaje.length < 5) {
    return res.status(400).send(vista({ tipo, mensaje, motivo, cuando, errores: ['Cuéntanos tu motivo en el mensaje.'] }));
  }
  if (tipo === 'pago' && (!periodo || !plan)) {
    return res.status(400).send(vista({ tipo, mensaje, periodo, plan, errores: ['Elige cuánto tiempo quieres pagar y qué plan te interesa.'] }));
  }
  if (!periodo && !motivo && mensaje.length < 5) {
    return res.status(400).send(vista({ tipo, mensaje, errores: ['Escribe tu mensaje (al menos unas palabras).'] }));
  }
  db.crearMensajeSoporte({ usuarioId: req.usuario.id, tipo, mensaje, periodo, plan, motivo, cuando });
  // Además del panel, nos avisa por correo (si falla, el mensaje ya quedó guardado)
  const para = config.soporte.email || config.superadminEmail;
  if (para) {
    const pide = periodo ? `Quiere pagar: ${suscripcion.PERIODOS[periodo].corto} · Plan ${config.planes[plan].nombre}\n` +
      `Hoy tiene: Plan ${config.planes[req.usuario.plan]?.nombre || req.usuario.plan} · cobro ${suscripcion.PERIODOS[suscripcion.periodo(req.usuario.ciclo)].nombre.toLowerCase()}\n\n`
      : motivo ? `QUIERE BORRAR SU CUENTA\nMotivo: ${MOTIVOS_BAJA[motivo]}\nQué quiere: ${CUANDO_BAJA[cuando]}\n\n` : '';
    mailer.enviar({
      to: para, replyTo: req.usuario.email,
      subject: `[Soporte] ${TIPOS_SOPORTE[tipo]}${periodo ? ` (${suscripcion.PERIODOS[periodo].corto}, ${config.planes[plan].nombre})` : motivo ? ` (${MOTIVOS_BAJA[motivo]})` : ''} · ${req.usuario.nombre}`,
      text: `${req.usuario.nombre} (${req.usuario.email}) escribió a soporte.\nTema: ${TIPOS_SOPORTE[tipo]}\n${pide}${mensaje || '(sin mensaje)'}\n\nResponde a este correo para contestarle, o míralo en ${config.baseUrl}/admin/soporte`,
    }).catch((err) => console.error('No se pudo avisar del mensaje de soporte:', err.message));
  }
  res.send(vista({ ok: periodo
    ? `Listo, recibimos tu solicitud: ${suscripcion.PERIODOS[periodo].corto} del plan ${config.planes[plan].nombre}. Te mandamos por correo cómo pagar.`
    : motivo ? 'Recibimos tu solicitud. Todavía no se borró nada: te escribimos a tu correo para confirmarlo contigo.'
    : 'Listo, recibimos tu mensaje. Te contestamos a tu correo lo antes posible.' }));
});

const COLOR_RE = /^#[0-9a-f]{6}$/i;
const GOOGLE_HOST_RE = /(^|\.)google\.[a-z.]+$|^g\.page$|^(maps\.app\.)?goo\.gl$|^g\.co$/i;
const COLORES = { color_principal: '#2563eb', color_secundario: '#f97316', color_fondo: '#d6d3d1', color_tarjeta: '#ffffff', color_estrellas: '#f4f4f5' };

function validarNegocio(b, dueno) {
  const e = [];
  const d = {
    nombre: String(b.nombre || '').trim().slice(0, 80),
    local: String(b.local || '').trim().slice(0, 60) || null,
    // El principal siempre es el correo de la cuenta (lo que llegue en el formulario se ignora) + 1 opcional
    correo: correos.armar(dueno, String(b.correo2 || '').slice(0, 150)),
    correo2: String(b.correo2 || '').trim().slice(0, 150),
    google_url: String(b.google_url || '').trim().slice(0, 500),
    tipo_encuesta: b.tipo_encuesta === 'restaurante' ? 'restaurante' : 'sencilla',
    sucursales: [...new Set(String(b.sucursales || '').split(/\r?\n/).map((s) => s.trim().slice(0, 100)).filter(Boolean))].slice(0, 50),
  };
  for (const [k, def] of Object.entries(COLORES)) d[k] = COLOR_RE.test(b[k] || '') ? b[k].toLowerCase() : def;
  if (!d.nombre) e.push('Escribe el nombre del negocio.');
  const extra = correos.lista(d.correo2);
  if (extra.length > 1 || (extra.length && !correos.CORREO_RE.test(extra[0]))) e.push('El correo adicional no es válido. Revisa que esté bien escrito (solo uno).');
  delete d.correo2;
  let url = null;
  try { url = new URL(d.google_url); } catch {}
  if (!url || url.protocol !== 'https:' || !GOOGLE_HOST_RE.test(url.hostname)) {
    e.push('Pega la URL de tu perfil de Google (empieza con https:// y es de google.com, g.page o goo.gl).');
  }
  return { errores: e, datos: d };
}

// Solo deja ver negocios propios
function propio(req, res, id) {
  const n = db.negocioPorId(Number(id));
  if (!n || n.usuario_id !== req.usuario.id) {
    res.status(404).send('No encontrado');
    return null;
  }
  return n;
}
const limitePlan = (u) => (config.planes[u.plan] || config.planes.basico).negocios;
const { urlNegocio } = require('../lib/links');

router.get('/', (req, res) => res.send(views.inicio(req, db.negociosDeUsuario(req.usuario.id), db.estadisticas({ usuarioId: req.usuario.id }))));

// ----- Crear negocio -----
router.get('/negocios/nuevo', (req, res) => {
  if (db.contarNegocios(req.usuario.id) >= limitePlan(req.usuario)) return res.redirect(303, '/panel');
  res.send(views.formNegocio(req, { nuevo: true }));
});

router.post('/negocios', conArchivos(['logo', 'banner']), verificarCsrf, (req, res) => {
  if (db.contarNegocios(req.usuario.id) >= limitePlan(req.usuario)) {
    borrarSubidos(req);
    return res.status(403).send(views.formNegocio(req, { nuevo: true, negocio: req.body, errores: ['Llegaste al límite de negocios de tu plan.'] }));
  }
  const { errores, datos } = validarNegocio(req.body, correos.fijoDe(req.usuario));
  if (req.errorArchivo) errores.push(req.errorArchivo);
  if (errores.length) {
    borrarSubidos(req);
    return res.status(400).send(views.formNegocio(req, { nuevo: true, negocio: { ...req.body, sucursales: datos.sucursales }, errores }));
  }
  datos.logo = archivo(req, 'logo');
  datos.banner = archivo(req, 'banner');
  const id = db.crearNegocio(req.usuario.id, datos);
  res.redirect(303, `/panel/negocios/${id}?creado=1`);
});

// ----- Ver negocio -----
router.get('/negocios/:id', async (req, res) => {
  const n = propio(req, res, req.params.id);
  if (!n) return;
  const qrDataUrl = await QRCode.toDataURL(urlNegocio(n, 'qr'), { width: 300, margin: 1 });
  res.send(views.negocio(req, n, { stats: db.estadisticas({ negocioId: n.id }), resumen: db.resumen(n.id), quejas: db.listarQuejas(n.id), qrDataUrl, creado: req.query.creado === '1' }));
});

// Reenviar todos los avisos de quejas que no se pudieron enviar (al correo actual del negocio)
router.post('/negocios/:id/reenviar-avisos', verificarCsrf, async (req, res) => {
  const n = propio(req, res, req.params.id);
  if (!n) return;
  const r = await alertas.reenviarVarias(db.quejasSinAviso(n.id));
  const prueba = r.fallidos
    ? { ok: false, msg: `Se reenviaron ${r.enviados} aviso(s) a ${correos.texto(n.correo)}; ${r.fallidos} no se pudieron enviar: ${r.error}` }
    : { ok: true, msg: `Listo: se reenviaron ${r.enviados} aviso(s) a ${correos.texto(n.correo)}.` };
  const qrDataUrl = await QRCode.toDataURL(urlNegocio(n, 'qr'), { width: 300, margin: 1 });
  res.send(views.negocio(req, n, { stats: db.estadisticas({ negocioId: n.id }), resumen: db.resumen(n.id), quejas: db.listarQuejas(n.id), qrDataUrl, prueba }));
});

// Manda un correo de prueba al negocio y muestra el resultado (para revisar la configuración SMTP)
router.post('/negocios/:id/probar-correo', verificarCsrf, async (req, res) => {
  const n = propio(req, res, req.params.id);
  if (!n) return;
  let prueba;
  try {
    const enviado = await mailer.enviar({
      to: n.correo,
      subject: `Correo de prueba · ${n.nombre}`,
      text: `Si lees esto, las alertas de quejas de ${n.nombre} sí te van a llegar.\n\nPanel: ${config.baseUrl}/panel/negocios/${n.id}`,
    });
    prueba = enviado
      ? { ok: true, msg: `Correo de prueba enviado a ${correos.texto(n.correo)}. Si no lo ves en unos minutos, revisa la carpeta de spam.` }
      : { ok: false, msg: 'No se envió: falta configurar el correo (RESEND_API_KEY, o SMTP_HOST, SMTP_USER y SMTP_PASS) en las variables o el .env y reiniciar.' };
  } catch (err) {
    prueba = { ok: false, msg: `El servidor de correo respondió con un error: ${err.message}` };
  }
  const qrDataUrl = await QRCode.toDataURL(urlNegocio(n, 'qr'), { width: 300, margin: 1 });
  res.send(views.negocio(req, n, { stats: db.estadisticas({ negocioId: n.id }), resumen: db.resumen(n.id), quejas: db.listarQuejas(n.id), qrDataUrl, prueba }));
});

router.get('/negocios/:id/qr.png', async (req, res) => {
  const n = propio(req, res, req.params.id);
  if (!n) return;
  res.type('png').attachment(`qr-${n.slug}.png`).send(await QRCode.toBuffer(urlNegocio(n, 'qr'), { width: 1024, margin: 2 }));
});

router.get('/negocios/:id/quejas.csv', (req, res) => {
  const n = propio(req, res, req.params.id);
  if (!n) return;
  const cel = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lineas = [['fecha_utc', 'estrellas', 'estado', 'urgente', 'nombre', 'correo', 'telefono', 'detalle'].join(',')];
  db.listarQuejas(n.id, 100000).forEach((q) => lineas.push([q.creada_en, q.estrellas, q.estado, q.urgente ? 'sí' : 'no', q.nombre, q.correo,
    q.telefono, resumenTexto(q).map(([k, v]) => `${k}: ${v}`).join(' | ')].map(cel).join(',')));
  res.type('text/csv; charset=utf-8').attachment(`quejas-${n.slug}.csv`).send('﻿' + lineas.join('\n'));
});

// ----- Editar negocio -----
router.get('/negocios/:id/editar', (req, res) => {
  const n = propio(req, res, req.params.id);
  if (n) res.send(views.formNegocio(req, { negocio: n }));
});

// Duplicar: copia logo, banner, colores, encuesta y correos para crear otro local de la misma marca
router.post('/negocios/:id/duplicar', verificarCsrf, (req, res) => {
  const n = propio(req, res, req.params.id);
  if (!n) return;
  if (db.contarNegocios(req.usuario.id) >= limitePlan(req.usuario)) {
    return res.status(400).send(views.inicio(req, db.negociosDeUsuario(req.usuario.id), db.estadisticas({ usuarioId: req.usuario.id }),
      { error: 'Tu plan ya no permite más negocios. Para agregar otro local, pide un cambio de plan en Soporte.' }));
  }
  const copiar = (nombre) => {
    if (!nombre || !/^[a-f0-9]{24}\.(png|jpg|webp|svg)$/.test(nombre)) return null;
    const nuevo = require('crypto').randomBytes(12).toString('hex') + require('path').extname(nombre);
    try { require('fs').copyFileSync(require('path').join(config.uploadsDir, nombre), require('path').join(config.uploadsDir, nuevo)); return nuevo; } catch { return null; }
  };
  const datos = {};
  for (const c of ['nombre', 'correo', 'google_url', 'color_principal', 'color_secundario', 'color_fondo', 'color_tarjeta', 'color_estrellas', 'tipo_encuesta', 'sucursales']) datos[c] = n[c];
  datos.local = 'Nuevo local';
  datos.logo = copiar(n.logo);
  datos.banner = copiar(n.banner);
  const id = db.crearNegocio(req.usuario.id, datos);
  res.redirect(303, `/panel/negocios/${id}/editar?duplicado=1`);
});

router.post('/negocios/:id', conArchivos(['logo', 'banner']), verificarCsrf, (req, res) => {
  const n = propio(req, res, req.params.id);
  if (!n) return borrarSubidos(req);
  const { errores, datos } = validarNegocio(req.body, correos.fijoDe(req.usuario));
  if (req.errorArchivo) errores.push(req.errorArchivo);
  if (errores.length) {
    borrarSubidos(req);
    return res.status(400).send(views.formNegocio(req, { negocio: { ...n, ...req.body, sucursales: datos.sucursales }, errores }));
  }
  for (const campo of ['logo', 'banner']) {
    const nuevo = archivo(req, campo);
    if (nuevo) {
      borrar(n[campo]);
      datos[campo] = nuevo;
    }
  }
  db.actualizarNegocio(n.id, datos);
  // Copia recién duplicada: su link toma el nombre del local real (ej. costa-linda-av-universidad)
  if (n.local === 'Nuevo local' && datos.local && datos.local !== 'Nuevo local' && db.sinUso(n.id)) db.renombrarSlug(n.id, `${datos.nombre} ${datos.local}`);
  res.redirect(303, `/panel/negocios/${n.id}`);
});

// ----- Quejas -----
function quejaPropia(req, res) {
  const q = db.quejaPorId(Number(req.params.id));
  const n = q && db.negocioPorId(q.negocio_id);
  if (!n || n.usuario_id !== req.usuario.id) {
    res.status(404).send('No encontrado');
    return [];
  }
  return [q, n];
}

router.get('/quejas/:id', (req, res) => {
  const [q, n] = quejaPropia(req, res);
  if (q) res.send(views.queja(req, n, q));
});

router.get('/quejas/:id/foto', (req, res) => {
  const [q] = quejaPropia(req, res);
  if (!q) return;
  if (!q.foto) return res.status(404).send('Sin foto');
  res.set('Cache-Control', 'private, max-age=3600').sendFile(path.join(config.privadoDir, path.basename(q.foto)));
});

// Reenviar el aviso de una queja
router.post('/quejas/:id/reenviar', verificarCsrf, async (req, res) => {
  const [q, n] = quejaPropia(req, res);
  if (!q) return;
  const r = await alertas.enviarAviso(q, n);
  const aviso = r.ok ? { ok: true, msg: `Aviso reenviado a ${correos.texto(n.correo)}.` } : { ok: false, msg: `No se pudo reenviar: ${r.error}` };
  res.send(views.queja(req, n, db.quejaPorId(q.id), aviso));
});

router.post('/quejas/:id/estado', verificarCsrf, (req, res) => {
  const [q] = quejaPropia(req, res);
  if (!q) return;
  db.cambiarEstadoQueja(q.id, req.body.estado === 'atendida' ? 'atendida' : 'pendiente');
  res.redirect(303, `/panel/quejas/${q.id}`);
});

// ----- Mi cuenta -----
router.get('/cuenta', (req, res) => res.send(views.cuenta(req, {})));

router.post('/cuenta', verificarCsrf, (req, res) => {
  const { actual = '', nueva = '' } = req.body;
  const errores = [];
  // Cambiar la contraseña también cuenta para el bloqueo por fuerza bruta
  const bloqueo = fb.minutosBloqueado(req.ip, req.usuario.email);
  if (bloqueo) return res.status(429).send(views.cuenta(req, { errores: [fb.mensaje(bloqueo)] }));
  if (!verificarPassword(actual, req.usuario.pass_hash)) {
    fb.fallo(req.ip, req.usuario.email);
    errores.push('La contraseña actual no es correcta.');
  }
  if (String(nueva).length < 8) errores.push('La contraseña nueva debe tener al menos 8 caracteres.');
  if (errores.length) return res.status(400).send(views.cuenta(req, { errores }));
  db.cambiarPassword(req.usuario.id, hashPassword(nueva));
  res.redirect(303, '/entrar');
});

module.exports = router;
