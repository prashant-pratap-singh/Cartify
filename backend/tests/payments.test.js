const request = require('supertest');
const app = require('../app');
const db = require('./helpers/db');
const Order = require('../models/Order');
const Product = require('../models/Product');
const { expirePendingOrders } = require('../services/orderService');
const { createUser } = require('./helpers/factory');
const { createProduct } = require('./helpers/products');
const { mockGateway, sign, checkoutSignature, placeOrder, payOrder } = require('./helpers/payments');

beforeAll(db.connect);
afterAll(db.close);
beforeEach(db.clear);
afterEach(() => jest.restoreAllMocks());

async function pendingOrder({ price = 500, stock = 5, qty = 1 } = {}) {
  const gw = mockGateway();
  const product = await createProduct({ price, stock });
  const buyer = await createUser();
  const { body } = await placeOrder(buyer.auth, [{ productId: String(product._id), qty }]);
  return { gw, product, buyer, order: body.order, rzpOrderId: body.payment.razorpayOrderId, amount: body.payment.amount };
}

describe('checkout verification', () => {
  test('a valid signature marks the order paid', async () => {
    const { buyer, order, rzpOrderId } = await pendingOrder();
    const res = await payOrder(buyer.auth, rzpOrderId, 'pay_123');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'Paid', isPaid: true, paymentId: 'pay_123' });
    expect(res.body.paidAt).toBeDefined();
    expect(res.body.expiresAt).toBeUndefined();
    expect((await Order.findById(order._id)).payment.razorpayPaymentId).toBe('pay_123');
  });

  test('a forged or mismatched signature is rejected and the order stays pending', async () => {
    const { buyer, order, rzpOrderId } = await pendingOrder();
    const forged = await request(app)
      .post('/api/payment/verify')
      .set('Authorization', buyer.auth)
      .send({ razorpay_order_id: rzpOrderId, razorpay_payment_id: 'pay_1', razorpay_signature: 'a'.repeat(64) });
    expect(forged.status).toBe(400);

    // Signature valid for a different payment id.
    const swapped = await request(app)
      .post('/api/payment/verify')
      .set('Authorization', buyer.auth)
      .send({ razorpay_order_id: rzpOrderId, razorpay_payment_id: 'pay_2', razorpay_signature: checkoutSignature(rzpOrderId, 'pay_1') });
    expect(swapped.status).toBe(400);
    expect((await Order.findById(order._id)).status).toBe('Pending');
  });

  test('duplicate verification is idempotent', async () => {
    const { buyer, rzpOrderId } = await pendingOrder();
    const results = await Promise.all([1, 2, 3].map(() => payOrder(buyer.auth, rzpOrderId, 'pay_dup')));
    results.forEach((r) => expect(r.status).toBe(200));
    expect(await Order.countDocuments({ status: 'Paid' })).toBe(1);
  });

  test("cannot verify someone else's order", async () => {
    const { rzpOrderId } = await pendingOrder();
    const stranger = await createUser();
    const res = await payOrder(stranger.auth, rzpOrderId);
    expect(res.status).toBe(404);
  });

  test('requires authentication and all fields', async () => {
    expect((await request(app).post('/api/payment/verify').send({})).status).toBe(401);
    const { auth } = await createUser();
    const res = await request(app).post('/api/payment/verify').set('Authorization', auth).send({ razorpay_order_id: 'x' });
    expect(res.status).toBe(400);
  });

  test('the old client-priced payment endpoint no longer exists', async () => {
    const res = await request(app).post('/api/payment/order').send({ amount: 1 });
    expect(res.status).toBe(404);
  });
});

