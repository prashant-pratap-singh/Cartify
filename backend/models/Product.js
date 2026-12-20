const mongoose = require('mongoose');

const productSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, required: true, trim: true, maxlength: 5000 },
  price: { type: Number, required: true, min: 0 },
  category: { type: String, required: true, trim: true, maxlength: 60 },
  stock: {
    type: Number,
    required: true,
    min: 0,
    validate: { validator: Number.isInteger, message: 'Stock must be a whole number' },
  },
  imageUrl: { type: String, required: true },
  // Set when the image was uploaded to Cloudinary, so it can be cleaned up.
  imagePublicId: { type: String },
  ratings: { type: Number, default: 0 },
  numReviews: { type: Number, default: 0 },
}, { timestamps: true });

productSchema.index({ category: 1, createdAt: -1 });
productSchema.index({ price: 1 });
productSchema.index({ createdAt: -1 });
productSchema.index({ ratings: -1 });
productSchema.index({ stock: 1, _id: 1 });

module.exports = mongoose.model('Product', productSchema);
