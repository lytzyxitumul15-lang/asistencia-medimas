const test = require('node:test');
const assert = require('node:assert');
const { agruparDistancias, cercaDelBorde } = require('./distancias');
const { horaLocalADate } = require('./fechas');

const m = (usuario_id, tipo, hhmm, distancia_m, fecha = '2026-12-16') => ({
  usuario_id, tipo, hora_efectiva: horaLocalADate(fecha, hhmm), distancia_m,
});

test('toma la primera entrada y la última salida de cada día', () => {
  const mapa = agruparDistancias([
    m(1, 'entrada', '08:00', '12.50'),
    m(1, 'entrada', '09:00', '3'),
    m(1, 'salida', '12:00', '5'),
    m(1, 'salida', '17:00', '18.2'),
  ]);
  assert.deepStrictEqual(mapa.get('1|2026-12-16'), { entrada: 12.5, salida: 18.2 });
});

test('separa por empleado y por día, e ignora marcajes sin ubicación', () => {
  const mapa = agruparDistancias([
    m(1, 'entrada', '08:00', '10'),
    m(2, 'entrada', '08:00', '4'),
    m(1, 'entrada', '08:00', '7', '2026-12-17'),
    m(1, 'salida', '17:00', null),
  ]);
  assert.strictEqual(mapa.get('1|2026-12-16').entrada, 10);
  assert.strictEqual(mapa.get('2|2026-12-16').entrada, 4);
  assert.strictEqual(mapa.get('1|2026-12-17').entrada, 7);
  assert.strictEqual(mapa.get('1|2026-12-16').salida, null);
});

test('cerca del borde desde el 80 % del radio', () => {
  assert.strictEqual(cercaDelBorde(15.9, 20), false);
  assert.strictEqual(cercaDelBorde(16, 20), true);
  assert.strictEqual(cercaDelBorde(null, 20), false);
});
