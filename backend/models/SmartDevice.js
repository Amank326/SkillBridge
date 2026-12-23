const mongoose = require('mongoose');

const telemetryPointSchema = new mongoose.Schema(
  {
    label: { type: String, required: true },
    usageHours: { type: Number, required: true },
    healthScore: { type: Number, required: true },
    faultCode: { type: String, default: '' },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

/**
 * SmartDevice Schema (IoT Smart Home Integration)
 * Connects smart appliances to SkillBridge via OAuth 2.0-style Bearer tokens
 * and tracks Usage vs Health telemetry + Zero-Click Critical Fault bookings.
 */
const smartDeviceSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    deviceId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    applianceType: {
      type: String,
      enum: [
        'Smart Washing Machine',
        'Smart AC',
        'Smart RO Purifier',
        'Smart Fridge',
        'Smart Panel',
      ],
      required: true,
    },
    serviceCategory: {
      type: String,
      required: true,
      trim: true,
    },
    manufacturer: {
      type: String,
      trim: true,
      default: 'LG ThinQ',
    },
    status: {
      type: String,
      enum: ['Good', 'Needs Cleaning', 'Faulty', 'Offline'],
      default: 'Good',
      index: true,
    },
    healthScore: {
      type: Number,
      default: 94,
      min: 0,
      max: 100,
    },
    usageHoursPerDay: {
      type: Number,
      default: 3.5,
      min: 0,
      max: 24,
    },
    lastFaultCode: {
      type: String,
      default: '',
    },
    lastFaultMessage: {
      type: String,
      default: '',
    },
    lastBookingTriggeredAt: {
      type: Date,
      default: null,
    },
    lastAutoBookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      default: null,
    },
    oauthClientId: {
      type: String,
      required: true,
    },
    oauthScope: {
      type: String,
      default: 'telemetry:write bookings:auto_trigger',
    },
    oauthAccessTokenHash: {
      type: String,
      required: true,
      select: false,
    },
    oauthAuthorizedAt: {
      type: Date,
      default: Date.now,
    },
    isRevoked: {
      type: Boolean,
      default: false,
    },
    autoBookingEnabled: {
      type: Boolean,
      default: true,
    },
    telemetryHistory: {
      type: [telemetryPointSchema],
      default: [],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('SmartDevice', smartDeviceSchema);
