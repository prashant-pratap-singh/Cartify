const express = require('express');
const {
  getProducts,
  getCategories,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
} = require('../controllers/productController');
const { protect } = require('../middleware/authMiddleware');
const { admin } = require('../middleware/adminMiddleware');
const { uploadImage } = require('../middleware/uploadMiddleware');

const router = express.Router();

router.get('/categories', getCategories);
router.route('/').get(getProducts).post(protect, admin, uploadImage, createProduct);
router
  .route('/:id')
  .get(getProductById)
  .put(protect, admin, uploadImage, updateProduct)
  .delete(protect, admin, deleteProduct);

module.exports = router;
