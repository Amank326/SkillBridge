const express = require('express');
const { addReview, getProviderReviews } = require('../controllers/reviewController');
const { protect } = require('../middleware/authMiddleware');
const { roleCheck } = require('../middleware/roleCheck');

const router = express.Router();

router.post('/add', protect, roleCheck('customer'), addReview);
router.get('/provider/:providerId', getProviderReviews);

module.exports = router;
