const Booking = require('../models/Booking');
const Message = require('../models/Message');
const { scanChatMessageForBypass } = require('../utils/fraudGuard');

const ACTIVE_CHAT_STATUSES = ['Accepted', 'In Progress'];
const HISTORY_CHAT_STATUSES = ['Completed', 'Cancelled', 'Rejected'];

/**
 * Verifies user access to a booking's chat and computes whether sending is active or read-only.
 */
async function authorizeBookingChat(bookingId, userId, role) {
  const booking = await Booking.findById(bookingId)
    .populate('customer', 'name email role profileImage')
    .populate('provider', 'name email role profileImage');

  if (!booking) {
    return { errorStatus: 404, errorMessage: 'Booking not found' };
  }

  const isCustomer = booking.customer?._id?.toString() === userId.toString();
  const isProvider = booking.provider?._id?.toString() === userId.toString();
  const isAdmin = role === 'admin';

  if (!isCustomer && !isProvider && !isAdmin) {
    return { errorStatus: 403, errorMessage: 'Not authorized to access this booking chat' };
  }

  const canChat = !isAdmin && ACTIVE_CHAT_STATUSES.includes(booking.status);
  const isReadOnly =
    isAdmin || HISTORY_CHAT_STATUSES.includes(booking.status) || !canChat;

  return {
    booking,
    isCustomer,
    isProvider,
    isAdmin,
    canChat,
    isReadOnly,
  };
}

/**
 * @desc    Fetch chat history for a booking and mark incoming unread messages as read
 * @route   GET /api/chat/:bookingId
 * @access  Private (Booking Customer, Provider, or Admin)
 */
const getChatMessages = async (req, res) => {
  try {
    const auth = await authorizeBookingChat(
      req.params.bookingId,
      req.user._id,
      req.user.role
    );
    if (auth.errorStatus) {
      return res.status(auth.errorStatus).json({ message: auth.errorMessage });
    }

    if (!auth.isAdmin) {
      await Message.updateMany(
        {
          bookingId: auth.booking._id,
          receiverId: req.user._id,
          isRead: false,
        },
        { $set: { isRead: true } }
      );
    }

    const messages = await Message.find({ bookingId: auth.booking._id })
      .populate('senderId', 'name role profileImage')
      .populate('receiverId', 'name role profileImage')
      .sort({ timestamp: 1, createdAt: 1 });

    return res.status(200).json({
      messages,
      bookingStatus: auth.booking.status,
      canChat: auth.canChat,
      isReadOnly: auth.isReadOnly,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to load chat history',
    });
  }
};

/**
 * @desc    Get unread message counts grouped by bookingId for the logged-in user
 * @route   GET /api/chat/unread-counts
 * @access  Private (Customer / Provider)
 */
const getUnreadChatCounts = async (req, res) => {
  try {
    const unread = await Message.aggregate([
      { $match: { receiverId: req.user._id, isRead: false } },
      { $group: { _id: '$bookingId', count: { $sum: 1 } } },
    ]);

    const unreadByBooking = {};
    let totalUnread = 0;
    for (const row of unread) {
      const id = row._id.toString();
      unreadByBooking[id] = row.count;
      totalUnread += row.count;
    }

    return res.status(200).json({ unreadByBooking, totalUnread });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to load unread chat counts',
    });
  }
};

/**
 * @desc    Send a chat message (REST fallback / companion to Socket.io send_message)
 * @route   POST /api/chat/:bookingId
 * @access  Private (Booking Customer or Provider)
 */
const postChatMessage = async (req, res) => {
  try {
    const auth = await authorizeBookingChat(
      req.params.bookingId,
      req.user._id,
      req.user.role
    );
    if (auth.errorStatus) {
      return res.status(auth.errorStatus).json({ message: auth.errorMessage });
    }

    if (!auth.canChat) {
      return res.status(400).json({
        message: `Chat is only active while booking is Accepted or In Progress (current status: ${auth.booking.status})`,
      });
    }

    const text = String(req.body.message || '').trim();
    if (!text) {
      return res.status(400).json({ message: 'Message cannot be empty' });
    }

    const receiverId = auth.isCustomer
      ? auth.booking.provider._id
      : auth.booking.customer._id;

    const created = await Message.create({
      bookingId: auth.booking._id,
      senderId: req.user._id,
      receiverId,
      message: text,
      isRead: false,
      timestamp: new Date(),
    });

    const populated = await Message.findById(created._id)
      .populate('senderId', 'name role profileImage')
      .populate('receiverId', 'name role profileImage');

    const io = req.app.get('io');
    const fraudAlert = await scanChatMessageForBypass({
      messageDoc: created,
      booking: auth.booking,
      senderId: req.user._id,
      io,
    });

    if (io) {
      const roomName = `booking:${auth.booking._id.toString()}`;
      io.to(roomName).emit('receive_message', populated);
      io.to(`user:${receiverId.toString()}`)
        .except(roomName)
        .emit('receive_message', populated);
    }

    return res.status(201).json({
      message: populated,
      fraudFlagged: Boolean(fraudAlert),
      fraudAlertType: fraudAlert?.type || null,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to send message',
    });
  }
};

module.exports = {
  ACTIVE_CHAT_STATUSES,
  authorizeBookingChat,
  getChatMessages,
  getUnreadChatCounts,
  postChatMessage,
};
