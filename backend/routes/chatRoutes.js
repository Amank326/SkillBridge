const express = require('express');
const {
  getChatMessages,
  getUnreadChatCounts,
  postChatMessage,
} = require('../controllers/chatController');
const { protect } = require('../middleware/authMiddleware');
const { roleCheck } = require('../middleware/roleCheck');

const router = express.Router();

router.use(protect);

router.get('/unread-counts', roleCheck('customer', 'provider'), getUnreadChatCounts);
router.get('/:bookingId', roleCheck('customer', 'provider', 'admin'), getChatMessages);
router.post('/:bookingId', roleCheck('customer', 'provider'), postChatMessage);

module.exports = router;
