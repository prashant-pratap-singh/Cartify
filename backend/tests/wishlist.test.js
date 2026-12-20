const request = require('supertest');
const app = require('../app');
const db = require('./helpers/db');
const User = require('../models/User');
const { createUser, createAdmin } = require('./helpers/factory');
const { createProduct } = require('./helpers/products');

beforeAll(db.connect);
afterAll(db.close);
beforeEach(db.clear);

test('requires authentication', async () => {
  expect((await request(app).get('/api/wishlist')).status).toBe(401);
});

test('add, list and remove products', async () => {
  const p1 = await createProduct({ name: 'Lamp' });
  const p2 = await createProduct({ name: 'Rug' });
  const { auth } = await createUser();

  await request(app).post(`/api/wishlist/${p1._id}`).set('Authorization', auth).expect(201);
  const added = await request(app).post(`/api/wishlist/${p2._id}`).set('Authorization', auth);
  expect(added.body.map((p) => p.name)).toEqual(['Lamp', 'Rug']);

  const removed = await request(app).delete(`/api/wishlist/${p1._id}`).set('Authorization', auth);
  expect(removed.body.map((p) => p.name)).toEqual(['Rug']);
  expect((await request(app).get('/api/wishlist').set('Authorization', auth)).body).toHaveLength(1);
});

test('duplicates are impossible, even with concurrent requests', async () => {
  const p = await createProduct();
  const { user, auth } = await createUser();
  await Promise.all([1, 2, 3, 4].map(() => request(app).post(`/api/wishlist/${p._id}`).set('Authorization', auth)));
  expect((await User.findById(user._id)).wishlist).toHaveLength(1);
});

test('unknown and malformed product ids are rejected', async () => {
  const { auth } = await createUser();
  expect((await request(app).post('/api/wishlist/507f1f77bcf86cd799439011').set('Authorization', auth)).status).toBe(404);
  expect((await request(app).post('/api/wishlist/abc').set('Authorization', auth)).status).toBe(400);
});

test('wishlists are per user', async () => {
  const p = await createProduct();
  const a = await createUser();
  const b = await createUser();
  await request(app).post(`/api/wishlist/${p._id}`).set('Authorization', a.auth);
  expect((await request(app).get('/api/wishlist').set('Authorization', b.auth)).body).toEqual([]);
});

test('deleting a product removes it from every wishlist', async () => {
  const p = await createProduct();
  const { user, auth } = await createUser();
  const admin = await createAdmin();
  await request(app).post(`/api/wishlist/${p._id}`).set('Authorization', auth);
  await request(app).delete(`/api/products/${p._id}`).set('Authorization', admin.auth).expect(200);
  expect((await User.findById(user._id)).wishlist).toHaveLength(0);
  expect((await request(app).get('/api/wishlist').set('Authorization', auth)).body).toEqual([]);
});
