const test = require('node:test');
const assert = require('node:assert');
const { evaluarDiferido } = require('./diferidos');
const { validarDia } = require('./secuencia');

const ahora = new Date('2026-12-17T20:00:00Z');
const t = (min) => new Date(ahora.getTime() + min * 60000);

test('diferido normal: la hora efectiva es la de hace X minutos, sin alertas', () => {
  // marcó hace 30 min según el teléfono; el reloj del teléfono coincide con el servidor
  const r = evaluarDiferido({ hora_dispositivo: t(-30), enviado_en: t(0), ahora });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.hora_efectiva.getTime(), t(-30).getTime());
  assert.deepStrictEqual(r.alertas, []);
});

test('reloj del teléfono adelantado 2 h: la hora se corrige y se avisa', () => {
  const r = evaluarDiferido({ hora_dispositivo: t(120 - 30), enviado_en: t(120), ahora });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.hora_efectiva.getTime(), t(-30).getTime());
  assert.strictEqual(r.alertas[0].motivo, 'reloj_desajustado');
});

test('enviado 13 horas después: se acepta pero queda una alerta de tardío', () => {
  const r = evaluarDiferido({ hora_dispositivo: t(-13 * 60), enviado_en: t(0), ahora });
  assert.strictEqual(r.ok, true);
  assert.ok(r.alertas.some((a) => a.motivo === 'tardio'));
});

test('más de 48 horas: no se acepta, se pide una corrección', () => {
  const r = evaluarDiferido({ hora_dispositivo: t(-49 * 60), enviado_en: t(0), ahora });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.codigo, 'diferido_muy_antiguo');
});

test('hora de marcaje posterior al envío: inválida', () => {
  const r = evaluarDiferido({ hora_dispositivo: t(30), enviado_en: t(0), ahora });
  assert.strictEqual(r.ok, false);
});

test('fechas inválidas se rechazan', () => {
  assert.strictEqual(evaluarDiferido({ hora_dispositivo: 'x', enviado_en: t(0), ahora }).ok, false);
});

test('validarDia: la secuencia completa se evalúa ordenada por hora', () => {
  const dia = (...tipos) => tipos.map((tipo, i) => ({ tipo, hora_efectiva: t(i * 10) }));
  assert.strictEqual(validarDia(dia('entrada', 'salida_temporal', 'regreso', 'salida')).ok, true);
  assert.strictEqual(validarDia(dia('salida')).ok, false);
  assert.strictEqual(validarDia(dia('entrada', 'regreso')).ok, false);
  // se inserta una entrada olvidada al principio, aunque llegue después en la lista
  const lista = [
    { tipo: 'salida', hora_efectiva: t(100) },
    { tipo: 'entrada', hora_efectiva: t(0) },
  ];
  assert.strictEqual(validarDia(lista).ok, true);
});
