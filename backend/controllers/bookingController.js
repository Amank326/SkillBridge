const Booking = require('../models/Booking');
const Service = require('../models/Service');
const User = require('../models/User');
const Review = require('../models/Review');
const SearchLog = require('../models/SearchLog');
const Message = require('../models/Message');
const { getPlatformSettings } = require('../models/PlatformSetting');
const { calculateDynamicPrice, calculateDistanceKm } = require('../utils/pricing');
const { sendNotification } = require('../utils/notify');
const {
  recalculateUserTrustScore,
  runFraudScanNow,
  generateDisputeAiSummary,
} = require('../utils/fraudGuard');
const {
  BADGE_RANK,
  calculatePointsRedemption,
  awardCustomerPointsForBooking,
} = require('../utils/rewards');
const {
  optimizeProviderRouteForUser,
  handleEmergencyReroute,
} = require('../utils/routeOptimizer');
const {
  ALLOWED_TIME_SLOTS,
  resolveSmartSearch,
  computeSlotsForHours,
  normalizeTimeWindow,
  matchesTimeWindow,
} = require('../utils/smartSearch');
const { evaluateAndExecuteEscrowContract } = require('../utils/blockchain');
const { validateSelectedAddOns } = require('../utils/recommendations');
const { extractAreaKey, trackAreaBookingTrend } = require('../utils/redisClient');

/**
 * Parses a YYYY-MM-DD (or ISO) date string and timeSlot into a Date object and normalized key.
 */
const parseBookingDateAndSlot = (dateInput, timeSlot) => {
  const slotObj = ALLOWED_TIME_SLOTS.find((s) => s.label === timeSlot);
  if (!slotObj) {
    return { error: 'Please select a valid time slot' };
  }

  const rawStr = String(dateInput || '').trim();
  const datePart = rawStr.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    return { error: 'Please provide a valid date in YYYY-MM-DD format' };
  }

  const [year, month, day] = datePart.split('-').map(Number);
  const slotDateTime = new Date(year, month - 1, day, slotObj.startHour, 0, 0, 0);

  if (Number.isNaN(slotDateTime.getTime())) {
    return { error: 'Invalid booking date' };
  }

  return {
    bookingDateKey: datePart,
    slotDateTime,
    startHour: slotObj.startHour,
  };
};

/**
 * Strips `startCode` before returning a booking object to a provider.
 */
const serializeForRole = (bookingDoc, role) => {
  const obj = bookingDoc.toObject ? bookingDoc.toObject() : { ...bookingDoc };
  if (role === 'provider') {
    delete obj.startCode;
  }
  return obj;
};

const computeProviderMatchMetrics = async (providerIds) => {
  if (!providerIds.length) return new Map();

  const stats = await Booking.aggregate([
    { $match: { provider: { $in: providerIds } } },
    {
      $group: {
        _id: '$provider',
        totalBookings: { $sum: 1 },
        cancelledBookings: {
          $sum: { $cond: [{ $eq: ['$status', 'Cancelled'] }, 1, 0] },
        },
      },
    },
  ]);

  const map = new Map();
  for (const row of stats) {
    const cancellationRate =
      row.totalBookings > 0 ? row.cancelledBookings / row.totalBookings : 0;
    map.set(row._id.toString(), {
      totalBookings: row.totalBookings,
      cancellationRate: Math.max(cancellationRate, 0.05),
    });
  }
  return map;
};

const logSearchActivity = async ({ searchTerm, category, smartSearch }) => {
  try {
    const hasSearch = Boolean(searchTerm && searchTerm.trim().length >= 2);
    const hasCategory = Boolean(category && category.toLowerCase() !== 'all');
    if (!hasSearch && !hasCategory) return;

    const resolvedCategory =
      smartSearch?.mappedCategory || (hasCategory ? category.trim() : '');
    if (!resolvedCategory) return;

    await SearchLog.create({
      query: (searchTerm || '').trim(),
      category: resolvedCategory,
    });
  } catch {
    // Non-blocking telemetry
  }
};

