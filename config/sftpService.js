




const Client = require('ssh2-sftp-client');
const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const csv = require('csv-parser');
const { Op } = require('sequelize');
const sequelize = require('../config/db');
const models = require('../models');
const PostgresUser = models.User || models;
require('dotenv').config();

const sftp = new Client();

class SFTPService {
  constructor() {
    this.config = {
      host: process.env.SFTP_HOST,
      port: parseInt(process.env.SFTP_PORT, 10) || 22,
      username: process.env.SFTP_USER,
      password: process.env.SFTP_PASS,
    };

    this.remoteDir = process.env.SFTP_REMOTE_DIR || '/sftp/tatasftp/upload';
    this.localDir = path.join(__dirname, '../downloads');
    this.processedDir = path.join(__dirname, '../processed');
    
    this.batchSize = parseInt(process.env.BATCH_SIZE, 10) || 5000;
    this.batchDelayMs = parseInt(process.env.BATCH_DELAY_MS, 10) || 1000;
    
    this.maxRetries = 3;
    this.retryDelay = 5000;
    
    this.deleteAfterProcess = (process.env.DEFAULT_PASSWORD || 'false').toLowerCase() === 'true';

    [this.localDir, this.processedDir].forEach(dir => {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    });

    console.log('🔧 SFTP Service initialized with config:', {
      host: this.config.host,
      remoteDir: this.remoteDir,
      localDir: this.localDir,
      batchSize: this.batchSize
    });
  }

  /**
   * Main method to fetch .enc files from SFTP, decrypt and process
   */
  async fetchAndProcessEncryptedFiles() {
    let totalSuccessCount = 0;
    let totalErrorCount = 0;
    const allErrors = [];
    const processedFiles = [];

    console.log('🔄 Starting encrypted file processing...');

    try {
      console.log('🔗 Connecting to SFTP server...');
      await this.connectWithRetry();
      console.log('✅ Connected to SFTP server');

      const encFiles = await this.findEncryptedFiles();
      
      if (encFiles.length === 0) {
        console.log('📭 No .enc files found in SFTP directories');
        await this.disconnectSFTP();
        return {
          success: true,
          totalUsers: 0,
          successCount: 0,
          errorCount: 0,
          processedFiles: [],
          errors: [],
          message: 'No .enc files found to process'
        };
      }

      console.log(`📁 Found ${encFiles.length} .enc files to process:`, 
        encFiles.map(f => f.name).join(', '));

      const downloadedFiles = await this.downloadEncryptedFiles(encFiles);
      
      await this.disconnectSFTP();
      console.log('🔌 Disconnected from SFTP after file download');

      for (const fileInfo of downloadedFiles) {
        console.log(`\n🔓 Processing encrypted file: ${fileInfo.name}`);
        
        const result = await this.processEncryptedFile(fileInfo);
        totalSuccessCount += result.successCount || 0;
        totalErrorCount += result.errorCount || 0;
        allErrors.push(...(result.errors || []));
        processedFiles.push(result.fileInfo || fileInfo);

        this.cleanupLocalFiles(fileInfo);
      }

      console.log('\n🎉 Encrypted File Processing Completed:');
      console.log(`   ✅ Successfully processed: ${totalSuccessCount.toLocaleString()} users`);
      console.log(`   ❌ Errors: ${totalErrorCount.toLocaleString()} users`);
      console.log(`   📁 Files processed: ${processedFiles.length}`);

      return {
        success: true,
        totalUsers: totalSuccessCount + totalErrorCount,
        successCount: totalSuccessCount,
        errorCount: totalErrorCount,
        processedFiles,
        errors: allErrors.slice(0, 50),
        message: `Processed ${processedFiles.length} encrypted files with ${totalSuccessCount} successful users`
      };

    } catch (error) {
      console.error('❌ Encrypted file processing failed:', error.message);
      await this.disconnectSFTP().catch(() => {});
      return {
        success: false,
        error: error.message,
        processedFiles: [],
        errors: [error.message],
        message: 'Encrypted file processing failed'
      };
    }
  }

