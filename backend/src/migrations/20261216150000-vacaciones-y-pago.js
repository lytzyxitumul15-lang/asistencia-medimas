'use strict';

const ESTADOS = [
  'a_tiempo', 'tardanza', 'tardanza_grave', 'salida_anticipada',
  'ausente', 'incompleto', 'pendiente', 'en_curso',
  'libre', 'sin_actividad', 'no_laborable',
  'permiso', 'comision', 'descanso',
];
const TIPOS = ['permiso', 'comision', 'cambio_turno', 'cambio_dia'];

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.removeConstraint('solicitudes', 'solicitudes_tipo_check');
    await queryInterface.addConstraint('solicitudes', {
      fields: ['tipo'], type: 'check', where: { tipo: [...TIPOS, 'vacaciones'] }, name: 'solicitudes_tipo_check',
    });
    // Cómo se pagará un cambio de horario o una comisión (se acuerda fuera del sistema)
    await queryInterface.addColumn('solicitudes', 'pago', { type: Sequelize.STRING(300), allowNull: true });

    await queryInterface.removeConstraint('jornadas', 'jornadas_estado_check');
    await queryInterface.addConstraint('jornadas', {
      fields: ['estado'], type: 'check', where: { estado: [...ESTADOS, 'vacaciones'] }, name: 'jornadas_estado_check',
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query("UPDATE jornadas SET estado = 'permiso' WHERE estado = 'vacaciones'");
    await queryInterface.removeConstraint('jornadas', 'jornadas_estado_check');
    await queryInterface.addConstraint('jornadas', {
      fields: ['estado'], type: 'check', where: { estado: ESTADOS }, name: 'jornadas_estado_check',
    });
    await queryInterface.removeColumn('solicitudes', 'pago');
    await queryInterface.sequelize.query("UPDATE solicitudes SET tipo = 'permiso' WHERE tipo = 'vacaciones'");
    await queryInterface.removeConstraint('solicitudes', 'solicitudes_tipo_check');
    await queryInterface.addConstraint('solicitudes', {
      fields: ['tipo'], type: 'check', where: { tipo: TIPOS }, name: 'solicitudes_tipo_check',
    });
  },
};
