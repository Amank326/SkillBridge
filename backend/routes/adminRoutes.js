const express = require('express');
const {
  getAdminOverview,
  approveProvider,
  approveIdentity,
  deleteUser,
} = require('../controllers/adminController');
const { protect } = require('../middleware/authMiddleware');
const { roleCheck } = require('../middleware/roleCheck');

const router = express.Router();

router.use(protect, roleCheck('admin'));

router.get('/overview', getAdminOverview);
router.put('/approve-provider/:id', approveProvider);
router.put('/approve-identity/:id', approveIdentity);
router.delete('/users/:id', deleteUser);

module.exports = router;
