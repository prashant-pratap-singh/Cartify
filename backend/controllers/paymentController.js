const Order = require('../models/Order');
const AppError = require('../utils/AppError');
const v = require('../utils/validate');
const gateway = require('../services/razorpayService');
const orderService = require('../services/orderService');
const { isTest } = require('../config/env');

// POST /api/payment/verify: called by the browser after Razorpay Checkout
// succeeds. Only a valid signature (HMAC with our key secret) marks an order
// paid; the client's word is never enough.
const verifyPayment = async (req, res) => {
  const razorpayOrderId = v.string(req.body.razorpay_order_id, 'razorpay_order_id', { max: 64 });
  const razorpayPaymentId = v.string(req.body.razorpay_payment_id, 'razorpay_payment_id', { max: 64 });
  const signature = v.string(req.body.razorpay_signature, 'razorpay_signature', { max: 128 });

  const order = await Order.findOne({ 'payment.razorpayOrderId': razorpayOrderId });
  if (!order || String(order.userId) !== String(req.user._id)) throw new AppError(404, 'Order not found');

  if (!gateway.verifyPaymentSignature(razorpayOrderId, razorpayPaymentId, signature)) {
    throw new AppError(400, 'Payment verification failed', 'INVALID_SIGNATURE');
  }

  const updated = await orderService.markOrderPaid({ razorpayOrderId, razorpayPaymentId });
  res.json(updated);
};

// POST /api/payment/webhook: server-to-server notification from Razorpay.
// Covers payments whose browser callback never arrived (closed tab, network).
const handleWebhook = async (req, res) => {
  if (!gateway.isWebhookConfigured()) {
    throw new AppError(503, 'Webhook is not configured', 'WEBHOOK_NOT_CONFIGURED');
  }
  if (!gateway.verifyWebhookSignature(req.rawBody, req.get('x-razorpay-signature'))) {
    throw new AppError(400, 'Invalid webhook signature', 'INVALID_SIGNATURE');
  }

  const { event, payload } = req.body || {};
  const payment = payload?.payment?.entity;

  try {
    if ((event === 'payment.captured' || event === 'order.paid') && payment?.order_id) {
      await orderService.markOrderPaid({
        razorpayOrderId: payment.order_id,
        razorpayPaymentId: payment.id,
        amountPaise: payment.amount,
      });
    } else if (event === 'payment.failed' && payment?.order_id) {
      await orderService.recordPaymentFailure(payment.order_id, payment.error_description);
    }
  } catch (err) {
    // Orders we don't know about (e.g. another app on the same account) are
    // acknowledged so Razorpay stops retrying; real failures get a 5xx retry.
    if (err.code !== 'ORDER_NOT_FOUND') throw err;
    if (!isTest()) console.warn(`Webhook for unknown order ${payment.order_id}`);
  }

  res.json({ received: true });
};

module.exports = { verifyPayment, handleWebhook };
