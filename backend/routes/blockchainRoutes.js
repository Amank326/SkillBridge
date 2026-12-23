const express = require('express');
const {
  getPublicTransparencyLedger,
  verifyBlockchainIntegrity,
  getProviderDidCertificate,
  syncVerifiedDids,
} = require('../controllers/blockchainController');
const { protect } = require('../middleware/authMiddleware');
const { roleCheck } = require('../middleware/roleCheck');

const router = express.Router();

// Public Transparency Portal & Provider DID Certificate lookup
router.get('/public', getPublicTransparencyLedger);
router.get('/did/:providerId', getProviderDidCertificate);

// Admin-only full SHA-256 chain & DB tamper audit
router.get('/verify', protect, roleCheck('admin'), verifyBlockchainIntegrity);
router.post('/sync-dids', protect, roleCheck('admin'), syncVerifiedDids);

module.exports = router;
