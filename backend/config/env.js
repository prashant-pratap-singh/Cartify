// Central place for reading and validating environment configuration.
// Required variables make the process exit at boot instead of failing on the
// first request that happens to need them.

const REQUIRED = ['MONGO_URI', 'JWT_SECRET'];

const isProduction = () => process.env.NODE_ENV === 'production';
const isTest = () => process.env.NODE_ENV === 'test';

function validateEnv() {
  const missing = REQUIRED.filter((key) => !process.env[key]);
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
  if (isProduction() && process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters in production');
  }

  const warnings = [];
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
    warnings.push('RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET not set: checkout will return 503');
  }
  if (!process.env.RAZORPAY_WEBHOOK_SECRET) {
    warnings.push('RAZORPAY_WEBHOOK_SECRET not set: the payment webhook is disabled');
  }
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    warnings.push(
      isProduction()
        ? 'EMAIL_USER / EMAIL_PASS not set: registration cannot send verification codes'
        : 'EMAIL_USER / EMAIL_PASS not set: emails (including verification codes) are logged to the console'
    );
  }
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    warnings.push('Cloudinary not configured: image uploads disabled (image URLs still work)');
  }
  return warnings;
}

// Allowed browser origins for CORS. FRONTEND_URL may be a comma-separated list.
function allowedOrigins() {
  const configured = (process.env.FRONTEND_URL || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const dev = isProduction() ? [] : ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://localhost:5173'];
  return [...new Set([...configured, ...dev])];
}

module.exports = { validateEnv, allowedOrigins, isProduction, isTest };
