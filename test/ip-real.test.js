const test = require('node:test');
const assert = require('node:assert');
const { ipReal, esCloudflare } = require('../lib/ip-real');

const correr = (ip, headers) => {
  const req = { ip, headers };
  ipReal(req, {}, () => {});
  return req.ip;
};

test('reconoce las IPs de Cloudflare (v4, v6 y mapeadas)', () => {
  assert.ok(esCloudflare('172.71.10.5'));
  assert.ok(esCloudflare('::ffff:104.23.1.1'));
  assert.ok(esCloudflare('2606:4700:10::1'));
  assert.ok(!esCloudflare('8.8.8.8'));
  assert.ok(!esCloudflare(''));
});

test('si viene de Cloudflare usa CF-Connecting-IP', () => {
  assert.strictEqual(correr('172.71.10.5', { 'cf-connecting-ip': '189.203.4.7' }), '189.203.4.7');
});

test('si NO viene de Cloudflare ignora el encabezado (no se puede falsificar)', () => {
  assert.strictEqual(correr('201.150.1.2', { 'cf-connecting-ip': '1.2.3.4' }), '201.150.1.2');
});

test('ignora valores que no son IP', () => {
  assert.strictEqual(correr('172.71.10.5', { 'cf-connecting-ip': 'hola' }), '172.71.10.5');
  assert.strictEqual(correr('172.71.10.5', {}), '172.71.10.5');
});
