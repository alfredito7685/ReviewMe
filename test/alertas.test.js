// Reenvío de avisos de quejas: manual (una o todas) y automático
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const fs = require('fs');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reviewme-al-'));
Object.assign(process.env, {
  DATA_DIR: tmp, DB_PATH: '', BASE_URL: 'http://localhost', SUPERADMIN_EMAIL: 'admin@reviewme.mx', DOMINIO_NEGOCIOS: '',
  SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', RESEND_API_KEY: 're_prueba', RESEND_FROM: 'ReviewMe <onboarding@resend.dev>',
});

// Resend simulado: solo acepta correos al "dueño de la cuenta de Resend", como el plan gratis sin dominio
const fetchReal = global.fetch;
const enviados = [];
let permitido = 'yo@gmail.com';
global.fetch = async (url, opts) => {
  if (String(url).startsWith('https://api.resend.com')) {
    const cuerpo = JSON.parse(opts.body);
    if (cuerpo.to[0] !== permitido) {
      return { ok: false, status: 403, json: async () => ({ message: `You can only send testing emails to your own email address (${permitido}).` }) };
    }
    enviados.push(cuerpo);
    return { ok: true, status: 200, json: async () => ({ id: 'x' }) };
  }
  return fetchReal(url, opts);
};

const app = require('../app');
const db = require('../db');
const { hashPassword } = require('../lib/auth');
const alertas = require('../lib/alertas');

let server, base, cookie = '', negocioId, otroNegocioId;
const pedir = async (ruta, opts = {}) => {
  const r = await fetchReal(base + ruta, { redirect: 'manual', ...opts, headers: { ...(opts.headers || {}), ...(cookie ? { cookie } : {}) } });
  const sc = r.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
  return r;
};
const csrf = async (ruta) => (await (await pedir(ruta)).text()).match(/name="_csrf" value="([a-f0-9]+)"/)[1];
const post = async (ruta, desde) => pedir(ruta, { method: 'POST', body: new URLSearchParams({ _csrf: await csrf(desde) }) });

// Crea una queja como lo haría un cliente desde el link
async function quejaDeCliente(slug, texto) {
  const r1 = await fetchReal(`${base}/r/${slug}`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ estrellas: '2' }) });
  const loc = r1.headers.get('location');
  await fetchReal(base + loc, { method: 'POST', redirect: 'manual',
    body: new URLSearchParams({ c: new URL(loc, base).searchParams.get('c'), opinion: texto, correo: 'cliente@ejemplo.com' }) });
  await new Promise((r) => setTimeout(r, 300)); // el aviso sale en segundo plano
}

before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${server.address().port}`;
  const uid = db.crearUsuario({ nombre: 'Ana', email: 'ana@ejemplo.com', passHash: hashPassword('ana-segura-123') });
  negocioId = db.crearNegocio(uid, { nombre: 'Tacos Ana', correo: 'correo-malo@gmail.com', google_url: 'https://g.page/r/X/review' });
  const otro = db.crearUsuario({ nombre: 'Beto', email: 'beto@ejemplo.com', passHash: hashPassword('beto-seguro-123') });
  otroNegocioId = db.crearNegocio(otro, { nombre: 'Beto', correo: 'beto@ejemplo.com', google_url: 'https://g.page/r/Y/review' });
  await pedir('/entrar', { method: 'POST', body: new URLSearchParams({ email: 'ana@ejemplo.com', password: 'ana-segura-123' }) });
});
after(() => { server.close(); db.cerrar(); });

test('si el correo del negocio no funciona, el aviso queda como no enviado con el motivo', async () => {
  const slug = db.negocioPorId(negocioId).slug;
  await quejaDeCliente(slug, 'Primera queja');
  await quejaDeCliente(slug, 'Segunda queja');
  const qs = db.quejasSinAviso(negocioId);
  assert.strictEqual(qs.length, 2);
  assert.match(qs[0].alerta_error, /403/);
  assert.strictEqual(qs[0].alerta_intentos, 1);
  const t = await (await pedir(`/panel/negocios/${negocioId}`)).text();
  assert.match(t, /2 avisos de queja no se pudieron enviar/);
  assert.match(t, /Aviso no enviado/);
});

test('al cambiar el correo del negocio, "Reenviar todos" los manda al correo nuevo', async () => {
  // Simula que el dueño corrigió el correo en "Editar negocio"
  const { DatabaseSync } = require('node:sqlite');
  const raw = new DatabaseSync(path.join(tmp, 'reviewme.db'));
  raw.prepare('UPDATE negocios SET correo = ? WHERE id = ?').run('yo@gmail.com', negocioId);
  raw.close();

  const r = await post(`/panel/negocios/${negocioId}/reenviar-avisos`, `/panel/negocios/${negocioId}`);
  const t = await r.text();
  assert.match(t, /Listo: se reenviaron 2 aviso\(s\) a yo@gmail\.com/);
  assert.strictEqual(enviados.length, 2);
  assert.deepStrictEqual(enviados.map((e) => e.to[0]), ['yo@gmail.com', 'yo@gmail.com']);
  assert.match(enviados[0].text, /Primera queja/);
  assert.strictEqual(db.quejasSinAviso(negocioId).length, 0);
  assert.doesNotMatch(await (await pedir(`/panel/negocios/${negocioId}`)).text(), /no se pudieron enviar/);
});

test('reenviar el aviso de una sola queja', async () => {
  const q = db.listarQuejas(negocioId)[0];
  const r = await post(`/panel/quejas/${q.id}/reenviar`, `/panel/quejas/${q.id}`);
  assert.match(await r.text(), /Aviso reenviado a yo@gmail\.com/);
  assert.strictEqual(enviados.length, 3);
});

test('si vuelve a fallar, se explica por qué', async () => {
  permitido = 'otro@gmail.com';
  const q = db.listarQuejas(negocioId)[0];
  const t = await (await post(`/panel/quejas/${q.id}/reenviar`, `/panel/quejas/${q.id}`)).text();
  assert.match(t, /No se pudo reenviar: Resend respondió 403/);
  permitido = 'yo@gmail.com';
});

test('no se pueden reenviar avisos de negocios de otra cuenta', async () => {
  const r = await pedir(`/panel/negocios/${otroNegocioId}/reenviar-avisos`, { method: 'POST', body: new URLSearchParams({ _csrf: await csrf('/panel') }) });
  assert.strictEqual(r.status, 404);
});

test('reintento automático: manda los pendientes y respeta el máximo de intentos', async () => {
  const slug = db.negocioPorId(negocioId).slug;
  permitido = 'nadie@gmail.com';
  await quejaDeCliente(slug, 'Tercera queja');
  const id = db.quejasSinAviso(negocioId)[0].id;
  for (let i = 0; i < 6; i++) await alertas.reintentar();
  assert.strictEqual(db.quejaPorId(id).alerta_intentos, 5); // 1 al crearla + 4 reintentos; ya no se intenta más
  permitido = 'yo@gmail.com';
  await alertas.reintentar();
  assert.strictEqual(db.quejaPorId(id).alerta_enviada, 0); // agotó sus intentos automáticos...
  await alertas.reenviarVarias(db.quejasSinAviso(negocioId)); // ...pero el botón manual siempre funciona
  assert.strictEqual(db.quejaPorId(id).alerta_enviada, 1);
});
