const crypto = require('crypto');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const sendEmail = require('../utils/sendEmail');
const escapeHtml = require('../utils/escapeHtml');

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 60 * 1000;
const SEND_WINDOW_MS = 60 * 60 * 1000;
const MAX_SENDS_PER_WINDOW = 5;

const generateOtp = () => crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');

// Keyed hash: a leaked database alone is not enough to brute-force codes offline.
const hashOtp = (userId, otp) =>
  crypto.createHmac('sha256', process.env.JWT_SECRET).update(`email-otp:${userId}:${otp}`).digest('hex');

function safeEqualHex(a, b) {
  const ba = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

/**
 * Generate, store and email a new verification code.
 * Enforces a per-account resend cooldown and an hourly send cap.
 * @param {string} userId
 */
async function issueOtp(userId) {
  const user = await User.findById(userId).select('+emailOtp');
  if (!user) throw new AppError(404, 'Account not found');
  if (user.isVerified) throw new AppError(400, 'Email is already verified', 'ALREADY_VERIFIED');

  const now = Date.now();
  const state = user.emailOtp || {};

  if (state.lastSentAt && now - state.lastSentAt.getTime() < RESEND_COOLDOWN_MS) {
    const retryAfter = Math.ceil((RESEND_COOLDOWN_MS - (now - state.lastSentAt.getTime())) / 1000);
    throw new AppError(429, `Please wait ${retryAfter}s before requesting another code`, 'OTP_COOLDOWN', { retryAfter });
  }

  const windowActive = state.sendWindowStart && now - state.sendWindowStart.getTime() < SEND_WINDOW_MS;
  const sendCount = windowActive ? state.sendCount || 0 : 0;
  if (sendCount >= MAX_SENDS_PER_WINDOW) {
    const retryAfter = Math.ceil((SEND_WINDOW_MS - (now - state.sendWindowStart.getTime())) / 1000);
    throw new AppError(429, 'Too many codes requested. Please try again later', 'OTP_SEND_LIMIT', { retryAfter });
  }

  const otp = generateOtp();
  user.emailOtp = {
    hash: hashOtp(user._id, otp),
    expiresAt: new Date(now + OTP_TTL_MS),
    attempts: 0,
    lastSentAt: new Date(now),
    sendWindowStart: windowActive ? state.sendWindowStart : new Date(now),
    sendCount: sendCount + 1,
  };
  await user.save();

  try {
    await deliver(user, otp);
  } catch (err) {
    // Delivery failed: don't make the user wait out a cooldown for a code
    // they never received.
    await User.updateOne({ _id: user._id }, { $unset: { 'emailOtp.lastSentAt': 1 } });
    throw err;
  }
}

function deliver(user, otp) {
  return sendEmail({
    email: user.email,
    subject: 'Your Cartify verification code',
    text: `Your Cartify verification code is ${otp}. It expires in 10 minutes.`,
    message: `
      <h2>Verify your email</h2>
      <p>Hi ${escapeHtml(user.name)},</p>
      <p>Your Cartify verification code is:</p>
      <p style="font-size:28px;font-weight:700;letter-spacing:6px">${otp}</p>
      <p>It expires in 10 minutes. If you didn't create a Cartify account, you can ignore this email.</p>
    `,
  });
}

/**
 * Check a code and mark the account verified.
 * The attempt counter is incremented atomically *before* comparing, so
 * parallel guesses can never exceed MAX_ATTEMPTS.
 */
async function verifyOtp(userId, otp) {
  const user = await User.findOneAndUpdate(
    { _id: userId, isVerified: false, 'emailOtp.hash': { $exists: true }, 'emailOtp.attempts': { $lt: MAX_ATTEMPTS } },
    { $inc: { 'emailOtp.attempts': 1 } },
    { returnDocument: 'after' }
  ).select('+emailOtp');

  if (!user) {
    const existing = await User.findById(userId).select('+emailOtp');
    if (existing?.isVerified) throw new AppError(400, 'Email is already verified', 'ALREADY_VERIFIED');
    if (existing?.emailOtp?.hash && existing.emailOtp.attempts >= MAX_ATTEMPTS) {
      throw new AppError(429, 'Too many incorrect attempts. Request a new code', 'OTP_LOCKED');
    }
    throw new AppError(400, 'Invalid or expired code', 'OTP_INVALID');
  }

  if (user.emailOtp.expiresAt.getTime() < Date.now()) {
    throw new AppError(400, 'This code has expired. Request a new one', 'OTP_EXPIRED');
  }

  if (!safeEqualHex(user.emailOtp.hash, hashOtp(user._id, otp))) {
    const remaining = MAX_ATTEMPTS - user.emailOtp.attempts;
    if (remaining <= 0) throw new AppError(429, 'Too many incorrect attempts. Request a new code', 'OTP_LOCKED');
    throw new AppError(400, `Incorrect code. ${remaining} attempt${remaining === 1 ? '' : 's'} left`, 'OTP_INVALID', { remaining });
  }

  const verified = await User.findOneAndUpdate(
    { _id: user._id },
    { $set: { isVerified: true }, $unset: { emailOtp: 1 } },
    { returnDocument: 'after' }
  );
  return verified;
}

module.exports = {
  issueOtp,
  verifyOtp,
  OTP_TTL_MS,
  MAX_ATTEMPTS,
  RESEND_COOLDOWN_MS,
  MAX_SENDS_PER_WINDOW,
};
