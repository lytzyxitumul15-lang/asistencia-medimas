const test = require('node:test');
const assert = require('node:assert');
const { generarTemporal, ALFABETO } = require('./passwords');

test('la contraseña temporal tiene 14 caracteres válidos y no se repite', () => {
  const a = generarTemporal();
  const b = generarTemporal();
  assert.strictEqual(a.length, 14);
  assert.ok([...a].every((c) => ALFABETO.includes(c)));
  assert.notStrictEqual(a, b);
});
