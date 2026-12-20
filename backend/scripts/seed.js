// Adds sample products for local development and demos.
// Safe to run repeatedly: it does nothing if any product already exists.
// Usage: npm run seed
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const Product = require('../models/Product');

// Placeholder photos (picsum.photos, deterministic per seed). Replace with
// real product images before going live.
const img = (seed) => `https://picsum.photos/seed/cartify-${seed}/800/800`;

const PRODUCTS = [
  { name: 'Ceramic Pour-Over Coffee Set', category: 'Kitchen', price: 1899, stock: 24, description: 'Hand-glazed ceramic dripper with a matching 600 ml server. Brews two cups of clean, bright coffee.' },
  { name: 'Cast Iron Skillet 26 cm', category: 'Kitchen', price: 2499, stock: 12, description: 'Pre-seasoned cast iron that goes from stovetop to oven. Even heat for searing, baking and frying.' },
  { name: 'Bamboo Cutting Board Trio', category: 'Kitchen', price: 899, stock: 40, description: 'Three nesting boards in sustainable bamboo, with juice grooves on the large board.' },
  { name: 'Linen Throw Blanket', category: 'Home', price: 2199, stock: 15, description: 'Stonewashed pure linen, 130 x 170 cm. Breathable in summer, layered in winter.' },
  { name: 'Matte Stoneware Vase', category: 'Home', price: 749, stock: 30, description: 'Minimal 22 cm vase in a sand-coloured matte glaze. Watertight for fresh stems.' },
  { name: 'Brass Desk Lamp', category: 'Home', price: 3499, stock: 4, description: 'Adjustable arm, warm 2700K LED bulb included, weighted base for stability.' },
  { name: 'Wireless Over-Ear Headphones', category: 'Electronics', price: 5999, stock: 18, description: 'Active noise cancelling, 35-hour battery, USB-C fast charging and a foldable design.' },
  { name: 'Mechanical Keyboard 75%', category: 'Electronics', price: 4599, stock: 9, description: 'Hot-swappable switches, aluminium case, white backlight, wired and Bluetooth.' },
  { name: '20,000 mAh Power Bank', category: 'Electronics', price: 1799, stock: 0, description: '22.5 W fast charging over USB-C and USB-A. Charges a phone about four times.' },
  { name: 'Cotton Crew T-Shirt', category: 'Apparel', price: 599, stock: 60, description: 'Heavyweight 220 GSM combed cotton, relaxed fit, pre-shrunk.' },
  { name: 'Everyday Canvas Tote', category: 'Apparel', price: 499, stock: 3, description: 'Heavy canvas tote with an inner zip pocket. Fits a 14-inch laptop.' },
  { name: 'Merino Wool Socks (3 pairs)', category: 'Apparel', price: 999, stock: 25, description: 'Soft, temperature-regulating merino blend with reinforced heel and toe.' },
];

(async () => {
  if (!process.env.MONGO_URI) {
    console.error('MONGO_URI is not set');
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  const existing = await Product.countDocuments();
  if (existing > 0) {
    console.log(`Catalogue already has ${existing} products; nothing seeded.`);
  } else {
    await Product.insertMany(PRODUCTS.map((p, i) => ({ ...p, imageUrl: img(i + 1) })));
    console.log(`Seeded ${PRODUCTS.length} sample products.`);
  }
  await mongoose.disconnect();
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
