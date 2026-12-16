// Marcajes hechos sin conexión: el teléfono los guarda y los envía al volver la señal.
// La hora real se calcula con el tiempo transcurrido en el teléfono entre marcar y enviar,
// restado a la hora del servidor; así un reloj mal puesto no cambia la hora registrada.

const MIN = 60 * 1000;
const HORA = 60 * MIN;

const DESFASE_RELOJ_MIN = 5; // el reloj del teléfono difiere del servidor
const TARDIO_HORAS = 12; // se envió muy tarde: conviene revisarlo
const MAX_ANTIGUEDAD_HORAS = 48; // más viejo que esto ya no se acepta: se pide una corrección
const TOLERANCIA_FUTURO_MIN = 2;

/**
 * hora_dispositivo: instante (Date) en que el empleado marcó, según el teléfono
 * enviado_en:      instante (Date) en que el teléfono envía, según el mismo reloj
 * ahora:           hora del servidor
 * Devuelve { ok: true, hora_efectiva, alertas: [{ motivo, detalle }] }
 *       o  { ok: false, codigo, mensaje }
 */
function evaluarDiferido({ hora_dispositivo, enviado_en, ahora = new Date() }) {
  const marcado = new Date(hora_dispositivo).getTime();
  const enviado = new Date(enviado_en).getTime();
  const servidor = ahora.getTime();
  if (!Number.isFinite(marcado) || !Number.isFinite(enviado)) {
    return { ok: false, codigo: 'hora_invalida', mensaje: 'La hora del marcaje no es válida' };
  }

  const transcurrido = enviado - marcado; // tiempo entre marcar y enviar, medido en el teléfono
  if (transcurrido < -TOLERANCIA_FUTURO_MIN * MIN) {
    return { ok: false, codigo: 'hora_invalida', mensaje: 'La hora del marcaje no es válida' };
  }
  if (transcurrido > MAX_ANTIGUEDAD_HORAS * HORA) {
    return {
      ok: false,
      codigo: 'diferido_muy_antiguo',
      mensaje: 'Este marcaje es demasiado antiguo para registrarse solo. Solicita una corrección',
    };
  }

  const hora_efectiva = new Date(servidor - Math.max(0, transcurrido));
  const alertas = [];

  const desfase = servidor - enviado; // cuánto se adelanta o atrasa el reloj del teléfono
  if (Math.abs(desfase) > DESFASE_RELOJ_MIN * MIN) {
    const min = Math.round(Math.abs(desfase) / MIN);
    alertas.push({
      motivo: 'reloj_desajustado',
      detalle: `El reloj del teléfono ${desfase < 0 ? 'iba adelantado' : 'iba atrasado'} unos ${min} min`,
    });
  }
  if (transcurrido > TARDIO_HORAS * HORA) {
    alertas.push({
      motivo: 'tardio',
      detalle: `Se envió ${Math.round(transcurrido / HORA)} horas después de marcar`,
    });
  }
  return { ok: true, hora_efectiva, alertas };
}

module.exports = {
  evaluarDiferido, DESFASE_RELOJ_MIN, TARDIO_HORAS, MAX_ANTIGUEDAD_HORAS,
};
