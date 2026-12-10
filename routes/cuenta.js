// Entrar, crear cuenta, salir y superadmin
const express = require('express');
const db = require('../db');
const config = require('../config');
const views = require('../views/panel');
const { CORREO_RE } = require('../lib/encuesta');
const { hashPassword, verificarPassword, iniciarSesion, cerrarSesion, requiereLogin, requiereSuperadmin,
  verificarCsrf, limite } = require('../lib/auth');

const fb = require('../lib/fuerza-bruta');
const suscripcion = require('../lib/suscripcion');
const mailer = require('../mailer');
const { borrar: borrarArchivo } = require('../lib/uploads');

const router = express.Router();

const registroPermitido = () => config.registroAbierto || db.contarUsuarios() === 0;

function validarUsuario(b) {
  const d = { nombre: String(b.nombre || '').trim().slice(0, 100), email: String(b.email || '').trim().toLowerCase().slice(0, 150),
    password: String(b.password || '') };
  const e = [];
  if (!d.nombre) e.push('Escribe el nombre.');
  if (!CORREO_RE.test(d.email)) e.push('Escribe un correo válido.');
  else if (db.usuarioPorEmail(d.email)) e.push('Ya existe una cuenta con ese correo.');
  if (d.password.length < 8) e.push('La contraseña debe tener al menos 8 caracteres.');
  return { errores: e, datos: d };
}

// El admin entra directo a su panel de clientes; los dueños, a sus negocios
const inicioDe = (u) => (u && (u.superadmin || u.email === config.superadminEmail) ? '/admin' : '/panel');

router.get('/', (req, res) => (req.usuario ? res.redirect(303, inicioDe(req.usuario)) : res.send(views.portada(req))));

router.get('/entrar', (req, res) => (req.usuario ? res.redirect(303, inicioDe(req.usuario)) : res.send(views.entrar({ registro: registroPermitido() }))));

router.post('/entrar', limite('entrar', 30, 15 * 60e3), (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase().slice(0, 150);
  // Si la cuenta o la IP están bloqueadas, ni siquiera se revisa la contraseña
  const bloqueo = fb.minutosBloqueado(req.ip, email);
  if (bloqueo) return res.status(429).send(views.entrar({ error: fb.mensaje(bloqueo), email, registro: registroPermitido() }));
  const u = db.usuarioPorEmail(email);
  if (!verificarPassword(req.body.password || '', u?.pass_hash)) {
    fb.fallo(req.ip, email);
    const ahora = fb.minutosBloqueado(req.ip, email);
    const error = ahora ? fb.mensaje(ahora) : 'Correo o contraseña incorrectos.';
    return res.status(ahora ? 429 : 401).send(views.entrar({ error, email, registro: registroPermitido() }));
  }
  fb.exito(email);
  iniciarSesion(res, u.id);
  res.redirect(303, inicioDe(u));
});

router.get('/registro', (req, res) => {
  if (!registroPermitido()) return res.redirect(303, '/entrar');
  res.send(views.registro({ primero: db.contarUsuarios() === 0 }));
});

router.post('/registro', limite('registro', 5, 60 * 60e3), (req, res) => {
  if (!registroPermitido()) return res.redirect(303, '/entrar');
  const { errores, datos } = validarUsuario(req.body);
  if (errores.length) return res.status(400).send(views.registro({ errores, valores: datos, primero: db.contarUsuarios() === 0 }));
  // El superadmin arranca con plan Agencias
  const plan = datos.email === config.superadminEmail ? 'agencias' : 'basico';
  const id = db.crearUsuario({ nombre: datos.nombre, email: datos.email, passHash: hashPassword(datos.password), plan });
  iniciarSesion(res, id);
  res.redirect(303, '/panel');
});

router.post('/salir', requiereLogin, verificarCsrf, (req, res) => {
  cerrarSesion(req, res);
  res.redirect(303, '/entrar');
});

