/*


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

let isProcessing = false;
let shutdownRequested = false;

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
    
    this.batchSize = parseInt(process.env.BATCH_SIZE, 10) || 2000;
    this.batchDelayMs = parseInt(process.env.BATCH_DELAY_MS, 10) || 1000;
    
    this.maxRetries = 3;
    this.retryDelay = 5000;
    
    this.deleteAfterProcess = (process.env.SFTP_DELETE_AFTER_PROCESS || 'false').toLowerCase() === 'true';

    [this.localDir, this.processedDir].forEach(dir => {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    });

    console.log('SFTP Service initialized with config:', {
      host: this.config.host,
      remoteDir: this.remoteDir,
      localDir: this.localDir,
      batchSize: this.batchSize
    });
  }

  async fetchAndProcessEncryptedFiles() {
    if (shutdownRequested) {
      console.log('Shutdown in progress. Skipping new job.');
      return { success: false, message: 'Shutdown in progress' };
    }
    
    isProcessing = true;
    console.log('SFTP processing started.');

    let totalSuccessCount = 0;
    let totalErrorCount = 0;
    const allErrors = [];
    const processedFiles = [];

    try {
      console.log('Connecting to SFTP server...');
      await this.connectWithRetry();
      console.log('Connected to SFTP server');

      const encFiles = await this.findEncryptedFiles();
      
      if (encFiles.length === 0) {
        console.log('No .enc files found in SFTP directories');
        await this.disconnectSFTP();
        isProcessing = false;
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

      console.log(`Found ${encFiles.length} .enc files to process:`, 
        encFiles.map(f => f.name).join(', '));

      console.log('Downloading encrypted files...');
      const downloadedFiles = await this.downloadEncryptedFiles(encFiles);
      
      if (downloadedFiles.length === 0) {
        console.log('No files were successfully downloaded');
        await this.disconnectSFTP();
        isProcessing = false;
        return {
          success: false,
          totalUsers: 0,
          successCount: 0,
          errorCount: 0,
          processedFiles: [],
          errors: ['Failed to download any files'],
          message: 'File download failed'
        };
      }

      console.log(`Successfully downloaded ${downloadedFiles.length} files`);
      await this.disconnectSFTP();
      console.log('Disconnected from SFTP after file download');

      console.log(`Starting to process ${downloadedFiles.length} downloaded files...`);

      for (const fileInfo of downloadedFiles) {
        if (shutdownRequested) {
          console.log('Shutdown requested during file processing. Stopping...');
          break;
        }
        
        console.log(`Processing encrypted file: ${fileInfo.name}`);
        
        try {
          const result = await this.processEncryptedFile(fileInfo);
          totalSuccessCount += result.successCount || 0;
          totalErrorCount += result.errorCount || 0;
          allErrors.push(...(result.errors || []));
          
          if (result.fileInfo) {
            processedFiles.push(result.fileInfo);
          }

          console.log(`Completed processing: ${fileInfo.name} - ${result.successCount || 0} success, ${result.errorCount || 0} errors`);
          
        } catch (processError) {
          console.error(`Failed to process file ${fileInfo.name}:`, processError.message);
          totalErrorCount++;
          allErrors.push({ file: fileInfo.name, error: processError.message });
        }

        this.cleanupLocalFiles(fileInfo);
      }

      console.log('Encrypted File Processing Completed:');
      console.log(`   Successfully processed: ${totalSuccessCount.toLocaleString()} users`);
      console.log(`   Errors: ${totalErrorCount.toLocaleString()} users`);
      console.log(`   Files processed: ${processedFiles.length}`);

      if (allErrors.length > 0) {
        console.log('Errors encountered:', allErrors.slice(0, 5));
      }

      return {
        success: totalErrorCount === 0,
        totalUsers: totalSuccessCount + totalErrorCount,
        successCount: totalSuccessCount,
        errorCount: totalErrorCount,
        processedFiles,
        errors: allErrors.slice(0, 50),
        message: `Processed ${processedFiles.length} encrypted files with ${totalSuccessCount} successful users`
      };

    } catch (error) {
      console.error('SFTP processing failed completely:', error.message);
      
      await this.disconnectSFTP().catch(() => {});
      return {
        success: false,
        error: error.message,
        processedFiles: [],
        errors: [error.message],
        message: 'SFTP processing failed'
      };
    } finally {
      isProcessing = false;
      console.log('SFTP processing completed.');
    }
  }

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
          console.log(`Found ${encFilesInDir.length} .enc files in ${dir.path}`);
        }
      } catch (error) {
        console.warn(`Could not list directory ${dir.path}:`, error.message);
      }
    }

    return encFiles;
  }

  async downloadEncryptedFiles(files) {
    const downloadedFiles = [];
    const concurrentDownloads = 2;

    console.log(`Downloading ${files.length} encrypted files...`);

    for (let i = 0; i < files.length; i += concurrentDownloads) {
      if (shutdownRequested) {
        console.log('Shutdown requested during download. Stopping...');
        break;
      }

      const batch = files.slice(i, i + concurrentDownloads);
      
      try {
        for (const file of batch) {
          try {
            const downloadedFile = await this.downloadSingleFile(file);
            downloadedFiles.push(downloadedFile);
            console.log(`Downloaded: ${file.name}`);
          } catch (downloadError) {
            console.error(`Failed to download ${file.name}:`, downloadError.message);
          }
        }
      } catch (batchError) {
        console.error('Batch download error:', batchError.message);
      }

      console.log(`Download progress: ${downloadedFiles.length}/${files.length} files`);
    }

    if (downloadedFiles.length > 0) {
      console.log(`Successfully downloaded ${downloadedFiles.length} out of ${files.length} files`);
    } else {
      console.error('Failed to download any files');
    }

    return downloadedFiles;
  }

  async downloadSingleFile(file) {
    const localFilePath = path.join(this.localDir, file.name);
    
    console.log(`Starting download: ${file.name} (${file.size} bytes)`);
    
    try {
      await sftp.fastGet(file.remotePath, localFilePath);
      
      const stats = fs.statSync(localFilePath);
      console.log(`Download completed: ${file.name} - ${stats.size} bytes saved`);
      
      return {
        ...file,
        localPath: localFilePath,
        decryptedPath: null,
        processed: false
      };
    } catch (error) {
      console.error(`Download failed for ${file.name}:`, error.message);
      throw new Error(`Failed to download ${file.name}: ${error.message}`);
    }
  }

  async processEncryptedFile(fileInfo) {
    console.log(`Starting to process file: ${fileInfo.name}`);
    
    if (!fs.existsSync(fileInfo.localPath)) {
      console.error(`Local file not found: ${fileInfo.localPath}`);
      return {
        successCount: 0,
        errorCount: 0,
        errors: [{ file: fileInfo.name, error: 'Local file not found after download' }],
        fileInfo: { ...fileInfo, error: 'File missing' }
      };
    }

    try {
      console.log(`Decrypting file: ${fileInfo.name}`);
      
      const decryptedFilePath = await this.decryptFile(fileInfo.localPath);
      fileInfo.decryptedPath = decryptedFilePath;
      fileInfo.originalFilePath = decryptedFilePath.replace(/\.enc$/, '');
      
      console.log(`Decrypted: ${fileInfo.name} -> ${path.basename(decryptedFilePath)}`);

      if (!fs.existsSync(decryptedFilePath)) {
        throw new Error(`Decrypted file not created: ${decryptedFilePath}`);
      }

      const data = await this.parseFile(decryptedFilePath);

      if (data.length === 0) {
        console.log(`No data found in decrypted file: ${fileInfo.name}`);
        return {
          successCount: 0,
          errorCount: 0,
          errors: [{ file: fileInfo.name, error: 'No data found after decryption' }],
          fileInfo: { ...fileInfo, recordCount: 0 }
        };
      }

      console.log(`Found ${data.length} records in decrypted file`);

      const processResult = await this.processDataInBatches(data, `${fileInfo.folder}_${fileInfo.originalName}`);

      console.log(`File processing result: ${processResult.successCount} success, ${processResult.errorCount} errors`);

      if (processResult.successCount > 0) {
        console.log(`Archiving remote file: ${fileInfo.name}`);
        await this.archiveRemoteFile(fileInfo.remotePath, fileInfo.name);
      } else {
        console.log(`No successful records to archive remote file: ${fileInfo.name}`);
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
      console.error(`Failed to process encrypted file ${fileInfo.name}:`, error.message);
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

  async decryptFile(encryptedFilePath) {
    const password = process.env.DEFAULT_PASSWORD;
    if (!password) {
      throw new Error('SFTP_FILE_PASSWORD environment variable is required for decryption');
    }

    const decryptedFilePath = encryptedFilePath.replace(/\.enc$/, '');
    
    console.log(`Decrypting with password: ${password.substring(0, 3)}...`);

    try {
      const input = fs.readFileSync(encryptedFilePath);
      console.log(`Encrypted file size: ${input.length} bytes`);
      
      if (input.slice(0, 8).toString() !== 'Salted__') {
        throw new Error('Invalid encrypted file format: missing OpenSSL header');
      }

      const salt = input.slice(8, 16);
      const encryptedData = input.slice(16);

      console.log('Generating decryption key...');
      const keyiv = crypto.pbkdf2Sync(password, salt, 100000, 48, 'sha256');
      const key = keyiv.slice(0, 32);
      const iv = keyiv.slice(32, 48);

      const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
      decipher.setAutoPadding(true);
      
      let decrypted = decipher.update(encryptedData);
      decrypted = Buffer.concat([decrypted, decipher.final()]);

      fs.writeFileSync(decryptedFilePath, decrypted);
      
      console.log(`Successfully decrypted to: ${path.basename(decryptedFilePath)} (${decrypted.length} bytes)`);
      return decryptedFilePath;

    } catch (error) {
      console.error('Decryption error:', error.message);
      throw new Error(`Decryption failed: ${error.message}`);
    }
  }

  parseFile(filePath) {
    return new Promise((resolve, reject) => {
      const data = [];
      const fileExt = path.extname(filePath).toLowerCase();

      try {
        if (fileExt === '.xlsx' || fileExt === '.xls') {
          console.log(`Parsing Excel file: ${path.basename(filePath)}`);
          const workbook = XLSX.readFile(filePath);
          const sheetName = workbook.SheetNames[0];
          const jsonData = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: '' });
          const cleaned = jsonData.map(row => this._cleanRow(row));
          console.log(`Parsed ${cleaned.length} rows from Excel`);
          resolve(cleaned);

        } else if (fileExt === '.csv') {
          console.log(`Parsing CSV file: ${path.basename(filePath)}`);
          const fileContent = fs.readFileSync(filePath, 'utf8');
          const firstLine = fileContent.split('\n')[0];
          const isPipeDelimited = firstLine.includes('|') && !firstLine.includes(',');
          const separator = isPipeDelimited ? '|' : ',';
          
          console.log(`Detected CSV separator: "${separator}"`);
          
          fs.createReadStream(filePath)
            .pipe(csv({ separator, skipEmptyLines: true }))
            .on('data', (row) => data.push(this._cleanRow(row)))
            .on('end', () => {
              console.log(`Parsed ${data.length} records from CSV`);
              resolve(data);
            })
            .on('error', (err) => {
              console.error('CSV parsing error:', err.message);
              reject(err);
            });
        } else {
          reject(new Error(`Unsupported decrypted file format: ${fileExt}`));
        }
      } catch (err) {
        console.error('File parsing failed:', err.message);
        reject(new Error(`File parsing failed: ${err.message}`));
      }
    });
  }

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

  async processDataInBatches(data, source) {
    let successCount = 0;
    let errorCount = 0;
    const errors = [];
    let batchNumber = 1;

    console.log(`Processing ${data.length} records in batches of ${this.batchSize}...`);

    for (let i = 0; i < data.length; i += this.batchSize) {
      if (shutdownRequested) {
        console.log('Shutdown requested during batch processing. Stopping...');
        break;
      }

      const batch = data.slice(i, i + this.batchSize);
      
      try {
        const batchResult = await this.processBatch(batch, batchNumber, source);
        successCount += batchResult.successCount;
        errorCount += batchResult.errorCount;
        errors.push(...batchResult.errors);
        
        console.log(`Batch ${batchNumber}: ${batchResult.successCount} success, ${batchResult.errorCount} errors`);

      } catch (err) {
        console.error(`Batch ${batchNumber} failed:`, err.message);
        errorCount += batch.length;
        errors.push({ source, batch: batchNumber, error: err.message });
      }

      const processed = Math.min(i + this.batchSize, data.length);
      const progress = ((processed / data.length) * 100).toFixed(1);
      console.log(`   Progress: ${processed}/${data.length} (${progress}%)`);

      batchNumber++;
      
      if (this.batchDelayMs > 0) {
        await new Promise(r => setTimeout(r, this.batchDelayMs));
      }
    }

    return { successCount, errorCount, errors };
  }

  async processBatch(users, batchNumber, source) {
    console.log(`Starting batch ${batchNumber} with ${users.length} users`);
    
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
            console.log(`Skipping duplicate in same batch: ${recordKey}`);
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
            console.warn(`Multiple users found for record: ${recordKey}`);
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

      console.log(`Batch ${batchNumber}: ${toCreate.length} to create, ${toUpdate.length} to update`);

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
          await PostgresUser.bulkCreate(toCreate, { 
            transaction, 
            returning: false,
            validate: true,
            ignoreDuplicates: true
          });
          batchSuccessCount += toCreate.length;
          console.log(`Created ${toCreate.length} new users in batch ${batchNumber}`);
        } catch (createErr) {
          console.error(`Bulk create error in batch ${batchNumber}:`, createErr.message);
          batchErrorCount += toCreate.length;
          batchErrors.push({
            batch: batchNumber,
            error: `Bulk create failed: ${createErr.message}`,
            recordCount: toCreate.length
          });
        }
      }

      await transaction.commit();
      console.log(`Batch ${batchNumber} completed successfully`);
      return { successCount: batchSuccessCount, errorCount: batchErrorCount, errors: batchErrors };

    } catch (err) {
      await transaction.rollback();
      console.error(`Transaction failed for batch ${batchNumber}:`, err.message);
      throw err;
    }
  }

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

      AGENTCODE: agentCode,
      APPLICATION_NO: applicationNo,

      USERINACTIVE: userInactive,
      ACTIVESTATUS: activeStatus,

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
    
    let userInactive = 'A';
    let activeStatus = 'active';

    if (userInactiveRaw) {
      userInactive = userInactiveRaw;
      activeStatus = userInactiveRaw === 'A' ? 'active' : 'inactive';
    } 
    else if (activeStatusRaw) {
      const activeStatusLower = activeStatusRaw.toLowerCase();
      
      if (activeStatusLower === 'active' || activeStatusLower === 'a' || activeStatusLower === '1') {
        userInactive = 'A';
        activeStatus = 'active';
      } else if (activeStatusLower === 'inactive' || activeStatusLower === 'i' || activeStatusLower === '0') {
        userInactive = 'I';
        activeStatus = 'inactive';
      }
    }

    console.log(`Status mapping: USERINACTIVE=${userInactive}, status=${activeStatus}`);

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

  async archiveRemoteFile(remotePath, fileName) {
    try {
      await this.connectWithRetry();
      
      if (this.deleteAfterProcess) {
        await sftp.delete(remotePath);
        console.log(`Deleted remote file: ${fileName}`);
      } else {
        const archiveDir = process.env.SFTP_ARCHIVE_PATH || `${this.remoteDir}/archive`;
        try { await sftp.list(archiveDir); } catch { await sftp.mkdir(archiveDir, true); }
        
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const archivedPath = `${archiveDir}/${fileName}.processed-${timestamp}`;
        
        await sftp.rename(remotePath, archivedPath);
        console.log(`Archived: ${fileName} -> ${path.basename(archivedPath)}`);
      }
      
      await this.disconnectSFTP();
    } catch (error) {
      console.warn(`Could not archive/delete remote file ${fileName}:`, error.message);
      await this.disconnectSFTP().catch(() => {});
    }
  }

  cleanupLocalFiles(fileInfo) {
    try {
      if (fileInfo.localPath && fs.existsSync(fileInfo.localPath)) {
        fs.unlinkSync(fileInfo.localPath);
        console.log(`Cleaned up encrypted file: ${path.basename(fileInfo.localPath)}`);
      }
      if (fileInfo.decryptedPath && fs.existsSync(fileInfo.decryptedPath)) {
        fs.unlinkSync(fileInfo.decryptedPath);
        console.log(`Cleaned up decrypted file: ${path.basename(fileInfo.decryptedPath)}`);
      }
    } catch (error) {
      console.warn('Could not clean up local files:', error.message);
    }
  }

  async connectWithRetry() {
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        await sftp.connect(this.config);
        return;
      } catch (error) {
        console.warn(`SFTP connection attempt ${attempt} failed:`, error.message);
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
      console.warn('Error closing SFTP connection:', error.message); 
    }
  }

  async triggerSFTPProcessing() { 
    return await this.fetchAndProcessEncryptedFiles(); 
  }

  // Static methods for external coordination
  static requestShutdown() {
    shutdownRequested = true;
    console.log('Shutdown requested for SFTP service');
  }

  static isProcessing() {
    return isProcessing;
  }

  static async waitForCompletion() {
    const maxWaitTime = 5 * 60 * 1000; // 5 minutes
    const startTime = Date.now();
    
    while (isProcessing && (Date.now() - startTime) < maxWaitTime) {
      console.log('Waiting for SFTP processing to complete...');
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
    
    if (isProcessing) {
      console.log('Max wait time exceeded. SFTP processing may still be running.');
    } else {
      console.log('SFTP processing completed.');
    }
  }
}

// Create the instance
const sftpServiceInstance = new SFTPService();

// Export the instance
module.exports = sftpServiceInstance;
*/


