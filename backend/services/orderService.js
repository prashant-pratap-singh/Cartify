// Order lifecycle: create (reserve stock + Razorpay order) -> paid -> shipped
// -> delivered, or cancelled (stock released, refund if paid).
// Every state change is a conditional atomic update on the current state, so
// concurrent requests (double clicks, webhook + browser callback, expiry
// sweep vs. late payment) can never apply a transition twice.
const Order = require('../models/Order');
const Product = require('../models/Product');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const v = require('../utils/validate');
const sendEmail = require('../utils/sendEmail');
const escapeHtml = require('../utils/escapeHtml');
const gateway = require('./razorpayService');
const { priceCart, toPaise } = require('./pricingService');
const { CURRENCY, PENDING_ORDER_TTL_MS } = require('../config/commerce');
const { isTest } = require('../config/env');

const AFTER = { returnDocument: 'after' };

// ---------------------------------------------------------------- address --

function readAddress(a) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) throw v.bad('Shipping address is required');
  const phone = v.string(a.phone, 'Phone', { max: 20 });
  if (!/^\+?[0-9][0-9\s-]{8,16}[0-9]$/.test(phone)) throw v.bad('Enter a valid phone number');
  const postalCode = v.string(a.postalCode, 'Postal code', { max: 10 });
  if (!/^[A-Za-z0-9][A-Za-z0-9 -]{2,9}$/.test(postalCode)) throw v.bad('Enter a valid postal code');
  return {
    fullName: v.string(a.fullName, 'Full name', { min: 2, max: 80 }),
    phone,
    street: v.string(a.street, 'Street address', { max: 200 }),
    city: v.string(a.city, 'City', { max: 80 }),
    state: v.string(a.state, 'State', { required: false, max: 80 }),
    postalCode,
    country: v.string(a.country, 'Country', { max: 60 }),
  };
}

// ------------------------------------------------------------------ stock --

async function restock(lines) {
  await Promise.all(
    lines.map((l) => Product.updateOne({ _id: l.productId }, { $inc: { stock: l.qty } }))
  );
}

/** Atomically take stock for every line, or none of them. */
async function reserveStock(lines) {
  const taken = [];
  for (const line of lines) {
    const res = await Product.updateOne(
      { _id: line.productId, stock: { $gte: line.qty } },
      { $inc: { stock: -line.qty } }
    );
    if (res.modifiedCount !== 1) {
      await restock(taken);
      throw new AppError(409, `${line.name || 'A product'} no longer has enough stock`, 'INSUFFICIENT_STOCK', {
        productId: String(line.productId),
      });
    }
    taken.push(line);
  }
}

/** Return an order's stock exactly once. */
async function releaseOrderStock(orderId) {
  const order = await Order.findOneAndUpdate({ _id: orderId, stockReleased: false }, { $set: { stockReleased: true } }, AFTER);
  if (order) await restock(order.items);
}

// ---------------------------------------------------------------- notices --

