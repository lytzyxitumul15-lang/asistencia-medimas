'use strict';

const TIPOS = ['permiso', 'vacaciones', 'comision', 'cambio_turno', 'cambio_dia'];

module.exports = {
  async up(queryInterface, Sequelize) {
    // Alertas de marcajes diferidos que conviene revisar (el marcaje cuenta desde el inicio)
    await queryInterface.createTable('alertas_marcaje', {
      id: { type: Sequelize.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      empresa_id: {
        type: Sequelize.INTEGER, allowNull: false,
        references: { model: 'empresas', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT',
      },
      usuario_id: {
        type: Sequelize.INTEGER, allowNull: false,
        references: { model: 'usuarios', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT',
      },
      marcaje_id: {
        type: Sequelize.BIGINT, allowNull: false,
        references: { model: 'marcajes', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT',
      },
      motivo: { type: Sequelize.STRING(40), allowNull: false },
      detalle: { type: Sequelize.STRING(300), allowNull: true },
      estado: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'pendiente' },
      revisada_por: {
        type: Sequelize.INTEGER, allowNull: true,
        references: { model: 'usuarios', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT',
      },
      revisada_en: { type: Sequelize.DATE, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') },
    });
    await queryInterface.addConstraint('alertas_marcaje', {
      fields: ['estado'], type: 'check', where: { estado: ['pendiente', 'revisada'] },
      name: 'alertas_marcaje_estado_check',
    });
    await queryInterface.addIndex('alertas_marcaje', ['empresa_id', 'estado']);
    await queryInterface.addIndex('alertas_marcaje', ['marcaje_id']);

    // Correcciones de marcajes: se piden como una solicitud más
    await queryInterface.removeConstraint('solicitudes', 'solicitudes_tipo_check');
    await queryInterface.addConstraint('solicitudes', {
      fields: ['tipo'], type: 'check', where: { tipo: [...TIPOS, 'correccion'] },
      name: 'solicitudes_tipo_check',
    });
    await queryInterface.addColumn('solicitudes', 'marcaje_tipo', { type: Sequelize.STRING(20), allowNull: true });
    await queryInterface.addColumn('solicitudes', 'marcaje_id', {
      type: Sequelize.BIGINT, allowNull: true,
      references: { model: 'marcajes', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT',
    });
    await queryInterface.addColumn('solicitudes', 'marcaje_creado_id', {
      type: Sequelize.BIGINT, allowNull: true,
      references: { model: 'marcajes', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT',
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('solicitudes', 'marcaje_creado_id');
    await queryInterface.removeColumn('solicitudes', 'marcaje_id');
    await queryInterface.removeColumn('solicitudes', 'marcaje_tipo');
    await queryInterface.sequelize.query("UPDATE solicitudes SET tipo = 'permiso' WHERE tipo = 'correccion'");
    await queryInterface.removeConstraint('solicitudes', 'solicitudes_tipo_check');
    await queryInterface.addConstraint('solicitudes', {
      fields: ['tipo'], type: 'check', where: { tipo: TIPOS }, name: 'solicitudes_tipo_check',
    });
    await queryInterface.dropTable('alertas_marcaje');
  },
};
