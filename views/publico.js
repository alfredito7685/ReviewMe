const { esc, documento } = require('./comun');
const { OPC } = require('../lib/encuesta');
const config = require('../config');

const ICONO_NEGOCIO = '<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1M11 21v-3h2v3"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#fff" stroke-width="3" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>';

function marca(n) {
  return `style="--p:${esc(n.color_principal)};--s:${esc(n.color_secundario)};--fondo:${esc(n.color_fondo)};--tarjeta:${esc(n.color_tarjeta)};--est:${esc(n.color_estrellas)}"`;
}
const logoImg = (n, clase = 'logo') =>
  `<div class="${clase}">${n.logo ? `<img src="/uploads/${esc(n.logo)}" alt="${esc(n.nombre)}">` : ICONO_NEGOCIO}</div>`;
const pie = `<p class="powered">Con la tecnología de <b>${esc(config.marca.completa)}</b></p>`;
const volver = (n) => `<a class="volver" href="/r/${esc(n.slug)}">← Volver al inicio</a>`;
const trampa = '<input class="trampa" name="sitio_web" tabindex="-1" autocomplete="off" aria-hidden="true">';

function pagina(n, titulo, cuerpo, scripts) {
  return documento({ titulo: `${titulo} · ${n.nombre}`, css: 'embudo.css', bodyAttrs: marca(n), cuerpo, scripts });
}

