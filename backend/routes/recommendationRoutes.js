const express = require('express');
const {
  getPersonalizedFeed,
  getCheckoutAddOns,
  getTrendingAreaFeed,
  getCorrelationMatrix,
  triggerDormantRecovery,
} = require('../controllers/recommendationController');
const { protect } = require('../middleware/authMiddleware');
const { roleCheck } = require('../middleware/roleCheck');

const router = express.Router();

// Checkout cross-sell add-ons & 24h area trends
router.get('/addons/:category', getCheckoutAddOns);
router.get('/trending', getTrendingAreaFeed);

// Personalized Customer "Smart Suggestions"
router.get('/for-you', protect, roleCheck('customer'), getPersonalizedFeed);

// Admin Correlation Matrix & 30-day Dormant User Re-engagement trigger
router.get('/correlation-matrix', protect, roleCheck('admin'), getCorrelationMatrix);
router.post('/dormant-recovery', protect, roleCheck('admin'), triggerDormantRecovery);

module.exports = router;
