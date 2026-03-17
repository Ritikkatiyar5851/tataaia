
const express = require("express");
const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
const cors = require("cors");
const compression = require("compression");
const WebSocket = require("ws");
const http = require("http");
const dotenv = require("dotenv");
const path = require("path");
const cron = require("node-cron");
const helmet = require("helmet");
const { Mutex } = require("async-mutex");
const rateLimit = require("express-rate-limit");
const { ipKeyGenerator } = require("express-rate-limit");
const errorHandler = require("./middlewares/errorHandler");

dotenv.config();
process.env.NODE_OPTIONS ||= "--max-old-space-size=4096";

const { sequelize } = require("./models");
const userRoutes = require("./routes/route");
const SFTPService = require("./config/sftpService");

const allowedOrigins = [
  "http://localhost:8080",
  "https://elementor.taction.in",
  "https://app.tataaiapartner.com",
  "http://localhost:8082",
  "http://localhost:8081",
  "http://localhost:8083",
];

const allowedMethods = ["GET", "POST", "PUT", "PATCH", "DELETE"];

const allowedRedirectHosts = [
  "newsletter.tataaia.com",
  "elementor.taction.in",
  "http://localhost:8080",
  "http://localhost:8082",
  "http://localhost:8081",
  "http://localhost:8083",
];

function isSafeRedirectUrl(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    return allowedRedirectHosts.includes(parsed.hostname);
  } catch {
    return false;
  }
}

app.use(helmet({
  frameguard: { action: "deny" },
 // contentSecurityPolicy: false,
   contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        frameAncestors: ["'none'"],   // 🔐 blocks all framing
      },
    },
  crossOriginResourcePolicy: { policy: "same-site" },
  crossOriginOpenerPolicy: { policy: "same-origin" },
  referrerPolicy: { policy: "strict-origin-when-cross-origin" }
}));

app.use((req, res, next) => {
  if (req.secure || req.headers["x-forwarded-proto"] === "https") {
    res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  }
  next();
});

app.use(cors({
  origin: (origin, cb) => !origin || allowedOrigins.includes(origin) ? cb(null, true) : cb(new Error("Blocked by CORS")),
  methods: allowedMethods,
  allowedHeaders: ["Content-Type", "Authorization", "x-device-id"],
  credentials: true
}));

app.use(compression());
app.use(express.json({ limit: "20mb" }));
app.use(express.urlencoded({ extended: true, limit: "20mb" }));
/*
const apiLimiter = rateLimit({
  windowMs: 60 * 1000, 
  max: 10, 
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: false,
 handler: (req, res) => {
    res.status(429).json({
      success: false,
      message: "Too many requests. Please try after some time"
    });
  }
});
*/
const apiLimiter = rateLimit({
  windowMs: 2 * 1000, 
  max: 10, 
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: false,
keyGenerator: (req) => {
    const deviceId = req.headers["x-device-id"];

    if (deviceId) {
      return deviceId;  
    }

    // 🔥 IPv6 safe fallback
    return ipKeyGenerator(req);
  },

 handler: (req, res) => {
    res.status(429).json({
      success: false,
      message: "Too many requests. Please try after some time"
    });
  }
});

const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateLimit.ipKeyGenerator,
  message: { status: 429, success: false, message: "Too many requests, try again later" }
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateLimit.ipKeyGenerator,
  message: { status: 429, success: false, message: "Too many login attempts, try after 15 minutes" }
});
/*
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    success: false,
    message: "Too many login attempts"
  }
});*/


app.use(globalLimiter);
app.use("/api/v1/login", loginLimiter);

app.use((req, res, next) => {
  const longUrl = req.query?.LongUrl || req.body?.LongUrl;
  if (longUrl && !isSafeRedirectUrl(longUrl)) {
    return res.status(400).json({ success: false, message: "Invalid redirect URL" });
  }
  next();
});

app.get("/r/:code", (req, res) => {
  const redirectMap = {
    login: "https://newsletter.tataaia.com/login",
    partner: "https://elementor.taction.in"
  };

  const target = redirectMap[req.params.code];
  if (!target) return res.sendStatus(404);
  res.redirect(target);
});

app.use("/api/v1", apiLimiter);
app.use("/api/v1", userRoutes);
app.use("/uploads", express.static(path.join(__dirname, "uploads")));
app.use(errorHandler);
const server = http.createServer(app);

new WebSocket.Server({
  server,
  verifyClient: ({ origin }, cb) => cb(allowedOrigins.includes(origin), 403, "Forbidden")
});

const syncMutex = new Mutex();

// cron.schedule("30 1,7,13,17,21 * * *", async () => {
//   if (syncMutex.isLocked()) return;
//   const release = await syncMutex.acquire();
//   try {
//     await SFTPService.triggerSFTPProcessing();
//   } finally {
//     release();
//   }
// });

const PORT = process.env.PORT || 3000;

(async () => {
  try {
    // await sequelize.authenticate();
    // await sequelize.sync({ alter: true });
    //await sequelize.sync({force: false})
    // await sequelize.sync()
    server.listen(PORT, () => console.log("Server running on", PORT));
  } catch (e) {
    console.error("Startup failed", e);
    process.exit(1);

  }
})();

