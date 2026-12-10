class AppError extends Error {
  constructor(statusCode, message, code = 'APP_ERROR', errors = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.errors = errors;
  }
}

function sendSuccess(res, statusCode, message, data = null, meta = null) {
  const body = {
    success: true,
    message,
    data,
    errors: null
  };
  if (meta) {
    body.meta = meta;
  }
  return res.status(statusCode).json(body);
}

module.exports = { AppError, sendSuccess };
