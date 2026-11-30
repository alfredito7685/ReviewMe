const { esc, fecha, estrellasTexto, documento, isotipo } = require('./comun');
const { resumenTexto } = require('../lib/encuesta');
const config = require('../config');
const { smtpListo } = require('../mailer');
const { urlNegocio } = require('../lib/links');
const correos = require('../lib/correos');

const csrf = (req) => `<input type="hidden" name="_csrf" value="${esc(req.csrf)}">`;

// Aplica el tema guardado (claro/oscuro) antes de pintar, para que no parpadee en blanco
const TEMA_INICIAL = `<script>try{var t=localStorage.getItem('rm_tema');if(t==='oscuro'||t==='claro')document.documentElement.dataset.tema=t}catch(e){}</script>`;

// Íconos de trazo (24×24, toman el color del texto)
const ICONOS = {
  negocios: '<path d="M4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9"/><path d="M3 10 5 4h14l2 6"/><path d="M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M10 20v-5h4v5"/>',
  cuentas: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M16 4.8a3.2 3.2 0 0 1 0 6.4"/><path d="M18.5 14.4A6 6 0 0 1 21 20"/>',
  salir: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="m10 17-5-5 5-5"/><path d="M5 12h11"/>',
  entrar: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="m11 7 5 5-5 5"/><path d="M16 12H4"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
  luna: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 7 7 0 1 0 20 14.5Z"/>',
};
const icono = (n) => `<svg class="ico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONOS[n]}</svg>`;

function layout(req, titulo, cuerpo, scripts = []) {
  const u = req?.usuario;
  const ruta = String(req?.originalUrl || req?.path || '').split('?')[0];
  const seccion = ruta.startsWith('/admin') ? 'cuentas' : ruta.startsWith('/panel/cuenta') ? 'cuenta'
    : ruta.startsWith('/panel') ? 'negocios' : ruta.startsWith('/entrar') ? 'entrar' : ruta.startsWith('/registro') ? 'registro' : '';
  const item = (clave, href, contenido, clase = 'menu-item') =>
    `<a class="${clase}${seccion === clave ? ' activo' : ''}" href="${href}"${seccion === clave ? ' aria-current="page"' : ''}>${contenido}</a>`;
  const inicial = esc(String(u?.nombre || u?.email || '?').trim().charAt(0).toUpperCase());
  const menu = u ? `
  <nav class="menu" aria-label="Menú principal">
    ${item('negocios', '/panel', `${icono('negocios')}<span class="etq">Mis negocios</span>`)}
    ${u.superadmin ? item('cuentas', '/admin', `${icono('cuentas')}<span class="etq">Cuentas</span>`) : ''}
    ${item('cuenta', '/panel/cuenta', `<span class="avatar" aria-hidden="true">${inicial}</span><span class="etq">Mi cuenta</span>`)}
  </nav>
  <form class="salir" method="post" action="/salir">${csrf(req)}<button class="boton-salir" title="Cerrar sesión">${icono('salir')}<span class="etq">Salir</span></button></form>` : `
  <nav class="menu" aria-label="Menú principal">
    ${item('entrar', '/entrar', `${icono('entrar')}<span class="etq">Entrar</span>`)}
    ${config.registroAbierto ? `<a class="menu-cta" href="/registro">Crear cuenta</a>` : ''}
  </nav>`;
  return documento({ titulo: `${titulo} · ReviewMe`, css: 'panel.css', scripts: ['panel.js', ...scripts], head: TEMA_INICIAL, cuerpo: `
<header class="barra">
  <a class="marca" href="${u ? '/panel' : '/'}"><span class="isotipo">${isotipo({ tam: 20, c: '#FFFFFF' })}</span><span class="marca-texto">ReviewMe<small>by StarTap</small></span></a>
  <div class="barra-derecha">${menu}
    <button type="button" class="boton-tema" data-tema-boton aria-label="Cambiar entre modo claro y oscuro" title="Modo claro / oscuro"><span class="ico-luna">${icono('luna')}</span><span class="ico-sol">${icono('sol')}</span></button>
  </div>
</header>
<main class="contenido">${avisoSuscripcion(req)}${cuerpo}</main>` });
}

