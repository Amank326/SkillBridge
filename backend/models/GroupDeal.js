const mongoose = require('mongoose');

const participantSchema = new mongoose.Schema(
  {
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      default: null,
    },
    houseAddress: {
      type: String,
      required: true,
      trim: true,
    },
    problemDescription: {
      type: String,
      trim: true,
      default: 'Community Group Booking sub-task',
    },
    coordinates: {
      type: [Number], // [lng, lat]
      required: true,
    },
    isLeader: {
      type: Boolean,
      default: false,
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

/**
 * GroupDeal Schema ("Community Deal")
 * Geo-spatial clustering within a 500-meter colony radius:
 * - 1-2 houses: 0% discount (Original Price)
 * - 3-4 houses: 15% discount
 * - 5+ houses:  30% discount
 */
const groupDealSchema = new mongoose.Schema(
  {
    creator: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    provider: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    serviceCategory: {
      type: String,
      required: true,
      trim: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    colonyName: {
      type: String,
      trim: true,
      default: 'Local Colony',
    },
    inviteCode: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    date: {
      type: Date,
      required: true,
    },
    bookingDateKey: {
      type: String,
      required: true,
      index: true,
    },
    timeSlot: {
      type: String,
      required: true,
      trim: true,
    },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
      },
      coordinates: {
        type: [Number], // [lng, lat]
        required: true,
      },
    },
    basePrice: {
      type: Number,
      required: true,
      min: 1,
    },
    discountPercent: {
      type: Number,
      default: 0,
      enum: [0, 15, 30],
    },
    currentPricePerHouse: {
      type: Number,
      required: true,
      min: 1,
    },
    status: {
      type: String,
      enum: ['Open', 'Accepted', 'In Progress', 'Completed', 'Cancelled'],
      default: 'Open',
      index: true,
    },
    participants: {
      type: [participantSchema],
      default: [],
    },
    leaderBonusAwarded: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

groupDealSchema.index({ location: '2dsphere' });

module.exports = mongoose.model('GroupDeal', groupDealSchema);
