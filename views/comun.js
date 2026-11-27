const config = require('../config');

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Fechas de SQLite (UTC) → hora de México
function fecha(s, conHora = true) {
  if (!s) return '';
  const d = new Date(String(s).replace(' ', 'T') + 'Z');
  return d.toLocaleString('es-MX', {
    timeZone: config.zonaHoraria, day: '2-digit', month: 'short', year: 'numeric',
    ...(conHora ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

const estrellasTexto = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);

const FUENTES = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
  '<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap" rel="stylesheet">';

// Versión de los archivos estáticos: cambia en cada despliegue para que el navegador no use CSS/JS viejos
const VERSION = (process.env.RAILWAY_GIT_COMMIT_SHA || String(Date.now())).slice(0, 10);

function documento({ titulo, css, cuerpo, bodyAttrs = '', scripts = [], head = '' }) {
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>${esc(titulo)}</title>
  ${FUENTES}
  <link rel="stylesheet" href="/${css}?v=${VERSION}">${head}
</head>
<body ${bodyAttrs}>
${cuerpo}
${scripts.map((s) => `<script src="/${s}?v=${VERSION}" defer></script>`).join('')}
</body>
</html>`;
}

module.exports = { esc, fecha, estrellasTexto, documento };
