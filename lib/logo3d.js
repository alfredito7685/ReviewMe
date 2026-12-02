// Logotipo 3D de ReviewMe by StarTap (QR que se vuelve estrella), en SVG. s = sufijo único para los ids.
function logo3dSvg(s = 'a', { plano = false } = {}) {
  const qr = (x, y) => `<g filter="url(#sh${s})"><rect x="${x}" y="${y}" width="27" height="27" rx="8" fill="url(#bl${s})"/><rect x="${x + 6.5}" y="${y + 6.5}" width="14" height="14" rx="4.5" fill="url(#az${s})"/><rect x="${x + 9.5}" y="${y + 9.5}" width="8" height="8" rx="2.6" fill="url(#bl${s})"/></g>`;
  const punto = (x, y) => `<rect x="${x}" y="${y}" width="8" height="8" rx="2.4" fill="url(#bl${s})" filter="url(#sh${s})"/>`;
  // Estrella: 10 puntas alrededor de (79,79)
  const cx = 79, cy = 79, R = 27, r = 12.5;
  const pts = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5; const rr = i % 2 ? r : R; pts.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]); }
  const f = (p) => p.map((q) => q.map((v) => v.toFixed(2)).join(',')).join(' ');
  // Caras biseladas: cada punta dividida en mitad clara y mitad oscura (luz desde arriba a la izquierda)
  let caras = '';
  for (let i = 0; i < 10; i++) {
    const p1 = pts[i], p2 = pts[(i + 1) % 10];
    const ang = Math.atan2((p1[1] + p2[1]) / 2 - cy, (p1[0] + p2[0]) / 2 - cx);
    const luz = Math.cos(ang - (-2.3)); // 1 = mira hacia la luz
    caras += `<polygon points="${f([[cx, cy], p1, p2])}" fill="${luz > 0 ? '#fff6c8' : '#9a4a00'}" opacity="${(Math.abs(luz) * (luz > 0 ? 0.55 : 0.45)).toFixed(2)}"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
<defs>
  <linearGradient id="fo${s}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7c74ff"/><stop offset=".45" stop-color="#4f46e5"/><stop offset="1" stop-color="#2b1f94"/></linearGradient>
  <radialGradient id="br${s}" cx=".28" cy=".12" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <linearGradient id="bo${s}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".5" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></linearGradient>
  <linearGradient id="bl${s}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d9dcff"/></linearGradient>
  <linearGradient id="az${s}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b2fc9"/><stop offset="1" stop-color="#5b52f0"/></linearGradient>
  <linearGradient id="or${s}" x1=".2" y1="0" x2=".8" y2="1"><stop offset="0" stop-color="#ffe58a"/><stop offset=".45" stop-color="#fbb424"/><stop offset="1" stop-color="#e07b06"/></linearGradient>
  <filter id="sh${s}" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="1.6" stdDeviation="1.4" flood-color="#160f5c" flood-opacity=".55"/></filter>
  <filter id="es${s}" x="-40%" y="-40%" width="180%" height="190%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-color="#5a2a00" flood-opacity=".55"/><feDropShadow dx="0" dy="0" stdDeviation="5" flood-color="#fbbf24" flood-opacity=".45"/></filter>
  <clipPath id="cl${s}"><rect x="${plano ? 0 : 4}" y="${plano ? 0 : 4}" width="${plano ? 120 : 112}" height="${plano ? 120 : 112}" rx="${plano ? 0 : 27}"/></clipPath>
</defs>
${plano ? `<rect width="120" height="120" fill="url(#fo${s})"/>` : `<rect x="4" y="6" width="112" height="112" rx="27" fill="#14104a" opacity=".55"/>
<rect x="4" y="4" width="112" height="112" rx="27" fill="url(#fo${s})"/>`}
<g clip-path="url(#cl${s})"><ellipse cx="38" cy="10" rx="80" ry="46" fill="url(#br${s})"/></g>
${plano ? '' : `<rect x="5" y="5" width="110" height="110" rx="26" fill="none" stroke="url(#bo${s})" stroke-width="2"/>`}
${qr(17, 17)}${qr(76, 17)}${qr(17, 76)}
${punto(54, 18)}${punto(54, 31)}${punto(18, 54)}${punto(31, 54)}${punto(44, 54)}
<g filter="url(#es${s})">
  <polygon points="${f(pts)}" fill="url(#or${s})" stroke="#c96a04" stroke-width="1.2" stroke-linejoin="round"/>
  ${caras}
  <polygon points="${f(pts)}" fill="none" stroke="#fff3c4" stroke-opacity=".7" stroke-width=".8" stroke-linejoin="round"/>
</g>
</svg>`;
}
// Para usar dentro de las páginas: cada copia lleva ids propios (si dos logos comparten ids y uno está oculto, el otro se ve sin colores)
let n = 0;
const logo3d = (tam = 32, titulo = '') => logo3dSvg(`l${(n = (n + 1) % 1e6)}`)
  .replace('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">',
    `<svg class="logo3d" width="${tam}" height="${tam}" viewBox="0 0 120 120" ${titulo ? `role="img" aria-label="${titulo}"` : 'aria-hidden="true"'}>`);
module.exports = { logo3dSvg, logo3d };
