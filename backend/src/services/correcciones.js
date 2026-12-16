const crypto = require('crypto');
const { Op } = require('sequelize');
const { sequelize, Marcaje, Usuario } = require('../models');
const { calcularHash } = require('./hashChain');
const { validarDia } = require('./secuencia');
const { NO_ANULADO } = require('./anulados');
const { horaLocalADate } = require('./fechas');
const { ErrorSolicitud } = require('./errores');
const { recalcularJornada } = require('./jornadas');

const NS_MARCAJES = 1; // el mismo bloqueo de la cadena que usa el registro de marcajes
const DIA_MS = 24 * 60 * 60 * 1000;
const hhmm = (t) => String(t).slice(0, 5);

// Inserta un marcaje al final de la cadena de la empresa (dentro del bloqueo ya tomado)
async function insertarEncadenado(datos, transaction) {
  const ultimo = await Marcaje.findOne({
    where: { empresa_id: datos.empresa_id },
    order: [['id', 'DESC']],
    attributes: ['hash'],
    transaction,
  });
  const hash_prev = ultimo ? ultimo.hash : null;
  return Marcaje.create({ ...datos, hash_prev, hash: calcularHash(datos, hash_prev) }, { transaction });
}

/**
 * Aplica una corrección aprobada. Los marcajes originales nunca se tocan:
 *  - "agregar": se inserta un marcaje de corrección (origen 'correccion').
 *  - "corregir": se inserta un registro que anula el original y otro con la hora correcta.
 * Debe llamarse dentro de una transacción. `s` es la solicitud (tipo 'correccion').
 */
async function aplicarCorreccion(s, admin, { transaction }) {
  await sequelize.query('SELECT pg_advisory_xact_lock(:ns, :empresa)', {
    replacements: { ns: NS_MARCAJES, empresa: s.empresa_id },
    transaction,
  });
  const usuario = await Usuario.findByPk(s.usuario_id, { transaction });
  if (!usuario || !usuario.sede_id) throw new ErrorSolicitud(409, 'El empleado no tiene sede asignada');

  const fecha = s.fecha_desde;
  const hora_efectiva = horaLocalADate(fecha, hhmm(s.hora_desde));
  if (hora_efectiva.getTime() > Date.now()) throw new ErrorSolicitud(409, 'La hora de la corrección está en el futuro');

  const inicio = horaLocalADate(fecha, '00:00');
  const delDia = await Marcaje.findAll({
    where: {
      usuario_id: s.usuario_id,
      estado_validacion: 'valido',
      [Op.and]: [NO_ANULADO],
      hora_efectiva: { [Op.gte]: inicio, [Op.lt]: new Date(inicio.getTime() + DIA_MS) },
    },
    order: [['hora_efectiva', 'ASC'], ['id', 'ASC']],
    transaction,
  });

  let original = null;
  let tipo = s.marcaje_tipo;
  if (s.marcaje_id) {
    original = delDia.find((m) => String(m.id) === String(s.marcaje_id));
    if (!original) throw new ErrorSolicitud(409, 'El marcaje original ya no está vigente ese día');
    tipo = original.tipo;
  }
  if (!tipo) throw new ErrorSolicitud(400, 'La corrección no indica qué marcaje es');

  const resultado = validarDia([
    ...delDia.filter((m) => !original || m.id !== original.id).map((m) => ({ tipo: m.tipo, hora_efectiva: m.hora_efectiva })),
    { tipo, hora_efectiva },
  ]);
  if (!resultado.ok) {
    throw new ErrorSolicitud(409, `La corrección dejaría el día en una secuencia inválida. ${resultado.mensaje}`);
  }

  const ahora = new Date();
  const base = {
    empresa_id: s.empresa_id,
    usuario_id: s.usuario_id,
    sede_id: usuario.sede_id,
    hora_servidor: ahora,
    hora_dispositivo: null,
    origen: 'correccion',
    lat: null, lng: null, accuracy: null, distancia_m: null, device_id: null,
    registrado_por: admin.id,
  };

  if (original) {
    await insertarEncadenado(
      {
        ...base,
        tipo: original.tipo,
        motivo_id: original.motivo_id,
        motivo_texto: original.motivo_texto,
        hora_efectiva: original.hora_efectiva,
        estado_validacion: 'rechazado',
        client_uuid: crypto.randomUUID(),
        corrige_marcaje_id: original.id,
      },
      transaction
    );
  }
  const nuevo = await insertarEncadenado(
    {
      ...base,
      tipo,
      motivo_id: original ? original.motivo_id : null,
      motivo_texto: original ? original.motivo_texto : tipo === 'salida_temporal' ? 'Corrección' : null,
      hora_efectiva,
      estado_validacion: 'valido',
      client_uuid: crypto.randomUUID(),
      corrige_marcaje_id: original ? original.id : null,
    },
    transaction
  );

  s.marcaje_creado_id = nuevo.id;
  await s.save({ transaction });
  await recalcularJornada(usuario, fecha, { transaction });
  return nuevo;
}

module.exports = { aplicarCorreccion };
