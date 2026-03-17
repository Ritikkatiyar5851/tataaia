const { DataTypes } = require("sequelize");

const sequelize = require("../config/db");

const Category = sequelize.define(

  "Category",

  {

    id: {

      type: DataTypes.INTEGER,

      autoIncrement: true,

      primaryKey: true,

    },
 name : {
    type: DataTypes.STRING,
    allowNull: true,
 },
    status: {

      type: DataTypes.STRING,

      allowNull: true,

    },

    created_by: {

      type: DataTypes.INTEGER,

      allowNull: false,

    },
updated_by: {

      type: DataTypes.INTEGER,

      allowNull: true,

    },
  },

  {

    tableName: "categories",

    timestamps: true,

  }

);

module.exports = Category;
 