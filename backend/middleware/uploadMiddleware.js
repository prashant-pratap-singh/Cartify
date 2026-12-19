const multer = require('multer');
const AppError = require('../utils/AppError');

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

// Kept in memory and streamed to Cloudinary: nothing is written to local disk.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 20 },
  fileFilter(req, file, cb) {
    if (ALLOWED.includes(file.mimetype)) return cb(null, true);
    cb(new AppError(400, 'Image must be a JPEG, PNG, WebP or GIF file', 'INVALID_IMAGE'));
  },
});

module.exports = { uploadImage: upload.single('image') };