const enrichAndRankProviders = async ({
  providersList,
  servicesList,
  customerCoords,
  searchTerm,
  smartSearch = null,
  emergencyOnly = false,
  timeWindow = 'Any',
  sortByProximity = false,
}) => {
  const providerMap = new Map();
  for (const prov of providersList) {
    providerMap.set(prov._id.toString(), prov);
  }

  const metricsMap = await computeProviderMatchMetrics(
    providersList.map((p) => p._id)
  );

  let results = servicesList
    .filter((svc) => providerMap.has(svc.provider.toString()))
    .map((svc) => {
      const prov = providerMap.get(svc.provider.toString());
      const metrics = metricsMap.get(prov._id.toString()) || {
        totalBookings: 0,
        cancellationRate: 0.05,
      };
      const avgRating = prov.averageRating || 0;
      const successScore =
        Math.round(
          ((Math.max(metrics.totalBookings, 1) * Math.max(avgRating, 1)) /
            metrics.cancellationRate) *
            10
        ) / 10;

      const distanceKm = customerCoords
        ? calculateDistanceKm(customerCoords, prov.location?.coordinates)
        : null;

      const surgeInfo = calculateDynamicPrice(svc.price, new Date());
      const startHour = svc.availabilityStartHour ?? prov.availabilityStartHour ?? 9;
      const endHour = svc.availabilityEndHour ?? prov.availabilityEndHour ?? 18;
      const availableTimeSlots =
        Array.isArray(svc.availableTimeSlots) && svc.availableTimeSlots.length > 0
          ? svc.availableTimeSlots
          : Array.isArray(prov.availableTimeSlots) && prov.availableTimeSlots.length > 0
          ? prov.availableTimeSlots
          : computeSlotsForHours(startHour, endHour);

      return {
        _id: prov._id,
        serviceId: svc._id,
        name: prov.name,
        email: prov.email,
        addressText: prov.addressText || 'Local Area',
        location: prov.location || { type: 'Point', coordinates: [81.3414, 21.22636] },
        distanceKm,
        profileImage: prov.profileImage,
        isVerified: prov.isVerified,
        isAvailable: prov.isAvailable !== false,
        isEmergencyAvailable: Boolean(prov.isEmergencyAvailable || svc.isEmergencyAvailable),
        availabilityStartHour: startHour,
        availabilityEndHour: endHour,
        availableTimeSlots,
        isIdentityVerified: Boolean(prov.isIdentityVerified || prov.kycStatus === 'Verified'),
        kycStatus: prov.kycStatus || (prov.isIdentityVerified ? 'Verified' : 'Not_Submitted'),
        didCertificate: prov.didCertificate || null,
        subscriptionTier: prov.subscriptionTier || 'Free',
        averageRating: avgRating,
        totalReviews: prov.totalReviews ?? 0,
        xp: prov.xp ?? 0,
        badge: prov.badge || 'Bronze',
        trustScore: prov.trustScore ?? 80,
        fraudFlagsCount: prov.fraudFlagsCount ?? 0,
        successScore,
        isTopMatch: false,
        category: svc.category,
        price: svc.price,
        surgePrice: surgeInfo.finalPrice,
        isSurge: surgeInfo.isSurge,
        surgeReason: surgeInfo.surgeReason,
        experience: svc.experience ?? 1,
        description: svc.description,
      };
    });

  if (searchTerm && searchTerm.trim()) {
    const term = searchTerm.trim().toLowerCase();
    const smartInfo = smartSearch || resolveSmartSearch(term);
    const matchedCats = new Set(
      (smartInfo.matchedCategories || []).map((c) => c.toLowerCase())
    );

    results = results.filter(
      (p) =>
        p.name.toLowerCase().includes(term) ||
        p.category.toLowerCase().includes(term) ||
        (p.description && p.description.toLowerCase().includes(term)) ||
        (p.addressText && p.addressText.toLowerCase().includes(term)) ||
        matchedCats.has(p.category.toLowerCase())
    );
  }

  if (emergencyOnly) {
    results = results.filter(
      (p) => p.isEmergencyAvailable && p.isAvailable !== false
    );
  }

  const normalizedTime = normalizeTimeWindow(timeWindow);
  if (normalizedTime !== 'Any') {
    results = results.filter((p) => matchesTimeWindow(p, normalizedTime));
  }

  // Flag top match only when there is genuine review/booking backing
  if (results.length > 0) {
    let bestIdx = -1;
    let bestScore = 0;
    for (let i = 0; i < results.length; i += 1) {
      if (results[i].totalReviews > 0 && results[i].successScore > bestScore) {
        bestScore = results[i].successScore;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      results[bestIdx].isTopMatch = true;
    }
  }

  results.sort((a, b) => {
    if (emergencyOnly) {
      const distA = a.distanceKm !== null && a.distanceKm !== undefined ? a.distanceKm : Infinity;
      const distB = b.distanceKm !== null && b.distanceKm !== undefined ? b.distanceKm : Infinity;
      if (distA !== distB) return distA - distB;
    }

    // Prioritize KYC / Blue-Tick verified providers in search results
    const verifiedDiff =
      (b.isIdentityVerified ? 1 : 0) - (a.isIdentityVerified ? 1 : 0);
    if (verifiedDiff !== 0) return verifiedDiff;

    // Gold/Silver tier providers automatically rank higher than Bronze
    const badgeDiff =
      (BADGE_RANK[b.badge || 'Bronze'] || 1) - (BADGE_RANK[a.badge || 'Bronze'] || 1);
    if (badgeDiff !== 0) return badgeDiff;

    const proDiff =
      (b.subscriptionTier === 'Pro' ? 1 : 0) -
      (a.subscriptionTier === 'Pro' ? 1 : 0);
    if (proDiff !== 0) return proDiff;

    if (sortByProximity && a.distanceKm !== null && b.distanceKm !== null) {
      return a.distanceKm - b.distanceKm;
    }

    return b.successScore - a.successScore;
  });

  return results;
};

/**
 * @desc    Customer sends a booking request (past date & double-booking protected)
 * @route   POST /api/bookings/book
 * @access  Private (Customer)
 */
const createBooking = async (req, res) => {
  try {
    const {
      providerId,
      serviceCategory,
      date,
      timeSlot,
      address,
      problemDescription,
      customerCoordinates,
      paymentMethod = 'Online',
      serviceType = 'Physical',
      billingMode = 'Fixed',
      redeemPoints = 0,
      useSkillPoints = false,
      isEarlyBird = false,
      isEmergency = false,
      addOns = [],
      pincode = '',
    } = req.body;

    if (!['Online', 'Cash'].includes(paymentMethod)) {
      return res.status(400).json({
        message: 'Invalid paymentMethod. Must be Online or Cash.',
      });
    }

    const resolvedServiceType =
      serviceCategory === 'Remote Support' || serviceType === 'Remote Support'
        ? 'Remote Support'
        : 'Physical';
    const resolvedBillingMode =
      billingMode === 'Per_Minute' ? 'Per_Minute' : 'Fixed';
    const resolvedAddress =
      resolvedServiceType === 'Remote Support' && (!address || !address.trim())
        ? 'Remote Video Consultation'
        : String(address || '').trim();

    if (!providerId || !serviceCategory || !date || !timeSlot || !resolvedAddress || !problemDescription) {
      return res.status(400).json({
        message:
          'providerId, serviceCategory, date, timeSlot, address, and problemDescription are required',
      });
    }

    if (resolvedAddress.length < 5) {
      return res.status(400).json({ message: 'Please enter a complete address (min 5 characters)' });
    }

    if (problemDescription.trim().length < 5) {
      return res.status(400).json({
        message: 'Please describe the problem (min 5 characters)',
      });
    }

    const parsed = parseBookingDateAndSlot(date, timeSlot);
    if (parsed.error) {
      return res.status(400).json({ message: parsed.error });
    }

    // Reject past dates or time slots that have already started
    if (parsed.slotDateTime.getTime() < Date.now()) {
      return res.status(400).json({
        message: 'Cannot book a past date or time slot',
      });
    }

    const provider = await User.findOne({
      _id: providerId,
      role: 'provider',
      isVerified: true,
    });
    if (!provider) {
      return res.status(404).json({
        message: 'Verified service provider not found',
      });
    }

    if (provider.isAvailable === false) {
      return res.status(400).json({
        message: 'This provider is currently offline and unavailable for booking',
      });
    }

    const settings = await getPlatformSettings();
    const providerKycVerified =
      provider.kycStatus === 'Verified' || Boolean(provider.isIdentityVerified);
    if (settings.requireKycForServices && !providerKycVerified) {
      return res.status(403).json({
        message: 'This provider is awaiting KYC Identity Verification and cannot accept bookings yet.',
      });
    }

    if (provider._id.toString() === req.user._id.toString()) {
      return res.status(400).json({ message: 'You cannot book your own service' });
    }

    // Prevent double booking of the same provider + date + timeSlot
    const conflictingBooking = await Booking.findOne({
      provider: provider._id,
      bookingDateKey: parsed.bookingDateKey,
      timeSlot,
      status: { $in: ['Pending', 'Accepted', 'In Progress'] },
    });

    if (conflictingBooking) {
      return res.status(409).json({
        message: 'This provider is already booked for that date and time slot. Please choose another slot.',
      });
    }

    const service =
      (await Service.findOne({
        provider: provider._id,
        category: serviceCategory,
      })) || (await Service.findOne({ provider: provider._id }).sort({ price: 1 }));

    const allowedProviderSlots =
      Array.isArray(service?.availableTimeSlots) && service.availableTimeSlots.length > 0
        ? service.availableTimeSlots
        : Array.isArray(provider.availableTimeSlots) && provider.availableTimeSlots.length > 0
        ? provider.availableTimeSlots
        : [];

    if (allowedProviderSlots.length > 0 && !allowedProviderSlots.includes(timeSlot)) {
      return res.status(400).json({
        message: `Provider is not available for "${timeSlot}". Available slots: ${allowedProviderSlots.join(', ')}`,
      });
    }

    const physicalRawPrice = service ? service.price : 499;
    const isRemote = resolvedServiceType === 'Remote Support';
    const remoteDiscountPrice =
      service?.category === 'Remote Support'
        ? physicalRawPrice
        : Math.max(149, Math.round(physicalRawPrice * 0.45));
    const effectiveRawPrice = isRemote ? remoteDiscountPrice : physicalRawPrice;
    const ratePerMinute = isRemote
      ? Math.max(10, Math.round(effectiveRawPrice / 15))
      : 0;

    const { basePrice, finalPrice, surgeMultiplier } = calculateDynamicPrice(
      effectiveRawPrice,
      parsed.slotDateTime
    );
    const initialTotalPrice =
      isRemote && resolvedBillingMode === 'Per_Minute' ? ratePerMinute : finalPrice;

    const earlyBirdDiscountInr =
      Boolean(isEarlyBird) && !(isRemote && resolvedBillingMode === 'Per_Minute')
        ? Math.max(1, Math.round(initialTotalPrice * 0.1))
        : 0;
    const afterEarlyBirdPrice = Math.max(1, initialTotalPrice - earlyBirdDiscountInr);

    const customerUser = await User.findById(req.user._id);
    const { addOns: validatedAddOns, addOnsTotalInr } =
      isRemote && resolvedBillingMode === 'Per_Minute'
        ? { addOns: [], addOnsTotalInr: 0 }
        : validateSelectedAddOns(serviceCategory, addOns);

    let reengagementDiscountInr = 0;
    const activePromo = customerUser?.reengagementPromo;
    if (
      activePromo?.active &&
      (!activePromo.expiresAt || new Date(activePromo.expiresAt).getTime() > Date.now()) &&
      (!activePromo.targetCategory ||
        activePromo.targetCategory.toLowerCase() === serviceCategory.toLowerCase()) &&
      !(isRemote && resolvedBillingMode === 'Per_Minute')
    ) {
      reengagementDiscountInr = Math.max(
        1,
        Math.round(afterEarlyBirdPrice * (Number(activePromo.discountPercent || 15) / 100))
      );
      customerUser.reengagementPromo.active = false;
    }

    const subtotalWithAddOns = Math.max(
      1,
      afterEarlyBirdPrice - reengagementDiscountInr + addOnsTotalInr
    );

    const requestedPoints = useSkillPoints
      ? Number(customerUser?.points || 0)
      : Number(redeemPoints || 0);
    const { pointsRedeemed, discountInr } =
      isRemote && resolvedBillingMode === 'Per_Minute'
        ? { pointsRedeemed: 0, discountInr: 0 }
        : calculatePointsRedemption(customerUser?.points || 0, subtotalWithAddOns, requestedPoints);
    const netTotalPrice = Math.max(1, subtotalWithAddOns - discountInr);

    if ((pointsRedeemed > 0 || reengagementDiscountInr > 0) && customerUser) {
      if (pointsRedeemed > 0) {
        customerUser.points = Math.max(0, Number(customerUser.points || 0) - pointsRedeemed);
        customerUser.totalPointsSavedInr =
          Number(customerUser.totalPointsSavedInr || 0) + discountInr;
      }
      await customerUser.save();
    }

    const resolvedPincode = extractAreaKey(resolvedAddress, pincode);

    const coords =
      Array.isArray(customerCoordinates) && customerCoordinates.length === 2
        ? customerCoordinates.map(Number)
        : req.user.location?.coordinates || [81.3414, 21.22636];

    const initialPaymentStatus =
      paymentMethod === 'Cash' ? 'Cash_Pending' : 'Held_in_Escrow';

    const booking = await Booking.create({
      customer: req.user._id,
      provider: provider._id,
      serviceCategory,
      serviceType: resolvedServiceType,
      billingMode: isRemote ? resolvedBillingMode : 'Fixed',
      ratePerMinute,
      date: parsed.slotDateTime,
      bookingDateKey: parsed.bookingDateKey,
      timeSlot,
      address: resolvedAddress,
      pincode: resolvedPincode,
      problemDescription: problemDescription.trim(),
      customerCoordinates: coords,
      basePrice: isRemote && resolvedBillingMode === 'Per_Minute' ? ratePerMinute : basePrice,
      surgeMultiplier: isRemote ? 1 : surgeMultiplier,
      isEmergency:
        Boolean(isEmergency) ||
        /\b(emergency|urgent|immediately|right now|burst|short circuit|fire|spark)\b/i.test(
          problemDescription
        ),
      pointsRedeemed,
      pointsDiscountInr: discountInr,
      earlyBirdDiscountInr,
      reengagementDiscountInr,
      addOns: validatedAddOns,
      addOnsTotalInr,
      promoTag:
        reengagementDiscountInr > 0
          ? 'Welcome Back 15%'
          : earlyBirdDiscountInr > 0
          ? 'Early Bird 10%'
          : '',
      totalPrice: netTotalPrice,
      status: 'Pending',
      paymentMethod,
      isPaid: false,
      paymentStatus: initialPaymentStatus,
      statusHistory: [
        {
          status: 'Pending',
          note: `${isRemote ? `Remote Support (${resolvedBillingMode === 'Per_Minute' ? `₹${ratePerMinute}/min` : `₹${netTotalPrice} Fixed`})` : 'Physical Visit'} requested for ${parsed.bookingDateKey} (${timeSlot}) • Payment: ${paymentMethod}${
            discountInr > 0 ? ` • Saved ₹${discountInr} with ${pointsRedeemed} SkillPoints` : ''
          }`,
          changedBy: 'customer',
          timestamp: new Date(),
        },
      ],
    });

    await trackAreaBookingTrend({
      address: resolvedAddress,
      pincode: resolvedPincode,
      category: serviceCategory,
    });

    const populatedBooking = await Booking.findById(booking._id)
      .populate('customer', 'name email addressText location phone profileImage')
      .populate(
        'provider',
        'name email addressText location phone profileImage isVerified isAvailable isIdentityVerified subscriptionTier averageRating totalReviews'
      );

    await sendNotification({
      io: req.app.get('io'),
      userId: provider._id,
      title: `New Booking Request for ${serviceCategory}!`,
      message:
        paymentMethod === 'Cash'
          ? `${req.user.name} requested ${serviceCategory} on ${parsed.bookingDateKey} (${timeSlot}) — ₹${finalPrice} Pay by Cash.`
          : `${req.user.name} requested ${serviceCategory} on ${parsed.bookingDateKey} (${timeSlot}) — ₹${finalPrice} held in escrow.`,
      type: 'new_booking',
      bookingId: booking._id,
      eventName: 'new_booking',
      bookingPayload: serializeForRole(populatedBooking, 'provider'),
      pushUrl: '/provider/dashboard',
    });

    return res.status(201).json({
      message:
        paymentMethod === 'Cash'
          ? 'Booking sent! You will pay the professional directly after service completion.'
          : 'Booking request sent and payment locked in Escrow!',
      booking: serializeForRole(populatedBooking, 'customer'),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to create booking',
    });
  }
};

/**
 * @desc    Fetch bookings for logged-in customer or provider (strips startCode from provider)
 * @route   GET /api/bookings/my-bookings
 * @access  Private (Customer / Provider)
 */
const getMyBookings = async (req, res) => {
  try {
    const filter =
      req.user.role === 'provider'
        ? { provider: req.user._id }
        : req.user.role === 'customer'
        ? { customer: req.user._id }
        : {};

    let query = Booking.find(filter)
      .populate('customer', 'name email addressText location phone profileImage trustScore walletBalance points totalPointsSavedInr')
      .populate(
        'provider',
        'name email addressText location phone profileImage isVerified isAvailable isIdentityVerified subscriptionTier averageRating totalReviews trustScore xp badge'
      )
      .sort({ createdAt: -1 });

    if (req.user.role === 'provider') {
      query = query.select('-startCode');
    }

    const bookings = await query;

    return res.status(200).json({
      bookings: bookings.map((b) => serializeForRole(b, req.user.role)),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to fetch bookings',
    });
  }
};

/**
 * @desc    Strict booking status lifecycle transitions with 4-digit startCode & reasons
 * @route   PUT /api/bookings/update-status/:id
 * @access  Private (Customer / Provider)
 */
const updateBookingStatus = async (req, res) => {
  try {
    const { status, reason, startCode } = req.body;
    const validStatuses = [
      'Pending',
      'Accepted',
      'In Progress',
      'Completed',
      'Rejected',
      'Cancelled',
    ];

    if (!validStatuses.includes(status)) {
      return res.status(400).json({ message: 'Invalid status value' });
    }

    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    const isCustomer = booking.customer.toString() === req.user._id.toString();
    const isProvider = booking.provider.toString() === req.user._id.toString();

    if (!isCustomer && !isProvider) {
      return res.status(403).json({ message: 'Not authorized to update this booking' });
    }

    let historyNote = '';

    // Customer transitions: Pending | Accepted -> Cancelled (with reason)
    if (isCustomer && !isProvider) {
      if (
        booking.isPaid ||
        booking.paymentStatus === 'Paid' ||
        booking.paymentStatus === 'Released'
      ) {
        return res.status(400).json({
          message: 'Cannot modify or revert a booking after payment has been confirmed as Paid',
        });
      }

      if (status !== 'Cancelled') {
        return res.status(403).json({
          message: 'Customers can only cancel bookings',
        });
      }

      if (!['Pending', 'Accepted'].includes(booking.status)) {
        return res.status(400).json({
          message: `Cannot cancel a booking that is already ${booking.status}`,
        });
      }

      if (!reason || reason.trim().length < 3) {
        return res.status(400).json({
          message: 'Please provide a cancellation reason (min 3 characters)',
        });
      }

      booking.cancellationReason = reason.trim();
      historyNote = `Cancelled by customer: ${booking.cancellationReason}`;
    }

    // Provider transitions
    if (isProvider) {
      if (booking.status === 'Pending' && status === 'Accepted') {
        booking.startCode = String(Math.floor(1000 + Math.random() * 9000));
        historyNote = 'Accepted by provider; 4-digit start code issued to customer';
      } else if (booking.status === 'Pending' && status === 'Rejected') {
        if (!reason || reason.trim().length < 3) {
          return res.status(400).json({
            message: 'Please provide a rejection reason (min 3 characters)',
          });
        }
        booking.rejectionReason = reason.trim();
        historyNote = `Rejected by provider: ${booking.rejectionReason}`;
      } else if (booking.status === 'Accepted' && status === 'In Progress') {
        if (!startCode || String(startCode).trim() !== String(booking.startCode)) {
          return res.status(400).json({
            message: 'Invalid 4-digit start code. Ask the customer for their start code.',
          });
        }
        booking.startedAt = new Date();
        historyNote = '4-digit start code verified; service is In Progress';
      } else if (booking.status === 'In Progress' && status === 'Completed') {
        booking.completedAt = new Date();
        historyNote = 'Service marked as Completed by provider';
      } else {
        return res.status(400).json({
          message: `Cannot change booking status from ${booking.status} to ${status}`,
        });
      }
    }

    booking.status = status;
    if (status === 'Cancelled' || status === 'Rejected') {
      if (booking.paymentStatus === 'Held_in_Escrow') {
        booking.paymentStatus = 'Refunded';
      } else if (booking.paymentStatus === 'Cash_Pending') {
        booking.paymentStatus = 'Pending';
      }
      if (Number(booking.pointsRedeemed || 0) > 0) {
        await User.findByIdAndUpdate(booking.customer, {
          $inc: {
            points: booking.pointsRedeemed,
            totalPointsSavedInr: -Number(booking.pointsDiscountInr || 0),
          },
        });
      }
    }

    booking.statusHistory.push({
      status,
      note: historyNote,
      changedBy: req.user.role,
      timestamp: new Date(),
    });

    await booking.save();

    if (status === 'Accepted') {
      if (req.body?.isEmergency === true && !booking.isEmergency) {
        booking.isEmergency = true;
        await booking.save();
      }
      await handleEmergencyReroute({
        providerId: booking.provider,
        acceptedBooking: booking,
        io: req.app.get('io'),
      }).catch(() => {});
      const refreshedEta = await Booking.findById(booking._id).select(
        'estimatedArrivalAt routeStopOrder isEmergency'
      );
      if (refreshedEta) {
        booking.estimatedArrivalAt = refreshedEta.estimatedArrivalAt;
        booking.routeStopOrder = refreshedEta.routeStopOrder;
      }
    }

    if (status === 'Completed') {
      await Promise.all([
        recalculateUserTrustScore(booking.customer, 'Completed booking (+3 Trust Score)'),
        recalculateUserTrustScore(booking.provider, 'Completed job (+3 Trust Score)'),
      ]);
      // Trigger background pattern check for 0-minute completions
      runFraudScanNow({ io: req.app.get('io') }).catch(() => {});
    } else if (status === 'Cancelled') {
      await recalculateUserTrustScore(booking.customer, 'Booking cancelled (-5 Trust Score)');
    } else if (status === 'Rejected') {
      await recalculateUserTrustScore(booking.provider, 'Booking rejected (-5 Trust Score)');
    }

    const populatedBooking = await Booking.findById(booking._id)
      .populate('customer', 'name email addressText location phone profileImage')
      .populate(
        'provider',
        'name email addressText location phone profileImage isVerified isAvailable isIdentityVerified subscriptionTier averageRating totalReviews'
      );

    const targetUserId = isProvider ? booking.customer : booking.provider;
    const recipientRole = isProvider ? 'customer' : 'provider';

    const statusMessageMap = {
      Accepted: `${populatedBooking.provider?.name} accepted your ${booking.serviceCategory} booking! Your 4-digit start code is ${booking.startCode}.`,
      Rejected: `${populatedBooking.provider?.name} rejected your booking: ${booking.rejectionReason}.`,
      'In Progress': `${populatedBooking.provider?.name} verified the start code and began working!`,
      Completed:
        booking.paymentMethod === 'Cash'
          ? `${populatedBooking.provider?.name} completed your job. Please pay ₹${booking.totalPrice} directly in cash.`
          : `${populatedBooking.provider?.name} completed your job. Click "Job Satisfied" to release escrow and leave a review.`,
      Cancelled: `${populatedBooking.customer?.name} cancelled the booking: ${booking.cancellationReason}.`,
    };

    const pushTitleMap = {
      Accepted: `Your request has been accepted by ${populatedBooking.provider?.name}!`,
      Rejected: `Booking Rejected by ${populatedBooking.provider?.name}`,
      Completed: `Service Completed — Leave a Review!`,
    };

    await sendNotification({
      io: req.app.get('io'),
      userId: targetUserId,
      title: pushTitleMap[status] || `Booking ${status}`,
      message: statusMessageMap[status] || `Booking updated to ${status}`,
      type: 'status_update',
      bookingId: booking._id,
      eventName: 'status_update',
      bookingPayload: serializeForRole(populatedBooking, recipientRole),
      pushUrl: recipientRole === 'customer' ? '/customer/dashboard' : '/provider/dashboard',
    });

    return res.status(200).json({
      message: `Booking marked as ${status}`,
      booking: serializeForRole(populatedBooking, req.user.role),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to update booking status',
    });
  }
};

/**
 * @desc    Customer confirms satisfaction and releases Escrow funds to Provider
 * @route   PUT /api/bookings/release-escrow/:id
 * @access  Private (Customer)
 */
const releaseEscrow = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    if (booking.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the customer can release escrow' });
    }

    if (booking.status !== 'Completed') {
      return res.status(400).json({
        message: 'Escrow can only be released after the job is Completed',
      });
    }

    if (booking.paymentMethod === 'Cash') {
      return res.status(400).json({
        message: 'Cash bookings must be marked as received by the provider',
      });
    }

    if (booking.paymentStatus === 'Released' || booking.paymentStatus === 'Paid' || booking.isPaid) {
      return res.status(400).json({ message: 'Payment already released or marked as Paid' });
    }

    const customerResponse = String(req.body?.customerResponse || 'Satisfied').trim();
    const contractOutcome = await evaluateAndExecuteEscrowContract({
      booking,
      customerResponse,
    });
    if (!contractOutcome.executed) {
      return res.status(400).json({
        message: contractOutcome.reason,
      });
    }

    booking.paymentStatus = 'Released';
    booking.isPaid = true;
    booking.completedAt = booking.completedAt || new Date();
    booking.statusHistory.push({
      status: 'Escrow Released',
      note: `Smart Contract Auto-Payout (${contractOutcome.contractAddress} • Block #${contractOutcome.blockIndex}): ₹${booking.totalPrice} released on Customer Satisfaction`,
      changedBy: 'system',
      timestamp: new Date(),
    });
    await booking.save();

    const pointsEarned = await awardCustomerPointsForBooking(booking, req.app.get('io'));

    const populatedBooking = await Booking.findById(booking._id)
      .populate('customer', 'name email addressText location phone profileImage points totalPointsSavedInr')
      .populate(
        'provider',
        'name email addressText location phone profileImage isVerified isAvailable isIdentityVerified subscriptionTier averageRating totalReviews xp badge'
      );

    await sendNotification({
      io: req.app.get('io'),
      userId: booking.provider,
      title: 'Escrow Payment Released!',
      message: `${req.user.name} confirmed satisfaction! ₹${booking.totalPrice} released to your earnings.`,
      type: 'escrow_released',
      bookingId: booking._id,
      eventName: 'status_update',
      bookingPayload: serializeForRole(populatedBooking, 'provider'),
    });

    return res.status(200).json({
      message: `₹${booking.totalPrice} released via Smart Contract (Block #${contractOutcome.blockIndex})!${
        pointsEarned > 0 ? ` Earned +${pointsEarned} SkillPoints!` : ''
      }`,
      pointsEarned,
      smartContractPayout: booking.smartContractPayout,
      booking: serializeForRole(populatedBooking, 'customer'),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to release escrow',
    });
  }
};

