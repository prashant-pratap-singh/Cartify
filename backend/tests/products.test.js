const request = require('supertest');
const app = require('../app');
const db = require('./helpers/db');
const Product = require('../models/Product');
const cloudinary = require('../config/cloudinary');
const { createUser, createAdmin } = require('./helpers/factory');
const { createProduct } = require('./helpers/products');

beforeAll(db.connect);
afterAll(db.close);
beforeEach(db.clear);
afterEach(() => jest.restoreAllMocks());

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

const validBody = {
  name: 'Desk Lamp',
  description: 'Warm light',
  price: 1499,
  category: 'Home',
  stock: 5,
  imageUrl: 'https://images.example.com/lamp.jpg',
};

describe('public catalogue', () => {
  beforeEach(async () => {
    await createProduct({ name: 'Red Mug', category: 'Kitchen', price: 250, stock: 4, ratings: 4.5 });
    await createProduct({ name: 'Blue Mug', category: 'Kitchen', price: 300, stock: 0 });
    await createProduct({ name: 'Running Shoes', category: 'Sports', price: 2999, stock: 7, ratings: 3 });
    await createProduct({ name: 'Yoga Mat', category: 'Sports', price: 899, stock: 2 });
  });

  test('lists products with pagination metadata', async () => {
    const res = await request(app).get('/api/products?limit=3');
    expect(res.status).toBe(200);
    expect(res.body.products).toHaveLength(3);
    expect(res.body).toMatchObject({ page: 1, pages: 2, total: 4 });

    const page2 = await request(app).get('/api/products?limit=3&page=2');
    expect(page2.body.products).toHaveLength(1);
  });

  test('searches name case-insensitively', async () => {
    const res = await request(app).get('/api/products?search=MUG');
    expect(res.body.products.map((p) => p.name).sort()).toEqual(['Blue Mug', 'Red Mug']);
  });

  test('search treats regex characters literally', async () => {
    const res = await request(app).get(`/api/products?search=${encodeURIComponent('(a+)+$')}`);
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(0);
  });

  test('filters by category, price range and stock', async () => {
    const cat = await request(app).get('/api/products?category=sports');
    expect(cat.body.total).toBe(2);

    const price = await request(app).get('/api/products?minPrice=260&maxPrice=1000');
    expect(price.body.products.map((p) => p.name).sort()).toEqual(['Blue Mug', 'Yoga Mat']);

    const inStock = await request(app).get('/api/products?category=Kitchen&inStock=true');
    expect(inStock.body.products.map((p) => p.name)).toEqual(['Red Mug']);
  });

  test('sorts by price and rating', async () => {
    const asc = await request(app).get('/api/products?sort=price_asc');
    expect(asc.body.products.map((p) => p.price)).toEqual([250, 300, 899, 2999]);
    const rating = await request(app).get('/api/products?sort=rating');
    expect(rating.body.products[0].name).toBe('Red Mug');
  });

  test('rejects invalid query parameters', async () => {
    expect((await request(app).get('/api/products?sort=evil')).status).toBe(400);
    expect((await request(app).get('/api/products?limit=1000')).status).toBe(400);
    expect((await request(app).get('/api/products?page=0')).status).toBe(400);
    expect((await request(app).get('/api/products?search=a&search=b')).status).toBe(400);
  });

  test('lists distinct categories', async () => {
    const res = await request(app).get('/api/products/categories');
    expect(res.body).toEqual(['Kitchen', 'Sports']);
  });

  test('gets a product by id, 404 for unknown, 400 for malformed', async () => {
    const p = await Product.findOne({ name: 'Red Mug' });
    expect((await request(app).get(`/api/products/${p._id}`)).body.name).toBe('Red Mug');
    expect((await request(app).get('/api/products/507f1f77bcf86cd799439011')).status).toBe(404);
    expect((await request(app).get('/api/products/xyz')).status).toBe(400);
  });
});