/*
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

let isProcessing = false;
let shutdownRequested = false;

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

    this.batchSize = parseInt(process.env.BATCH_SIZE, 10) || 2000;
    this.batchDelayMs = parseInt(process.env.BATCH_DELAY_MS, 10) || 1000;

    this.maxRetries = 3;
    this.retryDelay = 5000;

    // Always archive before deletion
    this.archiveBeforeDelete = (process.env.SFTP_ALWAYS_ARCHIVE || 'true').toLowerCase() === 'true';
    
    // 1 year retention (365 days) for archive files
    this.archiveRetentionDays = parseInt(process.env.ARCHIVE_RETENTION_DAYS, 10) || 365;
    
    // 30 days retention for local processed files
    this.localRetentionDays = parseInt(process.env.LOCAL_RETENTION_DAYS, 10) || 30;

    // Ensure directories exist
    [this.localDir, this.processedDir].forEach(dir => {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    });

    console.log('SFTP Service initialized with config:', {
      host: this.config.host,
      remoteDir: this.remoteDir,
      localDir: this.localDir,
      archiveBeforeDelete: this.archiveBeforeDelete,
      archiveRetentionDays: this.archiveRetentionDays,
      localRetentionDays: this.localRetentionDays
    });
  }

  async fetchAndProcessEncryptedFiles() {
    if (shutdownRequested) {
      console.log('Shutdown in progress. Skipping new job.');
      return { success: false, message: 'Shutdown in progress' };
    }

    isProcessing = true;
    console.log('SFTP processing started.');

    let totalSuccessCount = 0;
    let totalErrorCount = 0;
    const allErrors = [];
    const processedFiles = [];

    try {
      console.log('Connecting to SFTP server...');
      await this.connectWithRetry();
      console.log('Connected to SFTP server');

      const encFiles = await this.findEncryptedFiles();

      if (encFiles.length === 0) {
        console.log('No .enc files found in SFTP directories');
        await this.disconnectSFTP();
        isProcessing = false;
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

      console.log(`Found ${encFiles.length} .enc files to process:`,
        encFiles.map(f => f.name).join(', '));

      console.log('Downloading encrypted files...');
      const downloadedFiles = await this.downloadEncryptedFiles(encFiles);

      if (downloadedFiles.length === 0) {
        console.log('No files were successfully downloaded');
        await this.disconnectSFTP();
        isProcessing = false;
        return {
          success: false,
          totalUsers: 0,
          successCount: 0,
          errorCount: 0,
          processedFiles: [],
          errors: ['Failed to download any files'],
          message: 'File download failed'
        };
      }

      console.log(`Successfully downloaded ${downloadedFiles.length} files`);
      await this.disconnectSFTP();
      console.log('Disconnected from SFTP after file download');

      console.log(`Starting to process ${downloadedFiles.length} downloaded files...`);

      for (const fileInfo of downloadedFiles) {
        if (shutdownRequested) {
          console.log('Shutdown requested during file processing. Stopping...');
          break;
        }

        console.log(`Processing encrypted file: ${fileInfo.name}`);

        try {
          const result = await this.processEncryptedFile(fileInfo);
          totalSuccessCount += result.successCount || 0;
          totalErrorCount += result.errorCount || 0;
          allErrors.push(...(result.errors || []));

          if (result.fileInfo) {
            processedFiles.push(result.fileInfo);
          }

          console.log(`Completed processing: ${fileInfo.name} - ${result.successCount || 0} success, ${result.errorCount || 0} errors`);

        } catch (processError) {
          console.error(`Failed to process file ${fileInfo.name}:`, processError.message);
          totalErrorCount++;
          allErrors.push({ file: fileInfo.name, error: processError.message });
        }

        // Cleanup local files immediately after processing each file
        this.cleanupLocalFiles(fileInfo);
      }

      // Cleanup old SFTP archive files (keep for 1 year)
      if (this.archiveRetentionDays > 0) {
        console.log('Cleaning up old SFTP archive files (older than 1 year)...');
        await this.cleanupOldSFTPArchives(this.archiveRetentionDays);
      }

      // Cleanup old local processed files (keep for 30 days)
      if (this.localRetentionDays > 0) {
        console.log('Cleaning up old local processed files...');
        this.cleanupOldLocalFiles(this.localRetentionDays);
      }

      console.log('Encrypted File Processing Completed:');
      console.log(`   Successfully processed: ${totalSuccessCount.toLocaleString()} users`);
      console.log(`   Errors: ${totalErrorCount.toLocaleString()} users`);
      console.log(`   Files processed: ${processedFiles.length}`);

      if (allErrors.length > 0) {
        console.log('Errors encountered:', allErrors.slice(0, 5));
      }

      return {
        success: totalErrorCount === 0,
        totalUsers: totalSuccessCount + totalErrorCount,
        successCount: totalSuccessCount,
        errorCount: totalErrorCount,
        processedFiles,
        errors: allErrors.slice(0, 50),
        message: `Processed ${processedFiles.length} encrypted files with ${totalSuccessCount} successful users`
      };

    } catch (error) {
      console.error('SFTP processing failed completely:', error.message);

      await this.disconnectSFTP().catch(() => {});
      return {
        success: false,
        error: error.message,
        processedFiles: [],
        errors: [error.message],
        message: 'SFTP processing failed'
      };
    } finally {
      isProcessing = false;
      console.log('SFTP processing completed.');
    }
  }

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
          console.log(`Found ${encFilesInDir.length} .enc files in ${dir.path}`);
        }
      } catch (error) {
        console.warn(`Could not list directory ${dir.path}:`, error.message);
      }
    }

    return encFiles;
  }

  async downloadEncryptedFiles(files) {
    const downloadedFiles = [];
    const concurrentDownloads = 2;

    console.log(`Downloading ${files.length} encrypted files...`);

    for (let i = 0; i < files.length; i += concurrentDownloads) {
      if (shutdownRequested) {
        console.log('Shutdown requested during download. Stopping...');
        break;
      }

      const batch = files.slice(i, i + concurrentDownloads);

      try {
        for (const file of batch) {
          try {
            const downloadedFile = await this.downloadSingleFile(file);
            downloadedFiles.push(downloadedFile);
            console.log(`Downloaded: ${file.name}`);
          } catch (downloadError) {
            console.error(`Failed to download ${file.name}:`, downloadError.message);
          }
        }
      } catch (batchError) {
        console.error('Batch download error:', batchError.message);
      }

      console.log(`Download progress: ${downloadedFiles.length}/${files.length} files`);
    }

    if (downloadedFiles.length > 0) {
      console.log(`Successfully downloaded ${downloadedFiles.length} out of ${files.length} files`);
    } else {
      console.error('Failed to download any files');
    }

    return downloadedFiles;
  }

  async downloadSingleFile(file) {
    const localFilePath = path.join(this.localDir, file.name);

    console.log(`Starting download: ${file.name} (${file.size} bytes)`);

    try {
      await sftp.fastGet(file.remotePath, localFilePath);

      const stats = fs.statSync(localFilePath);
      console.log(`Download completed: ${file.name} - ${stats.size} bytes saved`);

      return {
        ...file,
        localPath: localFilePath,
        decryptedPath: null,
        processed: false
      };
    } catch (error) {
      console.error(`Download failed for ${file.name}:`, error.message);
      throw new Error(`Failed to download ${file.name}: ${error.message}`);
    }
  }

  async processEncryptedFile(fileInfo) {
    console.log(`Starting to process file: ${fileInfo.name}`);

    if (!fs.existsSync(fileInfo.localPath)) {
      console.error(`Local file not found: ${fileInfo.localPath}`);
      return {
        successCount: 0,
        errorCount: 0,
        errors: [{ file: fileInfo.name, error: 'Local file not found after download' }],
        fileInfo: { ...fileInfo, error: 'File missing' }
      };
    }

    try {
      console.log(`Decrypting file: ${fileInfo.name}`);

      const decryptedFilePath = await this.decryptFile(fileInfo.localPath);
      fileInfo.decryptedPath = decryptedFilePath;
      fileInfo.originalFilePath = decryptedFilePath.replace(/\.enc$/, '');

      console.log(`Decrypted: ${fileInfo.name} -> ${path.basename(decryptedFilePath)}`);

      if (!fs.existsSync(decryptedFilePath)) {
        throw new Error(`Decrypted file not created: ${decryptedFilePath}`);
      }

      const data = await this.parseFile(decryptedFilePath);

      if (data.length === 0) {
        console.log(`No data found in decrypted file: ${fileInfo.name}`);
        return {
          successCount: 0,
          errorCount: 0,
          errors: [{ file: fileInfo.name, error: 'No data found after decryption' }],
          fileInfo: { ...fileInfo, recordCount: 0 }
        };
      }

      console.log(`Found ${data.length} records in decrypted file`);

      const processResult = await this.processDataInBatches(data, `${fileInfo.folder}_${fileInfo.originalName}`);

      console.log(`File processing result: ${processResult.successCount} success, ${processResult.errorCount} errors`);

      // Always archive and delete from SFTP (configurable)
      const shouldArchive = this.archiveBeforeDelete || processResult.successCount > 0;
      
      if (shouldArchive) {
        console.log(`Archiving and deleting remote file: ${fileInfo.name}`);
        try {
          const archiveResult = await this.archiveAndDeleteRemoteFile(fileInfo.remotePath, fileInfo.name);
          console.log(`Successfully archived and deleted: ${fileInfo.name}`);
          fileInfo.archiveInfo = archiveResult;
        } catch (archiveError) {
          console.error(`Failed to archive/delete ${fileInfo.name}:`, archiveError.message);
          // Continue processing even if archiving fails
          fileInfo.archiveError = archiveError.message;
        }
      } else {
        console.log(`Skipping archive for file with no successful records: ${fileInfo.name}`);
      }

      // Move processed file to processed directory for retention
      this.moveToProcessedDirectory(fileInfo);

      return {
        ...processResult,
        fileInfo: {
          ...fileInfo,
          recordCount: data.length,
          successCount: processResult.successCount,
          errorCount: processResult.errorCount,
          decryptedFile: path.basename(decryptedFilePath),
          archived: shouldArchive,
          processedAt: new Date().toISOString()
        }
      };

    } catch (error) {
      console.error(`Failed to process encrypted file ${fileInfo.name}:`, error.message);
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

  async decryptFile(encryptedFilePath) {
    const password = process.env.DEFAULT_PASSWORD;
    if (!password) {
      throw new Error('SFTP_FILE_PASSWORD environment variable is required for decryption');
    }

    const decryptedFilePath = encryptedFilePath.replace(/\.enc$/, '');

    console.log(`Decrypting with password: ${password.substring(0, 3)}...`);

    try {
      const input = fs.readFileSync(encryptedFilePath);
      console.log(`Encrypted file size: ${input.length} bytes`);

      if (input.slice(0, 8).toString() !== 'Salted__') {
        throw new Error('Invalid encrypted file format: missing OpenSSL header');
      }

      const salt = input.slice(8, 16);
      const encryptedData = input.slice(16);

      console.log('Generating decryption key...');
      const keyiv = crypto.pbkdf2Sync(password, salt, 100000, 48, 'sha256');
      const key = keyiv.slice(0, 32);
      const iv = keyiv.slice(32, 48);

      const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
      decipher.setAutoPadding(true);

      let decrypted = decipher.update(encryptedData);
      decrypted = Buffer.concat([decrypted, decipher.final()]);

      fs.writeFileSync(decryptedFilePath, decrypted);

      console.log(`Successfully decrypted to: ${path.basename(decryptedFilePath)} (${decrypted.length} bytes)`);
      return decryptedFilePath;

    } catch (error) {
      console.error('Decryption error:', error.message);
      throw new Error(`Decryption failed: ${error.message}`);
    }
  }

  parseFile(filePath) {
    return new Promise((resolve, reject) => {
      const data = [];
      const fileExt = path.extname(filePath).toLowerCase();

      try {
        if (fileExt === '.xlsx' || fileExt === '.xls') {
          console.log(`Parsing Excel file: ${path.basename(filePath)}`);
          const workbook = XLSX.readFile(filePath);
          const sheetName = workbook.SheetNames[0];
          const jsonData = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: '' });
          const cleaned = jsonData.map(row => this._cleanRow(row));
          console.log(`Parsed ${cleaned.length} rows from Excel`);
          resolve(cleaned);

        } else if (fileExt === '.csv') {
          console.log(`Parsing CSV file: ${path.basename(filePath)}`);
          const fileContent = fs.readFileSync(filePath, 'utf8');
          const firstLine = fileContent.split('\n')[0];
          const isPipeDelimited = firstLine.includes('|') && !firstLine.includes(',');
          const separator = isPipeDelimited ? '|' : ',';

          console.log(`Detected CSV separator: "${separator}"`);

          fs.createReadStream(filePath)
            .pipe(csv({ separator, skipEmptyLines: true }))
            .on('data', (row) => data.push(this._cleanRow(row)))
            .on('end', () => {
              console.log(`Parsed ${data.length} records from CSV`);
              resolve(data);
            })
            .on('error', (err) => {
              console.error('CSV parsing error:', err.message);
              reject(err);
            });
        } else {
          reject(new Error(`Unsupported decrypted file format: ${fileExt}`));
        }
      } catch (err) {
        console.error('File parsing failed:', err.message);
        reject(new Error(`File parsing failed: ${err.message}`));
      }
    });
  }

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

  async processDataInBatches(data, source) {
    let successCount = 0;
    let errorCount = 0;
    const errors = [];
    let batchNumber = 1;

    console.log(`Processing ${data.length} records in batches of ${this.batchSize}...`);

    for (let i = 0; i < data.length; i += this.batchSize) {
      if (shutdownRequested) {
        console.log('Shutdown requested during batch processing. Stopping...');
        break;
      }

      const batch = data.slice(i, i + this.batchSize);

      try {
        const batchResult = await this.processBatch(batch, batchNumber, source);
        successCount += batchResult.successCount;
        errorCount += batchResult.errorCount;
        errors.push(...batchResult.errors);

        console.log(`Batch ${batchNumber}: ${batchResult.successCount} success, ${batchResult.errorCount} errors`);

      } catch (err) {
        console.error(`Batch ${batchNumber} failed:`, err.message);
        errorCount += batch.length;
        errors.push({ source, batch: batchNumber, error: err.message });
      }

      const processed = Math.min(i + this.batchSize, data.length);
      const progress = ((processed / data.length) * 100).toFixed(1);
      console.log(`   Progress: ${processed}/${data.length} (${progress}%)`);

      batchNumber++;

      if (this.batchDelayMs > 0) {
        await new Promise(r => setTimeout(r, this.batchDelayMs));
      }
    }

    return { successCount, errorCount, errors };
  }

  async processBatch(users, batchNumber, source) {
    console.log(`Starting batch ${batchNumber} with ${users.length} users`);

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
            console.log(`Skipping duplicate in same batch: ${recordKey}`);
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
            console.warn(`Multiple users found for record: ${recordKey}`);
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

      console.log(`Batch ${batchNumber}: ${toCreate.length} to create, ${toUpdate.length} to update`);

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
          await PostgresUser.bulkCreate(toCreate, {
            transaction,
            returning: false,
            validate: true,
            ignoreDuplicates: true
          });
          batchSuccessCount += toCreate.length;
          console.log(`Created ${toCreate.length} new users in batch ${batchNumber}`);
        } catch (createErr) {
          console.error(`Bulk create error in batch ${batchNumber}:`, createErr.message);
          batchErrorCount += toCreate.length;
          batchErrors.push({
            batch: batchNumber,
            error: `Bulk create failed: ${createErr.message}`,
            recordCount: toCreate.length
          });
        }
      }

      await transaction.commit();
      console.log(`Batch ${batchNumber} completed successfully`);
      return { successCount: batchSuccessCount, errorCount: batchErrorCount, errors: batchErrors };

    } catch (err) {
      await transaction.rollback();
      console.error(`Transaction failed for batch ${batchNumber}:`, err.message);
      throw err;
    }
  }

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

      AGENTCODE: agentCode,
      APPLICATION_NO: applicationNo,
      USERINACTIVE: userInactive,
      ACTIVESTATUS: activeStatus,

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

    let userInactive = 'A';
    let activeStatus = 'active';

    if (userInactiveRaw) {
      userInactive = userInactiveRaw;
      activeStatus = userInactiveRaw === 'A' ? 'active' : 'inactive';
    }
    else if (activeStatusRaw) {
      const activeStatusLower = activeStatusRaw.toLowerCase();

      if (activeStatusLower === 'active' || activeStatusLower === 'a' || activeStatusLower === '1') {
        userInactive = 'A';
        activeStatus = 'active';
      } else if (activeStatusLower === 'inactive' || activeStatusLower === 'i' || activeStatusLower === '0') {
        userInactive = 'I';
        activeStatus = 'inactive';
      }
    }

    console.log(`Status mapping: USERINACTIVE=${userInactive}, status=${activeStatus}`);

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

  async archiveAndDeleteRemoteFile(remotePath, fileName) {
    try {
      // Connect to SFTP if not already connected
      let needsDisconnect = false;
      if (!sftp.client || !sftp.client.writable) {
        await this.connectWithRetry();
        needsDisconnect = true;
      }

      // Ensure archive directory exists
      const archiveDir = process.env.SFTP_ARCHIVE_PATH || `${this.remoteDir}/archive`;
      
      try {
        // Check if archive directory exists, create if not
        await sftp.list(archiveDir);
      } catch (error) {
        if (error.code === 2) { // No such file/directory error
          console.log(`Creating archive directory: ${archiveDir}`);
          await sftp.mkdir(archiveDir, true);
        } else {
          throw error;
        }
      }

      // Generate timestamp for archive file
      const timestamp = new Date().toISOString()
        .replace(/[:.]/g, '-')
        .replace('T', '_')
        .split('.')[0];
      
      // Keep original extension
      const fileExtension = path.extname(fileName);
      const baseName = path.basename(fileName, fileExtension);
      const archiveFileName = `${baseName}.processed-${timestamp}${fileExtension}`;
      const archiveFilePath = `${archiveDir}/${archiveFileName}`;

      console.log(`Archiving ${fileName} to ${archiveFilePath}...`);
      
      // Step 1: Copy file to archive (create backup for 1 year)
      try {
        // Use fastCopy if available, otherwise download and upload
        await sftp.fastGet(remotePath, path.join(this.localDir, `temp_${fileName}`));
        await sftp.fastPut(path.join(this.localDir, `temp_${fileName}`), archiveFilePath);
        
        // Clean up temporary file
        const tempPath = path.join(this.localDir, `temp_${fileName}`);
        if (fs.existsSync(tempPath)) {
          fs.unlinkSync(tempPath);
        }
        
        console.log(`Successfully archived to: ${archiveFileName}`);
        
      } catch (archiveError) {
        console.error(`Failed to archive ${fileName}:`, archiveError.message);
        throw archiveError;
      }

      // Step 2: Delete original file from SFTP
      console.log(`Deleting original file from SFTP: ${fileName}`);
      await sftp.delete(remotePath);
      console.log(`Successfully deleted from SFTP: ${fileName}`);

      // Disconnect if we connected specifically for this operation
      if (needsDisconnect) {
        await this.disconnectSFTP();
      }

      return {
        success: true,
        originalFile: fileName,
        archivedFile: archiveFileName,
        archivePath: archiveFilePath,
        archivedAt: new Date().toISOString(),
        retentionPeriod: `${this.archiveRetentionDays} days (approx 1 year)`
      };

    } catch (error) {
      console.error(`Failed to process file ${fileName} for archiving/deletion:`, error.message);
      
      // Try to disconnect if we connected
      try {
        if (!sftp.client || !sftp.client.writable) {
          await this.disconnectSFTP();
        }
      } catch (disconnectError) {
        console.warn('Error during disconnect after archive failure:', disconnectError.message);
      }
      
      throw error;
    }
  }

  async cleanupOldSFTPArchives(daysToKeep = 365) {
    try {
      await this.connectWithRetry();
      
      const archiveDir = process.env.SFTP_ARCHIVE_PATH || `${this.remoteDir}/archive`;
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);
      const cutoffTimestamp = cutoffDate.getTime();
      
      console.log(`Cleaning up SFTP archive files older than ${cutoffDate.toISOString()} (${daysToKeep} days)...`);
      
      try {
        const files = await sftp.list(archiveDir);
        let deletedCount = 0;
        let keptCount = 0;
        
        for (const file of files) {
          if (file.type === '-' && file.name.includes('.processed-')) {
            const fileTimestamp = new Date(file.modifyTime * 1000).getTime();
            
            if (fileTimestamp < cutoffTimestamp) {
              try {
                console.log(`Deleting old SFTP archive (${daysToKeep} days+): ${file.name} (modified: ${new Date(file.modifyTime * 1000).toISOString()})`);
                await sftp.delete(`${archiveDir}/${file.name}`);
                deletedCount++;
              } catch (deleteError) {
                console.warn(`Could not delete old SFTP archive ${file.name}:`, deleteError.message);
              }
            } else {
              keptCount++;
            }
          }
        }
        
        console.log(`SFTP Archive cleanup: Deleted ${deletedCount} files, kept ${keptCount} files`);
        
      } catch (error) {
        console.warn(`Could not list SFTP archive directory: ${error.message}`);
      }
      
      await this.disconnectSFTP();
    } catch (error) {
      console.error('Failed to cleanup old SFTP archives:', error.message);
    }
  }

  cleanupOldLocalFiles(daysToKeep = 30) {
    try {
      console.log(`Cleaning up local processed files older than ${daysToKeep} days...`);
      
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);
      
      // Cleanup downloads directory
      if (fs.existsSync(this.localDir)) {
        const files = fs.readdirSync(this.localDir);
        let deletedCount = 0;
        
        files.forEach(file => {
          const filePath = path.join(this.localDir, file);
          try {
            const stats = fs.statSync(filePath);
            if (stats.mtime < cutoffDate) {
              fs.unlinkSync(filePath);
              console.log(`Deleted old local file: ${file}`);
              deletedCount++;
            }
          } catch (err) {
            console.warn(`Could not delete local file ${file}:`, err.message);
          }
        });
        
        console.log(`Local downloads cleanup: Deleted ${deletedCount} files`);
      }
      
      // Cleanup processed directory
      if (fs.existsSync(this.processedDir)) {
        const files = fs.readdirSync(this.processedDir);
        let deletedCount = 0;
        
        files.forEach(file => {
          const filePath = path.join(this.processedDir, file);
          try {
            const stats = fs.statSync(filePath);
            if (stats.mtime < cutoffDate) {
              fs.unlinkSync(filePath);
              console.log(`Deleted old processed file: ${file}`);
              deletedCount++;
            }
          } catch (err) {
            console.warn(`Could not delete processed file ${file}:`, err.message);
          }
        });
        
        console.log(`Local processed cleanup: Deleted ${deletedCount} files`);
      }
      
    } catch (error) {
      console.error('Failed to cleanup old local files:', error.message);
    }
  }

  moveToProcessedDirectory(fileInfo) {
    try {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').split('.')[0];
      const processedFileName = `processed_${timestamp}_${path.basename(fileInfo.name)}`;
      const processedPath = path.join(this.processedDir, processedFileName);
      
      // Create a metadata file with processing info
      const metadata = {
        originalFile: fileInfo.name,
        processedAt: new Date().toISOString(),
        recordCount: fileInfo.recordCount || 0,
        successCount: fileInfo.successCount || 0,
        errorCount: fileInfo.errorCount || 0,
        folder: fileInfo.folder,
        remotePath: fileInfo.remotePath,
        archiveInfo: fileInfo.archiveInfo || null,
        retentionDays: this.localRetentionDays
      };
      
      const metadataFileName = `metadata_${timestamp}_${path.basename(fileInfo.name).replace('.enc', '.json')}`;
      const metadataPath = path.join(this.processedDir, metadataFileName);
      
      fs.writeFileSync(metadataPath, JSON.stringify(metadata, null, 2));
      console.log(`Saved metadata for processed file: ${metadataFileName}`);
      
    } catch (error) {
      console.warn('Could not move file to processed directory:', error.message);
    }
  }

  cleanupLocalFiles(fileInfo) {
    try {
      if (fileInfo.localPath && fs.existsSync(fileInfo.localPath)) {
        fs.unlinkSync(fileInfo.localPath);
        console.log(`Cleaned up encrypted file: ${path.basename(fileInfo.localPath)}`);
      }
      if (fileInfo.decryptedPath && fs.existsSync(fileInfo.decryptedPath)) {
        fs.unlinkSync(fileInfo.decryptedPath);
        console.log(`Cleaned up decrypted file: ${path.basename(fileInfo.decryptedPath)}`);
      }
    } catch (error) {
      console.warn('Could not clean up local files:', error.message);
    }
  }

  async connectWithRetry() {
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        await sftp.connect(this.config);
        return;
      } catch (error) {
        console.warn(`SFTP connection attempt ${attempt} failed:`, error.message);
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
      console.warn('Error closing SFTP connection:', error.message);
    }
  }

  async triggerSFTPProcessing() {
    return await this.fetchAndProcessEncryptedFiles();
  }

  // Static methods for external coordination
  static requestShutdown() {
    shutdownRequested = true;
    console.log('Shutdown requested for SFTP service');
  }

  static isProcessing() {
    return isProcessing;
  }

  static async waitForCompletion() {
    const maxWaitTime = 5 * 60 * 1000; // 5 minutes
    const startTime = Date.now();

    while (isProcessing && (Date.now() - startTime) < maxWaitTime) {
      console.log('Waiting for SFTP processing to complete...');
      await new Promise(resolve => setTimeout(resolve, 5000));
    }

    if (isProcessing) {
      console.log('Max wait time exceeded. SFTP processing may still be running.');
    } else {
      console.log('SFTP processing completed.');
    }
  }

  // New method to manually trigger cleanup
  async triggerCleanup() {
    console.log('Triggering manual cleanup...');
    
    // Cleanup old SFTP archive files (older than 1 year)
    await this.cleanupOldSFTPArchives(this.archiveRetentionDays);
    
    // Cleanup old local files (older than 30 days)
    this.cleanupOldLocalFiles(this.localRetentionDays);
    
    console.log('Cleanup completed.');
  }
}

// Create the instance
const sftpServiceInstance = new SFTPService();

// Export the instance
module.exports = sftpServiceInstance;
*/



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

