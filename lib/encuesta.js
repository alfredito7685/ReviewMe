// Opciones de la encuesta para restaurantes
const OPC = {
  turno: ['Desayuno', 'Comida', 'Cena'],
  pedido: ['Comí en el restaurante', 'Para llevar', 'A domicilio'],
  canal: ['Teléfono o WhatsApp', 'Página web', 'App de reparto'],
  fallo: [
    'Sabor', 'Temperatura', 'Tamaño de la porción', 'Pedido incorrecto o incompleto', 'Tiempo de espera',
    'Atención del personal', 'Limpieza', 'Cobro o precio', 'Ambiente (ruido, música, clima)', 'Empaque o entrega',
  ],
  comida: ['Llegó fría', 'Cruda o mal cocida', 'Muy salada o condimentada', 'Le faltó un ingrediente', 'Tenía un objeto extraño', 'Otro'],
  espera: ['Menos de 15 min', '15 a 30 min', '30 a 45 min', 'Más de 45 min'],
  sintio: ['No', 'Sí'],
  solucion: ['Reembolso', 'Reponer el platillo', 'Un cupón para tu próxima visita', 'Que me llame el gerente', 'Nada, solo quería avisar'],
  volveria: ['Sí', 'Tal vez', 'No'],
};

const CORREO_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const txt = (v, max) => String(v ?? '').trim().slice(0, max);
const lista = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]).map(String);
const telefono = (v) => txt(v, 30).replace(/[^\d+ ()-]/g, '');

// Errores ligados a su campo, para mostrarlos junto a él (y también en un resumen arriba)
function errores() {
  const campos = {};
  return {
    campos,
    add: (campo, msg) => { if (!campos[campo]) campos[campo] = msg; },
    lista: () => Object.values(campos),
  };
}

// Un solo dato de contacto: WhatsApp O correo (con uno basta)
function contacto(b, campoTel, d, e) {
  d.correo = txt(b.correo, 150).toLowerCase();
  d.telefono = telefono(b[campoTel]);
  const digitos = d.telefono.replace(/\D/g, '');
  if (!d.correo && !digitos) e.add('contacto', 'Déjanos tu WhatsApp o tu correo para poder responderte.');
  if (d.correo && !CORREO_RE.test(d.correo)) e.add('correo', 'Revisa tu correo: parece que le falta algo (ej. nombre@gmail.com).');
  if (digitos && (digitos.length < 10 || digitos.length > 13)) e.add(campoTel, 'Revisa tu WhatsApp: debe tener 10 dígitos.');
}

// Formulario sencillo (página 5)
function validarSencilla(b) {
  const e = errores();
  const d = { opinion: txt(b.opinion, 2000) };
  if (!d.opinion) e.add('opinion', 'Cuéntanos tu opinión.');
  contacto(b, 'telefono', d, e);
  return { errores: e.lista(), campos: e.campos, datos: d };
}

// Encuesta de restaurante: lo esencial es obligatorio (sucursal, qué pasó, salud y un contacto);
// todo lo demás es opcional ("Ayúdanos con más detalles").
function validarRestaurante(b, sucursales = []) {
  const e = errores();
  const d = {};
  const una = (campo) => { const v = txt(b[campo], 100); d[campo] = OPC[campo].includes(v) ? v : ''; };

  // --- Obligatorio ---
  d.sucursal = txt(b.sucursal, 100);
  if (sucursales.length && !sucursales.includes(d.sucursal)) e.add('sucursal', 'Elige la sucursal que visitaste.');
  if (!sucursales.length) d.sucursal = '';

  d.que_paso = txt(b.que_paso, 2000);
  if (!d.que_paso) e.add('que_paso', 'Cuéntanos qué pasó, aunque sea en una línea.');

  una('sintio');
  if (!d.sintio) e.add('sintio', 'Elige «Sí» o «No».');
  if (d.sintio === 'Sí') {
    d.sintomas = txt(b.sintomas, 1000);
    d.hora_comida = txt(b.hora_comida, 60);
    if (!d.sintomas) e.add('sintomas', 'Cuéntanos qué síntomas tuvieron.');
    if (!d.hora_comida) e.add('hora_comida', 'Dinos a qué hora comieron.');
    if (b.consentimiento_salud !== 'si') e.add('consentimiento_salud', 'Para atender tu caso necesitamos tu permiso para usar la información de salud que compartes.');
  }

  contacto(b, 'whatsapp', d, e);
  d.nombre = txt(b.nombre, 100);
  d.medio = d.telefono.replace(/\D/g, '') ? 'WhatsApp' : 'Correo';
  if (b.acepta !== 'si') e.add('acepta', 'Acepta el aviso de privacidad para poder enviar tu comentario.');

  // --- Opcional ---
  d.fallo = lista(b.fallo).filter((x) => OPC.fallo.includes(x));
  d.platillo = txt(b.platillo, 150);
  d.comida = lista(b.comida).filter((x) => OPC.comida.includes(x));
  una('espera');
  una('solucion');
  una('pedido');
  if (d.pedido === 'A domicilio') una('canal'); else d.canal = '';
  d.fecha = txt(b.fecha, 10);
  if (d.fecha) {
    const f = /^\d{4}-\d{2}-\d{2}$/.test(d.fecha) ? new Date(d.fecha + 'T12:00:00Z') : null;
    if (!f || isNaN(f) || f - Date.now() > 2 * 864e5) e.add('fecha', 'Revisa la fecha de tu visita.');
  }
  una('turno');
  d.ticket = txt(b.ticket, 40);
  d.atendio = txt(b.atendio, 100);
  una('volveria');

  return { errores: e.lista(), campos: e.campos, datos: d };
}

// ¿El cliente llenó algo de la parte opcional? (para dejarla abierta si hay que corregir)
const CAMPOS_OPCIONALES = ['fallo', 'platillo', 'comida', 'espera', 'solucion', 'pedido', 'canal', 'fecha', 'turno', 'ticket', 'atendio', 'volveria'];

// Texto legible de una queja (para correo, panel y CSV)
function resumenTexto(q) {
  const d = q.datos;
  if (q.tipo === 'sencilla') {
    return [['Opinión', d.opinion], ['Correo', d.correo], ['Teléfono', d.telefono]];
  }
  return [
    ['Sucursal', d.sucursal], ['¿Alguien se sintió mal?', d.sintio], ['Síntomas', d.sintomas], ['Hora en que comieron', d.hora_comida],
    ['Qué pasó', d.que_paso],
    ['Nombre', d.nombre], ['WhatsApp', d.telefono], ['Correo', d.correo], ['Prefiere contacto por', d.medio],
    ['Lo que falló', (d.fallo || []).join(', ')], ['Platillo o bebida', d.platillo], ['Qué pasó con la comida', (d.comida || []).join(', ')],
    ['Tiempo de espera', d.espera], ['Qué espera', d.solucion],
    ['Tipo de pedido', d.pedido], ['Por dónde pidió', d.canal], ['Fecha de la visita', d.fecha], ['Turno', d.turno],
    ['Ticket o pedido', d.ticket], ['Quién atendió', d.atendio], ['¿Volvería?', d.volveria],
    // Quejas antiguas (encuesta de 4 pasos)
    ['Calificación por área', Object.entries(d.calificaciones || {}).map(([a, n]) => `${a}: ${n}/5`).join(' · ')],
  ].filter(([, v]) => v);
}

module.exports = { OPC, CORREO_RE, CAMPOS_OPCIONALES, validarSencilla, validarRestaurante, resumenTexto };
