const { DataTypes } = require("sequelize");
const sequelize = require("../config/db");

const Prompt = sequelize.define(
  "Prompt",
  {
    id: {
     type: DataTypes.INTEGER,

      autoIncrement: true,

      primaryKey: true,
    },
    category_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    title: {
      type: DataTypes.TEXT
    },
    content: {
      type: DataTypes.TEXT
    },
    created_by: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    created_date: {
      type: DataTypes.DATE,
      defaultValue: DataTypes.NOW
    },
    updated_by: {
      type: DataTypes.INTEGER,
      allowNull: true
    },
    status: {
      type: DataTypes.INTEGER,
      defaultValue: 0
    },
    prompt_ID: { type: DataTypes.TEXT, allowNull: true },
    primary_channel: { type: DataTypes.TEXT, allowNull: true },
    reason: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    updated_date:{
  type: DataTypes.DATE,
  allowNull:true
}
  },
  {
    tableName: "prompts",
    timestamps: false
  }
);

module.exports = Prompt;
