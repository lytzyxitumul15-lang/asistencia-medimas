const { Op } = require('sequelize');
const { Solicitud, Turno, Usuario } = require('../models');
const { hoyGuatemala, horaLocalADate } = require('./fechas');

const DIA_MS = 24 * 60 * 60 * 1000;
const MAX_DIAS_RECALCULO = 62;

const sumarDias = (fecha, n) =>
  new Date(Date.parse(`${fecha}T00:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10);

// Fechas 'AAAA-MM-DD' cuyo cálculo cambia al aprobar o revocar una solicitud
function fechasAfectadas(s) {
  if (s.tipo === 'cambio_dia') return [s.fecha_descanso];
  const fechas = [];
  for (let f = s.fecha_desde; f <= s.fecha_hasta && fechas.length < MAX_DIAS_RECALCULO; f = sumarDias(f, 1)) {
    fechas.push(f);
  }
  return fechas;
}

// Empleados cuyo cálculo cambia: el solicitante y, en un intercambio, su compañero
const usuariosAfectados = (s) => [s.usuario_id, s.con_usuario_id].filter(Boolean);

/**
 * Ajustes que las solicitudes APROBADAS imponen al día de un empleado:
 *  - turno: turno distinto para ese día (cambio de turno o intercambio); undefined si no hay
 *  - permiso: { completo, hora_desde, hora_hasta } o null
 *  - comision / descanso: true o false
 * turnoBase(usuario_id, fecha, opts) devuelve el turno vigente normal de un empleado.
 */
async function ajustesDelDia(usuario_id, fecha, turnoBase, { transaction } = {}) {
  const cubreFecha = { fecha_desde: { [Op.lte]: fecha }, fecha_hasta: { [Op.gte]: fecha } };
  const solicitudes = await Solicitud.findAll({
    where: {
      estado: 'aprobada',
      [Op.or]: [
        { usuario_id, tipo: { [Op.in]: ['permiso', 'vacaciones', 'comision', 'cambio_turno'] }, ...cubreFecha },
        { con_usuario_id: usuario_id, tipo: 'cambio_turno', ...cubreFecha },
        { usuario_id, tipo: 'cambio_dia', fecha_descanso: fecha },
      ],
    },
    order: [['id', 'ASC']],
    transaction,
  });

  const ajustes = { turno: undefined, permiso: null, comision: false, descanso: false };
  for (const s of solicitudes) {
    if (s.tipo === 'vacaciones') {
      ajustes.permiso = { completo: true, vacaciones: true };
    } else if (s.tipo === 'permiso') {
      if (!s.hora_desde || !s.hora_hasta) {
        if (!(ajustes.permiso && ajustes.permiso.vacaciones)) ajustes.permiso = { completo: true };
      } else if (!ajustes.permiso) {
        ajustes.permiso = { completo: false, hora_desde: s.hora_desde, hora_hasta: s.hora_hasta };
      }
    } else if (s.tipo === 'comision') {
      ajustes.comision = true;
    } else if (s.tipo === 'cambio_dia') {
      ajustes.descanso = true;
    } else if (s.tipo === 'cambio_turno') {
      let turno = null;
      if (s.turno_id) {
        turno = await Turno.findByPk(s.turno_id, { transaction });
      } else if (s.con_usuario_id) {
        const otro = s.usuario_id === usuario_id ? s.con_usuario_id : s.usuario_id;
        turno = await turnoBase(otro, fecha, { transaction });
      }
      if (turno) ajustes.turno = turno;
    }
  }
  return ajustes;
}

/**
 * Recalcula las jornadas de hoy y de días pasados que una solicitud modifica.
 * Los marcajes no se tocan: el estado del día es derivado y se puede recalcular.
 */
async function recalcularAfectadas(solicitud, recalcularJornada, { transaction }) {
  const hoy = hoyGuatemala();
  const usuarios = await Usuario.findAll({
    where: { id: { [Op.in]: usuariosAfectados(solicitud) } },
    transaction,
  });
  for (const u of usuarios) {
    const desde = u.aprobado_en || u.createdAt;
    for (const fecha of fechasAfectadas(solicitud)) {
      if (fecha > hoy) continue; // los días futuros los calcula el cierre diario
      if (desde && horaLocalADate(fecha, '00:00').getTime() + DIA_MS <= new Date(desde).getTime()) {
        continue; // antes de que existiera la cuenta
      }
      await recalcularJornada(u, fecha, { transaction });
    }
  }
}

module.exports = { ajustesDelDia, recalcularAfectadas, fechasAfectadas, usuariosAfectados, sumarDias };
