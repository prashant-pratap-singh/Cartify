const request = require('supertest');
const app = require('../app');
const db = require('./helpers/db');
const Order = require('../models/Order');
const { createUser, createAdmin } = require('./helpers/factory');
const { createProduct } = require('./helpers/products');
const { mockGateway, placeOrder, payOrder } = require('./helpers/payments');

beforeAll(db.connect);
afterAll(db.close);
beforeEach(db.clear);
afterEach(() => jest.restoreAllMocks());

const list = (auth, query = '') => request(app).get(`/api/orders${query}`).set('Authorization', auth);

async function setup() {
  mockGateway();
  const admin = await createAdmin();
  const asha = await createUser({ name: 'Asha Rao', email: 'asha@example.com' });
  const vik = await createUser({ name: 'Vikram', email: 'vikram@shop.in' });
  const product = await createProduct({ price: 500, stock: 50 });
  const items = [{ productId: String(product._id), qty: 1 }];
  const a = (await placeOrder(asha.auth, items)).body;
  const b = (await placeOrder(vik.auth, items)).body;
  return { admin, asha, vik, a, b };
}

describe('admin order search', () => {
  test('is admin-only', async () => {
    const { auth } = await createUser();
    expect((await list(auth)).status).toBe(403);
  });

  test('finds orders by customer name or email', async () => {
    const { admin, a } = await setup();
    const byName = await list(admin.auth, '?search=asha');
    expect(byName.body.orders.map((o) => o._id)).toEqual([a.order._id]);
    const byEmail = await list(admin.auth, `?search=${encodeURIComponent('vikram@shop')}`);
    expect(byEmail.body.total).toBe(1);
  });

  test('finds orders by full id and by the short id customers see', async () => {
    const { admin, a } = await setup();
    expect((await list(admin.auth, `?search=${a.order._id}`)).body.orders[0]._id).toBe(a.order._id);
    const short = a.order._id.slice(-8).toUpperCase();
    const res = await list(admin.auth, `?search=${encodeURIComponent(`#${short}`)}`);
    expect(res.body.orders.map((o) => o._id)).toEqual([a.order._id]);
  });

  test('finds orders by Razorpay payment and order ids', async () => {
    const { admin, asha, a } = await setup();
    await payOrder(asha.auth, a.payment.razorpayOrderId, 'pay_FindMe123');
    expect((await list(admin.auth, '?search=pay_FindMe123')).body.orders[0]._id).toBe(a.order._id);
    expect((await list(admin.auth, `?search=${a.payment.razorpayOrderId}`)).body.orders[0]._id).toBe(a.order._id);
  });

  test('no match returns an empty page, and input is treated literally', async () => {
    const { admin } = await setup();
    expect((await list(admin.auth, '?search=nobody')).body).toMatchObject({ orders: [], total: 0 });
    expect((await list(admin.auth, `?search=${encodeURIComponent('.*')}`)).body.total).toBe(0);
  });

  test('combines search with the status filter', async () => {
    const { admin, asha, a } = await setup();
    await payOrder(asha.auth, a.payment.razorpayOrderId);
    expect((await list(admin.auth, '?search=asha&status=Paid')).body.total).toBe(1);
    expect((await list(admin.auth, '?search=asha&status=Pending')).body.total).toBe(0);
  });
});

describe('admin order date range', () => {
  test('filters by creation date; a date-only "to" includes that day', async () => {
    const { admin, a, b } = await setup();
    await Order.collection.updateOne({ _id: new Order.base.Types.ObjectId(a.order._id) }, { $set: { createdAt: new Date('2026-03-10T15:00:00Z') } });
    await Order.collection.updateOne({ _id: new Order.base.Types.ObjectId(b.order._id) }, { $set: { createdAt: new Date('2026-03-12T09:00:00Z') } });

    const both = await list(admin.auth, '?from=2026-03-10&to=2026-03-12');
    expect(both.body.total).toBe(2);
    const first = await list(admin.auth, '?from=2026-03-10&to=2026-03-10');
    expect(first.body.orders.map((o) => o._id)).toEqual([a.order._id]);
    expect((await list(admin.auth, '?from=2026-03-11')).body.orders.map((o) => o._id)).toEqual([b.order._id]);
  });

  test('rejects malformed or inverted ranges', async () => {
    const { auth } = await createAdmin();
    expect((await list(auth, '?from=yesterday')).status).toBe(400);
    expect((await list(auth, '?from=2026-13-45')).status).toBe(400);
    expect((await list(auth, '?from=2026-03-12&to=2026-03-01')).status).toBe(400);
    expect((await list(auth, '?from=2026-03-01&from=2026-03-02')).status).toBe(400);
  });
});
