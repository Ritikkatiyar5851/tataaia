const crypto = require('crypto');
require('dotenv').config();

// Pre-compute encryption key once
const ENCRYPTION_KEY = Buffer.from(process.env.ENCRYPTION_KEY, 'hex');
const ALGORITHM = 'aes-256-cbc';

// Ultra-fast decrypt function (minimal error handling for maximum speed)
exports.decryptFast = (encryptedText, ivBase64) => {
  const iv = Buffer.from(ivBase64, 'base64');
  const decipher = crypto.createDecipheriv(ALGORITHM, ENCRYPTION_KEY, iv);
  return decipher.update(encryptedText, 'base64', 'utf8') + decipher.final('utf8');
};

// Encryption function (if needed elsewhere)
exports.encrypt = (text) => {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(ALGORITHM, ENCRYPTION_KEY, iv);
  let encrypted = cipher.update(text, 'utf8', 'base64');
  encrypted += cipher.final('base64');
  return {
    iv: iv.toString('base64'),
    data: encrypted
  };
};
exports.decrypt = (encryptedText, ivBase64) => {
  const iv = Buffer.from(ivBase64, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-cbc', ENCRYPTION_KEY, iv);
  let decrypted = decipher.update(encryptedText, 'base64', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
};
const responseCache = new Map();
exports.responseCache = responseCache;
exports.CACHE_TTL = 10000; // 30 seconds
