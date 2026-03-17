const { URL } = require("url");
const allowedDomains = require("../config/allowedDomains");

exports.validateAndSanitizeUrl = (inputUrl) => {
  try {
    // Block javascript:, data:, file: etc
    if (!/^https?:\/\//i.test(inputUrl)) {
      throw new Error("Invalid protocol");
    }

    const parsedUrl = new URL(inputUrl);

    // Enforce HTTPS (optional but recommended)
    parsedUrl.protocol = "https:";

    // Remove fragments (#)
    parsedUrl.hash = "";

    const hostname = parsedUrl.hostname.toLowerCase();

    // Check whitelist
    const isAllowed = allowedDomains.some(
      domain => hostname === domain || hostname.endsWith(`.${domain}`)
    );

    if (!isAllowed) {
      throw new Error("Domain not allowed");
    }

    return parsedUrl.toString();
  } catch (err) {
    return null;
  }
};
