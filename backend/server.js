const http = require('http');
const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { Server } = require('socket.io');

const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const serviceRoutes = require('./routes/serviceRoutes');
const reviewRoutes = require('./routes/reviewRoutes');
const adminRoutes = require('./routes/adminRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const chatRoutes = require('./routes/chatRoutes');
const aiRoutes = require('./routes/aiRoutes');
const groupDealRoutes = require('./routes/groupDealRoutes');
const iotRoutes = require('./routes/iotRoutes');
const blockchainRoutes = require('./routes/blockchainRoutes');
const recommendationRoutes = require('./routes/recommendationRoutes');
const agentRoutes = require('./routes/agentRoutes');
const Message = require('./models/Message');
const { authorizeBookingChat } = require('./controllers/chatController');
const { scanChatMessageForBypass, startFraudGuardWorker } = require('./utils/fraudGuard');
const { runPredictiveReminders } = require('./utils/predictiveMaintenance');
const { runDormantUserRecovery } = require('./utils/recommendations');
const { getNearbyProviders, getProviderProfile, optimizeProviderRoute } = require('./controllers/bookingController');
const { protect } = require('./middleware/authMiddleware');
const { roleCheck } = require('./middleware/roleCheck');
const {
  initBackendSentry,
  attachSentryErrorHandler,
  captureBackendException,
  setSocketClientCount,
  telemetryMiddleware,
  livenessHandler,
  readinessHandler,
  prometheusMetricsHandler,
} = require('./utils/observability');

if (!process.env.VERCEL) {
  dotenv.config({ path: path.join(__dirname, '.env') });
}

initBackendSentry();

const app = express();
const server = http.createServer(app);

const allowedOrigin =
  process.env.CLIENT_URL ||
  (process.env.NODE_ENV === 'production' ? true : 'http://localhost:5173');

// Configure Socket.io for real-time booking & status notifications
const io = new Server(server, {
  cors: {
    origin: allowedOrigin,
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    credentials: true,
  },
});

app.set('io', io);

// Authenticate Socket.io handshake using JWT and join user-specific room
io.use((socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) {
      return next(new Error('Authentication token required'));
    }
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    socket.user = decoded;
    next();
  } catch (err) {
    next(new Error('Invalid authentication token'));
  }
});

