const mongoose = require('mongoose');

// Field names userId / items.productId / qty / price / totalAmount / address /
// paymentId / status are kept from the original schema so existing orders
// remain readable.
const orderItemSchema = new mongoose.Schema({
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  // Snapshot at purchase time: order history must not change when the
  // product is edited or deleted later.
  name: { type: String },
  imageUrl: { type: String },
  qty: { type: Number, required: true, min: 1 },
  price: { type: Number, required: true, min: 0 }, // unit price in INR
}, { _id: false });

const ORDER_STATUSES = ['Pending', 'Paid', 'Shipped', 'Delivered', 'Cancelled'];

const orderSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  items: { type: [orderItemSchema], validate: [(v) => v.length > 0, 'Order has no items'] },
  itemsPrice: { type: Number, min: 0 },
  shippingPrice: { type: Number, min: 0, default: 0 },
  totalAmount: { type: Number, required: true, min: 0 },
  currency: { type: String, default: 'INR' },
  address: {
    fullName: { type: String, required: true },
    phone: { type: String },
    street: { type: String, required: true },
    city: { type: String, required: true },
    state: { type: String },
    postalCode: { type: String, required: true },
    country: { type: String, required: true },
  },

  // Pending = awaiting payment, Paid = payment confirmed by the server.
  status: { type: String, enum: ORDER_STATUSES, default: 'Pending' },
  isPaid: { type: Boolean, default: false },
  paidAt: { type: Date },
  paymentId: { type: String }, // Razorpay payment id once paid
  payment: {
    provider: { type: String, default: 'razorpay' },
    razorpayOrderId: { type: String },
    razorpayPaymentId: { type: String },
    lastFailureReason: { type: String },
    refundId: { type: String },
    refundStatus: { type: String, enum: ['none', 'pending', 'processed', 'failed'], default: 'none' },
  },

  // True once reserved stock has been returned (cancel/expiry); guards
  // against returning it twice.
  stockReleased: { type: Boolean, default: false },
  expiresAt: { type: Date }, // only while Pending
  shippedAt: { type: Date },
  deliveredAt: { type: Date },
  cancelledAt: { type: Date },
  cancelledBy: { type: String, enum: ['user', 'admin', 'system'] },
  cancelReason: { type: String },
}, { timestamps: true });

orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ status: 1, expiresAt: 1 });
// Sales analytics: paid orders by payment date.
orderSchema.index({ isPaid: 1, paidAt: -1 });
orderSchema.index({ 'payment.razorpayOrderId': 1 }, { unique: true, sparse: true });
orderSchema.index({ 'payment.razorpayPaymentId': 1 }, { unique: true, sparse: true });

orderSchema.statics.STATUSES = ORDER_STATUSES;

module.exports = mongoose.model('Order', orderSchema);
