const test = require('node:test');
const assert = require('node:assert');
const { nombreDeTurno } = require('./nombreTurno');

test('arma el mismo nombre que los turnos existentes', () => {
  assert.strictEqual(nombreDeTurno([1, 2, 3, 4, 5], '08:00', '17:00'), 'Lunes a viernes 8:00-17:00');
  assert.strictEqual(nombreDeTurno([1, 2, 3, 4, 5], '11:00', '20:00'), 'Lunes a viernes 11:00-20:00');
  assert.strictEqual(nombreDeTurno([6, 7], '10:00', '20:00'), 'Fin de semana 10:00-20:00');
});

test('días sueltos, un solo día y toda la semana', () => {
  assert.strictEqual(nombreDeTurno([5, 1, 3], '08:00', '12:00'), 'Lun, Mié, Vie 8:00-12:00');
  assert.strictEqual(nombreDeTurno([6], '09:30', '13:00'), 'Sábado 9:30-13:00');
  assert.strictEqual(nombreDeTurno([1, 2, 3, 4, 5, 6, 7], '09:00', '18:00'), 'Todos los días 9:00-18:00');
});
