const bcrypt = require('bcryptjs');
const User = require('../../models/User');
const { generateToken } = require('../../utils/token');

let seq = 0;

// Create a verified user directly in the DB (fast path for non-auth tests).
async function createUser(overrides = {}) {
  seq += 1;
  const password = overrides.password || 'Password123';
  const user = await User.create({
    name: overrides.name || `User ${seq}`,
    email: overrides.email || `user${seq}@example.com`,
    password: await bcrypt.hash(password, 4),
    role: overrides.role || 'user',
    isVerified: overrides.isVerified ?? true,
  });
  return { user, password, token: generateToken(user._id), auth: `Bearer ${generateToken(user._id)}` };
}

const createAdmin = (overrides = {}) => createUser({ ...overrides, role: 'admin' });

module.exports = { createUser, createAdmin };