  /**
   * Find all .enc files in SFTP directories
   */
  async findEncryptedFiles() {
    const encFiles = [];
    
    const directories = [
      { path: `${this.remoteDir}/Agent`, type: 'Agent' },
      { path: `${this.remoteDir}/agent`, type: 'Agent' },
      { path: `${this.remoteDir}/Employee`, type: 'Employee' },
      { path: `${this.remoteDir}/employee`, type: 'Employee' }
    ];

    for (const dir of directories) {
      try {
        const files = await sftp.list(dir.path);
        const encFilesInDir = files.filter(file => 
          file.type === '-' && file.name.toLowerCase().endsWith('.enc')
        );
        
        encFilesInDir.forEach(file => {
          encFiles.push({
            ...file,
            remotePath: `${dir.path}/${file.name}`,
            folder: dir.type,
            originalName: file.name.replace(/\.enc$/, '')
          });
        });
        
        if (encFilesInDir.length > 0) {
          console.log(`📂 Found ${encFilesInDir.length} .enc files in ${dir.path}`);
        }
      } catch (error) {
        console.warn(`⚠️ Could not list directory ${dir.path}:`, error.message);
      }
    }

    return encFiles;
  }

  /**
   * Download encrypted files
   */
  async downloadEncryptedFiles(files) {
    const downloadedFiles = [];
    const concurrentDownloads = 2;

    console.log(`📥 Downloading ${files.length} encrypted files...`);

    for (let i = 0; i < files.length; i += concurrentDownloads) {
      const batch = files.slice(i, i + concurrentDownloads);
      const downloadPromises = batch.map(file => this.downloadSingleFile(file));
      
      const results = await Promise.allSettled(downloadPromises);
      
      results.forEach((result, index) => {
        if (result.status === 'fulfilled' && result.value) {
          downloadedFiles.push(result.value);
          console.log(`✅ Downloaded: ${batch[index].name}`);
        } else {
          console.error(`❌ Failed to download ${batch[index].name}:`, result.reason);
        }
      });

      console.log(`📥 Download progress: ${downloadedFiles.length}/${files.length} files`);
    }

    return downloadedFiles;
  }

  /**
   * Download single encrypted file
   */
  async downloadSingleFile(file) {
    const localFilePath = path.join(this.localDir, file.name);
    
    try {
      await sftp.fastGet(file.remotePath, localFilePath);
      
      return {
        ...file,
        localPath: localFilePath,
        decryptedPath: null,
        processed: false
      };
    } catch (error) {
      throw new Error(`Failed to download ${file.name}: ${error.message}`);
    }
  }

  /**
   * Process encrypted file: decrypt and parse data
   */
  async processEncryptedFile(fileInfo) {
    try {
      console.log(`🔓 Decrypting file: ${fileInfo.name}`);
      
      const decryptedFilePath = await this.decryptFile(fileInfo.localPath);
      fileInfo.decryptedPath = decryptedFilePath;
      fileInfo.originalFilePath = decryptedFilePath.replace(/\.enc$/, '');
      
      console.log(`✅ Decrypted: ${fileInfo.name} → ${path.basename(decryptedFilePath)}`);

      const data = await this.parseFile(decryptedFilePath);

      if (data.length === 0) {
        console.log(`⚠️ No data found in decrypted file: ${fileInfo.name}`);
        return {
          successCount: 0,
          errorCount: 0,
          errors: [{ file: fileInfo.name, error: 'No data found after decryption' }],
          fileInfo: { ...fileInfo, recordCount: 0 }
        };
      }

      console.log(`📊 Found ${data.length} records in decrypted file`);

      const processResult = await this.processDataInBatches(data, `${fileInfo.folder}_${fileInfo.originalName}`);

      if (processResult.successCount > 0) {
        await this.archiveRemoteFile(fileInfo.remotePath, fileInfo.name);
      }

      return {
        ...processResult,
        fileInfo: {
          ...fileInfo,
          recordCount: data.length,
          successCount: processResult.successCount,
          errorCount: processResult.errorCount,
          decryptedFile: path.basename(decryptedFilePath)
        }
      };

    } catch (error) {
      console.error(`❌ Failed to process encrypted file ${fileInfo.name}:`, error.message);
      return {
        successCount: 0,
        errorCount: 0,
        errors: [{ file: fileInfo.name, error: error.message }],
        fileInfo: {
          ...fileInfo,
          error: error.message
        }
      };
    }
  }

