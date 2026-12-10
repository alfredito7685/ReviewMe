const { esc, fecha, estrellasTexto, documento, isotipo, logo3d, VERSION } = require('./comun');
const { resumenTexto } = require('../lib/encuesta');
const config = require('../config');
const { smtpListo } = require('../mailer');
const { urlNegocio, nombreCompleto } = require('../lib/links');
const correos = require('../lib/correos');

const csrf = (req) => `<input type="hidden" name="_csrf" value="${esc(req.csrf)}">`;

// Aplica el tema guardado (o el del sistema) antes de pintar, para que no parpadee. html.js activa las animaciones de entrada.
const TEMA_INICIAL = `<script>(function(d){d.classList.add('js');var t;try{t=localStorage.getItem('rm_tema')}catch(e){}if(t!=='oscuro'&&t!=='claro')t=window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'oscuro':'claro';d.dataset.tema=t})(document.documentElement)</script>`;

// Íconos de trazo (24×24, toman el color del texto)
const ICONOS = {
  estrella: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"/>',
  imagen: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
  negocios: '<path d="M4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9"/><path d="M3 10 5 4h14l2 6"/><path d="M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M10 20v-5h4v5"/>',
  cuentas: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M16 4.8a3.2 3.2 0 0 1 0 6.4"/><path d="M18.5 14.4A6 6 0 0 1 21 20"/>',
  salir: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="m10 17-5-5 5-5"/><path d="M5 12h11"/>',
  soporte: '<path d="M21 12a8.5 8.5 0 0 1-12.6 7.4L3.5 20.5l1.2-4.6A8.5 8.5 0 1 1 21 12Z"/><path d="M9.7 9.6a2.4 2.4 0 1 1 3.2 2.3c-.6.2-.9.7-.9 1.2v.4"/><path d="M12 16.4h.01"/>',
  correo: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/>',
  whatsapp: '<path d="M20.5 11.6a8.6 8.6 0 0 1-12.7 7.5L3.5 20.5l1.4-4.2a8.6 8.6 0 1 1 15.6-4.7Z"/><path d="M9 8.6c.2-.4.6-.4.9-.3l.7 1.6c.1.3 0 .5-.2.7l-.4.5c.6 1.2 1.6 2.1 2.8 2.7l.5-.5c.2-.2.5-.2.7-.1l1.5.8c.2.1.3.4.1.7-.4.8-1.2 1.2-2 1-2.5-.6-4.6-2.7-5.1-5.2-.1-.7.1-1.3.5-1.9Z"/>',
  nueva: '<circle cx="10" cy="8" r="3.4"/><path d="M3.5 20a6.5 6.5 0 0 1 11-4.7"/><path d="M18 14v6M15 17h6"/>',
  entrar: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="m11 7 5 5-5 5"/><path d="M16 12H4"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
  luna: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 7 7 0 1 0 20 14.5Z"/>',
  cuenta: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.2-6 8-6s7 2 8 6"/>',
  ubicacion: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>',
  qr: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><path d="M14 14h3v3M17 20h3v-3"/>',
  nfc: '<path d="M7 7a7 7 0 0 1 0 10M10.5 9a4 4 0 0 1 0 6M14 5a11 11 0 0 1 0 14"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
};
const icono = (n) => `<svg class="ico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONOS[n]}</svg>`;

// Mensajes de soporte sin responder (para el globito del menú del admin)
const soporteNuevos = () => { try { return require('../db').contarSoporteNuevos(); } catch { return 0; } };
// Link de WhatsApp a partir del número (10 dígitos de México → +52)
const linkWhatsApp = (n) => { const d = String(n || '').replace(/\D/g, ''); return d ? `https://wa.me/${d.length === 10 ? '52' + d : d}` : ''; };
const botonesContacto = (extra = '') => `<div class="contacto-soporte">
  <a class="primario" href="/panel/soporte${extra}">${icono('soporte')} Escribir a soporte</a>
  ${config.soporte.whatsapp ? `<a class="secundario" href="${esc(linkWhatsApp(config.soporte.whatsapp))}" target="_blank" rel="noopener">${icono('whatsapp')} WhatsApp</a>` : ''}
  ${config.soporte.email ? `<a class="secundario" href="mailto:${esc(config.soporte.email)}">${icono('correo')} ${esc(config.soporte.email)}</a>` : ''}
</div>`;

function layout(req, titulo, cuerpo, scripts = [], { head = '', indexable = false, descripcion = '', anclas = '' } = {}) {
  const u = req?.usuario;
  const ruta = String(req?.originalUrl || req?.path || '').split('?')[0];
  const seccion = ruta.includes('/soporte') ? 'soporte' : ruta.startsWith('/admin/nueva') || ruta.startsWith('/admin/usuarios') && req?.method === 'POST' && !/\/admin\/usuarios\/\d/.test(ruta) ? 'nueva' : ruta.startsWith('/admin') ? 'cuentas' : ruta.startsWith('/panel/cuenta') ? 'cuenta'
    : ruta.startsWith('/panel') ? 'negocios' : ruta.startsWith('/entrar') ? 'entrar' : ruta.startsWith('/registro') ? 'registro' : '';
  const inicial = esc(String(u?.nombre || u?.email || '?').trim().charAt(0).toUpperCase());
  const botonTema = (extra = '') => `<button type="button" class="boton-tema${extra}" data-tema-boton aria-label="Cambiar entre modo claro y oscuro" title="Modo claro / oscuro"><span class="ico-luna">${icono('luna')}</span><span class="ico-sol">${icono('sol')}</span></button>`;
  const marca = (href) => `<a class="marca" href="${href}">${logo3d(32)}<span class="marca-texto">ReviewMe<small>by StarTap</small></span></a>`;

  if (!u) {
    // Sin sesión (entrar, registro, portada): barra sencilla arriba
    return documento({ titulo: titulo === 'ReviewMe' ? 'ReviewMe by StarTap · Más reseñas en Google, quejas en privado' : `${titulo} · ReviewMe`, css: 'panel.css',
      scripts: ['panel.js', ...scripts], head: TEMA_INICIAL + head, indexable, descripcion, cuerpo: `
<header class="barra-sup publica">
  ${marca('/')}
  <nav class="menu-publico" aria-label="Menú principal">${anclas}
    <a class="menu-item${seccion === 'entrar' ? ' activo' : ''}" href="/entrar"${seccion === 'entrar' ? ' aria-current="page"' : ''}>${icono('entrar')}<span>Entrar</span></a>
    ${config.registroAbierto ? '<a class="menu-cta" href="/registro">Crear cuenta</a>' : ''}
    ${botonTema()}
  </nav>
</header>
<main class="contenido">${cuerpo}</main>` });
  }

  // Con sesión: barra superior de vidrio con pestañas (en celular las pestañas bajan y se vuelven la barra de abajo).
  // El indicador se desliza a la pestaña activa y se "comparte" entre páginas con View Transitions.
  const nuevos = u.superadmin ? soporteNuevos() : 0;
  const item = (clave, href, ico, etiqueta, extra = '') =>
    `<a class="menu-item${seccion === clave ? ' activo' : ''}" href="${href}"${seccion === clave ? ' aria-current="page"' : ''}><span class="menu-ico">${ico}${extra}</span><span class="etq">${etiqueta}</span></a>`;
  const items = u.superadmin
    ? item('cuentas', '/admin', icono('cuentas'), 'Clientes') + item('nueva', '/admin/nueva', icono('nueva'), 'Nueva cuenta')
      + item('soporte', '/admin/soporte', icono('soporte'), 'Soporte', nuevos ? `<span class="burbuja" aria-label="${nuevos} sin responder">${nuevos}</span>` : '')
    : item('negocios', '/panel', icono('negocios'), 'Mis negocios') + item('soporte', '/panel/soporte', icono('soporte'), 'Soporte');
  return documento({ titulo: `${titulo} · ReviewMe`, css: 'panel.css', scripts: ['panel.js', ...scripts], head: TEMA_INICIAL, cuerpo: `
<div class="app">
  <header class="barra-sup">
    ${marca(u.superadmin ? '/admin' : '/panel')}
    <span class="contexto">${u.superadmin ? 'Admin' : 'Panel'}</span>
    <nav class="lateral" aria-label="Menú principal">
      ${items}
      ${item('cuenta', '/panel/cuenta', icono('cuenta'), 'Mi cuenta')}
      <span class="indicador" aria-hidden="true"></span>
    </nav>
    <div class="saludo">
      ${botonTema()}
      <span class="avatar" aria-hidden="true">${inicial}</span><span class="saludo-txt">${esc(String(u.nombre || '').split(' ')[0] || 'Hola')}</span>
      <form class="salir" method="post" action="/salir">${csrf(req)}<button class="boton-salir" title="Cerrar sesión" aria-label="Cerrar sesión">${icono('salir')}</button></form>
    </div>
  </header>
  <main class="contenido">${avisoSuscripcion(req)}${cuerpo}</main>
</div>` });
}

