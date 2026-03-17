const errorHandler = (err, req, res, next) => {
  console.error("🔥 Internal Error:", err); // Log full error internally

  let statusCode = err.statusCode || 500;
  let message = "Something went wrong. Please try again later.";

  // Known errors
  if (err.name === "SequelizeValidationError") {
    statusCode = 400;
    message = "Invalid input data.";
  }

  if (err.name === "JsonWebTokenError") {
    statusCode = 401;
    message = "Invalid or expired token.";
  }

  if (err.code === "23505") { // Postgres duplicate
    statusCode = 409;
    message = "Duplicate entry not allowed.";
  }

  res.status(statusCode).json({
    success: false,
    message
  });
};

module.exports = errorHandler;
