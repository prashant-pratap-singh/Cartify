const cloudinary = require('cloudinary').v2;

// Environment is loaded once by index.js; reading it here at require time
// would also leak a developer's real .env into the test suite.
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

const isCloudinaryConfigured = () =>
  Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);

module.exports = cloudinary;
module.exports.isCloudinaryConfigured = isCloudinaryConfigured;
