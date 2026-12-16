const { hoyGuatemala } = require('./fechas');

const DIA_MS = 86400000;

// Valida el rango: fechas reales, desde <= hasta y un máximo de días.
// Sin parámetros, devuelve el día de hoy.
function resolverRango(desdeIn, hastaIn, maxDias) {
  const hoy = hoyGuatemala();
  const desde = desdeIn ?? hastaIn ?? hoy;
  const hasta = hastaIn ?? desdeIn ?? hoy;
  const d = Date.parse(`${desde}T00:00:00Z`);
  const h = Date.parse(`${hasta}T00:00:00Z`);
  if (Number.isNaN(d) || Number.isNaN(h)) return { error: 'Fecha inválida' };
  if (
    new Date(d).toISOString().slice(0, 10) !== desde ||
    new Date(h).toISOString().slice(0, 10) !== hasta
  ) {
    return { error: 'Fecha inválida' };
  }
  if (d > h) return { error: 'La fecha "desde" no puede ser posterior a "hasta"' };
  if ((h - d) / DIA_MS + 1 > maxDias) {
    return { error: `El rango máximo es de ${maxDias} días` };
  }
  return { desde, hasta };
}

module.exports = { resolverRango };
