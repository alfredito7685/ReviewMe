// Protección contra fuerza bruta en el inicio de sesión.
// Cuenta los fallos por cuenta (correo) y por IP, y bloquea por un tiempo que crece con cada bloqueo.
// Se guarda en la base de datos, así que sobrevive a reinicios y despliegues.
const db = require('../db');
const config = require('../config');

const MIN = 60e3;
const c = () => config.fuerzaBruta;
const claveCuenta = (email) => 'cuenta:' + String(email || '').trim().toLowerCase();
const claveIp = (ip) => 'ip:' + String(ip || '');

function leer(clave) {
  const r = db.intento(clave);
  const ahora = Date.now();
  if (!r) return { clave, fallos: 0, bloqueos: 0, bloqueado_hasta: 0 };
  // Pasada la ventana sin fallos, el contador vuelve a 0. Tras 24 h tranquilo, también se olvidan los bloqueos.
  const quieto = ahora - r.actualizado;
  return {
    clave,
    fallos: quieto > c().ventanaMin * MIN ? 0 : r.fallos,
    bloqueos: quieto > 24 * 60 * MIN ? 0 : r.bloqueos,
    bloqueado_hasta: r.bloqueado_hasta,
  };
}

function registrarFallo(clave, maxFallos) {
  const r = leer(clave);
  r.fallos += 1;
  if (r.fallos >= maxFallos) {
    const minutos = Math.min(c().bloqueoMin * 2 ** r.bloqueos, c().bloqueoMaxMin);
    r.bloqueado_hasta = Date.now() + minutos * MIN;
    r.bloqueos += 1;
    r.fallos = 0;
    console.warn(`[seguridad] Bloqueado ${clave} por ${minutos} min tras ${maxFallos} intentos fallidos`);
  }
  db.guardarIntento(r);
}

// ¿Está bloqueado este intento? Devuelve los minutos que faltan, o 0.
function minutosBloqueado(ip, email) {
  const ahora = Date.now();
  const hasta = Math.max(leer(claveIp(ip)).bloqueado_hasta, email ? leer(claveCuenta(email)).bloqueado_hasta : 0);
  return hasta > ahora ? Math.ceil((hasta - ahora) / MIN) : 0;
}

function fallo(ip, email) {
  registrarFallo(claveIp(ip), c().fallosIp);
  if (email) registrarFallo(claveCuenta(email), c().fallosCuenta);
}

// Al entrar bien se limpian los fallos de la cuenta (los de la IP no, para que nadie los "reinicie" con su propia cuenta)
function exito(email) {
  const r = leer(claveCuenta(email));
  if (r.bloqueado_hasta <= Date.now()) db.borrarIntento(claveCuenta(email));
}

const mensaje = (min) => `Demasiados intentos fallidos. Por seguridad, espera ${min} minuto${min === 1 ? '' : 's'} y vuelve a intentarlo.`;

// Limpieza de registros viejos (una vez al día)
setInterval(() => db.limpiarIntentos(Date.now() - 7 * 24 * 60 * MIN), 24 * 60 * MIN).unref();

module.exports = { minutosBloqueado, fallo, exito, mensaje };
