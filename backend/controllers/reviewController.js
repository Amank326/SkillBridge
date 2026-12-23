const Review = require('../models/Review');
const Booking = require('../models/Booking');
const User = require('../models/User');
const { awardProviderReviewXp } = require('../utils/rewards');
const { appendBlock, extractCityFromAddress } = require('../utils/blockchain');

/**
 * @desc    Add a review for a Completed booking and update provider's averageRating
 * @route   POST /api/reviews/add
 * @access  Private (Customer)
 */
const addReview = async (req, res) => {
  try {
    const { bookingId, rating, comment } = req.body;

    if (!bookingId || !rating || !comment) {
      return res.status(400).json({
        message: 'bookingId, rating, and comment are required',
      });
    }

    const numericRating = Number(rating);
    if (numericRating < 1 || numericRating > 5) {
      return res.status(400).json({ message: 'Rating must be between 1 and 5' });
    }

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    if (booking.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        message: 'You can only review your own bookings',
      });
    }

    // Enforce review only when booking is Completed
    if (booking.status !== 'Completed') {
      return res.status(400).json({
        message: 'Reviews can only be submitted for Completed bookings',
      });
    }

    const existingReview = await Review.findOne({ booking: booking._id });
    if (existingReview) {
      return res.status(400).json({
        message: 'You have already reviewed this booking',
      });
    }

    const review = await Review.create({
      customer: req.user._id,
      provider: booking.provider,
      booking: booking._id,
      rating: numericRating,
      comment,
    });

    const reviewCity = extractCityFromAddress(booking.address);
    const ledgerBlock = await appendBlock({
      eventType: 'REVIEW',
      entityId: review._id.toString(),
      summary: `Immutable ${numericRating}★ ${booking.serviceCategory || 'Service'} review recorded in ${reviewCity}`,
      city: reviewCity,
      category: booking.serviceCategory || 'Service',
      payload: {
        reviewId: review._id.toString(),
        bookingId: booking._id.toString(),
        customerId: req.user._id.toString(),
        providerId: booking.provider.toString(),
        rating: numericRating,
        comment: review.comment,
      },
    });

    review.blockIndex = ledgerBlock.blockIndex;
    review.blockHash = ledgerBlock.blockHash;
    review.previousHash = ledgerBlock.previousHash;
    await review.save();

    booking.isReviewed = true;
    await booking.save();

    const xpOutcome = await awardProviderReviewXp({
      providerId: booking.provider,
      rating: numericRating,
      io: req.app.get('io'),
    });

    const updatedProvider = await User.findById(booking.provider).select(
      'name averageRating totalReviews xp badge subscriptionTier'
    );

    return res.status(201).json({
      message: xpOutcome.promoted
        ? `Thank you for your review! Provider promoted to ${xpOutcome.newBadge}!`
        : 'Thank you for your review!',
      review,
      xpAwarded: xpOutcome,
      providerRating: {
        averageRating: updatedProvider?.averageRating || numericRating,
        totalReviews: updatedProvider?.totalReviews || 1,
        xp: updatedProvider?.xp ?? 0,
        badge: updatedProvider?.badge || 'Bronze',
      },
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to add review',
    });
  }
};

/**
 * @desc    Fetch all reviews for a specific provider
 * @route   GET /api/reviews/provider/:providerId
 * @access  Public
 */
const getProviderReviews = async (req, res) => {
  try {
    const reviews = await Review.find({ provider: req.params.providerId })
      .populate('customer', 'name profileImage')
      .sort({ createdAt: -1 });

    return res.status(200).json({ reviews });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to fetch reviews',
    });
  }
};

module.exports = { addReview, getProviderReviews };
