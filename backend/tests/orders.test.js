const request = require('supertest');
const app = require('../app');
const db = require('./helpers/db');
const Order = require('../models/Order');
const Product = require('../models/Product');
const gateway = require('../services/razorpayService');
const AppError = require('../utils/AppError');
const { expirePendingOrders } = require('../services/orderService');
const { createUser, createAdmin } = require('./helpers/factory');
const { createProduct } = require('./helpers/products');
const { mockGateway, address, placeOrder, payOrder } = require('./helpers/payments');

beforeAll(db.connect);
afterAll(db.close);
beforeEach(db.clear);
afterEach(() => jest.restoreAllMocks());

const stockOf = async (p) => (await Product.findById(p._id)).stock;

describe('cart quote', () => {
  test('prices from the database, ignoring any client-supplied price', async () => {
    const p = await createProduct({ price: 19.99, stock: 5 });
    const res = await request(app)
      .post('/api/orders/quote')
      .send({ items: [{ productId: String(p._id), qty: 3, price: 0.01 }] });
    expect(res.status).toBe(200);
    expect(res.body.itemsPrice).toBe(59.97);
    expect(res.body.shippingPrice).toBe(49);
    expect(res.body.totalAmount).toBe(108.97);
    expect(res.body.issues).toEqual([]);
  });

  test('free shipping from ₹999', async () => {
    const p = await createProduct({ price: 999 });
    const res = await request(app).post('/api/orders/quote').send({ items: [{ productId: String(p._id), qty: 1 }] });
    expect(res.body.shippingPrice).toBe(0);
    expect(res.body.totalAmount).toBe(999);
  });

  test('flags unavailable, out-of-stock and over-quantity lines and excludes them from totals', async () => {
    const ok = await createProduct({ price: 100, stock: 5 });
    const none = await createProduct({ price: 200, stock: 0 });
    const few = await createProduct({ price: 300, stock: 2 });
    const res = await request(app)
      .post('/api/orders/quote')
      .send({
        items: [
          { productId: String(ok._id), qty: 1 },
          { productId: String(none._id), qty: 1 },
          { productId: String(few._id), qty: 3 },
          { productId: '507f1f77bcf86cd799439011', qty: 1 },
        ],
      });
    expect(res.body.issues.map((i) => i.type).sort()).toEqual(['INSUFFICIENT_STOCK', 'OUT_OF_STOCK', 'UNAVAILABLE']);
    expect(res.body.itemsPrice).toBe(100);
  });

  test('merges duplicate lines', async () => {
    const p = await createProduct({ price: 10, stock: 9 });
    const res = await request(app)
      .post('/api/orders/quote')
      .send({ items: [{ productId: String(p._id), qty: 2 }, { productId: String(p._id), qty: 3 }] });
    expect(res.body.lines).toHaveLength(1);
    expect(res.body.lines[0].qty).toBe(5);
  });

  test.each([
    [[], /empty/],
    [[{ productId: 'bad', qty: 1 }], /Invalid product id/],
    [[{ productId: '507f1f77bcf86cd799439011', qty: 0 }], /at least 1/],
    [[{ productId: '507f1f77bcf86cd799439011', qty: 11 }], /at most 10/],
    [[{ productId: '507f1f77bcf86cd799439011', qty: 1.5 }], /whole number/],
    ['nope', /empty/],
  ])('rejects invalid items %j', async (items, message) => {
    const res = await request(app).post('/api/orders/quote').send({ items });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(message);
  });
});