// ----- Superadmin: clientes, cuentas nuevas, planes y pagos -----
const esCuentaAdmin = (u) => u.email === config.superadminEmail;
const clientes = () => db.listarUsuarios().filter((u) => !esCuentaAdmin(u)).map((u) => ({ ...u, suscripcion: suscripcion.estado(u) }));
const soloAdmin = [requiereLogin, requiereSuperadmin];

// Fechas sugeridas para el primer pago según el ciclo
const fechasDesdeHoy = () => Object.fromEntries(Object.entries(suscripcion.PERIODOS).map(([k, p]) => [k, suscripcion.sumarMeses(suscripcion.hoy(), p.meses)]));
const fechasIniciales = fechasDesdeHoy;

function vistaCliente(req, u, opciones = {}) {
  const fresco = db.usuarioPorId(u.id);
  const conUso = db.listarUsuarios().find((x) => x.id === u.id) || fresco;
  const reinicio = fechasDesdeHoy();
  return views.adminCliente(req, { ...conUso, suscripcion: suscripcion.estado(fresco) }, db.negociosDeUsuario(u.id),
    { ...opciones, codigo: suscripcion.codigoReinicio(fresco), reinicio,
      codigos: { pago: suscripcion.codigoConfirmar(fresco, 'pago'), vence: suscripcion.codigoConfirmar(fresco, 'vence') },
      siPaga: suscripcion.siPaga(fresco) });
}
// Cliente válido para administrar (nunca la cuenta del admin)
function clienteDe(req) {
  const u = db.usuarioPorId(Number(req.params.id));
  return u && !esCuentaAdmin(u) ? u : null;
}

router.get('/admin', ...soloAdmin, (req, res) => res.send(views.adminClientes(req, clientes(), { stats: db.estadisticas() })));

router.get('/admin/nueva', ...soloAdmin, (req, res) => res.send(views.adminNueva(req, { fechas: fechasIniciales() })));

router.post('/admin/usuarios', ...soloAdmin, verificarCsrf, (req, res) => {
  const { errores, datos } = validarUsuario(req.body);
  const plan = config.planes[req.body.plan] ? req.body.plan : 'basico';
  const ciclo = suscripcion.periodo(req.body.ciclo);
  // Sin el campo: se cobra el primer periodo del ciclo. Con el campo vacío: no vence (cuentas internas o de cortesía).
  const campo = req.body.pagado_hasta;
  const pagadoHasta = campo === undefined ? fechasIniciales()[ciclo] : String(campo).trim();
  if (pagadoHasta && !suscripcion.FECHA_RE.test(pagadoHasta)) errores.push('La fecha de pago no es válida.');
  if (errores.length) {
    return res.status(400).send(views.adminNueva(req, { errores, fechas: fechasIniciales(), valores: { ...datos, password: '', plan, ciclo, pagado_hasta: pagadoHasta } }));
  }
  const id = db.crearUsuario({ nombre: datos.nombre, email: datos.email, passHash: hashPassword(datos.password), plan, ciclo, pagadoHasta: pagadoHasta || null });
  res.send(vistaCliente(req, { id }, { ok: `Cuenta creada para ${datos.email}. Mándale su correo y la contraseña temporal; la puede cambiar en «Mi cuenta».` }));
});

router.get('/admin/clientes/:id', ...soloAdmin, (req, res) => {
  const u = clienteDe(req);
  if (!u) return res.redirect(303, '/admin');
  res.send(vistaCliente(req, u));
});

