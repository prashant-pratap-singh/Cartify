const jwt = require('jsonwebtoken');

const generateToken = (id) =>
  jwt.sign({ id: String(id) }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });

const verifyToken = (token) => jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });

// Shape returned to the client after login / verification.
const authPayload = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  token: generateToken(user._id),
});

module.exports = { generateToken, verifyToken, authPayload };
