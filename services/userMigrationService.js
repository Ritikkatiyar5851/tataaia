// services/userMigrationService.js
const mongoose = require('mongoose');
const { User: PostgresUser } = require("../models");
const sequelize = require("../config/db");
require('dotenv').config();
// MongoDB connection and model
const mongoUserSchema = new mongoose.Schema({}, { strict: false, timestamps: true });
const MongoUser = mongoose.model('User', mongoUserSchema);

class UserMigrationService {
  constructor() {
    this.isRunning = false;
    this.lastRun = null;
    this.batchSize = 1000;
  }

  async migrateUsers() {
    if (this.isRunning) {
      console.log('User migration is already running. Skipping...');
      return { success: false, error: 'Migration already in progress' };
    }

    this.isRunning = true;
    const startTime = Date.now();

    let mongoClient = null;
    let postgresConnection = null;

    try {
      console.log(`[${new Date().toISOString()}] Starting MongoDB to PostgreSQL migration...`);
      
      // Connect to both databases
      await this.connectToMongoDB();
      postgresConnection = await sequelize.authenticate();
      console.log('✅ Connected to both MongoDB and PostgreSQL');

      // Get total count from MongoDB
      const totalUsers = await MongoUser.countDocuments();
      console.log(`📊 Total users in MongoDB: ${totalUsers.toLocaleString()}`);

      if (totalUsers === 0) {
        console.log('⚠️ No users found in MongoDB');
        return {
          success: true,
          total: 0,
          successCount: 0,
          errorCount: 0,
          duration: (Date.now() - startTime) / 1000,
          lastRun: new Date().toISOString(),
          message: 'No users found to migrate'
        };
      }

      // Process users in batches
      const result = await this.processAllUsers(totalUsers);
      
      const endTime = Date.now();
      const duration = (endTime - startTime) / 1000;
      this.lastRun = new Date().toISOString();

      console.log(`✅ [${new Date().toISOString()}] Migration completed in ${(duration / 60).toFixed(2)} minutes`);
      console.log(`📊 Final Results:`);
      console.log(`   ✅ Successfully migrated: ${result.successCount.toLocaleString()} users`);
      console.log(`   ❌ Errors: ${result.errorCount.toLocaleString()} users`);
      console.log(`   ⏱️  Duration: ${(duration / 60).toFixed(2)} minutes`);
      console.log(`   🚀 Average: ${(result.successCount / duration).toFixed(2)} users/second`);

      return {
        success: true,
        total: totalUsers,
        successCount: result.successCount,
        errorCount: result.errorCount,
        duration,
        lastRun: this.lastRun,
        errors: result.errors.slice(0, 10),
        performance: {
          usersPerSecond: (result.successCount / duration).toFixed(2),
          totalMinutes: (duration / 60).toFixed(2)
        },
        message: `Migrated ${result.successCount.toLocaleString()} users successfully with ${result.errorCount.toLocaleString()} errors`
      };

    } catch (error) {
      console.error(`❌ [${new Date().toISOString()}] Migration failed:`, error.message);
      
      const endTime = Date.now();
      const duration = (endTime - startTime) / 1000;
      
      return {
        success: false,
        error: error.message,
        duration: duration,
        lastRun: this.lastRun
      };
    } finally {
      this.isRunning = false;
      
      // Close connections
      try {
        if (mongoose.connection.readyState === 1) {
          await mongoose.connection.close();
          console.log('MongoDB connection closed.');
        }
      } catch (mongoError) {
        console.error('Error closing MongoDB connection:', mongoError.message);
      }
      
      try {
        await sequelize.close();
        console.log('PostgreSQL connection closed.');
      } catch (pgError) {
        console.error('Error closing PostgreSQL connection:', pgError.message);
      }
    }
  }

  async connectToMongoDB() {
    const mongoUri = process.env.MONGODB_URI 
    
    try {
      await mongoose.connect(mongoUri, {
        useNewUrlParser: true,
        useUnifiedTopology: true,
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 30000,
        socketTimeoutMS: 45000,
      });
      console.log('✅ Connected to MongoDB successfully');
    } catch (error) {
      console.error('❌ MongoDB connection error:', error.message);
      throw error;
    }
  }

