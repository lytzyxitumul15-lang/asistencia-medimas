const { horaLocalADate, diaSemanaGuatemala } = require('./fechas');

const UMBRAL_GRAVE_POR_DEFECTO = 60;
const aMin = (ms) => Math.floor(ms / 60000);
const hhmm = (t) => String(t).slice(0, 5); // 'HH:MM:SS' -> 'HH:MM' (se comparan como texto)

/**
 * fecha:    'AAAA-MM-DD' (día en Guatemala)
 * turno:    { hora_entrada, hora_salida, tolerancia_min, dias_semana } o null
 * marcajes: marcajes válidos de ese día: { tipo, hora_efectiva }
 * cerrada:  true si el día ya terminó (cierre diario)
 * permiso:   permiso aprobado que cubre el día: { completo, hora_desde, hora_hasta } o null
 * comision:  true si hay una comisión de trabajo aprobada (trabajo de campo)
 * descanso:  true si es el día de descanso de un cambio de día aprobado
 * asueto:    true si la empresa marcó ese día como asueto (no se exige marcar)
 */
function calcularJornada({
  fecha,
  turno,
  marcajes,
  cerrada,
  permiso = null,
  comision = false,
  descanso = false,
  asueto = false,
  umbral_tardanza_grave_min = UMBRAL_GRAVE_POR_DEFECTO,
}) {
  const ordenados = [...marcajes].sort(
    (a, b) => new Date(a.hora_efectiva) - new Date(b.hora_efectiva)
  );
  const entrada = ordenados.find((m) => m.tipo === 'entrada') || null;
  const salida = [...ordenados].reverse().find((m) => m.tipo === 'salida') || null;

  let fueraMs = 0;
  let salidaAbierta = null;
  for (const m of ordenados) {
    const t = new Date(m.hora_efectiva);
    if (m.tipo === 'salida_temporal') {
      salidaAbierta = t;
    } else if (m.tipo === 'regreso' && salidaAbierta) {
      fueraMs += t - salidaAbierta;
      salidaAbierta = null;
    }
  }

  const horaEntrada = entrada ? new Date(entrada.hora_efectiva) : null;
  const horaSalida = salida ? new Date(salida.hora_efectiva) : null;
  const tieneTurno =
    Boolean(turno) && turno.dias_semana.includes(diaSemanaGuatemala(fecha));

  // Hora programada de entrada y salida. Un permiso parcial al inicio del turno
  // mueve la entrada a su hora de fin; al final del turno, mueve la salida a su inicio.
  let entradaProg = tieneTurno ? hhmm(turno.hora_entrada) : null;
  let salidaProg = tieneTurno ? hhmm(turno.hora_salida) : null;
  if (tieneTurno && permiso && !permiso.completo && permiso.hora_desde && permiso.hora_hasta) {
    if (hhmm(permiso.hora_desde) <= entradaProg && hhmm(permiso.hora_hasta) > entradaProg) {
      entradaProg = hhmm(permiso.hora_hasta);
    }
    if (hhmm(permiso.hora_hasta) >= salidaProg && hhmm(permiso.hora_desde) < salidaProg) {
      salidaProg = hhmm(permiso.hora_desde);
    }
  }

  // La comisión cubre desde el inicio del turno hasta que marca entrada en la sede
  let minutos_comision = 0;
  if (comision && tieneTurno && horaEntrada) {
    minutos_comision = Math.max(
      0,
      aMin(horaEntrada - horaLocalADate(fecha, hhmm(turno.hora_entrada)))
    );
  }

  let minutos_retraso = 0;
  if (tieneTurno && horaEntrada && !comision) {
    const retraso = aMin(horaEntrada - horaLocalADate(fecha, entradaProg));
    if (retraso > turno.tolerancia_min) minutos_retraso = retraso;
  }

  let minutos_salida_anticipada = 0;
  if (tieneTurno && horaSalida) {
    minutos_salida_anticipada = Math.max(
      0,
      aMin(horaLocalADate(fecha, salidaProg) - horaSalida)
    );
  }

  const minutos_fuera = aMin(fueraMs);
  const completa = Boolean(horaEntrada && horaSalida && !salidaAbierta);
  const minutos_trabajados = completa
    ? Math.max(0, aMin(horaSalida - horaEntrada) - minutos_fuera)
    : null;

  let estado;
  if (!horaEntrada) {
    if (asueto && tieneTurno) estado = 'asueto';
    else if (permiso && permiso.completo && tieneTurno) estado = permiso.vacaciones ? 'vacaciones' : 'permiso';
    else if (comision && tieneTurno) estado = 'comision';
    else if (descanso) estado = 'descanso';
    else if (!tieneTurno) estado = turno ? 'no_laborable' : 'sin_actividad';
    else estado = cerrada ? 'ausente' : 'pendiente';
  } else if (!completa) {
    estado = cerrada ? 'incompleto' : 'en_curso';
  } else if (!tieneTurno) {
    estado = 'libre';
  } else if (minutos_retraso > umbral_tardanza_grave_min) {
    estado = 'tardanza_grave';
  } else if (minutos_retraso > 0) {
    estado = 'tardanza';
  } else if (minutos_salida_anticipada > 0) {
    estado = 'salida_anticipada';
  } else {
    estado = 'a_tiempo';
  }

  return {
    estado,
    hora_entrada: horaEntrada,
    hora_salida: horaSalida,
    minutos_retraso,
    minutos_salida_anticipada,
    minutos_fuera,
    minutos_comision,
    minutos_trabajados,
  };
}

module.exports = { calcularJornada };