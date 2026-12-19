const User = require('../models/User');
const AppError = require('../utils/AppError');
const { verifyToken } = require('../utils/token');

const protect = async (req, res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw new AppError(401, 'Not authorized, no token', 'UNAUTHORIZED');
  }

  let decoded;
  try {
    decoded = verifyToken(token);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw new AppError(401, 'Your session has expired, please log in again', 'TOKEN_EXPIRED');
    }
    throw new AppError(401, 'Not authorized, token failed', 'UNAUTHORIZED');
  }

  const user = await User.findById(decoded.id).select('+passwordChangedAt');
  if (!user) throw new AppError(401, 'Account no longer exists', 'UNAUTHORIZED');

  // Tokens issued before a password change are no longer valid.
  if (user.passwordChangedAt && decoded.iat * 1000 < user.passwordChangedAt.getTime()) {
    throw new AppError(401, 'Your password was changed, please log in again', 'TOKEN_EXPIRED');
  }
  if (!user.isVerified) {
    throw new AppError(403, 'Please verify your email address', 'EMAIL_NOT_VERIFIED');
  }

  req.user = user;
  next();
};

module.exports = { protect };
