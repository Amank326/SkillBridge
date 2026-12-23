const crypto = require('crypto');
const GroupDeal = require('../models/GroupDeal');
const Booking = require('../models/Booking');
const Service = require('../models/Service');
const User = require('../models/User');
const { ALLOWED_TIME_SLOTS } = require('../utils/smartSearch');
const { calculateDistanceKm } = require('../utils/pricing');
const { sendNotification } = require('../utils/notify');
const { awardCustomerPointsForBooking } = require('../utils/rewards');

/**
 * Dynamic Tiered Group Pricing:
 * - 1-2 houses: 0% discount (Original Price)
 * - 3-4 houses: 15% discount
 * - 5+ houses:  30% discount
 */
function calculateGroupPricing(basePrice, houseCount) {
  const numericBase = Math.max(1, Number(basePrice) || 499);
  const count = Math.max(1, Number(houseCount) || 1);

  let discountPercent = 0;
  if (count >= 5) {
    discountPercent = 30;
  } else if (count >= 3) {
    discountPercent = 15;
  }

  const pricePerHouse = Math.max(
    1,
    Math.round(numericBase * (1 - discountPercent / 100))
  );

  const neededFor15 = Math.max(0, 3 - count);
  const neededFor30 = Math.max(0, 5 - count);
  const countdownText =
    count >= 5
      ? 'Max 30% Community Discount Unlocked!'
      : count >= 3
      ? `${neededFor30} more neighbor${neededFor30 === 1 ? '' : 's'} needed to unlock 30% discount!`
      : `${neededFor30} more neighbor${neededFor30 === 1 ? '' : 's'} needed to unlock 30% discount! (${neededFor15} more for 15% off)`;

  return {
    basePrice: numericBase,
    houseCount: count,
    discountPercent,
    pricePerHouse,
    neededFor15,
    neededFor30,
    countdownText,
  };
}

function serializeGroupDeal(dealDoc) {
  const obj = dealDoc.toObject ? dealDoc.toObject() : { ...dealDoc };
  const pricing = calculateGroupPricing(obj.basePrice, obj.participants?.length || 1);
  return {
    ...obj,
    pricing,
    totalMegaValue: pricing.pricePerHouse * (obj.participants?.length || 1),
  };
}

/**
 * @desc    Customer starts a "Community Deal" (Group Booking within 500m colony radius)
 * @route   POST /api/group-deals
 * @access  Private (Customer)
 */
