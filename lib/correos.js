// Las quejas de un negocio llegan al correo de la cuenta del dueño (fijo: un empleado no lo puede cambiar)
// y, si quiere, a un correo más (un encargado). Se guardan juntos en la columna "correo": "dueno@x.com, gerente@x.com".
const MAX_CORREOS = 2;
const CORREO_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

// "a@x.com, b@x.com" (o una lista) → ['a@x.com', 'b@x.com'], sin repetidos ni vacíos
function lista(valor) {
  const partes = Array.isArray(valor) ? valor : String(valor || '').split(/[,;\s]+/);
  return [...new Set(partes.map((c) => String(c || '').trim().toLowerCase()).filter(Boolean))];
}

// Para mostrarlos en una frase: "a@x.com", "a@x.com y b@x.com", "a@x.com, b@x.com y c@x.com"
function texto(valor) {
  const l = lista(valor);
  return l.length <= 1 ? (l[0] || '') : `${l.slice(0, -1).join(', ')} y ${l.at(-1)}`;
}

// Correo del dueño siempre primero + el extra (si lo hay y no es el mismo)
function armar(dueno, extra) {
  const d = lista(dueno)[0];
  return lista([d, ...lista(extra).filter((c) => c !== d)]).slice(0, MAX_CORREOS).join(', ');
}

// Correo fijo de una cuenta: el que puso el admin para quejas o, si no hay, el de la cuenta
const fijoDe = (u) => lista(u && (u.correo_quejas || u.email))[0] || '';

// El correo extra que ya tiene guardado un negocio (el que no es del dueño)
const extraDe = (valor, dueno) => lista(valor).find((c) => c !== lista(dueno)[0]) || '';

module.exports = { MAX_CORREOS, CORREO_RE, lista, texto, armar, extraDe, fijoDe };
