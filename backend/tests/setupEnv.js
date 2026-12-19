// Runs before every test file (jest "setupFiles").
// Only test-only values here; no real credentials are ever needed by the suite.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-that-is-long-enough-123456';
process.env.RAZORPAY_KEY_ID = 'rzp_test_suite_key';
process.env.RAZORPAY_KEY_SECRET = 'test_razorpay_secret';
process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret';
delete process.env.EMAIL_USER;
delete process.env.EMAIL_PASS;
delete process.env.CLOUDINARY_CLOUD_NAME;
delete process.env.CLOUDINARY_API_KEY;
delete process.env.CLOUDINARY_API_SECRET;
