const bcrypt = require('bcryptjs');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const v = require('../utils/validate');
const { authPayload } = require('../utils/token');
const { issueOtp, verifyOtp } = require('../services/otpService');

const BCRYPT_ROUNDS = 12;

// Send a code but don't let a cooldown/limit error mask the main response:
// the client can always ask again through /resend-otp.
async function issueOtpIfAllowed(userId) {
  try {
    await issueOtp(userId);
    return true;
  } catch (err) {
    if (err.status === 429) return false;
    throw err;
  }
}

const registerUser = async (req, res) => {
  const name = v.string(req.body.name, 'Name', { max: 80 });
  const email = v.email(req.body.email);
  const password = v.password(req.body.password);

  const existing = await User.findOne({ email });
  if (existing && existing.isVerified) {
    throw new AppError(409, 'An account with this email already exists', 'EMAIL_IN_USE');
  }

  const hashed = await bcrypt.hash(password, BCRYPT_ROUNDS);
  let user;
  if (existing) {
    // Unverified account: whoever proves ownership of the inbox wins, so
    // re-registering simply replaces the unconfirmed details.
    existing.name = name;
    existing.password = hashed;
    user = await existing.save();
  } else {
    user = await User.create({ name, email, password: hashed });
  }

  await issueOtpIfAllowed(user._id);

  res.status(201).json({
    message: 'Account created. Enter the verification code we emailed you.',
    email: user.email,
    requiresVerification: true,
  });
};

const verifyEmail = async (req, res) => {
  const email = v.email(req.body.email);
  const otp = v.string(req.body.otp, 'Code', { min: 6, max: 6 });
  if (!/^\d{6}$/.test(otp)) throw v.bad('Code must be 6 digits');

  const user = await User.findOne({ email });
  if (!user) throw new AppError(400, 'Invalid or expired code', 'OTP_INVALID');

  const verified = await verifyOtp(user._id, otp);
  res.json(authPayload(verified));
};

const resendOtp = async (req, res) => {
  const email = v.email(req.body.email);
  const user = await User.findOne({ email });
  // Same response whether or not an unverified account exists.
  if (user && !user.isVerified) await issueOtp(user._id);
  res.json({ message: 'If that account is awaiting verification, a new code has been sent.' });
};

const loginUser = async (req, res) => {
  const email = v.email(req.body.email);
  if (typeof req.body.password !== 'string' || !req.body.password) throw v.bad('Password is required');

  const user = await User.findOne({ email }).select('+password');
  const ok = user && (await bcrypt.compare(req.body.password, user.password));
  if (!ok) throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');

  if (!user.isVerified) {
    await issueOtpIfAllowed(user._id);
    throw new AppError(403, 'Please verify your email. We sent you a code.', 'EMAIL_NOT_VERIFIED', { email: user.email });
  }

  res.json(authPayload(user));
};

const getMe = async (req, res) => {
  res.json(req.user);
};

const updateMe = async (req, res) => {
  const name = v.string(req.body.name, 'Name', { max: 80 });
  req.user.name = name;
  await req.user.save();
  res.json(req.user);
};

const changePassword = async (req, res) => {
  if (typeof req.body.currentPassword !== 'string' || !req.body.currentPassword) {
    throw v.bad('Current password is required');
  }
  const newPassword = v.password(req.body.newPassword, 'New password');
  if (newPassword === req.body.currentPassword) {
    throw v.bad('Choose a password different from your current one');
  }

  const user = await User.findById(req.user._id).select('+password');
  if (!(await bcrypt.compare(req.body.currentPassword, user.password))) {
    throw new AppError(400, 'Current password is incorrect', 'INVALID_CREDENTIALS');
  }

  user.password = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  // One second back so the token issued below (iat in whole seconds) stays valid.
  user.passwordChangedAt = new Date(Date.now() - 1000);
  await user.save();

  res.json(authPayload(user));
};

const getUsers = async (req, res) => {
  const users = await User.find({}).sort({ createdAt: -1 });
  res.json(users);
};

module.exports = {
  registerUser,
  verifyEmail,
  resendOtp,
  loginUser,
  getMe,
  updateMe,
  changePassword,
  getUsers,
};
