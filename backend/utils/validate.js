// Small input validators. Each returns a clean value or throws a 400 AppError.
// Strict type checks matter: they stop objects like {"$gt": ""} from reaching
// MongoDB queries (NoSQL operator injection).
const mongoose = require('mongoose');
const AppError = require('./AppError');

const bad = (message) => new AppError(400, message, 'VALIDATION_ERROR');
const isMissing = (v) => v === undefined || v === null || v === '';

function string(value, field, { min = 1, max = 200, required = true } = {}) {
  if (isMissing(value)) {
    if (required) throw bad(`${field} is required`);
    return undefined;
  }
  if (typeof value !== 'string') throw bad(`${field} must be text`);
  const s = value.trim();
  if (required && s.length === 0) throw bad(`${field} is required`);
  if (s.length < min) throw bad(`${field} must be at least ${min} characters`);
  if (s.length > max) throw bad(`${field} must be at most ${max} characters`);
  return s;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function email(value, field = 'Email') {
  const s = string(value, field, { max: 254 }).toLowerCase();
  if (!EMAIL_RE.test(s)) throw bad('Please enter a valid email address');
  return s;
}

function password(value, field = 'Password') {
  if (typeof value !== 'string' || value.length === 0) throw bad(`${field} is required`);
  if (value.length < 8) throw bad(`${field} must be at least 8 characters`);
  if (value.length > 128) throw bad(`${field} must be at most 128 characters`);
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) throw bad(`${field} must contain a letter and a number`);
  return value;
}

// Accepts numbers or numeric strings (multipart form fields arrive as strings).
function number(value, field, { min = -Infinity, max = Infinity, integer = false, required = true } = {}) {
  if (isMissing(value)) {
    if (required) throw bad(`${field} is required`);
    return undefined;
  }
  if (typeof value !== 'number' && typeof value !== 'string') throw bad(`${field} must be a number`);
  const n = typeof value === 'number' ? value : Number(value.trim());
  if (!Number.isFinite(n)) throw bad(`${field} must be a number`);
  if (integer && !Number.isInteger(n)) throw bad(`${field} must be a whole number`);
  if (n < min) throw bad(`${field} must be at least ${min}`);
  if (n > max) throw bad(`${field} must be at most ${max}`);
  return n;
}

function objectId(value, field = 'id') {
  if (typeof value !== 'string' || !mongoose.isValidObjectId(value) || !/^[a-f\d]{24}$/i.test(value)) {
    throw bad(`Invalid ${field}`);
  }
  return value;
}

function oneOf(value, field, allowed, { required = true } = {}) {
  if (isMissing(value)) {
    if (required) throw bad(`${field} is required`);
    return undefined;
  }
  if (!allowed.includes(value)) throw bad(`${field} must be one of: ${allowed.join(', ')}`);
  return value;
}

// ISO 8601 date (YYYY-MM-DD) or date-time. Returns a Date.
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2})?)?$/;
function date(value, field, { required = true } = {}) {
  if (isMissing(value)) {
    if (required) throw bad(`${field} is required`);
    return undefined;
  }
  if (typeof value !== 'string' || !ISO_DATE_RE.test(value)) throw bad(`${field} must be a date (YYYY-MM-DD)`);
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw bad(`${field} must be a valid date`);
  return d;
}

module.exports = { string, email, password, number, objectId, oneOf, date, bad };
