const express = require('express');
const { getAdminStats, getSales } = require('../controllers/analyticsController');
const { protect } = require('../middleware/authMiddleware');
const { admin } = require('../middleware/adminMiddleware');

const router = express.Router();

router.get('/', protect, admin, getAdminStats);
router.get('/sales', protect, admin, getSales);

module.exports = router;