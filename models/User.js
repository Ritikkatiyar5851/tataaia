

// const { DataTypes } = require("sequelize");
// const sequelize = require("../config/db");
// const Role = require("./Role");

// const User = sequelize.define("User", {
//   id: {
//     type: DataTypes.INTEGER,
//     autoIncrement: true,
//     primaryKey: true,
//   },
//   login_id: {
//     type: DataTypes.STRING,
//     allowNull: true,
//     unique: true,
//   },

//   name: {
//     type: DataTypes.STRING,
//     allowNull: true,
//   },

//   firstname: {
//     type: DataTypes.STRING,
//     allowNull: true,
//   },
//   lastname: {
//     type: DataTypes.STRING,
//     allowNull: true,
//   },
//   email: {
//     type: DataTypes.STRING,
//     allowNull: false,
//     unique: true,
//   },
//   password: {
//     type: DataTypes.STRING,
//     allowNull: false,
//   },
//  branch_code: {
//     type: DataTypes.STRING,
//     allowNull:true,
//   },

//   status: {
//     type: DataTypes.BOOLEAN,
//     defaultValue: true,
//   },
// });

// // ✅ Relationship
// User.belongsTo(Role, { foreignKey: "role_id" });
// Role.hasMany(User, { foreignKey: "role_id" });

// module.exports = User;

// const { DataTypes } = require("sequelize");
// const promptDB = require("../config/db");
// const Role = require("./Role"); // ⭐ add this

// const PromptUser = promptDB.define(
//   "User",
//   {
//     id: {
//       type: DataTypes.INTEGER,
//       autoIncrement: true,
//       primaryKey: true,
//     },

//     name: DataTypes.STRING,
//     email: DataTypes.STRING,

//     login_id: {
//       type: DataTypes.STRING,
//       allowNull: true,
//       unique: true,
//     },

//     // ⭐ ROLE COLUMN
//     role_id: {
//       type: DataTypes.INTEGER,
//       allowNull: true,
//       defaultValue: 3,
//     },

//     status: {
//       type: DataTypes.STRING,
//       defaultValue: "active",
//     },

//     password: {
//       type: DataTypes.STRING,
//       allowNull: true,
//     },
//     AGENTCODE: { type: DataTypes.STRING, defaultValue: "" },
//     USERINACTIVE: { type: DataTypes.STRING, defaultValue: "" },
//     NAME: { type: DataTypes.STRING, defaultValue: "" },
//     DOB: { type: DataTypes.STRING, defaultValue: "" },
//     GENDER: { type: DataTypes.STRING, defaultValue: "" },
//     STATE: { type: DataTypes.STRING, defaultValue: "" },
//     CITY: { type: DataTypes.STRING, defaultValue: "" },
//     SUPERVISORID: { type: DataTypes.STRING, defaultValue: "" },
//     MOBILENO: { type: DataTypes.STRING, defaultValue: "" },
//     EMAIL: { type: DataTypes.STRING, defaultValue: "" },

//     AGENTBRANCHCODE: { type: DataTypes.STRING, defaultValue: "" },
//     AGENTBRANCHNAME: { type: DataTypes.STRING, defaultValue: "" },
//     DESIGNATION: { type: DataTypes.STRING, defaultValue: "" },

//     APPLICATION_NO: { type: DataTypes.STRING, defaultValue: "" },
//     PARTNER_BA_CD: { type: DataTypes.STRING, defaultValue: "" },
//     LEADER_CODE: { type: DataTypes.STRING, defaultValue: "" },
//     DESIGNATION_CODE: { type: DataTypes.STRING, defaultValue: "" },

//     SUPERVISOR_EMP_CD: { type: DataTypes.STRING, defaultValue: "" },
//     ZONENAME: { type: DataTypes.STRING, defaultValue: "" },
//     FIRM_CODE: { type: DataTypes.STRING, defaultValue: "" },
//     FIRM_NAME: { type: DataTypes.STRING, defaultValue: "" },

//     FIRM_DESIGNATION_CODE: { type: DataTypes.STRING, defaultValue: "" },
//     FIRM_DESIGNATION: { type: DataTypes.STRING, defaultValue: "" },
//     AGENT_NSTATUS: { type: DataTypes.STRING, defaultValue: "" },
//     STAFF_CD: { type: DataTypes.STRING, defaultValue: "" },

//     LOGINID: { type: DataTypes.STRING, defaultValue: "" },
//     AGENT_CD: { type: DataTypes.STRING, defaultValue: "" },
//     ACTIVESTATUS: { type: DataTypes.STRING, defaultValue: "" },
//     EMPLID: { type: DataTypes.STRING, defaultValue: "" },

//     DATEOFJOIN: { type: DataTypes.STRING, defaultValue: "" },
//     DEPARTMENT: { type: DataTypes.STRING, defaultValue: "" },
//     BIRTHDATE: { type: DataTypes.STRING, defaultValue: "" },
//     SEX: { type: DataTypes.STRING, defaultValue: "" },

