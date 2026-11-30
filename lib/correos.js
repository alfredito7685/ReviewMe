// Un negocio puede mandar sus quejas a varios correos (por ejemplo, el dueño y un encargado).
// Se guardan juntos en la columna "correo", separados por coma: "dueno@x.com, gerente@x.com".
const MAX_CORREOS = 3;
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

module.exports = { MAX_CORREOS, CORREO_RE, lista, texto };
