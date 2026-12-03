const { esc, documento, isotipo, logo3d } = require('./comun');
const { OPC, CAMPOS_OPCIONALES } = require('../lib/encuesta');
const config = require('../config');

const ICONO_NEGOCIO = '<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1M11 21v-3h2v3"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#fff" stroke-width="3" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>';

// Texto blanco o casi negro sobre el color del negocio: el que se lea mejor (contraste WCAG AA siempre que se pueda)
function textoSobre(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return '#fff';
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const conBlanco = 1.05 / (l + 0.05), conNegro = (l + 0.05) / (0.012 + 0.05);
  return conBlanco >= 4.5 || conBlanco >= conNegro ? '#fff' : '#1d1d1f';
}
function marca(n) {
  return `style="--p:${esc(n.color_principal)};--s:${esc(n.color_secundario)};--fondo:${esc(n.color_fondo)};--tarjeta:${esc(n.color_tarjeta)};--est:${esc(n.color_estrellas)};--p-texto:${textoSobre(n.color_principal)};--s-texto:${textoSobre(n.color_secundario)}"`;
}
const logoImg = (n, clase = 'logo') =>
  `<div class="${clase}">${n.logo ? `<img src="/uploads/${esc(n.logo)}" alt="${esc(n.nombre)}">` : ICONO_NEGOCIO}</div>`;
const pie = `<p class="powered">Con la tecnología de ${logo3d(18)} <b>${esc(config.marca.completa)}</b></p>`;
const volver = (n) => `<a class="volver" href="/r/${esc(n.slug)}">← Volver al inicio</a>`;
const trampa = '<input class="trampa" name="sitio_web" tabindex="-1" autocomplete="off" aria-hidden="true">';

