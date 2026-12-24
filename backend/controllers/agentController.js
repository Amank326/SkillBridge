const Booking = require('../models/Booking');
const User = require('../models/User');
const Service = require('../models/Service');
const { getPlatformSettings } = require('../models/PlatformSetting');
const { ALLOWED_TIME_SLOTS } = require('../utils/smartSearch');
const { calculateDynamicPrice } = require('../utils/pricing');
const { sendNotification } = require('../utils/notify');
const { extractAreaKey, trackAreaBookingTrend } = require('../utils/redisClient');
const {
  AGENT_TOOLS_SCHEMA,
  orchestrateCustomerCommand,
  buildProactiveForecasterDraft,
  getProviderCopilotInsights,
} = require('../utils/aiAgentOrchestrator');

// POST /api/agent/autopilot (Customer)
const runCustomerAutopilot = async (req, res) => {
  try {
    const command = String(req.body?.command || '').trim();
    if (!command || command.length < 3) {
      return res.status(400).json({
        message: 'Tell SkillBridge Autopilot what you need (minimum 3 characters).',
      });
    }

    const result = await orchestrateCustomerCommand({
      user: req.user,
      command,
      overrides: req.body?.overrides || {},
    });

    return res.status(200).json({
      toolsAvailable: AGENT_TOOLS_SCHEMA.map((t) => t.name),
      ...result,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'SkillBridge Autopilot orchestration failed',
    });
  }
};

// GET /api/agent/proactive-draft (Customer)
const getProactiveBookingDraft = async (req, res) => {
  try {
    const result = await buildProactiveForecasterDraft({ user: req.user });
    return res.status(200).json(result);
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to prepare proactive agent draft booking',
    });
  }
};

// POST /api/agent/confirm-booking (Customer)
const confirmAgentDraftBooking = async (req, res) => {
  try {
    const {
      providerId,
      serviceCategory,
      date,
      timeSlot,
      address,
      problemDescription,
      paymentMethod = 'Cash',
      negotiatedDiscountInr = 0,
      agentPromoType = 'Early Bird Agent Deal',
    } = req.body;

    if (!providerId || !serviceCategory || !date || !timeSlot) {
      return res.status(400).json({
        message: 'providerId, serviceCategory, date, and timeSlot are required to confirm.',
      });
    }

    const provider = await User.findOne({
      _id: providerId,
      role: 'provider',
      isVerified: true,
    });
    if (!provider || provider.isAvailable === false) {
      return res.status(404).json({ message: 'Selected provider is no longer available.' });
    }

    const settings = await getPlatformSettings();
    const kycOk = provider.kycStatus === 'Verified' || Boolean(provider.isIdentityVerified);
    if (settings.requireKycForServices && !kycOk) {
      return res.status(403).json({ message: 'Provider is awaiting KYC verification.' });
    }

    const bookingDateKey = String(date).slice(0, 10);
    const conflict = await Booking.findOne({
      provider: provider._id,
      bookingDateKey,
      timeSlot,
      status: { $in: ['Pending', 'Accepted', 'In Progress'] },
    }).lean();

    if (conflict) {
      return res.status(409).json({
        message: `Slot ${timeSlot} on ${bookingDateKey} was just taken. Re-run Autopilot for the next open slot.`,
      });
    }

    const service =
      (await Service.findOne({ provider: provider._id, category: serviceCategory }).lean()) ||
      (await Service.findOne({ provider: provider._id }).sort({ price: 1 }).lean());

    const listedPrice = Number(service?.price || 499);
    const slotObj = ALLOWED_TIME_SLOTS.find((s) => s.label === timeSlot);
    const slotDate = new Date(`${bookingDateKey}T${String(slotObj?.startHour ?? 9).padStart(2, '0')}:00:00`);
    const { basePrice, finalPrice, surgeMultiplier } = calculateDynamicPrice(listedPrice, slotDate);

    // Enforce provider's safe negotiation cap (max 15% unless provider configured higher)
    const maxPct = Math.min(20, Math.max(0, Number(provider.agentPolicy?.maxDiscountPercent ?? 15)));
    const maxAllowedDiscount =
      provider.agentPolicy?.allowAutoNegotiation === false
        ? 0
        : Math.round((finalPrice * maxPct) / 100);
    const safeAgentDiscount = Math.min(
      maxAllowedDiscount,
      Math.max(0, Math.round(Number(negotiatedDiscountInr || 0)))
    );
    const netTotalPrice = Math.max(1, finalPrice - safeAgentDiscount);

    const resolvedAddress =
      String(address || req.user.addressText || 'Sector 6, Bhilai, Chhattisgarh').trim();
    const resolvedPincode = extractAreaKey(resolvedAddress, '');

    const booking = await Booking.create({
      customer: req.user._id,
      provider: provider._id,
      serviceCategory: service?.category || serviceCategory,
      serviceType: 'Physical',
      billingMode: 'Fixed',
      date: slotDate,
      bookingDateKey,
      timeSlot,
      address: resolvedAddress,
      pincode: resolvedPincode,
      problemDescription:
        String(problemDescription || `[SkillBridge Autopilot] ${serviceCategory} service`).trim(),
      customerCoordinates: req.user.location?.coordinates || [81.3414, 21.22636],
      basePrice,
      surgeMultiplier,
      agentNegotiated: safeAgentDiscount > 0,
      agentDiscountInr: safeAgentDiscount,
      agentPromoType: safeAgentDiscount > 0 ? String(agentPromoType) : '',
      promoTag: safeAgentDiscount > 0 ? String(agentPromoType) : '',
      totalPrice: netTotalPrice,
      status: 'Pending',
      paymentMethod: paymentMethod === 'Online' ? 'Online' : 'Cash',
      isPaid: false,
      paymentStatus: paymentMethod === 'Online' ? 'Held_in_Escrow' : 'Cash_Pending',
      statusHistory: [
        {
          status: 'Pending',
          note: `Booked autonomously via SkillBridge Autopilot (${safeAgentDiscount > 0 ? `${agentPromoType} -₹${safeAgentDiscount}` : 'Standard Rate'})`,
          changedBy: 'customer',
          timestamp: new Date(),
        },
      ],
    });

    await trackAreaBookingTrend({
      address: resolvedAddress,
      pincode: resolvedPincode,
      category: booking.serviceCategory,
    });

    const populated = await Booking.findById(booking._id)
      .populate('customer', 'name email addressText location phone')
      .populate('provider', 'name email addressText averageRating isVerified isIdentityVerified');

    await sendNotification({
      io: req.app.get('io'),
      userId: provider._id,
      title: 'Autopilot Multi-Agent Booking!',
      message: `${req.user.name} confirmed Autopilot ${booking.serviceCategory} booking for ${bookingDateKey} (${timeSlot}) at ₹${netTotalPrice}.`,
      type: 'new_booking',
      bookingId: booking._id,
      eventName: 'new_booking',
      bookingPayload: populated,
      pushUrl: '/provider/dashboard',
    });

    return res.status(201).json({
      message: `Autopilot booking confirmed with ${provider.name} at ₹${netTotalPrice}!`,
      booking: populated,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to confirm Autopilot draft booking',
    });
  }
};

