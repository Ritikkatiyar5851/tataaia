const { Sequelize, DataTypes } = require("sequelize");

/* =========================
   DB CONNECTIONS
========================= */

// Newsletter DB
const newsletterDB = new Sequelize("newsletter_local", "postgres", "root", {
  host: "localhost",
  dialect: "postgres",
  logging: false,
});

// Prompt DB
const promptDB = new Sequelize("tatapromptbank", "postgres", "root", {
  host: "localhost",
  dialect: "postgres",
  logging: false,
});

/* =========================
   MODELS (LIGHT VERSION)
========================= */

// const NewsletterUser = newsletterDB.define(
//   "User",
//   {},
//   { tableName: "users", timestamps: false }
// );
const baseSchema = {
  name:DataTypes.STRING,
  email:DataTypes.STRING,

  login_id:{
    type:DataTypes.STRING,
    allowNull:true,
    unique:true
  },

  role_id:{
    type:DataTypes.INTEGER,
    defaultValue:3
  },

  status:{
    type:DataTypes.STRING,
    defaultValue:"active"
  },

  password:DataTypes.STRING,

  AGENTCODE:DataTypes.STRING,
  USERINACTIVE:DataTypes.STRING,
  NAME:DataTypes.STRING,
  DOB:DataTypes.STRING,
  GENDER:DataTypes.STRING,
  STATE:DataTypes.STRING,
  CITY:DataTypes.STRING,
  SUPERVISORID:DataTypes.STRING,
  MOBILENO:DataTypes.STRING,
  EMAIL:DataTypes.STRING,
  DESIGNATION:DataTypes.STRING,
  DEPARTMENT:DataTypes.STRING,
  token:DataTypes.TEXT
};

/* Source */
const NewsletterUser = newsletterDB.define("User",{
  _id:{
    type:DataTypes.INTEGER,
    autoIncrement:true,
    primaryKey:true
  },
  ...baseSchema
},{
  tableName:"users",
  timestamps:true,
  freezeTableName:true
});

/* Target */
const PromptUser = promptDB.define("User",{
  id:{
    type:DataTypes.INTEGER,
    autoIncrement:true,
    primaryKey:true
  },
  ...baseSchema
},{
  tableName:"users",
  timestamps:true,
  freezeTableName:true
});

/* =========================
   MIGRATION
========================= */

// const migrate = async ()=>{
//   try{

//     const LIMIT = 5000;
//     let offset = 0;

//     console.log("🔌 Connecting DB...");
//     await newsletterDB.authenticate();
//     await promptDB.authenticate();

//     console.log("🧹 Clearing prompt users...");
//     await promptDB.query(`TRUNCATE TABLE users RESTART IDENTITY CASCADE`);

//     console.log("🚀 Migration started");

//     while(true){

//       const users = await NewsletterUser.findAll({
//         limit:LIMIT,
//         offset,
//         raw:true
//       });

//       if(!users.length) break;

//       const formatted = users.map(u=>{
//         const copy = { ...u };
//         delete copy._id;

//         return {
//           ...copy,
//           role_id:3
//         };
//       });

//       await PromptUser.bulkCreate(formatted,{
//         ignoreDuplicates:true
//       });

//       offset += LIMIT;
//       console.log("✅ Migrated:", offset);
//     }

//     console.log("🎉 Migration completed");
//     process.exit();

//   }catch(err){
//     console.error("❌ Error:", err);
//     process.exit(1);
//   }
// };

const migrate = async ()=>{
 try{

  const LIMIT = 5000;
  let lastId = null;

  console.log("🔌 Connecting DB...");
  await newsletterDB.authenticate();
  await promptDB.authenticate();

  console.log("🧹 Clearing prompt users...");
  await promptDB.query(`TRUNCATE TABLE users RESTART IDENTITY CASCADE`);

  console.log("🚀 Migration started");

  while(true){

    /* FETCH SOURCE (STRING CURSOR SAFE) */
    const users = await newsletterDB.query(
      `
      SELECT *
      FROM users
      ${lastId ? `WHERE "_id" > :lastId` : ``}
      ORDER BY "_id"
      LIMIT :limit
      `,
      {
        replacements:{ lastId, limit:LIMIT },
        type:Sequelize.QueryTypes.SELECT
      }
    );

    if(!users.length) break;

    /* FORMAT DATA */
    const formatted = users.map(u=>{
      const row = { ...u };

      delete row._id; // remove source PK

      return{
        ...row,
        role_id:3,
        createdAt:new Date(),
        updatedAt:new Date()
      };
    });

    /* INSERT (duplicate safe) */
    await promptDB.getQueryInterface().bulkInsert("users",formatted,{
      ignoreDuplicates:true
    });

    lastId = users[users.length-1]._id;

    console.log("✅ Migrated till:",lastId);
  }

  console.log("🎉 Migration completed");
  process.exit();

 }catch(e){
  console.error("❌ Error:",e);
  process.exit(1);
 }
};

migrate();