// Aviso arriba del panel cuando la suscripción está por vencer o en días de gracia
function avisoSuscripcion(req) {
  const e = req?.suscripcion;
  if (!e) return '';
  if (e.estado === 'por_vencer') {
    return `<div class="aviso-pago">Tu suscripción vence ${e.dias === 0 ? '<b>hoy</b>' : `en <b>${e.dias} día${e.dias === 1 ? '' : 's'}</b>`} (${esc(fechaCorta(e.vence))}). Realiza tu pago para que tu link y tu QR sigan funcionando. <a href="/panel/soporte?tema=pago">¿Cómo pago? Contacta a soporte</a></div>`;
  }
  if (e.estado === 'gracia') {
    return `<div class="error"><b>Tu suscripción venció el ${esc(fechaCorta(e.vence))}.</b> Si no se registra tu pago, tu cuenta se suspende el ${esc(fechaCorta(e.suspendeEl))} y tu link y tu QR dejarán de funcionar. <a href="/panel/soporte?tema=pago">Contacta a soporte</a></div>`;
  }
  return '';
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fechaCorta = (f) => { const [y, m, d] = String(f).split('-').map(Number); return `${d} ${MESES[m - 1]} ${y}`; };

function suspendida(req, e, contacto) {
  return layout(req, 'Cuenta suspendida', `
<section class="angosto centro">
  <h1>Tu cuenta está suspendida</h1>
  ${e.manual ? '<p>Tu cuenta está pausada por el momento. Mientras tanto, el link y el código QR de tus negocios muestran "no disponible".</p>'
    : `<p>Tu suscripción venció el <b>${esc(fechaCorta(e.vence))}</b>. Mientras tanto, el link y el código QR de tus negocios muestran "no disponible".</p>`}
  <p>Tus negocios, calificaciones y quejas <b>están guardados</b>. En cuanto se reactive, todo vuelve a funcionar al instante.</p>
  ${config.suscripcion.contacto ? `<p class="tarjeta">Para pagar o reactivar tu cuenta: <b>${esc(contacto)}</b></p>` : '<p>Para pagar o reactivar tu cuenta, escríbenos:</p>'}
  ${botonesContacto('?tema=pago')}
</section>`);
}

const errores = (lista) => (lista?.length ? `<div class="error"><ul>${lista.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : '');
const plan = (u) => config.planes[u.plan] || config.planes.basico;
const limiteTxt = (n) => (n === Infinity ? 'ilimitados' : n);

// ---------- Cuenta ----------
function entrar({ error, email = '', registro }) {
  return layout(null, 'Entrar', `
<section class="angosto">
  <span class="angosto-logo">${logo3d(56)}</span>
  <p class="ceja">ReviewMe · Panel</p>
  <h1>Entrar</h1>
  ${errores(error ? [error] : [])}
  <form class="tarjeta" method="post" action="/entrar">
    <label>Correo<input type="email" name="email" required value="${esc(email)}" autocomplete="email"></label>
    <label>Contraseña<input type="password" name="password" required autocomplete="current-password"></label>
    <button class="primario">Entrar</button>
  </form>
  ${registro ? '<p class="nota">¿No tienes cuenta? <a href="/registro">Crea una</a></p>' : '<p class="nota">¿No tienes cuenta? Pídela a quien te vendió ReviewMe.</p>'}
</section>`);
}

function registro({ errores: e = [], valores = {}, primero }) {
  return layout(null, 'Crear cuenta', `
<section class="angosto">
  <span class="angosto-logo">${logo3d(56)}</span>
  <p class="ceja">ReviewMe · Panel</p>
  <h1>Crear cuenta</h1>
  ${primero ? '<p class="nota">Es la primera cuenta del sistema. Para que tenga permisos de administrador, usa el mismo correo que pusiste en SUPERADMIN_EMAIL.</p>' : ''}
  ${errores(e)}
  <form class="tarjeta" method="post" action="/registro">
    <label>Tu nombre<input name="nombre" required maxlength="100" value="${esc(valores.nombre)}" autocomplete="name"></label>
    <label>Correo<input type="email" name="email" required maxlength="150" value="${esc(valores.email)}" autocomplete="email"></label>
    <label>Contraseña (mínimo 8 caracteres)<input type="password" name="password" required minlength="8" autocomplete="new-password"></label>
    <button class="primario">Crear cuenta</button>
  </form>
  <p class="nota">¿Ya tienes cuenta? <a href="/entrar">Entra</a></p>
</section>`);
}

// Tarjeta de suscripción: periodo pagado (inicio → fin), días que quedan y cómo renovar
function tarjetaSuscripcion(req) {
  const u = req.usuario, p = plan(u), e = req.suscripcion || {};
  const per = PERIODOS[u.ciclo] || PERIODOS.mensual;
  const [txt, cls] = ESTADOS[e.estado] || ESTADOS.sin_vencimiento;
  let cuerpo;
  if (!u.pagado_hasta || e.estado === 'sin_vencimiento') {
    cuerpo = `<p class="nota">Tu cuenta no tiene fecha de vencimiento.</p>`;
  } else {
    const fin = u.pagado_hasta;
    const inicio = sumarMeses(fin, -per.meses);
    const total = Math.max(1, diasEntre(inicio, fin));
    const pasados = Math.min(total, Math.max(0, diasEntre(inicio, hoyISO())));
    const pct = Math.round((pasados / total) * 100);
    const resta = e.estado === 'gracia' ? `<b>Venció.</b> Tu cuenta se suspende el ${esc(fechaCorta(e.suspendeEl))} si no se registra tu pago.`
      : e.estado === 'suspendida' ? (e.manual ? 'Tu cuenta está suspendida.' : `<b>Venció el ${esc(fechaCorta(fin))}.</b>`)
      : e.dias === 0 ? '<b>Vence hoy.</b>' : `Te quedan <b>${e.dias} día${e.dias === 1 ? '' : 's'}</b>.`;
    cuerpo = `
      <div class="periodo">
        <div><small>Inicio del periodo</small><b>${esc(fechaCorta(inicio))}</b></div>
        <span class="flecha-periodo" aria-hidden="true">→</span>
        <div class="fin"><small>Vence</small><b>${esc(fechaCorta(fin))}</b></div>
      </div>
      <div class="avance${e.estado === 'activa' ? '' : ' ' + (e.estado === 'por_vencer' ? 'aviso' : 'alerta')}" role="img" aria-label="${pct}% del periodo usado"><i style="width:${pct}%"></i></div>
      <p class="resta">${resta}</p>`;
  }
  return `<div class="tarjeta suscripcion">
    <div class="tarjeta-cabeza"><h2>Tu suscripción</h2><span class="${cls}">${txt}</span></div>
    <dl class="susc-datos">
      <div><dt>Plan</dt><dd>${esc(p.nombre)} <small>· hasta ${limiteTxt(p.negocios)} negocio${p.negocios === 1 ? '' : 's'}</small></dd></div>
      <div><dt>Cobro</dt><dd>${esc(per.nombre)} <small>· cada ${esc(per.corto)}</small></dd></div>
    </dl>
    ${cuerpo}
    ${u.pagado_hasta ? `<a class="primario ancho" href="/panel/soporte?tema=pago">${icono('soporte')} Renovar o cambiar de plan</a>` : ''}
  </div>`;
}

function cuenta(req, { errores: e = [], ok }) {
  const u = req.usuario;
  const sop = config.soporte;
  return layout(req, 'Mi cuenta', `
<div class="titulo-fila"><div><p class="ceja">ReviewMe · Panel</p><h1>Mi cuenta</h1></div></div>
${errores(e)}${ok ? `<p class="ok">${esc(ok)}</p>` : ''}
<div class="cuenta-grid">
  <div>
    ${tarjetaSuscripcion(req)}
    <form class="tarjeta" method="post" action="/panel/cuenta">${csrf(req)}
      <h2>Cambiar contraseña</h2>
      <label>Contraseña actual<input type="password" name="actual" required autocomplete="current-password"></label>
      <label>Contraseña nueva (mínimo 8)<input type="password" name="nueva" required minlength="8" autocomplete="new-password"></label>
      <button class="primario">Guardar contraseña</button>
    </form>
  </div>
  <aside>
    <div class="tarjeta perfil">
      <span class="avatar grande" aria-hidden="true">${esc(String(u.nombre || '?').charAt(0).toUpperCase())}</span>
      <div><b>${esc(u.nombre)}</b><small>${esc(u.email)}</small></div>
    </div>
    <div class="tarjeta ayuda-soporte">
      <h2>¿Necesitas ayuda?</h2>
      <p class="nota">Dudas, pagos, cambios de plan o algo que no funciona. Te contestamos a tu correo.</p>
      <div class="contacto-soporte columna">
        <a class="primario" href="/panel/soporte">${icono('soporte')} Escribir a soporte</a>
        ${sop.whatsapp ? `<a class="secundario" href="${esc(linkWhatsApp(sop.whatsapp))}" target="_blank" rel="noopener">${icono('whatsapp')} WhatsApp ${esc(sop.whatsapp)}</a>` : ''}
        ${sop.email ? `<a class="secundario" href="mailto:${esc(sop.email)}">${icono('correo')} ${esc(sop.email)}</a>` : ''}
      </div>
    </div>
  </aside>
</div>`);
}

// ---------- Mis negocios ----------
// ---------- Piezas de los tableros (medidor, barras de la encuesta, origen de las visitas) ----------
const DIAS = ['domingos', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados'];
const horaTxt = (h) => { const f = (x) => `${((x + 11) % 12) + 1}`; return `${f(h)}–${f(h + 1)} ${h + 1 < 12 || h + 1 === 24 ? 'a. m.' : 'p. m.'}`; };
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
// Color del promedio: va cambiando poco a poco de rojo (1★) a naranja, amarillo, lima y verde (5★).
// Solo da el tono (--h); el CSS pone la luz según el modo claro u oscuro para que siempre se lea.
const tonoEstrellas = (v) => { const t = Math.max(0, Math.min(1, (Number(v) - 1) / 4)); return Math.round(Math.pow(t, 1.15) * 135); };
const promedioColor = (v, sufijo = '') => (v ? `<b class="prom" style="--h:${tonoEstrellas(v)}">${Number(v).toFixed(1)}${sufijo}</b>` : '<b>–</b>');
const reglaArcoiris = (v) => (v ? `<span class="arcoiris" aria-hidden="true"><i style="left:${Math.round(((Math.max(1, Math.min(5, v)) - 1) / 4) * 100)}%;--h:${tonoEstrellas(v)}"></i></span>` : '');
const miles = (n) => Number(n || 0).toLocaleString('es-MX');
function medidor(p, grande, chico, etiqueta) {
  return `<div class="medidor" style="--p:${Math.max(0, Math.min(100, p))}" role="img" aria-label="${esc(etiqueta)}"><div><b>${grande}</b><small>${chico}</small></div></div>`;
}
function embudo(s) {
  const base = Math.max(s.visitas, s.calificaciones, 1);
  const fila = (txt, n, extra, color) => `<div class="embudo-fila"><div><span>${txt}</span><b>${miles(n)}${extra}</b></div><i class="pista"><i style="width:${pct(n, base)}%;background:${color}"></i></i></div>`;
  return `<div class="embudo">
    ${fila('Entraron a la encuesta', s.visitas, '', 'var(--plata-2)')}
    ${fila('Calificaron', s.calificaciones, s.visitas ? ` · ${pct(s.calificaciones, s.visitas)}%` : '', 'var(--tenue)')}
    ${fila(`Se fueron a Google (${config.minEstrellasGoogle}–5★)`, s.google, '', 'var(--oro)')}
    ${fila('Dejaron queja', s.quejas, '', 'var(--rojo)')}
  </div>`;
}
const picoTxt = (s) => (s.horaPico === null ? 'Aún no hay calificaciones en este periodo.'
  : `Más actividad: ${horaTxt(s.horaPico)}${s.diaPico !== null ? ` · los ${DIAS[s.diaPico]}` : ''}`);
function origenes(s) {
  const tot = s.visitas;
  const f = (k, ico, txt) => `<div class="origen"><span class="origen-ico">${icono(ico)}</span><span>${txt}</span><i class="pista"><i style="width:${pct(s.origen[k], tot)}%"></i></i><b>${miles(s.origen[k])}</b></div>`;
  return `${f('qr', 'qr', 'Código QR')}${f('nfc', 'nfc', 'Tarjeta NFC')}${f('link', 'link', 'Link')}`;
}

// ---------- Inicio del dueño: tablero + sus negocios ----------
function inicio(req, negocios, s = null, { error } = {}) {
  const p = plan(req.usuario);
  const lleno = negocios.length >= p.negocios;
  const e = req.suscripcion || {};
  const conQuejas = negocios.find((n) => n.pendientes) || negocios[0];
  const tablero = negocios.length && s ? `
<section class="tablero">
  <div class="tarjeta glass medidor-card">
    <div class="tarjeta-cabeza"><h2>Se fueron a Google</h2><span class="pill">Últimos ${s.dias} días</span></div>
    <p class="nota">Clientes que calificaron con ${config.minEstrellasGoogle} o 5 estrellas</p>
    ${medidor(pct(s.google, s.calificaciones), `${pct(s.google, s.calificaciones)}%`, `${miles(s.google)} de ${miles(s.calificaciones)}`, `${pct(s.google, s.calificaciones)}% se fueron a Google`)}
    <div class="mini3">
      <div><b>${miles(s.visitas)}</b><span>Entraron</span></div>
      <div class="destacado"><b>${miles(s.calificaciones)}</b><span>Calificaron</span></div>
      <div>${promedioColor(s.promedio, '★')}<span>Promedio</span></div>
    </div>
  </div>
  <a class="tarjeta color-verde" href="/panel/negocios/${conQuejas.id}#quejas">
    <h2>Quejas pendientes</h2><span class="nota">Por revisar en tus negocios</span>
    <span class="cifra-grande">${s.pendientes}</span><span class="boton-blanco">Revisar →</span>
  </a>
  <a class="tarjeta glass" href="/panel/cuenta">
    <div class="tarjeta-cabeza"><h2>Tu suscripción</h2>${estadoPill(e.estado ? e : { estado: 'sin_vencimiento' })}</div>
    ${req.usuario.pagado_hasta && e.estado !== 'sin_vencimiento' ? `<p class="nota">Vence el <b>${esc(fechaCorta(req.usuario.pagado_hasta))}</b>${e.estado === 'activa' || e.estado === 'por_vencer' ? ` · te quedan ${e.dias} día${e.dias === 1 ? '' : 's'}` : ''}</p>` : '<p class="nota">Tu cuenta no tiene fecha de vencimiento.</p>'}
    <span class="enlace-flecha">Ver mi cuenta →</span>
  </a>
  <div class="tarjeta glass doble">
    <div class="tarjeta-cabeza"><h2>¿Por dónde entran?</h2><span class="pill">Visitas a tu encuesta</span></div>
    ${origenes(s)}
    <p class="nota">${picoTxt(s)}</p>
  </div>
</section>` : '';
  return layout(req, 'Mis negocios', `
<div class="titulo-fila">
  <div><p class="ceja">ReviewMe · Panel</p><h1>Mis negocios</h1>
  <p class="nota">Plan ${esc(p.nombre)} · ${negocios.length} de ${limiteTxt(p.negocios)} negocio${p.negocios === 1 ? '' : 's'}</p></div>
  ${lleno ? '<span class="nota">Llegaste al límite de tu plan. Para agregar más negocios, cambia de plan.</span>'
    : '<a class="primario" href="/panel/negocios/nuevo">+ Crear negocio</a>'}
</div>
${error ? `<div class="error">${esc(error)}</div>` : ''}
${tablero}
${negocios.length ? `<div class="rejilla">${negocios.map((n) => `
  <a class="tarjeta negocio" href="/panel/negocios/${n.id}">
    <span class="logo-p">${n.logo ? `<img src="/uploads/${esc(n.logo)}" alt="">` : '★'}</span>
    <span><b>${esc(n.nombre)}</b>${n.local ? `<span class="local-pill">${icono('ubicacion')} ${esc(n.local)}</span>` : ''}<br><small>${esc(urlNegocio(n))}</small></span>
    <span class="cifras"><span><b>${n.calificaciones}</b> calificaciones</span><span>${promedioColor(n.promedio, '★')} promedio</span>
    <span class="${n.pendientes ? 'rojo' : ''}"><b>${n.pendientes}</b> quejas pendientes</span></span>
  </a>`).join('')}</div>`
  : '<div class="tarjeta vacio"><h2>Aún no tienes negocios</h2><p>Crea el primero: sube tu logo, pega la URL de tu perfil de Google y recibe tu link para compartir.</p></div>'}`);
}

// ---------- Crear / editar negocio (página 9) ----------
function formNegocio(req, { negocio: n = {}, errores: e = [], nuevo }) {
  const c = (campo, def) => esc(n[campo] || def);
  const dueno = correos.fijoDe(req.usuario);
  const extra = n.correo2 !== undefined ? n.correo2 : correos.extraDe(n.correo, dueno);
  const color = (campo, def, etiqueta) =>
    `<label class="color"><input type="color" name="${campo}" value="${c(campo, def)}"><span>${etiqueta}</span></label>`;
  const subida = (campo, ayuda, actual) => `
    <label class="subida">${actual ? `<img src="/uploads/${esc(actual)}" alt="">` : '<span class="flecha">⇧</span>'}
      <input type="file" name="${campo}" accept="image/png,image/jpeg,image/webp,image/svg+xml"><small>${ayuda}</small></label>`;
  return layout(req, nuevo ? 'Crear negocio' : 'Editar negocio', `
<section class="con-ayuda">
  <div class="titulo-fila">
    <div><p class="ceja">ReviewMe · Panel</p><h1>${nuevo ? 'Crear negocio' : 'Editar negocio'}</h1>
    <p class="nota">Agrega tu marca y crea embudos de reseñas para compartir</p></div>
    <a class="secundario" href="${nuevo ? '/panel' : `/panel/negocios/${n.id}`}">← Volver al panel</a>
  </div>
  ${errores(e)}
  ${req.query?.duplicado ? `<div class="exito"><b>Listo, se creó una copia.</b> Ya tiene el logo, los colores y la encuesta. Solo cambia el <b>local o sucursal</b> y pega el <b>link de reseñas de Google de este local</b>, y guarda.</div>` : ''}
  <div class="form-y-ayuda">
  <form class="tarjeta" method="post" action="${nuevo ? '/panel/negocios' : `/panel/negocios/${n.id}`}" enctype="multipart/form-data">${csrf(req)}
    <div class="dos">
      <div><span class="etq">Logo del negocio</span>${subida('logo', 'PNG, JPG o SVG', n.logo)}</div>
      <div><span class="etq">Banner</span>${subida('banner', '800×400 px', n.banner)}</div>
    </div>
    <div class="dos"><label>Nombre del negocio<input name="nombre" required maxlength="80" placeholder="Nombre de tu negocio" value="${c('nombre', '')}"></label>
    <label>Local o sucursal <span class="suave">(opcional)</span><input name="local" maxlength="60" placeholder="Ej. Av. Universidad" value="${c('local', '')}"></label></div>
    <fieldset class="correos">
      <legend>¿A quién le llegan las quejas?</legend>
      <div class="lista-correos">
        <div class="campo"><span class="etq">Correo principal</span>
          <span class="correo-fijo">${icono('correo')} <span>${esc(dueno)}</span> <i>Fijo</i></span></div>
        <label>Correo adicional (opcional)<input type="email" name="correo2" maxlength="150" placeholder="encargado@ejemplo.com" value="${esc(extra)}"></label>
      </div>
    </fieldset>
    <label class="resaltado">URL del perfil de Google<input type="url" name="google_url" required placeholder="https://g.page/tu-negocio" value="${c('google_url', '')}"></label>
    <span class="etq">Colores de marca</span>
    <div class="colores">${color('color_principal', '#2563eb', 'Principal')}${color('color_secundario', '#f97316', 'Secundario')}</div>
    <span class="etq">Colores de fondo</span>
    <div class="colores">${color('color_fondo', '#d6d3d1', 'Fondo')}${color('color_tarjeta', '#ffffff', 'Tarjeta')}${color('color_estrellas', '#f4f4f5', 'Estrellas')}</div>
    <span class="etq">Formulario para 1 a 3 estrellas</span>
    <div class="opciones-tipo">
      <label><input type="radio" name="tipo_encuesta" value="sencilla"${n.tipo_encuesta !== 'restaurante' ? ' checked' : ''}>
        <span><b>Sencillo</b><small>Opinión, correo y teléfono. Para cualquier negocio.</small></span></label>
      <label><input type="radio" name="tipo_encuesta" value="restaurante"${n.tipo_encuesta === 'restaurante' ? ' checked' : ''}>
        <span><b>Restaurante</b><small>En 1 pantalla: sucursal, qué pasó, salud y contacto. Detalles opcionales.</small></span></label>
    </div>
    <label data-si-tipo>Sucursales (una por línea, opcional)<textarea name="sucursales" rows="3" placeholder="Sucursal Centro&#10;Sucursal Norte">${esc((n.sucursales || []).join('\n'))}</textarea></label>
    <button class="primario ancho">${nuevo ? '+ Crear negocio' : 'Guardar cambios'}</button>
    ${nuevo ? '<p class="nota centro">Al crearlo, recibes un link para compartir tu embudo de reseñas</p>' : ''}
  </form>
  <aside class="ayuda-lateral" aria-label="Ayuda">
    <div class="ayuda-bloque">
      <h3>${icono('correo')} ¿A quién le llegan las quejas?</h3>
      <p>Siempre al <b>correo fijo de tu cuenta</b> (${esc(dueno)}). Está fijo para que nadie, ni un empleado con acceso al panel, pueda desviar las quejas. Si hay que cambiarlo, pídelo en Soporte.</p>
      <p>Si quieres, agrega <b>un correo más</b> (un encargado o socio). Los dos reciben el mismo aviso al mismo tiempo.</p>
    </div>
    <div class="ayuda-bloque">
      <h3>${icono('ubicacion')} ¿Tienes varios locales?</h3>
      <p>Crea <b>un negocio por local</b>, cada uno con su link de Google. En <b>Local o sucursal</b> pon cómo lo identificas (ej. Av. Universidad). Usa «Duplicar para otro local» para no subir el logo otra vez.</p>
    </div>
    <div class="ayuda-bloque">
      <h3>${icono('estrella')} URL de Google</h3>
      <p>Abre tu Perfil de Empresa en Google, toca <b>«Pedir reseñas»</b> y copia el enlace. Ahí llegan los clientes que califican con 4 o 5 estrellas.</p>
    </div>
    <div class="ayuda-bloque">
      <h3>${icono('imagen')} Logo, banner y colores</h3>
      <p>Se muestran en la página que ve tu cliente. Usa el logo en PNG o SVG y un banner de unos 800×400 px.</p>
    </div>
    <div class="ayuda-bloque">
      <h3>${icono('negocios')} Formulario de 1 a 3 estrellas</h3>
      <p><b>Sencillo:</b> opinión y datos de contacto. <b>Restaurante:</b> además pregunta la sucursal y qué salió mal.</p>
      <p>Si dejas las sucursales vacías, no se pregunta la sucursal.</p>
    </div>
  </aside>
  </div>
</section>`);
}

// ---------- Detalle de un negocio ----------
function negocio(req, n, { resumen: r, quejas, qrDataUrl, creado, prueba, stats: s = null }) {
  const link = urlNegocio(n);
  const barras = [5, 4, 3, 2, 1].map((i) => {
    const pct = r.total ? Math.round((r.dist[i] / r.total) * 100) : 0;
    return `<div class="barra"><span>${i} ★</span><div><i style="width:${pct}%;--h:${tonoEstrellas(i)}"></i></div><span>${r.dist[i]}</span></div>`;
  }).join('');
  const filasQ = quejas.map((q) => {
    const d = q.datos;
    const texto = q.tipo === 'sencilla' ? d.opinion : d.que_paso;
    return `<tr class="${q.estado === 'pendiente' ? 'pendiente' : ''}">
      <td>${fecha(q.creada_en)}</td>
      <td class="est">${estrellasTexto(q.estrellas)}</td>
      <td>${esc(q.nombre || q.correo || q.telefono || '')}${q.urgente ? ' <span class="urgente">URGENTE</span>' : ''}${q.alerta_enviada ? '' : '<br><small class="rojo">Aviso no enviado</small>'}</td>
      <td class="corto">${esc(String(texto || '').slice(0, 120))}</td>
      <td>${q.estado === 'pendiente' ? '<span class="pill">Pendiente</span>' : '<span class="pill ok">Atendida</span>'}</td>
      <td><a href="/panel/quejas/${q.id}">Ver</a></td></tr>`;
  }).join('');
  return layout(req, nombreCompleto(n), `
${prueba ? `<div class="${prueba.ok ? 'exito' : 'error'}">${esc(prueba.msg)}</div>` : ''}
${!smtpListo ? `<div class="error"><b>Los correos de quejas no se están enviando.</b> Falta configurar el correo en el archivo <code>.env</code> o en las variables del servidor
  (RESEND_API_KEY, o SMTP_HOST, SMTP_USER y SMTP_PASS) y reiniciar. Mientras tanto, las quejas sí se guardan aquí en la bandeja.</div>` : ''}
${(() => {
  const sinAviso = quejas.filter((q) => !q.alerta_enviada).length;
  return sinAviso && smtpListo ? `<div class="aviso-pago fila-aviso"><span><b>${sinAviso} aviso${sinAviso > 1 ? 's' : ''} de queja no se ${sinAviso > 1 ? 'pudieron' : 'pudo'} enviar.</b>
    Se reintentan solos cada hora, o reenvíalos ya a <b>${esc(correos.texto(n.correo))}</b>.</span>
    <form method="post" action="/panel/negocios/${n.id}/reenviar-avisos">${csrf(req)}<button class="primario">Reenviar ${sinAviso > 1 ? 'todos' : 'aviso'}</button></form></div>` : '';
})()}
${creado ? '<div class="exito"><b>¡Listo! Tu negocio ya está creado.</b> Copia tu link y empieza a compartirlo por correo, WhatsApp o con el código QR.</div>' : ''}
<div class="titulo-fila">
  <div class="con-logo"><span class="logo-p grande">${n.logo ? `<img src="/uploads/${esc(n.logo)}" alt="">` : '★'}</span>
    <div><p class="ceja">${n.tipo_encuesta === 'restaurante' ? 'Encuesta de restaurante' : 'Formulario sencillo'}</p><h1>${esc(n.nombre)}</h1>
    ${n.local ? `<span class="local-pill grande">${icono('ubicacion')} ${esc(n.local)}</span>` : ''}</div></div>
  <div class="botones-fila">
    <form method="post" action="/panel/negocios/${n.id}/duplicar">${csrf(req)}<button class="secundario" title="Crea otro negocio con el mismo logo, colores y encuesta">Duplicar para otro local</button></form>
    <a class="secundario" href="/panel/negocios/${n.id}/editar">Editar negocio</a>
  </div>
</div>

<section class="tarjeta link-caja">
  <div class="qr"><img src="${qrDataUrl}" alt="Código QR del link" width="150" height="150"></div>
  <div>
    <span class="etq">Tu link para compartir</span>
    <div class="copiar"><input readonly value="${esc(link)}" id="link"><button type="button" class="primario" data-copiar="link">Copiar</button></div>
    <label class="link-nfc">Link para grabar en tus tarjetas NFC <small>Así sabes cuántos entran por la tarjeta y cuántos por el QR.</small>
      <span class="copiar"><input readonly value="${esc(urlNegocio(n, 'nfc'))}" id="link-nfc"><button type="button" class="secundario" data-copiar="link-nfc">Copiar</button></span></label>
    <p class="acciones"><a href="${esc(link)}" target="_blank">Abrir el link</a> · <a href="/panel/negocios/${n.id}/qr.png">Descargar QR (PNG)</a> · <a href="/panel/negocios/${n.id}/quejas.csv">Exportar quejas (CSV)</a></p>
    <form class="en-linea" method="post" action="/panel/negocios/${n.id}/probar-correo">${csrf(req)}
      <button class="secundario">Enviar correo de prueba</button><span class="nota">a ${esc(correos.texto(n.correo))}</span></form>
  </div>
</section>

<div class="kpis">
  ${s ? `<div class="kpi"><b>${miles(s.visitas)}</b><span>Entraron (${s.dias} días)</span></div>` : ''}
  <div class="kpi"><b>${r.total}</b><span>Calificaciones</span></div>
  <div class="kpi kpi-prom">${promedioColor(r.promedio, '★')}<span>Promedio</span>${reglaArcoiris(r.promedio)}</div>
  <div class="kpi"><b>${r.google}</b><span>Enviados a Google (${config.minEstrellasGoogle}–5★)</span></div>
  <div class="kpi ${r.pendientes ? 'alerta' : ''}"><b>${r.pendientes}</b><span>Quejas pendientes${r.urgentes ? ` · ${r.urgentes} urgente${r.urgentes > 1 ? 's' : ''}` : ''}</span></div>
</div>

<div class="dos-col">
  <section class="tarjeta"><h2>Calificaciones</h2>${barras}</section>
  <section class="tarjeta"><h2>Cómo funciona tu link</h2>
    <p>Con <b>${config.minEstrellasGoogle} o 5 estrellas</b>, tu cliente va directo a tu perfil de Google para publicar su reseña.</p>
    <p>Con <b>1 a ${config.minEstrellasGoogle - 1} estrellas</b>, contesta el ${n.tipo_encuesta === 'restaurante' ? 'formulario de queja (menos de un minuto)' : 'formulario de opinión'} y te llega por correo a <b>${esc(correos.texto(n.correo))}</b>.</p>
  </section>
</div>

${s ? `<section class="tarjeta"><h2>Encuesta en los últimos ${s.dias} días</h2><div class="dos-col sin-margen">${embudo(s)}<div>${origenes(s)}<p class="nota">${picoTxt(s)}</p></div></div></section>` : ''}

<section class="tarjeta" id="quejas">
  <h2>Bandeja de quejas</h2>
  ${quejas.length ? `<div class="tabla"><table class="stack">
    <thead><tr><th>Fecha</th><th>Calificación</th><th>Cliente</th><th>Comentario</th><th>Estado</th><th></th></tr></thead>
    <tbody>${filasQ}</tbody></table></div>` : '<p class="nota">Aún no hay quejas. Cuando alguien califique con 1 a 3 estrellas, aparecerá aquí.</p>'}
</section>`);
}

// ---------- Detalle de una queja ----------
function queja(req, n, q, aviso) {
  const d = q.datos;
  const tel = String(q.telefono || '').replace(/\D/g, '');
  const wa = tel ? `https://wa.me/${tel.length === 10 ? '52' + tel : tel}` : '';
  return layout(req, `Queja de ${q.nombre || q.correo || q.telefono || 'un cliente'}`, `
<section class="medio">
  <a class="volver" href="/panel/negocios/${n.id}">← ${esc(nombreCompleto(n))}</a>
  <div class="titulo-fila">
    <div><p class="ceja">${fecha(q.creada_en)} · <span class="est">${estrellasTexto(q.estrellas)}</span></p>
      <h1>${esc(q.nombre || q.correo || q.telefono || 'Cliente')}${q.urgente ? ' <span class="urgente">URGENTE</span>' : ''}</h1></div>
    <form method="post" action="/panel/quejas/${q.id}/estado">${csrf(req)}
      <input type="hidden" name="estado" value="${q.estado === 'pendiente' ? 'atendida' : 'pendiente'}">
      <button class="${q.estado === 'pendiente' ? 'primario' : 'secundario'}">${q.estado === 'pendiente' ? 'Marcar como atendida' : 'Regresar a pendiente'}</button>
    </form>
  </div>
  ${aviso ? `<div class="${aviso.ok ? 'exito' : 'error'}">${esc(aviso.msg)}</div>` : ''}
  <div class="nota fila-aviso"><span>Correo al dueño: ${q.alerta_enviada ? '<b>enviado</b>' : `<b class="rojo">no enviado</b>${q.alerta_error ? ` · ${esc(q.alerta_error)}` : ''}`}</span>
    <form method="post" action="/panel/quejas/${q.id}/reenviar">${csrf(req)}<button class="secundario">${q.alerta_enviada ? 'Enviar de nuevo' : 'Reenviar aviso'}</button></form></div>
  ${q.urgente ? '<div class="error">Este cliente dice que alguien se sintió mal después de comer. Contáctalo hoy mismo.</div>' : ''}
  <div class="contacto">
    ${q.correo ? `<a class="secundario" href="mailto:${esc(q.correo)}">Correo: ${esc(q.correo)}</a>` : ''}
    ${wa ? `<a class="secundario" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp: ${esc(q.telefono)}</a>` : ''}
    ${tel ? `<a class="secundario" href="tel:${esc(tel)}">Llamar</a>` : ''}
    ${d.medio ? `<span class="nota">Prefiere: <b>${esc(d.medio)}</b></span>` : ''}
  </div>
  <dl class="tarjeta datos">${resumenTexto(q).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
  ${q.foto ? `<div class="tarjeta"><h2>Foto</h2><img class="foto" src="/panel/quejas/${q.id}/foto" alt="Foto que subió el cliente"></div>` : ''}
</section>`);
}

// ---------- Superadmin ----------
const ESTADOS = {
  sin_vencimiento: ['Sin vencimiento', 'pill'],
  activa: ['Activa', 'pill ok'],
  por_vencer: ['Por vencer', 'pill aviso'],
  gracia: ['Vencida (gracia)', 'pill alerta'],
  suspendida: ['Suspendida', 'pill alerta'],
};

const { PERIODOS, sumarMeses, diasEntre, hoy: hoyISO } = require('../lib/suscripcion');
const { MOTIVOS_BAJA, CUANDO_BAJA } = require('../lib/baja');
const CICLOS = Object.fromEntries(Object.entries(PERIODOS).map(([k, p]) => [k, p.nombre]));
const avisoTxt = (k) => (k === 'anual' ? config.suscripcion.diasAvisoAnual : k === 'trimestral' ? config.suscripcion.diasAvisoTrimestral : config.suscripcion.diasAviso);
const nombrePlan = (k) => esc(config.planes[k]?.nombre || k);
const opcionesPlan = (actual) => Object.entries(config.planes)
  .map(([k, p]) => `<option value="${k}"${k === actual ? ' selected' : ''}>${esc(p.nombre)} · ${limiteTxt(p.negocios)} negocio${p.negocios === 1 ? '' : 's'}</option>`).join('');
const inicialDe = (u) => esc(String(u.nombre || u.email || '?').trim().charAt(0).toUpperCase());
const hace = (s) => {
  if (!s) return 'Nunca ha entrado';
  const dias = Math.floor((Date.now() - new Date(String(s).replace(' ', 'T') + 'Z').getTime()) / 864e5);
  return dias <= 0 ? 'Entró hoy' : dias === 1 ? 'Entró ayer' : `Entró hace ${dias} días`;
};
// Texto corto del vencimiento: "en 12 días", "hoy", "hace 3 días"
function venceTxt(e) {
  if (e.estado === 'sin_vencimiento') return '<span class="suave">No vence</span>';
  const f = esc(fechaCorta(e.vence));
  if (e.estado === 'activa' || e.estado === 'por_vencer') return `${f}<small>${e.dias === 0 ? 'vence hoy' : `en ${e.dias} día${e.dias === 1 ? '' : 's'}`}</small>`;
  if (e.estado === 'gracia') return `${f}<small>se suspende en ${e.dias} día${e.dias === 1 ? '' : 's'}</small>`;
  if (e.manual) return '<span class="suave">—</span><small>suspendida a mano</small>';
  return `${f}<small>suspendida</small>`;
}
const estadoPill = (e) => { const [txt, cls] = ESTADOS[e.estado]; return `<span class="${cls}">${txt}</span>`; };
const grupoEstado = (e) => (e.estado === 'gracia' || e.estado === 'suspendida' ? 'vencidas' : e.estado === 'por_vencer' ? 'por_vencer' : 'activas');

// ---------- Admin: lista de clientes ----------
function adminClientes(req, usuarios, { ok, stats: s = null } = {}) {
  const n = (f) => usuarios.filter(f).length;
  const vencidas = n((u) => ['gracia', 'suspendida'].includes(u.suscripcion.estado));
  const negocios = usuarios.reduce((t, u) => t + u.negocios, 0);
  const calif30 = usuarios.reduce((t, u) => t + (u.calificaciones_30d || 0), 0);
  const filtros = [['todos', 'Todos', usuarios.length], ['activas', 'Al corriente', n((u) => grupoEstado(u.suscripcion) === 'activas')],
    ['por_vencer', 'Por vencer', n((u) => u.suscripcion.estado === 'por_vencer')], ['vencidas', 'Vencidas', vencidas],
    ['anual', 'Anuales', n((u) => u.ciclo === 'anual')]];
  return layout(req, 'Clientes', `
<div class="titulo-fila">
  <div><p class="ceja">ReviewMe · Admin</p><h1>Clientes</h1><p class="nota">Quién está usando ReviewMe y cómo va su suscripción.</p></div>
  <a class="primario" href="/admin/nueva">+ Nueva cuenta</a>
</div>
${ok ? `<p class="ok">${esc(ok)}</p>` : ''}
${(() => {
  const alDia = n((u) => ['activa', 'sin_vencimiento', 'por_vencer'].includes(u.suscripcion.estado));
  const porVencer = n((u) => u.suscripcion.estado === 'por_vencer');
  const nuevos = soporteNuevos();
  return `<section class="tablero admin">
  <div class="tarjeta glass">
    <div class="tarjeta-cabeza"><h2>Cuentas al día</h2><span class="pill">${usuarios.length} cliente${usuarios.length === 1 ? '' : 's'}</span></div>
    <div class="medidor-fila">${medidor(pct(alDia, usuarios.length), `${pct(alDia, usuarios.length)}%`, 'al día', `${pct(alDia, usuarios.length)}% de las cuentas al día`)}
      <ul class="lista-datos"><li><b>${alDia}</b> de ${usuarios.length} pagadas</li><li><b class="amarillo">${porVencer}</b> por vencer</li><li><b class="rojo">${vencidas}</b> vencidas o suspendidas</li><li><b>${negocios}</b> negocios en total</li></ul></div>
  </div>
  <div class="tarjeta glass">
    <div class="tarjeta-cabeza"><h2>Encuestas (${s ? s.dias : 30} días)</h2><span class="pill">Todos los negocios</span></div>
    ${s ? embudo(s) : `<p class="nota">${calif30} calificaciones en los últimos 30 días.</p>`}
    ${s ? `<p class="nota">${picoTxt(s)}</p>` : ''}
  </div>
  <a class="tarjeta color-verde" href="/admin/soporte">
    <h2>Mensajes de soporte</h2><span class="nota">Nuevos sin responder</span>
    <span class="cifra-grande">${nuevos}</span><span class="boton-blanco">Ver mensajes →</span>
  </a>
</section>`;
})()}
<section class="tarjeta clientes" data-clientes>
  <div class="clientes-herramientas">
    <label class="buscador"><span class="sr">Buscar cliente</span><input type="search" placeholder="Buscar por nombre o correo" data-buscar-cliente></label>
    <div class="filtros" role="group" aria-label="Filtrar clientes">${filtros.map(([k, t, c], i) =>
      `<button type="button" class="filtro${i === 0 ? ' activo' : ''}" data-filtro="${k}" aria-pressed="${i === 0}">${t} <span>${c}</span></button>`).join('')}</div>
  </div>
  ${usuarios.length ? `<div class="lista-clientes">
  <div class="fila-cliente encabezado" aria-hidden="true"><span>Cliente</span><span>Plan</span><span>Uso</span><span>Vence</span><span>Estado</span><span></span></div>
  ${usuarios.map((u) => `<a class="fila-cliente" href="/admin/clientes/${u.id}" data-texto="${esc(`${u.nombre} ${u.email}`.toLowerCase())}" data-grupo="${grupoEstado(u.suscripcion)}" data-ciclo="${esc(u.ciclo || 'mensual')}">
    <span class="cli"><span class="avatar grande" aria-hidden="true">${inicialDe(u)}</span><span><b>${esc(u.nombre)}</b><small>${esc(u.email)}</small></span></span>
    <span class="dato"><b>${nombrePlan(u.plan)}</b><small>${CICLOS[u.ciclo] || 'Mensual'}</small></span>
    <span class="dato"><b>${u.negocios} negocio${u.negocios === 1 ? '' : 's'}</b><small>${u.calificaciones} calificaciones${u.pendientes ? ` · <i class="rojo">${u.pendientes} pendiente${u.pendientes === 1 ? '' : 's'}</i>` : ''}</small></span>
    <span class="dato">${venceTxt(u.suscripcion)}</span>
    <span>${estadoPill(u.suscripcion)}</span>
    <span class="flecha-fila" aria-hidden="true">›</span>
  </a>`).join('')}
  <p class="vacio-filtro" hidden>Ningún cliente coincide con la búsqueda.</p>
  </div>` : '<div class="vacio"><h2>Aún no tienes clientes</h2><p>Crea la primera cuenta y mándale su acceso.</p><a class="primario" href="/admin/nueva">+ Nueva cuenta</a></div>'}
</section>
<p class="nota centro">El cobro se hace fuera del sistema: cuando un cliente te pague, entra a su ficha y registra el pago. Si llega su fecha sin pago, tiene ${config.suscripcion.diasGracia} día(s) de gracia y luego se suspende solo. <a href="/panel">Tus negocios de prueba</a></p>`);
}

// ---------- Admin: ficha de un cliente ----------
function adminCliente(req, u, negocios, { errores: e = [], ok, codigo = '', reinicio = {}, codigos = {}, siPaga = '' } = {}) {
  const est = u.suscripcion;
  const ciclo = PERIODOS[u.ciclo] ? u.ciclo : 'mensual';
  const resumenVence = est.manual ? 'La suspendiste a mano. Su link y su QR muestran "no disponible" hasta que la reactives.'
    : est.estado === 'sin_vencimiento' ? 'Esta cuenta no vence.'
    : est.estado === 'suspendida' ? `Venció el ${esc(fechaCorta(est.vence))}. Su link y su QR muestran "no disponible".`
    : est.estado === 'gracia' ? `Venció el ${esc(fechaCorta(est.vence))}; se suspende el ${esc(fechaCorta(est.suspendeEl))}.`
    : `Pagado hasta el <b>${esc(fechaCorta(est.vence))}</b> (${est.dias === 0 ? 'vence hoy' : `faltan ${est.dias} día${est.dias === 1 ? '' : 's'}`}).`;
  return layout(req, u.nombre, `
<a class="volver" href="/admin">← Clientes</a>
${errores(e)}${ok ? `<p class="ok">${esc(ok)}</p>` : ''}
<div class="ficha-cabeza">
  <span class="avatar enorme" aria-hidden="true">${inicialDe(u)}</span>
  <div><h1>${esc(u.nombre)}</h1><p class="nota">${esc(u.email)} · Cliente desde ${fecha(u.creado_en, false)} · ${hace(u.ultimo_acceso)}</p></div>
  ${estadoPill(est)}
</div>
<div class="dos-col">
  <section class="tarjeta">
    <h2>Suscripción</h2>
    <p class="vence-grande">${resumenVence}</p>
    <p class="nota">Plan <b>${nombrePlan(u.plan)}</b> · Pago <b>${CICLOS[ciclo].toLowerCase()}</b></p>
    <form class="registrar-pago" method="post" action="/admin/usuarios/${u.id}/pago">${csrf(req)}
      <p class="nota">Al registrar el pago suma <b>${PERIODOS[ciclo].corto}</b> y queda pagado hasta el <b>${esc(fechaCorta(siPaga))}</b>.</p>
      <label>Para registrarlo, escribe este código: <span class="codigo">${esc(codigos.pago)}</span>
        <input name="confirmar" inputmode="numeric" autocomplete="off" maxlength="4" required></label>
      <label class="check"><input type="checkbox" name="avisar" value="1" checked> Enviarle comprobante por correo <small>(gasta 1 correo de Resend)</small></label>
      <button class="primario ancho">Registrar pago (+${PERIODOS[ciclo].corto})</button></form>
    <details class="mas">
      <summary>Cambiar la fecha de vencimiento a mano</summary>
      <div class="explica">
        <p><b>¿Para qué sirve?</b> Para poner tú la fecha exacta en que vence la cuenta, <b>sin sumar meses</b>.</p>
        <ul>
          <li>Le regalaste unos días o una semana.</li>
          <li>Pagó por un tiempo distinto a 1 mes, 3 meses o 1 año.</li>
          <li>Quieres que venza el mismo día que su fecha de pago.</li>
        </ul>
        <p>Si la dejas <b>vacía</b>, la cuenta <b>nunca vence</b> (para cuentas de prueba o de cortesía).</p>
      </div>
      <form method="post" action="/admin/usuarios/${u.id}/vence">${csrf(req)}
        <label>Nueva fecha de vencimiento<input type="date" name="pagado_hasta" value="${esc(u.pagado_hasta || '')}"></label>
        <label>Para confirmar, escribe este código: <span class="codigo">${esc(codigos.vence)}</span>
          <input name="confirmar" inputmode="numeric" autocomplete="off" maxlength="4" required></label>
        <label class="check"><input type="checkbox" name="avisar" value="1" checked> Enviarle comprobante por correo <small>(gasta 1 correo de Resend)</small></label>
        <button class="secundario">Guardar fecha</button></form>
    </details>
    <details class="mas reiniciar">
      <summary>Reiniciar suscripción desde hoy…</summary>
      <p class="nota">Borra el periodo que tenía${u.pagado_hasta ? ` (hasta el ${esc(fechaCorta(u.pagado_hasta))})` : ''} y empieza uno nuevo <b>desde hoy</b>. Úsalo si te equivocaste al registrar pagos.</p>
      <form method="post" action="/admin/usuarios/${u.id}/reiniciar">${csrf(req)}
        <div class="opciones-plan">${Object.entries(PERIODOS).map(([k, p]) => `<label class="opcion"><input type="radio" name="periodo" value="${k}"${k === ciclo ? ' checked' : ''}>
          <span><b>${p.corto}</b><small>Hoy → ${esc(fechaCorta(reinicio[k]))}</small></span></label>`).join('')}</div>
        <label>Para confirmar, escribe este código: <span class="codigo">${esc(codigo)}</span>
          <input name="confirmar" inputmode="numeric" autocomplete="off" maxlength="4" required></label>
        <label class="check"><input type="checkbox" name="avisar" value="1" checked> Enviarle comprobante por correo <small>(gasta 1 correo de Resend)</small></label>
        <button class="secundario aviso-btn">Reiniciar suscripción</button>
      </form>
    </details>
  </section>
  <section class="tarjeta">
    <h2>Plan y forma de pago</h2>
    <form method="post" action="/admin/usuarios/${u.id}/plan" data-autoguardar>${csrf(req)}
      <label>Plan<select name="plan">${opcionesPlan(u.plan)}</select></label>
      <fieldset class="opciones-ciclo"><legend>Cobro</legend>
        ${Object.entries(PERIODOS).map(([k, p]) => `<label class="opcion"><input type="radio" name="ciclo" value="${k}"${k === ciclo ? ' checked' : ''}>
          <span><b>${p.nombre}</b><small>Cada pago suma ${p.corto}. Aviso ${avisoTxt(k)} días antes.</small></span></label>`).join('')}
      </fieldset>
      <p class="nota guardado-solo">Los cambios se guardan solos y el botón de pago se ajusta.</p>
      <button class="secundario sin-js">Guardar cambios</button>
    </form>
  </section>
</div>
<section class="tarjeta">
  <h2>Negocios <span class="suave">(${negocios.length} de ${limiteTxt(config.planes[u.plan]?.negocios ?? 1)})</span></h2>
  ${negocios.length ? `<div class="lista-negocios-admin">${negocios.map((x) => `
    <div class="negocio-admin">
      <span class="logo-p">${x.logo ? `<img src="/uploads/${esc(x.logo)}" alt="">` : '★'}</span>
      <span><b>${esc(nombreCompleto(x))}</b><a href="${esc(urlNegocio(x))}" target="_blank" rel="noopener">${esc(urlNegocio(x).replace(/^https?:\/\//, ''))}</a></span>
      <span class="dato"><b>${x.calificaciones}</b><small>calificaciones</small></span>
      <span class="dato">${promedioColor(x.promedio, '★')}<small>promedio</small></span>
      <span class="dato"><b class="${x.pendientes ? 'rojo' : ''}">${x.pendientes}</b><small>quejas pendientes</small></span>
      <span class="correos-negocio">${icono('correo')} ${esc(correos.texto(x.correo))}</span>
    </div>`).join('')}</div>` : '<p class="nota">Todavía no crea ningún negocio.</p>'}
</section>
<section class="tarjeta">
  <h2>Correo fijo de quejas</h2>
  <p class="nota">Todas sus quejas llegan siempre a este correo, en todos sus negocios. El cliente no lo puede cambiar; cada negocio puede tener además 1 correo adicional (por ejemplo, el de esa sucursal).</p>
  <form class="fila-form" method="post" action="/admin/usuarios/${u.id}/correo-quejas">${csrf(req)}
    <label>Correo fijo<input type="email" name="correo_quejas" maxlength="150" value="${esc(u.correo_quejas || '')}" placeholder="${esc(u.email)} (el de su cuenta)"></label>
    <button class="secundario">Guardar correo</button>
  </form>
  <p class="nota">Ahora: <b>${esc(correos.fijoDe(u))}</b>${u.correo_quejas ? '' : ' (el correo con el que entra)'}. Déjalo vacío para usar el de su cuenta.</p>
</section>
<section class="tarjeta zona-peligro">
  <h2>Suspender o eliminar</h2>
  <div class="acciones-peligro">
    <div>
      <b>${u.suspendido ? 'Reactivar cuenta' : 'Suspender cuenta'}</b>
      <p class="nota">${u.suspendido ? 'Vuelve a funcionar su panel, su link y su QR al instante.'
        : 'Pausa su panel, su link y su QR ("no disponible"). No se borra nada y la puedes reactivar cuando quieras.'}</p>
      <form method="post" action="/admin/usuarios/${u.id}/suspender">${csrf(req)}<input type="hidden" name="suspender" value="${u.suspendido ? '0' : '1'}">
        <label class="check"><input type="checkbox" name="avisar" value="1" checked> Avisarle por correo <small>(gasta 1 correo de Resend)</small></label>
        <button class="${u.suspendido ? 'primario' : 'secundario aviso-btn'}">${u.suspendido ? 'Reactivar cuenta' : 'Suspender cuenta'}</button></form>
    </div>
    <div>
      <b>Poner estadísticas en 0</b>
      <p class="nota">Borra visitas, calificaciones y quejas de ${negocios.length === 1 ? 'su negocio' : `sus ${negocios.length} negocios`}. La cuenta, los negocios, sus links y QR siguen igual. <b>No se puede deshacer.</b></p>
      <details class="mas peligro">
        <summary>Poner en 0…</summary>
        <form method="post" action="/admin/usuarios/${u.id}/estadisticas-a-cero">${csrf(req)}
          <label>Para confirmar, escribe su correo: <b>${esc(u.email)}</b><input name="confirmar" autocomplete="off" required></label>
          <button class="peligro-btn">Borrar estadísticas</button></form>
      </details>
    </div>
    <div>
      <b>Eliminar cuenta</b>
      <p class="nota">Borra la cuenta, ${negocios.length === 1 ? 'su negocio' : `sus ${negocios.length} negocios`}, calificaciones y quejas. <b>No se puede deshacer.</b></p>
      <details class="mas peligro">
        <summary>Eliminar esta cuenta…</summary>
        <form method="post" action="/admin/usuarios/${u.id}/eliminar">${csrf(req)}
          <label>Para confirmar, escribe su correo: <b>${esc(u.email)}</b><input name="confirmar" autocomplete="off" required></label>
          <label class="check"><input type="checkbox" name="avisar" value="1" checked> Avisarle por correo <small>(gasta 1 correo de Resend)</small></label>
          <button class="peligro-btn">Eliminar para siempre</button></form>
      </details>
    </div>
  </div>
</section>`);
}

// ---------- Admin: crear una cuenta ----------
function adminNueva(req, { errores: e = [], valores: v = {}, fechas = {} } = {}) {
  const plan = v.plan || 'basico';
  const ciclo = PERIODOS[v.ciclo] ? v.ciclo : 'mensual';
  const fechaIni = v.pagado_hasta !== undefined ? v.pagado_hasta : fechas[ciclo];
  return layout(req, 'Nueva cuenta', `
<section class="medio">
  <a class="volver" href="/admin">← Clientes</a>
  <div class="titulo-fila"><div><p class="ceja">ReviewMe · Admin</p><h1>Nueva cuenta</h1>
    <p class="nota">Crea el acceso de un cliente. Al terminar, mándale su correo y la contraseña temporal.</p></div></div>
  ${errores(e)}
  <form class="tarjeta" method="post" action="/admin/usuarios">${csrf(req)}
    <h2>Datos del cliente</h2>
    <div class="dos">
      <label>Nombre del cliente o negocio<input name="nombre" required maxlength="100" value="${esc(v.nombre || '')}"></label>
      <label>Correo para entrar<input type="email" name="email" required maxlength="150" value="${esc(v.email || '')}"></label>
    </div>
    <label>Contraseña temporal <small>(mínimo 8; el cliente la cambia después)</small><input type="text" name="password" required minlength="8" autocomplete="off"></label>
    <h2 class="sep">Plan</h2>
    <div class="opciones-plan">${Object.entries(config.planes).map(([k, p]) => `
      <label class="opcion"><input type="radio" name="plan" value="${k}"${k === plan ? ' checked' : ''}>
        <span><b>${esc(p.nombre)}</b><small>${p.negocios === Infinity ? 'Negocios ilimitados' : `${p.negocios} negocio${p.negocios === 1 ? '' : 's'}`}</small></span></label>`).join('')}
    </div>
    <h2 class="sep">Cobro</h2>
    <div class="opciones-plan" data-ciclo-nuevo${Object.keys(PERIODOS).map((k) => ` data-fecha-${k}="${esc(fechas[k] || '')}"`).join('')}>
      ${Object.entries(PERIODOS).map(([k, p]) => `<label class="opcion"><input type="radio" name="ciclo" value="${k}"${k === ciclo ? ' checked' : ''}>
        <span><b>${p.nombre}</b><small>${k === 'anual' ? 'Paga una vez al año' : k === 'trimestral' ? 'Paga cada 3 meses' : 'Paga cada mes'}</small></span></label>`).join('')}
    </div>
    <label>Pagado hasta<input type="date" name="pagado_hasta" value="${esc(fechaIni || '')}" data-pagado-hasta>
      <small>Se llena solo según el cobro (1 mes, 3 meses o 1 año desde hoy). Vacío = la cuenta no vence (pruebas o cortesía).</small></label>
    <button class="primario ancho">Crear cuenta</button>
  </form>
</section>`);
}

// ---------- Soporte (cliente) ----------
const ESTADO_SOPORTE = { nuevo: ['Enviado', 'pill'], respondido: ['Respondido', 'pill ok'] };
// Explicación de cada periodo y plan para que el cliente elija sin dudas
const EXPLICA_PERIODO = {
  mensual: 'Pagas mes a mes. Ideal para empezar y probar sin comprometerte.',
  trimestral: 'Un solo pago cada 3 meses. Te olvidas de pagar cada mes.',
  anual: 'Un solo pago al año. Lo más cómodo: no te preocupas en todo el año.',
};
const EXPLICA_PLAN = {
  basico: 'Para un solo local o negocio.',
  profesional: 'Para varias sucursales o varias marcas.',
  agencias: 'Para agencias o quien maneja negocios de otros.',
};
function soporte(req, mensajes, { tipos = {}, tipo, mensaje = '', periodo, plan, motivo, cuando, ok, errores: e = [] } = {}) {
  const elegido = tipos[tipo] ? tipo : 'duda';
  const u = req.usuario;
  const periodoSel = PERIODOS[periodo] ? periodo : (PERIODOS[u.ciclo] ? u.ciclo : 'mensual');
  const planSel = config.planes[plan] ? plan : (config.planes[u.plan] ? u.plan : 'basico');
  return layout(req, 'Soporte', `
<section class="medio">
  <div class="titulo-fila"><div><p class="ceja">ReviewMe · Soporte</p><h1>¿En qué te ayudamos?</h1>
    <p class="nota">Dudas, pagos, ideas para mejorar o algo que no funciona: escríbenos y te contestamos a tu correo (${esc(req.usuario.email)}).</p></div></div>
  ${errores(e)}${ok ? `<p class="ok">${esc(ok)}</p>` : ''}
  <form class="tarjeta" method="post" action="/panel/soporte">${csrf(req)}
    <fieldset class="temas"><legend>Tema</legend>
      ${Object.entries(tipos).map(([k, t]) => `<label class="tema"><input type="radio" name="tipo" value="${k}"${k === elegido ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('')}
    </fieldset>
    <div class="pago-opciones" data-si-tema="pago">
      <fieldset class="opciones-pago"><legend>¿Cuánto tiempo quieres pagar?</legend>
        <div class="opciones-plan">${Object.entries(PERIODOS).map(([k, p]) => `<label class="opcion"><input type="radio" name="periodo" value="${k}"${k === periodoSel ? ' checked' : ''}>
          <span><b>${p.corto}</b><small>${EXPLICA_PERIODO[k]} Te avisamos ${avisoTxt(k)} días antes de que venza.</small></span></label>`).join('')}</div>
      </fieldset>
      <fieldset class="opciones-pago"><legend>¿Qué plan te interesa?</legend>
        <div class="opciones-plan">${Object.entries(config.planes).map(([k, p]) => `<label class="opcion"><input type="radio" name="plan" value="${k}"${k === planSel ? ' checked' : ''}>
          <span><b>${esc(p.nombre)}${k === u.plan ? ' <i class="actual">Tu plan actual</i>' : ''}</b><small>${p.negocios === Infinity ? 'Negocios ilimitados' : `${p.negocios} negocio${p.negocios === 1 ? '' : 's'}`}. ${EXPLICA_PLAN[k] || ''}</small></span></label>`).join('')}</div>
      </fieldset>
      <p class="nota">Te contestamos por correo con el monto y cómo pagar. Al recibir tu pago, lo registramos y listo.</p>
    </div>
    <div class="baja-opciones" data-si-tema="baja">
      <div class="aviso-baja">
        <b>Antes de pedirlo, ten en cuenta:</b>
        <ul>
          <li>Al borrarla se eliminan tus negocios, calificaciones y quejas. <b>No se puede recuperar.</b></li>
          <li>El link y los códigos QR que ya imprimiste <b>dejan de funcionar</b>.</li>
          <li>Si quieres guardar tus quejas, descárgalas antes: <a href="/panel">Mis negocios</a> → «Exportar quejas (CSV)».</li>
          <li>Enviar esto <b>no borra nada todavía</b>: te escribimos para confirmarlo contigo.</li>
        </ul>
      </div>
      <fieldset class="opciones-pago"><legend>¿Por qué quieres borrar tu cuenta?</legend>
        <div class="opciones-lista">${Object.entries(MOTIVOS_BAJA).map(([k, t]) => `<label class="opcion"><input type="radio" name="motivo" value="${k}"${k === motivo ? ' checked' : ''}><span><b>${esc(t)}</b></span></label>`).join('')}</div>
      </fieldset>
      <fieldset class="opciones-pago"><legend>¿Qué quieres que pase con tu cuenta?</legend>
        <div class="opciones-lista">${Object.entries(CUANDO_BAJA).map(([k, t]) => {
          const ve = req.suscripcion?.vence;
          const det = k === 'fin' ? (ve ? `Sigues usándola hasta el ${esc(fechaCorta(ve))} y después se borra.` : 'Se borra al terminar tu periodo actual.')
            : k === 'ya' ? 'La borramos en cuanto lo confirmes con nosotros.'
            : 'La suspendemos sin borrar nada y la reactivas cuando quieras.';
          return `<label class="opcion"><input type="radio" name="cuando" value="${k}"${k === cuando ? ' checked' : ''}><span><b>${esc(t)}</b><small>${det}</small></span></label>`; }).join('')}</div>
      </fieldset>
      <p class="nota">En el mensaje cuéntanos qué podríamos mejorar o qué te faltó. Nos ayuda mucho, aunque te vayas.</p>
    </div>
    <label>Tu mensaje <span class="suave" data-si-tema="pago baja">(opcional)</span><textarea name="mensaje" rows="5" maxlength="3000" placeholder="Cuéntanos con detalle. Si es un problema, dinos qué estabas haciendo y qué pasó.">${esc(mensaje)}</textarea></label>
    <button class="primario ancho">${icono('soporte')} Enviar a soporte</button>
  </form>
  ${config.soporte.whatsapp || config.soporte.email ? `<div class="tarjeta otros-medios"><h2>¿Prefieres otro medio?</h2>
    <div class="contacto-soporte">
      ${config.soporte.whatsapp ? `<a class="secundario" href="${esc(linkWhatsApp(config.soporte.whatsapp))}" target="_blank" rel="noopener">${icono('whatsapp')} WhatsApp ${esc(config.soporte.whatsapp)}</a>` : ''}
      ${config.soporte.email ? `<a class="secundario" href="mailto:${esc(config.soporte.email)}">${icono('correo')} ${esc(config.soporte.email)}</a>` : ''}
    </div></div>` : ''}
  ${mensajes.length ? `<section class="tarjeta"><h2>Tus mensajes</h2>
    <div class="hilos">${mensajes.map((m) => { const [t, c] = ESTADO_SOPORTE[m.estado] || ESTADO_SOPORTE.nuevo; return `
      <div class="hilo"><div class="hilo-cabeza"><b>${esc(tipos[m.tipo] || m.tipo)}</b><span class="${c}">${t}</span><small>${fecha(m.creado_en)}</small></div>
      ${m.periodo ? `<p class="pide">Pediste: <b>${PERIODOS[m.periodo]?.corto || esc(m.periodo)}</b> del plan <b>${esc(config.planes[m.plan]?.nombre || m.plan || '')}</b></p>` : ''}
      ${m.motivo ? `<p class="pide">Motivo: <b>${esc(MOTIVOS_BAJA[m.motivo] || m.motivo)}</b> · ${esc(CUANDO_BAJA[m.cuando] || '')}</p>` : ''}
      ${m.mensaje ? `<p>${esc(m.mensaje)}</p>` : ''}
      ${m.respuesta ? `<div class="respuesta"><small>Respuesta de soporte · ${fecha(m.respondido_en)}</small><p>${esc(m.respuesta)}</p></div>` : ''}</div>`; }).join('')}</div></section>` : ''}
</section>`);
}

// ---------- Soporte (admin): bandeja de mensajes ----------
const TEMAS_SOPORTE = { duda: 'Duda', mejora: 'Idea o mejora', pago: 'Pagos', problema: 'Algo no funciona', baja: 'Borrar cuenta', otro: 'Otro' };
// Texto inicial de la respuesta: en pagos ya trae lo que pidió, solo falta el monto y cómo pagar
function plantillaRespuesta(m) {
  const nombre = String(m.nombre || '').trim();
  if (m.periodo) {
    return `Hola ${nombre}:\n\nGracias por escribirnos. Para ${PERIODOS[m.periodo]?.corto || m.periodo} del plan ${config.planes[m.plan]?.nombre || m.plan} el monto es de $____ MXN.\n\nPuedes pagar por: ____\n\nEn cuanto recibamos tu pago lo registramos y tu cuenta queda al día. Cualquier duda, responde a este correo.`;
  }
  if (m.motivo) {
    const que = m.cuando === 'pausa' ? 'pausar tu cuenta (sin borrar nada)' : m.cuando === 'fin' ? 'borrar tu cuenta cuando termine tu periodo pagado' : 'borrar tu cuenta';
    return `Hola ${nombre}:\n\nRecibimos tu solicitud para ${que}. Antes de hacerlo, ¿nos confirmas respondiendo este correo?\n\nRecuerda que al borrarla se eliminan tus negocios, calificaciones y quejas, y tus links y QR dejan de funcionar.\n\n¡Gracias por haber usado ReviewMe!`;
  }
  return `Hola ${nombre}:\n\n`;
}
const linkGmail = (m) => `https://mail.google.com/mail/?${config.soporte.gmail ? `authuser=${encodeURIComponent(config.soporte.gmail)}&` : ''}view=cm&fs=1&to=${encodeURIComponent(m.email)}&su=${encodeURIComponent('Re: tu mensaje a soporte · ' + config.marca.producto)}&body=${encodeURIComponent(plantillaRespuesta(m))}`;

function adminSoporte(req, mensajes, { ok, error, borrador } = {}) {
  const nuevos = mensajes.filter((m) => m.estado === 'nuevo').length;
  return layout(req, 'Soporte', `
<div class="titulo-fila"><div><p class="ceja">ReviewMe · Admin</p><h1>Soporte</h1>
  <p class="nota">${nuevos ? `<b>${nuevos} mensaje${nuevos === 1 ? '' : 's'} sin responder.</b> ` : 'Todo respondido. '}Los mensajes también llegan a ${esc(config.soporte.email || config.superadminEmail || 'tu correo')}.</p></div></div>
${ok ? `<p class="ok">${esc(ok)}</p>` : ''}${error ? `<div class="error">${esc(error)}</div>` : ''}
${mensajes.length ? `<div class="hilos admin">${mensajes.map((m) => `
  <article class="tarjeta hilo${m.estado === 'nuevo' ? ' nuevo' : ''}">
    <div class="hilo-cabeza">
      <span class="avatar grande" aria-hidden="true">${esc(String(m.nombre || '?').charAt(0).toUpperCase())}</span>
      <span><a href="/admin/clientes/${m.usuario_id}"><b>${esc(m.nombre)}</b></a><small>${esc(m.email)} · ${fecha(m.creado_en)}</small></span>
      <span class="pill${m.tipo === 'problema' || m.tipo === 'baja' ? ' alerta' : m.tipo === 'pago' ? ' aviso' : ''}">${esc(TEMAS_SOPORTE[m.tipo] || m.tipo)}</span>
    </div>
    ${m.periodo ? `<div class="pide-admin">
      <span>Quiere pagar <b>${PERIODOS[m.periodo]?.corto || esc(m.periodo)}</b> del plan <b>${esc(config.planes[m.plan]?.nombre || m.plan || '')}</b></span>
      <small>Hoy tiene: plan ${esc(config.planes[m.plan_actual]?.nombre || m.plan_actual || '')}, cobro ${esc((PERIODOS[m.ciclo_actual]?.nombre || 'Mensual').toLowerCase())}${m.plan && m.plan !== m.plan_actual ? ' · <b>cambia de plan</b>' : ''}</small>
      <a href="/admin/clientes/${m.usuario_id}">Ir a su ficha para registrar el pago →</a>
    </div>` : ''}
    ${m.motivo ? `<div class="pide-admin baja">
      <span>Quiere <b>${m.cuando === 'pausa' ? 'pausar' : 'borrar'}</b> su cuenta · ${esc(CUANDO_BAJA[m.cuando] || '')}</span>
      <small>Motivo: <b>${esc(MOTIVOS_BAJA[m.motivo] || m.motivo)}</b> · Hoy tiene: plan ${esc(config.planes[m.plan_actual]?.nombre || m.plan_actual || '')}</small>
      <a href="/admin/clientes/${m.usuario_id}">Ir a su ficha (suspender o eliminar) →</a>
    </div>` : ''}
    ${m.mensaje ? `<p>${esc(m.mensaje)}</p>` : ''}
    ${m.respuesta ? `<div class="respuesta"><small>Tu respuesta · ${fecha(m.respondido_en)}</small><p>${esc(m.respuesta)}</p></div>` : ''}
    <div class="hilo-acciones">
      <a class="primario" href="${esc(linkGmail(m))}" target="_blank" rel="noopener">${icono('correo')} Responder en Gmail</a>
      <form method="post" action="/admin/soporte/${m.id}">${csrf(req)}<input type="hidden" name="estado" value="${m.estado === 'nuevo' ? 'respondido' : 'nuevo'}">
        <button class="secundario">${m.estado === 'nuevo' ? 'Marcar como respondido' : 'Marcar como pendiente'}</button></form>
    </div>
    ${m.estado === 'nuevo' ? `<small class="nota">Se abre ${esc(config.soporte.gmail || 'Gmail')} con el texto listo. Cuando lo envíes, regresa y márcalo como respondido.</small>` : ''}
    <details class="responder"${borrador?.id === m.id ? ' open' : ''}>
      <summary>Enviar desde aquí (gasta 1 correo de Resend)</summary>
      <form method="post" action="/admin/soporte/${m.id}/responder">${csrf(req)}
        <label class="sr" for="r${m.id}">Respuesta para ${esc(m.nombre)}</label>
        <textarea id="r${m.id}" name="respuesta" rows="${m.periodo ? 8 : 4}" maxlength="5000" required>${esc(borrador?.id === m.id ? borrador.texto : plantillaRespuesta(m))}</textarea>
        <div class="hilo-acciones">
          <button class="secundario">${icono('correo')} Enviar respuesta</button>
        </div>
        <small class="nota">Le llega a ${esc(m.email)} desde ${esc(config.soporte.email || 'tu correo')}. Si contesta, te llega a tu Gmail de soporte.</small>
      </form>
    </details>
  </article>`).join('')}</div>` : '<div class="tarjeta vacio"><h2>Sin mensajes todavía</h2><p>Cuando un cliente escriba desde «Soporte», aparece aquí.</p></div>'}`);
}

// ---------- Portada: la página que vende ReviewMe a los negocios ----------
// Todo lo que dice sale de lo que el sistema hace (planes, umbral de estrellas, avisos, funciones). Sin cifras ni testimonios inventados.
const ESTRELLA = (clase = '') => `<svg class="${clase}" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.6 2.83 5.9 6.47.86-4.73 4.5 1.18 6.42L12 17.17l-5.75 3.11 1.18-6.42-4.73-4.5 6.47-.86Z"/></svg>`;
const ICONOS_PORTADA = {
  candado: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  escudo: '<path d="M12 3 5 6v5.5c0 4.3 3 8 7 9.5 4-1.5 7-5.2 7-9.5V6Z"/><path d="m9 12 2 2 4-4"/>',
  ojo: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  flecha: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  abajo: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  telefono: '<path d="M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"/>',
};
const icoP = (n, t = 20) => `<svg class="ico" width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONOS_PORTADA[n] || ICONOS[n]}</svg>`;

// Estrella de cristal: cuerpo translúcido, canto plateado y un reflejo que se mueve con el cursor (--lx/--ly)
const ESTRELLA_CRISTAL = (id) => `<svg class="cristal" viewBox="0 0 200 200" aria-hidden="true">
  <defs>
    <linearGradient id="${id}c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".95"/><stop offset=".45" stop-color="#9cc8ff" stop-opacity=".55"/><stop offset="1" stop-color="#182c49" stop-opacity=".85"/></linearGradient>
    <linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#d1d1d6"/><stop offset="1" stop-color="#6c7486"/></linearGradient>
    <radialGradient id="${id}r" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <clipPath id="${id}k"><path d="m100 14 25.6 53.4 58.6 7.8-42.8 40.7 10.7 58.1L100 145.9 47.9 174l10.7-58.1-42.8-40.7 58.6-7.8Z"/></clipPath>
  </defs>
  <path class="cristal-trazo" pathLength="1" d="m100 14 25.6 53.4 58.6 7.8-42.8 40.7 10.7 58.1L100 145.9 47.9 174l10.7-58.1-42.8-40.7 58.6-7.8Z" fill="url(#${id}c)" stroke="url(#${id}b)" stroke-width="2.4" stroke-linejoin="round"/>
  <g clip-path="url(#${id}k)">
    <path d="M100 14 100 145.9 47.9 174 58.6 115.9Z" fill="#fff" opacity=".12"/>
    <path d="M100 14 125.6 67.4 184.2 75.2 100 106Z" fill="#fff" opacity=".22"/>
    <ellipse class="cristal-reflejo" cx="78" cy="60" rx="46" ry="30" fill="url(#${id}r)"/>
  </g>
</svg>`;

function portada(req) {
  const min = config.minEstrellasGoogle;
  const bajas = min > 2 ? `1 a ${min - 1}` : '1';
  const altas = min < 5 ? `${min} o 5` : '5';
  const sop = config.soporte;
  const contacto = sop.whatsapp ? { href: linkWhatsApp(sop.whatsapp), ext: true, txt: 'Pide tu cuenta' }
    : sop.email ? { href: `mailto:${sop.email}?subject=${encodeURIComponent('Quiero ReviewMe para mi negocio')}`, ext: false, txt: 'Pide tu cuenta' }
    : { href: '/entrar', ext: false, txt: 'Entrar al panel' };
  const aContacto = (clase) => `<a class="${clase}" href="${esc(contacto.href)}"${contacto.ext ? ' target="_blank" rel="noopener"' : ''} data-magnetico>${esc(contacto.txt)}${icoP('flecha', 18)}</a>`;
  const ejemploLink = config.dominioNegocios ? `tu-negocio.${config.dominioNegocios}` : `${String(config.baseUrl).replace(/^https?:\/\//, '')}/r/tu-negocio`;
  const planes = Object.entries(config.planes);
  const periodos = Object.entries(PERIODOS);
  const estrellas5 = (n) => [1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? 'on' : ''}" style="--n:${i}">${ESTRELLA()}</i>`).join('');

  return layout(req, 'ReviewMe', `
<div class="l">

<section class="h" aria-labelledby="h-titulo" data-escena-cursor>
  <div class="h-atmos" aria-hidden="true"><i></i><i></i></div>
  <div class="h-objeto" aria-hidden="true">
    <span class="h-orbita"><i></i></span>
    <span class="h-estrella" data-tilt>${ESTRELLA_CRISTAL('hs')}<span class="h-grosor">${ESTRELLA_CRISTAL('hg')}</span></span>
    <span class="h-sombra"></span>
  </div>
  <p class="h-ceja"><span>ReviewMe</span> <b>by StarTap</b></p>
  <h1 id="h-titulo" class="h-titulo">Lo bueno, a Google.<span>Lo demás, directo a ti.</span></h1>
  <p class="h-lead">Tus clientes califican en segundos con un QR o una tarjeta NFC. Con ${altas} estrellas llegan a tu perfil de Google. Si algo salió mal, te lo cuentan a ti, en privado.</p>
  <div class="h-botones">
    ${aContacto('primario grande')}
    <a class="secundario grande" href="#como">Cómo funciona</a>
  </div>
  <p class="h-link" aria-label="Así se ve el link de cada negocio"><span class="h-link-ico">${icono('qr')}${icono('nfc')}</span><span class="h-link-url">${esc(ejemploLink)}</span><em>Tu link</em></p>
  ${contacto.href !== '/entrar' ? `<p class="h-ya">¿Ya tienes cuenta? <a href="/entrar">Entra a tu panel</a></p>` : ''}
</section>

<section class="historia" id="como" aria-labelledby="t-como" data-historia>
  <div class="historia-fija">
    <div class="historia-texto">
      <p class="l-ceja">Cómo funciona</p>
      <h2 id="t-como" class="sr">Cómo funciona</h2>
      <ol class="capitulos">
        <li data-capitulo="1"><span class="cap-num">01</span><h3>Escanea.</h3><p>Tu QR en la mesa, el mostrador o el ticket. O una tarjeta NFC: la acercan y listo. Se abre la página de tu negocio, con tu logo y tus colores, sin descargar nada.</p></li>
        <li data-capitulo="2"><span class="cap-num">02</span><h3>Califica.</h3><p>De una a cinco estrellas, con un toque. Sin registrarse y sin contraseñas.</p></li>
        <li data-capitulo="3"><span class="cap-num">03</span><h3>Cada quien a su lugar.</h3><p>Con ${altas} estrellas va directo a tu perfil de Google. Con ${bajas}, te cuenta qué pasó y te llega por correo al momento.</p></li>
      </ol>
      <div class="historia-progreso" aria-hidden="true"><i></i></div>
    </div>
    <div class="historia-tel" aria-hidden="true">
      <div class="tel">
        <div class="tel-pantalla">
          <span class="tel-isla"></span>
          <div class="pant pant-1"><span class="visor"><i></i><i></i><i></i><i></i><b></b></span><small>Apunta al código QR</small><span class="ondas"><i></i><i></i><i></i></span></div>
          <div class="pant pant-2"><span class="pant-logo"></span><b>¿Cómo fue tu experiencia?</b><span class="pant-estrellas">${estrellas5(0)}</span><small>Toca una estrella</small></div>
          <div class="pant pant-3">
            <span class="destino d-google"><span class="d-est">${estrellas5(5)}</span><b>Tu perfil de Google</b><small>Publicar reseña</small></span>
            <span class="destino d-bandeja"><span class="d-est">${estrellas5(2)}</span><b>Tu bandeja privada</b><small>Le llega al dueño</small></span>
          </div>
        </div>
      </div>
    </div>
  </div>
</section>

<section class="comparador l-sec" aria-labelledby="t-comp">
  <header class="l-cabeza centro" data-revelar>
    <p class="l-ceja">Dos destinos</p>
    <h2 id="t-comp" class="l-titulo">Una sola calificación decide a dónde va.</h2>
    <p class="l-lead">Arrastra para comparar lo que ve Google con lo que te llega a ti.</p>
  </header>
  <div class="comp" data-comparador data-revelar style="--corte:50%">
    <div class="comp-capa comp-google">
      <span class="comp-etq">${ESTRELLA()} ${altas} estrellas · Google</span>
      <div class="comp-tarjeta">
        <span class="comp-avatar"></span>
        <span class="comp-lineas"><i></i><i></i></span>
        <span class="comp-est">${estrellas5(5)}</span>
        <span class="comp-txt"><i></i><i></i><i></i></span>
        <span class="comp-sello">Reseña pública en tu perfil</span>
      </div>
    </div>
    <div class="comp-capa comp-bandeja">
      <span class="comp-etq">${icono('correo')} ${bajas} estrella${min - 1 === 1 ? '' : 's'} · tu bandeja</span>
      <div class="comp-tarjeta">
        <span class="comp-fila"><span class="urgente">URGENTE</span><span class="pill">Pendiente</span></span>
        <span class="comp-txt"><i></i><i></i></span>
        <span class="comp-acciones"><i>${icono('whatsapp')} WhatsApp</i><i>${icono('correo')} Correo</i><i>${icoP('telefono', 16)} Llamar</i></span>
        <span class="comp-sello">Solo la ves tú</span>
      </div>
    </div>
    <span class="comp-manija" aria-hidden="true"><i>${icoP('flecha', 14)}</i></span>
    <label class="sr" for="comp-rango">Comparar: mueve la división</label>
    <input id="comp-rango" class="comp-rango" type="range" min="5" max="95" value="50" data-comparador-rango>
  </div>
</section>

<section class="vitrina l-sec" id="panel" aria-labelledby="t-panel">
  <header class="l-cabeza" data-revelar>
    <p class="l-ceja">Tu panel</p>
    <h2 id="t-panel" class="l-titulo">Todo lo que pasa en tu negocio.<span>En una sola pantalla.</span></h2>
  </header>
  <div class="vitrina-escena" data-inclinar aria-hidden="true">
    <div class="ventana">
      <div class="v-barra"><i></i><i></i><i></i><span class="v-pestanas"><b>Mis negocios</b><span>Soporte</span><span>Mi cuenta</span></span></div>
      <div class="v-cuerpo">
        <div class="v-tarjeta v-medidor"><small>Se fueron a Google</small><span class="v-arco"></span><span class="v-mini"><i></i><i></i><i></i></span></div>
        <div class="v-tarjeta v-azul"><small>Quejas pendientes</small><span class="v-cifra"></span><span class="v-boton">Revisar</span></div>
        <div class="v-tarjeta"><small>¿Por dónde entran?</small><span class="v-barras"><span>${icono('qr')}<i style="--w:70%"></i></span><span>${icono('nfc')}<i style="--w:42%"></i></span><span>${icono('link')}<i style="--w:24%"></i></span></span></div>
        <div class="v-tarjeta v-ancha"><small>Bandeja de quejas</small><span class="v-filas"><span><i></i><b></b><em class="urgente">URGENTE</em></span><span><i></i><b></b><em class="pill">Pendiente</em></span><span><i></i><b></b><em class="pill ok">Atendida</em></span></span></div>
      </div>
    </div>
  </div>
  <ol class="funciones">
    <li data-revelar><span class="f-num">01</span><h3>Estadísticas por origen</h3><p>Cuántos entran por QR, por tarjeta NFC o por link, cuántos califican y a qué hora hay más movimiento.</p></li>
    <li data-revelar><span class="f-num">02</span><h3>Bandeja de quejas</h3><p>Pendientes y atendidas, con su WhatsApp, su correo o su teléfono a un toque.</p></li>
    <li data-revelar><span class="f-num">03</span><h3>QR, NFC y CSV</h3><p>Descarga tu QR en PNG, graba tu link en tarjetas NFC y exporta tus quejas para abrirlas en Excel.</p></li>
    <li data-revelar><span class="f-num">04</span><h3>Varios locales</h3><p>Un negocio por sucursal, cada uno con su link de Google. Duplica uno sin volver a subir el logo.</p></li>
    <li data-revelar><span class="f-num">05</span><h3>Con tu marca</h3><p>Tu logo, tu banner y tus colores en la página que ve tu cliente.</p></li>
    <li data-revelar><span class="f-num">06</span><h3>Avisos al instante</h3><p>Cada queja llega al correo de tu cuenta y, si quieres, a uno más.</p></li>
  </ol>
</section>

<section class="confianza" aria-labelledby="t-confianza">
  <div class="confianza-int">
    <header class="l-cabeza" data-revelar>
      <p class="l-ceja">Confianza</p>
      <h2 id="t-confianza" class="l-titulo">Discreto. Seguro.<span>Tuyo.</span></h2>
    </header>
    <ul class="c-filas">
      <li data-revelar><span class="c-ico">${icoP('candado', 22)}</span><h3>Nadie desvía tus quejas.</h3><p>Siempre llegan al correo de tu cuenta. Ni un empleado con acceso al panel puede cambiarlo.</p></li>
      <li data-revelar><span class="c-ico">${icoP('ojo', 22)}</span><h3>La privacidad de tus clientes.</h3><p>Aviso de privacidad con derechos ARCO. Los datos de salud solo se usan con su consentimiento.</p></li>
      <li data-revelar><span class="c-ico">${icoP('escudo', 22)}</span><h3>Acceso protegido.</h3><p>Si alguien intenta entrar probando contraseñas, el sistema lo frena solo.</p></li>
      <li data-revelar><span class="c-ico">${icono('estrella')}</span><h3>Nunca te exhibe.</h3><p>Si una cuenta se pausa, su QR muestra un aviso neutral, sin mencionar pagos.</p></li>
    </ul>
  </div>
</section>

<section class="planes l-sec" id="planes" aria-labelledby="t-planes" data-planes>
  <header class="l-cabeza centro" data-revelar>
    <p class="l-ceja">Planes</p>
    <h2 id="t-planes" class="l-titulo">Crece a tu ritmo.</h2>
  </header>
  <div class="selector" role="tablist" aria-label="Planes" data-revelar>
    ${planes.map(([k, p], i) => `<button type="button" role="tab" id="tab-${k}" aria-controls="plan-${k}" aria-selected="${i === 0}"${i ? ' tabindex="-1"' : ''}>${esc(p.nombre)}</button>`).join('')}
    <span class="selector-ind" aria-hidden="true"></span>
  </div>
  <div class="planes-vista" data-revelar>
    ${planes.map(([k, p], i) => {
      const n = p.negocios === Infinity ? '∞' : String(p.negocios);
      const cupo = p.negocios === Infinity ? 'negocios ilimitados' : p.negocios === 1 ? 'negocio' : 'negocios';
      return `<div class="plan" role="tabpanel" id="plan-${k}" aria-labelledby="tab-${k}"${i ? ' data-oculto' : ''}>
        <div class="plan-num"><b>${n}</b><span>${p.negocios === Infinity ? 'sin límite' : cupo}</span></div>
        <div class="plan-info">
          <h3>${esc(p.nombre)}</h3>
          <p>${esc(EXPLICA_PLAN[k] || '')}</p>
          <ul>
            <li>${icoP('check', 16)} Encuesta con tu logo y tus colores</li>
            <li>${icoP('check', 16)} QR, link para tarjetas NFC y CSV</li>
            <li>${icoP('check', 16)} Bandeja de quejas y avisos por correo</li>
            <li>${icoP('check', 16)} Estadísticas y soporte</li>
          </ul>
          ${aContacto('primario')}
        </div>
      </div>`;
    }).join('')}
  </div>
  <div class="cobros" data-revelar>
    <p>Paga como prefieras. Te avisamos por correo antes de que venza.</p>
    <ul>${periodos.map(([k, pe]) => `<li><b>${esc(pe.nombre)}</b><span>aviso ${avisoTxt(k)} días antes</span></li>`).join('')}</ul>
  </div>
</section>

<section class="cierre" aria-labelledby="t-cierre">
  <div class="cierre-int" data-revelar>
    <span class="cierre-estrella" aria-hidden="true">${ESTRELLA_CRISTAL('cs')}</span>
    <h2 id="t-cierre" class="h-titulo chico">Empieza a escuchar<span>a tus clientes.</span></h2>
    <div class="h-botones">
      ${aContacto('primario grande')}
      ${contacto.href !== '/entrar' ? '<a class="secundario grande" href="/entrar">Entrar al panel</a>' : ''}
    </div>
  </div>
</section>

<footer class="l-pie">
  <span class="marca">${logo3d(24)}<span class="marca-texto">ReviewMe<small>by StarTap</small></span></span>
  <nav aria-label="Enlaces del pie">
    <a href="/privacidad">Aviso de privacidad</a>
    ${sop.email ? `<a href="mailto:${esc(sop.email)}">${esc(sop.email)}</a>` : ''}
    <a href="/entrar">Entrar</a>
  </nav>
  <small>© ${new Date().getFullYear()} StarTap</small>
</footer>
</div>`, [], {
    head: `<link rel="stylesheet" href="/portada.css?v=${VERSION}">`,
    indexable: true,
    descripcion: `Más reseñas de ${altas} estrellas en Google y las quejas directo a tu correo. Encuesta con tu marca por QR o NFC, bandeja de quejas y estadísticas para tu negocio.`,
    anclas: '<a class="menu-item ancla" href="#como"><span>Cómo funciona</span></a><a class="menu-item ancla" href="#panel"><span>Panel</span></a><a class="menu-item ancla" href="#planes"><span>Planes</span></a>',
  });
}

module.exports = { entrar, registro, cuenta, inicio, formNegocio, negocio, queja, adminClientes, adminCliente, adminNueva, soporte, adminSoporte, portada, suspendida, fechaCorta };