describe('placing an order', () => {
  test('requires authentication', async () => {
    const res = await request(app).post('/api/orders').send({ items: [], address });
    expect(res.status).toBe(401);
  });

  test('creates a pending order with server prices, reserves stock and creates a Razorpay order in paise', async () => {
    const gw = mockGateway();
    const p = await createProduct({ price: 19.99, stock: 5 });
    const { user, auth } = await createUser();

    const res = await placeOrder(auth, [{ productId: String(p._id), qty: 3 }], { totalAmount: 1, paymentId: 'fake' });
    expect(res.status).toBe(201);
    expect(res.body.order).toMatchObject({ status: 'Pending', isPaid: false, totalAmount: 108.97, shippingPrice: 49 });
    expect(res.body.order.paymentId).toBeUndefined();
    expect(res.body.order.items[0]).toMatchObject({ name: p.name, price: 19.99, qty: 3 });
    expect(res.body.payment).toEqual({
      keyId: process.env.RAZORPAY_KEY_ID,
      razorpayOrderId: expect.stringMatching(/^order_test/),
      amount: 10897,
      currency: 'INR',
    });
    expect(gw.createOrder).toHaveBeenCalledWith(expect.objectContaining({ amountPaise: 10897, currency: 'INR' }));
    expect(await stockOf(p)).toBe(2);
    expect(String((await Order.findById(res.body.order._id)).userId)).toBe(String(user._id));
  });

  test('validates the shipping address', async () => {
    mockGateway();
    const p = await createProduct();
    const { auth } = await createUser();
    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', auth)
      .send({ items: [{ productId: String(p._id), qty: 1 }], address: { ...address, phone: '12' } });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/phone/);
    expect(await stockOf(p)).toBe(10);
  });

  test('returns 503 and reserves nothing when Razorpay is not configured', async () => {
    jest.spyOn(gateway, 'isConfigured').mockReturnValue(false);
    const p = await createProduct();
    const { auth } = await createUser();
    const res = await placeOrder(auth, [{ productId: String(p._id), qty: 1 }]);
    expect(res.status).toBe(503);
    expect(await Order.countDocuments()).toBe(0);
    expect(await stockOf(p)).toBe(10);
  });

  test('rejects when stock is insufficient', async () => {
    mockGateway();
    const p = await createProduct({ stock: 1 });
    const { auth } = await createUser();
    const res = await placeOrder(auth, [{ productId: String(p._id), qty: 2 }]);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CART_CHANGED');
    expect(await stockOf(p)).toBe(1);
  });

  test('concurrent orders for the last unit: exactly one wins', async () => {
    mockGateway();
    const p = await createProduct({ stock: 1 });
    const buyers = await Promise.all([1, 2, 3, 4, 5].map(() => createUser()));
    const results = await Promise.all(buyers.map(({ auth }) => placeOrder(auth, [{ productId: String(p._id), qty: 1 }])));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(4);
    expect(await stockOf(p)).toBe(0);
  });

  test('partial reservation is rolled back when a later line fails', async () => {
    mockGateway();
    const a = await createProduct({ stock: 5 });
    const b = await createProduct({ stock: 1 });
    const { auth } = await createUser();
    // Another shopper takes b's last unit after the quote, just before our
    // reservation of b runs (a's reservation has already succeeded).
    const original = Product.updateOne.bind(Product);
    jest.spyOn(Product, 'updateOne').mockImplementation(async (filter, update) => {
      if (String(filter._id) === String(b._id) && filter.stock) {
        await original({ _id: b._id }, { $set: { stock: 0 } });
      }
      return original(filter, update);
    });
    const res = await placeOrder(auth, [{ productId: String(a._id), qty: 2 }, { productId: String(b._id), qty: 1 }]);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('INSUFFICIENT_STOCK');
    expect(await stockOf(a)).toBe(5);
    expect(await Order.countDocuments()).toBe(0);
  });

  test('gateway failure cancels the order and releases stock', async () => {
    jest.spyOn(gateway, 'createOrder').mockRejectedValue(new AppError(502, 'Could not start the payment', 'PAYMENT_GATEWAY_ERROR'));
    const p = await createProduct({ stock: 3 });
    const { auth } = await createUser();
    const res = await placeOrder(auth, [{ productId: String(p._id), qty: 2 }]);
    expect(res.status).toBe(502);
    expect(await stockOf(p)).toBe(3);
    const order = await Order.findOne();
    expect(order.status).toBe('Cancelled');
    expect(order.cancelledBy).toBe('system');
  });
});