// Registrar un pago: +1 mes o +1 año (según su ciclo, o el que se elija) desde su vencimiento; si ya estaba suspendida, desde hoy
router.post('/admin/usuarios/:id/pago', ...soloAdmin, verificarCsrf, async (req, res) => {
  const u = clienteDe(req);
  if (!u) return res.redirect(303, '/admin');
  if (String(req.body.confirmar || '').trim() !== suscripcion.codigoConfirmar(u, 'pago')) {
    return res.status(400).send(vistaCliente(req, u, { errores: ['El código no coincide. No se registró ningún pago: revisa el código de 4 cifras y vuelve a intentarlo.'] }));
  }
  const p = suscripcion.PERIODOS[req.body.periodo];
  const meses = p ? p.meses : suscripcion.mesesDelCiclo(u);
  const antes = suscripcion.estado(u).estado;
  const nueva = suscripcion.registrarPago(u, meses);
  const texto = Object.values(suscripcion.PERIODOS).find((x) => x.meses === meses)?.corto || `${meses} meses`;
  const aviso = await avisarCliente(req, u, textoSuscripcion(db.usuarioPorId(u.id), {
    tipo: 'pago', inicio: suscripcion.sumarMeses(nueva, -meses), fin: nueva, pagado: texto, reactivada: antes === 'suspendida' || antes === 'gracia',
  }));
  res.send(vistaCliente(req, u, { ok: `Pago registrado (${texto}). ${u.nombre} queda pagado hasta el ${views.fechaCorta(nueva)}.${aviso}` }));
});

// Fijar la fecha a mano (vacío = sin vencimiento)
router.post('/admin/usuarios/:id/vence', ...soloAdmin, verificarCsrf, async (req, res) => {
  const u = clienteDe(req);
  if (!u) return res.redirect(303, '/admin');
  if (String(req.body.confirmar || '').trim() !== suscripcion.codigoConfirmar(u, 'vence')) {
    return res.status(400).send(vistaCliente(req, u, { errores: ['El código no coincide. No se cambió la fecha: revisa el código de 4 cifras y vuelve a intentarlo.'] }));
  }
  const f = String(req.body.pagado_hasta || '').trim();
  if (f && !suscripcion.FECHA_RE.test(f)) return res.status(400).send(vistaCliente(req, u, { errores: ['La fecha no es válida.'] }));
  db.fijarPagadoHasta(u.id, f || null);
  const aviso = await avisarCliente(req, u, textoSuscripcion(db.usuarioPorId(u.id), { tipo: 'fecha', fin: f || null }));
  res.send(vistaCliente(req, u, { ok: (f ? `Listo: pagado hasta el ${views.fechaCorta(f)}.` : 'Listo: esta cuenta ya no vence.') + aviso }));
});

// Reiniciar la suscripción desde hoy. Pide escribir un código de 4 cifras que se muestra en su ficha.
router.post('/admin/usuarios/:id/reiniciar', ...soloAdmin, verificarCsrf, async (req, res) => {
  const u = clienteDe(req);
  if (!u) return res.redirect(303, '/admin');
  if (String(req.body.confirmar || '').trim() !== suscripcion.codigoReinicio(u)) {
    return res.status(400).send(vistaCliente(req, u, { errores: ['El código no coincide. No se cambió nada: revisa el código de 4 cifras y vuelve a intentarlo.'] }));
  }
  const p = suscripcion.PERIODOS[suscripcion.periodo(req.body.periodo)];
  const nueva = suscripcion.reiniciar(u, p.meses);
  const aviso = await avisarCliente(req, u, textoSuscripcion(db.usuarioPorId(u.id), { tipo: 'reinicio', inicio: suscripcion.hoy(), fin: nueva, pagado: p.corto }));
  res.send(vistaCliente(req, u, { ok: `Suscripción reiniciada: ${u.nombre} queda pagado de hoy al ${views.fechaCorta(nueva)} (${p.corto}).${aviso}` }));
});

