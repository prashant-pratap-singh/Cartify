// Thin wrapper around the Razorpay SDK. Everything that talks to Razorpay
// goes through this module so it can be configured from env in one place and
// replaced by a test double in the test suite.
const crypto = require('crypto');
const Razorpay = require('razorpay');
const AppError = require('../utils/AppError');

let client;

const isConfigured = () => Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
const keyId = () => process.env.RAZORPAY_KEY_ID;

function getClient() {
  if (!isConfigured()) {
    throw new AppError(503, 'Online payments are not configured on the server', 'PAYMENTS_NOT_CONFIGURED');
  }
  if (!client) {
    client = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
  }
  return client;
}

function gatewayError(err, fallback) {
  const reason = err?.error?.description || err?.message || 'unknown error';
  console.error(`Razorpay error: ${reason}`);
  return new AppError(502, fallback, 'PAYMENT_GATEWAY_ERROR');
}

async function createOrder({ amountPaise, currency, receipt, notes }) {
  try {
    return await getClient().orders.create({ amount: amountPaise, currency, receipt, notes });
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw gatewayError(err, 'Could not start the payment, please try again');
  }
}

/** All payment attempts made against a Razorpay order. */
async function fetchOrderPayments(razorpayOrderId) {
  try {
    const res = await getClient().orders.fetchPayments(razorpayOrderId);
    return res.items || [];
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw gatewayError(err, 'Could not reach the payment gateway');
  }
}

async function refund(paymentId, amountPaise, notes) {
  try {
    return await getClient().payments.refund(paymentId, { amount: amountPaise, speed: 'normal', notes });
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw gatewayError(err, 'Refund could not be issued');
  }
}

function hmacMatches(secret, payload, signature) {
  if (typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest();
  return crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

/** Signature Razorpay Checkout returns to the browser after a payment. */
function verifyPaymentSignature(razorpayOrderId, razorpayPaymentId, signature) {
  if (!isConfigured()) return false;
  return hmacMatches(process.env.RAZORPAY_KEY_SECRET, `${razorpayOrderId}|${razorpayPaymentId}`, signature);
}

const isWebhookConfigured = () => Boolean(process.env.RAZORPAY_WEBHOOK_SECRET);

/** X-Razorpay-Signature over the exact raw request body. */
function verifyWebhookSignature(rawBody, signature) {
  if (!isWebhookConfigured() || !rawBody) return false;
  return hmacMatches(process.env.RAZORPAY_WEBHOOK_SECRET, rawBody, signature);
}

module.exports = {
  isConfigured,
  keyId,
  createOrder,
  fetchOrderPayments,
  refund,
  verifyPaymentSignature,
  isWebhookConfigured,
  verifyWebhookSignature,
};
