// Encuesta de restaurantes: muestra un paso a la vez y revisa cada paso antes de avanzar
(() => {
  const f = document.querySelector('form.encuesta');
  if (!f) return;
  f.classList.add('js');
  const pasos = [...f.querySelectorAll('.paso')];
  let actual = Math.max(0, Math.min(pasos.length - 1, (Number(f.dataset.pasoInicial) || 1) - 1));

  function mostrar(n, desplazar = true) {
    actual = n;
    pasos.forEach((p, k) => p.classList.toggle('activo', k === n));
    if (desplazar) f.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // Campos que solo aparecen según otra respuesta (a domicilio, se sintió mal)
  function condicionales() {
    f.querySelectorAll('[data-si]').forEach((el) => {
      const [campo, valor] = el.dataset.si.split('=');
      const visible = [...f.querySelectorAll(`input[name="${campo}"]`)].some((i) => i.checked && i.value === valor);
      el.hidden = !visible;
      el.querySelectorAll('[data-requerido]').forEach((x) => (x.required = visible));
    });
  }

  function pasoValido(p) {
    let primero = null;
    p.querySelectorAll('.falta').forEach((g) => g.classList.remove('falta'));
    p.querySelectorAll('input, select, textarea').forEach((el) => {
      if (el.closest('[hidden]') || el.checkValidity()) return;
      primero = primero || el;
      el.closest('[data-req], .mini-est, .area')?.classList.add('falta');
    });
    p.querySelectorAll('[data-min]').forEach((g) => {
      if (g.querySelectorAll('input:checked').length < Number(g.dataset.min)) {
        g.classList.add('falta');
        primero = primero || g.querySelector('input');
      }
    });
    if (primero) {
      const visible = primero.closest('.chip, .fila, .mini-est') ? null : primero;
      if (visible) visible.reportValidity();
      else {
        primero.closest('[data-req], [data-min], .area')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        primero.focus({ preventScroll: true });
      }
      return false;
    }
    return true;
  }

  f.addEventListener('click', (e) => {
    if (e.target.closest('[data-siguiente]') && pasoValido(pasos[actual])) mostrar(actual + 1);
    else if (e.target.closest('[data-atras]')) mostrar(actual - 1);
  });
  f.addEventListener('change', (e) => {
    condicionales();
    e.target.closest('.falta')?.classList.remove('falta');
  });
  f.addEventListener('submit', (e) => {
    condicionales();
    if (!pasoValido(pasos[actual])) return e.preventDefault();
    const b = f.querySelector('button:not([type=button])');
    if (b) { b.disabled = true; b.textContent = 'Enviando…'; }
  });
  f.querySelectorAll('.subir input').forEach((i) =>
    i.addEventListener('change', () => {
      i.nextElementSibling.textContent = i.files[0] ? 'Foto: ' + i.files[0].name : '+ Subir foto del platillo o del ticket';
    })
  );

  condicionales();
  mostrar(actual, false);
})();
