// Must run after `protect`. Authenticated but not an admin -> 403 Forbidden.
const admin = (req, res, next) => {
  if (req.user && req.user.role === 'admin') return next();
  res.status(403).json({ message: 'Not authorized as an admin', code: 'FORBIDDEN' });
};

module.exports = { admin };
