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

const list = (auth, query = '') => request(app).get(`/api/auth/users${query}`).set('Authorization', auth);

describe('GET /api/auth/users', () => {
  test('is admin-only', async () => {
    const { auth } = await createUser();
    expect((await request(app).get('/api/auth/users')).status).toBe(401);
    expect((await list(auth)).status).toBe(403);
  });

  test('paginates newest first and never exposes secrets', async () => {
    const { auth } = await createAdmin({ name: 'Boss' });
    for (let i = 0; i < 4; i += 1) await createUser({ name: `Shopper ${i}` });
    const res = await list(auth, '?limit=2&page=1');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ page: 1, pages: 3, total: 5 });
    expect(res.body.users.map((u) => u.name)).toEqual(['Shopper 3', 'Shopper 2']);
    res.body.users.forEach((u) => {
      expect(u).not.toHaveProperty('password');
      expect(u).not.toHaveProperty('emailOtp');
      expect(u).not.toHaveProperty('passwordChangedAt');
    });
  });

  test('searches name and email case-insensitively, treating input literally', async () => {
    const { auth } = await createAdmin();
    await createUser({ name: 'Asha Rao', email: 'asha@example.com' });
    await createUser({ name: 'Vikram', email: 'vik.ram@shop.in' });
    expect((await list(auth, '?search=ASHA')).body.users.map((u) => u.name)).toEqual(['Asha Rao']);
    expect((await list(auth, '?search=shop.in')).body.users.map((u) => u.name)).toEqual(['Vikram']);
    // Regex metacharacters must not match everything.
    expect((await list(auth, `?search=${encodeURIComponent('.*')}`)).body.total).toBe(0);
  });

  test('filters by role and verification', async () => {
    const { auth } = await createAdmin();
    await createUser({ isVerified: false });
    await createUser();
    expect((await list(auth, '?role=admin')).body.total).toBe(1);
    expect((await list(auth, '?verified=false')).body.total).toBe(1);
    expect((await list(auth, '?verified=true&role=user')).body.total).toBe(1);
  });

  test('rejects invalid filters and paging', async () => {
    const { auth } = await createAdmin();
    expect((await list(auth, '?role=superuser')).status).toBe(400);
    expect((await list(auth, '?verified=yes')).status).toBe(400);
    expect((await list(auth, '?limit=1000')).status).toBe(400);
    // Repeated parameters arrive as arrays and must not reach the query.
    expect((await list(auth, '?search=a&search=b')).status).toBe(400);
  });

  test('reports order count and spend from paid, non-cancelled orders only', async () => {
    mockGateway();
    const admin = await createAdmin();
    const shopper = await createUser({ name: 'Buyer' });
    const product = await createProduct({ price: 1000, stock: 10 });
    const items = [{ productId: String(product._id), qty: 1 }];

    const paid = await placeOrder(shopper.auth, items);
    expect((await payOrder(shopper.auth, paid.body.payment.razorpayOrderId)).status).toBe(200);
    await placeOrder(shopper.auth, items); // unpaid
    const cancelled = await placeOrder(shopper.auth, items);
    expect((await payOrder(shopper.auth, cancelled.body.payment.razorpayOrderId)).status).toBe(200);
    await request(app).post(`/api/orders/${cancelled.body.order._id}/cancel`).set('Authorization', shopper.auth).send({}).expect(200);

    const row = (await list(admin.auth, '?search=Buyer')).body.users[0];
    expect(row.orderCount).toBe(3);
    expect(row.totalSpent).toBe(1000); // one kept ₹1000 order (free shipping from ₹999)
  });
});
