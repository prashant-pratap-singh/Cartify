// Admin-only user management. Routes are mounted behind protect + admin.
const User = require('../models/User');
const Order = require('../models/Order');
const AppError = require('../utils/AppError');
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
    User.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit),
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

// PUT /api/auth/users/:id/role { role: 'user' | 'admin' }
const setUserRole = async (req, res) => {
  const id = v.objectId(req.params.id, 'user id');
  const role = v.oneOf(req.body.role, 'role', ['user', 'admin']);

  if (String(req.user._id) === id) {
    throw new AppError(400, 'You cannot change your own role', 'SELF_ROLE_CHANGE');
  }

  const target = await User.findById(id);
  if (!target) throw new AppError(404, 'User not found');
  if (target.role === role) return res.json(target);
  if (role === 'admin' && !target.isVerified) {
    throw new AppError(400, 'Only verified accounts can be made administrators', 'NOT_VERIFIED');
  }

  const updated = await User.findOneAndUpdate({ _id: id, role: target.role }, { $set: { role } }, { returnDocument: 'after' });
  if (!updated) throw new AppError(409, 'This user was just updated. Please refresh and try again', 'CONFLICT');

  // Never leave the store without an administrator, even if two admins
  // demote each other at the same moment: undo the change if it did.
  if (role === 'user' && (await User.countDocuments({ role: 'admin' })) === 0) {
    await User.updateOne({ _id: id }, { $set: { role: 'admin' } });
    throw new AppError(409, 'At least one administrator is required', 'LAST_ADMIN');
  }

  res.json(updated);
};

module.exports = { listUsers, setUserRole };
