const express = require('express');
const {
  createGroupDeal,
  getNearbyGroupDeals,
  getGroupDealByCode,
  joinGroupDeal,
  getProviderMegaBookings,
  updateMegaBookingStatus,
} = require('../controllers/groupDealController');
const { protect } = require('../middleware/authMiddleware');
const { roleCheck } = require('../middleware/roleCheck');

const router = express.Router();

router.post('/', protect, roleCheck('customer'), createGroupDeal);
router.get('/nearby', protect, roleCheck('customer'), getNearbyGroupDeals);
router.get('/code/:inviteCode', protect, roleCheck('customer'), getGroupDealByCode);
router.post('/:id/join', protect, roleCheck('customer'), joinGroupDeal);

router.get(
  '/provider/mega-bookings',
  protect,
  roleCheck('provider'),
  getProviderMegaBookings
);
router.put(
  '/provider/:id/status',
  protect,
  roleCheck('provider'),
  updateMegaBookingStatus
);

module.exports = router;
