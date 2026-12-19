// Promote an existing account to admin (and mark its email verified).
// Usage: npm run make-admin -- someone@example.com
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const User = require('../models/User');

(async () => {
  const email = (process.argv[2] || '').trim().toLowerCase();
  if (!email) {
    console.error('Usage: npm run make-admin -- <email>');
    process.exit(1);
  }
  if (!process.env.MONGO_URI) {
    console.error('MONGO_URI is not set');
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  const user = await User.findOneAndUpdate(
    { email },
    { $set: { role: 'admin', isVerified: true }, $unset: { emailOtp: 1 } },
    { returnDocument: 'after' }
  );
  await mongoose.disconnect();

  if (!user) {
    console.error(`No account found for ${email}. Register first, then run this again.`);
    process.exit(1);
  }
  console.log(`${user.email} is now an admin.`);
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