// GET /api/agent/provider-copilot (Provider)
const getProviderAgentCopilot = async (req, res) => {
  try {
    const insights = await getProviderCopilotInsights({ providerId: req.user._id });
    return res.status(200).json(insights);
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to load Provider AI Copilot insights',
    });
  }
};

// POST /api/agent/provider-copilot/apply (Provider)
const applyProviderCopilotSettings = async (req, res) => {
  try {
    const {
      applySuggestedPrice = false,
      suggestedPrice,
      allowAutoNegotiation,
      maxDiscountPercent,
    } = req.body;

    const provider = await User.findById(req.user._id);
    if (!provider) {
      return res.status(404).json({ message: 'Provider not found' });
    }

    if (typeof allowAutoNegotiation === 'boolean') {
      provider.agentPolicy.allowAutoNegotiation = allowAutoNegotiation;
    }
    if (maxDiscountPercent !== undefined) {
      provider.agentPolicy.maxDiscountPercent = Math.min(
        25,
        Math.max(0, Number(maxDiscountPercent))
      );
    }
    await provider.save();

    let updatedService = null;
    if (applySuggestedPrice && Number(suggestedPrice) > 0) {
      updatedService = await Service.findOne({ provider: provider._id }).sort({ price: 1 });
      if (updatedService) {
        updatedService.price = Math.round(Number(suggestedPrice));
        await updatedService.save();
      }
    }

    const refreshed = await getProviderCopilotInsights({ providerId: provider._id });
    return res.status(200).json({
      message: updatedService
        ? `Provider Copilot applied suggested rate ₹${updatedService.price} & synced negotiation policy!`
        : 'Provider AI negotiation policy saved!',
      updatedService,
      copilot: refreshed,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to apply Provider Copilot recommendation',
    });
  }
};

module.exports = {
  runCustomerAutopilot,
  getProactiveBookingDraft,
  confirmAgentDraftBooking,
  getProviderAgentCopilot,
  applyProviderCopilotSettings,
};
