


// const { Sequelize } = require('sequelize');
// require('dotenv').config();

// const sequelize = new Sequelize(
//   process.env.DB_NAME,
//   process.env.DB_USER,
//   process.env.DB_PASSWORD,
//   {
//     host: process.env.DB_HOST,
//     port: process.env.DB_PORT || 5432,
//     dialect: 'postgres',
//     logging: false, // Set to true for SQL logs
//     dialectOptions: {
//     //   ssl: {
//     //     require: true,                // Required for AWS RDS
//     //     rejectUnauthorized: false,    // OK for testing; use CA in prod
//     //   },
//     ssl:false
//     },

//     pool: {
//       max: 20,
//       min: 0,
//       acquire: 900000, // 15 min
//       idle: 10000,     // 10 sec
//     },
//   }
// );

// module.exports = sequelize;


const { Sequelize } = require('sequelize');
require('dotenv').config();



const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASSWORD,
  {
    host: process.env.DB_HOST,
    port: process.env.DB_PORT || 5432,
    dialect: 'postgres',

    // ✅ SQL logs
    // logging: (msg) => console.log("📦 SQL:", msg),

    dialectOptions: {
      ssl: false,
    },

    pool: {
      max: 20,
      min: 0,
      acquire: 900000,
      idle: 10000,
    },
  }
);

// ✅ Test connection
(async () => {
  try {
    console.log("🔄 Authenticating DB...");
    await sequelize.authenticate();
    console.log("✅ Database connected successfully");
  } catch (error) {
    console.error("❌ Database connection failed");
    console.error(error);
  }
})();

module.exports = sequelize;
