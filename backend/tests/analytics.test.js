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
  expect(res.body.lowStockCount).toBe(1);
  expect(res.body.recentOrders).toHaveLength(3);
});

test('low stock: exact count beyond the listed items, lowest stock first', async () => {
  const admin = await createAdmin();
  const { LOW_STOCK_THRESHOLD } = require('../config/commerce');
  for (let i = 0; i < 12; i++) await createProduct({ name: `Low ${i}`, stock: i % (LOW_STOCK_THRESHOLD + 1) });
  await createProduct({ name: 'Plenty', stock: LOW_STOCK_THRESHOLD + 1 });
  const res = await request(app).get('/api/analytics').set('Authorization', admin.auth);
  expect(res.body.lowStockCount).toBe(12);
  expect(res.body.lowStock).toHaveLength(10);
  const stocks = res.body.lowStock.map((p) => p.stock);
  expect(stocks).toEqual([...stocks].sort((x, y) => x - y));
  expect(res.body.lowStock.map((p) => p.name)).not.toContain('Plenty');
});

describe('GET /api/analytics/sales', () => {
  const Order = require('../models/Order');
  const sales = (auth, q = '') => request(app).get(`/api/analytics/sales${q}`).set('Authorization', auth);
  const setPaidAt = (id, iso) => Order.collection.updateOne({ _id: new Order.base.Types.ObjectId(id) }, { $set: { paidAt: new Date(iso) } });

  // Realistic mix: several products and quantities, a shipping fee, fractional
  // prices, every lifecycle state, and payments exactly on range boundaries.
  async function seed() {
    mockGateway();
    const admin = await createAdmin();
    const buyer = await createUser();
    const lamp = await createProduct({ name: 'Lamp', price: 1500, stock: 50 });
    const mug = await createProduct({ name: 'Mug', price: 299.5, stock: 50 });
    const rug = await createProduct({ name: 'Rug', price: 4000, stock: 50 });
    const line = (p, qty) => ({ productId: String(p._id), qty });

    const buy = async (items, paidAtIso) => {
      const { order, payment } = (await placeOrder(buyer.auth, items)).body;
      if (paidAtIso) {
        expect((await payOrder(buyer.auth, payment.razorpayOrderId)).status).toBe(200);
        await setPaidAt(order._id, paidAtIso);
      }
      return order;
    };
    const advance = (id, status) =>
      request(app).put(`/api/orders/${id}/status`).set('Authorization', admin.auth).send({ status }).expect(200);

    await buy([line(lamp, 2)], '2026-03-10T00:00:00.000Z'); //            3000.00, from-boundary: in
    const o2 = await buy([line(mug, 3)], '2026-03-10T23:59:59.999Z'); //    898.50 + 49 shipping = 947.50
    await advance(o2._id, 'Shipped');
    const o3 = await buy([line(rug, 1), line(mug, 1)], '2026-03-12T23:59:59.999Z'); // 4299.50, to-boundary: in
    await advance(o3._id, 'Shipped');
    await advance(o3._id, 'Delivered');
    await buy([line(rug, 1)], '2026-03-13T00:00:00.000Z'); //              4000.00, after range
    const o5 = await buy([line(lamp, 1)], '2026-03-11T10:00:00.000Z'); //  paid then cancelled: never revenue
    await request(app).post(`/api/orders/${o5._id}/cancel`).set('Authorization', buyer.auth).send({}).expect(200);
    await buy([line(mug, 1)]); //                                          unpaid: never revenue
    await buy([line(lamp, 1)], '2026-03-09T23:59:59.999Z'); //             1500.00, before range
    return { admin };
  }

  test('is admin-only', async () => {
    const { auth } = await createUser();
    expect((await request(app).get('/api/analytics/sales')).status).toBe(401);
    expect((await sales(auth)).status).toBe(403);
  });

  test('totals, daily series and top products match a hand calculation', async () => {
    const { admin } = await seed();
    const res = await sales(admin.auth, '?from=2026-03-10&to=2026-03-12');
    expect(res.status).toBe(200);
    expect(res.body.from).toBe('2026-03-10T00:00:00.000Z');
    expect(res.body.to).toBe('2026-03-13T00:00:00.000Z');
    expect(res.body.totals).toEqual({ revenue: 8247, orders: 3, itemsSold: 7, averageOrderValue: 2749 });
    expect(res.body.series).toEqual([
      { date: '2026-03-10', revenue: 3947.5, orders: 2 },
      { date: '2026-03-11', revenue: 0, orders: 0 },
      { date: '2026-03-12', revenue: 4299.5, orders: 1 },
    ]);
    expect(res.body.topProducts.map(({ name, quantity, revenue }) => ({ name, quantity, revenue }))).toEqual([
      { name: 'Rug', quantity: 1, revenue: 4000 },
      { name: 'Lamp', quantity: 2, revenue: 3000 },
      { name: 'Mug', quantity: 4, revenue: 1198 },
    ]);
  });

  test('a single-day range covers exactly that UTC day', async () => {
    const { admin } = await seed();
    const res = await sales(admin.auth, '?from=2026-03-10&to=2026-03-10');
    expect(res.body.totals).toMatchObject({ revenue: 3947.5, orders: 2 });
    expect(res.body.series).toHaveLength(1);
  });

  test('all-time sales agree with the overview revenue', async () => {
    const { admin } = await seed();
    const overview = (await request(app).get('/api/analytics').set('Authorization', admin.auth)).body;
    const wide = (await sales(admin.auth, '?from=2026-01-01&to=2026-12-31')).body;
    expect(overview.totalRevenue).toBe(13747); // 8247 + 4000 + 1500
    expect(wide.totals.revenue).toBe(overview.totalRevenue);
    expect(wide.totals.orders).toBe(overview.paidOrders);
  });

  test('defaults to the last 30 days including today, zero-filled', async () => {
    const admin = await createAdmin();
    const res = await sales(admin.auth);
    expect(res.status).toBe(200);
    expect(res.body.series).toHaveLength(30);
    expect(res.body.series.at(-1).date).toBe(new Date().toISOString().slice(0, 10));
    expect(res.body.totals).toEqual({ revenue: 0, orders: 0, itemsSold: 0, averageOrderValue: 0 });
    expect(res.body.topProducts).toEqual([]);
  });

  test('rejects malformed, inverted and oversized ranges', async () => {
    const admin = await createAdmin();
    expect((await sales(admin.auth, '?from=March')).status).toBe(400);
    expect((await sales(admin.auth, '?from=2026-03-10&to=2026-03-01')).status).toBe(400);
    expect((await sales(admin.auth, '?from=2024-01-01&to=2026-01-01')).status).toBe(400);
    expect((await sales(admin.auth, '?from=2030-01-01')).status).toBe(400); // only a start, after today
  });
});
