const request = require('supertest');
const app = require('../app');
const db = require('./helpers/db');
const { createUser, createAdmin } = require('./helpers/factory');
const { createProduct } = require('./helpers/products');
const { mockGateway, placeOrder, payOrder } = require('./helpers/payments');

beforeAll(db.connect);
afterAll(db.close);
beforeEach(db.clear);
afterEach(() => jest.restoreAllMocks());

test('is admin-only', async () => {
  const { auth } = await createUser();
  expect((await request(app).get('/api/analytics')).status).toBe(401);
  expect((await request(app).get('/api/analytics').set('Authorization', auth)).status).toBe(403);
});

test('revenue counts only paid, non-cancelled orders', async () => {
  mockGateway();
  const p = await createProduct({ price: 1000, stock: 20 });
  const lowStock = await createProduct({ name: 'Nearly gone', stock: 2 });
  const buyer = await createUser();
  const admin = await createAdmin();
  const item = [{ productId: String(p._id), qty: 1 }];

  const paid = (await placeOrder(buyer.auth, item)).body;
  await payOrder(buyer.auth, paid.payment.razorpayOrderId);

  const refunded = (await placeOrder(buyer.auth, item)).body;
  await payOrder(buyer.auth, refunded.payment.razorpayOrderId);
  await request(app).post(`/api/orders/${refunded.order._id}/cancel`).set('Authorization', buyer.auth);

  await placeOrder(buyer.auth, item); // unpaid

  const res = await request(app).get('/api/analytics').set('Authorization', admin.auth);
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({
    totalRevenue: 1000,
    paidOrders: 1,
    totalOrders: 3,
    totalUsers: 1,
    totalProducts: 2,
    ordersByStatus: { Pending: 1, Paid: 1, Shipped: 0, Delivered: 0, Cancelled: 1 },
    refundsNeedingAttention: 0,
  });
  expect(res.body.lowStock.map((x) => x.name)).toEqual([lowStock.name]);
  expect(res.body.recentOrders).toHaveLength(3);
});
