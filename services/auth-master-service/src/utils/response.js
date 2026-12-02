class AppError extends Error {
  constructor(statusCode, message, code = 'APP_ERROR', errors = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.errors = errors;
  }
}

function sendSuccess(res, statusCode, message, data = null) {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
    errors: null
  });
}

module.exports = { AppError, sendSuccess };