  /**
   * Decrypt .enc file using OpenSSL compatible decryption
   */
  async decryptFile(encryptedFilePath) {
    const password = process.env.DEFAULT_PASSWORD;
    if (!password) {
      throw new Error('SFTP_FILE_PASSWORD environment variable is required for decryption');
    }

    const decryptedFilePath = encryptedFilePath.replace(/\.enc$/, '');
    
    console.log(`🔐 Decrypting with password: ${password.substring(0, 3)}...`);

    try {
      const input = fs.readFileSync(encryptedFilePath);
      
      if (input.slice(0, 8).toString() !== 'Salted__') {
        throw new Error('Invalid encrypted file format: missing OpenSSL header');
      }

      const salt = input.slice(8, 16);
      const encryptedData = input.slice(16);

      const keyiv = crypto.pbkdf2Sync(password, salt, 100000, 48, 'sha256');
      const key = keyiv.slice(0, 32);
      const iv = keyiv.slice(32, 48);

      const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
      decipher.setAutoPadding(true);
      
      let decrypted = decipher.update(encryptedData);
      decrypted = Buffer.concat([decrypted, decipher.final()]);

      fs.writeFileSync(decryptedFilePath, decrypted);
      
      console.log(`✅ Successfully decrypted to: ${path.basename(decryptedFilePath)}`);
      return decryptedFilePath;

    } catch (error) {
      throw new Error(`Decryption failed: ${error.message}`);
    }
  }