/**
 * @desc    Fetch verified AND available providers filtered by category + Smart Search + Emergency
 * @route   GET /api/bookings/providers/:category
 * @access  Public
 */
const getVerifiedProvidersByCategory = async (req, res) => {
  try {
    const { category } = req.params;
    const { search, lat, lng, emergency, time } = req.query;
    const emergencyOnly = String(emergency) === 'true';
    const timeWindow = normalizeTimeWindow(time);
    const smartSearch = resolveSmartSearch(search);

    const serviceQuery = {};
    if (category && category.toLowerCase() !== 'all') {
      if (category.toLowerCase() === 'remote support') {
        serviceQuery.remoteConsultationEnabled = { $ne: false };
      } else {
        serviceQuery.category = new RegExp(`^${category}$`, 'i');
      }
    }

    const settings = await getPlatformSettings();
    const userFilter = {
      role: 'provider',
      isVerified: true,
      isAvailable: { $ne: false },
    };
    if (settings.requireKycForServices) {
      userFilter.$or = [{ kycStatus: 'Verified' }, { isIdentityVerified: true }];
    }
    if (emergencyOnly) {
      userFilter.isEmergencyAvailable = true;
    }

    const [providersList, servicesList] = await Promise.all([
      User.find(userFilter).select('-password -govtIdImage -idProofImage -pushSubscription'),
      Service.find(serviceQuery),
    ]);

    const customerCoords =
      lat !== undefined && lng !== undefined && lat !== '' && lng !== ''
        ? [Number(lng), Number(lat)]
        : null;

    const providers = await enrichAndRankProviders({
      providersList,
      servicesList,
      customerCoords,
      searchTerm: search,
      smartSearch,
      emergencyOnly,
      timeWindow,
      sortByProximity: Boolean(customerCoords),
    });

    await logSearchActivity({ searchTerm: search, category, smartSearch });

    return res.status(200).json({
      providers,
      mappedCategory: smartSearch.mappedCategory,
      timeFilter: timeWindow,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to fetch verified providers',
    });
  }
};

