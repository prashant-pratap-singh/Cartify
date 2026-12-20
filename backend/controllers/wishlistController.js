const User = require('../models/User');
const Product = require('../models/Product');
const AppError = require('../utils/AppError');
const v = require('../utils/validate');

const MAX_WISHLIST = 100;

async function wishlistProducts(userId) {
  const user = await User.findById(userId).populate('wishlist');
  // Products deleted elsewhere populate as null; hide them.
  return user.wishlist.filter(Boolean);
}

const getWishlist = async (req, res) => {
  res.json(await wishlistProducts(req.user._id));
};

const addToWishlist = async (req, res) => {
  const productId = v.objectId(req.params.productId, 'product id');
  if (!(await Product.exists({ _id: productId }))) throw new AppError(404, 'Product not found');

  // $addToSet makes duplicate entries impossible, even under concurrency.
  const updated = await User.updateOne(
    { _id: req.user._id, $expr: { $lt: [{ $size: '$wishlist' }, MAX_WISHLIST] } },
    { $addToSet: { wishlist: productId } }
  );
  if (updated.matchedCount === 0) throw new AppError(400, `Your wishlist can hold up to ${MAX_WISHLIST} products`);

  res.status(201).json(await wishlistProducts(req.user._id));
};

const removeFromWishlist = async (req, res) => {
  const productId = v.objectId(req.params.productId, 'product id');
  await User.updateOne({ _id: req.user._id }, { $pull: { wishlist: productId } });
  res.json(await wishlistProducts(req.user._id));
};

module.exports = { getWishlist, addToWishlist, removeFromWishlist };
