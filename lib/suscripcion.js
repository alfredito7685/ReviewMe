// Suscripciones por fecha de vencimiento.
// Cada cuenta tiene "pagado_hasta" (último día pagado). Al pasar esa fecha + los días de gracia, la cuenta se suspende sola:
// el dueño no puede usar el panel y el link/QR de sus negocios muestra "no disponible". Nada se borra:
// al registrar el pago se reactiva al instante.
const config = require('../config');
const db = require('../db');

const c = () => config.suscripcion;
const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: config.zonaHoraria }); // AAAA-MM-DD
const aUTC = (f) => { const [y, m, d] = f.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const deUTC = (ms) => new Date(ms).toISOString().slice(0, 10);
const sumarDias = (f, n) => deUTC(aUTC(f) + n * 864e5);
const diasEntre = (a, b) => Math.round((aUTC(b) - aUTC(a)) / 864e5);
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;

// Suma meses sin brincarse al mes siguiente (31 ene + 1 mes = 28/29 feb)
function sumarMeses(f, n) {
  const [y, m, d] = f.split('-').map(Number);
  const total = (m - 1) + n;
  const anio = y + Math.floor(total / 12), mes = ((total % 12) + 12) % 12;
  const ultimo = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return deUTC(Date.UTC(anio, mes, Math.min(d, ultimo)));
}

const esSuperadmin = (u) => !!config.superadminEmail && u.email === config.superadminEmail;

// estado: sin_vencimiento | activa | por_vencer | gracia | suspendida
function estado(u) {
  if (!u || esSuperadmin(u) || !u.pagado_hasta) return { estado: 'sin_vencimiento' };
  const vence = u.pagado_hasta;
  const suspendeEl = sumarDias(vence, c().diasGracia + 1);
  const h = hoy();
  const dias = diasEntre(h, vence);
  if (dias >= 0) return { estado: dias <= c().diasAviso ? 'por_vencer' : 'activa', vence, suspendeEl, dias };
  if (h < suspendeEl) return { estado: 'gracia', vence, suspendeEl, dias: diasEntre(h, suspendeEl) };
  return { estado: 'suspendida', vence, suspendeEl };
}
const suspendida = (u) => estado(u).estado === 'suspendida';

// Registrar un pago de N meses: si está al corriente se suma desde su vencimiento; si ya estaba suspendida, desde hoy
function registrarPago(u, meses = 1) {
  const e = estado(u);
  const base = !u.pagado_hasta || e.estado === 'suspendida' ? hoy() : u.pagado_hasta;
  const nueva = sumarMeses(base, meses);
  db.fijarPagadoHasta(u.id, nueva);
  return nueva;
}

const contacto = () => c().contacto || config.superadminEmail || `el equipo de ${config.marca.empresa || config.marca.producto}`;

// Avisos por correo (se revisa cada hora desde server.js)
async function revisarAvisos(mailer = require('../mailer')) {
  for (const u of db.usuariosConVencimiento()) {
    const e = estado(u);
    try {
      if (e.estado === 'por_vencer' && u.aviso_vence !== u.pagado_hasta) {
        await mailer.enviar({
          to: u.email,
          subject: `Tu suscripción a ReviewMe vence el ${e.vence}`,
          text: `Hola ${u.nombre}:\n\nTu suscripción a ReviewMe vence el ${e.vence}. Para que tu link y tu código QR sigan funcionando sin interrupciones, realiza tu pago antes de esa fecha.\n\nPara pagar o resolver dudas: ${contacto()}\n\nPanel: ${config.baseUrl}/panel`,
        });
        db.marcarAviso(u.id, 'vence', u.pagado_hasta);
      }
      if (e.estado === 'suspendida' && u.aviso_suspension !== u.pagado_hasta) {
        await mailer.enviar({
          to: u.email,
          subject: 'Tu cuenta de ReviewMe está suspendida',
          text: `Hola ${u.nombre}:\n\nTu suscripción venció el ${e.vence} y tu cuenta se suspendió. Mientras tanto, tu link y tu código QR muestran "no disponible". Tus datos y tus quejas están guardados: en cuanto se registre tu pago, todo vuelve a funcionar.\n\nPara reactivarla: ${contacto()}`,
        });
        if (config.superadminEmail) {
          await mailer.enviar({
            to: config.superadminEmail,
            subject: `[ReviewMe] Se suspendió la cuenta de ${u.nombre}`,
            text: `La cuenta de ${u.nombre} (${u.email}) se suspendió por falta de pago. Venció el ${e.vence}.\n\nPara reactivarla, registra su pago en ${config.baseUrl}/admin`,
          });
        }
        db.marcarAviso(u.id, 'suspension', u.pagado_hasta);
      }
    } catch (err) {
      console.error(`No se pudo enviar el aviso de suscripción a ${u.email}:`, err.message);
    }
  }
}

module.exports = { hoy, sumarDias, sumarMeses, estado, suspendida, registrarPago, revisarAvisos, contacto, FECHA_RE };
