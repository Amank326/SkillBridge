const User = require('../models/User');
const Service = require('../models/Service');
const Booking = require('../models/Booking');
const FraudAlert = require('../models/FraudAlert');
const SearchLog = require('../models/SearchLog');
const { getPlatformSettings } = require('../models/PlatformSetting');
const { sendNotification } = require('../utils/notify');
const {
  runFraudScanNow,
  recalculateUserTrustScore,
} = require('../utils/fraudGuard');
const { mintDidForProvider } = require('../utils/blockchain');
const { getTelemetrySnapshot } = require('../utils/observability');

const getAdminTelemetry = async (req, res) => {
  try {
    const totalBookingsInDb = await Booking.countDocuments();
    const telemetry = await getTelemetrySnapshot({ totalBookingsInDb });
    return res.status(200).json(telemetry);
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to collect system telemetry',
    });
  }
};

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
      disputesList,
      fraudAlertsList,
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
        .populate('customer', 'name email trustScore walletBalance')
        .populate('provider', 'name email isVerified isIdentityVerified kycStatus trustScore')
        .sort({ createdAt: -1 }),
      SearchLog.aggregate([
        { $match: { createdAt: { $gte: sevenDaysAgo } } },
        { $group: { _id: '$category', searches: { $sum: 1 } } },
        { $sort: { searches: -1 } },
        { $limit: 5 },
      ]),
      Booking.find({ 'dispute.isDisputed': true })
        .select('-startCode')
        .populate('customer', 'name email trustScore walletBalance')
        .populate('provider', 'name email trustScore isIdentityVerified')
        .sort({ 'dispute.raisedAt': -1, updatedAt: -1 }),
      FraudAlert.find({})
        .populate('customer', 'name email role trustScore fraudFlagsCount')
        .populate('provider', 'name email role trustScore fraudFlagsCount')
        .sort({ createdAt: -1 }),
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
        openDisputes: disputesList.filter((d) => d.dispute?.status === 'Open').length,
        openFraudAlerts: fraudAlertsList.filter((a) => a.status === 'Open').length,
      },
      requireKycForServices: Boolean(settings.requireKycForServices),
      risingDemand,
      pendingProviders: pendingProvidersList,
      pendingIdentityProviders: pendingIdentityList,
      users: usersList,
      bookings: bookingsList,
      disputes: disputesList,
      fraudAlerts: fraudAlertsList,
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
    if (!provider.didCertificate?.txHash) {
      const primaryService = await Service.findOne({ provider: provider._id })
        .select('category')
        .lean();
      await mintDidForProvider({
        provider,
        verifiedCategory: primaryService?.category || 'Local Expert',
        approvedAt: new Date(),
      });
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
    if (!provider.didCertificate?.txHash) {
      const primaryService = await Service.findOne({ provider: provider._id })
        .select('category')
        .lean();
      await mintDidForProvider({
        provider,
        verifiedCategory: primaryService?.category || 'Local Expert',
        approvedAt: provider.kycVerifiedAt,
      });
    }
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

/**
 * @desc    Resolve a disputed booking (Customer favor auto-refunds Escrow to Customer Wallet)
 * @route   PUT /api/admin/disputes/resolve/:id
 * @access  Private (Admin)
 */
const resolveDispute = async (req, res) => {
  try {
    const { decision, resolutionNote = '' } = req.body;
    if (!['Customer', 'Provider', 'Dismiss'].includes(decision)) {
      return res.status(400).json({
        message: 'Decision must be "Customer", "Provider", or "Dismiss"',
      });
    }

    const booking = await Booking.findById(req.params.id);
    if (!booking || !booking.dispute?.isDisputed) {
      return res.status(404).json({ message: 'Disputed booking not found' });
    }

    if (booking.dispute.status !== 'Open') {
      return res.status(400).json({
        message: `This dispute is already resolved (${booking.dispute.status})`,
      });
    }

    const cleanNote = String(resolutionNote || '').trim();
    const resolvedStatusMap = {
      Customer: 'Resolved_Customer',
      Provider: 'Resolved_Provider',
      Dismiss: 'Dismissed',
    };
    booking.dispute.status = resolvedStatusMap[decision];
    booking.dispute.resolvedAt = new Date();
    booking.dispute.resolutionNote =
      cleanNote ||
      (decision === 'Customer'
        ? 'Settled in favor of Customer; Escrow refunded to Customer Wallet.'
        : decision === 'Provider'
        ? 'Settled in favor of Provider; payment cleared.'
        : 'Dispute dismissed after review.');

    let refundedAmount = 0;
    let updatedCustomerWallet = null;

    if (decision === 'Customer') {
      // Automated Escrow Refund to Customer's SkillBridge Wallet
      if (booking.paymentStatus !== 'Refunded' && Number(booking.totalPrice || 0) > 0) {
        refundedAmount = Number(booking.totalPrice);
        booking.paymentStatus = 'Refunded';
        booking.isPaid = false;
        booking.dispute.refundAmount = refundedAmount;

        const customer = await User.findById(booking.customer);
        if (customer) {
          customer.walletBalance = Number(customer.walletBalance || 0) + refundedAmount;
          await customer.save();
          updatedCustomerWallet = customer.walletBalance;
        }
      }

      booking.statusHistory.push({
        status: 'Dispute Refunded',
        note: `Admin settled in favor of customer; ₹${refundedAmount} refunded to customer wallet.`,
        changedBy: 'admin',
        timestamp: new Date(),
      });
    } else if (decision === 'Provider') {
      if (booking.paymentStatus === 'Held_in_Escrow') {
        booking.paymentStatus = 'Released';
        booking.isPaid = true;
      }
      booking.statusHistory.push({
        status: 'Dispute Closed (Provider)',
        note: booking.dispute.resolutionNote,
        changedBy: 'admin',
        timestamp: new Date(),
      });
    } else {
      booking.statusHistory.push({
        status: 'Dispute Dismissed',
        note: booking.dispute.resolutionNote,
        changedBy: 'admin',
        timestamp: new Date(),
      });
    }

    await booking.save();

    if (decision === 'Customer') {
      await recalculateUserTrustScore(
        booking.provider,
        'Dispute resolved in customer favor (-10 Trust Score)',
        -10
      );
      await recalculateUserTrustScore(booking.customer);
    } else if (decision === 'Provider') {
      await recalculateUserTrustScore(
        booking.customer,
        'Dispute resolved against customer (-10 Trust Score)',
        -10
      );
      await recalculateUserTrustScore(booking.provider);
    }

    const populated = await Booking.findById(booking._id)
      .select('-startCode')
      .populate('customer', 'name email trustScore walletBalance')
      .populate('provider', 'name email trustScore isIdentityVerified');

    const io = req.app.get('io');
    await Promise.all([
      sendNotification({
        io,
        userId: booking.customer,
        title:
          decision === 'Customer'
            ? `Dispute Refund Credited: ₹${refundedAmount}`
            : 'Dispute Update from Admin',
        message:
          decision === 'Customer'
            ? `Admin settled your dispute in your favor! ₹${refundedAmount} was refunded to your SkillBridge Wallet.`
            : `Your dispute on ${booking.serviceCategory} was updated: ${booking.dispute.resolutionNote}`,
        type: 'status_update',
        bookingId: booking._id,
        eventName: 'status_update',
        bookingPayload: populated,
      }),
      sendNotification({
        io,
        userId: booking.provider,
        title: 'Dispute Resolution Update',
        message: `Admin settled dispute for ${booking.serviceCategory}: ${booking.dispute.resolutionNote}`,
        type: 'status_update',
        bookingId: booking._id,
        eventName: 'status_update',
        bookingPayload: populated,
      }),
    ]);

    return res.status(200).json({
      message:
        decision === 'Customer'
          ? `Dispute settled for Customer. ₹${refundedAmount} automatically refunded to wallet!`
          : `Dispute marked as ${booking.dispute.status}.`,
      refundAmount: refundedAmount,
      customerWalletBalance: updatedCustomerWallet,
      booking: populated,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to resolve dispute',
    });
  }
};

/**
 * @desc    Run AI Fraud Guard frequency & chat-bypass pattern scan on demand
 * @route   POST /api/admin/fraud-scan
 * @access  Private (Admin)
 */
const triggerFraudScan = async (req, res) => {
  try {
    const scanResult = await runFraudScanNow({ io: req.app.get('io') });
    const fraudAlerts = await FraudAlert.find({})
      .populate('customer', 'name email role trustScore fraudFlagsCount')
      .populate('provider', 'name email role trustScore fraudFlagsCount')
      .sort({ createdAt: -1 });

    return res.status(200).json({
      message: `Fraud Guard scan complete (${scanResult.scannedBookings} bookings, ${scanResult.scannedMessages} chat messages checked).`,
      scanResult,
      fraudAlerts,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to execute AI Fraud Guard scan',
    });
  }
};

/**
 * @desc    Review or Dismiss a FraudAlert and recalculate Trust Scores
 * @route   PUT /api/admin/fraud-alerts/:id
 * @access  Private (Admin)
 */
const updateFraudAlertStatus = async (req, res) => {
  try {
    const { status, adminNote = '' } = req.body;
    if (!['Open', 'Reviewed', 'Dismissed'].includes(status)) {
      return res.status(400).json({ message: 'Invalid alert status' });
    }

    const alert = await FraudAlert.findById(req.params.id);
    if (!alert) {
      return res.status(404).json({ message: 'Fraud alert not found' });
    }

    alert.status = status;
    if (adminNote) alert.adminNote = String(adminNote).trim();
    await alert.save();

    await Promise.all([
      recalculateUserTrustScore(
        alert.customer,
        status === 'Dismissed' ? 'Fraud alert dismissed by Admin' : null
      ),
      recalculateUserTrustScore(
        alert.provider,
        status === 'Dismissed' ? 'Fraud alert dismissed by Admin' : null
      ),
    ]);

    const populated = await FraudAlert.findById(alert._id)
      .populate('customer', 'name email role trustScore fraudFlagsCount')
      .populate('provider', 'name email role trustScore fraudFlagsCount');

    return res.status(200).json({
      message: `Fraud alert marked as ${status}.`,
      alert: populated,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to update fraud alert',
    });
  }
};

module.exports = {
  getAdminTelemetry,
  getAdminOverview,
  approveProvider,
  approveIdentity,
  rejectIdentity,
  toggleKycGuardrail,
  deleteUser,
  resolveDispute,
  triggerFraudScan,
  updateFraudAlertStatus,
};