// Mensajes de soporte de los clientes
router.get('/admin/soporte', ...soloAdmin, (req, res) => res.send(views.adminSoporte(req, db.mensajesSoporte())));
// Responder desde el panel: sale desde soporte@ (con Resend) y queda guardado; el cliente también lo ve en su panel
router.post('/admin/soporte/:id/responder', ...soloAdmin, verificarCsrf, async (req, res) => {
  const m = db.mensajeSoporte(Number(req.params.id));
  if (!m) return res.redirect(303, '/admin/soporte');
  const respuesta = String(req.body.respuesta || '').trim().slice(0, 5000);
  if (respuesta.length < 2) return res.status(400).send(views.adminSoporte(req, db.mensajesSoporte(), { error: 'Escribe tu respuesta antes de enviarla.' }));
  const soporteDe = config.soporte.email;
  const original = (m.mensaje || '').split('\n').map((l) => `> ${l}`).join('\n');
  try {
    const enviado = await mailer.enviar({
      to: m.email,
      from: soporteDe ? `${config.marca.completa} · Soporte <${soporteDe}>` : undefined,
      replyTo: soporteDe || config.superadminEmail || undefined,
      subject: `Re: tu mensaje a soporte · ${config.marca.producto}`,
      text: `${respuesta}\n\n— Soporte de ${config.marca.completa}\n${soporteDe || ''}\n\nTu mensaje:\n${original || '> (solicitud de pago)'}`,
    });
    if (!enviado) throw new Error('el correo no está configurado en el servidor');
  } catch (err) {
    return res.status(502).send(views.adminSoporte(req, db.mensajesSoporte(), { error: `No se pudo enviar la respuesta a ${m.email}: ${err.message}. No se marcó como respondido.`, borrador: { id: m.id, texto: respuesta } }));
  }
  db.responderSoporte(m.id, respuesta);
  res.send(views.adminSoporte(req, db.mensajesSoporte(), { ok: `Respuesta enviada a ${m.email} desde ${soporteDe || 'tu correo'}.` }));
});

router.post('/admin/soporte/:id', ...soloAdmin, verificarCsrf, (req, res) => {
  db.marcarSoporte(Number(req.params.id), req.body.estado);
  res.send(views.adminSoporte(req, db.mensajesSoporte(), { ok: req.body.estado === 'respondido' ? 'Marcado como respondido.' : 'Marcado como nuevo.' }));
});

