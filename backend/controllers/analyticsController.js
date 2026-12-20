const Order = require('../models/Order');
const Product = require('../models/Product');
const User = require('../models/User');
const { LOW_STOCK_THRESHOLD } = require('../config/commerce');

// Revenue counts only money actually kept: paid orders that were not
// cancelled (cancelled paid orders are refunded).
const REVENUE_MATCH = { isPaid: true, status: { $in: ['Paid', 'Shipped', 'Delivered'] } };

const getAdminStats = async (req, res) => {
  const [revenueAgg, statusAgg, totalProducts, totalUsers, lowStock, refundsNeedingAttention, recentOrders] =
    await Promise.all([
      Order.aggregate([{ $match: REVENUE_MATCH }, { $group: { _id: null, revenue: { $sum: '$totalAmount' }, count: { $sum: 1 } } }]),
      Order.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      Product.countDocuments({}),
      User.countDocuments({ role: 'user' }),
      Product.find({ stock: { $lte: LOW_STOCK_THRESHOLD } }).sort({ stock: 1 }).limit(10).select('name stock imageUrl'),
      Order.countDocuments({ 'payment.refundStatus': 'failed' }),
      Order.find({}).sort({ createdAt: -1 }).limit(5).populate('userId', 'name email'),
    ]);

  const ordersByStatus = Object.fromEntries(Order.STATUSES.map((s) => [s, 0]));
  statusAgg.forEach(({ _id, count }) => {
    if (_id in ordersByStatus) ordersByStatus[_id] = count;
  });

  res.json({
    totalRevenue: Math.round((revenueAgg[0]?.revenue || 0) * 100) / 100,
    paidOrders: revenueAgg[0]?.count || 0,
    totalOrders: Object.values(ordersByStatus).reduce((a, b) => a + b, 0),
    ordersByStatus,
    totalProducts,
    totalUsers,
    lowStock,
    lowStockThreshold: LOW_STOCK_THRESHOLD,
    refundsNeedingAttention,
    recentOrders,
  });
};

module.exports = { getAdminStats };