/**
 * @desc    GeoJSON $near radius search with Smart Search & Emergency sorting
 * @route   GET /api/bookings/providers/nearby?lat=xx&lng=yy&radius=10
 * @access  Public
 */
const getNearbyProviders = async (req, res) => {
  try {
    const {
      lat,
      lng,
      radius = 10,
      category = 'All',
      search = '',
      emergency,
      time,
    } = req.query;

    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    const radiusKm = Math.max(1, Number(radius) || 10);
    const emergencyOnly = String(emergency) === 'true';
    const timeWindow = normalizeTimeWindow(time);
    const smartSearch = resolveSmartSearch(search);

    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      return res.status(400).json({
        message: 'Valid lat and lng query parameters are required',
      });
    }

    const customerCoords = [parsedLng, parsedLat];

    const serviceQuery = {};
    if (category && category.toLowerCase() !== 'all') {
      if (category.toLowerCase() === 'remote support') {
        serviceQuery.remoteConsultationEnabled = { $ne: false };
      } else {
        serviceQuery.category = new RegExp(`^${category}$`, 'i');
      }
    }

    const settings = await getPlatformSettings();
    const userQuery = {
      role: 'provider',
      isVerified: true,
      isAvailable: { $ne: false },
      location: {
        $near: {
          $geometry: { type: 'Point', coordinates: customerCoords },
          $maxDistance: radiusKm * 1000,
        },
      },
    };
    if (settings.requireKycForServices) {
      userQuery.$or = [{ kycStatus: 'Verified' }, { isIdentityVerified: true }];
    }
    if (emergencyOnly) {
      userQuery.isEmergencyAvailable = true;
    }

    const [nearbyProviders, servicesList] = await Promise.all([
      User.find(userQuery).select('-password -govtIdImage -idProofImage -pushSubscription'),
      Service.find(serviceQuery),
    ]);

    const providers = await enrichAndRankProviders({
      providersList: nearbyProviders,
      servicesList,
      customerCoords,
      searchTerm: search,
      smartSearch,
      emergencyOnly,
      timeWindow,
      sortByProximity: true,
    });

    await logSearchActivity({ searchTerm: search, category, smartSearch });

    return res.status(200).json({
      providers,
      mappedCategory: smartSearch.mappedCategory,
      timeFilter: timeWindow,
      center: { lat: parsedLat, lng: parsedLng },
      radiusKm,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to search nearby providers',
    });
  }
};

