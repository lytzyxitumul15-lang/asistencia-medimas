const { Op } = require('sequelize');
const { AsignacionTurno, Turno, Marcaje, Jornada, Asueto } = require('../models');
const { calcularJornada } = require('./jornada');
const { horaLocalADate, hoyGuatemala, diaSemanaGuatemala } = require('./fechas');
const { ajustesDelDia } = require('./solicitudes');
const { NO_ANULADO } = require('./anulados');

const DIA_MS = 24 * 60 * 60 * 1000;

// Turno que aplica a un empleado en una fecha 'AAAA-MM-DD' (o null: horario libre)
async function turnoVigente(usuario_id, fecha, { transaction } = {}) {
  const asignacion = await AsignacionTurno.findOne({
    where: {
      usuario_id,
      vigente_desde: { [Op.lte]: fecha },
      [Op.or]: [{ vigente_hasta: null }, { vigente_hasta: { [Op.gte]: fecha } }],
    },
    include: [{ model: Turno, where: { activo: true }, required: true }],
    order: [['vigente_desde', 'DESC'], ['id', 'DESC']],
    transaction,
  });
  return asignacion ? asignacion.Turno : null;
}

// Marcajes válidos del día de Guatemala (de 00:00 a 24:00 locales)
async function marcajesDelDia(usuario_id, fecha, { transaction } = {}) {
  const inicio = horaLocalADate(fecha, '00:00');
  return Marcaje.findAll({
    where: {
      usuario_id,
      estado_validacion: 'valido',
      [Op.and]: [NO_ANULADO],
      hora_efectiva: {
        [Op.gte]: inicio,
        [Op.lt]: new Date(inicio.getTime() + DIA_MS),
      },
    },
    attributes: ['tipo', 'hora_efectiva'],
    order: [['hora_efectiva', 'ASC'], ['id', 'ASC']],
    raw: true,
    transaction,
  });
}

async function recalcularJornada(usuario, fecha, { cerrada, transaction } = {}) {
  const existente = await Jornada.findOne({
    where: { usuario_id: usuario.id, fecha },
    transaction,
  });
  const esCerrada =
    cerrada ?? ((existente && existente.cerrada) || fecha < hoyGuatemala());

  const turnoBase = await turnoVigente(usuario.id, fecha, { transaction });
  const ajustes = await ajustesDelDia(usuario.id, fecha, turnoVigente, { transaction });
  const marcajes = await marcajesDelDia(usuario.id, fecha, { transaction });
  const asueto = Boolean(
    await Asueto.findOne({ where: { empresa_id: usuario.empresa_id, fecha }, attributes: ['id'], transaction })
  );

  // Un cambio de turno aprobado reemplaza el turno de ese día, aunque no sea día de su turno normal
  const turno = ajustes.turno !== undefined ? ajustes.turno : turnoBase;
  const turnoCalculo = turno
    ? {
        hora_entrada: turno.hora_entrada,
        hora_salida: turno.hora_salida,
        tolerancia_min: turno.tolerancia_min,
        dias_semana:
          ajustes.turno !== undefined ? [diaSemanaGuatemala(fecha)] : turno.dias_semana,
      }
    : null;

  const r = calcularJornada({
    fecha,
    turno: turnoCalculo,
    marcajes,
    cerrada: esCerrada,
    permiso: ajustes.permiso,
    comision: ajustes.comision,
    descanso: ajustes.descanso,
    asueto,
  });

  const valores = {
    empresa_id: usuario.empresa_id,
    usuario_id: usuario.id,
    fecha,
    turno_id: turno ? turno.id : null,
    estado: r.estado,
    hora_entrada: r.hora_entrada,
    hora_salida: r.hora_salida,
    minutos_retraso: r.minutos_retraso,
    minutos_salida_anticipada: r.minutos_salida_anticipada,
    minutos_fuera: r.minutos_fuera,
    minutos_comision: r.minutos_comision,
    minutos_trabajados: r.minutos_trabajados,
    cerrada: esCerrada,
    calculada_en: new Date(),
  };

  if (existente) {
    await existente.update(valores, { transaction });
    return existente;
  }
  return Jornada.create(valores, { transaction });
}

module.exports = { turnoVigente, marcajesDelDia, recalcularJornada };