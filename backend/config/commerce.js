// Store rules in one place. Amounts are in paise (1 INR = 100 paise) so all
// order maths is done in integers.
module.exports = {
  CURRENCY: 'INR',
  FREE_SHIPPING_THRESHOLD_PAISE: 999_00, // orders of ₹999 or more ship free
  SHIPPING_FEE_PAISE: 49_00,
  MAX_QTY_PER_ITEM: 10,
  MAX_LINES_PER_ORDER: 50,
  // Unpaid orders hold stock for this long before being cancelled.
  PENDING_ORDER_TTL_MS: 30 * 60 * 1000,
  EXPIRY_SWEEP_INTERVAL_MS: 5 * 60 * 1000,
  LOW_STOCK_THRESHOLD: 5,
};
