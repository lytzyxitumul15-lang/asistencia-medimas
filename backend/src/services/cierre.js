const { Op } = require('sequelize');
const { sequelize, Usuario } = require('../models');
const { recalcularJornada } = require('./jornadas');
const { registrarBitacora } = require('./bitacora');
const { horaLocalADate } = require('./fechas');

const DIA_MS = 24 * 60 * 60 * 1000;

// Cierra el día 'AAAA-MM-DD' de una empresa: todo en una transacción
async function cerrarDia(empresa_id, fecha) {
  const finDia = new Date(horaLocalADate(fecha, '00:00').getTime() + DIA_MS);

  return sequelize.transaction(async (t) => {
    const usuarios = await Usuario.findAll({
      where: {
        empresa_id,
        rol: 'empleado',
        estado: 'activo',
        [Op.or]: [
          { aprobado_en: { [Op.lt]: finDia } },
          { aprobado_en: null, createdAt: { [Op.lt]: finDia } },
        ],
      },
      order: [['id', 'ASC']],
      transaction: t,
    });

    const resumen = {};
    for (const u of usuarios) {
      const j = await recalcularJornada(u, fecha, { cerrada: true, transaction: t });
      resumen[j.estado] = (resumen[j.estado] || 0) + 1;
    }

    await registrarBitacora(
      {
        empresa_id,
        actor_id: null,
        accion: 'cierre_diario',
        entidad: 'jornada',
        entidad_id: null,
        detalle: { fecha, empleados: usuarios.length, resumen },
      },
      { transaction: t }
    );

    return { jornadas: usuarios.length, resumen };
  });
}

module.exports = { cerrarDia };