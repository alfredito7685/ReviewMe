// Protección contra fuerza bruta en /entrar y en "Mi cuenta"
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const fs = require('fs');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reviewme-fb-'));
Object.assign(process.env, {
  DATA_DIR: tmp, DB_PATH: '', BASE_URL: 'http://localhost', SUPERADMIN_EMAIL: 'admin@reviewme.mx', DOMINIO_NEGOCIOS: '',
  SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', RESEND_API_KEY: '', FB_FALLOS_CUENTA: '5', FB_FALLOS_IP: '12',
});

const app = require('../app');
const db = require('../db');
const { hashPassword } = require('../lib/auth');

let server, base;
before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${server.address().port}`;
  db.crearUsuario({ nombre: 'Ana', email: 'ana@ejemplo.com', passHash: hashPassword('clave-correcta-1') });
  db.crearUsuario({ nombre: 'Beto', email: 'beto@ejemplo.com', passHash: hashPassword('clave-correcta-2') });
});
after(() => { server.close(); db.cerrar(); });

const entrar = (email, password, ip = '10.0.0.1') => fetch(`${base}/entrar`, {
  method: 'POST', redirect: 'manual', headers: { 'x-forwarded-for': ip },
  body: new URLSearchParams({ email, password }),
});

test('5 contraseñas malas bloquean la cuenta, aunque después pongan la correcta', async () => {
  for (let i = 0; i < 4; i++) assert.strictEqual((await entrar('ana@ejemplo.com', 'mala' + i)).status, 401);
  const quinto = await entrar('ana@ejemplo.com', 'mala5');
  assert.strictEqual(quinto.status, 429);
  assert.match(await quinto.text(), /Demasiados intentos fallidos.*15 minutos/);
  // Con la contraseña correcta, y desde otra IP, sigue bloqueada
  const r = await entrar('ana@ejemplo.com', 'clave-correcta-1', '10.0.0.2');
  assert.strictEqual(r.status, 429);
  assert.strictEqual(r.headers.get('set-cookie'), null);
});

test('el bloqueo de una cuenta no afecta a otras cuentas', async () => {
  const r = await entrar('beto@ejemplo.com', 'clave-correcta-2', '10.0.0.3');
  assert.strictEqual(r.status, 303);
  assert.match(r.headers.get('set-cookie'), /rm_sesion=/);
});

test('el bloqueo sobrevive a reinicios (está en la base) y crece en el siguiente bloqueo', () => {
  const r = db.intento('cuenta:ana@ejemplo.com');
  assert.ok(r.bloqueado_hasta > Date.now() + 14 * 60e3);
  assert.strictEqual(r.bloqueos, 1);
  // Simula que ya pasó el bloqueo y vuelve a fallar 5 veces: ahora son 30 minutos
  db.guardarIntento({ ...r, bloqueado_hasta: Date.now() - 1 });
});

test('un segundo bloqueo dura el doble', async () => {
  for (let i = 0; i < 4; i++) await entrar('ana@ejemplo.com', 'otra' + i, '10.0.0.4');
  const r = await entrar('ana@ejemplo.com', 'otra5', '10.0.0.4');
  assert.match(await r.text(), /30 minutos/);
});

test('una IP que prueba muchas cuentas distintas queda bloqueada', async () => {
  let ultimo;
  for (let i = 0; i < 12; i++) ultimo = await entrar(`nadie${i}@ejemplo.com`, 'x', '10.9.9.9');
  assert.strictEqual(ultimo.status, 429);
  // Desde esa IP ni siquiera una cuenta buena puede entrar mientras dure el bloqueo
  assert.strictEqual((await entrar('beto@ejemplo.com', 'clave-correcta-2', '10.9.9.9')).status, 429);
});

test('el mensaje es el mismo exista o no el correo (no se puede adivinar qué cuentas existen)', async () => {
  const a = await (await entrar('beto@ejemplo.com', 'mala', '10.0.0.7')).text();
  const b = await (await entrar('noexiste@ejemplo.com', 'mala', '10.0.0.8')).text();
  assert.match(a, /Correo o contraseña incorrectos/);
  assert.match(b, /Correo o contraseña incorrectos/);
});

test('entrar bien limpia los fallos de la cuenta', async () => {
  for (let i = 0; i < 3; i++) await entrar('beto@ejemplo.com', 'mala' + i, '10.0.1.1');
  assert.strictEqual((await entrar('beto@ejemplo.com', 'clave-correcta-2', '10.0.1.1')).status, 303);
  assert.strictEqual(db.intento('cuenta:beto@ejemplo.com'), undefined);
});
