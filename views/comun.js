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

// Logo de ReviewMe by StarTap (opción C): las esquinas de un QR y una estrella donde irían los datos.
// c = color de los cuadros del QR, e = color de la estrella. Viewbox 100×100.
const isotipoTrazos = (c = '#4338CA', e = '#F59E0B') => `<rect x="6.5" y="6.5" width="23" height="23" rx="6" fill="none" stroke="${c}" stroke-width="5"/><rect x="13.5" y="13.5" width="9" height="9" rx="2.5" fill="${c}"/><rect x="70.5" y="6.5" width="23" height="23" rx="6" fill="none" stroke="${c}" stroke-width="5"/><rect x="77.5" y="13.5" width="9" height="9" rx="2.5" fill="${c}"/><rect x="6.5" y="70.5" width="23" height="23" rx="6" fill="none" stroke="${c}" stroke-width="5"/><rect x="13.5" y="77.5" width="9" height="9" rx="2.5" fill="${c}"/><rect x="42" y="6" width="7" height="7" rx="1.8" fill="${c}"/><rect x="42" y="18" width="7" height="7" rx="1.8" fill="${c}"/><rect x="6" y="42" width="7" height="7" rx="1.8" fill="${c}"/><rect x="18" y="42" width="7" height="7" rx="1.8" fill="${c}"/><rect x="30" y="42" width="7" height="7" rx="1.8" fill="${c}"/><polygon points="67.0,39.0 74.3,56.0 92.7,57.7 78.8,69.8 82.9,87.8 67.0,78.4 51.1,87.8 55.2,69.8 41.3,57.7 59.7,56.0" fill="${e}" stroke="${e}" stroke-width="5" stroke-linejoin="round"/>`;
const isotipo = ({ tam = 20, c, e, titulo = '' } = {}) =>
  `<svg width="${tam}" height="${tam}" viewBox="0 0 100 100" ${titulo ? `role="img" aria-label="${esc(titulo)}"` : 'aria-hidden="true"'}>${isotipoTrazos(c, e)}</svg>`;

// Versión de los archivos estáticos: cambia en cada despliegue para que el navegador no use CSS/JS viejos
const VERSION = (process.env.RAILWAY_GIT_COMMIT_SHA || String(Date.now())).slice(0, 10);

// Fuentes servidas desde el mismo servidor (antes venían de Google Fonts y bloqueaban el primer pintado ~0.8 s).
// Son variables (todos los grosores en un archivo) y solo con caracteres latinos (incluye acentos, ñ, ¿ y ¡).
// font-display: swap = el texto se ve de inmediato con la fuente del sistema y cambia al llegar la fuente.
const fuente = (familia, archivo) =>
  `@font-face{font-family:"${familia}";font-style:normal;font-weight:100 900;font-display:swap;src:url(/fonts/${archivo}.woff2?v=${VERSION}) format("woff2")}`;
const precarga = (archivo) => `<link rel="preload" href="/fonts/${archivo}.woff2?v=${VERSION}" as="font" type="font/woff2" crossorigin>`;
// Geist (texto) y Geist Mono (etiquetas y cifras): variables y recortadas a caracteres latinos (32 KB + 20 KB).
const fuentes = () => `${precarga('geist')}<style>${fuente('Geist', 'geist')}${fuente('Geist Mono', 'geist-mono')}</style>`;

// indexable: solo la portada puede aparecer en Google; el panel y las encuestas de cada negocio no.
function documento({ titulo, css, cuerpo, bodyAttrs = '', scripts = [], head = '', indexable = false, descripcion = '', colorTema = '' }) {
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  ${indexable ? '' : '<meta name="robots" content="noindex">'}
  <title>${esc(titulo)}</title>
  ${descripcion ? `<meta name="description" content="${esc(descripcion)}">` : ''}
  ${colorTema ? `<meta name="theme-color" content="${esc(colorTema)}">` : ''}
  ${fuentes()}
  <link rel="icon" href="/favicon.svg?v=${VERSION}" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png?v=${VERSION}">
  <link rel="stylesheet" href="/${css}?v=${VERSION}">${head}
</head>
<body ${bodyAttrs}>
${cuerpo}
${scripts.map((s) => `<script src="/${s}?v=${VERSION}" defer></script>`).join('')}
</body>
</html>`;
}

const { logo3d } = require('../lib/logo3d');

module.exports = { esc, fecha, estrellasTexto, documento, isotipo, logo3d, VERSION };
