const express = require('express');
const {
  getVapidPublicKey,
  savePushSubscription,
  removePushSubscription,
  getMyNotifications,
  markAllNotificationsRead,
} = require('../controllers/notificationController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.get('/vapid-public-key', getVapidPublicKey);

router.use(protect);

router.get('/', getMyNotifications);
router.put('/read-all', markAllNotificationsRead);
router.post('/subscribe', savePushSubscription);
router.delete('/subscribe', removePushSubscription);

module.exports = router;
