// Links de negocio como subdominio: xtremechiwas.reviewme.mx
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('http');
const os = require('os');
const path = require('path');
const fs = require('fs');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reviewme-sub-'));
Object.assign(process.env, {
  DATA_DIR: tmp, DB_PATH: '', BASE_URL: 'https://panel.reviewme.mx', DOMINIO_NEGOCIOS: 'reviewme.mx',
  SUPERADMIN_EMAIL: 'admin@reviewme.mx', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', RESEND_API_KEY: '',
});

const app = require('../app');
const db = require('../db');
const { urlNegocio } = require('../lib/links');

let server, puerto, negocio;
before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  puerto = server.address().port;
  const uid = db.crearUsuario({ nombre: 'Ana', email: 'ana@ejemplo.com', passHash: 'x' });
  const id = db.crearNegocio(uid, { nombre: 'Xtreme Chiwas', correo: 'ana@ejemplo.com', google_url: 'https://g.page/r/PRUEBA/review' });
  negocio = db.negocioPorId ? db.negocioPorId(id) : db.negocioPorSlug('xtreme-chiwas');
});
after(() => { server.close(); db.cerrar(); });

// Petición con un Host distinto (como si llegara a xtreme-chiwas.reviewme.mx)
function pedir(host, ruta, { method = 'GET', body } = {}) {
  return new Promise((resolve, reject) => {
    const datos = body ? new URLSearchParams(body).toString() : null;
    const req = http.request({ port: puerto, path: ruta, method, headers: {
      host, ...(datos ? { 'content-type': 'application/x-www-form-urlencoded', 'content-length': Buffer.byteLength(datos) } : {}),
    } }, (res) => {
      let t = '';
      res.on('data', (c) => { t += c; });
      res.on('end', () => resolve({ status: res.statusCode, location: res.headers.location, texto: t }));
    });
    req.on('error', reject);
    if (datos) req.write(datos);
    req.end();
  });
}

test('el link y el QR del negocio usan el subdominio', () => {
  assert.strictEqual(urlNegocio(negocio), 'https://xtreme-chiwas.reviewme.mx');
});

test('el subdominio muestra la página de estrellas del negocio', async () => {
  const r = await pedir('xtreme-chiwas.reviewme.mx', '/');
  assert.strictEqual(r.status, 200);
  assert.match(r.texto, /¿Cómo fue tu experiencia\?/);
  assert.match(r.texto, /Xtreme Chiwas/);
});

test('desde el subdominio, 5 estrellas mandan a Google y 2 al formulario', async () => {
  let r = await pedir('xtreme-chiwas.reviewme.mx', '/r/xtreme-chiwas', { method: 'POST', body: { estrellas: '5' } });
  assert.strictEqual(r.status, 303);
  assert.strictEqual(r.location, 'https://g.page/r/PRUEBA/review');
  r = await pedir('xtreme-chiwas.reviewme.mx', '/r/xtreme-chiwas', { method: 'POST', body: { estrellas: '2' } });
  assert.strictEqual(r.status, 303);
  assert.match(r.location, /^\/r\/xtreme-chiwas\/opinion\?c=/);
  r = await pedir('xtreme-chiwas.reviewme.mx', r.location);
  assert.strictEqual(r.status, 200);
});

test('un subdominio que no existe da 404 y el panel desde un subdominio se manda a BASE_URL', async () => {
  assert.strictEqual((await pedir('no-existe.reviewme.mx', '/')).status, 404);
  const r = await pedir('xtreme-chiwas.reviewme.mx', '/panel?x=1');
  assert.strictEqual(r.status, 302);
  assert.strictEqual(r.location, 'https://panel.reviewme.mx/panel?x=1');
});

test('los subdominios reservados no se tratan como negocio y no se pueden usar de nombre', async () => {
  const r = await pedir('panel.reviewme.mx', '/entrar');
  assert.strictEqual(r.status, 200);
  const uid = db.crearUsuario({ nombre: 'Beto', email: 'beto@ejemplo.com', passHash: 'x' });
  db.crearNegocio(uid, { nombre: 'Panel', correo: 'beto@ejemplo.com', google_url: 'https://g.page/r/X/review' });
  assert.strictEqual(db.negocioPorSlug('panel'), null);
  assert.ok(db.negocioPorSlug('panel-2'));
});
