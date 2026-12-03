// Reduce las imágenes que suben los negocios (logo, banner y fotos de quejas).
// Antes se guardaban tal cual: un logo de 1536×686 se mostraba en 42×42 y pesaba 43 KB.
// Se reescriben en el mismo archivo (mismo nombre y formato), así que la base de datos no cambia.
// Si sharp no está disponible, todo sigue funcionando: la imagen se queda como se subió.
const fs = require('fs/promises');
const path = require('path');

let sharp = null;
try { sharp = require('sharp'); } catch { /* sin sharp: no se optimiza */ }

// Tamaño máximo (en pixeles reales, ya contando pantallas de alta densidad).
// Logo: se ve hasta 188×68 en la encuesta → 600 sobra. Banner: tarjeta de ~480 px de ancho → 1200.
const MAXIMOS = { logo: [600, 600], banner: [1200, 1200], foto: [1600, 1600] };
const FORMATOS = /\.(png|jpe?g|webp)$/i; // los SVG no se tocan

async function optimizar(ruta, tipo) {
  if (!sharp || !ruta || !FORMATOS.test(ruta) || !MAXIMOS[tipo]) return false;
  const [ancho, alto] = MAXIMOS[tipo];
  try {
    const original = await fs.readFile(ruta);
    const meta = await sharp(original).metadata();
    const grande = (meta.width || 0) > ancho || (meta.height || 0) > alto;
    // Ya optimizada (o chica y ligera): no se vuelve a procesar
    if (!grande && original.length < 150 * 1024) return false;

    let img = sharp(original, { failOn: 'none' }).rotate() // respeta la orientación de las fotos de celular
      .resize({ width: ancho, height: alto, fit: 'inside', withoutEnlargement: true });
    const ext = path.extname(ruta).toLowerCase();
    if (ext === '.png') img = img.png({ compressionLevel: 9, adaptiveFiltering: true }); // sin pérdida: el logo se ve igual
    else if (ext === '.webp') img = img.webp({ quality: 82 });
    else img = img.jpeg({ quality: 82, mozjpeg: true });
    const nueva = await img.toBuffer();

    if (!grande && nueva.length >= original.length) return false; // no ganó nada
    const temporal = `${ruta}.tmp`;
    await fs.writeFile(temporal, nueva);
    await fs.rename(temporal, ruta);
    return true;
  } catch (e) {
    console.error(`No se pudo optimizar ${path.basename(ruta)}:`, e.message);
    return false;
  }
}

module.exports = { optimizar, disponible: () => Boolean(sharp) };