  /**
   * Parse decrypted file (CSV or Excel)
   */
  parseFile(filePath) {
    return new Promise((resolve, reject) => {
      const data = [];
      const fileExt = path.extname(filePath).toLowerCase();

      try {
        if (fileExt === '.xlsx' || fileExt === '.xls') {
          console.log(`📊 Parsing Excel file: ${path.basename(filePath)}`);
          const workbook = XLSX.readFile(filePath);
          const sheetName = workbook.SheetNames[0];
          const jsonData = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: '' });
          const cleaned = jsonData.map(row => this._cleanRow(row));
          resolve(cleaned);

        } else if (fileExt === '.csv') {
          console.log(`📊 Parsing CSV file: ${path.basename(filePath)}`);
          const fileContent = fs.readFileSync(filePath, 'utf8');
          const firstLine = fileContent.split('\n')[0];
          const isPipeDelimited = firstLine.includes('|') && !firstLine.includes(',');
          const separator = isPipeDelimited ? '|' : ',';
          
          console.log(`📄 Detected CSV separator: "${separator}"`);
          
          fs.createReadStream(filePath)
            .pipe(csv({ separator, skipEmptyLines: true }))
            .on('data', (row) => data.push(this._cleanRow(row)))
            .on('end', () => {
              console.log(`📊 Parsed ${data.length} records from CSV`);
              resolve(data);
            })
            .on('error', (err) => reject(err));
        } else {
          reject(new Error(`Unsupported decrypted file format: ${fileExt}`));
        }
      } catch (err) {
        reject(new Error(`File parsing failed: ${err.message}`));
      }
    });
  }

  /**
   * Clean row data
   */
  _cleanRow(row) {
    const cleaned = {};
    Object.keys(row).forEach(key => {
      let v = row[key];
      if (v === undefined || v === null) v = '';
      v = String(v).trim();
      cleaned[key] = v;
    });
    return cleaned;
  }

  /**
   * Process data in batches
   */
  async processDataInBatches(data, source) {
    let successCount = 0;
    let errorCount = 0;
    const errors = [];
    let batchNumber = 1;

    console.log(`📊 Processing ${data.length} records in batches of ${this.batchSize}...`);

    for (let i = 0; i < data.length; i += this.batchSize) {
      const batch = data.slice(i, i + this.batchSize);
      
      try {
        const batchResult = await this.processBatch(batch, batchNumber, source);
        successCount += batchResult.successCount;
        errorCount += batchResult.errorCount;
        errors.push(...batchResult.errors);
        
        console.log(`📦 Batch ${batchNumber}: ${batchResult.successCount} ✅, ${batchResult.errorCount} ❌`);

      } catch (err) {
        console.error(`Batch ${batchNumber} failed:`, err.message);
        errorCount += batch.length;
        errors.push({ source, batch: batchNumber, error: err.message });
      }

      const processed = Math.min(i + this.batchSize, data.length);
      const progress = ((processed / data.length) * 100).toFixed(1);
      console.log(`   📊 Progress: ${processed}/${data.length} (${progress}%)`);

      batchNumber++;
      
      if (this.batchDelayMs > 0) {
        await new Promise(r => setTimeout(r, this.batchDelayMs));
      }
    }

    return { successCount, errorCount, errors };
  }

  /**
   * Process batch of records
   */
  async processBatch(users, batchNumber, source) {
    const transaction = await sequelize.transaction();
    let batchSuccessCount = 0;
    let batchErrorCount = 0;
    const batchErrors = [];

    try {
      const agentCodes = [];
      const loginIds = [];
      const applicationNos = [];

      users.forEach(user => {
        const agentCode = (user.AGENTCODE || user.agentcode || '').toString().trim();
        const loginId = (user.LOGINID || user.login_id || '').toString().trim();
        const applicationNo = (user.APPLICATION_NO || user.application_no || '').toString().trim();

        if (agentCode) agentCodes.push(agentCode);
        if (loginId) loginIds.push(loginId);
        if (applicationNo) applicationNos.push(applicationNo);
      });

      const whereClauses = [];
      
      if (agentCodes.length > 0) {
        whereClauses.push({ AGENTCODE: { [Op.in]: agentCodes } });
      }
      if (loginIds.length > 0) {
        whereClauses.push({ LOGINID: { [Op.in]: loginIds } });
      }
      if (applicationNos.length > 0) {
        whereClauses.push({ APPLICATION_NO: { [Op.in]: applicationNos } });
      }

      let existingUsers = [];
      if (whereClauses.length > 0) {
        existingUsers = await PostgresUser.findAll({ 
          where: { [Op.or]: whereClauses }, 
          transaction,
          attributes: ['_id', 'AGENTCODE', 'LOGINID', 'APPLICATION_NO', 'name']
        });
      }

      const existingByAgent = new Map();
      const existingByLogin = new Map();
      const existingByApplication = new Map();
      
      existingUsers.forEach(user => {
        const agentCode = (user.AGENTCODE || '').toString().trim();
        const loginId = (user.LOGINID || '').toString().trim();
        const applicationNo = (user.APPLICATION_NO || '').toString().trim();

        if (agentCode) existingByAgent.set(agentCode, user);
        if (loginId) existingByLogin.set(loginId, user);
        if (applicationNo) existingByApplication.set(applicationNo, user);
      });

      const toCreate = [];
      const toUpdate = [];
      const processedUserKeys = new Set();

      for (const [index, raw] of users.entries()) {
        try {
          const record = this.convertToPostgresFormat(raw, source);

          const agentKey = (record.AGENTCODE || '').trim();
          const loginKey = (record.LOGINID || '').trim();
          const applicationKey = (record.APPLICATION_NO || '').trim();

          const recordKey = `${agentKey}|${loginKey}|${applicationKey}`;
          
          if (processedUserKeys.has(recordKey)) {
            console.log(`⚠️ Skipping duplicate in same batch: ${recordKey}`);
            continue;
          }
          processedUserKeys.add(recordKey);

          let existingUser = null;
          const foundUsers = new Set();

          if (agentKey && existingByAgent.has(agentKey)) {
            foundUsers.add(existingByAgent.get(agentKey)._id);
          }
          if (loginKey && existingByLogin.has(loginKey)) {
            foundUsers.add(existingByLogin.get(loginKey)._id);
          }
          if (applicationKey && existingByApplication.has(applicationKey)) {
            foundUsers.add(existingByApplication.get(applicationKey)._id);
          }

          if (foundUsers.size > 1) {
            console.warn(`⚠️ Multiple users found for record: ${recordKey}`);
          }

          if (agentKey && existingByAgent.has(agentKey)) {
            existingUser = existingByAgent.get(agentKey);
          } else if (loginKey && existingByLogin.has(loginKey)) {
            existingUser = existingByLogin.get(loginKey);
          } else if (applicationKey && existingByApplication.has(applicationKey)) {
            existingUser = existingByApplication.get(applicationKey);
          }

          if (existingUser) {
            toUpdate.push({ 
              _id: existingUser._id,
              values: record 
            });
          } else {
            toCreate.push(record);
          }
        } catch (err) {
          batchErrorCount++;
          batchErrors.push({ 
            batch: batchNumber, 
            index, 
            error: err.message,
            record: JSON.stringify(raw).substring(0, 200)
          });
        }
      }

      console.log(`📊 Batch ${batchNumber}: ${toCreate.length} to create, ${toUpdate.length} to update`);

      for (const u of toUpdate) {
        const { _id, values } = u;
        
        delete values._id;
        delete values.id;
        delete values.createdAt;
        
        try {
          const [affectedCount] = await PostgresUser.update(values, { 
            where: { _id }, 
            transaction 
          });
          
          if (affectedCount > 0) {
            batchSuccessCount++;
          } else {
            batchErrorCount++;
            batchErrors.push({
              batch: batchNumber,
              error: `Update failed for user _id: ${_id}`,
              values: JSON.stringify(values).substring(0, 200)
            });
          }
        } catch (updateErr) {
          batchErrorCount++;
          batchErrors.push({
            batch: batchNumber,
            error: `Update error: ${updateErr.message}`,
            userId: _id
          });
        }
      }

      if (toCreate.length > 0) {
        try {
          const createdUsers = await PostgresUser.bulkCreate(toCreate, { 
            transaction, 
            returning: false,
            validate: true,
            ignoreDuplicates: true
          });
          batchSuccessCount += toCreate.length;
          console.log(`✅ Created ${toCreate.length} new users in batch ${batchNumber}`);
        } catch (createErr) {
          console.error(`❌ Bulk create error in batch ${batchNumber}:`, createErr.message);
          batchErrorCount += toCreate.length;
          batchErrors.push({
            batch: batchNumber,
            error: `Bulk create failed: ${createErr.message}`,
            recordCount: toCreate.length
          });
        }
      }

      await transaction.commit();
      return { successCount: batchSuccessCount, errorCount: batchErrorCount, errors: batchErrors };

    } catch (err) {
      await transaction.rollback();
      console.error(`❌ Transaction failed for batch ${batchNumber}:`, err.message);
      throw err;
    }
  }

  /**
   * Convert CSV data to PostgreSQL format - UPDATED WITH DEFAULT 'A' FOR USERINACTIVE
   */
  convertToPostgresFormat(csvData = {}, source) {
    const get = (keys) => {
      for (const k of keys) {
        if (csvData[k] !== undefined && csvData[k] !== null && String(csvData[k]).trim() !== '') {
          return String(csvData[k]).trim();
        }
      }
      return '';
    };

    const name = get(['NAME', 'name']);
    const agentCode = get(['AGENTCODE', 'agentcode']);
    const loginId = get(['LOGINID', 'login_id', 'LOGIN_ID']);
    const applicationNo = get(['APPLICATION_NO', 'application_no']);
    const employeeId = get(['EMPLID', 'EMPLOYEEID', 'employee_id']);

    // UPDATED: Proper ACTIVESTATUS to USERINACTIVE mapping with default 'A'
    const { userInactive, activeStatus } = this.mapStatusFields(csvData);

    const record = {
      name: name || '',
      NAME: name || '',
      email: '',
      EMAIL: '',
      login_id: loginId || null,
      LOGINID: loginId || '',
      role_id: null,
      status: activeStatus,
      password: null,
      source: source,

      // Primary duplicate detection fields
      AGENTCODE: agentCode,
      APPLICATION_NO: applicationNo,

      // Status fields - CORRECTED MAPPING WITH DEFAULT 'A'
      USERINACTIVE: userInactive, // Will be 'A' by default when not in Excel
      ACTIVESTATUS: activeStatus,

      // Other fields
      DOB: this.parseDate(get(['DOB'])),
      GENDER: this.mapGender(get(['GENDER'])),
      STATE: get(['STATE']),
      CITY: get(['CITY']),
      SUPERVISORID: get(['SUPERVISORID']),
      MOBILENO: get(['MOBILENO']),
      AGENTBRANCHCODE: get(['AGENTBRANCHCODE']),
      AGENTBRANCHNAME: get(['AGENTBRANCHNAME']),
      DESIGNATION: get(['DESIGNATION']),
      PARTNER_BA_CD: get(['PARTNER_BA_CD']),
      LEADER_CODE: get(['LEADER_CODE']),
      DESIGNATION_CODE: get(['DESIGNATION_CODE']),
      SUPERVISOR_EMP_CD: get(['SUPERVISOR_EMP_CD']),
      ZONENAME: get(['ZONENAME']),
      FIRM_CODE: get(['FIRM_CODE']),
      FIRM_NAME: get(['FIRM_NAME']),
      FIRM_DESIGNATION_CODE: get(['FIRM_DESIGNATION_CODE']),
      FIRM_DESIGNATION: get(['FIRM_DESIGNATION']),
      AGENT_NSTATUS: get(['AGENT_NSTATUS']),
      STAFF_CD: get(['STAFF_CD']),
      AGENT_CD: agentCode,
      EMPLID: employeeId,
      DATEOFJOIN: this.parseDate(get(['DATEOFJOIN'])),
      DEPARTMENT: get(['DEPARTMENT']),
      BIRTHDATE: this.parseDate(get(['BIRTHDATE', 'DOB'])),
      SEX: this.mapGender(get(['GENDER', 'SEX'])),
      BRANCH: get(['BRANCH', 'AGENTBRANCHNAME']),
      JOBFUNCTION: get(['JOBFUNCTION', 'DESIGNATION']),
      SUPERVISOR_ID: get(['SUPERVISORID', 'SUPERVISOR_ID']),
      GRADE: get(['GRADE']),
      OFFICIALMAIL: get(['OFFICIALMAIL', 'EMAIL', 'email']),
      QUALIFICATION: get(['QUALIFICATION']),
    };

    return this.cleanPostgresRecord(record);
  }

  /**
   * UPDATED METHOD: Map status fields with default 'A' for USERINACTIVE when not in Excel
   */
  mapStatusFields(csvData) {
    const get = (keys) => {
      for (const k of keys) {
        if (csvData[k] !== undefined && csvData[k] !== null && String(csvData[k]).trim() !== '') {
          return String(csvData[k]).trim();
        }
      }
      return '';
    };

    const userInactiveRaw = get(['USERINACTIVE', 'userinactive']);
    const activeStatusRaw = get(['ACTIVESTATUS', 'activestatus', 'ACTIVE_STATUS']);
    
    let userInactive = 'A'; // DEFAULT: Always 'A' unless specified in Excel
    let activeStatus = 'active';

    // Priority: USERINACTIVE field takes precedence
    if (userInactiveRaw) {
      userInactive = userInactiveRaw;
      activeStatus = userInactiveRaw === 'A' ? 'active' : 'inactive';
    } 
    // Fallback: Use ACTIVESTATUS if available
    else if (activeStatusRaw) {
      const activeStatusLower = activeStatusRaw.toLowerCase();
      
      if (activeStatusLower === 'active' || activeStatusLower === 'a' || activeStatusLower === '1') {
        userInactive = 'A';
        activeStatus = 'active';
      } else if (activeStatusLower === 'inactive' || activeStatusLower === 'i' || activeStatusLower === '0') {
        userInactive = 'I';
        activeStatus = 'inactive';
      }
      // For unknown ACTIVESTATUS values, keep default 'A'
    }
    // If neither field has value, keep default 'A'

    console.log(`📊 Status mapping: USERINACTIVE=${userInactive}, status=${activeStatus}`);

    return { userInactive, activeStatus };
  }

  parseDate(dateString) {
    if (!dateString) return '';
    try {
      const date = new Date(dateString);
      return isNaN(date.getTime()) ? dateString : date.toISOString().split('T')[0];
    } catch {
      return dateString;
    }
  }

  mapGender(genderCode) {
    const code = String(genderCode).trim();
    switch(code) {
      case '1': return 'Male';
      case '2': return 'Female';
      case 'M': return 'Male';
      case 'F': return 'Female';
      default: return genderCode;
    }
  }

  cleanPostgresRecord(record) {
    const cleaned = { ...record };
    const stringFields = ['name', 'email', 'login_id', 'LOGINID', 'DESIGNATION', 'AGENTBRANCHNAME', 'FIRM_NAME', 'APPLICATION_NO'];
    stringFields.forEach(field => {
      if (cleaned[field] && cleaned[field].length > 255) {
        cleaned[field] = cleaned[field].substring(0, 255);
      }
    });
    return cleaned;
  }

  /**
   * Archive or delete remote file
   */
  async archiveRemoteFile(remotePath, fileName) {
    try {
      await this.connectWithRetry();
      
      if (this.deleteAfterProcess) {
        await sftp.delete(remotePath);
        console.log(`🗑️ Deleted remote file: ${fileName}`);
      } else {
        const archiveDir = process.env.SFTP_ARCHIVE_PATH || `${this.remoteDir}/archive`;
        try { await sftp.list(archiveDir); } catch { await sftp.mkdir(archiveDir, true); }
        
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const archivedPath = `${archiveDir}/${fileName}.processed-${timestamp}`;
        
        await sftp.rename(remotePath, archivedPath);
        console.log(`📦 Archived: ${fileName} → ${path.basename(archivedPath)}`);
      }
      
      await this.disconnectSFTP();
    } catch (error) {
      console.warn(`⚠️ Could not archive/delete remote file ${fileName}:`, error.message);
      await this.disconnectSFTP().catch(() => {});
    }
  }

  /**
   * Clean up local files
   */
  cleanupLocalFiles(fileInfo) {
    try {
      if (fileInfo.localPath && fs.existsSync(fileInfo.localPath)) {
        fs.unlinkSync(fileInfo.localPath);
      }
      if (fileInfo.decryptedPath && fs.existsSync(fileInfo.decryptedPath)) {
        fs.unlinkSync(fileInfo.decryptedPath);
      }
    } catch (error) {
      console.warn('⚠️ Could not clean up local files:', error.message);
    }
  }

  /**
   * Connect with retry logic
   */
  async connectWithRetry() {
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        await sftp.connect(this.config);
        return;
      } catch (error) {
        console.warn(`⚠️ SFTP connection attempt ${attempt} failed:`, error.message);
        if (attempt === this.maxRetries) {
          throw new Error(`Failed to connect to SFTP after ${this.maxRetries} attempts: ${error.message}`);
        }
        await new Promise(resolve => setTimeout(resolve, this.retryDelay));
      }
    }
  }

  async disconnectSFTP() {
    try { 
      if (sftp && sftp.client && sftp.client.writable) {
        await sftp.end(); 
      }
    } catch (error) { 
      console.warn('⚠️ Error closing SFTP connection:', error.message); 
    }
  }

  /**
   * Main trigger method
   */
  async triggerSFTPProcessing() { 
    return await this.fetchAndProcessEncryptedFiles(); 
  }
}

module.exports = new SFTPService();
