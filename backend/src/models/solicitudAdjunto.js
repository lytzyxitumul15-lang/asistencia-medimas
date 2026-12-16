const { DataTypes } = require('sequelize');

module.exports = (sequelize) =>
  sequelize.define(
    'SolicitudAdjunto',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
      solicitud_id: { type: DataTypes.BIGINT, allowNull: false },
      nombre: { type: DataTypes.STRING(200), allowNull: false },
      mime: { type: DataTypes.STRING(50), allowNull: false },
      tamano: { type: DataTypes.INTEGER, allowNull: false },
      sha256: { type: DataTypes.STRING(64), allowNull: false },
      datos: { type: DataTypes.BLOB, allowNull: false },
    },
    { tableName: 'solicitud_adjuntos', underscored: true, updatedAt: false }
  );
