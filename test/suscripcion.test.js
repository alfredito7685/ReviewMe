// Suscripciones: vencimiento, gracia, suspensión automática y reactivación al pagar
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const fs = require('fs');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reviewme-sus-'));
Object.assign(process.env, {
  DATA_DIR: tmp, DB_PATH: '', BASE_URL: 'http://localhost', SUPERADMIN_EMAIL: 'admin@reviewme.mx', DOMINIO_NEGOCIOS: '',
  SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', RESEND_API_KEY: '', DIAS_GRACIA: '3', CONTACTO_PAGOS: 'WhatsApp 614 000 0000',
});

const app = require('../app');
const db = require('../db');
const { hashPassword } = require('../lib/auth');
const s = require('../lib/suscripcion');

let server, base, cliente, slug;
const hoy = s.hoy();

function sesion() {
  let cookie = '';
  const c = async (ruta, opts = {}) => {
    const r = await fetch(base + ruta, { redirect: 'manual', ...opts, headers: { ...(opts.headers || {}), ...(cookie ? { cookie } : {}) } });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return r;
  };
  c.entrar = (email, password) => c('/entrar', { method: 'POST', body: new URLSearchParams({ email, password }) });
  c.form = (ruta, campos) => c(ruta, { method: 'POST', body: new URLSearchParams(campos) });
  return c;
}
const admin = sesion();
const dueno = sesion();

