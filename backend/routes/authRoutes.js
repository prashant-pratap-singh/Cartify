const express = require('express');
const {
  registerUser,
  verifyEmail,
  resendOtp,
  loginUser,
  getMe,
  updateMe,
  changePassword,
} = require('../controllers/authController');
const {
  listAddresses,
  addAddress,
  updateAddress,
  deleteAddress,
  setDefaultAddress,
} = require('../controllers/addressController');
const { listUsers, setUserRole } = require('../controllers/userAdminController');
const { protect } = require('../middleware/authMiddleware');
const { admin } = require('../middleware/adminMiddleware');
const { authLimiter } = require('../middleware/rateLimiters');

const router = express.Router();

router.post('/register', authLimiter, registerUser);
router.post('/verify-email', authLimiter, verifyEmail);
router.post('/resend-otp', authLimiter, resendOtp);
router.post('/login', authLimiter, loginUser);

router.route('/me').get(protect, getMe).put(protect, updateMe);
router.put('/me/password', protect, authLimiter, changePassword);

router.route('/me/addresses').get(protect, listAddresses).post(protect, addAddress);
router.route('/me/addresses/:id').put(protect, updateAddress).delete(protect, deleteAddress);
router.put('/me/addresses/:id/default', protect, setDefaultAddress);

router.get('/users', protect, admin, listUsers);
router.put('/users/:id/role', protect, admin, setUserRole);

module.exports = router;