// ---------- Página 4: calificar con estrellas ----------
function estrellas(n, { error } = {}) {
  const radios = [5, 4, 3, 2, 1].map((i) => `<input type="radio" id="e${i}" name="estrellas" value="${i}" required>` +
    `<label for="e${i}"><span class="s" aria-hidden="true">★</span><span class="num">${i}</span><span class="sr">${i} estrella${i > 1 ? 's' : ''}</span></label>`).join('');
  return pagina(n, '¿Cómo fue tu experiencia?', `
<main class="embudo">
  <div class="marco${n.banner ? ' con-banner' : ''}">
    ${n.banner ? `<div class="portada"><img src="/uploads/${esc(n.banner)}" alt=""></div>` : ''}
    ${logoImg(n)}
    <p class="saludo">¡Gracias por tu preferencia!</p>
    <h1>¿Cómo fue tu experiencia?</h1>
    <form class="caja" method="post" action="/r/${esc(n.slug)}">
      ${error ? `<p class="error">${esc(error)}</p>` : ''}
      <fieldset class="estrellas"><legend class="sr">Califica de 1 a 5 estrellas</legend>${radios}</fieldset>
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
function sencilla(n, { token, valores = {}, errores = [] }) {
  const v = (k) => esc(valores[k]);
  return pagina(n, 'Comparte tu opinión', `
<main class="embudo angosto">
  <div class="hoja">
    <p class="ceja">Opinión</p>
    <h1 class="centro">Comparte tu opinión</h1>
    <p class="sub centro">Ayúdanos a mejorar contándonos tu experiencia.</p>
    <form class="tarjeta" method="post" action="/r/${esc(n.slug)}/opinion" enctype="multipart/form-data" novalidate>
      ${errores.length ? `<div class="error"><b>Revisa:</b><ul>${errores.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}
      <input type="hidden" name="c" value="${esc(token)}">
      <label class="campo">Tu opinión <em>*</em>
        <textarea name="opinion" rows="4" maxlength="2000" required placeholder="¿Qué te gustó o cómo podemos mejorar?">${v('opinion')}</textarea></label>
      <label class="campo">Tu correo <em>*</em>
        <input type="email" name="correo" maxlength="150" required placeholder="tu@ejemplo.com" value="${v('correo')}" autocomplete="email"></label>
      <label class="campo">Tu teléfono (opcional)
        <input type="tel" name="telefono" maxlength="30" placeholder="614 123 4567" value="${v('telefono')}" autocomplete="tel"></label>
      ${trampa}
      <button class="primario">Enviar opinión</button>
      <p class="legal">Al enviar aceptas el <a href="/privacidad" target="_blank">aviso de privacidad</a>.</p>
    </form>
    ${pie}
  </div>
  ${volver(n)}
</main>`);
}

// ---------- Páginas 6 a 8: encuesta de restaurantes ----------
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
function estrellasArea(name, valor) {
  return `<span class="mini-est">${[5, 4, 3, 2, 1].map((i) =>
    `<input type="radio" id="${name}-${i}" name="${name}" value="${i}"${String(valor) === String(i) ? ' checked' : ''}${i === 5 ? ' required' : ''}><label for="${name}-${i}" title="${i}"><span aria-hidden="true">★</span><span class="sr">${i}</span></label>`).join('')}</span>`;
}

function restaurante(n, { token, valores: b = {}, errores = [], paso = 1 }) {
  const v = (k) => esc(b[k]);
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: config.zonaHoraria });
  const encabezado = (i, titulo, sub) => `
    <p class="pasos">PASO ${i} DE 4</p><div class="progreso"><i style="width:${i * 25}%"></i></div>
    <h1>${titulo}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}`;
  const nav = (i) => `<div class="botones">${i > 1 ? '<button type="button" class="secundario" data-atras>Atrás</button>' : ''}${i < 4 ? '<button type="button" class="primario" data-siguiente>Siguiente</button>' : '<button class="primario">Enviar</button>'}</div>`;

  return pagina(n, 'Cuéntanos de tu visita', `
<main class="embudo angosto">
  <form class="hoja encuesta" method="post" action="/r/${esc(n.slug)}/opinion" enctype="multipart/form-data" novalidate data-paso-inicial="${paso}">
    <header class="cabeza">${logoImg(n, 'logo-mini')}<b>${esc(n.nombre)}</b></header>
    ${errores.length ? `<div class="error"><b>Revisa:</b><ul>${errores.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}
    <input type="hidden" name="c" value="${esc(token)}">
    ${trampa}

    <section class="paso" data-paso="1">
      ${encabezado(1, 'Cuéntanos de tu visita', 'Lamentamos que tu experiencia no fuera la mejor. Esto toma unos 2 minutos.')}
      <div class="tarjeta">
        <p class="campo">¿Cuándo nos visitaste? <em>*</em></p>
        <input type="date" name="fecha" required max="${hoy}" value="${v('fecha') || hoy}" aria-label="Fecha de la visita">
        <div class="chips" data-req>${opciones('turno', OPC.turno, b.turno, { requerido: true })}</div>
        <p class="campo">¿Cómo fue tu pedido? <em>*</em></p>
        <div data-req>${filas('pedido', OPC.pedido, b.pedido, true)}</div>
        <div data-si="pedido=A domicilio">
          <p class="campo">Si fue a domicilio, ¿por dónde pediste?</p>
          <div class="chips">${opciones('canal', OPC.canal, b.canal)}</div>
        </div>
        ${n.sucursales.length ? `<label class="campo">¿En qué sucursal? <em>*</em>
          <select name="sucursal" required><option value="">Elige una sucursal</option>${n.sucursales.map((s) =>
            `<option${b.sucursal === s ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></label>` : ''}
        <label class="campo">Número de ticket o pedido <small>(opcional)</small>
          <input name="ticket" maxlength="40" placeholder="Ej. 004512" value="${v('ticket')}"></label>
      </div>
      ${nav(1)}
    </section>

    <section class="paso" data-paso="2">
      ${encabezado(2, '¿Qué no salió bien?', 'Puedes elegir varias opciones.')}
      <div class="tarjeta">
        <p class="campo">Elige lo que falló <em>*</em></p>
        <div class="chips" data-min="1">${opciones('fallo', OPC.fallo, b.fallo, { tipo: 'checkbox' })}</div>
        <p class="campo">Califica cada parte de tu visita <em>*</em></p>
        ${OPC.areas.map((a, i) => `<div class="area"><span>${esc(a)}</span>${estrellasArea('area' + i, b['area' + i])}</div>`).join('')}
      </div>
      ${nav(2)}
    </section>

    <section class="paso" data-paso="3">
      ${encabezado(3, 'Danos los detalles')}
      <div class="tarjeta">
        <label class="campo">¿Qué platillo o bebida? <em>*</em>
          <input name="platillo" required maxlength="150" placeholder="Ej. Enchiladas suizas" value="${v('platillo')}"></label>
        <p class="campo">¿Qué pasó con la comida?</p>
        <div class="chips">${opciones('comida', OPC.comida, b.comida, { tipo: 'checkbox' })}</div>
        <p class="campo">¿Cuánto tiempo esperaste?</p>
        <div class="chips">${opciones('espera', OPC.espera, b.espera)}</div>
        <label class="campo">¿Quién te atendió? <small>(opcional)</small>
          <input name="atendio" maxlength="100" placeholder="Nombre del mesero o cajero" value="${v('atendio')}"></label>
        <p class="campo">¿Alguien se sintió mal después de comer? <em>*</em></p>
        <div class="chips" data-req>${opciones('sintio', OPC.sintio, b.sintio, { requerido: true })}</div>
        <p class="aviso">Si respondes «Sí», te preguntaremos los síntomas y a qué hora comiste, y el gerente te contactará el mismo día.</p>
        <div data-si="sintio=Sí" class="salud">
          <label class="campo">¿Qué síntomas tuvieron? <em>*</em>
            <textarea name="sintomas" rows="3" maxlength="1000" data-requerido>${v('sintomas')}</textarea></label>
          <label class="campo">¿A qué hora comieron? <em>*</em>
            <input name="hora_comida" maxlength="60" placeholder="Ej. 2:30 pm" value="${v('hora_comida')}" data-requerido></label>
          <label class="check"><input type="checkbox" name="consentimiento_salud" value="si"${b.consentimiento_salud === 'si' ? ' checked' : ''} data-requerido>
            <span>Acepto que usen esta información de salud solo para atender mi caso.</span></label>
        </div>
        <label class="campo">Cuéntanos qué pasó <em>*</em>
          <textarea name="que_paso" rows="4" required maxlength="2000" placeholder="Escribe con tus palabras qué pasó…">${v('que_paso')}</textarea></label>
        <p class="campo">Agrega una foto <small>(opcional)</small></p>
        <label class="subir"><input type="file" name="foto" accept="image/png,image/jpeg,image/webp"><span>+ Subir foto del platillo o del ticket</span></label>
      </div>
      ${nav(3)}
    </section>

    <section class="paso" data-paso="4">
      ${encabezado(4, '¿Cómo lo podemos resolver?')}
      <div class="tarjeta">
        <p class="campo">¿Qué te gustaría que hiciéramos? <em>*</em></p>
        <div data-req>${filas('solucion', OPC.solucion, b.solucion, true)}</div>
        <p class="campo">¿Volverías a visitarnos?</p>
        <div class="chips">${opciones('volveria', OPC.volveria, b.volveria)}</div>
        <label class="campo">Tu nombre <em>*</em>
          <input name="nombre" required maxlength="100" placeholder="Nombre y apellido" value="${v('nombre')}" autocomplete="name"></label>
        <label class="campo">Tu correo <em>*</em>
          <input type="email" name="correo" required maxlength="150" placeholder="tu@ejemplo.com" value="${v('correo')}" autocomplete="email"></label>
        <label class="campo">Tu WhatsApp <small>(opcional)</small>
          <input type="tel" name="whatsapp" maxlength="30" placeholder="614 123 4567" value="${v('whatsapp')}" autocomplete="tel"></label>
        <p class="campo">¿Cómo prefieres que te contactemos? <em>*</em></p>
        <div class="chips" data-req>${opciones('medio', OPC.medio, b.medio || 'WhatsApp', { requerido: true })}</div>
        <label class="check"><input type="checkbox" name="acepta" value="si" required${b.acepta === 'si' ? ' checked' : ''}>
          <span>Acepto que me contacten sobre este comentario y he leído el <a href="/privacidad" target="_blank">aviso de privacidad</a>.</span></label>
      </div>
      ${nav(4)}
    </section>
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
      <div class="palomita"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg></div>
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