describe('viewing orders', () => {
  test('users see only their own orders, paginated', async () => {
    mockGateway();
    const p = await createProduct({ stock: 50 });
    const alice = await createUser();
    const bob = await createUser();
    for (let i = 0; i < 3; i += 1) await placeOrder(alice.auth, [{ productId: String(p._id), qty: 1 }]);
    await placeOrder(bob.auth, [{ productId: String(p._id), qty: 1 }]);

    const res = await request(app).get('/api/orders/myorders?limit=2').set('Authorization', alice.auth);
    expect(res.body).toMatchObject({ total: 3, pages: 2 });
    expect(res.body.orders).toHaveLength(2);
    res.body.orders.forEach((o) => expect(String(o.userId)).toBe(String(alice.user._id)));
  });

  test("order detail: owner and admin can read it, others get 404", async () => {
    mockGateway();
    const p = await createProduct();
    const owner = await createUser();
    const other = await createUser();
    const admin = await createAdmin();
    const { body } = await placeOrder(owner.auth, [{ productId: String(p._id), qty: 1 }]);
    const url = `/api/orders/${body.order._id}`;

    expect((await request(app).get(url).set('Authorization', owner.auth)).status).toBe(200);
    expect((await request(app).get(url).set('Authorization', other.auth)).status).toBe(404);
    const asAdmin = await request(app).get(url).set('Authorization', admin.auth);
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.body.userId.email).toBe(owner.user.email);
  });

  test('admin list is admin-only and filterable by status', async () => {
    mockGateway();
    const p = await createProduct();
    const { auth } = await createUser();
    const admin = await createAdmin();
    const { body } = await placeOrder(auth, [{ productId: String(p._id), qty: 1 }]);
    await payOrder(auth, body.payment.razorpayOrderId);
    await placeOrder(auth, [{ productId: String(p._id), qty: 1 }]);

    expect((await request(app).get('/api/orders').set('Authorization', auth)).status).toBe(403);
    const paid = await request(app).get('/api/orders?status=Paid').set('Authorization', admin.auth);
    expect(paid.body.total).toBe(1);
    expect(paid.body.orders[0].userId.name).toBeDefined();
    expect((await request(app).get('/api/orders?status=Bogus').set('Authorization', admin.auth)).status).toBe(400);
  });
});