/**
 * @desc    Fetch public Provider Profile with services, real reviews, and distance
 * @route   GET /api/bookings/provider-profile/:id (and /api/providers/:id)
 * @access  Public
 */
const getProviderProfile = async (req, res) => {
  try {
    const { lat, lng } = req.query;
    const provider = await User.findOne({
      _id: req.params.id,
      role: 'provider',
      isVerified: true,
    }).select('-password -govtIdImage -idProofImage -pushSubscription');

    if (!provider) {
      return res.status(404).json({ message: 'Verified service provider not found' });
    }

    const [services, reviews] = await Promise.all([
      Service.find({ provider: provider._id }).sort({ price: 1 }),
      Review.find({ provider: provider._id })
        .populate('customer', 'name profileImage')
        .sort({ createdAt: -1 }),
    ]);

    const customerCoords =
      lat !== undefined && lng !== undefined && lat !== '' && lng !== ''
        ? [Number(lng), Number(lat)]
        : null;

    const distanceKm = customerCoords
      ? calculateDistanceKm(customerCoords, provider.location?.coordinates)
      : null;

    const startingPrice =
      services.length > 0 ? Math.min(...services.map((s) => s.price)) : null;
    const maxExperience =
      services.length > 0 ? Math.max(...services.map((s) => s.experience ?? 1)) : 0;

    return res.status(200).json({
      provider,
      services,
      reviews,
      distanceKm,
      startingPrice,
      maxExperience,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to load provider profile',
    });
  }
};

