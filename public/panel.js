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
    iniciarPortada(raiz);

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

  // ---------- Movimiento: luz que sigue al cursor, inclinación del teléfono y botones magnéticos ----------
  const sinMovimiento = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const punteroFino = () => !!(window.matchMedia && matchMedia('(pointer: fine)').matches);
  let cuadro = 0, ultimo = null;
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    ultimo = e;
    if (cuadro) return;
    cuadro = requestAnimationFrame(() => {
      cuadro = 0;
      const ev = ultimo;
      // Luz en tarjetas: posición del cursor dentro de la tarjeta
      const t = ev.target.closest?.('a.tarjeta, .l-b');
      if (t) {
        const r = t.getBoundingClientRect();
        t.style.setProperty('--mx', `${ev.clientX - r.left}px`);
        t.style.setProperty('--my', `${ev.clientY - r.top}px`);
      }
      if (sinMovimiento()) return;
      // Teléfono de la portada: se inclina un poco y las etiquetas flotan a distintas profundidades
      const demo = document.querySelector('[data-demo]');
      if (demo) {
        const r = demo.getBoundingClientRect();
        if (r.bottom > 0 && r.top < innerHeight) {
          const x = Math.max(-1, Math.min(1, (ev.clientX - (r.left + r.width / 2)) / (innerWidth / 2)));
          const y = Math.max(-1, Math.min(1, (ev.clientY - (r.top + r.height / 2)) / (innerHeight / 2)));
          demo.style.setProperty('--px', x.toFixed(3));
          demo.style.setProperty('--py', y.toFixed(3));
          const tel = demo.querySelector('[data-tilt]');
          tel?.style.setProperty('--ry', `${(x * 12).toFixed(2)}deg`);
          tel?.style.setProperty('--rx', `${(-y * 8).toFixed(2)}deg`);
        }
      }
      // Botones magnéticos: se acercan unos pixeles al cursor
      document.querySelectorAll('[data-magnetico]').forEach((b) => {
        const r = b.getBoundingClientRect();
        const dx = ev.clientX - (r.left + r.width / 2), dy = ev.clientY - (r.top + r.height / 2);
        const cerca = Math.abs(dx) < r.width / 2 + 24 && Math.abs(dy) < r.height / 2 + 24;
        b.style.translate = cerca ? `${(dx * 0.18).toFixed(1)}px ${(dy * 0.28).toFixed(1)}px` : '';
      });
    });
  }, { passive: true });

  // ---------- Portada: aparición al bajar, línea de pasos, demostración y colores de marca ----------
  function iniciarPortada(raiz) {
    const portada = raiz.querySelector('.l');
    if (!portada) return;
    const quieto = sinMovimiento();

    // Aparición progresiva (con un pequeño escalonado entre hermanos)
    const revelar = [...portada.querySelectorAll('[data-revelar]')];
    revelar.forEach((el) => {
      const hermanos = [...el.parentElement.children].filter((x) => x.hasAttribute('data-revelar'));
      el.style.setProperty('--d', `${Math.min(hermanos.indexOf(el), 5) * 0.08}s`);
    });
    if (quieto || !('IntersectionObserver' in window)) revelar.forEach((el) => el.classList.add('visto'));
    else {
      const io = new IntersectionObserver((entradas) => entradas.forEach((en) => {
        if (en.isIntersecting) { en.target.classList.add('visto'); io.unobserve(en.target); }
      }), { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
      revelar.forEach((el) => io.observe(el));
    }

    // Línea que une los pasos: se llena según cuánto has bajado
    const pasos = portada.querySelector('[data-avance]');
    if (pasos) {
      const medir = () => {
        if (!pasos.isConnected) return window.removeEventListener('scroll', alBajar);
        const r = pasos.getBoundingClientRect();
        const p = quieto ? 1 : Math.max(0, Math.min(1, (innerHeight * 0.75 - r.top) / (r.height || 1)));
        pasos.style.setProperty('--avance', p.toFixed(3));
      };
      let pend = false;
      const alBajar = () => { if (!pend) { pend = true; requestAnimationFrame(() => { pend = false; medir(); }); } };
      window.addEventListener('scroll', alBajar, { passive: true });
      medir();
    }

    // Demostración: tocar una estrella muestra a dónde iría el cliente. Sola, se reproduce en bucle hasta que la tocas.
    const demo = portada.querySelector('[data-demo]');
    if (demo) {
      const min = Number(demo.dataset.min) || 4;
      const botones = [...demo.querySelectorAll('[data-estrellas]')];
      const vistas = [...demo.querySelectorAll('[data-vista]')];
      const anuncio = demo.querySelector('[data-demo-anuncio]');
      let timers = [], tocado = false;
      const limpiar = () => { timers.forEach(clearTimeout); timers = []; };
      const luego = (ms, fn) => timers.push(setTimeout(() => demo.isConnected ? fn() : limpiar(), ms));
      const marcar = (n) => botones.forEach((b, i) => b.classList.toggle('on', i < n));
      const mostrar = (vista, n) => {
        vistas.forEach((v) => { v.hidden = v.dataset.vista !== vista; });
        if (vista === 'calificar') { delete demo.dataset.estado; marcar(n || 0); }
        else demo.dataset.estado = vista;
      };
      const elegir = (n, deUsuario) => {
        marcar(n);
        const destino = n >= min ? 'google' : 'queja';
        if (deUsuario && anuncio) anuncio.textContent = destino === 'google'
          ? `${n} estrellas: el cliente va directo a tu perfil de Google.` : `${n} estrella${n > 1 ? 's' : ''}: el cliente te cuenta qué pasó, en privado.`;
        luego(deUsuario ? 260 : 380, () => mostrar(destino));
      };
      botones.forEach((b) => b.addEventListener('click', () => {
        tocado = true; limpiar();
        elegir(Number(b.dataset.estrellas), true);
        luego(3400, () => mostrar('calificar'));
      }));
      demo.addEventListener('click', (e) => {
        if (!e.target.closest('[data-estrellas]') && demo.dataset.estado) { limpiar(); mostrar('calificar'); }
      });
      // Bucle automático: 5★ → Google, luego 2★ → queja
      const bucle = () => {
        if (tocado || quieto) return;
        const paso = (n, ms) => { for (let i = 1; i <= n; i++) luego(ms + i * 140, () => marcar(i)); luego(ms + n * 140 + 200, () => elegir(n)); };
        paso(5, 900);
        luego(4600, () => mostrar('calificar'));
        paso(2, 5600);
        luego(9300, () => mostrar('calificar'));
        luego(10200, bucle);
      };
      if (!quieto && 'IntersectionObserver' in window) {
        let corriendo = false;
        new IntersectionObserver(([en]) => {
          if (en.isIntersecting && !corriendo && !tocado) { corriendo = true; bucle(); }
          else if (!en.isIntersecting && corriendo) { corriendo = false; limpiar(); mostrar('calificar'); }
        }, { threshold: 0.4 }).observe(demo);
      }
    }

    // Colores de marca de muestra
    portada.querySelectorAll('[data-marca-demo]').forEach((caja) => caja.querySelectorAll('[data-color]').forEach((b) => b.addEventListener('click', () => {
      caja.style.setProperty('--marca', b.dataset.color);
      caja.querySelectorAll('[data-color]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    })));
  }

  // ---------- Modo claro / oscuro ----------
  // Sin elección guardada se usa el del sistema (celular/computadora). El botón guarda la elección en este navegador.
  const sistemaOscuro = () => window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
  const temaActual = () => document.documentElement.dataset.tema || (sistemaOscuro() ? 'oscuro' : 'claro');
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
    // También se carga completa si la página nueva necesita una hoja de estilos que esta no tiene (ej. la portada)
    const hojas = new Set([...document.querySelectorAll('link[rel=stylesheet]')].map((l) => l.getAttribute('href')));
    const faltaHoja = [...doc.querySelectorAll('link[rel=stylesheet]')].some((l) => !hojas.has(l.getAttribute('href')));
    if (!doc.querySelector('main.contenido') || faltaHoja) {
      document.open();
      document.write(html);
      document.close();
      return;
    }
    const yAntes = window.scrollY;
    const cambiar = () => {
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
    };
    // Transición suave entre páginas (el riel y la barra se quedan en su lugar). Sin soporte o con movimiento reducido: cambio directo.
    // Los envíos de formulario que se quedan en la misma página cambian sin animación para que no "brinque".
    if (document.startViewTransition && !sinMovimiento() && !conservarScroll) document.startViewTransition(cambiar);
    else cambiar();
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
