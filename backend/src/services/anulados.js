const { sequelize } = require('../models');

// Un marcaje queda anulado cuando existe una corrección "rechazada" que apunta a él.
// Los marcajes nunca se editan: anular es agregar un registro nuevo.
// Para usar en consultas sobre Marcaje: where: { ..., [Op.and]: [NO_ANULADO] }
const NO_ANULADO = sequelize.literal(
  `"Marcaje"."id" NOT IN (SELECT corrige_marcaje_id FROM marcajes WHERE estado_validacion = 'rechazado' AND corrige_marcaje_id IS NOT NULL)`
);

module.exports = { NO_ANULADO };