/**
 * @desc    Provider confirms cash payment has been received after service completion
 * @route   PUT /api/bookings/mark-cash-received/:id
 * @access  Private (Provider)
 */
const markCashReceived = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    if (booking.provider.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        message: 'Only the assigned provider can confirm cash receipt',
      });
    }

    if (booking.paymentMethod !== 'Cash') {
      return res.status(400).json({
        message: 'This booking is not a Cash payment booking',
      });
    }

    if (booking.status !== 'Completed') {
      return res.status(400).json({
        message: 'Cash receipt can only be marked after the service is Completed',
      });
    }

    if (booking.paymentStatus === 'Paid' || booking.isPaid) {
      return res.status(400).json({
        message: 'Cash payment has already been marked as Paid',
      });
    }

    booking.paymentStatus = 'Paid';
    booking.isPaid = true;
    booking.completedAt = booking.completedAt || new Date();
    booking.statusHistory.push({
      status: 'Paid',
      note: `Provider confirmed ₹${booking.totalPrice} cash received`,
      changedBy: 'provider',
      timestamp: new Date(),
    });
    await booking.save();

    const pointsEarned = await awardCustomerPointsForBooking(booking, req.app.get('io'));

    const populatedBooking = await Booking.findById(booking._id)
      .populate('customer', 'name email addressText location phone profileImage points totalPointsSavedInr')
      .populate(
        'provider',
        'name email addressText location phone profileImage isVerified isAvailable isIdentityVerified subscriptionTier averageRating totalReviews xp badge'
      );

    await sendNotification({
      io: req.app.get('io'),
      userId: booking.customer,
      title: 'Cash Payment Confirmed',
      message: `${req.user.name} marked your ₹${booking.totalPrice} cash payment as Paid. Thank you!`,
      type: 'cash_paid',
      bookingId: booking._id,
      eventName: 'status_update',
      bookingPayload: serializeForRole(populatedBooking, 'customer'),
    });

    return res.status(200).json({
      message: 'Cash payment marked as Paid!',
      pointsEarned,
      booking: serializeForRole(populatedBooking, 'provider'),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to mark cash as received',
    });
  }
};

/**
 * @desc    Fetch completed/paid transaction logs & financial summary by role
 * @route   GET /api/bookings/transactions
 * @access  Private (Customer / Provider / Admin)
 */
const getTransactionHistory = async (req, res) => {
  try {
    const completedOrPaidFilter = {
      $or: [
        { status: 'Completed' },
        { paymentStatus: { $in: ['Paid', 'Released'] } },
        { isPaid: true },
      ],
    };

    const roleFilter =
      req.user.role === 'provider'
        ? { provider: req.user._id, ...completedOrPaidFilter }
        : req.user.role === 'customer'
        ? { customer: req.user._id, ...completedOrPaidFilter }
        : completedOrPaidFilter;

    const bookings = await Booking.find(roleFilter)
      .select('-startCode')
      .populate('customer', 'name email addressText phone')
      .populate('provider', 'name email addressText phone')
      .sort({ completedAt: -1, updatedAt: -1 });

    const transactions = bookings.map((b) => serializeForRole(b, req.user.role));

    const isSettled = (b) =>
      Boolean(b.isPaid) || b.paymentStatus === 'Paid' || b.paymentStatus === 'Released';

    const onlineTransactions = transactions.filter(
      (b) => (b.paymentMethod || 'Online') !== 'Cash'
    );
    const cashTransactions = transactions.filter((b) => b.paymentMethod === 'Cash');

    const onlineSettledVolume = onlineTransactions
      .filter(isSettled)
      .reduce((sum, b) => sum + (b.totalPrice || 0), 0);
    const cashSettledVolume = cashTransactions
      .filter(isSettled)
      .reduce((sum, b) => sum + (b.totalPrice || 0), 0);

    const onlineTotalVolume = onlineTransactions.reduce(
      (sum, b) => sum + (b.totalPrice || 0),
      0
    );
    const cashTotalVolume = cashTransactions.reduce(
      (sum, b) => sum + (b.totalPrice || 0),
      0
    );

    const totalVolume = transactions.reduce((sum, b) => sum + (b.totalPrice || 0), 0);
    const settledVolume = onlineSettledVolume + cashSettledVolume;
    const pendingVolume = Math.max(0, totalVolume - settledVolume);

    return res.status(200).json({
      transactions,
      summary: {
        totalTransactions: transactions.length,
        totalSpent: totalVolume,
        totalEarnings: settledVolume,
        onlineCollected: onlineSettledVolume,
        cashCollected: cashSettledVolume,
        pendingClearance: pendingVolume,
        totalPlatformVolume: totalVolume,
        settledVolume,
        pendingVolume,
        onlineTransactionsCount: onlineTransactions.length,
        onlineVolume: onlineTotalVolume,
        cashTransactionsCount: cashTransactions.length,
        cashVolume: cashTotalVolume,
      },
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to fetch transaction history',
    });
  }
};

