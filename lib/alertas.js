// Aviso al dueño de cada queja: envío, reenvío manual y reintento automático.
// Siempre usa el correo ACTUAL del negocio: si lo cambiaste, el reenvío llega al nuevo.
const db = require('../db');
const { enviarAlertaQueja } = require('../mailer');

const NO_CONFIGURADO = 'El correo (SMTP o Resend) no está configurado.';
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

// Envía el aviso de una queja y guarda el resultado. Devuelve { ok, error }.
async function enviarAviso(queja, negocio = db.negocioPorId(queja.negocio_id)) {
  try {
    const enviado = await enviarAlertaQueja(negocio, queja);
    if (enviado) {
      db.marcarAlerta(queja.id);
      return { ok: true };
    }
    db.errorAlerta(queja.id, NO_CONFIGURADO);
    return { ok: false, error: NO_CONFIGURADO };
  } catch (err) {
    db.errorAlerta(queja.id, err.message);
    return { ok: false, error: err.message };
  }
}

// Reenvía varias, una por una (pausa corta para no rebasar el límite por segundo de Resend)
async function reenviarVarias(quejas) {
  const r = { enviados: 0, fallidos: 0, error: null };
  for (const q of quejas) {
    const x = await enviarAviso(q);
    if (x.ok) r.enviados++;
    else {
      r.fallidos++;
      r.error = r.error || x.error;
    }
    await pausa(600);
  }
  return r;
}

// Reintento automático (cada hora desde server.js): quejas de los últimos 3 días, máximo 5 intentos cada una
const reintentar = () => reenviarVarias(db.quejasParaReintentar(5, 3));

module.exports = { enviarAviso, reenviarVarias, reintentar };
