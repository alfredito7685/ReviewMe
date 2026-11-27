const crypto = require('crypto');
const db = require('../db');
const config = require('../config');

const COOKIE = 'rm_sesion';

function hashPassword(pass) {
  const salt = crypto.randomBytes(16);
  return salt.toString('hex') + ':' + crypto.scryptSync(String(pass), salt, 64).toString('hex');
}
// Hash de relleno: si el correo no existe, se verifica contra este para tardar lo mismo
// y que no se pueda adivinar qué correos tienen cuenta midiendo el tiempo de respuesta.
const HASH_RELLENO = hashPassword(crypto.randomBytes(16).toString('hex'));
function verificarPassword(pass, guardado) {
  if (!guardado) {
    verificarPassword(pass, HASH_RELLENO);
    return false;
  }
  const [salt, hash] = String(guardado || '').split(':');
  if (!salt || !hash) return false;
  const calc = crypto.scryptSync(String(pass), Buffer.from(salt, 'hex'), 64);
  const esperado = Buffer.from(hash, 'hex');
  return esperado.length === calc.length && crypto.timingSafeEqual(calc, esperado);
}

function leerCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

function iniciarSesion(res, usuarioId) {
  const token = db.crearSesion(usuarioId);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: config.produccion, maxAge: 30 * 864e5, path: '/' });
}
function cerrarSesion(req, res) {
  db.borrarSesion(leerCookies(req)[COOKIE]);
  res.clearCookie(COOKIE, { path: '/' });
}

const esSuperadmin = (u) => !!u && !!config.superadminEmail && u.email === config.superadminEmail;

// Carga el usuario de la sesión en req.usuario
function cargarSesion(req, res, next) {
  const s = db.sesion(leerCookies(req)[COOKIE]);
  if (s) {
    const u = db.usuarioPorId(s.usuario_id);
    if (u) {
      req.usuario = u;
      req.csrf = s.csrf;
      u.superadmin = esSuperadmin(u);
    }
  }
  next();
}

function requiereLogin(req, res, next) {
  if (!req.usuario) return res.redirect(303, '/entrar');
  next();
}
function requiereSuperadmin(req, res, next) {
  if (!req.usuario?.superadmin) return res.status(404).send('No encontrado');
  next();
}

// Revisa el token CSRF en formularios del panel (después de leer el body)
function verificarCsrf(req, res, next) {
  const t = String(req.body?._csrf || '');
  const ok = req.csrf && t.length === req.csrf.length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(req.csrf));
  if (!ok) return res.status(403).send('La sesión expiró. Regresa y vuelve a intentarlo.');
  next();
}

// Límite sencillo de intentos por IP (en memoria)
function limite(clave, max, ventanaMs) {
  const golpes = new Map();
  return (req, res, next) => {
    const k = clave + ':' + req.ip;
    const ahora = Date.now();
    const lista = (golpes.get(k) || []).filter((t) => ahora - t < ventanaMs);
    if (lista.length >= max) return res.status(429).send('Demasiados intentos. Espera unos minutos y vuelve a intentarlo.');
    lista.push(ahora);
    golpes.set(k, lista);
    if (golpes.size > 5000) golpes.clear();
    next();
  };
}

module.exports = { hashPassword, verificarPassword, iniciarSesion, cerrarSesion, cargarSesion, requiereLogin,
  requiereSuperadmin, verificarCsrf, limite };
