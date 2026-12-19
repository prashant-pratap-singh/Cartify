const Product = require('../../models/Product');

let seq = 0;

function createProduct(overrides = {}) {
  seq += 1;
  return Product.create({
    name: `Product ${seq}`,
    description: 'A test product',
    price: 100,
    category: 'General',
    stock: 10,
    imageUrl: 'https://example.com/p.jpg',
    ...overrides,
  });
}

module.exports = { createProduct };
