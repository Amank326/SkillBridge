const express = require('express');
const {
  getAdminTelemetry,
  getAdminOverview,
  approveProvider,
  approveIdentity,
  rejectIdentity,
  toggleKycGuardrail,
  deleteUser,
  resolveDispute,
  triggerFraudScan,
  updateFraudAlertStatus,
} = require('../controllers/adminController');
const { protect } = require('../middleware/authMiddleware');
const { roleCheck } = require('../middleware/roleCheck');

const router = express.Router();

router.use(protect, roleCheck('admin'));

router.get('/telemetry', getAdminTelemetry);
router.get('/overview', getAdminOverview);
router.put('/approve-provider/:id', approveProvider);
router.put('/approve-identity/:id', approveIdentity);
router.put('/kyc/approve/:id', approveIdentity);
router.put('/kyc/reject/:id', rejectIdentity);
router.put('/kyc-guardrail', toggleKycGuardrail);
router.put('/disputes/resolve/:id', resolveDispute);
router.post('/fraud-scan', triggerFraudScan);
router.put('/fraud-alerts/:id', updateFraudAlertStatus);
router.delete('/users/:id', deleteUser);

module.exports = router;
