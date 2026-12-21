const Notification = require('../models/Notification');
const User = require('../models/User');
const { getVapidConfig } = require('../utils/pushService');

/**
 * @desc    Return VAPID public key for frontend PushManager subscription
 * @route   GET /api/notifications/vapid-public-key
 * @access  Public
 */
const getVapidPublicKey = async (req, res) => {
  const { publicKey, privateKey } = getVapidConfig();
  return res.status(200).json({
    publicKey,
    configured: Boolean(publicKey && privateKey),
  });
};

/**
 * @desc    Save browser PushSubscription object on logged-in user
 * @route   POST /api/notifications/subscribe
 * @access  Private
 */
const savePushSubscription = async (req, res) => {
  try {
    const subscription = req.body?.subscription || req.body;
    if (
      !subscription ||
      typeof subscription.endpoint !== 'string' ||
      !subscription.keys?.p256dh ||
      !subscription.keys?.auth
    ) {
      return res.status(400).json({
        message: 'Valid browser PushSubscription (endpoint & keys) is required',
      });
    }

    const sanitizedSub = {
      endpoint: subscription.endpoint,
      expirationTime: subscription.expirationTime ?? null,
      keys: {
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
      },
    };

    await User.findByIdAndUpdate(req.user._id, {
      $set: { pushSubscription: sanitizedSub },
    });

    return res.status(200).json({
      message: 'Web Push notifications enabled!',
      hasPushSubscription: true,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to save push subscription',
    });
  }
};

/**
 * @desc    Remove PushSubscription from logged-in user
 * @route   DELETE /api/notifications/subscribe
 * @access  Private
 */
const removePushSubscription = async (req, res) => {
  try {
    await User.findByIdAndUpdate(req.user._id, {
      $set: { pushSubscription: null },
    });
    return res.status(200).json({
      message: 'Web Push notifications paused on this account.',
      hasPushSubscription: false,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to remove push subscription',
    });
  }
};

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
  getVapidPublicKey,
  savePushSubscription,
  removePushSubscription,
  getMyNotifications,
  markAllNotificationsRead,
};
