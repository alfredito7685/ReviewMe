const test = require('node:test');
const assert = require('node:assert');
const { lista, texto, CORREO_RE } = require('../lib/correos');

test('separa, limpia y quita repetidos', () => {
  assert.deepStrictEqual(lista('A@x.com, b@x.com;  a@x.com'), ['a@x.com', 'b@x.com']);
  assert.deepStrictEqual(lista(['a@x.com', '', ' C@x.com ']), ['a@x.com', 'c@x.com']);
  assert.deepStrictEqual(lista(''), []);
});

test('texto legible para el panel', () => {
  assert.strictEqual(texto('a@x.com'), 'a@x.com');
  assert.strictEqual(texto('a@x.com, b@x.com'), 'a@x.com y b@x.com');
  assert.strictEqual(texto('a@x.com, b@x.com, c@x.com'), 'a@x.com, b@x.com y c@x.com');
});

test('valida cada correo', () => {
  assert.ok(CORREO_RE.test('dueno@costalinda.mx'));
  assert.ok(!CORREO_RE.test('dueno@'));
  assert.ok(!CORREO_RE.test('a@x.com,b@x.com'));
});

test('armar: el del dueño siempre primero y solo 1 adicional', () => {
  const { armar, extraDe } = require('../lib/correos');
  assert.strictEqual(armar('Dueno@x.com', ''), 'dueno@x.com');
  assert.strictEqual(armar('dueno@x.com', 'a@x.com'), 'dueno@x.com, a@x.com');
  assert.strictEqual(armar('dueno@x.com', 'a@x.com, b@x.com'), 'dueno@x.com, a@x.com');
  assert.strictEqual(armar('dueno@x.com', 'dueno@x.com'), 'dueno@x.com');
  assert.strictEqual(extraDe('dueno@x.com, a@x.com', 'dueno@x.com'), 'a@x.com');
  assert.strictEqual(extraDe('viejo@x.com', 'dueno@x.com'), 'viejo@x.com'); // negocios de antes: el viejo pasa a ser el adicional
});
