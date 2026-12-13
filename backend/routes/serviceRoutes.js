const express = require('express');
const {
  getMyServiceProfile,
  upsertServiceProfile,
  deleteService,
} = require('../controllers/serviceController');
const { protect } = require('../middleware/authMiddleware');
const { roleCheck } = require('../middleware/roleCheck');

const router = express.Router();

router.get('/my-profile', protect, roleCheck('provider'), getMyServiceProfile);
router.post('/profile', protect, roleCheck('provider'), upsertServiceProfile);
router.delete('/:id', protect, roleCheck('provider'), deleteService);

module.exports = router;
