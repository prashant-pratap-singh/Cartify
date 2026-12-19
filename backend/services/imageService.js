const cloudinary = require('../config/cloudinary');
const AppError = require('../utils/AppError');
const { isTest } = require('../config/env');

const FOLDER = 'cartify/products';

/** Upload an in-memory image buffer; resolves to { url, publicId }. */
function uploadImage(buffer) {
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

module.exports = { uploadImage, deleteImage };
