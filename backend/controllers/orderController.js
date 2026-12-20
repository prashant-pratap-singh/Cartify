const Order = require('../models/Order');
const AppError = require('../utils/AppError');
const v = require('../utils/validate');
const User = require('../models/User');
const { pagination, paged, escapeRegex, dateRange } = require('../utils/query');
const orderService = require('../services/orderService');
const { priceCart } = require('../services/pricingService');

const isOwnerOrAdmin = (order, user) => user.role === 'admin' || String(order.userId?._id || order.userId) === String(user._id);

async function loadAccessibleOrder(req) {
  const order = await Order.findById(v.objectId(req.params.id, 'order id'));
  // 404 rather than 403 so order ids of other users can't be probed.
  if (!order || !isOwnerOrAdmin(order, req.user)) throw new AppError(404, 'Order not found');
  return order;
}

// POST /api/orders/quote: reprice a cart against current prices and stock.
const quoteCart = async (req, res) => {
  const quote = await priceCart(req.body.items);
  res.json({ lines: quote.lines, issues: quote.issues, ...quote.summary });
};

// POST /api/orders: create a pending order and its Razorpay order.
const createOrder = async (req, res) => {
  const order = await orderService.createOrder(req.user, req.body);
  res.status(201).json({ order, payment: orderService.paymentDetails(order) });
};

// POST /api/orders/:id/pay: payment details to retry an unpaid order.
const retryPayment = async (req, res) => {
  const order = await loadAccessibleOrder(req);
  if (String(order.userId) !== String(req.user._id)) throw new AppError(404, 'Order not found');
  if (order.isPaid) throw new AppError(400, 'This order is already paid', 'ALREADY_PAID');
  if (order.status !== 'Pending' || !order.payment?.razorpayOrderId) {
    throw new AppError(410, 'This order can no longer be paid. Please place a new order', 'ORDER_EXPIRED');
  }
  res.json({ order, payment: orderService.paymentDetails(order) });
};

const getMyOrders = async (req, res) => {
  const { page, limit, skip } = pagination(req.query);
  const filter = { userId: req.user._id };
  const [orders, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit),
    Order.countDocuments(filter),
  ]);
  res.json(paged('orders', orders, { page, limit }, total));
};

const getOrderById = async (req, res) => {
  const order = await loadAccessibleOrder(req);
  if (req.user.role === 'admin') await order.populate('userId', 'name email');
  res.json(order);
};

const cancelOrder = async (req, res) => {
  const order = await loadAccessibleOrder(req);
  const reason = v.string(req.body.reason, 'Reason', { required: false, max: 300 });
  const isOwner = String(order.userId) === String(req.user._id);
  const updated = await orderService.cancelOrder(order._id, {
    by: isOwner ? 'user' : 'admin',
    reason: reason || (isOwner ? 'Cancelled by customer' : 'Cancelled by store'),
  });
  res.json(updated);
};

// Admin: all orders, newest first, optional status filter.
// Admin search: full order id, the 8-character short id customers see,
// a Razorpay payment/order id, or the customer's name/email.
async function orderSearchClauses(search) {
  const clauses = [];
  if (/^[a-f\d]{24}$/i.test(search)) clauses.push({ _id: search });
  else if (/^#?[a-f\d]{6,23}$/i.test(search)) {
    const hex = search.replace('#', '').toLowerCase();
    clauses.push({ $expr: { $regexMatch: { input: { $toString: '$_id' }, regex: `${hex}$` } } });
  }
  if (/^(pay|order)_[A-Za-z0-9]+$/.test(search)) {
    clauses.push({ 'payment.razorpayPaymentId': search }, { 'payment.razorpayOrderId': search });
  }
  const re = new RegExp(escapeRegex(search), 'i');
  const customers = await User.find({ $or: [{ name: re }, { email: re }] }).select('_id').limit(200);
  if (customers.length) clauses.push({ userId: { $in: customers.map((u) => u._id) } });
  // Nothing can match: a clause no document satisfies.
  return clauses.length ? clauses : [{ _id: null }];
}

const getOrders = async (req, res) => {
  const { page, limit, skip } = pagination(req.query, { defaultLimit: 20, maxLimit: 100 });
  const filter = {};
  const status = v.oneOf(req.query.status, 'status', Order.STATUSES, { required: false });
  if (status) filter.status = status;
  if (req.query.refund === 'failed') filter['payment.refundStatus'] = 'failed';
  const created = dateRange(req.query);
  if (created) filter.createdAt = created;

  const search = v.string(req.query.search, 'search', { required: false, max: 100 });
  if (search) filter.$or = await orderSearchClauses(search);

  const [orders, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).populate('userId', 'name email'),
    Order.countDocuments(filter),
  ]);
  res.json(paged('orders', orders, { page, limit }, total));
};

const updateOrderStatus = async (req, res) => {
  const id = v.objectId(req.params.id, 'order id');
  const status = v.string(req.body.status, 'Status', { max: 20 });
  const updated = await orderService.updateStatus(id, status);
  res.json(updated);
};

module.exports = {
  quoteCart,
  createOrder,
  retryPayment,
  getMyOrders,
  getOrderById,
  cancelOrder,
  getOrders,
  updateOrderStatus,
};
