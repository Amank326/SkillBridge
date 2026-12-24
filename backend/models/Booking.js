const mongoose = require('mongoose');

/**
 * Booking Schema
 * Supports full lifecycle:
 * Pending -> Accepted -> In Progress -> Completed, plus Rejected & Cancelled.
 * Includes 4-digit startCode, timeSlot, problemDescription, reasons, and statusHistory timeline.
 */
const statusHistorySchema = new mongoose.Schema(
  {
    status: { type: String, required: true },
    note: { type: String, default: '' },
    changedBy: { type: String, enum: ['customer', 'provider', 'admin', 'system'], default: 'system' },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const bookingSchema = new mongoose.Schema(
  {
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Customer reference is required'],
      index: true,
    },
    provider: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Provider reference is required'],
      index: true,
    },
    serviceCategory: {
      type: String,
      required: [true, 'Service category is required'],
      trim: true,
    },
    serviceType: {
      type: String,
      enum: ['Physical', 'Remote Support'],
      default: 'Physical',
      index: true,
    },
    billingMode: {
      type: String,
      enum: ['Fixed', 'Per_Minute'],
      default: 'Fixed',
    },
    ratePerMinute: {
      type: Number,
      default: 0,
      min: [0, 'Rate per minute cannot be negative'],
    },
    callDurationSeconds: {
      type: Number,
      default: 0,
      min: [0, 'Call duration cannot be negative'],
    },
    consultationFee: {
      type: Number,
      default: 0,
      min: [0, 'Consultation fee cannot be negative'],
    },
    status: {
      type: String,
      enum: ['Pending', 'Accepted', 'In Progress', 'Completed', 'Rejected', 'Cancelled'],
      default: 'Pending',
      index: true,
    },
    paymentMethod: {
      type: String,
      enum: ['Online', 'Cash'],
      default: 'Online',
    },
    isPaid: {
      type: Boolean,
      default: false,
    },
    paymentStatus: {
      type: String,
      enum: ['Pending', 'Paid', 'Cash_Pending', 'Held_in_Escrow', 'Released', 'Refunded'],
      default: 'Pending',
      index: true,
    },
    date: {
      type: Date,
      required: [true, 'Booking date is required'],
    },
    bookingDateKey: {
      // Normalized YYYY-MM-DD for double-booking protection
      type: String,
      required: true,
      index: true,
    },
    timeSlot: {
      type: String,
      required: [true, 'Time slot is required'],
      trim: true,
    },
    address: {
      type: String,
      required: [true, 'Service address is required'],
      trim: true,
    },
    problemDescription: {
      type: String,
      required: [true, 'Problem description is required'],
      trim: true,
      maxlength: [500, 'Problem description cannot exceed 500 characters'],
    },
    startCode: {
      // 4-digit OTP code shown to customer on Accept; provider must enter to start job
      type: String,
      default: '',
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: '',
    },
    cancellationReason: {
      type: String,
      trim: true,
      default: '',
    },
    statusHistory: {
      type: [statusHistorySchema],
      default: [],
    },
    customerCoordinates: {
      // [longitude, latitude] for "Get Directions"
      type: [Number],
      default: [81.3414, 21.22636],
    },
    basePrice: {
      type: Number,
      default: 0,
    },
    surgeMultiplier: {
      type: Number,
      default: 1,
    },
    totalPrice: {
      type: Number,
      required: [true, 'Total price is required'],
      min: [0, 'Total price cannot be negative'],
    },
    isReviewed: {
      type: Boolean,
      default: false,
    },
    pointsEarned: {
      type: Number,
      default: 0,
      min: 0,
    },
    pointsRedeemed: {
      type: Number,
      default: 0,
      min: 0,
    },
    pointsDiscountInr: {
      type: Number,
      default: 0,
      min: 0,
    },
    earlyBirdDiscountInr: {
      type: Number,
      default: 0,
      min: 0,
    },
    promoTag: {
      type: String,
      default: '',
    },
    pincode: {
      type: String,
      trim: true,
      default: '',
      index: true,
    },
    addOns: {
      type: [
        {
          id: { type: String, required: true },
          title: { type: String, required: true },
          price: { type: Number, required: true },
          durationMinutes: { type: Number, default: 15 },
          targetCategory: { type: String, default: '' },
        },
      ],
      default: [],
    },
    addOnsTotalInr: {
      type: Number,
      default: 0,
      min: 0,
    },
    reengagementDiscountInr: {
      type: Number,
      default: 0,
      min: 0,
    },
    agentNegotiated: {
      type: Boolean,
      default: false,
    },
    agentDiscountInr: {
      type: Number,
      default: 0,
      min: 0,
    },
    agentPromoType: {
      type: String,
      default: '',
    },
    isEmergency: {
      type: Boolean,
      default: false,
    },
    estimatedArrivalAt: {
      type: Date,
      default: null,
    },
    routeStopOrder: {
      type: Number,
      default: null,
    },
    groupDeal: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GroupDeal',
      default: null,
      index: true,
    },
    isGroupDeal: {
      type: Boolean,
      default: false,
    },
    isIoTTriggered: {
      type: Boolean,
      default: false,
    },
    iotDeviceId: {
      type: String,
      default: '',
    },
    startedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    jobPhotos: {
      type: [String],
      default: [],
    },
    dispute: {
      isDisputed: { type: Boolean, default: false, index: true },
      status: {
        type: String,
        enum: ['None', 'Open', 'Resolved_Customer', 'Resolved_Provider', 'Dismissed'],
        default: 'None',
        index: true,
      },
      reason: { type: String, trim: true, default: '' },
      evidencePhotos: { type: [String], default: [] },
      raisedAt: { type: Date, default: null },
      resolvedAt: { type: Date, default: null },
      resolutionNote: { type: String, trim: true, default: '' },
      refundAmount: { type: Number, default: 0, min: 0 },
      aiSummary: {
        summary: { type: String, default: '' },
        recommendedOutcome: { type: String, default: '' },
        confidence: { type: String, default: '' },
        keyFindings: { type: [String], default: [] },
        provider: { type: String, default: '' },
        generatedAt: { type: Date, default: null },
      },
    },
    smartContractPayout: {
      executed: { type: Boolean, default: false },
      customerResponse: { type: String, default: '' },
      contractAddress: { type: String, default: '' },
      txHash: { type: String, default: '' },
      blockIndex: { type: Number, default: null },
      executedAt: { type: Date, default: null },
    },
  },
  { timestamps: true }
);

bookingSchema.pre('save', function (next) {
  this.$locals.wasNewBooking = this.isNew;
  next();
});

bookingSchema.post('save', function (doc) {
  if (this.$locals.wasNewBooking) {
    try {
      const { recordBookingCreated } = require('../utils/observability');
      const channel = doc.isIoTTriggered
        ? 'iot'
        : doc.isGroupDeal
        ? 'group_deal'
        : doc.serviceType === 'Remote Support'
        ? 'remote'
        : 'standard';
      recordBookingCreated(doc.serviceCategory, channel);
    } catch {
      // Never block DB persistence on metrics
    }
  }
});

module.exports = mongoose.model('Booking', bookingSchema);