io.on('connection', (socket) => {
  setSocketClientCount(io.of('/').sockets.size);
  if (socket.user?.id) {
    socket.join(`user:${socket.user.id}`);
  }
  if (socket.user?.role) {
    socket.join(`role:${socket.user.role}`);
  }

  // Join booking-specific chat room
  socket.on('join_chat', async (payload, ack) => {
    try {
      const bookingId = typeof payload === 'string' ? payload : payload?.bookingId;
      if (!bookingId || !socket.user?.id) {
        if (typeof ack === 'function') ack({ ok: false, message: 'Invalid bookingId' });
        return;
      }

      const auth = await authorizeBookingChat(bookingId, socket.user.id, socket.user.role);
      if (auth.errorStatus) {
        if (typeof ack === 'function') ack({ ok: false, message: auth.errorMessage });
        return;
      }

      const roomName = `booking:${auth.booking._id.toString()}`;
      socket.join(roomName);
      if (typeof ack === 'function') {
        ack({
          ok: true,
          room: roomName,
          canChat: auth.canChat,
          isReadOnly: auth.isReadOnly,
        });
      }
    } catch (error) {
      if (typeof ack === 'function') {
        ack({ ok: false, message: error.message || 'Unable to join chat room' });
      }
    }
  });

  socket.on('leave_chat', (payload) => {
    const bookingId = typeof payload === 'string' ? payload : payload?.bookingId;
    if (bookingId) {
      socket.leave(`booking:${bookingId}`);
    }
  });

  // Real-time booking message delivery with status guard (Accepted / In Progress only)
  socket.on('send_message', async (payload, ack) => {
    try {
      const { bookingId, message } = payload || {};
      const text = String(message || '').trim();

      if (!bookingId || !text) {
        if (typeof ack === 'function') {
          ack({ ok: false, message: 'Booking ID and non-empty message are required' });
        }
        return;
      }

      if (text.length > 1500) {
        if (typeof ack === 'function') {
          ack({ ok: false, message: 'Message cannot exceed 1500 characters' });
        }
        return;
      }

      const auth = await authorizeBookingChat(bookingId, socket.user.id, socket.user.role);
      if (auth.errorStatus) {
        if (typeof ack === 'function') ack({ ok: false, message: auth.errorMessage });
        return;
      }

      if (!auth.canChat) {
        if (typeof ack === 'function') {
          ack({
            ok: false,
            message: `Chat is read-only when booking is ${auth.booking.status}.`,
          });
        }
        return;
      }

      const receiverId = auth.isCustomer
        ? auth.booking.provider._id
        : auth.booking.customer._id;

      const created = await Message.create({
        bookingId: auth.booking._id,
        senderId: socket.user.id,
        receiverId,
        message: text,
        isRead: false,
        timestamp: new Date(),
      });

      const populated = await Message.findById(created._id)
        .populate('senderId', 'name role profileImage')
        .populate('receiverId', 'name role profileImage');

      await scanChatMessageForBypass({
        messageDoc: created,
        booking: auth.booking,
        senderId: socket.user.id,
        io,
      });

      const roomName = `booking:${auth.booking._id.toString()}`;
      io.to(roomName).emit('receive_message', populated);
      io.to(`user:${receiverId.toString()}`)
        .except(roomName)
        .emit('receive_message', populated);

      if (typeof ack === 'function') {
        ack({ ok: true, message: populated });
      }
    } catch (error) {
      if (typeof ack === 'function') {
        ack({ ok: false, message: error.message || 'Failed to send message' });
      }
    }
  });

  socket.on('mark_chat_read', async ({ bookingId } = {}) => {
    try {
      if (!bookingId || !socket.user?.id || socket.user.role === 'admin') return;
      await Message.updateMany(
        { bookingId, receiverId: socket.user.id, isRead: false },
        { $set: { isRead: true } }
      );
    } catch {
      // Ignore transient read receipt errors
    }
  });

  // WebRTC Peer-to-Peer Video Consultation Signaling (rooms keyed by bookingId)
  socket.on('join_video_call', async (payload, ack) => {
    try {
      const bookingId = typeof payload === 'string' ? payload : payload?.bookingId;
      if (!bookingId || !socket.user?.id) {
        if (typeof ack === 'function') ack({ ok: false, message: 'Invalid bookingId' });
        return;
      }

      const auth = await authorizeBookingChat(bookingId, socket.user.id, socket.user.role);
      if (auth.errorStatus) {
        if (typeof ack === 'function') ack({ ok: false, message: auth.errorMessage });
        return;
      }

      if (!['Accepted', 'In Progress'].includes(auth.booking.status)) {
        if (typeof ack === 'function') {
          ack({
            ok: false,
            message: `Video call unavailable when booking is ${auth.booking.status}.`,
          });
        }
        return;
      }

      const callRoom = `call:${auth.booking._id.toString()}`;
      socket.join(callRoom);
      socket.to(callRoom).emit('webrtc:peer_joined', {
        bookingId: auth.booking._id.toString(),
        userId: socket.user.id,
        role: socket.user.role,
      });

      if (typeof ack === 'function') {
        ack({ ok: true, room: callRoom });
      }
    } catch (error) {
      if (typeof ack === 'function') {
        ack({ ok: false, message: error.message || 'Unable to join video call' });
      }
    }
  });

  socket.on('leave_video_call', ({ bookingId } = {}) => {
    if (!bookingId) return;
    const callRoom = `call:${bookingId}`;
    socket.to(callRoom).emit('webrtc:peer_left', {
      bookingId,
      userId: socket.user?.id,
    });
    socket.leave(callRoom);
  });

  socket.on('webrtc:offer', ({ bookingId, offer } = {}) => {
    if (!bookingId || !offer) return;
    socket.to(`call:${bookingId}`).emit('webrtc:offer', {
      bookingId,
      offer,
      fromUserId: socket.user?.id,
    });
  });

  socket.on('webrtc:answer', ({ bookingId, answer } = {}) => {
    if (!bookingId || !answer) return;
    socket.to(`call:${bookingId}`).emit('webrtc:answer', {
      bookingId,
      answer,
      fromUserId: socket.user?.id,
    });
  });

  socket.on('webrtc:ice_candidate', ({ bookingId, candidate } = {}) => {
    if (!bookingId || !candidate) return;
    socket.to(`call:${bookingId}`).emit('webrtc:ice_candidate', {
      bookingId,
      candidate,
      fromUserId: socket.user?.id,
    });
  });

  socket.on('webrtc:call_ended', ({ bookingId, durationSeconds } = {}) => {
    if (!bookingId) return;
    socket.to(`call:${bookingId}`).emit('webrtc:call_ended', {
      bookingId,
      durationSeconds: Number(durationSeconds || 0),
      fromUserId: socket.user?.id,
    });
  });

  socket.on('disconnect', () => {
    // Socket.io removes disconnected sockets from rooms automatically
    setSocketClientCount(io.of('/').sockets.size);
  });
});

