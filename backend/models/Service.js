const mongoose = require('mongoose');

const DEFAULT_TIME_SLOTS = [
  '09:00 AM - 11:00 AM',
  '11:00 AM - 01:00 PM',
  '02:00 PM - 04:00 PM',
  '04:00 PM - 06:00 PM',
];

/**
 * Service Schema
 * Represents a local service offered by a provider (User), including
 * configurable availability hours/slots and emergency availability flag.
 */
const serviceSchema = new mongoose.Schema(
  {
    provider: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Provider reference is required'],
    },
    category: {
      type: String,
      required: [true, 'Service category is required'],
      trim: true,
    },
    price: {
      type: Number,
      required: [true, 'Service price per hour is required'],
      min: [0, 'Price cannot be negative'],
    },
    experience: {
      type: Number,
      default: 1,
      min: [0, 'Experience cannot be negative'],
    },
    description: {
      type: String,
      default: 'Professional local service',
      trim: true,
    },
    rating: {
      type: Number,
      default: 0,
      min: [0, 'Rating cannot be below 0'],
      max: [5, 'Rating cannot exceed 5'],
    },
    isEmergencyAvailable: {
      type: Boolean,
      default: false,
      index: true,
    },
    availabilityStartHour: {
      type: Number,
      default: 9,
      min: 0,
      max: 23,
    },
    availabilityEndHour: {
      type: Number,
      default: 18,
      min: 1,
      max: 24,
    },
    availableTimeSlots: {
      type: [String],
      default: DEFAULT_TIME_SLOTS,
    },
    remoteConsultationEnabled: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Service', serviceSchema);
module.exports.DEFAULT_TIME_SLOTS = DEFAULT_TIME_SLOTS;
