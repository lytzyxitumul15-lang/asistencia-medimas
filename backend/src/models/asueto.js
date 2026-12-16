const { DataTypes } = require('sequelize');

module.exports = (sequelize) =>
  sequelize.define(
    'Asueto',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      empresa_id: { type: DataTypes.INTEGER, allowNull: false },
      fecha: { type: DataTypes.DATEONLY, allowNull: false },
      nombre: { type: DataTypes.STRING(120), allowNull: false },
      creado_por: { type: DataTypes.INTEGER, allowNull: true },
    },
    { tableName: 'asuetos', underscored: true, updatedAt: false }
  );
