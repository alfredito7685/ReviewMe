// Entrar, crear cuenta, salir y superadmin
const express = require('express');
const db = require('../db');
const config = require('../config');
const views = require('../views/panel');
const { CORREO_RE } = require('../lib/encuesta');
const { hashPassword, verificarPassword, iniciarSesion, cerrarSesion, requiereLogin, requiereSuperadmin,
  verificarCsrf, limite } = require('../lib/auth');

const router = express.Router();

const registroPermitido = () => config.registroAbierto || db.contarUsuarios() === 0;

function validarUsuario(b) {
  const d = { nombre: String(b.nombre || '').trim().slice(0, 100), email: String(b.email || '').trim().toLowerCase().slice(0, 150),
    password: String(b.password || '') };
  const e = [];
  if (!d.nombre) e.push('Escribe el nombre.');
  if (!CORREO_RE.test(d.email)) e.push('Escribe un correo válido.');
  else if (db.usuarioPorEmail(d.email)) e.push('Ya existe una cuenta con ese correo.');
  if (d.password.length < 8) e.push('La contraseña debe tener al menos 8 caracteres.');
  return { errores: e, datos: d };
}

router.get('/', (req, res) => (req.usuario ? res.redirect(303, '/panel') : res.send(views.portada(req))));

router.get('/entrar', (req, res) => (req.usuario ? res.redirect(303, '/panel') : res.send(views.entrar({ registro: registroPermitido() }))));

router.post('/entrar', limite('entrar', 10, 15 * 60e3), (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const u = db.usuarioPorEmail(email);
  if (!u || !verificarPassword(req.body.password || '', u.pass_hash)) {
    return res.status(401).send(views.entrar({ error: 'Correo o contraseña incorrectos.', email, registro: registroPermitido() }));
  }
  iniciarSesion(res, u.id);
  res.redirect(303, '/panel');
});

router.get('/registro', (req, res) => {
  if (!registroPermitido()) return res.redirect(303, '/entrar');
  res.send(views.registro({ primero: db.contarUsuarios() === 0 }));
});

router.post('/registro', limite('registro', 5, 60 * 60e3), (req, res) => {
  if (!registroPermitido()) return res.redirect(303, '/entrar');
  const { errores, datos } = validarUsuario(req.body);
  if (errores.length) return res.status(400).send(views.registro({ errores, valores: datos, primero: db.contarUsuarios() === 0 }));
  // El superadmin arranca con plan Agencias
  const plan = datos.email === config.superadminEmail ? 'agencias' : 'basico';
  const id = db.crearUsuario({ nombre: datos.nombre, email: datos.email, passHash: hashPassword(datos.password), plan });
  iniciarSesion(res, id);
  res.redirect(303, '/panel');
});

router.post('/salir', requiereLogin, verificarCsrf, (req, res) => {
  cerrarSesion(req, res);
  res.redirect(303, '/entrar');
});

// ----- Superadmin: cuentas de clientes y planes -----
router.get('/admin', requiereLogin, requiereSuperadmin, (req, res) => res.send(views.admin(req, db.listarUsuarios())));

router.post('/admin/usuarios', requiereLogin, requiereSuperadmin, verificarCsrf, (req, res) => {
  const { errores, datos } = validarUsuario(req.body);
  const plan = config.planes[req.body.plan] ? req.body.plan : 'basico';
  if (errores.length) return res.status(400).send(views.admin(req, db.listarUsuarios(), { errores }));
  db.crearUsuario({ nombre: datos.nombre, email: datos.email, passHash: hashPassword(datos.password), plan });
  res.send(views.admin(req, db.listarUsuarios(), { ok: `Cuenta creada para ${datos.email}. Mándale su correo y la contraseña temporal; la puede cambiar en «Mi cuenta».` }));
});

router.post('/admin/usuarios/:id/plan', requiereLogin, requiereSuperadmin, verificarCsrf, (req, res) => {
  const u = db.usuarioPorId(Number(req.params.id));
  if (u && config.planes[req.body.plan]) db.cambiarPlan(u.id, req.body.plan);
  res.redirect(303, '/admin');
});

module.exports = router;