// Avisos al cliente cuando tú suspendes, reactivas o eliminas su cuenta (cada uno gasta 1 correo de Resend)
function textoAviso(u, accion) {
  const sop = config.soporte.email;
  const contacto = sop ? `escríbenos a ${sop}` : 'contáctanos';
  const firma = `\n\n— Equipo de ${config.marca.completa}${sop ? `\n${sop}` : ''}`;
  const producto = config.marca.producto;
  if (accion === 'suspendida') return {
    subject: `Tu cuenta de ${producto} fue suspendida`,
    text: `Hola ${u.nombre}:\n\nTu cuenta de ${producto} fue suspendida. Mientras esté así, el link y el código QR de tus negocios muestran "no disponible" y no puedes editar tu panel.\n\nNo se borró nada: tus negocios, calificaciones y quejas siguen guardados y todo vuelve a funcionar en cuanto se reactive.\n\nSi crees que es un error o quieres reactivarla, ${contacto} o entra a ${config.baseUrl}/panel/soporte.${firma}`,
  };
  if (accion === 'reactivada') return {
    subject: `Tu cuenta de ${producto} está activa de nuevo`,
    text: `Hola ${u.nombre}:\n\nTu cuenta de ${producto} ya está activa otra vez. El link y el código QR de tus negocios vuelven a funcionar y puedes entrar a tu panel normalmente:\n${config.baseUrl}/entrar\n\nCualquier duda, ${contacto}.${firma}`,
  };
  return {
    subject: `Tu cuenta de ${producto} fue eliminada`,
    text: `Hola ${u.nombre}:\n\nTu cuenta de ${producto} (${u.email}) fue eliminada junto con tus negocios, calificaciones y quejas. El link y el código QR de tus negocios ya no funcionan.\n\nGracias por haber usado ${producto}. Si fue un error o algún día quieres volver, ${contacto}.${firma}`,
  };
}
// Comprobante para el cliente cuando cambia su suscripción: plan, cobro, periodo y próximo pago, para que no le quede duda
function textoSuscripcion(u, { tipo, inicio, fin, pagado, reactivada }) {
  const producto = config.marca.producto;
  const sop = config.soporte.email;
  const pl = config.planes[u.plan] || { nombre: u.plan, negocios: 1 };
  const ciclo = suscripcion.PERIODOS[suscripcion.periodo(u.ciclo)];
  const f = views.fechaCorta;
  const negocios = pl.negocios === Infinity ? 'negocios ilimitados' : `hasta ${pl.negocios} negocio${pl.negocios === 1 ? '' : 's'}`;
  const resumen = [
    `• Plan: ${pl.nombre} (${negocios})`,
    `• Forma de cobro: ${ciclo.nombre} (cada ${ciclo.corto})`,
    ...(pagado ? [`• ${tipo === 'pago' ? 'Pagaste' : 'Periodo'}: ${pagado}`] : []),
    ...(fin ? [inicio ? `• Tu periodo: del ${f(inicio)} al ${f(fin)}` : `• Tu cuenta vence el: ${f(fin)}`,
      `• Próximo pago: antes del ${f(fin)}. Te avisamos por correo ${suscripcion.diasAvisoDe(u.ciclo)} días antes.`]
      : ['• Tu cuenta no tiene fecha de vencimiento.']),
  ].join('\n');
  const intro = tipo === 'pago' ? '¡Gracias por tu pago! Ya quedó registrado y aplicado a tu cuenta. Este es tu resumen:'
    : tipo === 'reinicio' ? 'Actualizamos tu suscripción: tu nuevo periodo empieza hoy. Este es tu resumen:'
    : 'Actualizamos la fecha de tu suscripción. Este es tu resumen:';
  const estadoTxt = reactivada ? 'Tu cuenta ya está activa otra vez: tu link y tu código QR vuelven a funcionar.'
    : 'Tu link y tu código QR siguen funcionando con normalidad. No tienes que hacer nada más.';
  return {
    subject: tipo === 'pago' ? `Pago recibido: tu cuenta de ${producto} está al día${fin ? ` hasta el ${f(fin)}` : ''}`
      : `Tu suscripción de ${producto} se actualizó${fin ? `: vence el ${f(fin)}` : ''}`,
    text: `Hola ${u.nombre}:\n\n${intro}\n\n${resumen}\n\n${estadoTxt}\n\nPuedes ver tu suscripción cuando quieras en «Mi cuenta»:\n${config.baseUrl}/panel/cuenta\n\n¿Alguna duda? Responde a este correo${sop ? ` o escríbenos a ${sop}` : ''}.\n\n— Equipo de ${config.marca.completa}`,
  };
}

async function avisarCliente(req, u, accion) {
  if (req.body.avisar !== '1') return '';
  const sop = config.soporte.email;
  try {
    const enviado = await mailer.enviar({
      to: u.email,
      from: sop ? `${config.marca.completa} · Soporte <${sop}>` : undefined,
      replyTo: sop || config.superadminEmail || undefined,
      ...(typeof accion === 'string' ? textoAviso(u, accion) : accion),
    });
    return enviado ? ` Le avisamos por correo a ${u.email}.` : ' (No se mandó correo: el envío no está configurado.)';
  } catch (err) {
    return ` (No se pudo mandar el correo de aviso: ${err.message}.)`;
  }
}

// Suspender o reactivar a mano (no borra nada)
router.post('/admin/usuarios/:id/suspender', ...soloAdmin, verificarCsrf, async (req, res) => {
  const u = clienteDe(req);
  if (!u) return res.redirect(303, '/admin');
  const si = req.body.suspender === '1';
  db.fijarSuspendido(u.id, si);
  const aviso = await avisarCliente(req, u, si ? 'suspendida' : 'reactivada');
  res.send(vistaCliente(req, u, { ok: (si ? `Cuenta suspendida. El link y el QR de ${u.nombre} muestran "no disponible".` : 'Cuenta reactivada: ya funciona todo de nuevo.') + aviso }));
});

