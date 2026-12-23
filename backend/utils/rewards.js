const User = require('../models/User');
const { sendNotification } = require('./notify');

const BADGE_RANK = {
  Platinum: 4,
  Gold: 3,
  Silver: 2,
  Bronze: 1,
};

/**
 * Computes Provider Tier badge based on XP thresholds:
 * 0-500 XP: Bronze
 * 501-2000 XP: Silver
 * 2001+ XP: Gold (Pro Badge)
 */
function computeBadgeForXp(xp = 0) {
  const numericXp = Math.max(0, Number(xp) || 0);
  if (numericXp >= 2001) return 'Gold';
  if (numericXp >= 501) return 'Silver';
  return 'Bronze';
}

/**
 * Customer earns 5 SkillPoints per ₹100 spent.
 */
function computeSkillPointsEarned(amountInr = 0) {
  const amount = Math.max(0, Number(amountInr) || 0);
  return Math.floor(amount / 100) * 5;
}

/**
 * Calculates valid SkillPoints redemption discount (10 points = ₹1 discount).
 */
function calculatePointsRedemption(availablePoints = 0, payableAmountInr = 0, requestedPoints = 0) {
  const avail = Math.max(0, Math.floor(Number(availablePoints) || 0));
  const price = Math.max(0, Number(payableAmountInr) || 0);
  const requested = Math.max(0, Math.floor(Number(requestedPoints) || 0));

  if (avail < 10 || requested < 10 || price <= 1) {
    return { pointsRedeemed: 0, discountInr: 0 };
  }

  const maxDiscountInr = Math.max(0, Math.floor(price) - 1);
  const maxByBalanceTen = Math.floor(avail / 10);
  const requestedTen = Math.floor(requested / 10);

  const discountInr = Math.min(requestedTen, maxByBalanceTen, maxDiscountInr);
  return {
    pointsRedeemed: discountInr * 10,
    discountInr,
  };
}

/**
 * Credits SkillPoints once when a booking completes & payment is settled.
 */
async function awardCustomerPointsForBooking(booking, io = null) {
  if (!booking || Number(booking.pointsEarned || 0) > 0) {
    return 0;
  }

  const earned = computeSkillPointsEarned(booking.totalPrice);
  if (earned <= 0) {
    return 0;
  }

  const customer = await User.findById(booking.customer);
  if (!customer) return 0;

  customer.points = Number(customer.points || 0) + earned;
  customer.xp = Number(customer.xp || 0) + earned;
  await customer.save();

  booking.pointsEarned = earned;
  await booking.save();

  await sendNotification({
    io,
    userId: customer._id,
    title: `+${earned} SkillPoints Earned!`,
    message: `You earned ${earned} SkillPoints for completing your ₹${booking.totalPrice} ${booking.serviceCategory} booking. Redeem 10 pts = ₹1 off next time!`,
    type: 'status_update',
    bookingId: booking._id,
    eventName: 'points_earned',
    bookingPayload: {
      bookingId: booking._id,
      pointsEarned: earned,
      totalPoints: customer.points,
    },
  });

  return earned;
}

/**
 * Awards +50 XP to Provider for a 5-star review and triggers Milestone promotion notifications.
 */
async function awardProviderReviewXp({ providerId, rating, io = null }) {
  if (!providerId || Number(rating) !== 5) {
    return { xpAdded: 0, promoted: false };
  }

  const provider = await User.findById(providerId);
  if (!provider) return { xpAdded: 0, promoted: false };

  const prevBadge = provider.badge || computeBadgeForXp(provider.xp);
  provider.xp = Number(provider.xp || 0) + 50;
  const nextBadge = computeBadgeForXp(provider.xp);
  const promoted = nextBadge !== prevBadge;

  provider.badge = nextBadge;
  if (nextBadge === 'Gold') {
    provider.subscriptionTier = 'Pro';
  }
  await provider.save();

  if (promoted) {
    await sendNotification({
      io,
      userId: provider._id,
      title: 'Milestone Unlocked!',
      message: `Congratulations! You've been promoted to ${nextBadge} Provider!`,
      type: 'verification',
      eventName: 'milestone_promoted',
      bookingPayload: {
        badge: nextBadge,
        xp: provider.xp,
      },
    });
  }

  return {
    xpAdded: 50,
    xp: provider.xp,
    oldBadge: prevBadge,
    newBadge: nextBadge,
    promoted,
  };
}

module.exports = {
  BADGE_RANK,
  computeBadgeForXp,
  computeSkillPointsEarned,
  calculatePointsRedemption,
  awardCustomerPointsForBooking,
  awardProviderReviewXp,
};
