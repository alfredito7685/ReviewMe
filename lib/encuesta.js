// Opciones de la encuesta para restaurantes (páginas 6 a 8 de la propuesta)
const OPC = {
  turno: ['Desayuno', 'Comida', 'Cena'],
  pedido: ['Comí en el restaurante', 'Para llevar', 'A domicilio'],
  canal: ['Teléfono o WhatsApp', 'Página web', 'App de reparto'],
  fallo: [
    'Sabor', 'Temperatura', 'Tamaño de la porción', 'Pedido incorrecto o incompleto', 'Tiempo de espera',
    'Atención del personal', 'Limpieza', 'Cobro o precio', 'Ambiente (ruido, música, clima)', 'Empaque o entrega',
  ],
  areas: ['Comida', 'Servicio', 'Tiempo de espera', 'Limpieza', 'Precio-calidad'],
  comida: ['Llegó fría', 'Cruda o mal cocida', 'Muy salada o condimentada', 'Le faltó un ingrediente', 'Tenía un objeto extraño', 'Otro'],
  espera: ['Menos de 15 min', '15 a 30 min', '30 a 45 min', 'Más de 45 min'],
  sintio: ['No', 'Sí'],
  solucion: ['Reembolso', 'Reponer el platillo', 'Un cupón para tu próxima visita', 'Que me llame el gerente', 'Nada, solo quería avisar'],
  volveria: ['Sí', 'Tal vez', 'No'],
  medio: ['WhatsApp', 'Llamada', 'Correo'],
};

const CORREO_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const txt = (v, max) => String(v ?? '').trim().slice(0, max);
const lista = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]).map(String);
const telefono = (v) => txt(v, 30).replace(/[^\d+ ()-]/g, '');

// Formulario sencillo (página 5)
function validarSencilla(b) {
  const d = { opinion: txt(b.opinion, 2000), correo: txt(b.correo, 150).toLowerCase(), telefono: telefono(b.telefono) };
  const errores = [];
  if (!d.opinion) errores.push('Cuéntanos tu opinión.');
  if (!CORREO_RE.test(d.correo)) errores.push('Escribe un correo válido.');
  return { errores, datos: d, paso: 1 };
}

// Encuesta de restaurantes de 4 pasos (páginas 6 a 8)
function validarRestaurante(b, sucursales = []) {
  const e = []; // [paso, mensaje]
  const d = {};
  const uno = (campo, paso, msg) => {
    const v = txt(b[campo], 100);
    if (OPC[campo].includes(v)) d[campo] = v;
    else if (msg) e.push([paso, msg]);
    else d[campo] = '';
  };

  // Paso 1: la visita
  d.fecha = txt(b.fecha, 10);
  const f = /^\d{4}-\d{2}-\d{2}$/.test(d.fecha) ? new Date(d.fecha + 'T12:00:00Z') : null;
  if (!f || isNaN(f) || f - Date.now() > 2 * 864e5) e.push([1, 'Elige la fecha de tu visita.']);
  uno('turno', 1, 'Elige el turno: desayuno, comida o cena.');
  uno('pedido', 1, 'Dinos cómo fue tu pedido.');
  if (d.pedido === 'A domicilio') uno('canal', 1, 'Dinos por dónde pediste.');
  else d.canal = '';
  d.sucursal = txt(b.sucursal, 100);
  if (sucursales.length && !sucursales.includes(d.sucursal)) e.push([1, 'Elige la sucursal.']);
  d.ticket = txt(b.ticket, 40);

  // Paso 2: qué falló
  d.fallo = lista(b.fallo).filter((x) => OPC.fallo.includes(x));
  if (!d.fallo.length) e.push([2, 'Elige al menos una cosa que falló.']);
  d.calificaciones = {};
  OPC.areas.forEach((a, i) => {
    const n = Number(b['area' + i]);
    if (Number.isInteger(n) && n >= 1 && n <= 5) d.calificaciones[a] = n;
    else e.push([2, `Califica: ${a}.`]);
  });

  // Paso 3: detalles
  d.platillo = txt(b.platillo, 150);
  if (!d.platillo) e.push([3, 'Escribe qué platillo o bebida pediste.']);
  d.comida = lista(b.comida).filter((x) => OPC.comida.includes(x));
  uno('espera', 3);
  d.atendio = txt(b.atendio, 100);
  uno('sintio', 3, 'Dinos si alguien se sintió mal después de comer.');
  if (d.sintio === 'Sí') {
    d.sintomas = txt(b.sintomas, 1000);
    d.hora_comida = txt(b.hora_comida, 60);
    if (!d.sintomas) e.push([3, 'Cuéntanos qué síntomas tuvieron.']);
    if (!d.hora_comida) e.push([3, 'Dinos a qué hora comieron.']);
    if (b.consentimiento_salud !== 'si') e.push([3, 'Para atender tu caso necesitamos tu permiso para usar la información de salud que compartes.']);
  }
  d.que_paso = txt(b.que_paso, 2000);
  if (!d.que_paso) e.push([3, 'Cuéntanos qué pasó.']);

  // Paso 4: solución y contacto
  uno('solucion', 4, 'Dinos qué te gustaría que hiciéramos.');
  uno('volveria', 4);
  d.nombre = txt(b.nombre, 100);
  if (!d.nombre) e.push([4, 'Escribe tu nombre.']);
  d.correo = txt(b.correo, 150).toLowerCase();
  if (!CORREO_RE.test(d.correo)) e.push([4, 'Escribe un correo válido.']);
  d.telefono = telefono(b.whatsapp);
  uno('medio', 4, 'Elige cómo prefieres que te contactemos.');
  if (b.acepta !== 'si') e.push([4, 'Necesitamos que aceptes que te contacten y el aviso de privacidad.']);

  return { errores: e.map((x) => x[1]), datos: d, paso: e.length ? Math.min(...e.map((x) => x[0])) : 1 };
}

// Texto legible de una queja (para correo, panel y CSV)
function resumenTexto(q) {
  const d = q.datos;
  if (q.tipo === 'sencilla') {
    return [['Opinión', d.opinion], ['Correo', d.correo], ['Teléfono', d.telefono]];
  }
  return [
    ['Fecha de la visita', d.fecha], ['Turno', d.turno], ['Tipo de pedido', d.pedido],
    ['Por dónde pidió', d.canal], ['Sucursal', d.sucursal], ['Ticket o pedido', d.ticket],
    ['Lo que falló', (d.fallo || []).join(', ')],
    ['Calificación por área', Object.entries(d.calificaciones || {}).map(([a, n]) => `${a}: ${n}/5`).join(' · ')],
    ['Platillo o bebida', d.platillo], ['Qué pasó con la comida', (d.comida || []).join(', ')],
    ['Tiempo de espera', d.espera], ['Quién atendió', d.atendio],
    ['¿Alguien se sintió mal?', d.sintio], ['Síntomas', d.sintomas], ['Hora en que comieron', d.hora_comida],
    ['Qué pasó', d.que_paso], ['Qué espera', d.solucion], ['¿Volvería?', d.volveria],
    ['Nombre', d.nombre], ['Correo', d.correo], ['WhatsApp', d.telefono], ['Prefiere contacto por', d.medio],
  ].filter(([, v]) => v);
}

module.exports = { OPC, CORREO_RE, validarSencilla, validarRestaurante, resumenTexto };
