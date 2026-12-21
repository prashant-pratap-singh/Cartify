const cloudinary = require('../config/cloudinary');
const AppError = require('../utils/AppError');
const { isTest } = require('../config/env');

const FOLDER = 'cartify/products';

// The declared Content-Type comes from the client, so check the file's own
// signature too. Only these formats are accepted.
const SIGNATURES = [
  { type: 'jpeg', test: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { type: 'png', test: (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { type: 'gif', test: (b) => b.length > 6 && ['GIF87a', 'GIF89a'].includes(b.subarray(0, 6).toString('ascii')) },
  { type: 'webp', test: (b) => b.length > 12 && b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP' },
];
const sniffImage = (buffer) => SIGNATURES.find((s) => s.test(buffer))?.type;

/** Upload an in-memory image buffer; resolves to { url, publicId }. */
function uploadImage(buffer) {
  if (!Buffer.isBuffer(buffer) || !sniffImage(buffer)) {
    throw new AppError(400, 'Image must be a JPEG, PNG, WebP or GIF file', 'INVALID_IMAGE');
  }
  if (!cloudinary.isCloudinaryConfigured()) {
    throw new AppError(503, 'Image uploads are not configured. Provide an image URL instead.', 'UPLOADS_DISABLED');
  }
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: FOLDER, resource_type: 'image' },
      (err, result) => {
        if (err || !result) return reject(new AppError(502, 'Image upload failed, please try again', 'UPLOAD_FAILED'));
        resolve({ url: result.secure_url, publicId: result.public_id });
      }
    );
    stream.end(buffer);
  });
}

/** Best-effort removal; a failure must not block the product change. */
async function deleteImage(publicId) {
  if (!publicId || !cloudinary.isCloudinaryConfigured()) return;
  try {
    await cloudinary.uploader.destroy(publicId);
  } catch (err) {
    if (!isTest()) console.error(`Could not delete Cloudinary image ${publicId}: ${err.message}`);
  }
}

module.exports = { uploadImage, deleteImage, sniffImage };
