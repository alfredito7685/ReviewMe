// Pruebas automáticas: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const fs = require('fs');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reviewme-'));
Object.assign(process.env, {
  DATA_DIR: tmp, DB_PATH: '', BASE_URL: 'http://localhost', SUPERADMIN_EMAIL: 'admin@reviewme.mx',
  REGISTRO_ABIERTO: 'false', PLAN_PROFESIONAL_NEGOCIOS: '3', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', RESEND_API_KEY: '',
});

const app = require('../app');
const db = require('../db');
const { bandejaLocal } = require('../mailer');
let server, base;

before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${server.address().port}`;
});
after(() => { server.close(); db.cerrar(); fs.rmSync(tmp, { recursive: true, force: true }); });

// ---- Ayudantes ----
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
function cliente() {
  let cookie = '';
  const c = async (ruta, opts = {}) => {
    const res = await fetch(base + ruta, { redirect: 'manual', ...opts, headers: { ...(opts.headers || {}), ...(cookie ? { cookie } : {}) } });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return res;
  };
  c.form = (ruta, campos) => c(ruta, { method: 'POST', body: new URLSearchParams(campos) });
  c.multipart = (ruta, campos, archivos = {}) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(campos)) (Array.isArray(v) ? v : [v]).forEach((x) => fd.append(k, x));
    for (const [k, [buf, nombre, tipo]] of Object.entries(archivos)) fd.append(k, new Blob([buf], { type: tipo }), nombre);
    return c(ruta, { method: 'POST', body: fd });
  };
  c.csrf = async (ruta = '/panel/cuenta') => (await (await c(ruta)).text()).match(/name="_csrf" value="([a-f0-9]+)"/)[1];
  return c;
}
const admin = cliente();
const dueno = cliente();
const otro = cliente();
let negocioSencillo, negocioResto;

function nuevaCalificacion(slug, estrellas) {
  return fetch(`${base}/r/${slug}`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ estrellas: String(estrellas) }) });
}

const RESTO_OK = {
  fecha: '2026-11-20', turno: 'Comida', pedido: 'A domicilio', canal: 'App de reparto', sucursal: 'Sucursal Centro',
  fallo: ['Temperatura', 'Tiempo de espera'], area0: '2', area1: '3', area2: '1', area3: '4', area4: '3',
  platillo: 'Enchiladas suizas', comida: 'Llegó fría', espera: '30 a 45 min', sintio: 'No',
  que_paso: 'Llegó fría y tarde', solucion: 'Un cupón para tu próxima visita', volveria: 'Tal vez',
  nombre: 'Ana López', correo: 'ana@ejemplo.com', whatsapp: '614 123 4567', medio: 'WhatsApp', acepta: 'si',
};

// ---- Cuentas ----
test('la primera cuenta se puede registrar y es superadmin', async () => {
  const r = await admin.form('/registro', { nombre: 'Alfredo', email: 'admin@reviewme.mx', password: 'superclave1' });
  assert.strictEqual(r.status, 303);
  const html = await (await admin('/panel')).text();
  assert.match(html, /href="\/admin"/);
  assert.match(html, /Plan Agencias/);
});

test('con el registro cerrado, ya no se pueden crear cuentas desde /registro', async () => {
  const r = await otro.form('/registro', { nombre: 'X', email: 'x@ejemplo.com', password: '12345678' });
  assert.strictEqual(r.headers.get('location'), '/entrar');
});

test('el superadmin crea cuentas de clientes con plan', async () => {
  const csrf = await admin.csrf('/admin');
  let r = await admin.form('/admin/usuarios', { _csrf: csrf, nombre: 'Taquería', email: 'dueno@ejemplo.com', password: 'temporal123', plan: 'basico' });
  assert.match(await r.text(), /Cuenta creada/);
  r = await admin.form('/admin/usuarios', { _csrf: csrf, nombre: 'Otro', email: 'otro@ejemplo.com', password: 'temporal123', plan: 'profesional' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual((await admin.form('/admin/usuarios', { _csrf: 'malo', nombre: 'Y', email: 'y@e.com', password: '12345678' })).status, 403);
});

test('un cliente no puede entrar a /admin y el login rechaza contraseñas malas', async () => {
  assert.strictEqual((await dueno.form('/entrar', { email: 'dueno@ejemplo.com', password: 'mala' })).status, 401);
  assert.strictEqual((await dueno.form('/entrar', { email: 'dueno@ejemplo.com', password: 'temporal123' })).status, 303);
  assert.strictEqual((await dueno('/admin')).status, 404);
  assert.strictEqual((await cliente()('/panel')).headers.get('location'), '/entrar');
});

// ---- Crear negocio ----
test('crear negocio pide URL de Google válida', async () => {
  const csrf = await dueno.csrf();
  const r = await dueno.multipart('/panel/negocios', { _csrf: csrf, nombre: 'Elotes Charly', correo: 'charly@ejemplo.com', google_url: 'https://evil.com/x' });
  assert.strictEqual(r.status, 400);
  assert.match(await r.text(), /URL de tu perfil de Google/);
});

test('crear negocio con logo y colores da su link', async () => {
  const csrf = await dueno.csrf();
  const r = await dueno.multipart('/panel/negocios', {
    _csrf: csrf, nombre: 'Elotes Charly', correo: 'charly@ejemplo.com', google_url: 'https://g.page/r/PRUEBA/review',
    color_principal: '#112233', color_secundario: '#ff5500', tipo_encuesta: 'sencilla',
  }, { logo: [PNG, 'logo.png', 'image/png'] });
  assert.strictEqual(r.status, 303);
  const html = await (await dueno(r.headers.get('location'))).text();
  assert.match(html, /Tu negocio ya está creado/);
  assert.match(html, /http:\/\/localhost\/r\/elotes-charly/);
  assert.match(html, /data:image\/png;base64/);
  negocioSencillo = db.negocioPorSlug('elotes-charly');
  assert.ok(negocioSencillo.logo);
  assert.strictEqual(negocioSencillo.color_principal, '#112233');
  const logo = await fetch(`${base}/uploads/${negocioSencillo.logo}`);
  assert.strictEqual(logo.status, 200);
  assert.match(logo.headers.get('content-security-policy'), /sandbox/);
});

test('el plan Básico solo deja 1 negocio', async () => {
  const csrf = await dueno.csrf();
  const r = await dueno.multipart('/panel/negocios', { _csrf: csrf, nombre: 'Segundo', correo: 'a@ejemplo.com', google_url: 'https://g.page/r/X/review' });
  assert.strictEqual(r.status, 403);
  assert.strictEqual((await dueno('/panel/negocios/nuevo')).headers.get('location'), '/panel');
});

test('el plan Profesional deja crear un negocio de restaurante con sucursales', async () => {
  await otro.form('/entrar', { email: 'otro@ejemplo.com', password: 'temporal123' });
  const csrf = await otro.csrf();
  const r = await otro.multipart('/panel/negocios', {
    _csrf: csrf, nombre: 'Restaurante Prueba', correo: 'resto@ejemplo.com', google_url: 'https://search.google.com/local/writereview?placeid=ABC',
    tipo_encuesta: 'restaurante', sucursales: 'Sucursal Centro\nSucursal Norte',
  });
  assert.strictEqual(r.status, 303);
  negocioResto = db.negocioPorSlug('restaurante-prueba');
  assert.deepStrictEqual(negocioResto.sucursales, ['Sucursal Centro', 'Sucursal Norte']);
});

test('nadie ve los negocios de otro', async () => {
  assert.strictEqual((await otro(`/panel/negocios/${negocioSencillo.id}`)).status, 404);
});

// ---- Embudo público ----
test('la página de estrellas muestra la marca del negocio', async () => {
  const html = await (await fetch(`${base}/r/elotes-charly`)).text();
  assert.match(html, /¿Cómo fue tu experiencia\?/);
  assert.match(html, /--p:#112233;--s:#ff5500/);
  assert.match(html, new RegExp(`/uploads/${negocioSencillo.logo}`));
  assert.match(html, /Con la tecnología de <b>ReviewMe by StarTap<\/b>/);
  assert.strictEqual((await fetch(`${base}/r/no-existe`)).status, 404);
});

test('4 y 5 estrellas van directo a Google, sin encuesta', async () => {
  for (const e of [4, 5]) {
    const r = await nuevaCalificacion('elotes-charly', e);
    assert.strictEqual(r.status, 303);
    assert.strictEqual(r.headers.get('location'), 'https://g.page/r/PRUEBA/review');
  }
});

test('1 a 3 estrellas van al formulario de queja, no a Google', async () => {
  for (const e of [1, 2, 3]) {
    const r = await nuevaCalificacion('elotes-charly', e);
    assert.match(r.headers.get('location'), /^\/r\/elotes-charly\/opinion\?c=[a-f0-9]{32}$/);
  }
  assert.strictEqual((await nuevaCalificacion('elotes-charly', 9)).status, 400);
});

test('el formulario sencillo guarda la queja y le avisa al dueño por correo', async () => {
  const loc = (await nuevaCalificacion('elotes-charly', 2)).headers.get('location');
  const token = loc.split('c=')[1];
  const html = await (await fetch(base + loc)).text();
  assert.match(html, /Comparte tu opinión/);
  const enviar = (campos) => { const fd = new FormData(); Object.entries(campos).forEach(([k, v]) => fd.append(k, v));
    return fetch(`${base}/r/elotes-charly/opinion`, { method: 'POST', body: fd, redirect: 'manual' }); };

  let r = await enviar({ c: token, opinion: '', correo: 'malo' });
  assert.strictEqual(r.status, 400);
  assert.match(await r.text(), /Escribe un correo válido/);

  const antes = bandejaLocal.length;
  r = await enviar({ c: token, opinion: 'Tardaron <b>mucho</b>', correo: 'cliente@ejemplo.com', telefono: '6141234567' });
  assert.strictEqual(r.headers.get('location'), '/r/elotes-charly/gracias');
  assert.strictEqual(bandejaLocal.length, antes + 1);
  const correo = bandejaLocal.at(-1);
  assert.strictEqual(correo.to, 'charly@ejemplo.com');
  assert.strictEqual(correo.replyTo, 'cliente@ejemplo.com');
  assert.match(correo.subject, /Nueva queja de 2★/);
  assert.match(correo.text, /Tardaron <b>mucho<\/b>/);

  // el mismo link no sirve dos veces
  r = await enviar({ c: token, opinion: 'otra', correo: 'cliente@ejemplo.com' });
  assert.strictEqual(r.headers.get('location'), '/r/elotes-charly/gracias');
  assert.strictEqual(bandejaLocal.length, antes + 1);
  // sin calificación previa no se puede mandar queja
  r = await enviar({ c: 'inventado', opinion: 'x', correo: 'a@b.com' });
  assert.strictEqual(r.headers.get('location'), '/r/elotes-charly');
});

test('la encuesta de restaurante tiene los 4 pasos', async () => {
  const loc = (await nuevaCalificacion('restaurante-prueba', 1)).headers.get('location');
  const html = await (await fetch(base + loc)).text();
  for (const t of ['PASO 1 DE 4', 'Cuéntanos de tu visita', '¿Qué no salió bien?', 'Danos los detalles', '¿Cómo lo podemos resolver?',
    'Sucursal Centro', 'Ambiente (ruido, música, clima)', 'Precio-calidad', 'Tenía un objeto extraño', 'Más de 45 min',
    'Un cupón para tu próxima visita', 'aviso de privacidad', 'name="foto"']) assert.ok(html.includes(t), t);
});

test('la encuesta de restaurante valida y regresa al paso con error', async () => {
  const token = (await nuevaCalificacion('restaurante-prueba', 2)).headers.get('location').split('c=')[1];
  const fd = new FormData();
  Object.entries({ ...RESTO_OK, c: token, fallo: '', area2: '' }).forEach(([k, v]) => fd.append(k, v));
  const r = await fetch(`${base}/r/restaurante-prueba/opinion`, { method: 'POST', body: fd, redirect: 'manual' });
  assert.strictEqual(r.status, 400);
  const html = await r.text();
  assert.match(html, /Elige al menos una cosa que falló/);
  assert.match(html, /Califica: Tiempo de espera/);
  assert.match(html, /data-paso-inicial="2"/);
  assert.match(html, /value="Enchiladas suizas"/); // conserva lo que ya escribió
});

test('si alguien se sintió mal, la queja es URGENTE y guarda la foto en privado', async () => {
  const token = (await nuevaCalificacion('restaurante-prueba', 1)).headers.get('location').split('c=')[1];
  const fd = new FormData();
  const datos = { ...RESTO_OK, c: token, sintio: 'Sí', sintomas: 'Dolor de estómago', hora_comida: '2:30 pm', consentimiento_salud: 'si' };
  for (const [k, v] of Object.entries(datos)) (Array.isArray(v) ? v : [v]).forEach((x) => fd.append(k, x));
  fd.append('foto', new Blob([PNG], { type: 'image/png' }), 'plato.png');
  const antes = bandejaLocal.length;
  const r = await fetch(`${base}/r/restaurante-prueba/opinion`, { method: 'POST', body: fd, redirect: 'manual' });
  assert.strictEqual(r.headers.get('location'), '/r/restaurante-prueba/gracias');
  const correo = bandejaLocal.at(-1);
  assert.strictEqual(bandejaLocal.length, antes + 1);
  assert.match(correo.subject, /^URGENTE/);
  assert.match(correo.text, /Dolor de estómago/);
  assert.match(correo.text, /Temperatura, Tiempo de espera/);
  assert.match(correo.text, /App de reparto/);

  const q = db.listarQuejas(negocioResto.id)[0];
  assert.strictEqual(q.urgente, 1);
  assert.ok(q.foto);
  assert.ok(fs.existsSync(path.join(tmp, 'privado', q.foto)));
  assert.strictEqual((await fetch(`${base}/uploads/${q.foto}`)).status, 404); // no es pública
  assert.strictEqual((await otro(`/panel/quejas/${q.id}/foto`)).headers.get('content-type'), 'image/png');
  assert.strictEqual((await dueno(`/panel/quejas/${q.id}/foto`)).status, 404);
});

test('sin el permiso de datos de salud no se acepta el «Sí»', async () => {
  const token = (await nuevaCalificacion('restaurante-prueba', 1)).headers.get('location').split('c=')[1];
  const fd = new FormData();
  for (const [k, v] of Object.entries({ ...RESTO_OK, c: token, sintio: 'Sí', sintomas: 'x', hora_comida: '1pm' })) (Array.isArray(v) ? v : [v]).forEach((x) => fd.append(k, x));
  const r = await fetch(`${base}/r/restaurante-prueba/opinion`, { method: 'POST', body: fd, redirect: 'manual' });
  assert.strictEqual(r.status, 400);
  assert.match(await r.text(), /permiso para usar la información de salud/);
});

// ---- Panel ----
test('el panel muestra estadísticas y la bandeja con HTML escapado', async () => {
  const html = await (await dueno(`/panel/negocios/${negocioSencillo.id}`)).text();
  assert.match(html, /<b>6<\/b><span>Calificaciones/);
  assert.match(html, /<b>2<\/b><span>Enviados a Google/);
  assert.match(html, /<b>1<\/b><span>Quejas pendientes/);
  assert.ok(!html.includes('<b>mucho</b>'));
  assert.match(html, /&lt;b&gt;mucho/);
});

test('el dueño marca una queja como atendida', async () => {
  const q = db.listarQuejas(negocioSencillo.id)[0];
  const html = await (await dueno(`/panel/quejas/${q.id}`)).text();
  assert.match(html, /cliente@ejemplo\.com/);
  assert.match(html, /wa\.me\/526141234567/);
  const csrf = html.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
  assert.strictEqual((await dueno.form(`/panel/quejas/${q.id}/estado`, { _csrf: csrf, estado: 'atendida' })).status, 303);
  assert.strictEqual(db.quejaPorId(q.id).estado, 'atendida');
  assert.strictEqual((await otro.form(`/panel/quejas/${q.id}/estado`, { _csrf: csrf, estado: 'pendiente' })).status, 403);
});

test('QR en PNG y CSV de quejas', async () => {
  const qr = await dueno(`/panel/negocios/${negocioSencillo.id}/qr.png`);
  assert.strictEqual(qr.headers.get('content-type'), 'image/png');
  const csv = await (await otro(`/panel/negocios/${negocioResto.id}/quejas.csv`)).text();
  assert.match(csv, /Dolor de estómago/);
  assert.match(csv, /fecha_utc,estrellas/);
});

test('editar negocio cambia el formulario y el logo', async () => {
  const csrf = await dueno.csrf(`/panel/negocios/${negocioSencillo.id}/editar`);
  const viejo = negocioSencillo.logo;
  const r = await dueno.multipart(`/panel/negocios/${negocioSencillo.id}`, {
    _csrf: csrf, nombre: 'Elotes Charly', correo: 'charly@ejemplo.com', google_url: 'https://g.page/r/PRUEBA/review', tipo_encuesta: 'restaurante',
  }, { logo: [PNG, 'nuevo.png', 'image/png'] });
  assert.strictEqual(r.status, 303);
  const n = db.negocioPorId(negocioSencillo.id);
  assert.strictEqual(n.tipo_encuesta, 'restaurante');
  assert.notStrictEqual(n.logo, viejo);
  await new Promise((ok) => setTimeout(ok, 50));
  assert.ok(!fs.existsSync(path.join(tmp, 'uploads', viejo)));
});

test('cambiar contraseña cierra la sesión', async () => {
  const csrf = await dueno.csrf();
  assert.strictEqual((await dueno.form('/panel/cuenta', { _csrf: csrf, actual: 'temporal123', nueva: 'nuevaclave99' })).status, 303);
  assert.strictEqual((await dueno('/panel')).headers.get('location'), '/entrar');
  assert.strictEqual((await dueno.form('/entrar', { email: 'dueno@ejemplo.com', password: 'nuevaclave99' })).status, 303);
});

test('aviso de privacidad y salud', async () => {
  assert.match(await (await fetch(`${base}/privacidad`)).text(), /derechos ARCO/);
  assert.strictEqual(await (await fetch(`${base}/salud`)).text(), 'ok');
});

test('sin SMTP el panel avisa, la queja dice «no enviado» y el correo de prueba explica por qué', async () => {
  const html = await (await otro(`/panel/negocios/${negocioResto.id}`)).text();
  assert.match(html, /Los correos de quejas no se están enviando/);
  const q = db.listarQuejas(negocioResto.id)[0];
  assert.match(await (await otro(`/panel/quejas/${q.id}`)).text(), /no enviado.*SMTP/s);
  const csrf = html.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
  const r = await otro.form(`/panel/negocios/${negocioResto.id}/probar-correo`, { _csrf: csrf });
  assert.match(await r.text(), /falta configurar el correo/);
});
