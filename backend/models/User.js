const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  password: { type: String, required: true, select: false },
  role: { type: String, enum: ['user', 'admin'], default: 'user' },

  // Email verification. Accounts created before verification existed default
  // to unverified and are verified with a code on their next login.
  isVerified: { type: Boolean, default: false },
  emailOtp: {
    type: {
      hash: String, // HMAC of the code; the plain code is never stored
      expiresAt: Date,
      attempts: { type: Number, default: 0 },
      lastSentAt: Date,
      sendWindowStart: Date,
      sendCount: { type: Number, default: 0 },
    },
    select: false,
    default: undefined,
  },

  wishlist: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }], default: [] },

  addresses: {
    type: [new mongoose.Schema({
      fullName: { type: String, required: true },
      phone: { type: String, required: true },
      street: { type: String, required: true },
      city: { type: String, required: true },
      state: { type: String },
      postalCode: { type: String, required: true },
      country: { type: String, required: true },
      isDefault: { type: Boolean, default: false },
    })],
    default: [],
  },

  // Tokens issued before this moment are rejected (set on password change).
  passwordChangedAt: { type: Date, select: false },
}, { timestamps: true });

// Admin user list: newest first, optionally filtered by role.
userSchema.index({ role: 1, createdAt: -1, _id: -1 });
userSchema.index({ createdAt: -1, _id: -1 });

userSchema.set('toJSON', {
  transform(doc, ret) {
    delete ret.password;
    delete ret.emailOtp;
    delete ret.passwordChangedAt;
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('User', userSchema);
