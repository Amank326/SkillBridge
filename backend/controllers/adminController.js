const User = require('../models/User');
const Service = require('../models/Service');
const Booking = require('../models/Booking');
const SearchLog = require('../models/SearchLog');
const { getPlatformSettings } = require('../models/PlatformSetting');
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
      settings,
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
      getPlatformSettings(),
      User.countDocuments({ role: { $ne: 'admin' } }),
      User.countDocuments({ role: 'provider', isVerified: true }),
      User.countDocuments({ role: 'provider', isVerified: false }),
      Booking.countDocuments(),
      User.find({ role: 'provider', isVerified: false })
        .select('-password')
        .sort({ createdAt: -1 }),
      User.find({
        role: 'provider',
        $or: [{ kycStatus: 'Pending' }, { identityStatus: 'pending' }],
      })
        .select('-password')
        .sort({ kycSubmittedAt: -1, createdAt: -1 }),
      User.find({ role: { $ne: 'admin' } })
        .select('-password')
        .sort({ createdAt: -1 }),
      Booking.find(bookingFilter)
        .select('-startCode')
        .populate('customer', 'name email')
        .populate('provider', 'name email isVerified isIdentityVerified kycStatus')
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
      requireKycForServices: Boolean(settings.requireKycForServices),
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
    if (provider.kycStatus === 'Pending' || provider.identityStatus === 'pending') {
      provider.kycStatus = 'Verified';
      provider.identityStatus = 'verified';
      provider.isIdentityVerified = true;
      provider.kycFeedback = '';
      provider.kycVerifiedAt = new Date();
    }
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
 * @desc    Approve provider's KYC Identity Document & grant Blue Tick
 * @route   PUT /api/admin/kyc/approve/:id (and /api/admin/approve-identity/:id)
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

    provider.isVerified = true;
    provider.isIdentityVerified = true;
    provider.identityStatus = 'verified';
    provider.kycStatus = 'Verified';
    provider.kycFeedback = '';
    provider.kycVerifiedAt = new Date();
    await provider.save();

    await sendNotification({
      io: req.app.get('io'),
      userId: provider._id,
      title: 'KYC Verified & Blue Tick Active!',
      message: 'Congratulations! Your ID proof was approved. Your profile now shows the Blue Tick and can accept bookings.',
      type: 'verification',
    });

    return res.status(200).json({
      message: `${provider.name} is now KYC Verified with Blue Tick!`,
      provider,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to approve KYC verification',
    });
  }
};

/**
 * @desc    Reject provider's KYC submission with mandatory admin feedback reason
 * @route   PUT /api/admin/kyc/reject/:id
 * @access  Private (Admin)
 */
const rejectIdentity = async (req, res) => {
  try {
    const reasonText = String(req.body?.reason || req.body?.kycFeedback || '').trim();
    if (reasonText.length < 3) {
      return res.status(400).json({
        message: 'Please provide a clear rejection reason (e.g., "Image blurry", "Invalid ID").',
      });
    }

    const provider = await User.findOne({
      _id: req.params.id,
      role: 'provider',
    }).select('-password');

    if (!provider) {
      return res.status(404).json({ message: 'Provider not found' });
    }

    provider.kycStatus = 'Rejected';
    provider.identityStatus = 'rejected';
    provider.isIdentityVerified = false;
    provider.isVerified = false;
    provider.kycFeedback = reasonText;
    provider.kycVerifiedAt = null;
    await provider.save();

    await sendNotification({
      io: req.app.get('io'),
      userId: provider._id,
      title: 'KYC Verification Rejected',
      message: `Your ID proof needs re-submission: "${reasonText}". Please upload a clear document in Identity Verification.`,
      type: 'verification',
    });

    return res.status(200).json({
      message: `KYC rejected for ${provider.name}. Feedback sent to provider.`,
      provider,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to reject KYC verification',
    });
  }
};

/**
 * @desc    Toggle whether KYC verification is strictly required before listing services or receiving bookings
 * @route   PUT /api/admin/kyc-guardrail
 * @access  Private (Admin)
 */
const toggleKycGuardrail = async (req, res) => {
  try {
    const settings = await getPlatformSettings();
    const nextValue =
      typeof req.body?.requireKycForServices === 'boolean'
        ? req.body.requireKycForServices
        : !settings.requireKycForServices;

    settings.requireKycForServices = nextValue;
    await settings.save();

    return res.status(200).json({
      requireKycForServices: settings.requireKycForServices,
      message: settings.requireKycForServices
        ? 'KYC Guardrail Enabled: Providers must complete KYC Verification to list services or receive bookings.'
        : 'KYC Guardrail Relaxed: Admin-approved providers can list services without KYC.',
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to update KYC guardrail setting',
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
  rejectIdentity,
  toggleKycGuardrail,
  deleteUser,
};
