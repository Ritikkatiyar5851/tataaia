const crypto = require('crypto');
module.exports = function generateHexId() {
  return crypto.randomBytes(12).toString('hex');
};
