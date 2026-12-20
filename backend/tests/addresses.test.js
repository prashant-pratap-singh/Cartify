const request = require('supertest');
const app = require('../app');
const db = require('./helpers/db');
const { createUser } = require('./helpers/factory');
const { address } = require('./helpers/payments');

beforeAll(db.connect);
afterAll(db.close);
beforeEach(db.clear);

const URL = '/api/auth/me/addresses';

test('requires authentication', async () => {
  expect((await request(app).get(URL)).status).toBe(401);
});

test('first address becomes the default; one default at all times', async () => {
  const { auth } = await createUser();
  const first = await request(app).post(URL).set('Authorization', auth).send(address);
  expect(first.status).toBe(201);
  expect(first.body[0].isDefault).toBe(true);

  const second = await request(app).post(URL).set('Authorization', auth).send({ ...address, city: 'Pune', isDefault: true });
  expect(second.body.filter((a) => a.isDefault).map((a) => a.city)).toEqual(['Pune']);

  const removed = await request(app).delete(`${URL}/${second.body[1]._id}`).set('Authorization', auth);
  expect(removed.body).toHaveLength(1);
  expect(removed.body[0].isDefault).toBe(true);
});

test('updates an address with validation', async () => {
  const { auth } = await createUser();
  const { body } = await request(app).post(URL).set('Authorization', auth).send(address);
  const id = body[0]._id;
  const bad = await request(app).put(`${URL}/${id}`).set('Authorization', auth).send({ ...address, postalCode: '!' });
  expect(bad.status).toBe(400);
  const ok = await request(app).put(`${URL}/${id}`).set('Authorization', auth).send({ ...address, street: '7 New St' });
  expect(ok.body[0].street).toBe('7 New St');
});

test('caps saved addresses at 5', async () => {
  const { auth } = await createUser();
  for (let i = 0; i < 5; i += 1) await request(app).post(URL).set('Authorization', auth).send(address).expect(201);
  expect((await request(app).post(URL).set('Authorization', auth).send(address)).status).toBe(400);
});

test("cannot touch another user's address", async () => {
  const a = await createUser();
  const b = await createUser();
  const { body } = await request(app).post(URL).set('Authorization', a.auth).send(address);
  const res = await request(app).delete(`${URL}/${body[0]._id}`).set('Authorization', b.auth);
  expect(res.status).toBe(404);
  expect((await request(app).get(URL).set('Authorization', a.auth)).body).toHaveLength(1);
});

describe('default address selection', () => {
  test('switches the default without resending the address', async () => {
    const { auth } = await createUser();
    await request(app).post(URL).set('Authorization', auth).send(address);
    const { body } = await request(app).post(URL).set('Authorization', auth).send({ ...address, city: 'Pune' });
    const pune = body.find((a) => a.city === 'Pune');
    expect(pune.isDefault).toBe(false);

    const res = await request(app).put(`${URL}/${pune._id}/default`).set('Authorization', auth);
    expect(res.status).toBe(200);
    expect(res.body.filter((a) => a.isDefault).map((a) => a.city)).toEqual(['Pune']);
  });

  test('404 for an unknown or foreign address, 400 for a malformed id', async () => {
    const a = await createUser();
    const b = await createUser();
    const { body } = await request(app).post(URL).set('Authorization', a.auth).send(address);
    expect((await request(app).put(`${URL}/${body[0]._id}/default`).set('Authorization', b.auth)).status).toBe(404);
    expect((await request(app).put(`${URL}/not-an-id/default`).set('Authorization', a.auth)).status).toBe(400);
  });

  test('requires authentication', async () => {
    expect((await request(app).put(`${URL}/${'a'.repeat(24)}/default`)).status).toBe(401);
  });
});

describe('ownership and malformed input', () => {
  test("cannot update another user's address, and it stays unchanged", async () => {
    const a = await createUser();
    const b = await createUser();
    const { body } = await request(app).post(URL).set('Authorization', a.auth).send(address);
    const res = await request(app).put(`${URL}/${body[0]._id}`).set('Authorization', b.auth).send({ ...address, city: 'Hacked' });
    expect(res.status).toBe(404);
    const mine = await request(app).get(URL).set('Authorization', a.auth);
    expect(mine.body[0].city).toBe(address.city);
  });

  test('malformed ids are rejected with 400', async () => {
    const { auth } = await createUser();
    expect((await request(app).put(`${URL}/123`).set('Authorization', auth).send(address)).status).toBe(400);
    expect((await request(app).delete(`${URL}/123`).set('Authorization', auth)).status).toBe(400);
  });

  test('rejects missing fields, wrong types and operator objects', async () => {
    const { auth } = await createUser();
    const post = (body) => request(app).post(URL).set('Authorization', auth).send(body);
    expect((await post({})).status).toBe(400);
    expect((await post({ ...address, phone: '12' })).status).toBe(400);
    expect((await post({ ...address, city: { $gt: '' } })).status).toBe(400);
    expect((await post({ ...address, fullName: ['x', 'y'] })).status).toBe(400);
    expect((await request(app).get(URL).set('Authorization', auth)).body).toHaveLength(0);
  });

  test('unknown fields are not stored', async () => {
    const { auth } = await createUser();
    const res = await request(app).post(URL).set('Authorization', auth).send({ ...address, role: 'admin', _id: 'x', userId: 'y' });
    expect(res.status).toBe(201);
    expect(res.body[0]).not.toHaveProperty('role');
    expect(res.body[0]).not.toHaveProperty('userId');
  });
});
