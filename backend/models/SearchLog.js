const mongoose = require('mongoose');

/**
 * SearchLog Schema
 * Tracks customer category discoveries and Smart Search queries
 * to power the Admin "Rising Demand" 7-day trend insights.
 */
const searchLogSchema = new mongoose.Schema(
  {
    query: {
      type: String,
      trim: true,
      default: '',
    },
    category: {
      type: String,
      required: [true, 'Resolved category is required'],
      trim: true,
      index: true,
    },
  },
  { timestamps: true }
);

searchLogSchema.index({ createdAt: -1, category: 1 });

module.exports = mongoose.model('SearchLog', searchLogSchema);
