const Notification = require('../models/Notification');
const { sendWebPushToUser } = require('./pushService');

/**
 * Saves a notification in MongoDB, pushes via Socket.io if connected,
 * and delivers a Web Push alert if the user has an active browser subscription.
 */
const sendNotification = async ({
  io,
  userId,
  title,
  message,
  type = 'booking',
  bookingId = null,
  eventName = null,
  bookingPayload = null,
  pushTitle = null,
  pushBody = null,
  pushUrl = '/',
}) => {
  const doc = await Notification.create({
    user: userId,
    title,
    message,
    type,
    booking: bookingId,
  });

  if (io && userId) {
    const room = `user:${userId.toString()}`;
    const serialized = {
      _id: doc._id,
      title: doc.title,
      message: doc.message,
      type: doc.type,
      booking: doc.booking,
      isRead: doc.isRead,
      createdAt: doc.createdAt,
    };

    io.to(room).emit('notification:new', serialized);

    if (eventName) {
      io.to(room).emit(eventName, {
        notification: serialized,
        booking: bookingPayload,
        title: doc.title,
        message: doc.message,
        createdAt: doc.createdAt,
      });
    }
  }

  // Non-blocking Web Push delivery (works even when user's browser tab is closed)
  if (userId) {
    await sendWebPushToUser(userId, {
      title: pushTitle || title,
      body: pushBody || message,
      url: pushUrl,
      type,
      bookingId,
    });
  }

  return doc;
};

module.exports = { sendNotification };
