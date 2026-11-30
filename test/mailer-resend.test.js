// El envío por la API de Resend (se usa en Railway, donde el SMTP está bloqueado)
const test = require('node:test');
const assert = require('node:assert');

Object.assign(process.env, {
  RESEND_API_KEY: 're_prueba', RESEND_FROM: 'ReviewMe <onboarding@resend.dev>',
  SMTP_HOST: 'smtp.gmail.com', SMTP_USER: 'x@gmail.com', SMTP_PASS: 'no-se-usa', BASE_URL: 'https://ejemplo.up.railway.app',
});

const llamadas = [];
let respuesta = { ok: true, status: 200, json: async () => ({ id: 'abc' }) };
global.fetch = async (url, opciones) => { llamadas.push({ url, opciones }); return respuesta; };

const mailer = require('../mailer');

test('con RESEND_API_KEY se envía por la API de Resend y no por SMTP', async () => {
  assert.strictEqual(mailer.usarResend, true);
  assert.ok(mailer.smtpListo);
  const negocio = { nombre: 'Elotes Charly', correo: 'dueno@ejemplo.com' };
  const queja = { id: 7, estrellas: 2, urgente: false, foto: null, tipo: 'sencilla', datos: { opinion: 'Tardaron', correo: 'cliente@ejemplo.com' } };
  assert.strictEqual(await mailer.enviarAlertaQueja(negocio, queja), true);
  const { url, opciones } = llamadas.at(-1);
  assert.strictEqual(url, 'https://api.resend.com/emails');
  assert.strictEqual(opciones.headers.Authorization, 'Bearer re_prueba');
  const cuerpo = JSON.parse(opciones.body);
  assert.deepStrictEqual(cuerpo.to, ['dueno@ejemplo.com']);
  assert.strictEqual(cuerpo.from, 'ReviewMe <onboarding@resend.dev>');
  assert.strictEqual(cuerpo.reply_to, 'cliente@ejemplo.com');
  assert.match(cuerpo.subject, /Nueva queja de 2★ · Elotes Charly/);
  assert.match(cuerpo.text, /ejemplo\.up\.railway\.app\/panel\/quejas\/7/);
});

test('si Resend rechaza el correo, el error explica por qué', async () => {
  respuesta = { ok: false, status: 403, json: async () => ({ message: 'You can only send testing emails to your own email address' }) };
  await assert.rejects(mailer.enviar({ to: 'otro@ejemplo.com', subject: 's', text: 't' }), /Resend respondió 403: You can only send testing emails/);
});

test('varios correos del negocio: un solo aviso con todos en "Para"', async () => {
  respuesta = { ok: true, status: 200, json: async () => ({ id: 'abc' }) };
  const negocio = { nombre: 'Costa Linda', correo: 'dueno@ejemplo.com, encargado@ejemplo.com' };
  const queja = { id: 8, estrellas: 1, urgente: false, foto: null, tipo: 'sencilla', datos: { opinion: 'Frío' } };
  await mailer.enviarAlertaQueja(negocio, queja);
  const cuerpo = JSON.parse(llamadas.at(-1).opciones.body);
  assert.deepStrictEqual(cuerpo.to, ['dueno@ejemplo.com', 'encargado@ejemplo.com']);
});
