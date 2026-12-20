const Product = require('../models/Product');
const User = require('../models/User');
const Review = require('../models/Review');
const AppError = require('../utils/AppError');
const v = require('../utils/validate');
const { pagination, paged, escapeRegex } = require('../utils/query');
const { uploadImage, deleteImage } = require('../services/imageService');

// Every sort ends with the unique _id: MongoDB does not order ties, so
// without it skip/limit pagination can repeat or skip products.
const SORTS = {
  newest: { createdAt: -1, _id: -1 },
  price_asc: { price: 1, createdAt: -1, _id: -1 },
  price_desc: { price: -1, createdAt: -1, _id: -1 },
  rating: { ratings: -1, numReviews: -1, _id: -1 },
  name: { name: 1, _id: 1 },
  stock_asc: { stock: 1, _id: 1 },
  stock_desc: { stock: -1, _id: -1 },
};
const MAX_LIMIT = 48;

const getProducts = async (req, res) => {
  const q = req.query;
  const filter = {};

  const search = v.string(q.search, 'search', { required: false, max: 100 });
  if (search) {
    const re = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: re }, { category: re }, { description: re }];
  }

  const category = v.string(q.category, 'category', { required: false, max: 60 });
  if (category) filter.category = new RegExp(`^${escapeRegex(category)}$`, 'i');

  const minPrice = v.number(q.minPrice, 'minPrice', { required: false, min: 0 });
  const maxPrice = v.number(q.maxPrice, 'maxPrice', { required: false, min: 0 });
  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.price = {};
    if (minPrice !== undefined) filter.price.$gte = minPrice;
    if (maxPrice !== undefined) filter.price.$lte = maxPrice;
  }

  if (q.inStock === 'true') filter.stock = { $gt: 0 };

  const sortKey = v.oneOf(q.sort, 'sort', Object.keys(SORTS), { required: false }) || 'newest';
  const { page, limit, skip } = pagination(q, { defaultLimit: 12, maxLimit: MAX_LIMIT });

  const [products, total] = await Promise.all([
    Product.find(filter).sort(SORTS[sortKey]).skip(skip).limit(limit),
    Product.countDocuments(filter),
  ]);

  res.json(paged('products', products, { page, limit }, total));
};

const getCategories = async (req, res) => {
  const categories = await Product.distinct('category');
  res.json(categories.sort((a, b) => a.localeCompare(b)));
};

const getProductById = async (req, res) => {
  const product = await Product.findById(v.objectId(req.params.id, 'product id'));
  if (!product) throw new AppError(404, 'Product not found');
  res.json(product);
};

function readImageUrl(value) {
  const url = v.string(value, 'Image URL', { required: false, max: 2048 });
  if (url === undefined) return undefined;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw v.bad('Image URL must be a valid URL');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw v.bad('Image URL must start with https://');
  return url;
}

// Shared field parsing for create (all required) and update (all optional).
function readProductFields(body, { partial }) {
  const required = !partial;
  return {
    name: v.string(body.name, 'Name', { max: 120, required }),
    description: v.string(body.description, 'Description', { max: 5000, required }),
    price: v.number(body.price, 'Price', { min: 0, max: 10_000_000, required }),
    category: v.string(body.category, 'Category', { max: 60, required }),
    stock: v.number(body.stock, 'Stock', { min: 0, max: 1_000_000, integer: true, required }),
  };
}

const createProduct = async (req, res) => {
  const fields = readProductFields(req.body, { partial: false });
  const imageUrl = readImageUrl(req.body.imageUrl);
  if (!req.file && !imageUrl) throw v.bad('Add a product image (upload a file or provide an image URL)');

  let image = { url: imageUrl };
  if (req.file) image = await uploadImage(req.file.buffer);

  try {
    const product = await Product.create({ ...fields, imageUrl: image.url, imagePublicId: image.publicId });
    res.status(201).json(product);
  } catch (err) {
    await deleteImage(image.publicId);
    throw err;
  }
};

const updateProduct = async (req, res) => {
  const product = await Product.findById(v.objectId(req.params.id, 'product id'));
  if (!product) throw new AppError(404, 'Product not found');

  const fields = readProductFields(req.body, { partial: true });
  // `!== undefined`, not `||`: a price or stock of 0 is a legitimate update.
  Object.entries(fields).forEach(([key, value]) => {
    if (value !== undefined) product[key] = value;
  });

  const imageUrl = readImageUrl(req.body.imageUrl);
  const previousPublicId = product.imagePublicId;
  let replacedImage = false;
  if (req.file) {
    const image = await uploadImage(req.file.buffer);
    product.imageUrl = image.url;
    product.imagePublicId = image.publicId;
    replacedImage = true;
  } else if (imageUrl && imageUrl !== product.imageUrl) {
    product.imageUrl = imageUrl;
    product.imagePublicId = undefined;
    replacedImage = true;
  }

  let updated;
  try {
    updated = await product.save();
  } catch (err) {
    // Don't leave the just-uploaded file orphaned in Cloudinary.
    if (req.file) await deleteImage(product.imagePublicId);
    throw err;
  }
  if (replacedImage) await deleteImage(previousPublicId);
  res.json(updated);
};

const deleteProduct = async (req, res) => {
  const product = await Product.findByIdAndDelete(v.objectId(req.params.id, 'product id'));
  if (!product) throw new AppError(404, 'Product not found');
  await User.updateMany({ wishlist: product._id }, { $pull: { wishlist: product._id } });
  await Review.deleteMany({ productId: product._id });
  await deleteImage(product.imagePublicId);
  res.json({ message: 'Product removed' });
};

module.exports = { getProducts, getCategories, getProductById, createProduct, updateProduct, deleteProduct };
