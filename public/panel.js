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
    iniciarPestanas(raiz);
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

  // ---------- Movimiento: luz en tarjetas, estrella de cristal que sigue al cursor y botones magnéticos ----------
  const sinMovimiento = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  let cuadro = 0, ultimo = null;
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    ultimo = e;
    if (cuadro) return;
    cuadro = requestAnimationFrame(() => {
      cuadro = 0;
      const ev = ultimo;
      const t = ev.target.closest?.('a.tarjeta');
      if (t) {
        const r = t.getBoundingClientRect();
        t.style.setProperty('--mx', `${ev.clientX - r.left}px`);
        t.style.setProperty('--my', `${ev.clientY - r.top}px`);
      }
      if (sinMovimiento()) return;
      const h = document.querySelector('[data-escena-cursor]');
      if (h && h.getBoundingClientRect().bottom > 0) {
        h.style.setProperty('--lx', ((ev.clientX / innerWidth) * 2 - 1).toFixed(3));
        h.style.setProperty('--ly', ((ev.clientY / innerHeight) * 2 - 1).toFixed(3));
      }
      document.querySelectorAll('[data-magnetico]').forEach((b) => {
        const r = b.getBoundingClientRect();
        const dx = ev.clientX - (r.left + r.width / 2), dy = ev.clientY - (r.top + r.height / 2);
        const cerca = Math.abs(dx) < r.width / 2 + 20 && Math.abs(dy) < r.height / 2 + 20;
        b.style.translate = cerca ? `${(dx * 0.16).toFixed(1)}px ${(dy * 0.26).toFixed(1)}px` : '';
      });
    });
  }, { passive: true });

  // Indicador deslizante de un grupo de pestañas: se coloca bajo el elemento activo
  function colocar(grupo, activo, indicador) {
    if (!grupo || !activo || !indicador) return;
    const g = grupo.getBoundingClientRect(), a = activo.getBoundingClientRect();
    grupo.style.setProperty('--x', `${a.left - g.left}px`);
    grupo.style.setProperty('--w', `${a.width}px`);
    indicador.style.setProperty('--x', `${a.left - g.left}px`);
    indicador.style.setProperty('--w', `${a.width}px`);
    grupo.classList.add('listo');
  }
  function iniciarPestanas(raiz) {
    const nav = raiz.querySelector('.app .lateral');
    if (!nav) return;
    const ind = nav.querySelector('.indicador');
    const activo = nav.querySelector('.menu-item.activo');
    if (!activo) { ind && (ind.style.opacity = '0'); return; }
    // Primera colocación sin animación; después se desliza
    ind.style.transition = 'none';
    colocar(nav, activo, ind);
    requestAnimationFrame(() => { ind.style.transition = ''; });
    // Al tocar otra pestaña, el indicador se mueve de inmediato (antes de que cargue la página)
    nav.querySelectorAll('.menu-item').forEach((a) => a.addEventListener('click', () => colocar(nav, a, ind)));
    document.fonts?.ready.then(() => nav.isConnected && colocar(nav, nav.querySelector('.menu-item.activo'), ind));
  }
  window.addEventListener('resize', () => {
    const nav = document.querySelector('.app .lateral');
    colocar(nav, nav?.querySelector('.menu-item.activo'), nav?.querySelector('.indicador'));
    const sel = document.querySelector('.selector');
    colocar(sel, sel?.querySelector('[aria-selected="true"]'), sel?.querySelector('.selector-ind'));
  });

  // ---------- Portada ----------
  function iniciarPortada(raiz) {
    const portada = raiz.querySelector('.l');
    if (!portada) return;
    const quieto = sinMovimiento();
    const alScroll = [];
    let pend = false;
    const correr = () => { pend = false; if (!portada.isConnected) return window.removeEventListener('scroll', programar); alScroll.forEach((f) => f()); };
    const programar = () => { if (!pend) { pend = true; requestAnimationFrame(correr); } };

    // Aparición progresiva con escalonado entre hermanos
    const revelar = [...portada.querySelectorAll('[data-revelar]')];
    revelar.forEach((el) => {
      const hermanos = [...el.parentElement.children].filter((x) => x.hasAttribute('data-revelar'));
      el.style.setProperty('--d', `${Math.min(hermanos.indexOf(el), 5) * 0.07}s`);
    });
    if (quieto || !('IntersectionObserver' in window)) revelar.forEach((el) => el.classList.add('visto'));
    else {
      const io = new IntersectionObserver((ents) => ents.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('visto'); io.unobserve(en.target); } }),
        { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
      revelar.forEach((el) => io.observe(el));
    }

    // Barra: se esconde al bajar y vuelve al subir
    const barra = document.querySelector('.barra-sup.publica');
    let yPrev = scrollY;
    alScroll.push(() => {
      const y = scrollY;
      barra?.classList.toggle('escondida', y > 240 && y > yPrev + 2);
      if (y < yPrev - 2 || y < 240) barra?.classList.remove('escondida');
      yPrev = y;
    });

    // Historia fija: el avance del scroll elige el capítulo (1, 2 o 3) y gira el teléfono
    const hist = portada.querySelector('[data-historia]');
    if (hist) {
      const medir = () => {
        const r = hist.getBoundingClientRect();
        const total = r.height - innerHeight;
        const p = total > 0 ? Math.max(0, Math.min(1, -r.top / total)) : 1;
        hist.style.setProperty('--avance', p.toFixed(3));
        const paso = String(p < 0.34 ? 1 : p < 0.67 ? 2 : 3);
        if (hist.dataset.paso !== paso) hist.dataset.paso = paso;
      };
      alScroll.push(medir);
      medir();
    }

    // Ventana del panel: llega inclinada y se endereza al acercarse al centro
    const inclinar = portada.querySelector('[data-inclinar]');
    if (inclinar && !quieto) {
      const medir = () => {
        const r = inclinar.getBoundingClientRect();
        const p = Math.max(0, Math.min(1, (r.top - innerHeight * 0.18) / (innerHeight * 0.7)));
        inclinar.style.setProperty('--inclina', p.toFixed(3));
      };
      alScroll.push(medir);
      medir();
    } else inclinar?.style.setProperty('--inclina', '0');

    window.addEventListener('scroll', programar, { passive: true });

    // Comparador: el rango (teclado y lectores) y arrastrar con el dedo o el mouse
    const comp = portada.querySelector('[data-comparador]');
    if (comp) {
      const rango = comp.querySelector('[data-comparador-rango]');
      const fijar = (v) => { comp.style.setProperty('--corte', `${v}%`); rango.value = v; };
      rango.addEventListener('input', () => fijar(rango.value));
      let arrastrando = false;
      const mover = (x) => { const r = comp.getBoundingClientRect(); fijar(Math.round(Math.max(5, Math.min(95, ((x - r.left) / r.width) * 100)))); };
      comp.addEventListener('pointerdown', (e) => { arrastrando = true; comp.setPointerCapture?.(e.pointerId); mover(e.clientX); });
      comp.addEventListener('pointermove', (e) => { if (arrastrando) mover(e.clientX); });
      ['pointerup', 'pointercancel'].forEach((t) => comp.addEventListener(t, () => { arrastrando = false; }));
      // Una pequeña "invitación" a arrastrar la primera vez que aparece
      if (!quieto && 'IntersectionObserver' in window) {
        const io = new IntersectionObserver(([en]) => {
          if (!en.isIntersecting) return;
          io.disconnect();
          let t0 = null;
          const anim = (t) => { t0 ??= t; const k = Math.min(1, (t - t0) / 1600); if (arrastrando) return; fijar(Math.round(50 + Math.sin(k * Math.PI * 2) * 14 * (1 - k))); if (k < 1) requestAnimationFrame(anim); };
          setTimeout(() => requestAnimationFrame(anim), 500);
        }, { threshold: 0.6 });
        io.observe(comp);
      }
    }

    // Planes: pestañas accesibles (flechas del teclado) con indicador deslizante
    const sel = portada.querySelector('.selector');
    if (sel) {
      const tabs = [...sel.querySelectorAll('[role=tab]')];
      const ind = sel.querySelector('.selector-ind');
      const elegir = (tab, foco) => {
        tabs.forEach((t) => {
          const si = t === tab;
          t.setAttribute('aria-selected', String(si));
          t.tabIndex = si ? 0 : -1;
          const panel = document.getElementById(t.getAttribute('aria-controls'));
          if (panel) si ? panel.removeAttribute('data-oculto') : panel.setAttribute('data-oculto', '');
        });
        colocar(sel, tab, ind);
        if (foco) tab.focus();
      };
      tabs.forEach((t, i) => {
        t.addEventListener('click', () => elegir(t));
        t.addEventListener('keydown', (e) => {
          const j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;
          if (j === null) return;
          e.preventDefault();
          elegir(tabs[(j + tabs.length) % tabs.length], true);
        });
      });
      ind.style.transition = 'none';
      colocar(sel, sel.querySelector('[aria-selected="true"]'), ind);
      requestAnimationFrame(() => { ind.style.transition = ''; });
      document.fonts?.ready.then(() => colocar(sel, sel.querySelector('[aria-selected="true"]'), ind));
    }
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
