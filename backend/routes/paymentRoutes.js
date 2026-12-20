const express = require('express');
const { verifyPayment, handleWebhook } = require('../controllers/paymentController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

// Orders (and their Razorpay orders) are created by POST /api/orders with
// server-side pricing; there is deliberately no "create payment for amount X"
// endpoint.
router.post('/verify', protect, verifyPayment);
router.post('/webhook', handleWebhook);

module.exports = router;