/**
 * @desc    1-Click Quick Book using Customer's saved profile address & phone + earliest available slot
 * @route   POST /api/bookings/quick-book
 * @access  Private (Customer)
 */
const quickBook = async (req, res) => {
  try {
    const { providerId, serviceCategory, paymentMethod = 'Online' } = req.body;

    if (!['Online', 'Cash'].includes(paymentMethod)) {
      return res.status(400).json({ message: 'Invalid paymentMethod' });
    }

    if (!providerId) {
      return res.status(400).json({ message: 'providerId is required' });
    }

    const savedAddress = String(req.user.addressText || '').trim();
    const savedPhone = String(req.user.phone || '').trim();

    if (savedAddress.length < 5) {
      return res.status(400).json({
        message: 'Please save your delivery address in Profile before using Quick Book.',
      });
    }

    if (savedPhone.length < 5) {
      return res.status(400).json({
        message: 'Please save your phone number in Profile before using Quick Book.',
      });
    }

    const provider = await User.findOne({
      _id: providerId,
      role: 'provider',
      isVerified: true,
    });
    if (!provider) {
      return res.status(404).json({ message: 'Verified service provider not found' });
    }

    if (provider.isAvailable === false) {
      return res.status(400).json({
        message: 'This provider is currently offline and unavailable for booking',
      });
    }

    const settings = await getPlatformSettings();
    const providerKycVerified =
      provider.kycStatus === 'Verified' || Boolean(provider.isIdentityVerified);
    if (settings.requireKycForServices && !providerKycVerified) {
      return res.status(403).json({
        message: 'This provider is awaiting KYC Identity Verification and cannot accept bookings yet.',
      });
    }

    if (provider._id.toString() === req.user._id.toString()) {
      return res.status(400).json({ message: 'You cannot book your own service' });
    }

    const service = serviceCategory
      ? await Service.findOne({ provider: provider._id, category: serviceCategory })
      : await Service.findOne({ provider: provider._id }).sort({ price: 1 });

    const resolvedCategory = service?.category || serviceCategory || 'General Service';
    const providerSlots =
      Array.isArray(service?.availableTimeSlots) && service.availableTimeSlots.length > 0
        ? service.availableTimeSlots
        : Array.isArray(provider.availableTimeSlots) && provider.availableTimeSlots.length > 0
        ? provider.availableTimeSlots
        : computeSlotsForHours(
            provider.availabilityStartHour ?? 9,
            provider.availabilityEndHour ?? 18
          );

    // Find earliest unbooked slot over the next 7 days starting tomorrow
    let chosenDateKey = '';
    let chosenSlot = '';
    let chosenDateTime = null;

    for (let dayOffset = 1; dayOffset <= 7 && !chosenSlot; dayOffset += 1) {
      const candidate = new Date(Date.now() + dayOffset * 24 * 60 * 60 * 1000);
      const dateKey = candidate.toISOString().slice(0, 10);

      const existingBookings = await Booking.find({
        provider: provider._id,
        bookingDateKey: dateKey,
        status: { $in: ['Pending', 'Accepted', 'In Progress'] },
      }).select('timeSlot');

      const busySet = new Set(existingBookings.map((b) => b.timeSlot));
      const openSlot = providerSlots.find((slot) => !busySet.has(slot));
      if (openSlot) {
        const parsed = parseBookingDateAndSlot(dateKey, openSlot);
        if (!parsed.error) {
          chosenDateKey = parsed.bookingDateKey;
          chosenSlot = openSlot;
          chosenDateTime = parsed.slotDateTime;
        }
      }
    }

    if (!chosenSlot || !chosenDateTime) {
      return res.status(409).json({
        message: 'No open slots found in the next 7 days for Quick Book. Please choose a custom date.',
      });
    }

    const rawPrice = service ? service.price : 499;
    const { basePrice, finalPrice, surgeMultiplier } = calculateDynamicPrice(
      rawPrice,
      chosenDateTime
    );

    const coords =
      Array.isArray(req.user.location?.coordinates) && req.user.location.coordinates.length === 2
        ? req.user.location.coordinates
        : [81.3414, 21.22636];

    const initialPaymentStatus =
      paymentMethod === 'Cash' ? 'Cash_Pending' : 'Held_in_Escrow';

    const booking = await Booking.create({
      customer: req.user._id,
      provider: provider._id,
      serviceCategory: resolvedCategory,
      date: chosenDateTime,
      bookingDateKey: chosenDateKey,
      timeSlot: chosenSlot,
      address: savedAddress,
      problemDescription: `Quick Book request for ${resolvedCategory} (Contact: ${savedPhone})`,
      customerCoordinates: coords,
      basePrice,
      surgeMultiplier,
      totalPrice: finalPrice,
      status: 'Pending',
      paymentMethod,
      isPaid: false,
      paymentStatus: initialPaymentStatus,
      statusHistory: [
        {
          status: 'Pending',
          note: `Quick Booked for ${chosenDateKey} (${chosenSlot}) • Contact: ${savedPhone}`,
          changedBy: 'customer',
          timestamp: new Date(),
        },
      ],
    });

    const populatedBooking = await Booking.findById(booking._id)
      .populate('customer', 'name email addressText location phone profileImage')
      .populate(
        'provider',
        'name email addressText location phone profileImage isVerified isAvailable isEmergencyAvailable availableTimeSlots availabilityStartHour availabilityEndHour isIdentityVerified subscriptionTier averageRating totalReviews'
      );

    await sendNotification({
      io: req.app.get('io'),
      userId: provider._id,
      title: `New Booking Request for ${resolvedCategory}!`,
      message: `${req.user.name} quick-booked ${resolvedCategory} for ${chosenDateKey} (${chosenSlot}) — Call: ${savedPhone}.`,
      type: 'new_booking',
      bookingId: booking._id,
      eventName: 'new_booking',
      bookingPayload: serializeForRole(populatedBooking, 'provider'),
      pushUrl: '/provider/dashboard',
    });

    return res.status(201).json({
      message: `Quick Book confirmed for ${chosenDateKey} (${chosenSlot}) at ${savedAddress}!`,
      booking: serializeForRole(populatedBooking, 'customer'),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Quick Book failed',
    });
  }
};

/**
 * @desc    Finalize a Remote Support WebRTC consultation, compute Fixed or Per-Minute bill, and complete job
 * @route   POST /api/bookings/complete-consultation/:id
 * @access  Private (Customer or Provider)
 */
