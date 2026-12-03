const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const config = require('../config');
const { optimizar } = require('./imagenes');

const EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/svg+xml': '.svg' };

// Logos y banners: PNG, JPG, WEBP o SVG (públicos). Fotos de quejas: sin SVG (privadas).
const PERMITIDOS = { logo: Object.keys(EXT), banner: Object.keys(EXT), foto: ['image/png', 'image/jpeg', 'image/webp'] };

const subir = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, file.fieldname === 'foto' ? config.privadoDir : config.uploadsDir),
    filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + EXT[file.mimetype]),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 2, fields: 80, fieldSize: 10 * 1024 },
  fileFilter: (req, file, cb) => cb(null, (PERMITIDOS[file.fieldname] || []).includes(file.mimetype)),
});

// Envuelve multer para que un archivo muy grande no truene la página
function conArchivos(campos) {
  const mw = subir.fields(campos.map((name) => ({ name, maxCount: 1 })));
  return (req, res, next) =>
    mw(req, res, async (err) => {
      if (err) {
        req.errorArchivo = err.code === 'LIMIT_FILE_SIZE' ? 'La imagen pesa más de 5 MB.' : 'No se pudo subir la imagen.';
        req.body = req.body || {};
      }
      // Reduce las imágenes al tamaño en que se muestran (logo, banner o foto de queja)
      const subidos = Object.entries(req.files || {}).flatMap(([campo, lista]) => lista.map((f) => optimizar(f.path, campo)));
      await Promise.all(subidos);
      next();
    });
}

const archivo = (req, campo) => req.files?.[campo]?.[0]?.filename || null;

function borrar(nombre, privado = false) {
  if (!nombre || !/^[a-f0-9]{24}\.(png|jpg|webp|svg)$/.test(nombre)) return;
  fs.rm(path.join(privado ? config.privadoDir : config.uploadsDir, nombre), { force: true }, () => {});
}
function borrarSubidos(req) {
  for (const [campo, lista] of Object.entries(req.files || {})) lista.forEach((f) => borrar(f.filename, campo === 'foto'));
}

module.exports = { conArchivos, archivo, borrar, borrarSubidos };
