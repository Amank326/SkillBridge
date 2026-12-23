const express = require('express');
const {
  createBooking,
  quickBook,
  getMyBookings,
  getTransactionHistory,
  updateBookingStatus,
  releaseEscrow,
  markCashReceived,
  completeRemoteConsultation,
  disputeBooking,
  optimizeProviderRoute,
  getVerifiedProvidersByCategory,
  getNearbyProviders,
  getProviderProfile,
} = require('../controllers/bookingController');
const { protect } = require('../middleware/authMiddleware');
const { roleCheck } = require('../middleware/roleCheck');

const router = express.Router();

// Public provider discovery & profile routes
router.get('/providers/nearby', getNearbyProviders);
router.get('/provider-profile/:id', getProviderProfile);
router.get('/providers/:category', getVerifiedProvidersByCategory);

// Authenticated booking workflow routes
router.post('/book', protect, roleCheck('customer'), createBooking);
router.post('/quick-book', protect, roleCheck('customer'), quickBook);
router.get(
  '/my-bookings',
  protect,
  roleCheck('customer', 'provider'),
  getMyBookings
);
router.get(
  '/transactions',
  protect,
  roleCheck('customer', 'provider', 'admin'),
  getTransactionHistory
);
router.put(
  '/update-status/:id',
  protect,
  roleCheck('customer', 'provider'),
  updateBookingStatus
);
router.put(
  '/release-escrow/:id',
  protect,
  roleCheck('customer'),
  releaseEscrow
);
router.put(
  '/mark-cash-received/:id',
  protect,
  roleCheck('provider'),
  markCashReceived
);
router.post(
  '/complete-consultation/:id',
  protect,
  roleCheck('customer', 'provider'),
  completeRemoteConsultation
);
router.post(
  '/dispute/:id',
  protect,
  roleCheck('customer'),
  disputeBooking
);
router.get(
  '/provider/optimize-route',
  protect,
  roleCheck('provider'),
  optimizeProviderRoute
);

module.exports = router;
