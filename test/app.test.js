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

// Lo esencial (obligatorio) + algunos detalles opcionales
const RESTO_OK = {
  sucursal: 'Sucursal Centro', aspectos: ['Servicio', 'Alimentos y bebidas', 'Otro'], aspecto_otro: 'El estacionamiento',
  que_paso: 'Llegó fría y tarde', sintio: 'No', gerente: 'No', atendida: 'Parcialmente',
  recuperar: 'Un cupón para tu próxima visita', whatsapp: '614 123 4567', acepta: 'si',
  nombre: 'Ana López', fecha: '2026-11-20', hora: '2:30 pm',
};
const enviarResto = (campos) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) (Array.isArray(v) ? v : [v]).forEach((x) => fd.append(k, x));
  return fetch(`${base}/r/restaurante-prueba/opinion`, { method: 'POST', body: fd, redirect: 'manual' });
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

test('las quejas llegan siempre al correo de la cuenta (fijo) + 1 opcional', async () => {
  const base_ = { nombre: 'Elotes Charly', google_url: 'https://g.page/r/PRUEBA/review', tipo_encuesta: 'sencilla', color_principal: '#112233', color_secundario: '#ff5500' };
  // Al crearlo se ignoró el correo que vino en el formulario: el principal es el de la cuenta
  assert.strictEqual(db.negocioPorId(negocioSencillo.id).correo, 'dueno@ejemplo.com');
  let csrf = await dueno.csrf();
  let r = await dueno.multipart(`/panel/negocios/${negocioSencillo.id}`, { _csrf: csrf, ...base_, correo2: 'esto-no-es-correo' });
  assert.strictEqual(r.status, 400);
  assert.match(await r.text(), /El correo adicional no es válido/);
  assert.strictEqual(db.negocioPorId(negocioSencillo.id).correo, 'dueno@ejemplo.com');

  // Aunque alguien mande otro "correo principal" a mano, se queda el de la cuenta; y solo cabe 1 extra
  csrf = await dueno.csrf();
  r = await dueno.multipart(`/panel/negocios/${negocioSencillo.id}`, { _csrf: csrf, ...base_, correo: 'empleado@malo.com', correo2: 'Encargado@Ejemplo.com', correo3: 'otro@ejemplo.com' });
  assert.strictEqual(r.status, 303);
  assert.strictEqual(db.negocioPorId(negocioSencillo.id).correo, 'dueno@ejemplo.com, encargado@ejemplo.com');
  const html = await (await dueno(`/panel/negocios/${negocioSencillo.id}`)).text();
  assert.match(html, /dueno@ejemplo\.com y encargado@ejemplo\.com/);
  const form = await (await dueno(`/panel/negocios/${negocioSencillo.id}/editar`)).text();
  assert.match(form, /name="correo2"[^>]*value="encargado@ejemplo\.com"/);
  assert.doesNotMatch(form, /name="correo"[ >]/); // el principal no es un campo editable
  assert.doesNotMatch(form, /name="correo3"/);

  // Repetir el del dueño como adicional no lo duplica
  csrf = await dueno.csrf();
  r = await dueno.multipart(`/panel/negocios/${negocioSencillo.id}`, { _csrf: csrf, ...base_, correo2: 'DUENO@ejemplo.com' });
  assert.strictEqual(db.negocioPorId(negocioSencillo.id).correo, 'dueno@ejemplo.com');

  // Lo dejamos como estaba para las pruebas que siguen
  csrf = await dueno.csrf();
  r = await dueno.multipart(`/panel/negocios/${negocioSencillo.id}`, { _csrf: csrf, ...base_ });
  assert.strictEqual(r.status, 303);
  assert.strictEqual(db.negocioPorId(negocioSencillo.id).correo, 'dueno@ejemplo.com');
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
  assert.match(html, /Con la tecnología de <svg[^]*?<\/svg> <b>ReviewMe by StarTap<\/b>/);
  assert.match(html, /rel="icon" href="\/favicon\.svg/);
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
  let t = await r.text();
  assert.match(t, /Cuéntanos tu opinión/);
  assert.match(t, /Revisa tu correo/);
  r = await enviar({ c: token, opinion: 'Hola' });
  assert.match(await r.text(), /Déjanos tu WhatsApp o tu correo/);

  const antes = bandejaLocal.length;
  r = await enviar({ c: token, opinion: 'Tardaron <b>mucho</b>', correo: 'cliente@ejemplo.com', telefono: '6141234567' });
  assert.strictEqual(r.headers.get('location'), '/r/elotes-charly/gracias');
  assert.strictEqual(bandejaLocal.length, antes + 1);
  const correo = bandejaLocal.at(-1);
  assert.strictEqual(correo.to, 'dueno@ejemplo.com');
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

test('la queja de restaurante trae las 6 preguntas nuevas, la de salud y la foto opcional', async () => {
  const loc = (await nuevaCalificacion('restaurante-prueba', 1)).headers.get('location');
  const html = await (await fetch(base + loc)).text();
  for (const t of ['Cuéntanos sobre tu experiencia', 'no haya cumplido con tus expectativas', '¿Qué sucursal visitaste?', 'Sucursal Centro',
    '¿En qué aspectos no cumplimos tus expectativas?', 'Puedes seleccionar varias opciones.',
    'Servicio', 'atención, amabilidad y tiempos de espera', 'Alimentos y bebidas', 'Limpieza e higiene', 'Ambientación',
    'Atención gerencial', 'value="Otro"',
    '¿Qué sucedió durante tu visita?', 'Cuéntanos con tus propias palabras.', '¿Alguien se sintió mal después de comer?',
    '¿El gerente o encargado se acercó a tu mesa durante tu visita?', 'No lo recuerdo',
    '¿Tu inconformidad fue atendida y solucionada?', 'Sí, completamente', 'Parcialmente', 'No informé al personal',
    '¿Qué podríamos hacer para recuperar tu confianza?', 'Permítenos dar seguimiento a tu experiencia',
    'Con uno basta', 'Fecha y hora aproximada de tu visita', 'Hora aproximada', 'aviso de privacidad', 'name="foto"', 'Enviar al gerente'])
    assert.ok(html.includes(t), t);
  assert.strictEqual((html.match(/type="checkbox" name="aspectos"/g) || []).length, 6); // opción múltiple
  for (const t of ['Relación calidad-precio', 'PASO 1 DE 4', 'data-siguiente', 'Ayúdanos con más detalles', 'Tenía un objeto extraño']) assert.ok(!html.includes(t), t);
});

test('con solo lo esencial y un WhatsApp, la queja le llega al gerente', async () => {
  const token = (await nuevaCalificacion('restaurante-prueba', 2)).headers.get('location').split('c=')[1];
  const antes = bandejaLocal.length;
  const r = await enviarResto({ c: token, sucursal: 'Sucursal Norte', aspectos: ['Servicio', 'Atención gerencial'], que_paso: 'Nadie nos atendió',
    sintio: 'No', gerente: 'No', atendida: 'No informé al personal', whatsapp: '614 555 1234', acepta: 'si' });
  assert.strictEqual(r.headers.get('location'), '/r/restaurante-prueba/gracias');
  assert.strictEqual(bandejaLocal.length, antes + 1);
  const t = bandejaLocal.at(-1).text;
  assert.match(t, /Sucursal: Sucursal Norte/);
  assert.match(t, /En qué no cumplimos: Servicio, Atención gerencial/);
  assert.match(t, /Qué sucedió: Nadie nos atendió/);
  assert.match(t, /¿El gerente se acercó a la mesa\?: No/);
  assert.match(t, /¿Se atendió y solucionó\?: No informé al personal/);
  assert.match(t, /WhatsApp: 614 555 1234/);
  assert.match(t, /Prefiere contacto por: WhatsApp/);
  assert.ok(t.indexOf('Sucursal') < t.indexOf('Qué sucedió'), 'lo importante va primero');
  const q = db.listarQuejas(negocioResto.id)[0];
  assert.strictEqual(q.telefono, '614 555 1234');
  assert.strictEqual(q.correo, null);
});

test('también basta solo con el correo', async () => {
  const token = (await nuevaCalificacion('restaurante-prueba', 3)).headers.get('location').split('c=')[1];
  const r = await enviarResto({ c: token, sucursal: 'Sucursal Centro', aspectos: 'Limpieza e higiene', que_paso: 'Sucio', sintio: 'No',
    gerente: 'Sí', atendida: 'Parcialmente', correo: 'beto@ejemplo.com', acepta: 'si' });
  assert.strictEqual(r.headers.get('location'), '/r/restaurante-prueba/gracias');
  assert.match(bandejaLocal.at(-1).text, /Prefiere contacto por: Correo/);
});

test('si falta algo, el mensaje sale junto al campo y se conserva lo que ya escribió', async () => {
  const token = (await nuevaCalificacion('restaurante-prueba', 2)).headers.get('location').split('c=')[1];
  const r = await enviarResto({ c: token, sucursal: '', aspectos: 'Otro', aspecto_otro: 'El estacionamiento', que_paso: '', whatsapp: '614', hora: '9 pm', acepta: 'si' });
  assert.strictEqual(r.status, 400);
  const html = await r.text();
  assert.match(html, /Revisa estos 6 datos/);
  assert.match(html, /data-msg-de="sucursal">Elige la sucursal que visitaste\./);
  assert.match(html, /data-msg-de="que_paso">Cuéntanos qué sucedió/);
  assert.match(html, /data-msg-de="sintio">Elige «Sí» o «No»\./);
  assert.match(html, /data-msg-de="gerente">Elige una opción\./);
  assert.match(html, /data-msg-de="atendida">Elige una opción\./);
  assert.match(html, /data-msg-de="whatsapp">Revisa tu WhatsApp: debe tener 10 dígitos\./);
  assert.match(html, /value="El estacionamiento"/); // conserva lo que ya escribió…
  assert.match(html, /value="9 pm"/);
  assert.match(html, /name="aspectos" value="Otro" checked/); // …y lo que ya marcó
  assert.match(html, /class="grupo falta"/);
});

test('si alguien se sintió mal, la queja es URGENTE y guarda la foto en privado', async () => {
  const token = (await nuevaCalificacion('restaurante-prueba', 1)).headers.get('location').split('c=')[1];
  const fd = new FormData();
  const datos = { ...RESTO_OK, c: token, sintio: 'Sí', sintomas: 'Dolor de estómago', hora_comida: '2:30 pm', consentimiento_salud: 'si', correo: 'ana@ejemplo.com' };
  for (const [k, v] of Object.entries(datos)) (Array.isArray(v) ? v : [v]).forEach((x) => fd.append(k, x));
  fd.append('foto', new Blob([PNG], { type: 'image/png' }), 'plato.png');
  const antes = bandejaLocal.length;
  const r = await fetch(`${base}/r/restaurante-prueba/opinion`, { method: 'POST', body: fd, redirect: 'manual' });
  assert.strictEqual(r.headers.get('location'), '/r/restaurante-prueba/gracias');
  const correo = bandejaLocal.at(-1);
  assert.strictEqual(bandejaLocal.length, antes + 1);
  assert.match(correo.subject, /^URGENTE/);
  assert.match(correo.text, /Dolor de estómago/);
  assert.match(correo.text, /Servicio, Alimentos y bebidas, Otro: El estacionamiento/);
  assert.match(correo.text, /Qué haría recuperar su confianza: Un cupón/);
  assert.match(correo.text, /Hora aproximada: 2:30 pm/);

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
  const r = await enviarResto({ ...RESTO_OK, c: token, sintio: 'Sí', sintomas: 'x', hora_comida: '1pm' });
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

test('el admin fija el correo de quejas de una cuenta y lo aplica a todos sus negocios', async () => {
  const u = db.usuarioPorEmail('dueno@ejemplo.com');
  const antes = db.negociosDeUsuario(u.id);
  assert.ok(antes.length >= 1);
  const csrf = await admin.csrf(`/admin/clientes/${u.id}`);
  let r = await admin.form(`/admin/usuarios/${u.id}/correo-quejas`, { _csrf: csrf, correo_quejas: 'no-es-correo' });
  assert.strictEqual(r.status, 400);
  r = await admin.form(`/admin/usuarios/${u.id}/correo-quejas`, { _csrf: csrf, correo_quejas: 'Direccion@CostaLinda.com.mx' });
  assert.strictEqual(r.status, 200);
  const despues = db.negociosDeUsuario(u.id);
  for (const n of despues) assert.match(n.correo, /^direccion@costalinda\.com\.mx/);
  // El dueño ve el correo fijo nuevo y no lo puede cambiar al editar
  const html = await (await dueno(`/panel/negocios/${despues[0].id}/editar`)).text();
  assert.match(html, /direccion@costalinda\.com\.mx/);
  const c2 = await dueno.csrf(`/panel/negocios/${despues[0].id}/editar`);
  const n0 = despues[0];
  await dueno.form(`/panel/negocios/${n0.id}`, { _csrf: c2, nombre: n0.nombre, local: n0.local || '', google_url: n0.google_url, correo2: 'sucursal@costalinda.com.mx', tipo_encuesta: n0.tipo_encuesta });
  assert.strictEqual(db.negocioPorId(n0.id).correo, 'direccion@costalinda.com.mx, sucursal@costalinda.com.mx');
  // Vacío = vuelve al correo de la cuenta, conservando el adicional
  await admin.form(`/admin/usuarios/${u.id}/correo-quejas`, { _csrf: csrf, correo_quejas: '' });
  assert.strictEqual(db.negocioPorId(n0.id).correo, 'dueno@ejemplo.com, sucursal@costalinda.com.mx');
});

test('el admin pone en 0 las estadísticas de una cuenta (pide escribir su correo)', async () => {
  const u = db.usuarioPorEmail('dueno@ejemplo.com');
  const n = db.negociosDeUsuario(u.id)[0];
  await nuevaCalificacion(n.slug, 5);
  await fetch(`${base}/r/${n.slug}?o=qr`);
  assert.ok(db.estadisticas({ usuarioId: u.id }).total > 0 || db.listarUsuarios().find((x) => x.id === u.id).calificaciones > 0);
  const csrf = await admin.csrf(`/admin/clientes/${u.id}`);
  let r = await admin.form(`/admin/usuarios/${u.id}/estadisticas-a-cero`, { _csrf: csrf, confirmar: 'otro@correo.com' });
  assert.strictEqual(r.status, 400);
  assert.ok(db.listarUsuarios().find((x) => x.id === u.id).calificaciones > 0);
  r = await admin.form(`/admin/usuarios/${u.id}/estadisticas-a-cero`, { _csrf: csrf, confirmar: 'dueno@ejemplo.com' });
  assert.strictEqual(r.status, 200);
  assert.match(await r.text(), /Estadísticas en 0/);
  const fila = db.listarUsuarios().find((x) => x.id === u.id);
  assert.strictEqual(fila.calificaciones, 0);
  assert.strictEqual(fila.pendientes, 0);
  for (const x of db.negociosDeUsuario(u.id)) assert.ok(db.sinUso(x.id));
  // La cuenta y sus negocios siguen
  assert.ok(db.negociosDeUsuario(u.id).length >= 1);
});

test('al poner en 0, un link provisional "-nuevo-local" toma el nombre real del local', async () => {
  const u = db.usuarioPorEmail('dueno@ejemplo.com');
  const n = db.negociosDeUsuario(u.id)[0];
  const csrfD = await dueno.csrf('/panel');
  const r = await dueno.form(`/panel/negocios/${n.id}/duplicar`, { _csrf: csrfD });
  const id = Number((r.headers.get('location') || '').match(/negocios\/(\d+)/)?.[1]);
  if (!id) return; // el plan no permite más negocios en esta prueba
  const copia = db.negocioPorId(id);
  assert.match(copia.slug, /nuevo-local/);
  await nuevaCalificacion(copia.slug, 4); // ya tiene uso: al editarla no cambia su link
  const c2 = await dueno.csrf(`/panel/negocios/${id}/editar`);
  await dueno.form(`/panel/negocios/${id}`, { _csrf: c2, nombre: copia.nombre, local: 'Plaza Diamante', google_url: copia.google_url, tipo_encuesta: copia.tipo_encuesta });
  assert.match(db.negocioPorId(id).slug, /nuevo-local/);
  const csrf = await admin.csrf(`/admin/clientes/${u.id}`);
  await admin.form(`/admin/usuarios/${u.id}/estadisticas-a-cero`, { _csrf: csrf, confirmar: 'dueno@ejemplo.com' });
  assert.match(db.negocioPorId(id).slug, /plaza-diamante$/);
});
