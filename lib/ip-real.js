// IP real del cliente cuando el tráfico llega a través de Cloudflare.
// Con Cloudflare delante, req.ip es la IP de Cloudflare (la misma para muchísimos clientes),
// y los límites anti-spam y el bloqueo de fuerza bruta castigarían a todos juntos.
// Cloudflare manda la IP real en CF-Connecting-IP, pero solo le creemos si la conexión
// de verdad viene de Cloudflare (sus rangos públicos); si no, cualquiera podría inventarla.
const net = require('net');

// https://www.cloudflare.com/ips-v4/ y https://www.cloudflare.com/ips-v6/
const RANGOS_V4 = ['173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18',
  '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15',
  '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22'];
const RANGOS_V6 = ['2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32',
  '2a06:98c0::/29', '2c0f:f248::/32'];

const cloudflare = new net.BlockList();
for (const r of RANGOS_V4) { const [ip, bits] = r.split('/'); cloudflare.addSubnet(ip, Number(bits), 'ipv4'); }
for (const r of RANGOS_V6) { const [ip, bits] = r.split('/'); cloudflare.addSubnet(ip, Number(bits), 'ipv6'); }

function esCloudflare(ip) {
  if (!ip) return false;
  const limpia = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  const tipo = net.isIPv4(limpia) ? 'ipv4' : net.isIPv6(limpia) ? 'ipv6' : null;
  return tipo ? cloudflare.check(limpia, tipo) : false;
}

// Middleware: si la petición viene de Cloudflare, req.ip pasa a ser la del cliente
function ipReal(req, res, next) {
  const proxy = req.ip;
  const cf = String(req.headers['cf-connecting-ip'] || '').trim();
  if (cf && net.isIP(cf) && esCloudflare(proxy)) {
    Object.defineProperty(req, 'ip', { value: cf, configurable: true, enumerable: true });
  }
  next();
}

module.exports = { ipReal, esCloudflare };