before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${server.address().port}`;
  db.crearUsuario({ nombre: 'Admin', email: 'admin@reviewme.mx', passHash: hashPassword('admin-segura-1'), plan: 'agencias' });
  cliente = db.crearUsuario({ nombre: 'Carlos', email: 'carlos@ejemplo.com', passHash: hashPassword('carlos-seguro-1'), pagadoHasta: s.sumarDias(hoy, 20) });
  const id = db.crearNegocio(cliente, { nombre: 'Tacos Carlos', correo: 'carlos@ejemplo.com', google_url: 'https://g.page/r/X/review' });
  slug = db.negocioPorId(id).slug;
  assert.strictEqual((await admin.entrar('admin@reviewme.mx', 'admin-segura-1')).status, 303);
  assert.strictEqual((await dueno.entrar('carlos@ejemplo.com', 'carlos-seguro-1')).status, 303);
});
after(() => { server.close(); db.cerrar(); });

const fijar = (dias) => db.fijarPagadoHasta(cliente, s.sumarDias(hoy, dias));
const views = require('../views/panel');
const cod = (id, accion) => s.codigoConfirmar(db.usuarioPorId(id), accion);
const csrfDe = async (c, ruta) => (await (await c(ruta)).text()).match(/name="_csrf" value="([a-f0-9]+)"/)[1];

test('sumar meses no se brinca al mes siguiente', () => {
  assert.strictEqual(s.sumarMeses('2026-01-31', 1), '2026-02-28');
  assert.strictEqual(s.sumarMeses('2028-01-31', 1), '2028-02-29');
  assert.strictEqual(s.sumarMeses('2026-12-15', 1), '2027-01-15');
});

test('estados: activa, por vencer, gracia y suspendida', () => {
  const u = (dias) => ({ email: 'x@y.com', pagado_hasta: s.sumarDias(hoy, dias) });
  assert.strictEqual(s.estado(u(10)).estado, 'activa');
  assert.strictEqual(s.estado(u(3)).estado, 'por_vencer');
  assert.strictEqual(s.estado(u(0)).estado, 'por_vencer');
  assert.strictEqual(s.estado(u(-1)).estado, 'gracia');
  assert.strictEqual(s.estado(u(-3)).estado, 'gracia');
  assert.strictEqual(s.estado(u(-4)).estado, 'suspendida');
  assert.strictEqual(s.estado({ email: 'x@y.com', pagado_hasta: null }).estado, 'sin_vencimiento');
  assert.strictEqual(s.estado({ email: 'admin@reviewme.mx', pagado_hasta: s.sumarDias(hoy, -100) }).estado, 'sin_vencimiento');
});

test('al corriente: el panel y el link funcionan sin avisos', async () => {
  fijar(20);
  const panel = await dueno('/panel');
  assert.strictEqual(panel.status, 200);
  const html = await panel.text();
  assert.doesNotMatch(html, /Tu suscripción vence en|suspendid/i); // sin aviso arriba
  assert.match(html, /Tu suscripción<\/h2>/); // la tarjeta informativa sí está
  assert.strictEqual((await fetch(`${base}/r/${slug}`)).status, 200);
});

test('por vencer y en gracia: el panel avisa, pero todo sigue funcionando', async () => {
  fijar(2);
  assert.match(await (await dueno('/panel')).text(), /Tu suscripción vence en <b>2 días<\/b>/);
  fijar(-1);
  const t = await (await dueno('/panel')).text();
  assert.match(t, /Tu suscripción venció el/);
  assert.match(t, /se suspende el/);
  assert.strictEqual((await fetch(`${base}/r/${slug}`)).status, 200);
});

test('suspendida: el panel se bloquea y el link/QR muestra "no disponible" sin mencionar pagos', async () => {
  fijar(-10);
  const panel = await dueno('/panel');
  assert.strictEqual(panel.status, 402);
  const tp = await panel.text();
  assert.match(tp, /Tu cuenta está suspendida/);
  assert.match(tp, /WhatsApp 614 000 0000/);
  assert.strictEqual((await dueno('/panel/negocios/nuevo')).status, 402);

  const pub = await fetch(`${base}/r/${slug}`);
  assert.strictEqual(pub.status, 503);
  const tpub = await pub.text();
  assert.match(tpub, /No disponible por el momento/);
  assert.doesNotMatch(tpub, /pago|suscrip/i);
  // Tampoco se pueden mandar calificaciones
  const r = await fetch(`${base}/r/${slug}`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ estrellas: '5' }) });
  assert.strictEqual(r.status, 503);
});

test('el superadmin ve el estado y con "+1 mes" la cuenta se reactiva al instante', async () => {
  fijar(-10);
  const lista = await (await admin('/admin')).text();
  assert.match(lista, /Suspendida/);
  let csrf = await csrfDe(admin, `/admin/clientes/${cliente}`);
  const ficha = await (await admin(`/admin/clientes/${cliente}`)).text();
  assert.match(ficha, new RegExp(`Para registrarlo, escribe este código: <span class="codigo">${cod(cliente, 'pago')}<`));
  assert.doesNotMatch(ficha, /registrar esta vez/);
  // Sin el código correcto no se registra nada
  const antes = db.usuarioPorId(cliente).pagado_hasta;
  let r = await admin.form(`/admin/usuarios/${cliente}/pago`, { _csrf: csrf, confirmar: '0000' });
  assert.strictEqual(r.status, 400);
  assert.strictEqual(db.usuarioPorId(cliente).pagado_hasta, antes);
  csrf = await csrfDe(admin, '/admin');
  r = await admin.form(`/admin/usuarios/${cliente}/pago`, { _csrf: csrf, confirmar: cod(cliente, 'pago') });
  assert.strictEqual(r.status, 200);
  const esperado = s.sumarMeses(hoy, 1); // estaba suspendida: cuenta desde hoy
  assert.strictEqual(db.usuarioPorId(cliente).pagado_hasta, esperado);
  assert.strictEqual((await dueno('/panel')).status, 200);
  assert.strictEqual((await fetch(`${base}/r/${slug}`)).status, 200);
});

test('si paga estando al corriente, el mes se suma desde su vencimiento (no pierde días)', async () => {
  fijar(10);
  const csrf = await csrfDe(admin, '/admin');
  await admin.form(`/admin/usuarios/${cliente}/pago`, { _csrf: csrf, confirmar: cod(cliente, 'pago') });
  assert.strictEqual(db.usuarioPorId(cliente).pagado_hasta, s.sumarMeses(s.sumarDias(hoy, 10), 1));
});

test('fijar fecha a mano o dejarla sin vencimiento (con código)', async () => {
  let csrf = await csrfDe(admin, '/admin');
  const r = await admin.form(`/admin/usuarios/${cliente}/vence`, { _csrf: csrf, confirmar: '0000', pagado_hasta: '2031-01-01' });
  assert.strictEqual(r.status, 400);
  assert.notStrictEqual(db.usuarioPorId(cliente).pagado_hasta, '2031-01-01');
  csrf = await csrfDe(admin, '/admin');
  await admin.form(`/admin/usuarios/${cliente}/vence`, { _csrf: csrf, confirmar: cod(cliente, 'vence'), pagado_hasta: '2030-05-01' });
  assert.strictEqual(db.usuarioPorId(cliente).pagado_hasta, '2030-05-01');
  csrf = await csrfDe(admin, '/admin');
  await admin.form(`/admin/usuarios/${cliente}/vence`, { _csrf: csrf, confirmar: cod(cliente, 'vence'), pagado_hasta: '' });
  assert.strictEqual(db.usuarioPorId(cliente).pagado_hasta, null);
});

test('un dueño no puede registrarse pagos a sí mismo', async () => {
  fijar(-10);
  const r = await dueno.form(`/admin/usuarios/${cliente}/pago`, { _csrf: 'x' });
  assert.notStrictEqual(r.status, 200);
  assert.strictEqual(db.usuarioPorId(cliente).pagado_hasta, s.sumarDias(hoy, -10));
});

test('avisos por correo: uno cuando está por vencer y otro (al dueño y a ti) al suspenderse, sin repetir', async () => {
  const enviados = [];
  const mailer = { enviar: async (c) => { enviados.push(c); return true; } };
  fijar(3);
  await s.revisarAvisos(mailer);
  await s.revisarAvisos(mailer);
  assert.strictEqual(enviados.length, 1);
  assert.strictEqual(enviados[0].to, 'carlos@ejemplo.com');
  assert.match(enviados[0].subject, /vence el/);
  assert.match(enviados[0].text, /WhatsApp 614 000 0000/);

  fijar(-10);
  await s.revisarAvisos(mailer);
  await s.revisarAvisos(mailer);
  assert.strictEqual(enviados.length, 3);
  assert.deepStrictEqual(enviados.slice(1).map((e) => e.to), ['carlos@ejemplo.com', 'admin@reviewme.mx']);
  assert.match(enviados[1].subject, /suspendida/);
});

// ---- Panel de admin: clientes, plan anual, suspender y eliminar ----
test('el admin entra directo a Clientes y su propia cuenta no aparece en la lista', async () => {
  const otra = sesion();
  const r = await otra.entrar('admin@reviewme.mx', 'admin-segura-1');
  assert.strictEqual(r.headers.get('location'), '/admin');
  const html = await (await admin('/admin')).text();
  assert.match(html, /Carlos/);
  assert.doesNotMatch(html, /admin@reviewme\.mx<\/small>/);
  assert.match(html, /href="\/admin\/nueva"/);
  assert.doesNotMatch(html, /class="menu-item[^"]*" href="\/panel"/); // "Mis negocios" ya no va en su menú
  assert.strictEqual((await admin('/panel')).status, 200); // pero la página sigue existiendo
});

test('cuenta nueva con plan anual: vence en 1 año y cada pago suma 1 año', async () => {
  const csrf = await csrfDe(admin, '/admin/nueva');
  const r = await admin.form('/admin/usuarios', { _csrf: csrf, nombre: 'Mariscos Ana', email: 'ana@ejemplo.com', password: 'temporal123', plan: 'profesional', ciclo: 'anual' });
  assert.strictEqual(r.status, 200);
  assert.match(await r.text(), /Cuenta creada/);
  const ana = db.usuarioPorEmail('ana@ejemplo.com');
  assert.strictEqual(ana.ciclo, 'anual');
  assert.strictEqual(ana.pagado_hasta, s.sumarMeses(hoy, 12));
  // Pago (según su ciclo): +1 año desde su vencimiento
  let c = await csrfDe(admin, `/admin/clientes/${ana.id}`);
  await admin.form(`/admin/usuarios/${ana.id}/pago`, { _csrf: c, confirmar: cod(ana.id, 'pago') });
  assert.strictEqual(db.usuarioPorId(ana.id).pagado_hasta, s.sumarMeses(s.sumarMeses(hoy, 12), 12));
  // Pago suelto de 1 mes aunque sea anual
  c = await csrfDe(admin, `/admin/clientes/${ana.id}`);
  await admin.form(`/admin/usuarios/${ana.id}/pago`, { _csrf: c, confirmar: cod(ana.id, 'pago'), periodo: 'mensual' });
  assert.strictEqual(db.usuarioPorId(ana.id).pagado_hasta, s.sumarMeses(s.sumarMeses(s.sumarMeses(hoy, 12), 12), 1));
  // En anual se avisa con 15 días
  assert.strictEqual(s.estado({ email: 'x@y.com', ciclo: 'anual', pagado_hasta: s.sumarDias(hoy, 12) }).estado, 'por_vencer');
  assert.strictEqual(s.estado({ email: 'x@y.com', ciclo: 'mensual', pagado_hasta: s.sumarDias(hoy, 12) }).estado, 'activa');
  // Cambiar a mensual
  c = await csrfDe(admin, `/admin/clientes/${ana.id}`);
  await admin.form(`/admin/usuarios/${ana.id}/plan`, { _csrf: c, plan: 'profesional', ciclo: 'mensual' });
  assert.strictEqual(db.usuarioPorId(ana.id).ciclo, 'mensual');
});

test('suspender a mano saca al cliente y apaga su link; reactivar lo regresa', async () => {
  fijar(30);
  let c = await csrfDe(admin, `/admin/clientes/${cliente}`);
  await admin.form(`/admin/usuarios/${cliente}/suspender`, { _csrf: c, suspender: '1' });
  assert.strictEqual(db.usuarioPorId(cliente).suspendido, 1);
  assert.strictEqual((await fetch(`${base}/r/${slug}`)).status, 503);
  assert.notStrictEqual((await dueno('/panel')).status, 200); // su sesión se cerró
  const enviados = [];
  await s.revisarAvisos({ enviar: async (x) => { enviados.push(x); return true; } });
  assert.strictEqual(enviados.length, 0); // no le llegan avisos de "venció" por una suspensión manual
  c = await csrfDe(admin, `/admin/clientes/${cliente}`);
  await admin.form(`/admin/usuarios/${cliente}/suspender`, { _csrf: c, suspender: '0' });
  assert.strictEqual(db.usuarioPorId(cliente).suspendido, 0);
  assert.strictEqual((await fetch(`${base}/r/${slug}`)).status, 200);
  assert.strictEqual((await dueno.entrar('carlos@ejemplo.com', 'carlos-seguro-1')).status, 303);
});

test('eliminar pide escribir el correo; con el correo correcto borra todo', async () => {
  const id = db.crearUsuario({ nombre: 'Borrar', email: 'borrar@ejemplo.com', passHash: hashPassword('borrar-1234') });
  const neg = db.crearNegocio(id, { nombre: 'Se va', correo: 'b@ejemplo.com', google_url: 'https://g.page/r/Y/review' });
  let c = await csrfDe(admin, `/admin/clientes/${id}`);
  let r = await admin.form(`/admin/usuarios/${id}/eliminar`, { _csrf: c, confirmar: 'otro@ejemplo.com' });
  assert.strictEqual(r.status, 400);
  assert.ok(db.usuarioPorId(id));
  c = await csrfDe(admin, `/admin/clientes/${id}`);
  r = await admin.form(`/admin/usuarios/${id}/eliminar`, { _csrf: c, confirmar: 'BORRAR@ejemplo.com ' });
  assert.match(await r.text(), /Se eliminó la cuenta/);
  assert.strictEqual(db.usuarioPorId(id), undefined);
  assert.strictEqual(db.negocioPorId(neg), null);
  // La cuenta del admin no se puede eliminar desde aquí
  const yo = db.usuarioPorEmail('admin@reviewme.mx').id;
  c = await csrfDe(admin, '/admin');
  await admin.form(`/admin/usuarios/${yo}/eliminar`, { _csrf: c, confirmar: 'admin@reviewme.mx' });
  assert.ok(db.usuarioPorId(yo));
});

test('reiniciar suscripción: solo con el código de 4 cifras, y empieza desde hoy', async () => {
  fijar(400); // tenía de más por pruebas
  const html = await (await admin(`/admin/clientes/${cliente}`)).text();
  const codigos = [...html.matchAll(/class="codigo">(\d{4})</g)].map((m) => m[1]);
  assert.strictEqual(codigos.length, 3); // pago, fecha a mano y reiniciar: cada uno con su código
  const codigo = codigos[2];
  assert.strictEqual(codigo, s.codigoReinicio(db.usuarioPorId(cliente)));
  let c = await csrfDe(admin, `/admin/clientes/${cliente}`);
  let r = await admin.form(`/admin/usuarios/${cliente}/reiniciar`, { _csrf: c, periodo: 'mensual', confirmar: codigo === '1234' ? '4321' : '1234' });
  assert.strictEqual(r.status, 400);
  assert.strictEqual(db.usuarioPorId(cliente).pagado_hasta, s.sumarDias(hoy, 400)); // no cambió nada
  c = await csrfDe(admin, `/admin/clientes/${cliente}`);
  r = await admin.form(`/admin/usuarios/${cliente}/reiniciar`, { _csrf: c, periodo: 'mensual', confirmar: codigo });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(db.usuarioPorId(cliente).pagado_hasta, s.sumarMeses(hoy, 1));
  // El código cambia después de reiniciar (no se puede reutilizar)
  assert.notStrictEqual(s.codigoReinicio(db.usuarioPorId(cliente)), codigo);
  // Con 1 año
  c = await csrfDe(admin, `/admin/clientes/${cliente}`);
  await admin.form(`/admin/usuarios/${cliente}/reiniciar`, { _csrf: c, periodo: 'anual', confirmar: s.codigoReinicio(db.usuarioPorId(cliente)) });
  assert.strictEqual(db.usuarioPorId(cliente).pagado_hasta, s.sumarMeses(hoy, 12));
});

test('soporte: el cliente escribe (aunque esté suspendido), se guarda y el admin lo ve y lo marca', async () => {
  fijar(-10); // suspendido: el panel se bloquea pero soporte sí abre
  assert.strictEqual((await dueno('/panel')).status, 402);
  const pag = await dueno('/panel/soporte?tema=pago');
  assert.strictEqual(pag.status, 200);
  const html = await pag.text();
  assert.match(html, /value="pago" checked/);
  const csrf = html.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
  let r = await dueno.form('/panel/soporte', { _csrf: csrf, tipo: 'pago', mensaje: 'Hola' });
  assert.strictEqual(r.status, 400);
  assert.match(await r.text(), /Elige cuánto tiempo quieres pagar/); // pagos: pide periodo y plan
  r = await dueno.form('/panel/soporte', { _csrf: csrf, tipo: 'pago', periodo: 'trimestral', plan: 'profesional', mensaje: '¿Cómo pago la renovación? <b>gracias</b>' });
  assert.strictEqual(r.status, 200);
  const t = await r.text();
  assert.match(t, /recibimos tu solicitud: 3 meses del plan Profesional/);
  assert.match(t, /&lt;b&gt;gracias/); // escapado
  const guardado = db.mensajesSoporte()[0];
  assert.strictEqual(guardado.periodo, 'trimestral');
  assert.strictEqual(guardado.plan, 'profesional');
  // Una duda normal no lleva periodo aunque lo manden
  await dueno.form('/panel/soporte', { _csrf: csrf, tipo: 'duda', periodo: 'anual', plan: 'agencias', mensaje: 'Pregunta normal' });
  assert.strictEqual(db.mensajesSoporte().find((m) => m.mensaje === 'Pregunta normal').periodo, null);
  // El admin lo ve, con el globito en el menú, y lo marca como respondido
  const adm = await (await admin('/admin/soporte')).text();
  assert.match(adm, /¿Cómo pago la renovación\?/);
  assert.match(adm, /class="burbuja"/);
  assert.match(adm, /to=carlos%40ejemplo\.com/); // botón "Abrir en Gmail"
  assert.match(adm, /authuser=startap\.soporte%40gmail\.com/); // abre la cuenta de soporte, no la personal
  assert.match(adm, /el monto es de \$____ MXN/); // plantilla para pagos
  assert.match(adm, /Quiere pagar <b>3 meses<\/b> del plan <b>Profesional<\/b>/);
  assert.match(adm, /cambia de plan/);
  db.mensajesSoporte().filter((m) => m.estado === 'nuevo').slice(1).forEach((m) => db.marcarSoporte(m.id, 'respondido'));
  const id = db.mensajesSoporte()[0].id;
  const c = await csrfDe(admin, '/admin/soporte');
  await admin.form(`/admin/soporte/${id}`, { _csrf: c, estado: 'respondido' });
  assert.strictEqual(db.contarSoporteNuevos(), 0);
  // Un dueño no puede ver la bandeja del admin
  assert.strictEqual((await dueno('/admin/soporte')).status, 404);
  fijar(30);
});

test('pago trimestral: cada pago suma 3 meses y se avisa 7 días antes', async () => {
  fijar(10);
  let c = await csrfDe(admin, `/admin/clientes/${cliente}`);
  await admin.form(`/admin/usuarios/${cliente}/plan`, { _csrf: c, plan: 'basico', ciclo: 'trimestral' });
  assert.strictEqual(db.usuarioPorId(cliente).ciclo, 'trimestral');
  const html = await (await admin(`/admin/clientes/${cliente}`)).text();
  assert.match(html, /Registrar pago \(\+3 meses\)/);
  c = await csrfDe(admin, `/admin/clientes/${cliente}`);
  await admin.form(`/admin/usuarios/${cliente}/pago`, { _csrf: c, confirmar: cod(cliente, 'pago') });
  assert.strictEqual(db.usuarioPorId(cliente).pagado_hasta, s.sumarMeses(s.sumarDias(hoy, 10), 3));
  assert.strictEqual(s.estado({ email: 'x@y.com', ciclo: 'trimestral', pagado_hasta: s.sumarDias(hoy, 6) }).estado, 'por_vencer');
  assert.strictEqual(s.estado({ email: 'x@y.com', ciclo: 'mensual', pagado_hasta: s.sumarDias(hoy, 6) }).estado, 'activa');
  c = await csrfDe(admin, `/admin/clientes/${cliente}`);
  await admin.form(`/admin/usuarios/${cliente}/plan`, { _csrf: c, plan: 'basico', ciclo: 'mensual' });
});

test('responder desde el panel: sale desde soporte@, se guarda y el cliente lo ve', async () => {
  const mailer = require('../mailer');
  const original = mailer.enviar;
  const enviados = [];
  mailer.enviar = async (c) => { enviados.push(c); return true; };
  try {
    const id = db.crearMensajeSoporte({ usuarioId: cliente, tipo: 'duda', mensaje: '¿Puedo cambiar mi logo?' });
    let c = await csrfDe(admin, '/admin/soporte');
    let r = await admin.form(`/admin/soporte/${id}/responder`, { _csrf: c, respuesta: '' });
    assert.strictEqual(r.status, 400);
    c = await csrfDe(admin, '/admin/soporte');
    r = await admin.form(`/admin/soporte/${id}/responder`, { _csrf: c, respuesta: 'Hola Carlos: sí, en Editar negocio.' });
    assert.strictEqual(r.status, 200);
    assert.match(await r.text(), /Respuesta enviada a carlos@ejemplo\.com/);
    const e = enviados.at(-1);
    assert.strictEqual(e.to, 'carlos@ejemplo.com');
    assert.match(e.text, /sí, en Editar negocio/);
    assert.match(e.text, /> ¿Puedo cambiar mi logo\?/);
    const m = db.mensajeSoporte(id);
    assert.strictEqual(m.estado, 'respondido');
    assert.strictEqual(m.respuesta, 'Hola Carlos: sí, en Editar negocio.');
    fijar(30);
    assert.match(await (await dueno('/panel/soporte')).text(), /Respuesta de soporte/);
    // Si el correo falla, NO se marca como respondido y se conserva lo escrito
    mailer.enviar = async () => { throw new Error('Resend respondió 500'); };
    const id2 = db.crearMensajeSoporte({ usuarioId: cliente, tipo: 'duda', mensaje: 'Otra duda' });
    c = await csrfDe(admin, '/admin/soporte');
    r = await admin.form(`/admin/soporte/${id2}/responder`, { _csrf: c, respuesta: 'Texto que no se pierde' });
    assert.strictEqual(r.status, 502);
    assert.match(await r.text(), /Texto que no se pierde/);
    assert.strictEqual(db.mensajeSoporte(id2).estado, 'nuevo');
  } finally {
    mailer.enviar = original;
  }
});

test('suspender, reactivar y eliminar: con la casilla marcada le avisa al cliente; sin ella, no', async () => {
  const mailer = require('../mailer');
  const original = mailer.enviar;
  const enviados = [];
  mailer.enviar = async (c) => { enviados.push(c); return true; };
  try {
    const id = db.crearUsuario({ nombre: 'Aviso', email: 'aviso@ejemplo.com', passHash: hashPassword('aviso-1234') });
    let c = await csrfDe(admin, `/admin/clientes/${id}`);
    let r = await admin.form(`/admin/usuarios/${id}/suspender`, { _csrf: c, suspender: '1', avisar: '1' });
    assert.match(await r.text(), /Le avisamos por correo a aviso@ejemplo\.com/);
    assert.strictEqual(enviados.at(-1).to, 'aviso@ejemplo.com');
    assert.match(enviados.at(-1).subject, /fue suspendida/);
    assert.match(enviados.at(-1).text, /No se borró nada/);
    c = await csrfDe(admin, `/admin/clientes/${id}`);
    await admin.form(`/admin/usuarios/${id}/suspender`, { _csrf: c, suspender: '0', avisar: '1' });
    assert.match(enviados.at(-1).subject, /activa de nuevo/);
    c = await csrfDe(admin, `/admin/clientes/${id}`);
    await admin.form(`/admin/usuarios/${id}/suspender`, { _csrf: c, suspender: '1' }); // sin casilla
    assert.strictEqual(enviados.length, 2);
    c = await csrfDe(admin, `/admin/clientes/${id}`);
    r = await admin.form(`/admin/usuarios/${id}/eliminar`, { _csrf: c, confirmar: 'aviso@ejemplo.com', avisar: '1' });
    assert.match(await r.text(), /Se eliminó la cuenta[\s\S]*Le avisamos por correo/);
    assert.match(enviados.at(-1).subject, /fue eliminada/);
    // Si el correo falla, la acción se hace igual y te lo dice
    const id2 = db.crearUsuario({ nombre: 'Falla', email: 'falla@ejemplo.com', passHash: hashPassword('falla-1234') });
    mailer.enviar = async () => { throw new Error('Resend caído'); };
    c = await csrfDe(admin, `/admin/clientes/${id2}`);
    r = await admin.form(`/admin/usuarios/${id2}/suspender`, { _csrf: c, suspender: '1', avisar: '1' });
    assert.match(await r.text(), /No se pudo mandar el correo de aviso: Resend caído/);
    assert.strictEqual(db.usuarioPorId(id2).suspendido, 1);
  } finally {
    mailer.enviar = original;
  }
});

test('soporte «Borrar mi cuenta»: pide motivo y qué quiere, no borra nada y el admin lo ve claro', async () => {
  fijar(30);
  let csrf = await csrfDe(dueno, '/panel/soporte');
  const pagina = await (await dueno('/panel/soporte')).text();
  assert.match(pagina, /Borrar mi cuenta/);
  assert.match(pagina, /No se puede recuperar/);
  let r = await dueno.form('/panel/soporte', { _csrf: csrf, tipo: 'baja', mensaje: '' });
  assert.strictEqual(r.status, 400);
  assert.match(await r.text(), /por qué quieres borrar/);
  csrf = await csrfDe(dueno, '/panel/soporte');
  r = await dueno.form('/panel/soporte', { _csrf: csrf, tipo: 'baja', motivo: 'otro', cuando: 'ya', mensaje: '' });
  assert.strictEqual(r.status, 400); // "otro motivo" necesita que lo cuente
  csrf = await csrfDe(dueno, '/panel/soporte');
  r = await dueno.form('/panel/soporte', { _csrf: csrf, tipo: 'baja', motivo: 'caro', cuando: 'fin', mensaje: '' });
  assert.strictEqual(r.status, 200);
  assert.match(await r.text(), /Todavía no se borró nada/);
  assert.ok(db.usuarioPorId(cliente));
  const m = db.mensajesSoporteDe(cliente)[0];
  assert.strictEqual(m.motivo, 'caro');
  assert.strictEqual(m.cuando, 'fin');
  const adm = await (await admin('/admin/soporte')).text();
  assert.match(adm, /Quiere <b>borrar<\/b> su cuenta/);
  assert.match(adm, /Es muy caro para mí/);
  assert.match(adm, /suspender o eliminar/);
});

test('al registrar un pago (con la casilla) le llega un comprobante con plan, cobro, periodo y próximo pago', async () => {
  const mailer = require('../mailer');
  const original = mailer.enviar;
  const enviados = [];
  mailer.enviar = async (c) => { enviados.push(c); return true; };
  try {
    const id = db.crearUsuario({ nombre: 'Comprobante', email: 'compro@ejemplo.com', passHash: hashPassword('compro-1234'), plan: 'profesional' });
    db.fijarCiclo(id, 'anual');
    db.fijarPagadoHasta(id, s.sumarDias(hoy, 10));
    let c = await csrfDe(admin, `/admin/clientes/${id}`);
    let r = await admin.form(`/admin/usuarios/${id}/pago`, { _csrf: c, confirmar: cod(id, 'pago'), avisar: '1' });
    assert.match(await r.text(), /Le avisamos por correo a compro@ejemplo\.com/);
    const fin = s.sumarMeses(s.sumarDias(hoy, 10), 12);
    const e = enviados.at(-1);
    assert.strictEqual(e.to, 'compro@ejemplo.com');
    assert.match(e.subject, /Pago recibido/);
    assert.match(e.text, /Plan: Profesional/);
    assert.match(e.text, /Forma de cobro: Anual/);
    assert.match(e.text, /Pagaste: 1 año/);
    assert.match(e.text, new RegExp(`al ${views.fechaCorta(fin)}`));
    assert.match(e.text, /15 días antes/);
    assert.match(e.text, /\/panel\/cuenta/);
    // Sin la casilla no se manda nada
    c = await csrfDe(admin, `/admin/clientes/${id}`);
    await admin.form(`/admin/usuarios/${id}/pago`, { _csrf: c, confirmar: cod(id, 'pago') });
    assert.strictEqual(enviados.length, 1);
    // Fecha a mano y reiniciar también pueden avisar
    c = await csrfDe(admin, `/admin/clientes/${id}`);
    await admin.form(`/admin/usuarios/${id}/vence`, { _csrf: c, confirmar: cod(id, 'vence'), pagado_hasta: '2031-03-15', avisar: '1' });
    assert.match(enviados.at(-1).text, /vence el: 15 mar 2031/);
    c = await csrfDe(admin, `/admin/clientes/${id}`);
    await admin.form(`/admin/usuarios/${id}/reiniciar`, { _csrf: c, periodo: 'mensual', confirmar: s.codigoReinicio(db.usuarioPorId(id)), avisar: '1' });
    assert.match(enviados.at(-1).text, /nuevo periodo empieza hoy/);
  } finally {
    mailer.enviar = original;
  }
});

test('contador de visitas: cuenta por QR/NFC/link, no cuenta recargas y aparece en el panel', async () => {
  const n = db.negocioPorSlug(slug);
  const antes = db.estadisticas({ negocioId: n.id });
  await fetch(`${base}/r/${slug}?o=qr`);
  await fetch(`${base}/r/${slug}?o=nfc`);
  await fetch(`${base}/r/${slug}`);
  await fetch(`${base}/r/${slug}?o=qr`, { headers: { cookie: `rm_v${n.id}=1` } }); // recarga en 30 min: no cuenta
  await fetch(`${base}/r/${slug}`, { headers: { 'user-agent': 'WhatsApp/2.0' } }); // vista previa del link: no cuenta
  const s = db.estadisticas({ negocioId: n.id });
  assert.strictEqual(s.origen.qr - antes.origen.qr, 1);
  assert.strictEqual(s.origen.nfc - antes.origen.nfc, 1);
  assert.strictEqual(s.origen.link - antes.origen.link, 1);
  fijar(30);
  const panel = await (await dueno('/panel')).text();
  assert.match(panel, /Se fueron a Google/);
  assert.match(panel, /¿Por dónde entran\?/);
  const ficha = await (await dueno(`/panel/negocios/${n.id}`)).text();
  assert.match(ficha, /Entraron \(30 días\)/);
  assert.match(ficha, /\?o=nfc/); // link para grabar en las tarjetas NFC
});

test('varios locales: duplicar copia la marca, pide local y respeta el límite del plan', async () => {
  fijar(30);
  const n = db.negocioPorSlug(slug);
  db.cambiarPlan(cliente, 'basico');
  let csrf = await csrfDe(dueno, '/panel');
  let r = await dueno.form(`/panel/negocios/${n.id}/duplicar`, { _csrf: csrf });
  assert.strictEqual(r.status, 400);
  assert.match(await r.text(), /Tu plan ya no permite más negocios/);
  db.cambiarPlan(cliente, 'profesional');
  csrf = await csrfDe(dueno, '/panel');
  r = await dueno.form(`/panel/negocios/${n.id}/duplicar`, { _csrf: csrf });
  assert.strictEqual(r.status, 303);
  const id = Number(r.headers.get('location').match(/negocios\/(\d+)\/editar/)[1]);
  const copia = db.negocioPorId(id);
  assert.strictEqual(copia.nombre, n.nombre);
  assert.strictEqual(copia.local, 'Nuevo local');
  assert.strictEqual(copia.google_url, n.google_url);
  assert.notStrictEqual(copia.slug, n.slug);
  const form = await (await dueno(`/panel/negocios/${id}/editar?duplicado=1`)).text();
  assert.match(form, /Listo, se creó una copia/);
  assert.match(form, /name="local"[^>]*value="Nuevo local"/);
  // Al guardar el local real, el link de la copia (sin uso todavía) toma ese nombre
  csrf = await csrfDe(dueno, `/panel/negocios/${id}/editar`);
  r = await dueno.form(`/panel/negocios/${id}`, { _csrf: csrf, nombre: copia.nombre, local: 'Av. Universidad', google_url: 'https://g.page/r/OTRO/review', tipo_encuesta: copia.tipo_encuesta });
  assert.strictEqual(r.status, 303);
  const editada = db.negocioPorId(id);
  assert.match(editada.slug, /av-universidad$/);
  assert.match(await (await dueno('/panel')).text(), /Av\. Universidad/);
  assert.match(await (await fetch(`${base}/r/${editada.slug}`)).text(), /class="local-encuesta">Av\. Universidad</);
  db.cambiarPlan(cliente, 'basico');
});
