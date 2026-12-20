// Admin-only user management. Routes are mounted behind protect + admin.
const User = require('../models/User');
const Order = require('../models/Order');
const v = require('../utils/validate');
const { pagination, paged, escapeRegex } = require('../utils/query');

// Spend counts only orders whose money was kept (see analytics).
const KEPT = { isPaid: true, status: { $in: ['Paid', 'Shipped', 'Delivered'] } };

// GET /api/auth/users?search=&role=&verified=&page=&limit=
const listUsers = async (req, res) => {
  const q = req.query;
  const { page, limit, skip } = pagination(q, { defaultLimit: 20, maxLimit: 100 });
  const filter = {};

  const search = v.string(q.search, 'search', { required: false, max: 100 });
  if (search) {
    const re = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: re }, { email: re }];
  }
  const role = v.oneOf(q.role, 'role', ['user', 'admin'], { required: false });
  if (role) filter.role = role;
  const verified = v.oneOf(q.verified, 'verified', ['true', 'false'], { required: false });
  if (verified) filter.isVerified = verified === 'true';

  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);

  // Order stats for just this page of users, in one aggregation.
  const ids = users.map((u) => u._id);
  const stats = await Order.aggregate([
    { $match: { userId: { $in: ids } } },
    {
      $group: {
        _id: '$userId',
        orderCount: { $sum: 1 },
        totalSpent: {
          $sum: { $cond: [{ $and: [{ $eq: ['$isPaid', true] }, { $in: ['$status', KEPT.status.$in] }] }, '$totalAmount', 0] },
        },
      },
    },
  ]);
  const byId = new Map(stats.map((s) => [String(s._id), s]));
  const rows = users.map((u) => {
    const s = byId.get(String(u._id));
    return { ...u.toJSON(), orderCount: s?.orderCount || 0, totalSpent: Math.round((s?.totalSpent || 0) * 100) / 100 };
  });

  res.json(paged('users', rows, { page, limit }, total));
};

module.exports = { listUsers };
