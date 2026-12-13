const User = require('../models/User');
const Service = require('../models/Service');
const Booking = require('../models/Booking');
const SearchLog = require('../models/SearchLog');
const { sendNotification } = require('../utils/notify');

const getAdminOverview = async (req, res) => {
  try {
    const { status } = req.query;
    const bookingFilter = {};
    if (status && status !== 'All') {
      bookingFilter.status = status;
    }

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      verifiedProviders,
      pendingVerifications,
      totalBookings,
      pendingProvidersList,
      pendingIdentityList,
      usersList,
      bookingsList,
      demandStats,
    ] = await Promise.all([
      User.countDocuments({ role: { $ne: 'admin' } }),
      User.countDocuments({ role: 'provider', isVerified: true }),
      User.countDocuments({ role: 'provider', isVerified: false }),
      Booking.countDocuments(),
      User.find({ role: 'provider', isVerified: false })
        .select('-password')
        .sort({ createdAt: -1 }),
      User.find({ role: 'provider', identityStatus: 'pending' })
        .select('-password')
        .sort({ createdAt: -1 }),
      User.find({ role: { $ne: 'admin' } })
        .select('-password')
        .sort({ createdAt: -1 }),
      Booking.find(bookingFilter)
        .select('-startCode')
        .populate('customer', 'name email')
        .populate('provider', 'name email isVerified isIdentityVerified')
        .sort({ createdAt: -1 }),
      SearchLog.aggregate([
        { $match: { createdAt: { $gte: sevenDaysAgo } } },
        { $group: { _id: '$category', searches: { $sum: 1 } } },
        { $sort: { searches: -1 } },
        { $limit: 5 },
      ]),
    ]);

    const breakdown = demandStats.map((item) => ({
      category: item._id,
      searches: item.searches,
    }));
    const topCategory = breakdown[0]?.category || null;
    const topCount = breakdown[0]?.searches || 0;
    const risingDemand = {
      topCategory,
      topCount,
      headline: topCategory
        ? `${topCategory} services are trending this week.`
        : 'Search activity will appear here as customers explore services.',
      breakdown,
    };

    return res.status(200).json({
      stats: {
        totalUsers,
        verifiedProviders,
        pendingVerifications,
        totalBookings,
      },
      risingDemand,
      pendingProviders: pendingProvidersList,
      pendingIdentityProviders: pendingIdentityList,
      users: usersList,
      bookings: bookingsList,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to load admin overview',
    });
  }
};

const approveProvider = async (req, res) => {
  try {
    const provider = await User.findOne({
      _id: req.params.id,
      role: 'provider',
    }).select('-password');

    if (!provider) {
      return res.status(404).json({ message: 'Provider not found' });
    }

    provider.isVerified = true;
    await provider.save();

    await sendNotification({
      io: req.app.get('io'),
      userId: provider._id,
      title: 'Provider Account Approved!',
      message: 'Your SkillBridge provider profile has been approved and is now live in search.',
      type: 'verification',
    });

    return res.status(200).json({
      message: `${provider.name} has been approved and is now visible to customers.`,
      provider,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to approve provider',
    });
  }
};

/**
 * @desc    Approve provider's Government ID for Blue Tick (Identity Verified)
 * @route   PUT /api/admin/approve-identity/:id
 * @access  Private (Admin)
 */
const approveIdentity = async (req, res) => {
  try {
    const provider = await User.findOne({
      _id: req.params.id,
      role: 'provider',
    }).select('-password');

    if (!provider) {
      return res.status(404).json({ message: 'Provider not found' });
    }

    provider.isIdentityVerified = true;
    provider.identityStatus = 'verified';
    await provider.save();

    return res.status(200).json({
      message: `${provider.name} is now Identity Verified (Blue Tick)!`,
      provider,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to approve identity verification',
    });
  }
};

const deleteUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (user.role === 'admin') {
      return res.status(400).json({ message: 'Admin accounts cannot be deleted here' });
    }

    if (user.role === 'provider') {
      await Service.deleteMany({ provider: user._id });
    }

    await user.deleteOne();

    return res.status(200).json({
      message: `${user.name} has been removed from the platform.`,
      deletedUserId: user._id,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to delete user',
    });
  }
};

module.exports = {
  getAdminOverview,
  approveProvider,
  approveIdentity,
  deleteUser,
};
