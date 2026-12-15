const test = require('node:test');
const assert = require('node:assert');
const { hoyGuatemala, fechaCierre } = require('./fechas');

test('a las 21:17 de Guatemala todavía es el día anterior en UTC', () => {
  assert.strictEqual(hoyGuatemala(new Date('2026-11-04T03:17:15Z')), '2026-11-03');
});

test('a medianoche de Guatemala cambia el día', () => {
  assert.strictEqual(hoyGuatemala(new Date('2026-11-04T06:00:00Z')), '2026-11-04');
});

test('el cierre de las 23:55 y los reintentos de madrugada cierran el día que terminó', () => {
  assert.strictEqual(fechaCierre(new Date('2026-11-14T05:55:00Z')), '2026-11-13'); // 23:55 del 13
  assert.strictEqual(fechaCierre(new Date('2026-11-14T06:20:00Z')), '2026-11-13'); // 00:20 del 14
  assert.strictEqual(fechaCierre(new Date('2026-11-14T17:59:00Z')), '2026-11-13'); // 11:59 del 14
});

test('desde el mediodía local se cierra el día en curso', () => {
  assert.strictEqual(fechaCierre(new Date('2026-11-14T18:00:00Z')), '2026-11-14'); // 12:00 del 14
});