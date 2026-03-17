const CryptoJS = require("crypto-js");
const dotenv = require("dotenv");
dotenv.config();
const SECRET_KEY = process.env.SECRET_KEY;

if (!SECRET_KEY) {
  throw new Error("❌ SECRET_KEY is missing in environment variables");
}

const encryptData = (data) => {

  try {
    const iv = CryptoJS.lib.WordArray.random(16);

    const encrypted = CryptoJS.AES.encrypt(
      JSON.stringify(data),
      CryptoJS.enc.Utf8.parse(SECRET_KEY),
      {
        iv,
        mode: CryptoJS.mode.CBC,
        padding: CryptoJS.pad.Pkcs7
      }
    );

    return {
      iv: CryptoJS.enc.Base64.stringify(iv),
      payload: encrypted.toString()
    };
  } catch (error) {
    console.error("Encryption failed:", error);
    throw error;
  }
};

const decryptData = (encryptedData) => {
         
  try {
    if (!encryptedData?.iv || !encryptedData?.payload) {
      throw new Error("Invalid encrypted payload");
    }

    const iv = CryptoJS.enc.Base64.parse(encryptedData.iv);
    const decrypted = CryptoJS.AES.decrypt(
      encryptedData.payload,
      CryptoJS.enc.Utf8.parse(SECRET_KEY),
      {
        iv,
        mode: CryptoJS.mode.CBC,
        padding: CryptoJS.pad.Pkcs7
      }
    );

    const decryptedText = decrypted.toString(CryptoJS.enc.Utf8);

    if (!decryptedText) {
      throw new Error("Decryption failed or wrong key");
    }

    return JSON.parse(decryptedText);
  } catch (error) {
    console.error("Decryption failed:", error);
    throw error;
  }
};

module.exports = {
  encryptData,
  decryptData
};
