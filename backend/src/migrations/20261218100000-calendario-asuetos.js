'use strict';

const ESTADOS = [
  'a_tiempo', 'tardanza', 'tardanza_grave', 'salida_anticipada',
  'ausente', 'incompleto', 'pendiente', 'en_curso',
  'libre', 'sin_actividad', 'no_laborable',
  'permiso', 'comision', 'descanso', 'vacaciones',
];

module.exports = {
  async up(queryInterface, Sequelize) {
    // Días de asueto de la empresa (sin marcaje obligatorio ese día)
    await queryInterface.createTable('asuetos', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
      empresa_id: {
        type: Sequelize.INTEGER, allowNull: false,
        references: { model: 'empresas', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT',
      },
      fecha: { type: Sequelize.DATEONLY, allowNull: false },
      nombre: { type: Sequelize.STRING(120), allowNull: false },
      creado_por: {
        type: Sequelize.INTEGER, allowNull: true,
        references: { model: 'usuarios', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'SET NULL',
      },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') },
    });
    await queryInterface.addConstraint('asuetos', {
      fields: ['empresa_id', 'fecha'], type: 'unique', name: 'asuetos_empresa_fecha_unico',
    });

    await queryInterface.removeConstraint('jornadas', 'jornadas_estado_check');
    await queryInterface.addConstraint('jornadas', {
      fields: ['estado'], type: 'check', where: { estado: [...ESTADOS, 'asueto'] }, name: 'jornadas_estado_check',
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query("UPDATE jornadas SET estado = 'no_laborable' WHERE estado = 'asueto'");
    await queryInterface.removeConstraint('jornadas', 'jornadas_estado_check');
    await queryInterface.addConstraint('jornadas', {
      fields: ['estado'], type: 'check', where: { estado: ESTADOS }, name: 'jornadas_estado_check',
    });
    await queryInterface.dropTable('asuetos');
  },
};
