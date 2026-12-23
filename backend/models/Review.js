const mongoose = require('mongoose');

/**
 * Review Schema
 * Stores customer ratings (1-5) and comments for Completed bookings.
 * Dynamically updates the provider's averageRating and totalReviews on User.
 */
const reviewSchema = new mongoose.Schema(
  {
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Customer reference is required'],
    },
    provider: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Provider reference is required'],
      index: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: [true, 'Booking reference is required'],
      unique: true,
    },
    rating: {
      type: Number,
      required: [true, 'Rating is required'],
      min: [1, 'Rating must be between 1 and 5'],
      max: [5, 'Rating must be between 1 and 5'],
    },
    comment: {
      type: String,
      required: [true, 'Comment is required'],
      trim: true,
      maxlength: [600, 'Comment cannot exceed 600 characters'],
    },
    blockIndex: {
      type: Number,
      default: null,
    },
    blockHash: {
      type: String,
      default: '',
    },
    previousHash: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

// Dynamically compute and persist provider's averageRating
reviewSchema.statics.calculateAverageRating = async function (providerId) {
  const stats = await this.aggregate([
    { $match: { provider: new mongoose.Types.ObjectId(providerId) } },
    {
      $group: {
        _id: '$provider',
        totalReviews: { $sum: 1 },
        averageRating: { $avg: '$rating' },
      },
    },
  ]);

  const User = mongoose.model('User');
  if (stats.length > 0) {
    await User.findByIdAndUpdate(providerId, {
      averageRating: Math.round(stats[0].averageRating * 10) / 10,
      totalReviews: stats[0].totalReviews,
    });
  } else {
    await User.findByIdAndUpdate(providerId, {
      averageRating: 0,
      totalReviews: 0,
    });
  }
};

reviewSchema.post('save', async function () {
  await this.constructor.calculateAverageRating(this.provider);
});

module.exports = mongoose.model('Review', reviewSchema);
