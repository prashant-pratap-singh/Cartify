const { rateLimit } = require('express-rate-limit');
const { isTest } = require('../config/env');

// IP-based limits. Disabled under NODE_ENV=test so the suite can exercise the
// endpoints freely; per-account limits (e.g. OTP resend) live in the services
// and are tested directly.
const make = (windowMs, limit, message) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => isTest(),
    message: { message },
  });

const apiLimiter = make(15 * 60 * 1000, 600, 'Too many requests, please try again later');
const authLimiter = make(15 * 60 * 1000, 20, 'Too many attempts, please try again in a few minutes');

module.exports = { apiLimiter, authLimiter };
