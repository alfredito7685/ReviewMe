// Formularios de queja: campos que aparecen según la respuesta, y avisos claros junto a cada dato que falta.
// Si este archivo no carga, el servidor valida igual y muestra los mismos mensajes.
(() => {
  const f = document.querySelector('form.formulario');
  if (!f) return;

  const digitos = (v) => v.replace(/\D/g, '').length;

  // ---------- Campos condicionales (a domicilio, alguien se sintió mal) ----------
  function condicionales() {
    f.querySelectorAll('[data-si]').forEach((el) => {
      const [campo, valor] = el.dataset.si.split('=');
      const visible = [...f.querySelectorAll(`input[name="${campo}"]`)].some((i) => i.checked && i.value === valor);
      el.hidden = !visible;
      el.querySelectorAll('[data-requerido]').forEach((x) => (x.required = visible));
    });
  }

  // ---------- Mensajes junto al campo ----------
  function mensajeDe(clave, contenedor) {
    let p = f.querySelector(`[data-msg-de="${clave}"]`);
    if (!p) {
      p = document.createElement('p');
      p.className = 'msg-error';
      p.dataset.msgDe = clave;
      contenedor.after(p);
    }
    return p;
  }
  function marcar(clave, caja, texto) {
    caja.classList.add('falta');
    const p = mensajeDe(clave, caja);
    p.textContent = texto;
    p.hidden = false;
  }
  function limpiar(clave, caja) {
    caja?.classList.remove('falta');
    const p = f.querySelector(`[data-msg-de="${clave}"]`);
    if (p) p.hidden = true;
  }

  // ---------- Validación ----------
  function validar() {
    const fallas = [];
    const falla = (clave, caja, texto, foco) => {
      marcar(clave, caja, texto);
      fallas.push(foco || caja);
    };

    // Grupos de opciones obligatorios (sucursal, ¿alguien se sintió mal?)
    f.querySelectorAll('[data-req]').forEach((g) => {
      if (g.closest('[hidden]')) return;
      const nombre = g.querySelector('input, select')?.name;
      const ok = g.querySelector('select') ? g.querySelector('select').value : g.querySelector('input:checked');
      if (!ok) falla(nombre, g, g.dataset.msg, g.querySelector('input, select'));
      else limpiar(nombre, g);
    });

    // Textos y casillas obligatorias (qué pasó, síntomas, hora, permisos, aviso de privacidad)
    f.querySelectorAll('textarea[required], input[required]:not([type=radio])').forEach((el) => {
      if (el.closest('[hidden]')) return;
      const caja = el.type === 'checkbox' ? el.closest('.check') : el;
      const vacio = el.type === 'checkbox' ? !el.checked : !el.value.trim();
      if (vacio) falla(el.name, caja, el.dataset.msg || 'Este dato es necesario.', el);
      else limpiar(el.name, caja);
    });

    // Contacto: WhatsApp o correo (con uno basta), y que el que escribió esté bien
    const bloque = f.querySelector('[data-contacto]');
    if (bloque) {
      const tel = f.querySelector(`[name="${bloque.dataset.contacto}"]`);
      const correo = f.querySelector('[name=correo]');
      const hayTel = digitos(tel.value) > 0;
      const hayCorreo = correo.value.trim() !== '';
      if (!hayTel && !hayCorreo) falla('contacto', bloque, bloque.dataset.msg, tel);
      else limpiar('contacto', bloque);
      if (hayTel && (digitos(tel.value) < 10 || digitos(tel.value) > 13)) falla(tel.name, tel, tel.dataset.msg);
      else limpiar(tel.name, tel);
      if (hayCorreo && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo.value.trim())) falla('correo', correo, correo.dataset.msg);
      else limpiar('correo', correo);
    }

    // Fecha opcional, pero si la escribe que no sea futura
    const fecha = f.querySelector('[name=fecha]');
    if (fecha && fecha.value && !fecha.checkValidity()) {
      f.querySelector('details.extra')?.setAttribute('open', '');
      falla('fecha', fecha, fecha.dataset.msg);
    }

    if (fallas.length) {
      const primero = fallas[0];
      primero.scrollIntoView({ behavior: 'smooth', block: 'center' });
      // Solo se enfoca si es para escribir: en opciones (sucursal, Sí/No) el borde de foco parecería una opción ya elegida
      const campo = primero.matches('input, select, textarea') ? primero : primero.querySelector('input, select, textarea');
      if (campo && campo.matches('textarea, select, input:not([type=radio]):not([type=checkbox])')) campo.focus({ preventScroll: true });
      else document.activeElement?.blur();
      return false;
    }
    return true;
  }

  // ---------- Eventos ----------
  f.addEventListener('change', (e) => {
    condicionales();
    const caja = e.target.closest('.falta');
    if (caja) limpiar(e.target.name, caja);
    if (e.target.closest('[data-contacto]')) limpiar('contacto', e.target.closest('[data-contacto]'));
  });
  f.addEventListener('input', (e) => {
    if (e.target.matches('.falta')) limpiar(e.target.name, e.target);
    if (e.target.closest('[data-contacto]')) limpiar('contacto', e.target.closest('[data-contacto]'));
  });
  f.addEventListener('submit', (e) => {
    condicionales();
    if (!validar()) return e.preventDefault();
    const b = f.querySelector('button.boton-enviar');
    if (b) {
      b.disabled = true;
      b.textContent = 'Enviando…';
    }
  });
  f.querySelectorAll('.subir input').forEach((i) =>
    i.addEventListener('change', () => {
      i.nextElementSibling.textContent = i.files[0] ? 'Foto: ' + i.files[0].name : '+ Subir foto';
    })
  );

  condicionales();
})();