describe('admin product management', () => {
  test('anonymous and regular users cannot create, update or delete', async () => {
    const p = await createProduct();
    const { auth } = await createUser();
    expect((await request(app).post('/api/products').send(validBody)).status).toBe(401);
    expect((await request(app).post('/api/products').set('Authorization', auth).send(validBody)).status).toBe(403);
    expect((await request(app).put(`/api/products/${p._id}`).set('Authorization', auth).send({ price: 1 })).status).toBe(403);
    expect((await request(app).delete(`/api/products/${p._id}`).set('Authorization', auth)).status).toBe(403);
    expect(await Product.countDocuments()).toBe(1);
  });

  test('admin creates a product with an image URL', async () => {
    const { auth } = await createAdmin();
    const res = await request(app).post('/api/products').set('Authorization', auth).send(validBody);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: 'Desk Lamp', price: 1499, stock: 5 });
  });

  test.each([
    [{ price: -1 }, /Price must be at least 0/],
    [{ stock: 2.5 }, /whole number/],
    [{ stock: 'lots' }, /must be a number/],
    [{ name: '' }, /Name is required/],
    [{ imageUrl: 'javascript:alert(1)' }, /https/],
    [{ imageUrl: undefined }, /Add a product image/],
  ])('rejects invalid product %j', async (patch, message) => {
    const { auth } = await createAdmin();
    const res = await request(app).post('/api/products').set('Authorization', auth).send({ ...validBody, ...patch });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(message);
  });

  test('file upload without Cloudinary configured returns 503', async () => {
    const { auth } = await createAdmin();
    const res = await request(app)
      .post('/api/products')
      .set('Authorization', auth)
      .field('name', 'Lamp').field('description', 'd').field('price', '10').field('category', 'Home').field('stock', '1')
      .attach('image', PNG, { filename: 'a.png', contentType: 'image/png' });
    expect(res.status).toBe(503);
    expect(res.body.code).toBe('UPLOADS_DISABLED');
  });

  test('file upload streams to Cloudinary when configured', async () => {
    jest.spyOn(cloudinary, 'isCloudinaryConfigured').mockReturnValue(true);
    jest.spyOn(cloudinary.uploader, 'upload_stream').mockImplementation((opts, cb) => ({
      end: () => cb(null, { secure_url: 'https://res.cloudinary.com/demo/lamp.png', public_id: 'cartify/products/lamp' }),
    }));
    const { auth } = await createAdmin();
    const res = await request(app)
      .post('/api/products')
      .set('Authorization', auth)
      .field('name', 'Lamp').field('description', 'd').field('price', '10').field('category', 'Home').field('stock', '0')
      .attach('image', PNG, { filename: 'a.png', contentType: 'image/png' });
    expect(res.status).toBe(201);
    expect(res.body.imageUrl).toBe('https://res.cloudinary.com/demo/lamp.png');
    expect(res.body.stock).toBe(0);
  });

  test('rejects non-image uploads', async () => {
    const { auth } = await createAdmin();
    const res = await request(app)
      .post('/api/products')
      .set('Authorization', auth)
      .field('name', 'Lamp')
      .attach('image', Buffer.from('#!/bin/sh'), { filename: 'x.sh', contentType: 'application/x-sh' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/JPEG, PNG/);
  });

  test('rejects files whose content is not an image even if labelled as one', async () => {
    jest.spyOn(cloudinary, 'isCloudinaryConfigured').mockReturnValue(true);
    const upload = jest.spyOn(cloudinary.uploader, 'upload_stream');
    const { auth } = await createAdmin();
    const res = await request(app)
      .post('/api/products')
      .set('Authorization', auth)
      .field('name', 'Lamp').field('description', 'd').field('price', '10').field('category', 'Home').field('stock', '1')
      .attach('image', Buffer.from('<?php system($_GET["c"]); ?>'), { filename: 'shell.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_IMAGE');
    expect(upload).not.toHaveBeenCalled();
  });

  test('recognises real image signatures', () => {
    const { sniffImage } = require('../services/imageService');
    expect(sniffImage(PNG)).toBe('png');
    expect(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe('jpeg');
    expect(sniffImage(Buffer.from('GIF89a\x01\x00'))).toBe('gif');
    expect(sniffImage(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]))).toBe('webp');
    expect(sniffImage(Buffer.from('%PDF-1.7 ....'))).toBeUndefined();
    expect(sniffImage(Buffer.alloc(0))).toBeUndefined();
  });

  test('update can set price and stock to zero (regression)', async () => {
    const p = await createProduct({ price: 500, stock: 3 });
    const { auth } = await createAdmin();
    const res = await request(app).put(`/api/products/${p._id}`).set('Authorization', auth).send({ price: 0, stock: 0 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ price: 0, stock: 0, name: p.name });
  });

  test('replacing an uploaded image deletes the old Cloudinary asset', async () => {
    jest.spyOn(cloudinary, 'isCloudinaryConfigured').mockReturnValue(true);
    const destroy = jest.spyOn(cloudinary.uploader, 'destroy').mockResolvedValue({ result: 'ok' });
    const p = await createProduct({ imagePublicId: 'cartify/products/old' });
    const { auth } = await createAdmin();
    const res = await request(app)
      .put(`/api/products/${p._id}`)
      .set('Authorization', auth)
      .send({ imageUrl: 'https://images.example.com/new.jpg' });
    expect(res.status).toBe(200);
    expect(destroy).toHaveBeenCalledWith('cartify/products/old');
  });

  test('a failed update removes the newly uploaded image and keeps the old one', async () => {
    jest.spyOn(cloudinary, 'isCloudinaryConfigured').mockReturnValue(true);
    jest.spyOn(cloudinary.uploader, 'upload_stream').mockImplementation((opts, cb) => ({
      end: () => cb(null, { secure_url: 'https://res.cloudinary.com/demo/new.png', public_id: 'cartify/products/new' }),
    }));
    const destroy = jest.spyOn(cloudinary.uploader, 'destroy').mockResolvedValue({ result: 'ok' });
    const p = await createProduct({ imagePublicId: 'cartify/products/old' });
    const { auth } = await createAdmin();
    jest.spyOn(Product.prototype, 'save').mockRejectedValueOnce(new Error('database unavailable'));

    const res = await request(app)
      .put(`/api/products/${p._id}`)
      .set('Authorization', auth)
      .attach('image', PNG, { filename: 'a.png', contentType: 'image/png' });
    expect(res.status).toBe(500);
    expect(destroy).toHaveBeenCalledWith('cartify/products/new');
    expect(destroy).not.toHaveBeenCalledWith('cartify/products/old');
    expect((await Product.findById(p._id)).imagePublicId).toBe('cartify/products/old');
  });

  test('delete removes the product and its image', async () => {
    jest.spyOn(cloudinary, 'isCloudinaryConfigured').mockReturnValue(true);
    const destroy = jest.spyOn(cloudinary.uploader, 'destroy').mockResolvedValue({ result: 'ok' });
    const p = await createProduct({ imagePublicId: 'cartify/products/x' });
    const { auth } = await createAdmin();
    const res = await request(app).delete(`/api/products/${p._id}`).set('Authorization', auth);
    expect(res.status).toBe(200);
    expect(await Product.findById(p._id)).toBeNull();
    expect(destroy).toHaveBeenCalledWith('cartify/products/x');
    expect((await request(app).delete(`/api/products/${p._id}`).set('Authorization', auth)).status).toBe(404);
  });
});

