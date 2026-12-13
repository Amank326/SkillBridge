const Notification = require('../models/Notification');

/**
 * @desc    Get saved notifications for the logged-in user
 * @route   GET /api/notifications
 * @access  Private
 */
const getMyNotifications = async (req, res) => {
  try {
    const notifications = await Notification.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .limit(30);

    const unreadCount = notifications.filter((n) => !n.isRead).length;

    return res.status(200).json({ notifications, unreadCount });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to load notifications',
    });
  }
};

/**
 * @desc    Mark all notifications for the logged-in user as read
 * @route   PUT /api/notifications/read-all
 * @access  Private
 */
const markAllNotificationsRead = async (req, res) => {
  try {
    await Notification.updateMany(
      { user: req.user._id, isRead: false },
      { $set: { isRead: true } }
    );

    return res.status(200).json({ message: 'All notifications marked as read' });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to mark notifications as read',
    });
  }
};

module.exports = {
  getMyNotifications,
  markAllNotificationsRead,
};