const inr = (n) => `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Fire-and-forget: a notification problem must never fail the order change.
function notify(order, subject, intro) {
  sendOrderEmail(order, subject, intro).catch((err) => {
    if (!isTest()) console.error(`Order email not sent for ${order._id}: ${err.message}`);
  });
}

async function sendOrderEmail(order, subject, intro) {
  const user = await User.findById(order.userId);
  if (!user) return;
  const rows = order.items
    .map((i) => `<tr><td>${escapeHtml(i.name)}</td><td>${i.qty}</td><td>${inr(i.price * i.qty)}</td></tr>`)
    .join('');
  const a = order.address;
  await sendEmail({
    email: user.email,
    subject: `Cartify - ${subject}`,
    text: `${intro} Order ${order._id}. Total ${inr(order.totalAmount)}.`,
    message: `
      <h2>${escapeHtml(subject)}</h2>
      <p>Hi ${escapeHtml(user.name)},</p>
      <p>${escapeHtml(intro)}</p>
      <p>Order ID: <strong>${order._id}</strong></p>
      <table cellpadding="6" style="border-collapse:collapse">
        <tr><th align="left">Item</th><th align="left">Qty</th><th align="left">Amount</th></tr>
        ${rows}
      </table>
      <p>Shipping: ${inr(order.shippingPrice || 0)}<br/><strong>Total: ${inr(order.totalAmount)}</strong></p>
      <p>Shipping to: ${escapeHtml(a.fullName)}, ${escapeHtml(a.street)}, ${escapeHtml(a.city)} ${escapeHtml(a.postalCode)}, ${escapeHtml(a.country)}</p>
      <p>Thank you for shopping with Cartify!</p>
    `,
  });
}

// ---------------------------------------------------------------- refunds --

async function issueRefund(order, reason) {
  try {
    const refund = await gateway.refund(order.payment.razorpayPaymentId, toPaise(order.totalAmount), {
      orderId: String(order._id),
      reason,
    });
    await Order.updateOne(
      { _id: order._id },
      { $set: { 'payment.refundId': refund.id, 'payment.refundStatus': refund.status === 'processed' ? 'processed' : 'pending' } }
    );
  } catch (err) {
    // Needs manual follow-up; visible to admins via refundStatus.
    if (!isTest()) console.error(`Refund failed for order ${order._id}: ${err.message}`);
    await Order.updateOne({ _id: order._id }, { $set: { 'payment.refundStatus': 'failed' } });
  }
}

// ----------------------------------------------------------------- create --

function paymentDetails(order) {
  return {
    keyId: gateway.keyId(),
    razorpayOrderId: order.payment.razorpayOrderId,
    amount: toPaise(order.totalAmount),
    currency: order.currency || CURRENCY,
  };
}

async function createOrder(user, body) {
  const address = readAddress(body.address);
  if (!gateway.isConfigured()) {
    throw new AppError(503, 'Online payments are not configured on the server', 'PAYMENTS_NOT_CONFIGURED');
  }

  const quote = await priceCart(body.items);
  if (quote.issues.length) {
    throw new AppError(409, quote.issues[0].message, 'CART_CHANGED', { issues: quote.issues });
  }

  await reserveStock(quote.lines);

  let order;
  try {
    order = await Order.create({
      userId: user._id,
      items: quote.lines.map(({ productId, name, imageUrl, price, qty }) => ({ productId, name, imageUrl, price, qty })),
      itemsPrice: quote.summary.itemsPrice,
      shippingPrice: quote.summary.shippingPrice,
      totalAmount: quote.summary.totalAmount,
      currency: CURRENCY,
      address,
      status: 'Pending',
      expiresAt: new Date(Date.now() + PENDING_ORDER_TTL_MS),
    });
  } catch (err) {
    await restock(quote.lines);
    throw err;
  }

  try {
    const rzpOrder = await gateway.createOrder({
      amountPaise: quote.totalPaise,
      currency: CURRENCY,
      receipt: String(order._id),
      notes: { orderId: String(order._id) },
    });
    order.payment.razorpayOrderId = rzpOrder.id;
    await order.save();
  } catch (err) {
    await cancelOrder(order._id, { by: 'system', reason: 'Payment could not be started' });
    throw err;
  }

  return order;
}

// ------------------------------------------------------------------- paid --

const paidFields = (paymentId) => ({
  isPaid: true,
  paidAt: new Date(),
  paymentId,
  'payment.razorpayPaymentId': paymentId,
});

/**
 * Called after a verified checkout callback or webhook. Idempotent.
 * @param {{razorpayOrderId: string, razorpayPaymentId: string, amountPaise?: number}} p
 */
async function markOrderPaid({ razorpayOrderId, razorpayPaymentId, amountPaise }) {
  const order = await Order.findOne({ 'payment.razorpayOrderId': razorpayOrderId });
  if (!order) throw new AppError(404, 'Order not found for this payment', 'ORDER_NOT_FOUND');

  if (amountPaise !== undefined && amountPaise !== toPaise(order.totalAmount)) {
    throw new AppError(400, 'Payment amount does not match the order', 'AMOUNT_MISMATCH');
  }
  if (order.isPaid) return order;

  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: 'Pending', isPaid: false },
    { $set: { ...paidFields(razorpayPaymentId), status: 'Paid' }, $unset: { expiresAt: 1 } },
    AFTER
  );
  if (updated) {
    notify(updated, 'Order confirmed', 'We have received your payment and your order is confirmed.');
    return updated;
  }

  const current = await Order.findById(order._id);
  if (current.isPaid) return current;
  if (current.status === 'Cancelled') return handleLatePayment(current, razorpayPaymentId);
  return current;
}

// Payment confirmed for an order that was already cancelled.
async function handleLatePayment(order, paymentId) {
  // Expired by the system: revive it if the stock is still there.
  if (order.cancelledBy === 'system') {
    const lines = order.items.map((i) => ({ productId: i.productId, qty: i.qty, name: i.name }));
    try {
      await reserveStock(lines);
      const revived = await Order.findOneAndUpdate(
        { _id: order._id, status: 'Cancelled', isPaid: false, stockReleased: true },
        {
          $set: { ...paidFields(paymentId), status: 'Paid', stockReleased: false },
          $unset: { cancelledAt: 1, cancelledBy: 1, cancelReason: 1, expiresAt: 1 },
        },
        AFTER
      );
      if (revived) {
        notify(revived, 'Order confirmed', 'We have received your payment and your order is confirmed.');
        return revived;
      }
      await restock(lines);
    } catch (err) {
      if (err.status !== 409) throw err;
    }
  }

  // Cancelled by the shopper/admin, or stock gone: keep it cancelled, refund.
  const refundable = await Order.findOneAndUpdate(
    { _id: order._id, isPaid: false },
    { $set: { ...paidFields(paymentId), 'payment.refundStatus': 'pending' } },
    AFTER
  );
  if (refundable) {
    await issueRefund(refundable, 'Order was cancelled before the payment completed');
    notify(refundable, 'Payment refunded', 'Your payment arrived after the order was cancelled, so we have refunded it.');
  }
  return Order.findById(order._id);
}

async function recordPaymentFailure(razorpayOrderId, reason) {
  await Order.updateOne(
    { 'payment.razorpayOrderId': razorpayOrderId, isPaid: false },
    { $set: { 'payment.lastFailureReason': String(reason || 'Payment failed').slice(0, 300) } }
  );
}

// ----------------------------------------------------------------- cancel --

const CANCELLABLE = ['Pending', 'Paid'];

async function cancelOrder(orderId, { by, reason }) {
  const order = await Order.findById(orderId);
  if (!order) throw new AppError(404, 'Order not found');
  if (!CANCELLABLE.includes(order.status)) {
    throw new AppError(400, `A ${order.status.toLowerCase()} order can no longer be cancelled`, 'NOT_CANCELLABLE');
  }

  const cancelled = await Order.findOneAndUpdate(
    { _id: order._id, status: order.status },
    {
      $set: { status: 'Cancelled', cancelledAt: new Date(), cancelledBy: by, cancelReason: reason },
      $unset: { expiresAt: 1 },
    },
    AFTER
  );
  if (!cancelled) throw new AppError(409, 'This order was just updated. Please refresh and try again', 'CONFLICT');

  await releaseOrderStock(order._id);

  if (cancelled.isPaid) {
    await Order.updateOne({ _id: order._id }, { $set: { 'payment.refundStatus': 'pending' } });
    await issueRefund(cancelled, reason || 'Order cancelled');
  }
  if (by !== 'system') {
    notify(
      cancelled,
      'Order cancelled',
      cancelled.isPaid ? 'Your order has been cancelled and a refund has been initiated.' : 'Your order has been cancelled.'
    );
  }
  return Order.findById(order._id);
}

// --------------------------------------------------------- admin progress --

const TRANSITIONS = { Shipped: { from: 'Paid', stamp: 'shippedAt' }, Delivered: { from: 'Shipped', stamp: 'deliveredAt' } };

async function updateStatus(orderId, status) {
  if (status === 'Cancelled') return cancelOrder(orderId, { by: 'admin', reason: 'Cancelled by store' });

  const rule = TRANSITIONS[status];
  if (!rule) throw v.bad('Status can only be changed to Shipped, Delivered or Cancelled');

  const order = await Order.findById(orderId);
  if (!order) throw new AppError(404, 'Order not found');
  if (order.status !== rule.from) {
    throw new AppError(400, `Only ${rule.from.toLowerCase()} orders can be marked ${status.toLowerCase()}`, 'INVALID_TRANSITION');
  }

  const updated = await Order.findOneAndUpdate(
    { _id: orderId, status: rule.from },
    { $set: { status, [rule.stamp]: new Date() } },
    AFTER
  );
  if (!updated) throw new AppError(409, 'This order was just updated. Please refresh and try again', 'CONFLICT');
  notify(updated, `Order ${status.toLowerCase()}`, status === 'Shipped' ? 'Your order is on its way.' : 'Your order has been delivered.');
  return updated;
}

// ----------------------------------------------------------------- expiry --

/**
 * Cancel unpaid orders past their hold time and release their stock.
 * Checks Razorpay first so a payment whose confirmation never reached us
 * (closed tab, no webhook) is honoured instead of cancelled.
 */
async function expirePendingOrders(now = new Date()) {
  const stale = await Order.find({ status: 'Pending', isPaid: false, expiresAt: { $lte: now } }).limit(100);
  let expired = 0;
  let recovered = 0;

  for (const order of stale) {
    const rzpOrderId = order.payment?.razorpayOrderId;
    if (rzpOrderId && gateway.isConfigured()) {
      let payments;
      try {
        payments = await gateway.fetchOrderPayments(rzpOrderId);
      } catch {
        continue; // gateway unreachable: try again on the next sweep
      }
      const captured = payments.find((p) => p.status === 'captured');
      if (captured) {
        await markOrderPaid({ razorpayOrderId: rzpOrderId, razorpayPaymentId: captured.id, amountPaise: captured.amount });
        recovered += 1;
        continue;
      }
      // Authorized but not yet captured: leave it; it will be captured or
      // auto-refunded by Razorpay and picked up on a later sweep.
      if (payments.some((p) => p.status === 'authorized')) continue;
    }

    const cancelled = await Order.findOneAndUpdate(
      { _id: order._id, status: 'Pending', isPaid: false },
      {
        $set: { status: 'Cancelled', cancelledAt: now, cancelledBy: 'system', cancelReason: 'Payment was not completed in time' },
        $unset: { expiresAt: 1 },
      }
    );
    if (cancelled) {
      await releaseOrderStock(order._id);
      expired += 1;
    }
  }
  return { expired, recovered };
}

module.exports = {
  readAddress,
  createOrder,
  paymentDetails,
  markOrderPaid,
  recordPaymentFailure,
  cancelOrder,
  updateStatus,
  expirePendingOrders,
};