  async processAllUsers(totalUsers) {
    let successCount = 0;
    let errorCount = 0;
    const allErrors = [];
    let skip = 0;
    let batchNumber = 1;

    console.log(`🔄 Processing ${totalUsers.toLocaleString()} users in batches of ${this.batchSize}...`);

    while (skip < totalUsers) {
      try {
        process.stdout.write(`📦 Batch ${batchNumber}: Fetching users ${skip + 1}-${Math.min(skip + this.batchSize, totalUsers)}... `);
        
        // Fetch batch from MongoDB
        const mongoUsers = await MongoUser.find({})
          .skip(skip)
          .limit(this.batchSize)
          .lean(); // Use lean for better performance

        if (mongoUsers.length === 0) {
          console.log('No more users found.');
          break;
        }

        console.log(`Fetched ${mongoUsers.length} users, processing...`);

        // Process batch
        const batchResult = await this.processBatch(mongoUsers, batchNumber);
        successCount += batchResult.successCount;
        errorCount += batchResult.errorCount;
        allErrors.push(...batchResult.errors);

        console.log(`✅ ${batchResult.successCount} migrated, ${batchResult.errorCount} failed`);

        // Progress update
        const processed = skip + mongoUsers.length;
        const progress = ((processed / totalUsers) * 100).toFixed(1);
        console.log(`   📊 Progress: ${processed.toLocaleString()}/${totalUsers.toLocaleString()} (${progress}%) - ${successCount.toLocaleString()} ✅, ${errorCount.toLocaleString()} ❌`);

        skip += this.batchSize;
        batchNumber++;

        // Memory management
        if (batchNumber % 10 === 0) {
          this.forceGarbageCollection();
        }

        // Small delay between batches
        await new Promise(resolve => setTimeout(resolve, 100));

      } catch (batchError) {
        console.log(`\n❌ Batch ${batchNumber} failed:`, batchError.message);
        errorCount += this.batchSize;
        allErrors.push({
          batch: batchNumber,
          error: batchError.message
        });
        
        // Continue with next batch
        skip += this.batchSize;
        batchNumber++;
        continue;
      }
    }

    console.log('\n🎉 MongoDB to PostgreSQL migration completed!');
    return { successCount, errorCount, errors: allErrors };
  }

  async processBatch(mongoUsers, batchNumber) {
    let batchSuccessCount = 0;
    let batchErrorCount = 0;
    const batchErrors = [];
    
    const transaction = await sequelize.transaction();
    
    try {
      for (const [index, mongoUser] of mongoUsers.entries()) {
        try {
          // Convert MongoDB document to PostgreSQL format
          const postgresUser = this.convertToPostgresFormat(mongoUser, batchNumber, index);
          
          // Check for duplicates before insertion
          const isDuplicate = await this.checkForDuplicates(postgresUser);
          if (isDuplicate) {
            console.log(`⚠️ Duplicate found for login_id: ${postgresUser.login_id}, skipping...`);
            batchErrorCount++;
            continue;
          }
          
          // Insert into PostgreSQL
          await PostgresUser.create(postgresUser, { transaction });
          batchSuccessCount++;
          
        } catch (userError) {
          batchErrorCount++;
          batchErrors.push({
            user: mongoUser.login_id || mongoUser.LOGINID || `batch_${batchNumber}_index_${index}`,
            error: userError.message
          });
        }
      }
      
      await transaction.commit();
      
    } catch (batchError) {
      await transaction.rollback();
      throw batchError;
    }
    
    return {
      successCount: batchSuccessCount,
      errorCount: batchErrorCount,
      errors: batchErrors
    };
  }