const completeRemoteConsultation = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    const isCustomer = booking.customer.toString() === req.user._id.toString();
    const isProvider = booking.provider.toString() === req.user._id.toString();
    if (!isCustomer && !isProvider) {
      return res.status(403).json({ message: 'Not authorized to complete this consultation' });
    }

    const isRemote =
      booking.serviceType === 'Remote Support' || booking.serviceCategory === 'Remote Support';
    if (!isRemote) {
      return res.status(400).json({
        message: 'Consultation billing applies only to Remote Support bookings',
      });
    }

    if (!['Accepted', 'In Progress'].includes(booking.status)) {
      return res.status(400).json({
        message: `Cannot complete consultation when booking is ${booking.status}`,
      });
    }

    const durationSec = Math.max(1, Math.round(Number(req.body?.durationSeconds || 60)));
    const billedMinutes = Math.max(1, Math.ceil(durationSec / 60));

    let finalAmount = Number(booking.totalPrice || 0);
    if (booking.billingMode === 'Per_Minute') {
      const rate = Math.max(1, Number(booking.ratePerMinute || 15));
      finalAmount = billedMinutes * rate;
      booking.basePrice = finalAmount;
    }

    booking.callDurationSeconds = durationSec;
    booking.consultationFee = finalAmount;
    booking.totalPrice = finalAmount;
    booking.status = 'Completed';
    booking.completedAt = new Date();
    booking.isPaid = true;
    booking.paymentStatus = booking.paymentMethod === 'Cash' ? 'Paid' : 'Released';
    booking.statusHistory.push({
      status: 'Completed',
      note: `Remote Video Consultation completed (${billedMinutes} min • ₹${finalAmount} via ${booking.billingMode === 'Per_Minute' ? `₹${booking.ratePerMinute}/min` : 'Fixed Fee'})`,
      changedBy: req.user.role,
      timestamp: new Date(),
    });
    await booking.save();

    const pointsEarned = await awardCustomerPointsForBooking(booking, req.app.get('io'));

    const populatedBooking = await Booking.findById(booking._id)
      .populate('customer', 'name email addressText location phone profileImage points totalPointsSavedInr')
      .populate(
        'provider',
        'name email addressText location phone profileImage isVerified isAvailable isIdentityVerified subscriptionTier averageRating totalReviews xp badge'
      );

    const recipientId = isProvider ? booking.customer : booking.provider;
    const recipientRole = isProvider ? 'customer' : 'provider';

    await sendNotification({
      io: req.app.get('io'),
      userId: recipientId,
      title: 'Remote Consultation Completed & Invoiced',
      message: `Video session ended (${billedMinutes} min). Final consultation invoice: ₹${finalAmount}.`,
      type: 'status_update',
      bookingId: booking._id,
      eventName: 'status_update',
      bookingPayload: serializeForRole(populatedBooking, recipientRole),
      pushUrl: recipientRole === 'customer' ? '/customer/dashboard' : '/provider/dashboard',
    });

    return res.status(200).json({
      message: `Remote consultation completed (${billedMinutes} min • ₹${finalAmount}). Invoice ready!`,
      pointsEarned,
      booking: serializeForRole(populatedBooking, req.user.role),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to complete remote consultation',
    });
  }
};

/**
 * @desc    Customer raises a formal Dispute on an In Progress or Completed job (with AI summary)
 * @route   POST /api/bookings/dispute/:id
 * @access  Private (Customer)
 */
const disputeBooking = async (req, res) => {
  try {
    const reason = String(req.body?.reason || '').trim();
    const rawPhotos = Array.isArray(req.body?.evidencePhotos)
      ? req.body.evidencePhotos
      : [];
    const evidencePhotos = rawPhotos
      .filter((p) => typeof p === 'string' && p.trim().length > 0)
      .slice(0, 4);

    if (reason.length < 5) {
      return res.status(400).json({
        message: 'Please describe the issue clearly (minimum 5 characters).',
      });
    }

    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    if (booking.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the booking customer can raise a dispute' });
    }

    if (!['In Progress', 'Completed'].includes(booking.status)) {
      return res.status(400).json({
        message: `Disputes can only be filed for In Progress or Completed jobs (current status: ${booking.status})`,
      });
    }

    if (booking.dispute?.isDisputed && booking.dispute?.status === 'Open') {
      return res.status(400).json({
        message: 'An open dispute already exists for this booking.',
      });
    }

    const messages = await Message.find({ bookingId: booking._id })
      .populate('senderId', 'name role')
      .sort({ timestamp: 1 });

    booking.dispute = {
      isDisputed: true,
      status: 'Open',
      reason,
      evidencePhotos,
      raisedAt: new Date(),
      resolvedAt: null,
      resolutionNote: '',
      refundAmount: 0,
      aiSummary: {},
    };
    if (evidencePhotos.length > 0) {
      booking.jobPhotos = [...(booking.jobPhotos || []), ...evidencePhotos].slice(0, 6);
    }

    const aiSummary = await generateDisputeAiSummary({
      booking,
      messages,
      evidencePhotos,
    });
    booking.dispute.aiSummary = aiSummary;

    booking.statusHistory.push({
      status: 'Dispute Opened',
      note: `Customer raised a dispute: ${reason}`,
      changedBy: 'customer',
      timestamp: new Date(),
    });
    await booking.save();

    const populatedBooking = await Booking.findById(booking._id)
      .populate('customer', 'name email addressText location phone profileImage trustScore walletBalance')
      .populate(
        'provider',
        'name email addressText location phone profileImage isVerified isAvailable isIdentityVerified subscriptionTier averageRating totalReviews trustScore'
      );

    await sendNotification({
      io: req.app.get('io'),
      userId: booking.provider,
      title: 'Service Dispute Raised by Customer',
      message: `${req.user.name} disputed ${booking.serviceCategory} job: "${reason}". Admin AI Dispute Center is reviewing it.`,
      type: 'status_update',
      bookingId: booking._id,
      eventName: 'status_update',
      bookingPayload: serializeForRole(populatedBooking, 'provider'),
    });

    return res.status(200).json({
      message: 'Dispute submitted! AI has summarized the chat & photo evidence for the Admin Dispute Center.',
      booking: serializeForRole(populatedBooking, 'customer'),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to submit dispute',
    });
  }
};

/**
 * @desc    Optimize provider's daily visit sequence using Google Maps Distance Matrix / Nearest Neighbor
 * @route   GET /api/provider/optimize-route
 * @access  Private (Provider)
 */
const optimizeProviderRoute = async (req, res) => {
  try {
    const { date, lat, lng, allAccepted } = req.query;
    const originOverride =
      lat !== undefined && lng !== undefined && lat !== '' && lng !== ''
        ? [Number(lng), Number(lat)]
        : null;

    const result = await optimizeProviderRouteForUser({
      providerId: req.user._id,
      dateKey: date || null,
      originOverride,
      includeAllAccepted: allAccepted !== 'false',
      persistEtas: true,
    });

    return res.status(200).json(result);
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to optimize provider route',
    });
  }
};

module.exports = {
  ALLOWED_TIME_SLOTS,
  createBooking,
  quickBook,
  getMyBookings,
  getTransactionHistory,
  updateBookingStatus,
  releaseEscrow,
  markCashReceived,
  completeRemoteConsultation,
  disputeBooking,
  optimizeProviderRoute,
  getVerifiedProvidersByCategory,
  getNearbyProviders,
  getProviderProfile,
};
