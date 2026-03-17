const { DataTypes } = require("sequelize");
const sequelize = require("../config/db");

const PromptCopy = sequelize.define(
  "PromptCopy",
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true
    },

    user_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },

    prompt_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },

    category_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },

    author_id: {             
      type: DataTypes.INTEGER,
      allowNull: false
    },

    copy_count: {
      type: DataTypes.INTEGER,
      defaultValue: 1
    },

    created_date: {
      type: DataTypes.DATE,
      defaultValue: DataTypes.NOW
    }
  },
  {
    tableName: "prompt_copies",
    timestamps: false,
    indexes: [
      {
        unique: true,
        fields: ["user_id", "prompt_id"]   // duplicate row prevent
      }
    ]
  }
);

module.exports = PromptCopy;