//     BRANCH: { type: DataTypes.STRING, defaultValue: "" },
//     JOBFUNCTION: { type: DataTypes.STRING, defaultValue: "" },
//     SUPERVISOR_ID: { type: DataTypes.STRING, defaultValue: "" },
//     GRADE: { type: DataTypes.STRING, defaultValue: "" },

//     OFFICIALMAIL: { type: DataTypes.STRING, defaultValue: "" },
//     QUALIFICATION: { type: DataTypes.STRING, defaultValue: "" },

//     is_share: { type: DataTypes.SMALLINT, defaultValue: 1 },
//     token: { type: DataTypes.TEXT, defaultValue: "" },
//   },
//   {
//     tableName: "users",
//     timestamps: false,
//   }
// );



// PromptUser.belongsTo(Role, { foreignKey: "role_id" });
// Role.hasMany(PromptUser, { foreignKey: "role_id" });

// module.exports = PromptUser;


const { DataTypes } = require("sequelize");
const promptDB = require("../config/db");
const Role = require("./Role");

const User = promptDB.define(
  "User",
  {
    id:{
      type:DataTypes.INTEGER,
      autoIncrement:true,
      primaryKey:true
    },

    name:DataTypes.STRING,
    email:DataTypes.STRING,

    login_id:{
      type:DataTypes.STRING,
      allowNull:true,
      unique:true
    },

    role_id:{
      type:DataTypes.INTEGER,
      allowNull:true,
      defaultValue:3
    },

    status:{
      type:DataTypes.STRING,
      defaultValue:"active"
    },

    password:{
      type:DataTypes.STRING,
      allowNull:true
    },

    AGENTCODE:{ type:DataTypes.STRING, defaultValue:"" },
    USERINACTIVE:{ type:DataTypes.STRING, defaultValue:"" },
    NAME:{ type:DataTypes.STRING, defaultValue:"" },
    DOB:{ type:DataTypes.STRING, defaultValue:"" },
    GENDER:{ type:DataTypes.STRING, defaultValue:"" },
    STATE:{ type:DataTypes.STRING, defaultValue:"" },
    CITY:{ type:DataTypes.STRING, defaultValue:"" },
    SUPERVISORID:{ type:DataTypes.STRING, defaultValue:"" },
    MOBILENO:{ type:DataTypes.STRING, defaultValue:"" },
    EMAIL:{ type:DataTypes.STRING, defaultValue:"" },

    AGENTBRANCHCODE:{ type:DataTypes.STRING, defaultValue:"" },
    AGENTBRANCHNAME:{ type:DataTypes.STRING, defaultValue:"" },
    DESIGNATION:{ type:DataTypes.STRING, defaultValue:"" },

    APPLICATION_NO:{ type:DataTypes.STRING, defaultValue:"" },
    PARTNER_BA_CD:{ type:DataTypes.STRING, defaultValue:"" },
    LEADER_CODE:{ type:DataTypes.STRING, defaultValue:"" },
    DESIGNATION_CODE:{ type:DataTypes.STRING, defaultValue:"" },

    SUPERVISOR_EMP_CD:{ type:DataTypes.STRING, defaultValue:"" },
    ZONENAME:{ type:DataTypes.STRING, defaultValue:"" },
    FIRM_CODE:{ type:DataTypes.STRING, defaultValue:"" },
    FIRM_NAME:{ type:DataTypes.STRING, defaultValue:"" },

    FIRM_DESIGNATION_CODE:{ type:DataTypes.STRING, defaultValue:"" },
    FIRM_DESIGNATION:{ type:DataTypes.STRING, defaultValue:"" },
    AGENT_NSTATUS:{ type:DataTypes.STRING, defaultValue:"" },
    STAFF_CD:{ type:DataTypes.STRING, defaultValue:"" },

    LOGINID:{ type:DataTypes.STRING, defaultValue:"" },
    AGENT_CD:{ type:DataTypes.STRING, defaultValue:"" },
    ACTIVESTATUS:{ type:DataTypes.STRING, defaultValue:"" },
    EMPLID:{ type:DataTypes.STRING, defaultValue:"" },

    DATEOFJOIN:{ type:DataTypes.STRING, defaultValue:"" },
    DEPARTMENT:{ type:DataTypes.STRING, defaultValue:"" },
    BIRTHDATE:{ type:DataTypes.STRING, defaultValue:"" },
    SEX:{ type:DataTypes.STRING, defaultValue:"" },

    BRANCH:{ type:DataTypes.STRING, defaultValue:"" },
    JOBFUNCTION:{ type:DataTypes.STRING, defaultValue:"" },
    SUPERVISOR_ID:{ type:DataTypes.STRING, defaultValue:"" },
    GRADE:{ type:DataTypes.STRING, defaultValue:"" },

    OFFICIALMAIL:{ type:DataTypes.STRING, defaultValue:"" },
    QUALIFICATION:{ type:DataTypes.STRING, defaultValue:"" },

    is_share:{ type:DataTypes.SMALLINT, defaultValue:1 },
    token:{ type:DataTypes.TEXT, defaultValue:"" }
  },
  {
    tableName:"users",
    timestamps:true
  }
);

// User.belongsTo(Role,{ foreignKey:"role_id" });
// Role.hasMany(User,{ foreignKey:"role_id" });

module.exports = User;







