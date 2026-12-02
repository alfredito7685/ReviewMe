const nodemailer = require('nodemailer');
const config = require('./config');
const { resumenTexto } = require('./lib/encuesta');

// Dos formas de enviar: la API de Resend (por HTTPS, funciona en Railway Hobby, que bloquea SMTP)
// o SMTP (Gmail, etc., sirve en tu compu). Si hay RESEND_API_KEY, se usa Resend.
const usarResend = !!config.resend.apiKey;
const smtpHostListo = !!(config.smtp.host && config.smtp.user && config.smtp.pass);
const smtpListo = usarResend || smtpHostListo;

const transport = !usarResend && smtpHostListo
  ? nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: { user: config.smtp.user, pass: config.smtp.pass },
    })
  : null;

// Correos "enviados" cuando no hay SMTP (sirve para pruebas y para verlos en la terminal)
const bandejaLocal = [];

const { lista } = require('./lib/correos');

async function enviarResend(correo) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.resend.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: correo.from || config.resend.from,
      to: lista(correo.to), // todos juntos: cada quien ve que los demás también lo recibieron
      subject: correo.subject,
      text: correo.text,
      ...(correo.replyTo ? { reply_to: correo.replyTo } : {}),
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) {
    let detalle = '';
    try { detalle = (await r.json()).message || ''; } catch { /* sin cuerpo */ }
    throw new Error(`Resend respondió ${r.status}${detalle ? `: ${detalle}` : ''}`);
  }
  return true;
}

async function enviar(correo) {
  if (usarResend) return enviarResend(correo);
  if (!transport) {
    bandejaLocal.push(correo);
    console.log(`\n--- CORREO (correo no configurado, no se envió) ---\nPara: ${correo.to}\nAsunto: ${correo.subject}\n${correo.text}\n`);
    return false;
  }
  await transport.sendMail({ from: config.smtp.from, ...correo, to: lista(correo.to).join(', ') });
  return true;
}

async function enviarAlertaQueja(negocio, queja) {
  const nombre = negocio.local ? `${negocio.nombre} · ${negocio.local}` : negocio.nombre;
  const asunto = queja.urgente
    ? `URGENTE: un cliente se sintió mal después de comer · ${nombre}`
    : `Nueva queja de ${queja.estrellas}★ · ${nombre}`;
  const lineas = [
    queja.urgente
      ? 'Un cliente reporta que alguien se sintió mal después de comer. Contáctalo hoy mismo.\n'
      : `Un cliente calificó a ${nombre} con ${queja.estrellas} de 5 estrellas.\n`,
    ...resumenTexto(queja).map(([k, v]) => `${k}: ${v}`),
    queja.foto ? '\nAdjuntó una foto (la ves en el panel).' : '',
    `\nVer la queja: ${config.baseUrl}/panel/quejas/${queja.id}`,
  ];
  return enviar({
    to: negocio.correo,
    replyTo: queja.datos.correo || undefined,
    subject: asunto,
    text: lineas.join('\n'),
  });
}

module.exports = { enviar, enviarAlertaQueja, bandejaLocal, smtpListo, usarResend };