// Aviso arriba del panel cuando la suscripción está por vencer o en días de gracia
function avisoSuscripcion(req) {
  const e = req?.suscripcion;
  if (!e) return '';
  if (e.estado === 'por_vencer') {
    return `<div class="aviso-pago">Tu suscripción vence ${e.dias === 0 ? '<b>hoy</b>' : `en <b>${e.dias} día${e.dias === 1 ? '' : 's'}</b>`} (${esc(fechaCorta(e.vence))}). Realiza tu pago para que tu link y tu QR sigan funcionando.</div>`;
  }
  if (e.estado === 'gracia') {
    return `<div class="error"><b>Tu suscripción venció el ${esc(fechaCorta(e.vence))}.</b> Si no se registra tu pago, tu cuenta se suspende el ${esc(fechaCorta(e.suspendeEl))} y tu link y tu QR dejarán de funcionar.</div>`;
  }
  return '';
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fechaCorta = (f) => { const [y, m, d] = String(f).split('-').map(Number); return `${d} ${MESES[m - 1]} ${y}`; };

function suspendida(req, e, contacto) {
  return layout(req, 'Cuenta suspendida', `
<section class="angosto centro">
  <h1>Tu cuenta está suspendida</h1>
  <p>Tu suscripción venció el <b>${esc(fechaCorta(e.vence))}</b>. Mientras tanto, el link y el código QR de tus negocios muestran "no disponible".</p>
  <p>Tus negocios, calificaciones y quejas <b>están guardados</b>. En cuanto se registre tu pago, todo vuelve a funcionar al instante.</p>
  <p class="tarjeta">Para pagar o reactivar tu cuenta: <b>${esc(contacto)}</b></p>
</section>`);
}

const errores = (lista) => (lista?.length ? `<div class="error"><ul>${lista.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : '');
const plan = (u) => config.planes[u.plan] || config.planes.basico;
const limiteTxt = (n) => (n === Infinity ? 'ilimitados' : n);

// ---------- Cuenta ----------
function entrar({ error, email = '', registro }) {
  return layout(null, 'Entrar', `
<section class="angosto">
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

function cuenta(req, { errores: e = [], ok }) {
  const u = req.usuario, p = plan(u);
  return layout(req, 'Mi cuenta', `
<section class="angosto">
  <h1>Mi cuenta</h1>
  <div class="tarjeta">
    <p><b>${esc(u.nombre)}</b><br>${esc(u.email)}</p>
    <p>Plan <b>${esc(p.nombre)}</b>: hasta ${limiteTxt(p.negocios)} negocio${p.negocios === 1 ? '' : 's'}.</p>
  </div>
  <h2>Cambiar contraseña</h2>
  ${errores(e)}${ok ? `<p class="ok">${esc(ok)}</p>` : ''}
  <form class="tarjeta" method="post" action="/panel/cuenta">${csrf(req)}
    <label>Contraseña actual<input type="password" name="actual" required autocomplete="current-password"></label>
    <label>Contraseña nueva (mínimo 8)<input type="password" name="nueva" required minlength="8" autocomplete="new-password"></label>
    <button class="primario">Guardar contraseña</button>
  </form>
</section>`);
}

// ---------- Mis negocios ----------
function inicio(req, negocios) {
  const p = plan(req.usuario);
  const lleno = negocios.length >= p.negocios;
  return layout(req, 'Mis negocios', `
<div class="titulo-fila">
  <div><p class="ceja">ReviewMe · Panel</p><h1>Mis negocios</h1>
  <p class="nota">Plan ${esc(p.nombre)} · ${negocios.length} de ${limiteTxt(p.negocios)} negocio${p.negocios === 1 ? '' : 's'}</p></div>
  ${lleno ? '<span class="nota">Llegaste al límite de tu plan. Para agregar más negocios, cambia de plan.</span>'
    : '<a class="primario" href="/panel/negocios/nuevo">+ Crear negocio</a>'}
</div>
${negocios.length ? `<div class="rejilla">${negocios.map((n) => `
  <a class="tarjeta negocio" href="/panel/negocios/${n.id}">
    <span class="logo-p">${n.logo ? `<img src="/uploads/${esc(n.logo)}" alt="">` : '★'}</span>
    <span><b>${esc(n.nombre)}</b><br><small>${esc(urlNegocio(n))}</small></span>
    <span class="cifras"><span><b>${n.calificaciones}</b> calificaciones</span><span><b>${n.promedio ?? '–'}</b> promedio</span>
    <span class="${n.pendientes ? 'rojo' : ''}"><b>${n.pendientes}</b> quejas pendientes</span></span>
  </a>`).join('')}</div>`
  : '<div class="tarjeta vacio"><h2>Aún no tienes negocios</h2><p>Crea el primero: sube tu logo, pega la URL de tu perfil de Google y recibe tu link para compartir.</p></div>'}`);
}

// ---------- Crear / editar negocio (página 9) ----------
function formNegocio(req, { negocio: n = {}, errores: e = [], nuevo }) {
  const c = (campo, def) => esc(n[campo] || def);
  const mails = correos.lista(n.correo);
  const color = (campo, def, etiqueta) =>
    `<label class="color"><input type="color" name="${campo}" value="${c(campo, def)}"><span>${etiqueta}</span></label>`;
  const subida = (campo, ayuda, actual) => `
    <label class="subida">${actual ? `<img src="/uploads/${esc(actual)}" alt="">` : '<span class="flecha">⇧</span>'}
      <input type="file" name="${campo}" accept="image/png,image/jpeg,image/webp,image/svg+xml"><small>${ayuda}</small></label>`;
  return layout(req, nuevo ? 'Crear negocio' : 'Editar negocio', `
<section class="medio">
  <div class="titulo-fila">
    <div><p class="ceja">ReviewMe · Panel</p><h1>${nuevo ? 'Crear negocio' : 'Editar negocio'}</h1>
    <p class="nota">Agrega tu marca y crea embudos de reseñas para compartir</p></div>
    <a class="secundario" href="${nuevo ? '/panel' : `/panel/negocios/${n.id}`}">← Volver al panel</a>
  </div>
  ${errores(e)}
  <form class="tarjeta" method="post" action="${nuevo ? '/panel/negocios' : `/panel/negocios/${n.id}`}" enctype="multipart/form-data">${csrf(req)}
    <div class="dos">
      <div><span class="etq">Logo del negocio</span>${subida('logo', 'PNG, JPG o SVG', n.logo)}</div>
      <div><span class="etq">Banner</span>${subida('banner', '800×400 px', n.banner)}</div>
    </div>
    <label>Nombre del negocio<input name="nombre" required maxlength="80" placeholder="Nombre de tu negocio" value="${c('nombre', '')}"></label>
    <fieldset class="correos">
      <legend>¿A quién le llegan las quejas?</legend>
      <p class="nota">Hasta ${correos.MAX_CORREOS} correos. Todos reciben el mismo aviso al mismo tiempo, y cada uno ve a quién más le llegó.</p>
      <div class="lista-correos">
        <label>Correo principal<input type="email" name="correo" required maxlength="150" placeholder="dueno@ejemplo.com" value="${esc(mails[0] || '')}"></label>
        <label>Segundo correo (opcional)<input type="email" name="correo2" maxlength="150" placeholder="encargado@ejemplo.com" value="${esc(mails[1] || '')}"></label>
        <label>Tercer correo (opcional)<input type="email" name="correo3" maxlength="150" placeholder="otro@ejemplo.com" value="${esc(mails[2] || '')}"></label>
      </div>
    </fieldset>
    <label class="resaltado">URL del perfil de Google<input type="url" name="google_url" required placeholder="https://g.page/tu-negocio" value="${c('google_url', '')}">
      <small>En tu Perfil de Empresa de Google: «Pedir reseñas» → copia el enlace.</small></label>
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
    <label data-si-tipo>Sucursales (una por línea)<textarea name="sucursales" rows="3" placeholder="Sucursal Centro&#10;Sucursal Norte">${esc((n.sucursales || []).join('\n'))}</textarea>
      <small>Si lo dejas vacío, no se pregunta la sucursal.</small></label>
    <button class="primario ancho">${nuevo ? '+ Crear negocio' : 'Guardar cambios'}</button>
    ${nuevo ? '<p class="nota centro">Al crearlo, recibes un link para compartir tu embudo de reseñas</p>' : ''}
  </form>
</section>`);
}

// ---------- Detalle de un negocio ----------
function negocio(req, n, { resumen: r, quejas, qrDataUrl, creado, prueba }) {
  const link = urlNegocio(n);
  const barras = [5, 4, 3, 2, 1].map((i) => {
    const pct = r.total ? Math.round((r.dist[i] / r.total) * 100) : 0;
    return `<div class="barra"><span>${i} ★</span><div><i class="${i >= config.minEstrellasGoogle ? '' : 'baja'}" style="width:${pct}%"></i></div><span>${r.dist[i]}</span></div>`;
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
  return layout(req, n.nombre, `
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
    <div><p class="ceja">${n.tipo_encuesta === 'restaurante' ? 'Encuesta de restaurante' : 'Formulario sencillo'}</p><h1>${esc(n.nombre)}</h1></div></div>
  <a class="secundario" href="/panel/negocios/${n.id}/editar">Editar negocio</a>
</div>

<section class="tarjeta link-caja">
  <div class="qr"><img src="${qrDataUrl}" alt="Código QR del link" width="150" height="150"></div>
  <div>
    <span class="etq">Tu link para compartir</span>
    <div class="copiar"><input readonly value="${esc(link)}" id="link"><button type="button" class="primario" data-copiar="link">Copiar</button></div>
    <p class="acciones"><a href="${esc(link)}" target="_blank">Abrir el link</a> · <a href="/panel/negocios/${n.id}/qr.png">Descargar QR (PNG)</a> · <a href="/panel/negocios/${n.id}/quejas.csv">Exportar quejas (CSV)</a></p>
    <form class="en-linea" method="post" action="/panel/negocios/${n.id}/probar-correo">${csrf(req)}
      <button class="secundario">Enviar correo de prueba</button><span class="nota">a ${esc(correos.texto(n.correo))}</span></form>
  </div>
</section>

<div class="kpis">
  <div class="kpi"><b>${r.total}</b><span>Calificaciones</span></div>
  <div class="kpi"><b>${r.promedio}</b><span>Promedio ★</span></div>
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

<section class="tarjeta">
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
  <a class="volver" href="/panel/negocios/${n.id}">← ${esc(n.nombre)}</a>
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

function admin(req, usuarios, { errores: e = [], ok } = {}) {
  const opcionesPlan = (actual) => Object.entries(config.planes)
    .map(([k, p]) => `<option value="${k}"${k === actual ? ' selected' : ''}>${esc(p.nombre)} (${limiteTxt(p.negocios)})</option>`).join('');
  return layout(req, 'Cuentas', `
<h1>Cuentas de clientes</h1>
${errores(e)}${ok ? `<p class="ok">${esc(ok)}</p>` : ''}
<div class="dos-col">
<form class="tarjeta" method="post" action="/admin/usuarios">${csrf(req)}
  <h2>Crear cuenta para un cliente</h2>
  <label>Nombre<input name="nombre" required maxlength="100"></label>
  <label>Correo<input type="email" name="email" required maxlength="150"></label>
  <label>Contraseña temporal (mínimo 8)<input name="password" required minlength="8"></label>
  <label>Plan<select name="plan">${opcionesPlan('basico')}</select></label>
  <label>Pagado hasta<input type="date" name="pagado_hasta" value="${esc(req.fechaInicialPago || '')}">
    <small>Último día pagado. Déjalo vacío para que no venza.</small></label>
  <button class="primario">Crear cuenta</button>
</form>
<div class="tarjeta"><h2>Planes</h2>${Object.values(config.planes).map((p) => `<p><b>${esc(p.nombre)}</b>: ${limiteTxt(p.negocios)} negocio(s)</p>`).join('')}
<p class="nota">El cobro se hace fuera del sistema. Cuando un cliente te pague, dale <b>«+1 mes»</b>. Si llega su fecha sin pago,
tiene ${config.suscripcion.diasGracia} día(s) de gracia y luego su cuenta se suspende sola (su link y su QR muestran "no disponible").
Nada se borra: al registrar el pago se reactiva al instante.</p></div>
</div>
<section class="tarjeta"><div class="tabla"><table class="stack">
<thead><tr><th>Cliente</th><th>Correo</th><th>Negocios</th><th>Plan</th><th>Suscripción</th><th>Pago</th></tr></thead>
<tbody>${usuarios.map((u) => {
    const [txt, cls] = ESTADOS[u.suscripcion.estado];
    const esAdmin = u.email === config.superadminEmail;
    return `<tr><td>${esc(u.nombre)}<br><small>Alta: ${fecha(u.creado_en, false)}</small></td><td>${esc(u.email)}</td><td>${u.negocios}</td>
<td><form class="en-linea" method="post" action="/admin/usuarios/${u.id}/plan">${csrf(req)}<select name="plan">${opcionesPlan(u.plan)}</select><button class="secundario">Guardar</button></form></td>
<td><span class="${cls}">${txt}</span>${u.pagado_hasta ? `<br><small>Pagado hasta ${esc(fechaCorta(u.pagado_hasta))}</small>` : ''}</td>
<td>${esAdmin ? '<small>Tu cuenta no vence</small>' : `<form class="en-linea" method="post" action="/admin/usuarios/${u.id}/pago">${csrf(req)}<button class="primario">+1 mes</button></form>
<form class="en-linea" method="post" action="/admin/usuarios/${u.id}/vence">${csrf(req)}<input type="date" name="pagado_hasta" value="${esc(u.pagado_hasta || '')}" aria-label="Pagado hasta"><button class="secundario">Fijar fecha</button></form>`}</td></tr>`;
  }).join('')}</tbody>
</table></div></section>`);
}

function portada(req) {
  return layout(req, 'ReviewMe', `
<section class="angosto centro portada">
  <span class="isotipo grande">${isotipo({ tam: 38, c: '#FFFFFF' })}</span>
  <h1>ReviewMe</h1>
  <p class="por">by StarTap</p>
  <p class="nota">Más reseñas de 5 estrellas en Google. Y las quejas, directo a tu correo.</p>
  <a class="primario" href="/entrar">Entrar al panel</a>
</section>`);
}

module.exports = { entrar, registro, cuenta, inicio, formNegocio, negocio, queja, admin, portada, suspendida };