describe('cancellation', () => {
  test('cancelling a pending order releases its stock exactly once', async () => {
    mockGateway();
    const p = await createProduct({ stock: 4 });
    const { auth } = await createUser();
    const { body } = await placeOrder(auth, [{ productId: String(p._id), qty: 3 }]);
    expect(await stockOf(p)).toBe(1);

    const [a, b] = await Promise.all([
      request(app).post(`/api/orders/${body.order._id}/cancel`).set('Authorization', auth),
      request(app).post(`/api/orders/${body.order._id}/cancel`).set('Authorization', auth),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses[0]).toBe(200);
    expect([400, 409]).toContain(statuses[1]); // already cancelled / lost the race
    expect(await stockOf(p)).toBe(4);
    expect((await Order.findById(body.order._id)).status).toBe('Cancelled');
  });

  test('cancelling a paid order refunds the full amount in paise', async () => {
    const gw = mockGateway();
    const p = await createProduct({ price: 1200, stock: 2 });
    const { auth } = await createUser();
    const { body } = await placeOrder(auth, [{ productId: String(p._id), qty: 1 }]);
    await payOrder(auth, body.payment.razorpayOrderId, 'pay_ABC');

    const res = await request(app).post(`/api/orders/${body.order._id}/cancel`).set('Authorization', auth);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('Cancelled');
    expect(res.body.payment.refundStatus).toBe('processed');
    expect(gw.refund).toHaveBeenCalledWith('pay_ABC', 120000, expect.any(Object));
    expect(await stockOf(p)).toBe(2);
  });

  test('a failed refund is flagged for the admin', async () => {
    mockGateway();
    jest.spyOn(gateway, 'refund').mockRejectedValue(new AppError(502, 'Refund could not be issued'));
    const p = await createProduct({ price: 1200 });
    const { auth } = await createUser();
    const { body } = await placeOrder(auth, [{ productId: String(p._id), qty: 1 }]);
    await payOrder(auth, body.payment.razorpayOrderId);
    const res = await request(app).post(`/api/orders/${body.order._id}/cancel`).set('Authorization', auth);
    expect(res.body.payment.refundStatus).toBe('failed');
  });

  test('shipped orders cannot be cancelled; other users cannot cancel', async () => {
    mockGateway();
    const p = await createProduct();
    const owner = await createUser();
    const other = await createUser();
    const admin = await createAdmin();
    const { body } = await placeOrder(owner.auth, [{ productId: String(p._id), qty: 1 }]);
    expect((await request(app).post(`/api/orders/${body.order._id}/cancel`).set('Authorization', other.auth)).status).toBe(404);

    await payOrder(owner.auth, body.payment.razorpayOrderId);
    await request(app).put(`/api/orders/${body.order._id}/status`).set('Authorization', admin.auth).send({ status: 'Shipped' });
    const res = await request(app).post(`/api/orders/${body.order._id}/cancel`).set('Authorization', owner.auth);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('NOT_CANCELLABLE');
  });
});

describe('admin status updates', () => {
  test('Paid -> Shipped -> Delivered, with no skipping or manual "Paid"', async () => {
    mockGateway();
    const p = await createProduct();
    const { auth } = await createUser();
    const admin = await createAdmin();
    const { body } = await placeOrder(auth, [{ productId: String(p._id), qty: 1 }]);
    const url = `/api/orders/${body.order._id}/status`;
    const set = (status, who = admin.auth) => request(app).put(url).set('Authorization', who).send({ status });

    expect((await set('Shipped')).status).toBe(400); // still unpaid
    expect((await set('Paid')).status).toBe(400); // never settable by hand
    await payOrder(auth, body.payment.razorpayOrderId);
    expect((await set('Delivered')).status).toBe(400); // must ship first
    expect((await set('Shipped', auth)).status).toBe(403);

    const shipped = await set('Shipped');
    expect(shipped.body).toMatchObject({ status: 'Shipped' });
    expect(shipped.body.shippedAt).toBeDefined();
    const delivered = await set('Delivered');
    expect(delivered.body.status).toBe('Delivered');
    expect((await set('Cancelled')).status).toBe(400);
  });
});

describe('expiry of unpaid orders', () => {
  const expire = (id) => Order.updateOne({ _id: id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });

  test('expired orders are cancelled and their stock released', async () => {
    mockGateway();
    const p = await createProduct({ stock: 5 });
    const { auth } = await createUser();
    const { body } = await placeOrder(auth, [{ productId: String(p._id), qty: 2 }]);
    await expire(body.order._id);

    expect(await expirePendingOrders()).toEqual({ expired: 1, recovered: 0 });
    const order = await Order.findById(body.order._id);
    expect(order).toMatchObject({ status: 'Cancelled', cancelledBy: 'system' });
    expect(await stockOf(p)).toBe(5);
    // A second sweep changes nothing.
    expect(await expirePendingOrders()).toEqual({ expired: 0, recovered: 0 });
    expect(await stockOf(p)).toBe(5);
  });

  test('a captured payment found at Razorpay is honoured instead of expiring', async () => {
    const gw = mockGateway();
    const p = await createProduct({ price: 500, stock: 5 });
    const { auth } = await createUser();
    const { body } = await placeOrder(auth, [{ productId: String(p._id), qty: 2 }]);
    await expire(body.order._id);
    gw.fetchOrderPayments.mockResolvedValue([{ id: 'pay_late', status: 'captured', amount: 100000 }]);

    expect(await expirePendingOrders()).toEqual({ expired: 0, recovered: 1 });
    const order = await Order.findById(body.order._id);
    expect(order).toMatchObject({ status: 'Paid', isPaid: true, paymentId: 'pay_late' });
    expect(await stockOf(p)).toBe(3);
  });

  test('unreachable gateway or authorized payment leaves the order pending', async () => {
    const gw = mockGateway();
    const p = await createProduct();
    const { auth } = await createUser();
    const { body } = await placeOrder(auth, [{ productId: String(p._id), qty: 1 }]);
    await expire(body.order._id);

    gw.fetchOrderPayments.mockRejectedValueOnce(new Error('timeout'));
    expect(await expirePendingOrders()).toEqual({ expired: 0, recovered: 0 });
    gw.fetchOrderPayments.mockResolvedValueOnce([{ id: 'pay_x', status: 'authorized', amount: 14900 }]);
    expect(await expirePendingOrders()).toEqual({ expired: 0, recovered: 0 });
    expect((await Order.findById(body.order._id)).status).toBe('Pending');
  });

  test('retry-payment is refused for expired orders', async () => {
    mockGateway();
    const p = await createProduct();
    const { auth } = await createUser();
    const { body } = await placeOrder(auth, [{ productId: String(p._id), qty: 1 }]);
    const retry = await request(app).post(`/api/orders/${body.order._id}/pay`).set('Authorization', auth);
    expect(retry.status).toBe(200);
    expect(retry.body.payment.razorpayOrderId).toBe(body.payment.razorpayOrderId);

    await expire(body.order._id);
    await expirePendingOrders();
    const after = await request(app).post(`/api/orders/${body.order._id}/pay`).set('Authorization', auth);
    expect(after.status).toBe(410);
  });
});