  convertToPostgresFormat(mongoUser, batchNumber, index) {
    // Handle MongoDB _id - convert to string for PostgreSQL
    const mongoId = mongoUser._id ? mongoUser._id.toString() : null;
    
    // Create PostgreSQL user object
    const postgresUser = {
      _id: mongoId, // Use MongoDB _id as PostgreSQL _id
      name: mongoUser.name || mongoUser.NAME || '',
      email: mongoUser.email || mongoUser.EMAIL || mongoUser.OFFICIALMAIL || '',
      login_id: mongoUser.login_id || mongoUser.LOGINID || null,
      role_id: this.cleanRoleId(mongoUser.role_id),
      status: mongoUser.status || 'active',
      password: mongoUser.password || null,
      
      // Map all extra fields
      AGENTCODE: mongoUser.AGENTCODE || "",
      USERINACTIVE: mongoUser.USERINACTIVE || "",
      NAME: mongoUser.NAME || mongoUser.name || "",
      DOB: mongoUser.DOB || "",
      GENDER: mongoUser.GENDER || "",
      STATE: mongoUser.STATE || "",
      CITY: mongoUser.CITY || "",
      SUPERVISORID: mongoUser.SUPERVISORID || "",
      MOBILENO: mongoUser.MOBILENO || "",
      EMAIL: mongoUser.EMAIL || mongoUser.email || "",
      AGENTBRANCHCODE: mongoUser.AGENTBRANCHCODE || "",
      AGENTBRANCHNAME: mongoUser.AGENTBRANCHNAME || "",
      DESIGNATION: mongoUser.DESIGNATION || "",
      APPLICATION_NO: mongoUser.APPLICATION_NO || "",
      PARTNER_BA_CD: mongoUser.PARTNER_BA_CD || "",
      LEADER_CODE: mongoUser.LEADER_CODE || "",
      DESIGNATION_CODE: mongoUser.DESIGNATION_CODE || "",
      SUPERVISOR_EMP_CD: mongoUser.SUPERVISOR_EMP_CD || "",
      ZONENAME: mongoUser.ZONENAME || "",
      FIRM_CODE: mongoUser.FIRM_CODE || "",
      FIRM_NAME: mongoUser.FIRM_NAME || "",
      FIRM_DESIGNATION_CODE: mongoUser.FIRM_DESIGNATION_CODE || "",
      FIRM_DESIGNATION: mongoUser.FIRM_DESIGNATION || "",
      AGENT_NSTATUS: mongoUser.AGENT_NSTATUS || "",
      STAFF_CD: mongoUser.STAFF_CD || "",
      LOGINID: mongoUser.LOGINID || mongoUser.login_id || "",
      AGENT_CD: mongoUser.AGENT_CD || "",
      ACTIVESTATUS: mongoUser.ACTIVESTATUS || "",
      EMPLID: mongoUser.EMPLID || "",
      DATEOFJOIN: mongoUser.DATEOFJOIN || "",
      DEPARTMENT: mongoUser.DEPARTMENT || "",
      BIRTHDATE: mongoUser.BIRTHDATE || "",
      SEX: mongoUser.SEX || "",
      BRANCH: mongoUser.BRANCH || "",
      JOBFUNCTION: mongoUser.JOBFUNCTION || "",
      SUPERVISOR_ID: mongoUser.SUPERVISOR_ID || "",
      GRADE: mongoUser.GRADE || "",
      OFFICIALMAIL: mongoUser.OFFICIALMAIL || "",
      QUALIFICATION: mongoUser.QUALIFICATION || "",
    };

    // Clean and validate the record
    return this.cleanPostgresRecord(postgresUser);
  }

  cleanRoleId(roleId) {
    if (!roleId) return null;
    
    // Handle MongoDB ObjectId
    if (roleId instanceof mongoose.Types.ObjectId) {
      return roleId.toString();
    }
    
    // Handle string role_id
    if (typeof roleId === 'string') {
      return roleId.length > 60 ? roleId.substring(0, 60) : roleId;
    }
    
    return null;
  }

  cleanPostgresRecord(record) {
    const cleaned = { ...record };
    
    // Ensure string length limits
    if (cleaned.role_id && cleaned.role_id.length > 60) {
      cleaned.role_id = cleaned.role_id.substring(0, 60);
    }
    
    if (cleaned.name && cleaned.name.length > 255) {
      cleaned.name = cleaned.name.substring(0, 255);
    }
    
    if (cleaned.email && cleaned.email.length > 255) {
      cleaned.email = cleaned.email.substring(0, 255);
    }
    
    if (cleaned.login_id && cleaned.login_id.length > 255) {
      cleaned.login_id = cleaned.login_id.substring(0, 255);
    }
    
    return cleaned;
  }

  async checkForDuplicates(user) {
    try {
      // Check by login_id (unique field)
      if (user.login_id) {
        const existingByLoginId = await PostgresUser.findOne({
          where: { login_id: user.login_id }
        });
        if (existingByLoginId) return true;
      }
      
      // Check by MongoDB _id (if we're using it as primary key)
      if (user._id) {
        const existingById = await PostgresUser.findByPk(user._id);
        if (existingById) return true;
      }
      
      // Check by email + name combination as fallback
      if (user.email && user.name) {
        const existingByEmailName = await PostgresUser.findOne({
          where: { 
            email: user.email,
            name: user.name
          }
        });
        if (existingByEmailName) return true;
      }
      
      return false;
    } catch (error) {
      console.error('Error checking duplicates:', error.message);
      return false; // Continue processing on error
    }
  }

  forceGarbageCollection() {
    if (global.gc) {
      global.gc();
    }
  }

  async triggerManualMigration() {
    return await this.migrateUsers();
  }
}

module.exports = new UserMigrationService();
