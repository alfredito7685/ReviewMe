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

// Periodos de pago: el ciclo de cada cuenta y lo que suma cada pago
const PERIODOS = {
  mensual: { meses: 1, nombre: 'Mensual', corto: '1 mes' },
  trimestral: { meses: 3, nombre: 'Trimestral', corto: '3 meses' },
  anual: { meses: 12, nombre: 'Anual', corto: '1 año' },
};
const periodo = (k) => (PERIODOS[k] ? k : 'mensual');
const diasAvisoDe = (ciclo) => (ciclo === 'anual' ? c().diasAvisoAnual : ciclo === 'trimestral' ? c().diasAvisoTrimestral : c().diasAviso);

const esSuperadmin = (u) => !!config.superadminEmail && u.email === config.superadminEmail;

// estado: sin_vencimiento | activa | por_vencer | gracia | suspendida
function estado(u) {
  if (!u || esSuperadmin(u)) return { estado: 'sin_vencimiento' };
  if (u.suspendido) return { estado: 'suspendida', manual: true }; // la suspendió el admin a mano
  if (!u.pagado_hasta) return { estado: 'sin_vencimiento' };
  const vence = u.pagado_hasta;
  const suspendeEl = sumarDias(vence, c().diasGracia + 1);
  const h = hoy();
  const dias = diasEntre(h, vence);
  const aviso = diasAvisoDe(u.ciclo);
  if (dias >= 0) return { estado: dias <= aviso ? 'por_vencer' : 'activa', vence, suspendeEl, dias };
  if (h < suspendeEl) return { estado: 'gracia', vence, suspendeEl, dias: diasEntre(h, suspendeEl) };
  return { estado: 'suspendida', vence, suspendeEl };
}
const suspendida = (u) => estado(u).estado === 'suspendida';

// Meses que cubre un pago según el ciclo de la cuenta
const mesesDelCiclo = (u) => PERIODOS[periodo(u && u.ciclo)].meses;

// Registrar un pago de N meses: si está al corriente se suma desde su vencimiento; si ya estaba suspendida, desde hoy
// Hasta qué fecha quedaría pagado si se registra un pago de N meses (sin guardar nada)
function siPaga(u, meses = mesesDelCiclo(u)) {
  const base = !u.pagado_hasta || estado(u).estado === 'suspendida' ? hoy() : u.pagado_hasta;
  return sumarMeses(base, meses);
}
function registrarPago(u, meses = mesesDelCiclo(u)) {
  const nueva = siPaga(u, meses);
  db.fijarPagadoHasta(u.id, nueva);
  return nueva;
}

// Código de 4 cifras para confirmar "reiniciar suscripción". Cambia cada vez que cambia su fecha,
// así no se puede escribir de memoria ni reutilizar el de antes.
// Cada acción (pago, fecha a mano, reiniciar) tiene su propio código, distinto entre sí.
function codigoConfirmar(u, accion) {
  const h = require('crypto').createHash('sha256').update(`${u.id}|${u.pagado_hasta || ''}|${u.creado_en}|${accion}`).digest();
  return String(1000 + (h.readUInt32BE(0) % 9000));
}
const codigoReinicio = (u) => codigoConfirmar(u, 'reiniciar');

// Reiniciar: borra el periodo que tenía y empieza uno nuevo desde hoy (1 mes o 1 año)
function reiniciar(u, meses) {
  const nueva = sumarMeses(hoy(), meses);
  db.fijarPagadoHasta(u.id, nueva);
  return nueva;
}

// Cómo contactarnos: CONTACTO_PAGOS si lo configuraste; si no, el correo y WhatsApp de soporte
const contacto = () => c().contacto
  || [config.soporte.email, config.soporte.whatsapp && `WhatsApp ${config.soporte.whatsapp}`].filter(Boolean).join(' · ')
  || config.superadminEmail || `el equipo de ${config.marca.empresa || config.marca.producto}`;

// Avisos por correo (se revisa cada hora desde server.js)
async function revisarAvisos(mailer = require('../mailer')) {
  for (const u of db.usuariosConVencimiento()) {
    const e = estado(u);
    if (e.manual) continue; // suspendida a mano: no son avisos de pago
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

module.exports = { PERIODOS, periodo, diasAvisoDe, hoy, sumarDias, sumarMeses, diasEntre, estado, suspendida, registrarPago, siPaga, mesesDelCiclo, codigoReinicio, codigoConfirmar, reiniciar, revisarAvisos, contacto, FECHA_RE };
