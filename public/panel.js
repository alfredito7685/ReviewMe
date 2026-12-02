// Panel: navegación suave (AJAX), copiar link, sucursales solo para restaurante y vista previa de imágenes.
//
// Navegación suave: los links y formularios NORMALES del panel se cargan por fetch y solo se cambia el contenido de
// la página, sin parpadeo. El servidor no cambia: si algo falla (sin internet, error raro), se hace la navegación de
// siempre. El botón "atrás" y los links guardados siguen funcionando. Para excluir un link o formulario: data-normal.
(() => {
  const ORIGEN = location.origin;
  let enCurso = null;

  // ---------- Comportamiento de cada página (se vuelve a ejecutar después de cada cambio) ----------
  function iniciar(raiz) {
    pintarBoton();

    // Soporte: las opciones de pago solo se ven con el tema "Pagos y suscripción"
    raiz.querySelectorAll('form').forEach((f) => {
      const extras = f.querySelectorAll('[data-si-tema]');
      if (!extras.length) return;
      const revisarTema = () => {
        const tema = f.querySelector('input[name=tipo]:checked')?.value;
        extras.forEach((x) => { x.hidden = !x.dataset.siTema.split(' ').includes(tema); });
      };
      f.querySelectorAll('input[name=tipo]').forEach((r) => r.addEventListener('change', revisarTema));
      revisarTema();
    });

    // Formularios que se guardan solos al cambiar una opción (plan y forma de cobro del cliente)
    raiz.querySelectorAll('form[data-autoguardar]').forEach((f) => {
      f.querySelectorAll('.sin-js').forEach((b) => (b.hidden = true));
      f.addEventListener('change', () => (f.requestSubmit ? f.requestSubmit() : f.submit()));
    });

    // Admin: buscar y filtrar clientes
    const lista = raiz.querySelector('[data-clientes]');
    if (lista) {
      const filas = [...lista.querySelectorAll('a.fila-cliente')];
      const buscar = lista.querySelector('[data-buscar-cliente]');
      const vacio = lista.querySelector('.vacio-filtro');
      let filtro = 'todos';
      const aplicar = () => {
        const t = (buscar?.value || '').trim().toLowerCase();
        let visibles = 0;
        filas.forEach((f) => {
          const pasa = (!t || f.dataset.texto.includes(t))
            && (filtro === 'todos' || (filtro === 'anual' ? f.dataset.ciclo === 'anual' : f.dataset.grupo === filtro));
          f.hidden = !pasa; if (pasa) visibles++;
        });
        if (vacio) vacio.hidden = visibles > 0;
      };
      buscar?.addEventListener('input', aplicar);
      lista.querySelectorAll('[data-filtro]').forEach((b) => b.addEventListener('click', () => {
        filtro = b.dataset.filtro;
        lista.querySelectorAll('[data-filtro]').forEach((x) => { x.classList.toggle('activo', x === b); x.setAttribute('aria-pressed', String(x === b)); });
        aplicar();
      }));
    }

    // Admin, nueva cuenta: la fecha de pago se ajusta a 1 mes o 1 año (si no la cambiaste a mano)
    const ciclo = raiz.querySelector('[data-ciclo-nuevo]');
    const fechaPago = raiz.querySelector('[data-pagado-hasta]');
    if (ciclo && fechaPago) {
      let tocada = false;
      fechaPago.addEventListener('input', () => { tocada = true; });
      ciclo.querySelectorAll('input[name=ciclo]').forEach((r) => r.addEventListener('change', () => {
        if (!tocada && r.checked) fechaPago.value = ciclo.dataset['fecha' + r.value.charAt(0).toUpperCase() + r.value.slice(1)] || fechaPago.value;
      }));
    }
    const sucursales = raiz.querySelector('[data-si-tipo]');
    if (sucursales) {
      const revisar = () => {
        sucursales.hidden = !raiz.querySelector('input[name=tipo_encuesta][value=restaurante]').checked;
      };
      raiz.querySelectorAll('input[name=tipo_encuesta]').forEach((i) => i.addEventListener('change', revisar));
      revisar();
    }

    raiz.querySelectorAll('.subida input[type=file]').forEach((input) =>
      input.addEventListener('change', () => {
        const f = input.files[0];
        if (!f) return;
        const caja = input.closest('.subida');
        let img = caja.querySelector('img');
        if (!img) {
          img = document.createElement('img');
          caja.querySelector('.flecha')?.replaceWith(img);
        }
        img.src = URL.createObjectURL(f);
        caja.querySelector('small').textContent = f.name;
      })
    );
  }

  // ---------- Portada 3D: la escena se inclina un poco siguiendo el mouse ----------
  if (!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    document.addEventListener('pointermove', (e) => {
      const m = document.querySelector('[data-escena3d] .escena-mundo');
      if (!m || e.pointerType === 'touch') return;
      const x = e.clientX / innerWidth - 0.5;
      const y = e.clientY / innerHeight - 0.5;
      m.style.setProperty('--ry', `${(-18 + x * 22).toFixed(1)}deg`);
      m.style.setProperty('--rx', `${(8 - y * 14).toFixed(1)}deg`);
    }, { passive: true });
  }

  // ---------- Modo claro / oscuro ----------
  // Sin elección guardada se usa el del sistema (celular/computadora). El botón guarda la elección en este navegador.
  const sistemaOscuro = () => window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
  const temaActual = () => document.documentElement.dataset.tema || 'oscuro'; // el diseño glass es oscuro por defecto
  function pintarBoton() {
    const oscuro = temaActual() === 'oscuro';
    document.querySelectorAll('[data-tema-boton]').forEach((b) => {
      b.dataset.modo = oscuro ? 'oscuro' : 'claro'; // el CSS muestra el sol en oscuro y la luna en claro
      b.setAttribute('aria-label', oscuro ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro');
      b.title = oscuro ? 'Modo claro' : 'Modo oscuro';
    });
  }
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-tema-boton]')) return;
    const nuevo = temaActual() === 'oscuro' ? 'claro' : 'oscuro';
    document.documentElement.dataset.tema = nuevo;
    try { localStorage.setItem('rm_tema', nuevo); } catch { /* modo privado: solo dura esta visita */ }
    pintarBoton();
  });
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', pintarBoton);

  // Copiar link (delegado: funciona en cualquier página)
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-copiar]');
    if (!b) return;
    const input = document.getElementById(b.dataset.copiar);
    try {
      await navigator.clipboard.writeText(input.value);
    } catch {
      input.select();
      document.execCommand('copy');
    }
    const antes = b.textContent;
    b.textContent = '¡Copiado!';
    setTimeout(() => (b.textContent = antes), 1600);
  });

  // ---------- Navegación suave ----------
  const soportado = 'fetch' in window && 'DOMParser' in window && history.pushState;
  if (soportado) {
    history.scrollRestoration = 'manual';
    history.replaceState({ suave: true, y: 0 }, '', location.href);
  }

  const mismoSitio = (url) => url.origin === ORIGEN;
  const esArchivo = (url) => /\.(png|csv|jpe?g|webp|svg|pdf)$/i.test(url.pathname);
  const rutaDe = (u) => new URL(u, ORIGEN).pathname;

  function aviso(texto, tipo) {
    document.querySelector('.toast')?.remove();
    const t = document.createElement('div');
    t.className = `toast ${tipo}`;
    t.setAttribute('role', 'status');
    t.textContent = texto;
    document.body.appendChild(t);
    setTimeout(() => t.classList.add('fuera'), 3800);
    setTimeout(() => t.remove(), 4300);
  }

  function cargando(si) {
    document.documentElement.classList.toggle('cargando', si);
  }

  // Pinta la respuesta. Si no es una página del panel, la muestra tal cual (como una navegación normal).
  function pintar(html, { conservarScroll, y }) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    if (!doc.querySelector('main.contenido')) {
      document.open();
      document.write(html);
      document.close();
      return;
    }
    const yAntes = window.scrollY;
    document.title = doc.title;
    doc.body.querySelectorAll('script').forEach((s) => s.remove());
    document.body.replaceChildren(...doc.body.childNodes);
    iniciar(document);

    if (y !== undefined) window.scrollTo(0, y);
    else if (conservarScroll) {
      window.scrollTo(0, yAntes);
      // Si el mensaje de resultado quedó arriba, fuera de la vista, se muestra también como aviso flotante
      const msg = document.querySelector('main .error, main .ok, main .exito');
      if (msg && yAntes > 120) aviso(msg.textContent.trim().replace(/\s+/g, ' '), msg.classList.contains('error') ? 'error' : 'ok');
    } else {
      window.scrollTo(0, 0);
      document.querySelector('main h1')?.setAttribute('tabindex', '-1');
      document.querySelector('main h1')?.focus({ preventScroll: true });
    }
  }

  async function navegar(url, { metodo = 'GET', cuerpo, push = true, y, boton } = {}) {
    enCurso?.abort();
    const control = new AbortController();
    enCurso = control;
    const desde = location.href;
    history.replaceState({ ...(history.state || {}), suave: true, y: window.scrollY }, '', desde);
    cargando(true);
    if (boton) boton.disabled = true;
    try {
      const r = await fetch(url, { method: metodo, body: cuerpo, signal: control.signal, credentials: 'same-origin' });
      const tipo = r.headers.get('content-type') || '';
      if (!tipo.includes('text/html')) {
        // No es una página (archivo, etc.): navegación normal
        if (metodo === 'GET') location.assign(url);
        else location.reload();
        return;
      }
      const html = await r.text();
      if (control.signal.aborted) return;

      // A qué URL corresponde lo que se muestra:
      // - si el servidor redirigió, a la URL final;
      // - si fue un formulario que respondió directo (errores, mensajes), se queda en la página actual.
      const final = metodo === 'GET' || r.redirected ? r.url : desde;
      const mismaPagina = rutaDe(final) === rutaDe(desde);
      if (push && final !== desde) history.pushState({ suave: true, y: 0 }, '', final);
      else if (!push) history.replaceState({ suave: true, y: y || 0 }, '', final);

      pintar(html, { conservarScroll: metodo !== 'GET' && mismaPagina, y });
    } catch (err) {
      if (err.name === 'AbortError') return;
      // Sin conexión u otro problema: navegación normal (el navegador mostrará su propio error)
      if (metodo === 'GET') location.assign(url);
      else aviso('No se pudo conectar. Revisa tu internet y vuelve a intentarlo.', 'error');
    } finally {
      if (enCurso === control) {
        cargando(false);
        enCurso = null;
      }
      if (boton && boton.isConnected) boton.disabled = false;
    }
  }

  if (soportado) {
    // Links
    document.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest('a[href]');
      if (!a || a.target || a.hasAttribute('download') || a.closest('[data-normal]')) return;
      const url = new URL(a.href, location.href);
      if (!mismoSitio(url) || esArchivo(url)) return;
      if (url.pathname === location.pathname && url.search === location.search && url.hash) return; // ancla en la misma página
      e.preventDefault();
      navegar(url.href);
    });

    // Formularios
    document.addEventListener('submit', (e) => {
      const form = e.target;
      if (e.defaultPrevented || form.target || form.closest('[data-normal]')) return;
      const boton = e.submitter;
      const url = new URL(boton?.getAttribute('formaction') || form.getAttribute('action') || location.href, location.href);
      if (!mismoSitio(url)) return;
      e.preventDefault();
      const metodo = (boton?.getAttribute('formmethod') || form.method || 'get').toUpperCase();
      let datos;
      try {
        datos = new FormData(form, boton || undefined);
      } catch {
        datos = new FormData(form);
        if (boton?.name) datos.append(boton.name, boton.value);
      }
      if (metodo === 'GET') {
        url.search = new URLSearchParams(datos).toString();
        navegar(url.href);
      } else {
        // Con archivos se manda como multipart; si no, como formulario normal
        const conArchivos = form.enctype === 'multipart/form-data';
        navegar(url.href, { metodo, cuerpo: conArchivos ? datos : new URLSearchParams(datos), boton });
      }
    });

    // Atrás / adelante
    window.addEventListener('popstate', (e) => {
      navegar(location.href, { push: false, y: e.state?.y || 0 });
    });
  }

  iniciar(document);
})();
