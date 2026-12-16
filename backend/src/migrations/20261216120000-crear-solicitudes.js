'use strict';

const ESTADOS_NUEVOS = [
  'a_tiempo', 'tardanza', 'tardanza_grave', 'salida_anticipada',
  'ausente', 'incompleto', 'pendiente', 'en_curso',
  'libre', 'sin_actividad', 'no_laborable',
  'permiso', 'comision', 'descanso',
];
const ESTADOS_VIEJOS = ESTADOS_NUEVOS.slice(0, 11);

const fk = (tabla) => ({
  type: null,
  references: { model: tabla, key: 'id' },
  onUpdate: 'CASCADE',
  onDelete: 'RESTRICT',
});

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('solicitudes', {
      id: { type: Sequelize.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      empresa_id: { ...fk('empresas'), type: Sequelize.INTEGER, allowNull: false },
      // Empleado al que aplica la solicitud
      usuario_id: { ...fk('usuarios'), type: Sequelize.INTEGER, allowNull: false },
      // Quien la creó: el propio empleado o el administrador
      creada_por: { ...fk('usuarios'), type: Sequelize.INTEGER, allowNull: false },
      tipo: { type: Sequelize.STRING(20), allowNull: false },
      fecha_desde: { type: Sequelize.DATEONLY, allowNull: false },
      fecha_hasta: { type: Sequelize.DATEONLY, allowNull: false },
      hora_desde: { type: Sequelize.TIME, allowNull: true },
      hora_hasta: { type: Sequelize.TIME, allowNull: true },
      // Cambio de turno puntual: un turno distinto, o intercambio con otro empleado
      turno_id: { ...fk('turnos'), type: Sequelize.INTEGER, allowNull: true },
      con_usuario_id: { ...fk('usuarios'), type: Sequelize.INTEGER, allowNull: true },
      // Cambio de día: el día de descanso que se toma a cambio
      fecha_descanso: { type: Sequelize.DATEONLY, allowNull: true },
      motivo: { type: Sequelize.STRING(500), allowNull: true },
      nota: { type: Sequelize.STRING(300), allowNull: true },
      estado: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'pendiente' },
      retroactiva: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      resuelta_por: { ...fk('usuarios'), type: Sequelize.INTEGER, allowNull: true },
      resuelta_en: { type: Sequelize.DATE, allowNull: true },
      nota_resolucion: { type: Sequelize.STRING(300), allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') },
    });

    await queryInterface.addConstraint('solicitudes', {
      fields: ['tipo'],
      type: 'check',
      where: { tipo: ['permiso', 'comision', 'cambio_turno', 'cambio_dia'] },
      name: 'solicitudes_tipo_check',
    });
    await queryInterface.addConstraint('solicitudes', {
      fields: ['estado'],
      type: 'check',
      where: { estado: ['pendiente', 'aprobada', 'rechazada', 'cancelada', 'revocada'] },
      name: 'solicitudes_estado_check',
    });
    await queryInterface.sequelize.query(
      'ALTER TABLE solicitudes ADD CONSTRAINT solicitudes_fechas_check CHECK (fecha_hasta >= fecha_desde)'
    );

    await queryInterface.addIndex('solicitudes', ['empresa_id', 'estado']);
    await queryInterface.addIndex('solicitudes', ['usuario_id', 'fecha_desde', 'fecha_hasta']);
    await queryInterface.addIndex('solicitudes', ['con_usuario_id']);

    // Documento adjunto (JPG, PNG o PDF de hasta 5 MB), fuera de la tabla principal
    await queryInterface.createTable('solicitud_adjuntos', {
      id: { type: Sequelize.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      solicitud_id: {
        type: Sequelize.BIGINT,
        allowNull: false,
        references: { model: 'solicitudes', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT',
      },
      nombre: { type: Sequelize.STRING(200), allowNull: false },
      mime: { type: Sequelize.STRING(50), allowNull: false },
      tamano: { type: Sequelize.INTEGER, allowNull: false },
      sha256: { type: Sequelize.STRING(64), allowNull: false },
      datos: { type: Sequelize.BLOB, allowNull: false },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('now') },
    });
    await queryInterface.addIndex('solicitud_adjuntos', ['solicitud_id']);

    // Las jornadas ganan tres estados (permiso, comisión, descanso) y los minutos de comisión
    await queryInterface.removeConstraint('jornadas', 'jornadas_estado_check');
    await queryInterface.addConstraint('jornadas', {
      fields: ['estado'],
      type: 'check',
      where: { estado: ESTADOS_NUEVOS },
      name: 'jornadas_estado_check',
    });
    await queryInterface.addColumn('jornadas', 'minutos_comision', {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 0,
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('jornadas', 'minutos_comision');
    await queryInterface.sequelize.query(
      "UPDATE jornadas SET estado = 'ausente' WHERE estado IN ('permiso','comision','descanso')"
    );
    await queryInterface.removeConstraint('jornadas', 'jornadas_estado_check');
    await queryInterface.addConstraint('jornadas', {
      fields: ['estado'],
      type: 'check',
      where: { estado: ESTADOS_VIEJOS },
      name: 'jornadas_estado_check',
    });
    await queryInterface.dropTable('solicitud_adjuntos');
    await queryInterface.dropTable('solicitudes');
  },
};
