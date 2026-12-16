const { DataTypes } = require('sequelize');

module.exports = (sequelize) =>
  sequelize.define(
    'Solicitud',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
      empresa_id: { type: DataTypes.INTEGER, allowNull: false },
      usuario_id: { type: DataTypes.INTEGER, allowNull: false },
      creada_por: { type: DataTypes.INTEGER, allowNull: false },
      tipo: { type: DataTypes.STRING(20), allowNull: false },
      fecha_desde: { type: DataTypes.DATEONLY, allowNull: false },
      fecha_hasta: { type: DataTypes.DATEONLY, allowNull: false },
      hora_desde: { type: DataTypes.TIME, allowNull: true },
      hora_hasta: { type: DataTypes.TIME, allowNull: true },
      turno_id: { type: DataTypes.INTEGER, allowNull: true },
      con_usuario_id: { type: DataTypes.INTEGER, allowNull: true },
      fecha_descanso: { type: DataTypes.DATEONLY, allowNull: true },
      motivo: { type: DataTypes.STRING(500), allowNull: true },
      marcaje_tipo: { type: DataTypes.STRING(20), allowNull: true },
      marcaje_id: { type: DataTypes.BIGINT, allowNull: true },
      marcaje_creado_id: { type: DataTypes.BIGINT, allowNull: true },
      pago: { type: DataTypes.STRING(300), allowNull: true },
      nota: { type: DataTypes.STRING(300), allowNull: true },
      estado: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'pendiente' },
      retroactiva: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      resuelta_por: { type: DataTypes.INTEGER, allowNull: true },
      resuelta_en: { type: DataTypes.DATE, allowNull: true },
      nota_resolucion: { type: DataTypes.STRING(300), allowNull: true },
    },
    { tableName: 'solicitudes', underscored: true }
  );
