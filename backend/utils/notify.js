const Notification = require('../models/Notification');

/**
 * Saves a notification in MongoDB and pushes it over Socket.io if connected.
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

  return doc;
};

module.exports = { sendNotification };