describe('late payments', () => {
  const expire = (id) => Order.updateOne({ _id: id }, { $set: { expiresAt: new Date(0) } });

  test('payment for an expired order revives it when stock is still available', async () => {
    const { buyer, order, product, rzpOrderId } = await pendingOrder({ stock: 3, qty: 2 });
    await expire(order._id);
    await expirePendingOrders();
    expect((await Product.findById(product._id)).stock).toBe(3);

    const res = await payOrder(buyer.auth, rzpOrderId, 'pay_late');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'Paid', isPaid: true, stockReleased: false });
    expect(res.body.cancelledBy).toBeUndefined();
    expect((await Product.findById(product._id)).stock).toBe(1);
  });

  test('payment for an expired order whose stock is gone is refunded', async () => {
    const { gw, buyer, order, product, rzpOrderId, amount } = await pendingOrder({ stock: 1 });
    await expire(order._id);
    await expirePendingOrders();
    await Product.updateOne({ _id: product._id }, { $set: { stock: 0 } }); // sold elsewhere

    const res = await payOrder(buyer.auth, rzpOrderId, 'pay_late');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'Cancelled', isPaid: true });
    expect(res.body.payment.refundStatus).toBe('processed');
    expect(gw.refund).toHaveBeenCalledWith('pay_late', amount, expect.any(Object));
    expect((await Product.findById(product._id)).stock).toBe(0);
  });

  test('payment after the shopper cancelled is refunded, not revived', async () => {
    const { gw, buyer, order, rzpOrderId } = await pendingOrder();
    await request(app).post(`/api/orders/${order._id}/cancel`).set('Authorization', buyer.auth);
    const res = await payOrder(buyer.auth, rzpOrderId, 'pay_after_cancel');
    expect(res.body.status).toBe('Cancelled');
    expect(gw.refund).toHaveBeenCalledTimes(1);
  });
});

describe('Razorpay webhook', () => {
  const event = (name, payment) => ({ event: name, payload: { payment: { entity: payment } } });
  const send = (body, secret = process.env.RAZORPAY_WEBHOOK_SECRET) => {
    const raw = JSON.stringify(body);
    return request(app)
      .post('/api/payment/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', sign(raw, secret))
      .send(raw);
  };

  test('payment.captured marks the order paid (no browser callback needed)', async () => {
    const { order, rzpOrderId, amount } = await pendingOrder();
    const res = await send(event('payment.captured', { id: 'pay_wh', order_id: rzpOrderId, amount }));
    expect(res.status).toBe(200);
    expect(await Order.findById(order._id)).toMatchObject({ status: 'Paid', paymentId: 'pay_wh' });
  });

  test('replayed webhook and browser callback together still pay once', async () => {
    const { buyer, rzpOrderId, amount } = await pendingOrder();
    const body = event('order.paid', { id: 'pay_both', order_id: rzpOrderId, amount });
    const results = await Promise.all([send(body), send(body), payOrder(buyer.auth, rzpOrderId, 'pay_both')]);
    results.forEach((r) => expect(r.status).toBe(200));
    expect(await Order.countDocuments({ isPaid: true })).toBe(1);
  });

  test('rejects a bad signature and a body tampered after signing', async () => {
    const { order, rzpOrderId, amount } = await pendingOrder();
    expect((await send(event('payment.captured', { id: 'p', order_id: rzpOrderId, amount }), 'wrong')).status).toBe(400);

    const raw = JSON.stringify(event('payment.captured', { id: 'p', order_id: rzpOrderId, amount }));
    const tampered = raw.replace(String(amount), '100');
    const res = await request(app)
      .post('/api/payment/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', sign(raw, process.env.RAZORPAY_WEBHOOK_SECRET))
      .send(tampered);
    expect(res.status).toBe(400);
    expect((await Order.findById(order._id)).status).toBe('Pending');
  });

  test('amount mismatch is refused', async () => {
    const { order, rzpOrderId } = await pendingOrder();
    const res = await send(event('payment.captured', { id: 'p', order_id: rzpOrderId, amount: 100 }));
    expect(res.status).toBe(400);
    expect((await Order.findById(order._id)).isPaid).toBe(false);
  });

  test('payment.failed records the reason and keeps the order payable', async () => {
    const { order, rzpOrderId } = await pendingOrder();
    await send(event('payment.failed', { id: 'p', order_id: rzpOrderId, error_description: 'Card declined' }));
    const o = await Order.findById(order._id);
    expect(o.status).toBe('Pending');
    expect(o.payment.lastFailureReason).toBe('Card declined');
  });

  test('unknown orders and unrelated events are acknowledged', async () => {
    expect((await send(event('payment.captured', { id: 'p', order_id: 'order_unknown', amount: 1 }))).status).toBe(200);
    expect((await send({ event: 'refund.created', payload: {} })).status).toBe(200);
  });

  test('returns 503 when no webhook secret is configured', async () => {
    const saved = process.env.RAZORPAY_WEBHOOK_SECRET;
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
    try {
      const res = await request(app).post('/api/payment/webhook').send({ event: 'x' });
      expect(res.status).toBe(503);
    } finally {
      process.env.RAZORPAY_WEBHOOK_SECRET = saved;
    }
  });
});
