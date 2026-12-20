// The single source of truth for what a cart costs. Prices always come from
// the database; whatever the client sends is only a list of ids + quantities.
const Product = require('../models/Product');
const v = require('../utils/validate');
const {
  FREE_SHIPPING_THRESHOLD_PAISE,
  SHIPPING_FEE_PAISE,
  MAX_QTY_PER_ITEM,
  MAX_LINES_PER_ORDER,
} = require('../config/commerce');

const toPaise = (rupees) => Math.round(rupees * 100);
const toRupees = (paise) => paise / 100;

/** Validate [{productId, qty}] and merge duplicate product lines. */
function normaliseItems(items) {
  if (!Array.isArray(items) || items.length === 0) throw v.bad('Your cart is empty');
  if (items.length > MAX_LINES_PER_ORDER) throw v.bad(`An order can contain at most ${MAX_LINES_PER_ORDER} products`);

  const merged = new Map();
  items.forEach((item, i) => {
    if (!item || typeof item !== 'object') throw v.bad(`Item ${i + 1} is invalid`);
    const productId = v.objectId(item.productId, 'product id');
    const qty = v.number(item.qty, 'Quantity', { min: 1, max: MAX_QTY_PER_ITEM, integer: true });
    merged.set(productId, Math.min(MAX_QTY_PER_ITEM, (merged.get(productId) || 0) + qty));
  });
  return [...merged].map(([productId, qty]) => ({ productId, qty }));
}

const shippingFor = (itemsPaise) =>
  itemsPaise === 0 || itemsPaise >= FREE_SHIPPING_THRESHOLD_PAISE ? 0 : SHIPPING_FEE_PAISE;

/**
 * Price a cart against current catalogue data.
 * Returns every line with availability info plus totals for the lines that
 * can actually be bought. `issues` lists anything the shopper must fix.
 */
async function priceCart(rawItems) {
  const items = normaliseItems(rawItems);
  const products = await Product.find({ _id: { $in: items.map((i) => i.productId) } });
  const byId = new Map(products.map((p) => [String(p._id), p]));

  const lines = [];
  const issues = [];
  let itemsPaise = 0;

  items.forEach(({ productId, qty }) => {
    const p = byId.get(productId);
    if (!p) {
      lines.push({ productId, qty, available: false, issue: 'This product is no longer available' });
      issues.push({ productId, type: 'UNAVAILABLE', message: 'A product in your cart is no longer available' });
      return;
    }
    const line = {
      productId,
      name: p.name,
      imageUrl: p.imageUrl,
      price: p.price,
      qty,
      stock: p.stock,
      available: true,
    };
    if (p.stock <= 0) {
      line.available = false;
      line.issue = 'Out of stock';
      issues.push({ productId, type: 'OUT_OF_STOCK', message: `${p.name} is out of stock` });
    } else if (qty > p.stock) {
      line.available = false;
      line.issue = `Only ${p.stock} left`;
      issues.push({ productId, type: 'INSUFFICIENT_STOCK', message: `Only ${p.stock} of ${p.name} left`, available: p.stock });
    } else {
      line.lineTotal = toRupees(toPaise(p.price) * qty);
      itemsPaise += toPaise(p.price) * qty;
    }
    lines.push(line);
  });

  const shippingPaise = shippingFor(itemsPaise);
  return {
    lines,
    issues,
    itemsPaise,
    shippingPaise,
    totalPaise: itemsPaise + shippingPaise,
    summary: {
      itemsPrice: toRupees(itemsPaise),
      shippingPrice: toRupees(shippingPaise),
      totalAmount: toRupees(itemsPaise + shippingPaise),
      freeShippingThreshold: toRupees(FREE_SHIPPING_THRESHOLD_PAISE),
    },
  };
}

module.exports = { priceCart, normaliseItems, toPaise, toRupees };