// Eliminar para siempre: pide escribir su correo para confirmar
router.post('/admin/usuarios/:id/eliminar', ...soloAdmin, verificarCsrf, async (req, res) => {
  const u = clienteDe(req);
  if (!u) return res.redirect(303, '/admin');
  if (String(req.body.confirmar || '').trim().toLowerCase() !== u.email) {
    return res.status(400).send(vistaCliente(req, u, { errores: ['Para eliminarla, escribe exactamente su correo. No se borró nada.'] }));
  }
  const archivos = db.borrarUsuario(u.id);
  archivos.forEach((f) => borrarArchivo(f.nombre, f.privado));
  const aviso = await avisarCliente(req, u, 'eliminada');
  res.send(views.adminClientes(req, clientes(), { stats: db.estadisticas(), ok: `Se eliminó la cuenta de ${u.nombre} (${u.email}) con todos sus datos.${aviso}` }));
});

// Correo fijo de quejas de la cuenta (ej. el del gerente general). Vacío = el correo con el que entra.
router.post('/admin/usuarios/:id/correo-quejas', ...soloAdmin, verificarCsrf, (req, res) => {
  const u = clienteDe(req);
  if (!u) return res.redirect(303, '/admin');
  const correo = String(req.body.correo_quejas || '').trim().toLowerCase();
  if (correo && !CORREO_RE.test(correo)) {
    return res.status(400).send(vistaCliente(req, u, { errores: ['Ese correo no es válido. No se cambió nada.'] }));
  }
  db.fijarCorreoQuejas(u.id, correo);
  const n = db.negociosDeUsuario(u.id).length;
  res.send(vistaCliente(req, u, { ok: `Listo: las quejas de ${n === 1 ? 'su negocio' : `sus ${n} negocios`} llegan siempre a ${correo || u.email}, más el correo adicional de cada uno.` }));
});

// Poner en 0 visitas, calificaciones y quejas de todos sus negocios (no toca la cuenta ni los negocios)
router.post('/admin/usuarios/:id/estadisticas-a-cero', ...soloAdmin, verificarCsrf, (req, res) => {
  const u = clienteDe(req);
  if (!u) return res.redirect(303, '/admin');
  if (String(req.body.confirmar || '').trim().toLowerCase() !== u.email) {
    return res.status(400).send(vistaCliente(req, u, { errores: ['Para ponerlas en 0, escribe exactamente su correo. No se borró nada.'] }));
  }
  const { fotos, cuenta } = db.reiniciarEstadisticas(u.id);
  fotos.forEach((f) => borrarArchivo(f.nombre, f.privado));
  // Links que quedaron con el nombre provisional de una copia ("...-nuevo-local") toman el nombre real del local
  for (const n of db.negociosDeUsuario(u.id)) {
    if (/-nuevo-local(-\d+)?$/.test(n.slug) && n.local && n.local !== 'Nuevo local') db.renombrarSlug(n.id, `${n.nombre} ${n.local}`);
  }
  res.send(vistaCliente(req, u, { ok: `Estadísticas en 0: se borraron ${cuenta.visitas} registros de visitas, ${cuenta.calificaciones} calificaciones y ${cuenta.quejas} quejas.` }));
});

router.post('/admin/usuarios/:id/plan', ...soloAdmin, verificarCsrf, (req, res) => {
  const u = clienteDe(req);
  if (!u) return res.redirect(303, '/admin');
  if (config.planes[req.body.plan]) db.cambiarPlan(u.id, req.body.plan);
  if (suscripcion.PERIODOS[req.body.ciclo]) db.fijarCiclo(u.id, req.body.ciclo);
  const n = db.usuarioPorId(u.id);
  res.send(vistaCliente(req, u, { ok: `Guardado: plan ${config.planes[n.plan]?.nombre || n.plan}, cobro ${suscripcion.PERIODOS[suscripcion.periodo(n.ciclo)].nombre.toLowerCase()}. El botón de pago ahora suma ${suscripcion.PERIODOS[suscripcion.periodo(n.ciclo)].corto}.` }));
});

router.textoSuscripcion = textoSuscripcion; // para pruebas
module.exports = router;
