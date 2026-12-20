const mongoose = require('mongoose');
const Review = require('../models/Review');
const Product = require('../models/Product');
const Order = require('../models/Order');
const AppError = require('../utils/AppError');
const v = require('../utils/validate');

async function refreshRating(productId) {
  const [agg] = await Review.aggregate([
    { $match: { productId: new mongoose.Types.ObjectId(String(productId)) } },
    { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } },
  ]);
  await Product.updateOne(
    { _id: productId },
    { $set: { ratings: agg ? Math.round(agg.avg * 10) / 10 : 0, numReviews: agg ? agg.count : 0 } }
  );
}

const getReviews = async (req, res) => {
  const productId = v.objectId(req.params.id, 'product id');
  const reviews = await Review.find({ productId }).sort({ createdAt: -1 }).limit(100).select('-__v');
  res.json(reviews);
};

// Create or update the caller's review. Only customers whose order with this
// product was delivered may review it.
const upsertReview = async (req, res) => {
  const productId = v.objectId(req.params.id, 'product id');
  const rating = v.number(req.body.rating, 'Rating', { min: 1, max: 5, integer: true });
  const comment = v.string(req.body.comment, 'Review', { max: 2000 });

  if (!(await Product.exists({ _id: productId }))) throw new AppError(404, 'Product not found');
  const purchased = await Order.exists({ userId: req.user._id, status: 'Delivered', 'items.productId': productId });
  if (!purchased) throw new AppError(403, 'You can review products after they have been delivered to you', 'NOT_PURCHASED');

  const review = await Review.findOneAndUpdate(
    { productId, userId: req.user._id },
    { $set: { rating, comment, name: req.user.name } },
    { upsert: true, returnDocument: 'after', runValidators: true }
  );
  await refreshRating(productId);
  res.status(201).json(review);
};

const deleteReview = async (req, res) => {
  const productId = v.objectId(req.params.id, 'product id');
  const reviewId = v.objectId(req.params.reviewId, 'review id');
  const review = await Review.findOne({ _id: reviewId, productId });
  if (!review) throw new AppError(404, 'Review not found');
  if (req.user.role !== 'admin' && !review.userId.equals(req.user._id)) throw new AppError(404, 'Review not found');
  await review.deleteOne();
  await refreshRating(productId);
  res.json({ message: 'Review removed' });
};

module.exports = { getReviews, upsertReview, deleteReview, refreshRating };
