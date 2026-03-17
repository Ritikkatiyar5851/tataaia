/*const jwt = require('jsonwebtoken');


module.exports = {
    checkTcken: (req, res, next) => {
        let token = req.get('authorization');
        if (token) {
            token = token.slice(7);
            jwt.verify(token,process.env.JWT_KEY,(err,decoded)=>{
                if(err){
                   res.status(401).json({
                    status:401,
                    success:false,
                    message:'Invalid Token'
                   })
                }else{
                    next();
                }
            });
        } else {
            res.status(400).json({
                status:400,
                success: false,
                message: 'Access denied! unauthorized user '
            })
        }
    }
}





const jwt = require("jsonwebtoken");

module.exports = {
  checkTcken: (req, res, next) => {
    const authHeader = req.headers["authorization"];

    if (!authHeader) {
      return res.status(401).json({
        status: 401,
        success: false,
        message: "Access denied! Token missing"
      });
    }

    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : authHeader.trim();

    jwt.verify(
      token,
      process.env.JWT_KEY,
      {
        algorithms: ["HS256"],     // 🔒 prevents alg:none & confusion attacks
        ignoreExpiration: false
      },
      (err, decoded) => {
        if (err) {
          return res.status(401).json({
            status: 401,
            success: false,
            message: "Invalid or Tampered Token"
          });
        }

        // 🔐 bind real user, never trust client roles
        req.user = {
          id: decoded.id,
          email: decoded.email
        };

        next();
      }
    );
  }
};

*/







const fs = require("fs");
const path = require("path");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const PUBLIC_KEY = fs.readFileSync(path.join(__dirname, "../keys/jwt_public.pem"));
const CryptoJS = require("crypto-js");
/*
module.exports.checkTcken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ message: "Token missing" });
    }

    const token = authHeader.split(" ")[1];

    const decoded = jwt.verify(token, PUBLIC_KEY, {
      algorithms: ["RS256"],
      issuer: "tataaia-newsletter",
      audience: "newsletter-users"
    });

    const userId = decoded.sub;
    if (!userId) {
      return res.status(401).json({ message: "Invalid token payload" });
    }

    const user = await User.findOne({
      where: {
        _id: userId,
        token: token   // 🔥 SINGLE-SESSION ENFORCEMENT
      }
    });

    if (!user) {
      return res.status(401).json({
        message: "Session expired or logged out"
      });
    }

    req.user = {
      id: userId,
      role_id: decoded.role_id,
      role: decoded.role
    };

    next();
  } catch (err) {
    return res.status(401).json({
      message: "Invalid or expired token"
    });
  }
};
*/
const decryptToken = (encryptedToken) => {
  try {
    const bytes = CryptoJS.AES.decrypt(
      encryptedToken,
      process.env.SECRET_KEY
    );
 
    const originalToken = bytes.toString(CryptoJS.enc.Utf8);
 
    return originalToken;
  } catch (error) {
    console.error("Decryption failed:", error);
    return null;
  }
};
module.exports.checkTcken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

/*    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ message: "Token missing" });
    }*/
	if (!authHeader || !authHeader.startsWith("Bearer ")) {
   const error = new Error("Token missing");
   error.statusCode = 401;
   return next(error);
}


    const token = authHeader.split(" ")[1];
   

    const decoded = jwt.verify(decryptToken(token), PUBLIC_KEY, {
      algorithms: ["RS256"],
      issuer: "tataaia-newsletter",
      audience: "newsletter-users"
    });
    const user = await User.findOne({
      where: {
        _id: decoded.sub,
        token: decryptToken(token)
      }
    });
    // console.log(user)
    if (!user) {
      return res.status(401).json({
        message: "Session expired or logged out"
      });
    }

    req.user = user;
    next();

  } catch (err) {
    return res.status(401).json({
      message: "Invalid or expired token"
    });
  }
};

/*
module.exports = {
  checkTcken: async (req, res, next) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({
          success: false,
          message: "Access denied! Token missing"
        });
      }

      const token = authHeader.split(" ")[1];

      const decoded = jwt.verify(token, PUBLIC_KEY, {
        algorithms: ["RS256"],
        issuer: "tataaia-newsletter",
        audience: "newsletter-users"
      });

      // 🔥 MAIN FIX HERE
      const userId = decoded.sub || decoded.id; // 👈 support both

      if (!userId) {
        return res.status(401).json({
          success: false,
          message: "Invalid token payload"
        });
      }

      const user = await User.findOne({
        where: {
          _id: userId,
           token: token           
        }
      });

      if (!user) {
        return res.status(401).json({
          success: false,
          message: "Session expired or logged out"
        });
      }

      req.user = {
        id: userId,
        role_id: decoded.role_id,
        role: decoded.role
      };

      next();
    } catch (err) {
      console.error("JWT middleware error:", err.message);
      return res.status(401).json({
        success: false,
        message: "Invalid or expired token"
      });
    }
  }
};
*/
/*
module.exports = {
  checkTcken: async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Access denied! Token missing"
      });
    }

    const token = authHeader.slice(7).trim();

    try {
      const decoded = jwt.verify(token, PUBLIC_KEY, {
        algorithms: ["RS256"],
        issuer: "tataaia-newsletter",
        audience: "newsletter-users"
      });

      const user = await User.findOne({
      where: {
        _id: decoded.id,
        token: token
      }
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Session expired or logged out"
      });
    }


      // 🔐 bind server-trusted identity only
      req.user = {
        id: decoded.sub,
        role_id: decoded.role_id,
        role: decoded.role
      };

      next();
    } catch (err) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired token", err
      });
    }
  }
};
*/







/*
const jwt = require('jsonwebtoken');


module.exports = {
    checkTcken: (req, res, next) => {
        let token = req.get('authorization');
        if (token) {
            token = token.slice(7);
            jwt.verify(token,process.env.JWT_KEY,(err,decoded)=>{
                if(err){
                   res.status(401).json({
                    status:401,
                    success:false,
                    message:'Invalid Token'
                   })
                }else{
                    next();
                }
            });
        } else {
            res.status(400).json({
                status:400,
                success: false,
                message: 'Access denied! unauthorized user '
            })
        }
    }
}

*/
