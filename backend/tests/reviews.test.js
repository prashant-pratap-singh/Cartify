const request = require('supertest');
const app = require('../app');
const db = require('./helpers/db');
const Product = require('../models/Product');
const Order = require('../models/Order');
const { createUser, createAdmin } = require('./helpers/factory');
const { createProduct } = require('./helpers/products');
const { address } = require('./helpers/payments');

beforeAll(db.connect);
afterAll(db.close);
beforeEach(db.clear);

const deliveredOrder = (user, product) =>
  Order.create({
    userId: user._id,
    items: [{ productId: product._id, name: product.name, qty: 1, price: product.price }],
    totalAmount: product.price,
    address,
    status: 'Delivered',
    isPaid: true,
  });

test('only customers with a delivered order can review', async () => {
  const p = await createProduct();
  const { auth } = await createUser();
  const res = await request(app).post(`/api/products/${p._id}/reviews`).set('Authorization', auth).send({ rating: 5, comment: 'Great' });
  expect(res.status).toBe(403);
});

test('reviews update the product rating; a second review replaces the first', async () => {
  const p = await createProduct();
  const a = await createUser();
  const b = await createUser();
  await deliveredOrder(a.user, p);
  await deliveredOrder(b.user, p);

  await request(app).post(`/api/products/${p._id}/reviews`).set('Authorization', a.auth).send({ rating: 5, comment: 'Great' }).expect(201);
  await request(app).post(`/api/products/${p._id}/reviews`).set('Authorization', b.auth).send({ rating: 2, comment: 'Meh' }).expect(201);
  expect(await Product.findById(p._id)).toMatchObject({ ratings: 3.5, numReviews: 2 });

  await request(app).post(`/api/products/${p._id}/reviews`).set('Authorization', a.auth).send({ rating: 3, comment: 'Changed my mind' });
  expect(await Product.findById(p._id)).toMatchObject({ ratings: 2.5, numReviews: 2 });

  const list = await request(app).get(`/api/products/${p._id}/reviews`);
  expect(list.body).toHaveLength(2);
  expect(list.body.find((r) => r.comment === 'Changed my mind').rating).toBe(3);
});

test('validates rating and comment', async () => {
  const p = await createProduct();
  const { user, auth } = await createUser();
  await deliveredOrder(user, p);
  const url = `/api/products/${p._id}/reviews`;
  expect((await request(app).post(url).set('Authorization', auth).send({ rating: 6, comment: 'x' })).status).toBe(400);
  expect((await request(app).post(url).set('Authorization', auth).send({ rating: 4.5, comment: 'x' })).status).toBe(400);
  expect((await request(app).post(url).set('Authorization', auth).send({ rating: 4, comment: '' })).status).toBe(400);
});

test('authors and admins can delete; others cannot', async () => {
  const p = await createProduct();
  const author = await createUser();
  const other = await createUser();
  const admin = await createAdmin();
  await deliveredOrder(author.user, p);
  const { body } = await request(app).post(`/api/products/${p._id}/reviews`).set('Authorization', author.auth).send({ rating: 4, comment: 'Nice' });
  const url = `/api/products/${p._id}/reviews/${body._id}`;

  expect((await request(app).delete(url).set('Authorization', other.auth)).status).toBe(404);
  expect((await request(app).delete(url).set('Authorization', admin.auth)).status).toBe(200);
  expect(await Product.findById(p._id)).toMatchObject({ ratings: 0, numReviews: 0 });
});
