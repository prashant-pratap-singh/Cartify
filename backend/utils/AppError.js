// An error that carries an HTTP status and an optional machine-readable code.
// Throw it from controllers/services; the error middleware turns it into JSON.
class AppError extends Error {
  constructor(status, message, code, details) {
    super(message);
    this.status = status;
    if (code) this.code = code;
    if (details) this.details = details;
  }
}

module.exports = AppError;
