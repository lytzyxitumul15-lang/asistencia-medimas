const test = require('node:test');
const assert = require('node:assert');
const { generarConstancia } = require('./constancia');

const base = {
  id: 7, empleado: 'Ana López', estado: 'aprobada', resuelta_por: 'Gerencia',
  resuelta_en: '2026-12-16T17:00:00Z', creada_en: '2026-12-15T15:30:00Z',
  fecha_desde: '2026-12-21', fecha_hasta: '2026-12-23', motivo: 'Viaje familiar áéíóú ñ',
};

test('genera un PDF válido para vacaciones', async () => {
  const buf = await generarConstancia({ ...base, tipo: 'vacaciones', dias: 3, vuelta: '2026-12-24' });
  assert.strictEqual(buf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(buf.length > 1000);
});

test('genera un PDF para cada tipo de solicitud', async () => {
  for (const extra of [
    { tipo: 'permiso', hora_desde: '08:00', hora_hasta: '10:00', fecha_hasta: '2026-12-21' },
    { tipo: 'comision', nota: 'Carlos', pago: 'Efectivo' },
    { tipo: 'cambio_turno', companero: 'Luis', nota: 'Luis' },
    { tipo: 'cambio_dia', fecha_descanso: '2026-12-28' },
  ]) {
    const buf = await generarConstancia({ ...base, ...extra });
    assert.strictEqual(buf.subarray(0, 5).toString(), '%PDF-');
  }
});
