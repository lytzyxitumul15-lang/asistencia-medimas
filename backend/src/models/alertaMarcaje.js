const { DataTypes } = require('sequelize');

module.exports = (sequelize) =>
  sequelize.define(
    'AlertaMarcaje',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
      empresa_id: { type: DataTypes.INTEGER, allowNull: false },
      usuario_id: { type: DataTypes.INTEGER, allowNull: false },
      marcaje_id: { type: DataTypes.BIGINT, allowNull: false },
      motivo: { type: DataTypes.STRING(40), allowNull: false },
      detalle: { type: DataTypes.STRING(300), allowNull: true },
      estado: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'pendiente' },
      revisada_por: { type: DataTypes.INTEGER, allowNull: true },
      revisada_en: { type: DataTypes.DATE, allowNull: true },
    },
    { tableName: 'alertas_marcaje', underscored: true, updatedAt: false }
  );
