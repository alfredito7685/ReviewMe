// Link público de cada negocio (el que va en el QR)
const config = require('../config');

// origen = 'qr' o 'nfc' para saber por dónde entró la gente (va en el QR y en las tarjetas NFC)
function urlNegocio(n, origen) {
  const o = origen ? `?o=${origen}` : '';
  if (config.dominioNegocios) {
    const protocolo = config.baseUrl.startsWith('http://') ? 'http' : 'https';
    return `${protocolo}://${n.slug}.${config.dominioNegocios}${o ? `/${o}` : ''}`;
  }
  return `${config.baseUrl}/r/${n.slug}${o}`;
}

// Si la visita llega a xtremechiwas.reviewme.mx, se atiende como /r/xtremechiwas.
// El panel, el registro, etc. solo viven en BASE_URL: desde un subdominio se redirigen allá.
function subdominios(req, res, next) {
  const dominio = config.dominioNegocios;
  if (!dominio) return next();
  const host = String(req.hostname || '').toLowerCase();
  if (!host.endsWith(`.${dominio}`)) return next();
  const sub = host.slice(0, -(dominio.length + 1));
  if (!/^[a-z0-9-]+$/.test(sub) || config.subdominiosReservados.includes(sub)) return next();

  const ruta = req.path;
  if (ruta === '/') {
    req.url = `/r/${sub}${req.url.slice(1)}`;
    return next();
  }
  // El embudo (/r/...), las imágenes, el aviso de privacidad y los archivos públicos funcionan igual
  if (ruta.startsWith('/r/') || ruta.startsWith('/uploads/') || ruta === '/privacidad' || ruta === '/salud' || /\.[a-z0-9]+$/i.test(ruta)) return next();
  return res.redirect(302, config.baseUrl + req.originalUrl);
}

// "Costa Linda · Av. Universidad" (o solo el nombre si no tiene local)
const nombreCompleto = (n) => (n?.local ? `${n.nombre} · ${n.local}` : n?.nombre || '');

module.exports = { urlNegocio, subdominios, nombreCompleto };