// Mensaje de error junto al campo (el servidor lo llena si hubo error; el navegador lo usa al validar)
const msg = (campos, k) => `<p class="msg-error" data-msg-de="${k}"${campos[k] ? '' : ' hidden'}>${esc(campos[k] || '')}</p>`;
const resumenErrores = (errores) => (errores.length
  ? `<div class="error" role="alert"><b>Revisa ${errores.length === 1 ? 'este dato' : `estos ${errores.length} datos`}:</b><ul>${errores.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : '');

// Un solo dato de contacto: WhatsApp o correo
function bloqueContacto(v, campos, campoTel) {
  return `<fieldset class="contacto${campos.contacto ? ' falta' : ''}" data-contacto="${campoTel}" data-msg="Déjanos tu WhatsApp o tu correo para poder responderte.">
    <legend class="campo">¿Cómo te contactamos? <em>*</em> <small>Con uno basta</small></legend>
    <div class="dos">
      <label class="campo">WhatsApp
        <input type="tel" name="${campoTel}" maxlength="30" inputmode="tel" placeholder="614 123 4567" value="${v(campoTel)}" autocomplete="tel"
          data-msg="Revisa tu WhatsApp: debe tener 10 dígitos.">${msg(campos, campoTel)}</label>
      <label class="campo">o correo
        <input type="email" name="correo" maxlength="150" placeholder="tu@correo.com" value="${v('correo')}" autocomplete="email"
          data-msg="Revisa tu correo: parece que le falta algo (ej. nombre@gmail.com).">${msg(campos, 'correo')}</label>
    </div>
    ${msg(campos, 'contacto')}
  </fieldset>`;
}

// Portada de marca del negocio: su banner (o un degradado con sus colores) a todo lo ancho, detrás de la hoja
const cubierta = (n) => `<div class="cubierta${n.banner ? ' con-imagen' : ''}" aria-hidden="true">${n.banner ? `<img src="/uploads/${esc(n.banner)}" alt="" fetchpriority="high">` : ''}</div>`;

function pagina(n, titulo, cuerpo, scripts) {
  return documento({ titulo: `${titulo} · ${n.nombre}${n.local ? ` · ${n.local}` : ''}`, css: 'embudo.css', bodyAttrs: marca(n), cuerpo: cubierta(n) + cuerpo, scripts });
}

// ---------- Página 4: calificar con estrellas ----------
function estrellas(n, { error } = {}) {
  const radios = [5, 4, 3, 2, 1].map((i) => `<input type="radio" id="e${i}" name="estrellas" value="${i}" required>` +
    `<label for="e${i}"><span class="s" aria-hidden="true">★</span><span class="num">${i}</span><span class="sr">${i} estrella${i > 1 ? 's' : ''}</span></label>`).join('');
  return pagina(n, '¿Cómo fue tu experiencia?', `
<main class="embudo">
  <div class="marco">
    <span class="agarre" aria-hidden="true"></span>
    ${logoImg(n)}
    ${n.local ? `<p class="local-encuesta">${esc(n.local)}</p>` : ''}
    <p class="saludo">¡Gracias por tu preferencia!</p>
    <h1>¿Cómo fue tu experiencia?</h1>
    <form class="caja" method="post" action="/r/${esc(n.slug)}">
      ${error ? `<p class="error">${esc(error)}</p>` : ''}
      <fieldset class="estrellas"><legend class="sr">Califica de 1 a 5 estrellas</legend>${radios}</fieldset>
      <p class="valor" aria-hidden="true"><span data-v="0">Toca una estrella</span><span data-v="1">Muy mala</span><span data-v="2">Mala</span><span data-v="3">Regular</span><span data-v="4">Buena</span><span data-v="5">¡Excelente!</span></p>
      <ul class="checks">
        <li><i>${CHECK}</i>Toma menos de 10 segundos</li>
        <li><i>${CHECK}</i>Ayuda a los negocios locales a mejorar</li>
        <li><i>${CHECK}</i>Tu opinión importa</li>
      </ul>
      ${trampa}
      <button class="enviar">Enviar opinión</button>
      ${pie}
    </form>
  </div>
</main>`);
}

// ---------- Página 5: formulario sencillo ----------
function sencilla(n, { token, valores = {}, errores = [], campos = {} }) {
  const v = (k) => esc(valores[k]);
  return pagina(n, 'Comparte tu opinión', `
<main class="embudo angosto">
  <div class="hoja">
    <p class="ceja">Opinión</p>
    <h1 class="centro">Comparte tu opinión</h1>
    <p class="sub centro">Ayúdanos a mejorar contándonos tu experiencia.</p>
    <form class="tarjeta formulario" method="post" action="/r/${esc(n.slug)}/opinion" enctype="multipart/form-data" novalidate>
      ${resumenErrores(errores)}
      <input type="hidden" name="c" value="${esc(token)}">
      <label class="campo">Tu opinión <em>*</em>
        <textarea name="opinion" rows="4" maxlength="2000" required placeholder="¿Qué te gustó o cómo podemos mejorar?"
          data-msg="Cuéntanos tu opinión.">${v('opinion')}</textarea>${msg(campos, 'opinion')}</label>
      ${bloqueContacto(v, campos, 'telefono')}
      ${trampa}
      <button class="primario boton-enviar">Enviar opinión</button>
      <p class="legal">Al enviar aceptas el <a href="/privacidad" target="_blank">aviso de privacidad</a>.</p>
    </form>
    ${pie}
  </div>
  ${volver(n)}
</main>`, ['encuesta.js']);
}

// ---------- Encuesta de restaurante: lo esencial en una pantalla y detalles opcionales ----------
function opciones(name, lista, valores, { tipo = 'radio', requerido = false, valorDe = (x) => x } = {}) {
  const sel = new Set((Array.isArray(valores) ? valores : [valores]).filter(Boolean).map(String));
  return lista.map((o, i) => {
    const val = valorDe(o, i);
    return `<label class="chip"><input type="${tipo}" name="${name}" value="${esc(val)}"${sel.has(String(val)) ? ' checked' : ''}${requerido && tipo === 'radio' && i === 0 ? ' required' : ''}><span>${esc(o)}</span></label>`;
  }).join('');
}
function filas(name, lista, valores, requerido) {
  const sel = String(valores || '');
  return lista.map((o, i) => `<label class="fila"><input type="radio" name="${name}" value="${esc(o)}"${sel === o ? ' checked' : ''}${requerido && i === 0 ? ' required' : ''}><span>${esc(o)}</span></label>`).join('');
}
function restaurante(n, { token, valores: b = {}, errores = [], campos = {} }) {
  const v = (k) => esc(b[k]);
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: config.zonaHoraria });
  const falta = (k) => (campos[k] ? ' falta' : '');
  // Si el cliente ya había llenado algo opcional (o hay un error ahí), la sección queda abierta
  const abrirExtra = CAMPOS_OPCIONALES.some((k) => (Array.isArray(b[k]) ? b[k].length : b[k])) || campos.fecha || campos.foto;
  const pocas = n.sucursales.length && n.sucursales.length <= 6;

  return pagina(n, 'Cuéntanos qué pasó', `
<main class="embudo angosto">
  <form class="hoja encuesta formulario" method="post" action="/r/${esc(n.slug)}/opinion" enctype="multipart/form-data" novalidate>
    <header class="cabeza">${logoImg(n, 'logo-mini')}<b>${esc(n.nombre)}${n.local ? `<small class="local">${esc(n.local)}</small>` : ''}</b></header>
    <h1>Cuéntanos qué pasó</h1>
    <p class="sub">Lamentamos que tu visita no fuera la mejor. Toma menos de un minuto y le llega directo al gerente.</p>
    ${resumenErrores(errores)}
    <input type="hidden" name="c" value="${esc(token)}">
    ${trampa}

    <div class="tarjeta">
      ${n.sucursales.length ? `
      <fieldset class="grupo${falta('sucursal')}" data-req data-msg="Elige la sucursal que visitaste.">
        <legend class="campo">¿Qué sucursal visitaste? <em>*</em></legend>
        ${pocas
          ? `<div class="chips">${opciones('sucursal', n.sucursales, b.sucursal, { requerido: true })}</div>`
          : `<select name="sucursal" required aria-label="Sucursal"><option value="">Elige una sucursal</option>${n.sucursales.map((x) =>
              `<option${b.sucursal === x ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>`}
        ${msg(campos, 'sucursal')}
      </fieldset>` : ''}

      <label class="campo">¿Qué pasó? <em>*</em>
        <textarea name="que_paso" rows="4" required maxlength="2000" placeholder="Cuéntanos con tus palabras qué pasó…"
          data-msg="Cuéntanos qué pasó, aunque sea en una línea.">${v('que_paso')}</textarea>${msg(campos, 'que_paso')}</label>

      <fieldset class="grupo${falta('sintio')}" data-req data-msg="Elige «Sí» o «No».">
        <legend class="campo">¿Alguien se sintió mal después de comer? <em>*</em></legend>
        <div class="chips">${opciones('sintio', OPC.sintio, b.sintio, { requerido: true })}</div>
        ${msg(campos, 'sintio')}
      </fieldset>
      <div data-si="sintio=Sí" class="salud">
        <p class="aviso">Lo sentimos mucho. Con estos datos el gerente te contactará hoy mismo.</p>
        <label class="campo">¿Qué síntomas tuvieron? <em>*</em>
          <textarea name="sintomas" rows="3" maxlength="1000" data-requerido data-msg="Cuéntanos qué síntomas tuvieron.">${v('sintomas')}</textarea>${msg(campos, 'sintomas')}</label>
        <label class="campo">¿A qué hora comieron? <em>*</em>
          <input name="hora_comida" maxlength="60" placeholder="Ej. 2:30 pm" value="${v('hora_comida')}" data-requerido data-msg="Dinos a qué hora comieron.">${msg(campos, 'hora_comida')}</label>
        <label class="check${falta('consentimiento_salud')}"><input type="checkbox" name="consentimiento_salud" value="si"${b.consentimiento_salud === 'si' ? ' checked' : ''} data-requerido
          data-msg="Necesitamos tu permiso para usar esta información y atender tu caso.">
          <span>Acepto que usen esta información de salud solo para atender mi caso.</span></label>
        ${msg(campos, 'consentimiento_salud')}
      </div>

      ${bloqueContacto(v, campos, 'whatsapp')}

      <label class="campo">Tu nombre <small>(opcional)</small>
        <input name="nombre" maxlength="100" placeholder="Para saber cómo dirigirnos a ti" value="${v('nombre')}" autocomplete="name"></label>
    </div>

    <details class="extra"${abrirExtra ? ' open' : ''}>
      <summary><span><b>Ayúdanos con más detalles</b><small>Opcional · nos ayuda a que no vuelva a pasar</small></span></summary>
      <div class="tarjeta">
        <p class="campo">¿Qué falló? <small>Puedes elegir varias</small></p>
        <div class="chips">${opciones('fallo', OPC.fallo, b.fallo, { tipo: 'checkbox' })}</div>
        <label class="campo">¿Qué platillo o bebida?
          <input name="platillo" maxlength="150" placeholder="Ej. Enchiladas suizas" value="${v('platillo')}"></label>
        <p class="campo">¿Qué pasó con la comida?</p>
        <div class="chips">${opciones('comida', OPC.comida, b.comida, { tipo: 'checkbox' })}</div>
        <p class="campo">¿Cuánto tiempo esperaste?</p>
        <div class="chips">${opciones('espera', OPC.espera, b.espera)}</div>
        <p class="campo">¿Qué te gustaría que hiciéramos?</p>
        <div class="chips">${opciones('solucion', OPC.solucion, b.solucion)}</div>
        <p class="campo">¿Cómo fue tu pedido?</p>
        <div class="chips">${opciones('pedido', OPC.pedido, b.pedido)}</div>
        <div data-si="pedido=A domicilio">
          <p class="campo">¿Por dónde pediste?</p>
          <div class="chips">${opciones('canal', OPC.canal, b.canal)}</div>
        </div>
        <div class="dos">
          <label class="campo">Fecha de la visita
            <input type="date" name="fecha" max="${hoy}" value="${v('fecha')}" data-msg="Revisa la fecha de tu visita.">${msg(campos, 'fecha')}</label>
          <label class="campo">Ticket o pedido
            <input name="ticket" maxlength="40" placeholder="Ej. 004512" value="${v('ticket')}"></label>
        </div>
        <p class="campo">Turno</p>
        <div class="chips">${opciones('turno', OPC.turno, b.turno)}</div>
        <label class="campo">¿Quién te atendió?
          <input name="atendio" maxlength="100" placeholder="Nombre del mesero o cajero" value="${v('atendio')}"></label>
        <p class="campo">¿Volverías a visitarnos?</p>
        <div class="chips">${opciones('volveria', OPC.volveria, b.volveria)}</div>
        <p class="campo">Foto del platillo o del ticket</p>
        <label class="subir"><input type="file" name="foto" accept="image/png,image/jpeg,image/webp"><span>+ Subir foto</span></label>
        ${msg(campos, 'foto')}
      </div>
    </details>

    <label class="check acepta${falta('acepta')}"><input type="checkbox" name="acepta" value="si" required${b.acepta === 'si' ? ' checked' : ''}
      data-msg="Acepta el aviso de privacidad para poder enviar tu comentario.">
      <span>Acepto que me contacten sobre este comentario y el <a href="/privacidad" target="_blank">aviso de privacidad</a>.</span></label>
    ${msg(campos, 'acepta')}
    <button class="primario boton-enviar">Enviar al gerente</button>
    ${pie}
  </form>
</main>`, ['encuesta.js']);
}

// ---------- Gracias (página 5, derecha) ----------
function gracias(n) {
  return pagina(n, '¡Gracias!', `
<main class="embudo angosto">
  <div class="hoja">
    <div class="tarjeta centro gracias">
      <div class="palomita"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>
      <h1>¡Gracias!</h1>
      <p class="sub">Tu opinión se envió correctamente.</p>
    </div>
    <p class="powered">Tu opinión ayuda a los negocios a mejorar.</p>
  </div>
  ${volver(n)}
</main>`);
}

function noEncontrado() {
  return documento({ titulo: 'No encontrado', css: 'embudo.css', cuerpo: `
<main class="embudo angosto"><div class="hoja"><div class="tarjeta centro"><h1>Este link no existe</h1>
<p class="sub">Revisa que esté bien escrito o pídele al negocio su link de opinión.</p></div></div></main>` });
}

// Cuando la cuenta del negocio está suspendida (sin mencionar pagos)
function noDisponible(n) {
  return pagina(n, 'No disponible', `
<main class="embudo angosto"><div class="hoja">${logoImg(n)}<div class="tarjeta centro">
<h1>No disponible por el momento</h1>
<p class="sub">Este servicio no está disponible en este momento. Gracias por tu visita.</p></div></div></main>`);
}

function privacidad() {
  const p = config.privacidad;
  return documento({ titulo: 'Aviso de privacidad', css: 'embudo.css', cuerpo: `
<main class="embudo angosto"><article class="hoja tarjeta legal-doc">
<h1>Aviso de privacidad</h1>
<p><b>${esc(p.responsable)}</b>, con domicilio en ${esc(p.domicilio)}, es responsable del tratamiento de los datos personales que nos compartes al dejar tu opinión sobre un negocio que usa ${esc(config.marca.completa)}.</p>
<h2>Qué datos usamos</h2>
<p>Tu calificación, tus comentarios, tu nombre, correo, teléfono o WhatsApp, los datos de tu visita y, si decides subirla, una foto. Si nos dices que alguien se sintió mal después de comer, también los síntomas y la hora en que comieron; esos son <b>datos personales sensibles</b> y solo los usamos con tu consentimiento expreso.</p>
<h2>Para qué los usamos</h2>
<p>Para que el negocio que visitaste conozca tu experiencia, te contacte y atienda tu caso. No los vendemos ni los usamos para publicidad.</p>
<h2>Con quién los compartimos</h2>
<p>Solo con el negocio al que le dejaste tu opinión.</p>
<h2>Tus derechos ARCO</h2>
<p>Puedes pedir acceso, rectificación, cancelación u oposición al uso de tus datos, o retirar tu consentimiento, escribiendo a <b>${esc(p.correo)}</b>.</p>
<h2>Cambios</h2>
<p>Cualquier cambio a este aviso se publicará en esta misma página.</p>
</article></main>` });
}

module.exports = { estrellas, sencilla, restaurante, gracias, noEncontrado, noDisponible, privacidad };
