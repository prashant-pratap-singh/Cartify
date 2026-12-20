const crypto = require('crypto');
const request = require('supertest');
const app = require('../../app');
const gateway = require('../../services/razorpayService');

let seq = 0;

// Stub only the network calls to Razorpay; signature verification stays real.
function mockGateway() {
  const createOrder = jest.spyOn(gateway, 'createOrder').mockImplementation(async ({ amountPaise, currency }) => {
    seq += 1;
    return { id: `order_test${seq}`, amount: amountPaise, currency, status: 'created' };
  });
  const fetchOrderPayments = jest.spyOn(gateway, 'fetchOrderPayments').mockResolvedValue([]);
  const refund = jest.spyOn(gateway, 'refund').mockImplementation(async () => ({ id: `rfnd_test${seq}`, status: 'processed' }));
  return { createOrder, fetchOrderPayments, refund };
}

const sign = (payload, secret) => crypto.createHmac('sha256', secret).update(payload).digest('hex');

const checkoutSignature = (razorpayOrderId, paymentId) =>
  sign(`${razorpayOrderId}|${paymentId}`, process.env.RAZORPAY_KEY_SECRET);

const address = {
  fullName: 'Asha Rao',
  phone: '+91 98765 43210',
  street: '12 MG Road',
  city: 'Bengaluru',
  state: 'Karnataka',
  postalCode: '560001',
  country: 'India',
};

const placeOrder = (auth, items, extra = {}) =>
  request(app).post('/api/orders').set('Authorization', auth).send({ items, address, ...extra });

async function payOrder(auth, razorpayOrderId, paymentId = `pay_${razorpayOrderId}`) {
  return request(app)
    .post('/api/payment/verify')
    .set('Authorization', auth)
    .send({
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: checkoutSignature(razorpayOrderId, paymentId),
    });
}

module.exports = { mockGateway, sign, checkoutSignature, address, placeOrder, payOrder };
