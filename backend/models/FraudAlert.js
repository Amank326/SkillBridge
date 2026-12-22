const mongoose = require('mongoose');

/**
 * FraudAlert Schema
 * Records AI-detected platform integrity violations:
 * - "Review Farming": multiple 0-minute Completed bookings between same Customer & Provider
 * - "Platform Bypass Attempt": chat messages soliciting off-platform payments/contact
 */
const fraudAlertSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['Review Farming', 'Platform Bypass Attempt', 'Dispute Escalation'],
      required: true,
      index: true,
    },
    severity: {
      type: String,
      enum: ['Low', 'Medium', 'High'],
      default: 'High',
    },
    status: {
      type: String,
      enum: ['Open', 'Reviewed', 'Dismissed'],
      default: 'Open',
      index: true,
    },
    signature: {
      // Unique deduplication key (e.g., "review-farming:<cust>:<prov>" or "bypass:<msgId>")
      type: String,
      required: true,
      unique: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    provider: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      default: null,
    },
    bookingIds: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: 'Booking',
      default: [],
    },
    messageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Message',
      default: null,
    },
    matchedKeywords: {
      type: [String],
      default: [],
    },
    evidenceSnippet: {
      type: String,
      default: '',
    },
    confidence: {
      type: Number,
      default: 90,
      min: 0,
      max: 100,
    },
    summary: {
      type: String,
      required: true,
    },
    trustPenaltyApplied: {
      type: Number,
      default: 0,
    },
    adminNote: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('FraudAlert', fraudAlertSchema);