const createGroupDeal = async (req, res) => {
  try {
    const {
      providerId,
      serviceCategory,
      colonyName,
      houseAddress,
      problemDescription = 'Community Group Booking service',
      date,
      timeSlot,
      coordinates,
    } = req.body;

    const resolvedAddress = String(houseAddress || req.user.addressText || '').trim();
    const resolvedColony = String(colonyName || resolvedAddress || 'Local Colony').trim();

    if (!providerId || !serviceCategory || !date || !timeSlot || resolvedAddress.length < 5) {
      return res.status(400).json({
        message: 'providerId, serviceCategory, date, timeSlot, and houseAddress (min 5 chars) are required',
      });
    }

    const slotObj = ALLOWED_TIME_SLOTS.find((s) => s.label === timeSlot);
    if (!slotObj) {
      return res.status(400).json({ message: 'Please select a valid time slot' });
    }

    const datePart = String(date).trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
      return res.status(400).json({ message: 'Valid date (YYYY-MM-DD) is required' });
    }
    const [yr, mo, dy] = datePart.split('-').map(Number);
    const slotDateTime = new Date(yr, mo - 1, dy, slotObj.startHour, 0, 0, 0);
    if (Number.isNaN(slotDateTime.getTime()) || slotDateTime.getTime() < Date.now()) {
      return res.status(400).json({ message: 'Please choose a future date and time slot' });
    }

    const provider = await User.findOne({
      _id: providerId,
      role: 'provider',
      isVerified: true,
    });
    if (!provider) {
      return res.status(404).json({ message: 'Verified provider not found' });
    }

    const service =
      (await Service.findOne({ provider: provider._id, category: serviceCategory })) ||
      (await Service.findOne({ provider: provider._id }).sort({ price: 1 }));
    const basePrice = service ? service.price : 499;

    const coords =
      Array.isArray(coordinates) && coordinates.length >= 2
        ? coordinates.map(Number)
        : Array.isArray(req.user.location?.coordinates) && req.user.location.coordinates.length >= 2
        ? req.user.location.coordinates.map(Number)
        : [81.3414, 21.22636];

    const inviteCode = `SB-GRP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    // Create Leader's Booking first (1 house = 0% initial discount)
    const leaderBooking = await Booking.create({
      customer: req.user._id,
      provider: provider._id,
      serviceCategory,
      date: slotDateTime,
      bookingDateKey: datePart,
      timeSlot,
      address: resolvedAddress,
      problemDescription: `[Community Deal: ${resolvedColony}] ${problemDescription}`,
      customerCoordinates: coords,
      basePrice,
      totalPrice: basePrice,
      status: 'Pending',
      paymentMethod: 'Online',
      paymentStatus: 'Held_in_Escrow',
      isGroupDeal: true,
      statusHistory: [
        {
          status: 'Pending',
          note: `Started Community Deal (${inviteCode}) in ${resolvedColony}`,
          changedBy: 'customer',
          timestamp: new Date(),
        },
      ],
    });

    const deal = await GroupDeal.create({
      creator: req.user._id,
      provider: provider._id,
      serviceCategory,
      title: `${serviceCategory} Community Deal — ${resolvedColony}`,
      colonyName: resolvedColony,
      inviteCode,
      date: slotDateTime,
      bookingDateKey: datePart,
      timeSlot,
      location: {
        type: 'Point',
        coordinates: coords,
      },
      basePrice,
      discountPercent: 0,
      currentPricePerHouse: basePrice,
      status: 'Open',
      participants: [
        {
          customer: req.user._id,
          booking: leaderBooking._id,
          houseAddress: resolvedAddress,
          problemDescription,
          coordinates: coords,
          isLeader: true,
          joinedAt: new Date(),
        },
      ],
    });

    leaderBooking.groupDeal = deal._id;
    await leaderBooking.save();

    // Gamification: Community Leader starter reward (+15 SkillPoints)
    const leaderPointsEarned = 15;
    await User.findByIdAndUpdate(req.user._id, {
      $inc: { points: leaderPointsEarned, xp: leaderPointsEarned },
    });

    // Geo-spatial check: find potential neighbors within 500-meter radius
    const neighborsWithin500m = await User.find({
      _id: { $ne: req.user._id },
      role: 'customer',
      location: {
        $near: {
          $geometry: { type: 'Point', coordinates: coords },
          $maxDistance: 500,
        },
      },
    }).select('_id name');

    const io = req.app.get('io');
    await Promise.all([
      sendNotification({
        io,
        userId: provider._id,
        title: `New Mega Booking Started: ${serviceCategory}`,
        message: `${req.user.name} started a Community Deal in ${resolvedColony}. Nearby neighbors can join within 500m!`,
        type: 'new_booking',
        bookingId: leaderBooking._id,
      }),
      ...neighborsWithin500m.slice(0, 10).map((neighbor) =>
        sendNotification({
          io,
          userId: neighbor._id,
          title: `Happening in Your Colony: ${serviceCategory} Deal!`,
          message: `${req.user.name} started a Community Deal within 500m (${resolvedColony}). Join now to unlock up to 30% OFF!`,
          type: 'status_update',
          eventName: 'community_deal_nearby',
          bookingPayload: {
            dealId: deal._id,
            inviteCode,
            colonyName: resolvedColony,
            serviceCategory,
          },
          pushUrl: `/customer/dashboard?joinDeal=${inviteCode}`,
        })
      ),
    ]);

    const populatedDeal = await GroupDeal.findById(deal._id)
      .populate('creator', 'name profileImage trustScore')
      .populate('provider', 'name category isIdentityVerified badge trustScore averageRating')
      .populate('participants.customer', 'name profileImage');

    return res.status(201).json({
      message: `Community Deal started! You earned +${leaderPointsEarned} Community Leader SkillPoints. Share with neighbors within 500m!`,
      leaderPointsEarned,
      neighborsWithin500mCount: neighborsWithin500m.length,
      deal: serializeGroupDeal(populatedDeal),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to create Community Deal',
    });
  }
};

/**
 * @desc    Fetch active Community Deals within 500m colony radius (plus user's joined/created deals)
 * @route   GET /api/group-deals/nearby
 * @access  Private (Customer)
 */
const getNearbyGroupDeals = async (req, res) => {
  try {
    const lat = Number(req.query.lat ?? req.user.location?.coordinates?.[1] ?? 21.22636);
    const lng = Number(req.query.lng ?? req.user.location?.coordinates?.[0] ?? 81.3414);
    const radiusMeters = Math.max(100, Math.min(5000, Number(req.query.radiusMeters) || 500));

    const [geoDeals, myDeals] = await Promise.all([
      GroupDeal.find({
        status: { $in: ['Open', 'Accepted'] },
        location: {
          $near: {
            $geometry: { type: 'Point', coordinates: [lng, lat] },
            $maxDistance: radiusMeters,
          },
        },
      })
        .populate('creator', 'name profileImage trustScore')
        .populate('provider', 'name isIdentityVerified badge trustScore averageRating')
        .populate('participants.customer', 'name profileImage'),
      GroupDeal.find({
        status: { $in: ['Open', 'Accepted', 'In Progress', 'Completed'] },
        $or: [{ creator: req.user._id }, { 'participants.customer': req.user._id }],
      })
        .populate('creator', 'name profileImage trustScore')
        .populate('provider', 'name isIdentityVerified badge trustScore averageRating')
        .populate('participants.customer', 'name profileImage')
        .sort({ createdAt: -1 }),
    ]);

    const mergedMap = new Map();
    for (const d of [...geoDeals, ...myDeals]) {
      mergedMap.set(d._id.toString(), d);
    }

    const deals = [...mergedMap.values()].map((d) => {
      const serialized = serializeGroupDeal(d);
      const distKm = calculateDistanceKm([lng, lat], d.location?.coordinates);
      return {
        ...serialized,
        distanceMeters: distKm !== null ? Math.round(distKm * 1000) : 0,
        hasJoined: (d.participants || []).some(
          (p) => (p.customer?._id || p.customer)?.toString() === req.user._id.toString()
        ),
      };
    });

    return res.status(200).json({
      deals,
      radiusMeters,
      center: { lat, lng },
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to load neighborhood deals',
    });
  }
};

/**
 * @desc    Lookup a Community Deal by unique Invite Code
 * @route   GET /api/group-deals/code/:inviteCode
 * @access  Private (Customer)
 */
const getGroupDealByCode = async (req, res) => {
  try {
    const deal = await GroupDeal.findOne({
      inviteCode: String(req.params.inviteCode || '').trim().toUpperCase(),
    })
      .populate('creator', 'name profileImage trustScore')
      .populate('provider', 'name isIdentityVerified badge trustScore averageRating')
      .populate('participants.customer', 'name profileImage');

    if (!deal) {
      return res.status(404).json({ message: 'Community Deal invite code not found' });
    }

    return res.status(200).json({ deal: serializeGroupDeal(deal) });
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Failed to fetch deal' });
  }
};

/**
 * @desc    Join an active Community Deal (validates 500m radius, updates dynamic discount across group & rewards Community Leader)
 * @route   POST /api/group-deals/:id/join
 * @access  Private (Customer)
 */
const joinGroupDeal = async (req, res) => {
  try {
    const deal = await GroupDeal.findById(req.params.id);
    if (!deal) {
      return res.status(404).json({ message: 'Community Deal not found' });
    }

    if (!['Open', 'Accepted'].includes(deal.status)) {
      return res.status(400).json({
        message: `Cannot join a Community Deal that is already ${deal.status}`,
      });
    }

    const alreadyJoined = deal.participants.some(
      (p) => p.customer.toString() === req.user._id.toString()
    );
    if (alreadyJoined) {
      return res.status(400).json({ message: 'You have already joined this Community Deal!' });
    }

    const coords =
      Array.isArray(req.body?.coordinates) && req.body.coordinates.length >= 2
        ? req.body.coordinates.map(Number)
        : Array.isArray(req.user.location?.coordinates) && req.user.location.coordinates.length >= 2
        ? req.user.location.coordinates.map(Number)
        : deal.location.coordinates;

    const distKm = calculateDistanceKm(coords, deal.location.coordinates) ?? 0;
    const distanceMeters = Math.round(distKm * 1000);
    if (distanceMeters > 500) {
      return res.status(400).json({
        message: `Community Deals are limited to neighbors within a 500-meter radius (your location is ${distanceMeters}m away).`,
      });
    }

    const houseAddress = String(req.body?.houseAddress || req.user.addressText || deal.colonyName).trim();
    const problemDescription = String(
      req.body?.problemDescription || `Joined ${deal.serviceCategory} Community Deal`
    ).trim();

    const newHouseCount = deal.participants.length + 1;
    const updatedPricing = calculateGroupPricing(deal.basePrice, newHouseCount);

    const joinBooking = await Booking.create({
      customer: req.user._id,
      provider: deal.provider,
      serviceCategory: deal.serviceCategory,
      date: deal.date,
      bookingDateKey: deal.bookingDateKey,
      timeSlot: deal.timeSlot,
      address: houseAddress,
      problemDescription: `[Community Deal: ${deal.colonyName}] ${problemDescription}`,
      customerCoordinates: deal.location.coordinates, // Clustered colony dispatch hub
      basePrice: deal.basePrice,
      totalPrice: updatedPricing.pricePerHouse,
      status: deal.status === 'Accepted' ? 'Accepted' : 'Pending',
      startCode:
        deal.status === 'Accepted'
          ? String(Math.floor(1000 + Math.random() * 9000))
          : '',
      paymentMethod: 'Online',
      paymentStatus: 'Held_in_Escrow',
      groupDeal: deal._id,
      isGroupDeal: true,
      promoTag:
        updatedPricing.discountPercent > 0
          ? `Community ${updatedPricing.discountPercent}% OFF`
          : 'Community Deal',
      statusHistory: [
        {
          status: deal.status === 'Accepted' ? 'Accepted' : 'Pending',
          note: `Joined Community Deal (${deal.inviteCode}) at ₹${updatedPricing.pricePerHouse} (${updatedPricing.discountPercent}% discount)`,
          changedBy: 'customer',
          timestamp: new Date(),
        },
      ],
    });

    deal.participants.push({
      customer: req.user._id,
      booking: joinBooking._id,
      houseAddress,
      problemDescription,
      coordinates: coords,
      isLeader: false,
      joinedAt: new Date(),
    });
    deal.discountPercent = updatedPricing.discountPercent;
    deal.currentPricePerHouse = updatedPricing.pricePerHouse;

    let leaderBonusAwardedNow = false;
    if (newHouseCount >= 3 && !deal.leaderBonusAwarded) {
      deal.leaderBonusAwarded = true;
      leaderBonusAwardedNow = true;
    }
    await deal.save();

    // Retroactively adjust all existing participants' Booking totalPrice to match new group discount
    await Booking.updateMany(
      { groupDeal: deal._id },
      {
        $set: {
          totalPrice: updatedPricing.pricePerHouse,
          promoTag:
            updatedPricing.discountPercent > 0
              ? `Community ${updatedPricing.discountPercent}% OFF`
              : 'Community Deal',
        },
      }
    );

    // Gamification rewards: +5 SkillPoints to joining neighbor + +25 bonus to Community Leader when unlocking 3+ houses!
    await User.findByIdAndUpdate(req.user._id, {
      $inc: { points: 5, xp: 5 },
    });

    const io = req.app.get('io');
    if (leaderBonusAwardedNow) {
      await User.findByIdAndUpdate(deal.creator, {
        $inc: { points: 25, xp: 25 },
      });
      await sendNotification({
        io,
        userId: deal.creator,
        title: '+25 Community Leader SkillPoints!',
        message: `Your colony deal "${deal.colonyName}" reached ${newHouseCount} houses & unlocked ${updatedPricing.discountPercent}% OFF!`,
        type: 'status_update',
        eventName: 'points_earned',
        bookingPayload: { pointsEarned: 25 },
      });
    }

    const populatedDeal = await GroupDeal.findById(deal._id)
      .populate('creator', 'name profileImage trustScore')
      .populate('provider', 'name isIdentityVerified badge trustScore averageRating')
      .populate('participants.customer', 'name profileImage');

    return res.status(200).json({
      message:
        updatedPricing.discountPercent > 0
          ? `Joined Community Deal! Price dropped to ₹${updatedPricing.pricePerHouse} (${updatedPricing.discountPercent}% OFF)!`
          : `Joined Community Deal! (${updatedPricing.countdownText})`,
      deal: serializeGroupDeal(populatedDeal),
      booking: joinBooking,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to join Community Deal',
    });
  }
};

/**
 * @desc    Provider view of "Mega Bookings" (1 colony location with N customer sub-tasks)
 * @route   GET /api/group-deals/provider/mega-bookings
 * @access  Private (Provider)
 */
const getProviderMegaBookings = async (req, res) => {
  try {
    const deals = await GroupDeal.find({ provider: req.user._id })
      .populate('creator', 'name phone trustScore')
      .populate('participants.customer', 'name phone')
      .sort({ createdAt: -1 });

    return res.status(200).json({
      megaBookings: deals.map(serializeGroupDeal),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to load Mega Bookings',
    });
  }
};

/**
 * @desc    Provider bulk-updates a Mega Booking status (Accept / In Progress / Completed across all houses)
 * @route   PUT /api/group-deals/provider/:id/status
 * @access  Private (Provider)
 */
const updateMegaBookingStatus = async (req, res) => {
  try {
    const { status } = req.body;
    if (!['Accepted', 'In Progress', 'Completed', 'Cancelled'].includes(status)) {
      return res.status(400).json({ message: 'Invalid Mega Booking status' });
    }

    const deal = await GroupDeal.findOne({
      _id: req.params.id,
      provider: req.user._id,
    });
    if (!deal) {
      return res.status(404).json({ message: 'Mega Booking not found' });
    }

    deal.status = status;
    await deal.save();

    const childBookings = await Booking.find({ groupDeal: deal._id });
    const io = req.app.get('io');

    for (const b of childBookings) {
      if (status === 'Accepted' && b.status === 'Pending') {
        b.status = 'Accepted';
        b.startCode = b.startCode || String(Math.floor(1000 + Math.random() * 9000));
      } else if (status === 'In Progress') {
        b.status = 'In Progress';
        b.startedAt = b.startedAt || new Date();
      } else if (status === 'Completed') {
        b.status = 'Completed';
        b.completedAt = b.completedAt || new Date();
        b.isPaid = true;
        b.paymentStatus = 'Released';
      } else if (status === 'Cancelled') {
        b.status = 'Cancelled';
        b.paymentStatus = 'Refunded';
      }
      b.statusHistory.push({
        status,
        note: `Bulk Mega Booking updated to ${status} by provider`,
        changedBy: 'provider',
        timestamp: new Date(),
      });
      await b.save();

      if (status === 'Completed') {
        await awardCustomerPointsForBooking(b, io);
      }

      await sendNotification({
        io,
        userId: b.customer,
        title: `Mega Booking ${status}: ${deal.colonyName}`,
        message: `Your colony's ${deal.serviceCategory} Mega Booking (${deal.participants.length} houses) is now ${status}.`,
        type: 'status_update',
        bookingId: b._id,
      });
    }

    const populatedDeal = await GroupDeal.findById(deal._id)
      .populate('creator', 'name phone trustScore')
      .populate('participants.customer', 'name phone');

    return res.status(200).json({
      message: `Mega Booking (${deal.participants.length} houses) updated to ${status}!`,
      megaBooking: serializeGroupDeal(populatedDeal),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to update Mega Booking status',
    });
  }
};

module.exports = {
  calculateGroupPricing,
  createGroupDeal,
  getNearbyGroupDeals,
  getGroupDealByCode,
  joinGroupDeal,
  getProviderMegaBookings,
  updateMegaBookingStatus,
};