describe('stable pagination', () => {
  // Every product shares the sort value, so only a tiebreaker keeps pages
  // from overlapping or skipping items.
  const walk = async (sort, total, limit) => {
    const seen = [];
    for (let page = 1; page <= Math.ceil(total / limit); page += 1) {
      const res = await request(app).get(`/api/products?sort=${sort}&limit=${limit}&page=${page}`);
      expect(res.status).toBe(200);
      seen.push(...res.body.products.map((p) => p._id));
    }
    return seen;
  };

  test.each(['newest', 'price_asc', 'price_desc', 'rating', 'name'])(
    'sort=%s visits every product exactly once across pages',
    async (sort) => {
      const created = new Date('2026-01-01T00:00:00Z');
      await Product.insertMany(Array.from({ length: 25 }, () => ({
        name: 'Same name', description: 'd', price: 100, category: 'General', stock: 5,
        imageUrl: 'https://example.com/p.jpg', createdAt: created, updatedAt: created, ratings: 4, numReviews: 2,
      })));
      const seen = await walk(sort, 25, 7);
      expect(seen).toHaveLength(25);
      expect(new Set(seen).size).toBe(25);
    }
  );
});

describe('stock sorting', () => {
  const stocks = [0, 7, 3, 3, 12, 0, 5, 3, 1, 9, 0];
  const seed = () => Promise.all(stocks.map((stock, i) => createProduct({ stock, category: i % 2 ? 'Home' : 'Kitchen' })));
  const pages = async (query, limit) => {
    const all = [];
    let page = 1;
    let pagesTotal = 1;
    do {
      const res = await request(app).get(`/api/products?${query}&limit=${limit}&page=${page}`);
      expect(res.status).toBe(200);
      all.push(...res.body.products);
      pagesTotal = res.body.pages;
      page += 1;
    } while (page <= pagesTotal);
    return all;
  };

  test('stock_asc is globally ordered across pages, ties included', async () => {
    await seed();
    const all = await pages('sort=stock_asc', 4);
    expect(all.map((p) => p.stock)).toEqual([...stocks].sort((a, b) => a - b));
    expect(new Set(all.map((p) => p._id)).size).toBe(stocks.length);
  });

  test('stock_desc is globally ordered across pages', async () => {
    await seed();
    const all = await pages('sort=stock_desc', 3);
    expect(all.map((p) => p.stock)).toEqual([...stocks].sort((a, b) => b - a));
  });

  test('combines with filters and reports correct page counts', async () => {
    await seed();
    const first = await request(app).get('/api/products?sort=stock_asc&category=Home&limit=2');
    const home = stocks.filter((_, i) => i % 2).sort((a, b) => a - b);
    expect(first.body).toMatchObject({ total: home.length, pages: Math.ceil(home.length / 2) });
    const all = await pages('sort=stock_asc&category=Home', 2);
    expect(all.map((p) => p.stock)).toEqual(home);
  });

  test('unknown sort keys are rejected', async () => {
    expect((await request(app).get('/api/products?sort=stock')).status).toBe(400);
  });
});
