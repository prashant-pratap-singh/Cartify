const Order = require('../models/Order');
const Product = require('../models/Product');
const User = require('../models/User');
const { LOW_STOCK_THRESHOLD } = require('../config/commerce');

const LOW_STOCK_LIST = 10;
const v = require('../utils/validate');
const { dateRange, DAY_MS } = require('../utils/query');

// Revenue counts only money actually kept: paid orders that were not
// cancelled (cancelled paid orders are refunded).
const REVENUE_MATCH = { isPaid: true, status: { $in: ['Paid', 'Shipped', 'Delivered'] } };

const getAdminStats = async (req, res) => {
  const [revenueAgg, statusAgg, totalProducts, totalUsers, lowStock, lowStockCount, refundsNeedingAttention, recentOrders] =
    await Promise.all([
      Order.aggregate([{ $match: REVENUE_MATCH }, { $group: { _id: null, revenue: { $sum: '$totalAmount' }, count: { $sum: 1 } } }]),
      Order.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      Product.countDocuments({}),
      User.countDocuments({ role: 'user' }),
      Product.find({ stock: { $lte: LOW_STOCK_THRESHOLD } }).sort({ stock: 1, _id: 1 }).limit(LOW_STOCK_LIST).select('name stock imageUrl'),
      Product.countDocuments({ stock: { $lte: LOW_STOCK_THRESHOLD } }),
      Order.countDocuments({ 'payment.refundStatus': 'failed' }),
      Order.find({}).sort({ createdAt: -1, _id: -1 }).limit(5).populate('userId', 'name email'),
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
    lowStockCount, // lowStock lists at most LOW_STOCK_LIST of them
    lowStockThreshold: LOW_STOCK_THRESHOLD,
    refundsNeedingAttention,
    recentOrders,
  });
};

const DEFAULT_DAYS = 30;
const MAX_DAYS = 366;
const TOP_PRODUCTS = 5;
const dayKey = (d) => d.toISOString().slice(0, 10);
const startOfUtcDay = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
// Money is summed in integer paise so totals never drift.
const paise = (expr) => ({ $round: [{ $multiply: [expr, 100] }, 0] });

/**
 * GET /api/analytics/sales?from=YYYY-MM-DD&to=YYYY-MM-DD
 * Revenue is attributed to the day the payment arrived (paidAt, UTC) and,
 * like the overview, counts only paid orders that were not cancelled.
 * Defaults to the last 30 days including today.
 */
const getSales = async (req, res) => {
  let range = dateRange(req.query, { maxDays: MAX_DAYS });
  if (!range?.$gte || !range?.$lt) {
    const end = range?.$lt || new Date(startOfUtcDay(new Date()).getTime() + DAY_MS);
    const start = range?.$gte || new Date(end.getTime() - DEFAULT_DAYS * DAY_MS);
    if (start >= end) throw v.bad('from must be before to');
    if (end - start > MAX_DAYS * DAY_MS) throw v.bad(`Choose a range of at most ${MAX_DAYS} days`);
    range = { $gte: start, $lt: end };
  }
  const match = { $match: { ...REVENUE_MATCH, paidAt: range } };

  const [byDay, top] = await Promise.all([
    Order.aggregate([
      match,
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$paidAt', timezone: 'UTC' } },
          revenuePaise: { $sum: paise('$totalAmount') },
          orders: { $sum: 1 },
          itemsSold: { $sum: { $sum: '$items.qty' } },
        },
      },
    ]),
    Order.aggregate([
      match,
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.productId',
          name: { $last: '$items.name' },
          imageUrl: { $last: '$items.imageUrl' },
          quantity: { $sum: '$items.qty' },
          revenuePaise: { $sum: { $multiply: [paise('$items.price'), '$items.qty'] } },
        },
      },
      { $sort: { revenuePaise: -1, quantity: -1, _id: 1 } },
      { $limit: TOP_PRODUCTS },
    ]),
  ]);

  // One point per day, zero-filled, so charts have no gaps.
  const found = new Map(byDay.map((d) => [d._id, d]));
  const series = [];
  for (let t = startOfUtcDay(range.$gte).getTime(); t < range.$lt.getTime(); t += DAY_MS) {
    const key = dayKey(new Date(t));
    const d = found.get(key);
    series.push({ date: key, revenue: (d?.revenuePaise || 0) / 100, orders: d?.orders || 0 });
  }

  const revenuePaise = byDay.reduce((s, d) => s + d.revenuePaise, 0);
  const orders = byDay.reduce((s, d) => s + d.orders, 0);
  res.json({
    from: range.$gte.toISOString(),
    to: range.$lt.toISOString(),
    totals: {
      revenue: revenuePaise / 100,
      orders,
      itemsSold: byDay.reduce((s, d) => s + d.itemsSold, 0),
      averageOrderValue: orders ? Math.round(revenuePaise / orders) / 100 : 0,
    },
    series,
    topProducts: top.map((p) => ({
      productId: p._id,
      name: p.name,
      imageUrl: p.imageUrl,
      quantity: p.quantity,
      revenue: p.revenuePaise / 100,
    })),
  });
};

module.exports = { getAdminStats, getSales };