let isProcessing = false;
let shutdownRequested = false;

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

    this.batchSize = parseInt(process.env.BATCH_SIZE, 10) || 2000;
    this.batchDelayMs = parseInt(process.env.BATCH_DELAY_MS, 10) || 1000;

    this.maxRetries = 3;
    this.retryDelay = 5000;
    // Always archive before deletion
    this.archiveBeforeDelete = (process.env.SFTP_ALWAYS_ARCHIVE || 'true').toLowerCase() === 'true';

    // 1 year retention (365 days) for archive files
    this.archiveRetentionDays = parseInt(process.env.ARCHIVE_RETENTION_DAYS, 10) || 365;

    // 30 days retention for local processed files
    this.localRetentionDays = parseInt(process.env.LOCAL_RETENTION_DAYS, 10) || 30;

    // Connection tracking
    this.activeConnections = new Set();

    // Ensure directories exist
    [this.localDir, this.processedDir].forEach(dir => {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    });

    console.log('SFTP Service initialized with config:', {
      host: this.config.host,
      remoteDir: this.remoteDir,
      localDir: this.localDir,
      archiveBeforeDelete: this.archiveBeforeDelete,
      archiveRetentionDays: this.archiveRetentionDays,
      localRetentionDays: this.localRetentionDays
    });
  }

  async fetchAndProcessEncryptedFiles() {
    if (shutdownRequested) {
      console.log('Shutdown in progress. Skipping new job.');
      return { success: false, message: 'Shutdown in progress' };
    }
    isProcessing = true;
    console.log('SFTP processing started.');

    let totalSuccessCount = 0;
    let totalErrorCount = 0;
    const allErrors = [];
    const processedFiles = [];

    try {
      console.log('Connecting to SFTP server...');
      const sftp = await this.createNewSFTPConnection();
      console.log('Connected to SFTP server');

      const encFiles = await this.findEncryptedFiles(sftp);

      if (encFiles.length === 0) {
        console.log('No .enc files found in SFTP directories');
        await this.closeSFTPConnection(sftp);
        isProcessing = false;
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

      console.log(`Found ${encFiles.length} .enc files to process:`,
        encFiles.map(f => f.name).join(', '));

      console.log('Downloading encrypted files...');
      const downloadedFiles = await this.downloadEncryptedFiles(sftp, encFiles);
      if (downloadedFiles.length === 0) {
        console.log('No files were successfully downloaded');
        await this.closeSFTPConnection(sftp);
        isProcessing = false;
        return {
          success: false,
          totalUsers: 0,
          successCount: 0,
          errorCount: 0,
          processedFiles: [],
          errors: ['Failed to download any files'],
          message: 'File download failed'
        };
      }

      console.log(`Successfully downloaded ${downloadedFiles.length} files`);
      await this.closeSFTPConnection(sftp);
      console.log('Disconnected from SFTP after file download');

      console.log(`Starting to process ${downloadedFiles.length} downloaded files...`);

      for (const fileInfo of downloadedFiles) {
        if (shutdownRequested) {
          console.log('Shutdown requested during file processing. Stopping...');
          break;
        }

        console.log(`Processing encrypted file: ${fileInfo.name}`);

        try {
          const result = await this.processEncryptedFile(fileInfo);
          totalSuccessCount += result.successCount || 0;
          totalErrorCount += result.errorCount || 0;
          allErrors.push(...(result.errors || []));

          if (result.fileInfo) {
            processedFiles.push(result.fileInfo);
          }

          console.log(`Completed processing: ${fileInfo.name} - ${result.successCount || 0} success, ${result.errorCount || 0} errors`);

        } catch (processError) {
          console.error(`Failed to process file ${fileInfo.name}:`, processError.message);
          totalErrorCount++;
          allErrors.push({ file: fileInfo.name, error: processError.message });
        }
        // Cleanup local files immediately after processing each file
        this.cleanupLocalFiles(fileInfo);
      }

      // Cleanup old SFTP archive files (keep for 1 year)
      if (this.archiveRetentionDays > 0) {
        console.log('Cleaning up old SFTP archive files (older than 1 year)...');
        await this.cleanupOldSFTPArchives(this.archiveRetentionDays);
      }

      // Cleanup old local processed files (keep for 30 days)
      if (this.localRetentionDays > 0) {
        console.log('Cleaning up old local processed files...');
        this.cleanupOldLocalFiles(this.localRetentionDays);
      }

      console.log('Encrypted File Processing Completed:');
      console.log(`   Successfully processed: ${totalSuccessCount.toLocaleString()} users`);
      console.log(`   Errors: ${totalErrorCount.toLocaleString()} users`);
      console.log(`   Files processed: ${processedFiles.length}`);

      if (allErrors.length > 0) {
        console.log('Errors encountered:', allErrors.slice(0, 5));
      }

      return {
        success: totalErrorCount === 0,
        totalUsers: totalSuccessCount + totalErrorCount,
        successCount: totalSuccessCount,
        errorCount: totalErrorCount,
        processedFiles,
        errors: allErrors.slice(0, 50),
        message: `Processed ${processedFiles.length} encrypted files with ${totalSuccessCount} successful users`
      };

    } catch (error) {
      console.error('SFTP processing failed completely:', error.message);
      // Cleanup any active connections
      await this.cleanupAllConnections();
      return {
        success: false,
        error: error.message,
        processedFiles: [],
        errors: [error.message],
        message: 'SFTP processing failed'
      };
    } finally {
      isProcessing = false;
      console.log('SFTP processing completed.');
    }
  }

  async findEncryptedFiles(sftp) {
    const encFiles = [];

    // First, check which directories actually exist
    const possibleDirectories = [
      { path: `${this.remoteDir}/Agent`, type: 'Agent' },
      { path: `${this.remoteDir}/Agent`, type: 'Agent' },
      { path: `${this.remoteDir}/Employee`, type: 'Employee' },
      { path: `${this.remoteDir}/employee`, type: 'Employee' }
    ];

    console.log('Checking for available directories on SFTP server...');

    for (const dir of possibleDirectories) {
      try {
        // Try to list the directory to see if it exists
        await sftp.list(dir.path);
        console.log(`✓ Directory exists: ${dir.path}`);
        
        // If directory exists, list files in it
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
          console.log(`Found ${encFilesInDir.length} .enc files in ${dir.path}`);
        }
      } catch (error) {
        if (error.code === 2) { // No such file or directory
          console.log(`✗ Directory does not exist: ${dir.path}`);
        } else {
          console.warn(`Could not access directory ${dir.path}:`, error.message);
        }
      }
    }

    console.log(`Total .enc files found across all directories: ${encFiles.length}`);
    return encFiles;
  }

  async downloadEncryptedFiles(sftp, files) {
    const downloadedFiles = [];
    const concurrentDownloads = 2;

    console.log(`Downloading ${files.length} encrypted files...`);

    for (let i = 0; i < files.length; i += concurrentDownloads) {
      if (shutdownRequested) {
        console.log('Shutdown requested during download. Stopping...');
        break;
      }

      const batch = files.slice(i, i + concurrentDownloads);

      try {
        for (const file of batch) {
          try {
            const downloadedFile = await this.downloadSingleFile(sftp, file);
            downloadedFiles.push(downloadedFile);
            console.log(`Downloaded: ${file.name}`);
          } catch (downloadError) {
            console.error(`Failed to download ${file.name}:`, downloadError.message);
          }
        }
      } catch (batchError) {
        console.error('Batch download error:', batchError.message);
      }

      console.log(`Download progress: ${downloadedFiles.length}/${files.length} files`);
    }

    if (downloadedFiles.length > 0) {
      console.log(`Successfully downloaded ${downloadedFiles.length} out of ${files.length} files`);
    } else {
      console.error('Failed to download any files');
    }

    return downloadedFiles;
  }

  async downloadSingleFile(sftp, file) {
    const localFilePath = path.join(this.localDir, file.name);

    console.log(`Starting download: ${file.name} (${file.size} bytes) from ${file.remotePath}`);

    try {
      await sftp.fastGet(file.remotePath, localFilePath);

      const stats = fs.statSync(localFilePath);
      console.log(`Download completed: ${file.name} - ${stats.size} bytes saved`);

      return {
        ...file,
        localPath: localFilePath,
        decryptedPath: null,
        processed: false
      };
    } catch (error) {
      console.error(`Download failed for ${file.name}:`, error.message);
      throw new Error(`Failed to download ${file.name}: ${error.message}`);
    }
  }

  async processEncryptedFile(fileInfo) {
    console.log(`Starting to process file: ${fileInfo.name}`);

    if (!fs.existsSync(fileInfo.localPath)) {
      console.error(`Local file not found: ${fileInfo.localPath}`);
      return {
        successCount: 0,
        errorCount: 0,
        errors: [{ file: fileInfo.name, error: 'Local file not found after download' }],
        fileInfo: { ...fileInfo, error: 'File missing' }
      };
    }

    try {
      console.log(`Decrypting file: ${fileInfo.name}`);

      const decryptedFilePath = await this.decryptFile(fileInfo.localPath);
      fileInfo.decryptedPath = decryptedFilePath;
      fileInfo.originalFilePath = decryptedFilePath.replace(/\.enc$/, '');

      console.log(`Decrypted: ${fileInfo.name} -> ${path.basename(decryptedFilePath)}`);

      if (!fs.existsSync(decryptedFilePath)) {
        throw new Error(`Decrypted file not created: ${decryptedFilePath}`);
      }

      const data = await this.parseFile(decryptedFilePath);

      if (data.length === 0) {
        console.log(`No data found in decrypted file: ${fileInfo.name}`);
        return {
          successCount: 0,
          errorCount: 0,
          errors: [{ file: fileInfo.name, error: 'No data found after decryption' }],
          fileInfo: { ...fileInfo, recordCount: 0 }
        };
      }

      console.log(`Found ${data.length} records in decrypted file`);

      const processResult = await this.processDataInBatches(data, `${fileInfo.folder}_${fileInfo.originalName}`);

      console.log(`File processing result: ${processResult.successCount} success, ${processResult.errorCount} errors`);

      // Always archive and delete from SFTP (configurable)
      const shouldArchive = this.archiveBeforeDelete || processResult.successCount > 0;

      if (shouldArchive) {
        console.log(`Archiving and deleting remote file: ${fileInfo.name}`);
        try {
          const archiveResult = await this.archiveAndDeleteRemoteFile(fileInfo);
          console.log(`Successfully archived and deleted: ${fileInfo.name}`);
          fileInfo.archiveInfo = archiveResult;
        } catch (archiveError) {
          console.error(`Failed to archive/delete ${fileInfo.name}:`, archiveError.message);
          // Continue processing even if archiving fails
          fileInfo.archiveError = archiveError.message;
        }
      } else {
        console.log(`Skipping archive for file with no successful records: ${fileInfo.name}`);
      }

      // Move processed file to processed directory for retention
      this.moveToProcessedDirectory(fileInfo);

      return {
        ...processResult,
        fileInfo: {
          ...fileInfo,
          recordCount: data.length,
          successCount: processResult.successCount,
          errorCount: processResult.errorCount,
          decryptedFile: path.basename(decryptedFilePath),
          archived: shouldArchive,
          processedAt: new Date().toISOString()
        }
      };
    } catch (error) {
      console.error(`Failed to process encrypted file ${fileInfo.name}:`, error.message);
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

  async decryptFile(encryptedFilePath) {
    const password = process.env.DEFAULT_PASSWORD;
    if (!password) {
      throw new Error('SFTP_FILE_PASSWORD environment variable is required for decryption');
    }

    const decryptedFilePath = encryptedFilePath.replace(/\.enc$/, '');

    console.log(`Decrypting with password: ${password.substring(0, 3)}...`);

    try {
      const input = fs.readFileSync(encryptedFilePath);
      console.log(`Encrypted file size: ${input.length} bytes`);

      if (input.slice(0, 8).toString() !== 'Salted__') {
        throw new Error('Invalid encrypted file format: missing OpenSSL header');
      }

      const salt = input.slice(8, 16);
      const encryptedData = input.slice(16);

      console.log('Generating decryption key...');
      const keyiv = crypto.pbkdf2Sync(password, salt, 100000, 48, 'sha256');
      const key = keyiv.slice(0, 32);
      const iv = keyiv.slice(32, 48);

      const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
      decipher.setAutoPadding(true);

      let decrypted = decipher.update(encryptedData);
      decrypted = Buffer.concat([decrypted, decipher.final()]);

      fs.writeFileSync(decryptedFilePath, decrypted);

      console.log(`Successfully decrypted to: ${path.basename(decryptedFilePath)} (${decrypted.length} bytes)`);
      return decryptedFilePath;

    } catch (error) {
      console.error('Decryption error:', error.message);
      throw new Error(`Decryption failed: ${error.message}`);
    }
  }

  parseFile(filePath) {
    return new Promise((resolve, reject) => {
      const data = [];
      const fileExt = path.extname(filePath).toLowerCase();

      try {
        if (fileExt === '.xlsx' || fileExt === '.xls') {
          console.log(`Parsing Excel file: ${path.basename(filePath)}`);
          const workbook = XLSX.readFile(filePath);
          const sheetName = workbook.SheetNames[0];
          const jsonData = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: '' });
          const cleaned = jsonData.map(row => this._cleanRow(row));
          console.log(`Parsed ${cleaned.length} rows from Excel`);
          resolve(cleaned);

        } else if (fileExt === '.csv') {
          console.log(`Parsing CSV file: ${path.basename(filePath)}`);
          const fileContent = fs.readFileSync(filePath, 'utf8');
          const firstLine = fileContent.split('\n')[0];
          const isPipeDelimited = firstLine.includes('|') && !firstLine.includes(',');
          const separator = isPipeDelimited ? '|' : ',';

          console.log(`Detected CSV separator: "${separator}"`);

          fs.createReadStream(filePath)
            .pipe(csv({ separator, skipEmptyLines: true }))
            .on('data', (row) => data.push(this._cleanRow(row)))
            .on('end', () => {
              console.log(`Parsed ${data.length} records from CSV`);
              resolve(data);
            })
            .on('error', (err) => {
              console.error('CSV parsing error:', err.message);
              reject(err);
            });
        } else {
          reject(new Error(`Unsupported decrypted file format: ${fileExt}`));
        }
      } catch (err) {
        console.error('File parsing failed:', err.message);
        reject(new Error(`File parsing failed: ${err.message}`));
      }
    });
  }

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

  async processDataInBatches(data, source) {
    let successCount = 0;
    let errorCount = 0;
    const errors = [];
    let batchNumber = 1;

    console.log(`Processing ${data.length} records in batches of ${this.batchSize}...`);

    for (let i = 0; i < data.length; i += this.batchSize) {
      if (shutdownRequested) {
        console.log('Shutdown requested during batch processing. Stopping...');
        break;
      }

      const batch = data.slice(i, i + this.batchSize);

      try {
        const batchResult = await this.processBatch(batch, batchNumber, source);
        successCount += batchResult.successCount;
        errorCount += batchResult.errorCount;
        errors.push(...batchResult.errors);

        console.log(`Batch ${batchNumber}: ${batchResult.successCount} success, ${batchResult.errorCount} errors`);

      } catch (err) {
        console.error(`Batch ${batchNumber} failed:`, err.message);
        errorCount += batch.length;
        errors.push({ source, batch: batchNumber, error: err.message });
      }

      const processed = Math.min(i + this.batchSize, data.length);
      const progress = ((processed / data.length) * 100).toFixed(1);
      console.log(`   Progress: ${processed}/${data.length} (${progress}%)`);

      batchNumber++;

      if (this.batchDelayMs > 0) {
        await new Promise(r => setTimeout(r, this.batchDelayMs));
      }
    }

    return { successCount, errorCount, errors };
  }

  async processBatch(users, batchNumber, source) {
    console.log(`Starting batch ${batchNumber} with ${users.length} users`);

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
            console.log(`Skipping duplicate in same batch: ${recordKey}`);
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
            console.warn(`Multiple users found for record: ${recordKey}`);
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

      console.log(`Batch ${batchNumber}: ${toCreate.length} to create, ${toUpdate.length} to update`);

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
          await PostgresUser.bulkCreate(toCreate, {
            transaction,
            returning: false,
            validate: true,
            ignoreDuplicates: true
          });
          batchSuccessCount += toCreate.length;
          console.log(`Created ${toCreate.length} new users in batch ${batchNumber}`);
        } catch (createErr) {
          console.error(`Bulk create error in batch ${batchNumber}:`, createErr.message);
          batchErrorCount += toCreate.length;
          batchErrors.push({
            batch: batchNumber,
            error: `Bulk create failed: ${createErr.message}`,
            recordCount: toCreate.length
          });
        }
      }

      await transaction.commit();
      console.log(`Batch ${batchNumber} completed successfully`);
      return { successCount: batchSuccessCount, errorCount: batchErrorCount, errors: batchErrors };

    } catch (err) {
      await transaction.rollback();
      console.error(`Transaction failed for batch ${batchNumber}:`, err.message);
      throw err;
    }
  }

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

      AGENTCODE: agentCode,
      APPLICATION_NO: applicationNo,
      USERINACTIVE: userInactive,
      ACTIVESTATUS: activeStatus,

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

    let userInactive = 'A';
    let activeStatus = 'active';

    if (userInactiveRaw) {
      userInactive = userInactiveRaw;
      activeStatus = userInactiveRaw === 'A' ? 'active' : 'inactive';
    }
    else if (activeStatusRaw) {
      const activeStatusLower = activeStatusRaw.toLowerCase();

      if (activeStatusLower === 'active' || activeStatusLower === 'a' || activeStatusLower === '1') {
        userInactive = 'A';
        activeStatus = 'active';
      } else if (activeStatusLower === 'inactive' || activeStatusLower === 'i' || activeStatusLower === '0') {
        userInactive = 'I';
        activeStatus = 'inactive';
      }
    }

    console.log(`Status mapping: USERINACTIVE=${userInactive}, status=${activeStatus}`);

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





  async archiveAndDeleteRemoteFile(fileInfo) {
    console.log(`Starting archive and delete for: ${fileInfo.name}`);
    
    let sftp = null;
    
    try {
      // Create a NEW SFTP connection for this operation
      sftp = await this.createNewSFTPConnection();
      console.log('Created new SFTP connection for archive operation');

      // Ensure archive directory exists
      const archiveDir = process.env.SFTP_ARCHIVE_PATH || `${this.remoteDir}/archive`;

      try {
        // Check if archive directory exists, create if not
        await sftp.list(archiveDir);
      } catch (error) {
        if (error.code === 2) { // No such file/directory error
          console.log(`Creating archive directory: ${archiveDir}`);
          await sftp.mkdir(archiveDir, true);
        } else {
          throw error;
        }
      }

      // Generate timestamp for archive file
      const timestamp = new Date().toISOString()
        .replace(/[:.]/g, '-')
        .replace('T', '_')
        .split('.')[0];

      // Keep original extension
      const fileExtension = path.extname(fileInfo.name);
      const baseName = path.basename(fileInfo.name, fileExtension);
      const archiveFileName = `${baseName}.processed-${timestamp}${fileExtension}`;
      const archiveFilePath = `${archiveDir}/${archiveFileName}`;

      console.log(`Archiving ${fileInfo.name} to ${archiveFilePath}...`);

      // Step 1: Copy file to archive (create backup for 1 year)
      try {
        // Use fastGet to download temporarily and fastPut to upload to archive
        const tempFilePath = path.join(this.localDir, `temp_${Date.now()}_${fileInfo.name}`);
        
        await sftp.fastGet(fileInfo.remotePath, tempFilePath);
        console.log(`Downloaded temporary copy: ${tempFilePath}`);
        
        await sftp.fastPut(tempFilePath, archiveFilePath);
        console.log(`Uploaded to archive: ${archiveFilePath}`);

        // Clean up temporary file
        if (fs.existsSync(tempFilePath)) {
          fs.unlinkSync(tempFilePath);
          console.log('Cleaned up temporary file');
        }

        console.log(`Successfully archived to: ${archiveFileName}`);

      } catch (archiveError) {
        console.error(`Failed to archive ${fileInfo.name}:`, archiveError.message);
        throw archiveError;
      }

      // Step 2: Delete original file from Agent/Employee folder only
      console.log(`Deleting original file from SFTP: ${fileInfo.name} from ${fileInfo.folder} folder`);
      await sftp.delete(fileInfo.remotePath);
      console.log(`Successfully deleted from SFTP ${fileInfo.folder} folder: ${fileInfo.name}`);

      // Close connection
      await this.closeSFTPConnection(sftp);
      console.log('Closed SFTP connection after archive operation');

      return {
        success: true,
        originalFile: fileInfo.name,
        archivedFile: archiveFileName,
        archivePath: archiveFilePath,
        originalFolder: fileInfo.folder,
        deletedFromOriginalLocation: true,
        archivedAt: new Date().toISOString(),
        retentionPeriod: `${this.archiveRetentionDays} days (approx 1 year)`
      };

    } catch (error) {
      console.error(`Failed to process file ${fileInfo.name} for archiving/deletion:`, error.message);

      // Try to close connection if we created one
      if (sftp) {
        try {
          await this.closeSFTPConnection(sftp);
        } catch (disconnectError) {
          console.warn('Error during disconnect after archive failure:', disconnectError.message);
        }
      }

      throw error;
    }
  }

  async createNewSFTPConnection() {
    // Create a completely new Client instance
    const sftp = new Client();
    
    // Add to active connections set
    this.activeConnections.add(sftp);
    
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        console.log(`Creating new SFTP connection (attempt ${attempt})...`);
        await sftp.connect(this.config);
        console.log('New SFTP connection created successfully');
        return sftp;
      } catch (error) {
        console.warn(`SFTP connection attempt ${attempt} failed:`, error.message);
        if (attempt === this.maxRetries) {
          // Remove from active connections on failure
          this.activeConnections.delete(sftp);
          throw new Error(`Failed to create new SFTP connection after ${this.maxRetries} attempts: ${error.message}`);
        }
        await new Promise(resolve => setTimeout(resolve, this.retryDelay));
      }
    }
  }

  async closeSFTPConnection(sftp) {
    try {
      if (sftp && sftp.client && sftp.client.writable) {
        await sftp.end();
        console.log('SFTP connection closed successfully');
      }
      // Remove from active connections
      this.activeConnections.delete(sftp);
    } catch (error) {
      console.warn('Error closing SFTP connection:', error.message);
      // Still remove from active connections even if error
      this.activeConnections.delete(sftp);
    }
  }

  async cleanupAllConnections() {
    console.log('Cleaning up all SFTP connections...');
    const connections = Array.from(this.activeConnections);
    
    for (const sftp of connections) {
      try {
        await this.closeSFTPConnection(sftp);
      } catch (error) {
        console.warn('Error cleaning up connection:', error.message);
      }
    }
    
    console.log(`Cleaned up ${connections.length} SFTP connections`);
  }

  async cleanupOldSFTPArchives(daysToKeep = 365) {
    let sftp = null;
    
    try {
      sftp = await this.createNewSFTPConnection();

      const archiveDir = process.env.SFTP_ARCHIVE_PATH || `${this.remoteDir}/archive`;
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);
      const cutoffTimestamp = cutoffDate.getTime();

      console.log(`Cleaning up SFTP archive files older than ${cutoffDate.toISOString()} (${daysToKeep} days)...`);

      try {
        const files = await sftp.list(archiveDir);
        let deletedCount = 0;
        let keptCount = 0;

        for (const file of files) {
          if (file.type === '-' && file.name.includes('.processed-')) {
            const fileTimestamp = new Date(file.modifyTime * 1000).getTime();

            if (fileTimestamp < cutoffTimestamp) {
              try {
                console.log(`Deleting old SFTP archive (${daysToKeep} days+): ${file.name} (modified: ${new Date(file.modifyTime * 1000).toISOString()})`);
                await sftp.delete(`${archiveDir}/${file.name}`);
                deletedCount++;
              } catch (deleteError) {
                console.warn(`Could not delete old SFTP archive ${file.name}:`, deleteError.message);
              }
            } else {
              keptCount++;
            }
          }
        }

        console.log(`SFTP Archive cleanup: Deleted ${deletedCount} files, kept ${keptCount} files`);

      } catch (error) {
        console.warn(`Could not list SFTP archive directory: ${error.message}`);
      }

      await this.closeSFTPConnection(sftp);
    } catch (error) {
      console.error('Failed to cleanup old SFTP archives:', error.message);
      if (sftp) {
        await this.closeSFTPConnection(sftp).catch(() => {});
      }
    }
  }

  cleanupOldLocalFiles(daysToKeep = 30) {
    try {
      console.log(`Cleaning up local processed files older than ${daysToKeep} days...`);

      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);

      // Cleanup downloads directory
      if (fs.existsSync(this.localDir)) {
        const files = fs.readdirSync(this.localDir);
        let deletedCount = 0;

        files.forEach(file => {
          const filePath = path.join(this.localDir, file);
          try {
            const stats = fs.statSync(filePath);
            if (stats.mtime < cutoffDate) {
              fs.unlinkSync(filePath);
              console.log(`Deleted old local file: ${file}`);
              deletedCount++;
            }
          } catch (err) {
            console.warn(`Could not delete local file ${file}:`, err.message);
          }
        });

        console.log(`Local downloads cleanup: Deleted ${deletedCount} files`);
      }

      // Cleanup processed directory
      if (fs.existsSync(this.processedDir)) {
        const files = fs.readdirSync(this.processedDir);
        let deletedCount = 0;

        files.forEach(file => {
          const filePath = path.join(this.processedDir, file);
          try {
            const stats = fs.statSync(filePath);
            if (stats.mtime < cutoffDate) {
              fs.unlinkSync(filePath);
              console.log(`Deleted old processed file: ${file}`);
              deletedCount++;
            }
          } catch (err) {
            console.warn(`Could not delete processed file ${file}:`, err.message);
          }
        });

        console.log(`Local processed cleanup: Deleted ${deletedCount} files`);
      }

    } catch (error) {
      console.error('Failed to cleanup old local files:', error.message);
    }
  }

  moveToProcessedDirectory(fileInfo) {
    try {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').split('.')[0];
      const processedFileName = `processed_${timestamp}_${path.basename(fileInfo.name)}`;
      const processedPath = path.join(this.processedDir, processedFileName);

      // Create a metadata file with processing info
      const metadata = {
        originalFile: fileInfo.name,
        processedAt: new Date().toISOString(),
        recordCount: fileInfo.recordCount || 0,
        successCount: fileInfo.successCount || 0,
        errorCount: fileInfo.errorCount || 0,
        folder: fileInfo.folder,
        remotePath: fileInfo.remotePath,
        archiveInfo: fileInfo.archiveInfo || null,
        retentionDays: this.localRetentionDays
      };

      const metadataFileName = `metadata_${timestamp}_${path.basename(fileInfo.name).replace('.enc', '.json')}`;
      const metadataPath = path.join(this.processedDir, metadataFileName);

      fs.writeFileSync(metadataPath, JSON.stringify(metadata, null, 2));
      console.log(`Saved metadata for processed file: ${metadataFileName}`);

    } catch (error) {
      console.warn('Could not move file to processed directory:', error.message);
    }
  }

  cleanupLocalFiles(fileInfo) {
    try {
      if (fileInfo.localPath && fs.existsSync(fileInfo.localPath)) {
        fs.unlinkSync(fileInfo.localPath);
        console.log(`Cleaned up encrypted file: ${path.basename(fileInfo.localPath)}`);
      }
      if (fileInfo.decryptedPath && fs.existsSync(fileInfo.decryptedPath)) {
        fs.unlinkSync(fileInfo.decryptedPath);
        console.log(`Cleaned up decrypted file: ${path.basename(fileInfo.decryptedPath)}`);
      }
    } catch (error) {
      console.warn('Could not clean up local files:', error.message);
    }
  }

  async triggerSFTPProcessing() {
    return await this.fetchAndProcessEncryptedFiles();
  }

  // Static methods for external coordination
  static requestShutdown() {
    shutdownRequested = true;
    console.log('Shutdown requested for SFTP service');
  }
  static isProcessing() {
    return isProcessing;
  }

  static async waitForCompletion() {
    const maxWaitTime = 5 * 60 * 1000; // 5 minutes
    const startTime = Date.now();

    while (isProcessing && (Date.now() - startTime) < maxWaitTime) {
      console.log('Waiting for SFTP processing to complete...');
      await new Promise(resolve => setTimeout(resolve, 5000));
    }

    if (isProcessing) {
      console.log('Max wait time exceeded. SFTP processing may still be running.');
    } else {
      console.log('SFTP processing completed.');
    }
  }

  // New method to manually trigger cleanup
  async triggerCleanup() {
    console.log('Triggering manual cleanup...');

    // Cleanup old SFTP archive files (older than 1 year)
    await this.cleanupOldSFTPArchives(this.archiveRetentionDays);

    // Cleanup old local files (older than 30 days)
    this.cleanupOldLocalFiles(this.localRetentionDays);

    console.log('Cleanup completed.');
  }

  // New method to manually remove files from Agent/Employee folders
  async removeFilesFromSourceFolders() {
    let sftp = null;
    
    try {
      console.log('Connecting to SFTP server to remove files from source folders...');
      sftp = await this.createNewSFTPConnection();
      console.log('Connected to SFTP server');

      // First check which directories actually exist
      const possibleDirectories = [
        `${this.remoteDir}/Agent`,
        `${this.remoteDir}/agent`,
        `${this.remoteDir}/Employee`,
        `${this.remoteDir}/employee`
      ];

      let totalDeleted = 0;

      for (const dirPath of possibleDirectories) {
        try {
          // Check if directory exists
          await sftp.list(dirPath);
          console.log(`✓ Directory exists: ${dirPath}`);
          
          // Directory exists, list files
          const files = await sftp.list(dirPath);
          const encFiles = files.filter(file =>
            file.type === '-' && file.name.toLowerCase().endsWith('.enc')
          );

          if (encFiles.length > 0) {
            console.log(`Found ${encFiles.length} .enc files in ${dirPath} to delete`);

            for (const file of encFiles) {
              try {
                const filePath = `${dirPath}/${file.name}`;
                await sftp.delete(filePath);
                console.log(`Deleted: ${file.name} from ${dirPath}`);
                totalDeleted++;
              } catch (deleteError) {
                console.error(`Failed to delete ${file.name} from ${dirPath}:`, deleteError.message);
              }
            }
          } else {
            console.log(`No .enc files found in ${dirPath}`);
          }
        } catch (error) {
          if (error.code === 2) { // No such file or directory
            console.log(`✗ Directory does not exist: ${dirPath}`);
          } else {
            console.warn(`Could not access directory ${dirPath}:`, error.message);
          }
        }
      }

      console.log(`Total files deleted from source folders: ${totalDeleted}`);
      await this.closeSFTPConnection(sftp);

      return {
        success: true,
        totalDeleted: totalDeleted,
        message: `Deleted ${totalDeleted} files from Agent/Employee folders`
      };

    } catch (error) {
      console.error('Failed to remove files from source folders:', error.message);
      if (sftp) {
        await this.closeSFTPConnection(sftp).catch(() => {});
      }
      return {
        success: false,
        error: error.message,
        totalDeleted: 0
      };
    }
  }
}

// Create the instance
const sftpServiceInstance = new SFTPService();

// Export the instance
module.exports = sftpServiceInstance;


