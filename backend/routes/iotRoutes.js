const express = require('express');
const {
  authorizeDevice,
  getMyDevices,
  revokeDevice,
  processIoTWebhook,
  simulateDeviceEvent,
} = require('../controllers/iotController');
const { protect } = require('../middleware/authMiddleware');
const { roleCheck } = require('../middleware/roleCheck');

const router = express.Router();

// OAuth 2.0 consent & device token management (Customer authenticated)
router.post('/oauth/authorize', protect, roleCheck('customer'), authorizeDevice);
router.get('/devices', protect, roleCheck('customer'), getMyDevices);
router.delete('/devices/:id/revoke', protect, roleCheck('customer'), revokeDevice);

// Virtual Device simulator for dashboard testing (Customer authenticated)
router.post('/simulate', protect, roleCheck('customer'), simulateDeviceEvent);

// MQTT / Device Webhook ingestion (Authenticated via OAuth 2.0 Bearer device token)
router.post('/webhook/telemetry', processIoTWebhook);

module.exports = router;