// Global Middleware
app.use(
  cors({
    origin: allowedOrigin,
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));
app.use(telemetryMiddleware);

// Enterprise Health Probes & Prometheus Metrics (Root + /api/* aliases)
app.get('/healthz', livenessHandler);
app.get('/api/healthz', livenessHandler);
app.get('/readyz', readinessHandler);
app.get('/api/readyz', readinessHandler);
app.get('/metrics', prometheusMetricsHandler);
app.get('/api/metrics', prometheusMetricsHandler);

// Health Check Route (never blocks on DB so deployment health is always inspectable)
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    message: 'SkillBridge Backend API is running',
    mongoConfigured: Boolean(process.env.MONGO_URI || process.env.MONGODB_URI),
    dbState: mongoose.connection.readyState,
  });
});

// Lazy DB connection middleware for Vercel serverless invocations
let serverlessDbPromise = null;
app.use('/api', async (req, res, next) => {
  if (mongoose.connection.readyState === 1 || process.env.NODE_ENV === 'test') {
    return next();
  }
  try {
    if (!serverlessDbPromise) {
      serverlessDbPromise = connectDB({ exitOnError: false });
    }
    await serverlessDbPromise;
    return next();
  } catch (error) {
    serverlessDbPromise = null;
    return res.status(500).json({
      message:
        process.env.MONGO_URI || process.env.MONGODB_URI
          ? `MongoDB connection failed: ${error.message}`
          : 'MONGO_URI environment variable is missing in Vercel Project Settings.',
    });
  }
});

// API Routes
app.get('/api/provider/optimize-route', protect, roleCheck('provider'), optimizeProviderRoute);
app.get('/api/providers/nearby', getNearbyProviders);
app.get('/api/providers/:id', getProviderProfile);
app.use('/api/auth', authRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/services', serviceRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/group-deals', groupDealRoutes);
app.use('/api/iot', iotRoutes);
app.use('/api/blockchain', blockchainRoutes);
app.use('/api/recommendations', recommendationRoutes);
app.use('/api/agent', agentRoutes);

// Serve built React frontend static files in production (or whenever dist/ exists)
const frontendDistPath = path.resolve(__dirname, '..', 'frontend', 'dist');
if (process.env.NODE_ENV !== 'test' && fs.existsSync(frontendDistPath)) {
  app.use(express.static(frontendDistPath));

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    const indexFile = path.join(frontendDistPath, 'index.html');
    if (fs.existsSync(indexFile)) {
      return res.sendFile(indexFile);
    }
    return next();
  });
}

// 404 Handler for unknown API routes
app.use((req, res) => {
  res.status(404).json({ message: `Route not found: ${req.originalUrl}` });
});

// Sentry Express Error Handler (captures unhandled API exceptions cleanly when SENTRY_DSN is set)
attachSentryErrorHandler(app);

// Global Error Handler
app.use((err, req, res, next) => {
  captureBackendException(err, { path: req.originalUrl, method: req.method, traceId: req.traceId });
  if (process.env.NODE_ENV !== 'production') {
    console.error(err.message);
  }
  res.status(err.statusCode || 500).json({
    message: err.message || 'Internal Server Error',
    traceId: req.traceId,
  });
});

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  const { usingMemoryDb } = await connectDB();

  if (usingMemoryDb) {
    const User = require('./models/User');
    const count = await User.countDocuments();
    if (count === 0) {
      const { seedDatabase } = require('./seed');
      await seedDatabase({ skipConnect: true, skipExit: true });
    }
  }

  server.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    if (process.env.NODE_ENV !== 'test') {
      startFraudGuardWorker({ io, intervalMs: 120000 });
      const reminderTimer = setInterval(() => {
        runPredictiveReminders({ io }).catch(() => {});
        runDormantUserRecovery({ io }).catch(() => {});
      }, 6 * 60 * 60 * 1000);
      if (typeof reminderTimer.unref === 'function') reminderTimer.unref();
    }
  });
};

if (require.main === module) {
  startServer();
}

module.exports = { app, server, io };
