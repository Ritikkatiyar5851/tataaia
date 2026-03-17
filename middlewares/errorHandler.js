/*const errorHandler = (err, req, res, next) => {
  console.error("🔥 Internal Error:", err);

  let statusCode = err.statusCode || 500;
  let message = "Something went wrong. Please try again later.";
console.log(statusCode)
  // Sequelize validation error
  if (err.name === "SequelizeValidationError") {
    statusCode = 400;
    message = "Invalid input data.";
  }

  // Duplicate key (Postgres)
  if (err.original?.code === "23505") {
    statusCode = 409;
    message = "Duplicate record already exists.";
  }

  // JWT errors
  if (err.name === "JsonWebTokenError") {
    statusCode = 401;
    message = "Invalid or expired token.";
  }

  // CORS error
  if (err.message === "Blocked by CORS") {
    statusCode = 403;
    message = "Access denied.";
  }
   if (err.statusCode == 500) {
    statusCode = 500;
    message = "internal server error";
  }

  res.status(statusCode).json({
    success: false,
    message
  });
};

module.exports = errorHandler;
*/


const errorHandler = (err, req, res, next) => {

   let statusCode = err.statusCode || 500;
   let message = err.message || "Something went wrong";

   // ================= JWT Errors =================
   if (err.name === "JsonWebTokenError") {
      statusCode = 401;
      message = "Invalid token";
   }

   if (err.name === "TokenExpiredError") {
      statusCode = 401;
      message = "Token expired";
   }

   // ================= Sequelize Errors =================
   if (err.name === "SequelizeValidationError") {
      statusCode = 400;
      message = err.errors.map(e => e.message).join(", ");
   }

   if (err.name === "SequelizeUniqueConstraintError") {
      statusCode = 400;
      message = "Duplicate entry not allowed";
   }

   // ================= Default Production Mask =================
   const productionMessage = {
      400: "Bad Request",
      401: "Unauthorized access",
      403: "Forbidden",
      404: "Resource not found",
      409: "Conflict occurred",
      422: "Validation failed",
      429: "Too many requests",
      500: "Internal server error"
   };

   // 🔐 Logging
   if (process.env.NODE_ENV === "production") {
      console.error("🔥 Error:", message);
   } else {
      console.error("🔥 Full Error:", err);
   }

   res.status(statusCode).json({
      success: false,
      statusCode,
      message:
         process.env.NODE_ENV === "production"
            ? productionMessage[statusCode] || "Something went wrong"
            : message
   });
};

module.exports = errorHandler;

