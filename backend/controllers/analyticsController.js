const Order = require('../models/Order');
const Product = require('../models/Product');
const User = require('../models/User');

const getAdminStats = async (req, res) => {
  const totalOrders = await Order.countDocuments({});
  const totalProducts = await Product.countDocuments({});
  const totalUsers = await User.countDocuments({ role: 'user' });

  const orders = await Order.find({});
  const totalRevenue = orders.reduce((acc, item) => acc + item.totalAmount, 0);

  res.json({ totalOrders, totalProducts, totalUsers, totalRevenue });
};

module.exports = { getAdminStats };