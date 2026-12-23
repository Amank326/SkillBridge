const crypto = require('crypto');
const SmartDevice = require('../models/SmartDevice');
const User = require('../models/User');
const Service = require('../models/Service');
const Booking = require('../models/Booking');
const { getPlatformSettings } = require('../models/PlatformSetting');
const { ALLOWED_TIME_SLOTS, resolveSmartSearch } = require('../utils/smartSearch');
const { sendNotification } = require('../utils/notify');

const APPLIANCE_CATEGORY_MAP = {
  'Smart Washing Machine': 'Appliance Repair',
  'Smart AC': 'AC Repair',
  'Smart RO Purifier': 'RO Water Purifier',
  'Smart Fridge': 'Appliance Repair',
  'Smart Panel': 'Electrician',
};

const hashAccessToken = (rawToken) =>
  crypto.createHash('sha256').update(String(rawToken)).digest('hex');

const buildBaselineTelemetry = (healthScore = 94, usageHoursPerDay = 3.5) => {
  const days = ['Day -5', 'Day -4', 'Day -3', 'Day -2', 'Day -1', 'Now'];
  return days.map((label, idx) => {
    const progress = idx / (days.length - 1);
    const h = Math.max(
      15,
      Math.min(100, Math.round(98 - (98 - healthScore) * progress))
    );
    const u = Number(
      Math.max(0.5, Math.min(24, usageHoursPerDay * (0.7 + 0.3 * progress))).toFixed(1)
    );
    return {
      label,
      usageHours: u,
      healthScore: h,
      faultCode: '',
      timestamp: new Date(Date.now() - (days.length - 1 - idx) * 86400000),
    };
  });
};

const findVerifiedExpertsForCategory = async (category, limit = 3) => {
  const settings = await getPlatformSettings();
  const providerQuery = {
    role: 'provider',
    isVerified: true,
    isAvailable: true,
  };
  if (settings.requireKycForServices) {
    providerQuery.kycStatus = 'Verified';
  }

  const availableProviders = await User.find(providerQuery)
    .select('name email averageRating trustScore xp badge isVerified location addressText')
    .sort({ averageRating: -1, trustScore: -1 })
    .lean();

  if (!availableProviders.length) return [];

  const providerIds = availableProviders.map((p) => p._id);
  const services = await Service.find({ provider: { $in: providerIds } }).lean();

  const resolved = resolveSmartSearch(category);
  const resolvedCat = resolved?.matchedCategory || category;
  const normalizedTarget = String(resolvedCat).toLowerCase();

  const serviceByProvider = new Map();
  for (const svc of services) {
    const key = svc.provider.toString();
    const existing = serviceByProvider.get(key);
    const isExactMatch = String(svc.category || '').toLowerCase() === normalizedTarget;
    if (!existing || (isExactMatch && !existing.isExactMatch)) {
      serviceByProvider.set(key, { ...svc, isExactMatch });
    }
  }

  const ranked = availableProviders
    .map((p) => {
      const svc = serviceByProvider.get(p._id.toString());
      return {
        provider: p,
        service: svc || null,
        exactMatch: Boolean(svc?.isExactMatch),
      };
    })
    .sort((a, b) => {
      if (a.exactMatch !== b.exactMatch) return a.exactMatch ? -1 : 1;
      return (b.provider.averageRating || 0) - (a.provider.averageRating || 0);
    });

  return ranked.slice(0, limit);
};

const getNextBookingSlot = async (providerId) => {
  const candidateDates = [0, 1, 2].map((offset) => {
    const d = new Date(Date.now() + offset * 86400000);
    return {
      date: d,
      bookingDateKey: d.toISOString().split('T')[0],
    };
  });

  for (const day of candidateDates) {
    for (const slot of ALLOWED_TIME_SLOTS) {
      const conflict = await Booking.findOne({
        provider: providerId,
        bookingDateKey: day.bookingDateKey,
        timeSlot: slot.label,
        status: { $in: ['Pending', 'Accepted', 'In Progress'] },
      }).lean();
      if (!conflict) {
        return {
          date: day.date,
          bookingDateKey: day.bookingDateKey,
          timeSlot: slot.label,
        };
      }
    }
  }

  const fallbackDate = new Date(Date.now() + 3 * 86400000);
  return {
    date: fallbackDate,
    bookingDateKey: fallbackDate.toISOString().split('T')[0],
    timeSlot: ALLOWED_TIME_SLOTS[0].label,
  };
};

const triggerZeroClickBooking = async ({ io, device, owner, faultCode, faultMessage }) => {
  if (!device.autoBookingEnabled) {
    return { autoBooking: null, recommendedExperts: [] };
  }

  const experts = await findVerifiedExpertsForCategory(device.serviceCategory, 3);
  if (!experts.length) {
    return { autoBooking: null, recommendedExperts: [] };
  }

  const primary = experts[0];
  const slot = await getNextBookingSlot(primary.provider._id);
  const basePrice = Number(primary.service?.price || 499);
  const customerCoords =
    Array.isArray(owner?.location?.coordinates) && owner.location.coordinates.length === 2
      ? owner.location.coordinates
      : [81.3414, 21.22636];

  const descriptionText = `[IoT Zero-Click Alert] ${device.applianceType} (${device.name}, ID: ${device.deviceId}) reported ${faultCode || 'CRIT-01'}: ${faultMessage || 'Critical fault detected'}.`;

  const autoBooking = await Booking.create({
    customer: owner._id,
    provider: primary.provider._id,
    serviceCategory: primary.service?.category || device.serviceCategory,
    serviceType: 'Physical',
    billingMode: 'Fixed',
    status: 'Pending',
    paymentMethod: 'Cash',
    isPaid: false,
    paymentStatus: 'Cash_Pending',
    date: slot.date,
    bookingDateKey: slot.bookingDateKey,
    timeSlot: slot.timeSlot,
    address: owner.addressText || 'Smart Home Registered Address (Auto-Detected)',
    problemDescription: descriptionText.slice(0, 500),
    customerCoordinates: customerCoords,
    basePrice,
    surgeMultiplier: 1,
    totalPrice: basePrice,
    isIoTTriggered: true,
    iotDeviceId: device.deviceId,
    statusHistory: [
      {
        status: 'Pending',
        note: `Zero-click IoT booking auto-created from ${device.deviceId} (${faultCode || 'CRIT-01'})`,
        changedBy: 'system',
      },
    ],
  });

  device.lastBookingTriggeredAt = new Date();
  device.lastAutoBookingId = autoBooking._id;
  await device.save();

  const populatedBooking = await Booking.findById(autoBooking._id)
    .populate('customer', 'name email addressText location')
    .populate('provider', 'name email averageRating isVerified')
    .lean();

  const expertCount = experts.length;
  const userMessage = `Your ${device.applianceType} detected a ${faultMessage || 'motor/critical fault'} (${faultCode || 'CRIT-01'}). I've found ${expertCount} expert${expertCount > 1 ? 's' : ''} for you. Click to confirm booking!`;

  await sendNotification({
    io,
    userId: owner._id,
    title: `IoT Critical Alert: ${device.name}`,
    message: userMessage,
    type: 'booking',
    bookingId: autoBooking._id,
    eventName: 'iot_critical_alert',
    bookingPayload: {
      ...populatedBooking,
      deviceId: device.deviceId,
      faultCode,
      recommendedExperts: experts.map((e) => ({
        id: e.provider._id,
        name: e.provider.name,
        category: e.service?.category || device.serviceCategory,
        price: e.service?.price || basePrice,
        rating: e.provider.averageRating || 0,
      })),
    },
    pushUrl: '/customer/dashboard',
  });

  await sendNotification({
    io,
    userId: primary.provider._id,
    title: 'Zero-Click IoT Booking Request',
    message: `Auto-dispatched ${device.serviceCategory} job from ${device.applianceType} (${faultCode || 'CRIT-01'})`,
    type: 'booking',
    bookingId: autoBooking._id,
    eventName: 'new_booking',
    bookingPayload: populatedBooking,
    pushUrl: '/provider/dashboard',
  });

  return {
    autoBooking: populatedBooking,
    recommendedExperts: experts.map((e) => ({
      id: e.provider._id,
      name: e.provider.name,
      category: e.service?.category || device.serviceCategory,
      price: e.service?.price || basePrice,
      rating: e.provider.averageRating || 0,
    })),
  };
};

const applyTelemetryUpdate = async ({
  io,
  device,
  usageHours,
  healthScore,
  faultCode = '',
  faultMessage = '',
  severity = 'Normal',
  label,
}) => {
  const numericUsage =
    usageHours !== undefined && usageHours !== null
      ? Math.max(0, Math.min(24, Number(usageHours)))
      : device.usageHoursPerDay;
  const numericHealth =
    healthScore !== undefined && healthScore !== null
      ? Math.max(0, Math.min(100, Number(healthScore)))
      : device.healthScore;

  const isCritical =
    severity === 'Critical' ||
    /^(E|F|CRIT)/i.test(String(faultCode || '').trim()) ||
    numericHealth < 40;
  const isWarning = !isCritical && (severity === 'Warning' || numericHealth < 75);

  device.usageHoursPerDay = Number(numericUsage.toFixed(1));
  device.healthScore = Math.round(numericHealth);
  device.lastFaultCode = isCritical || isWarning ? String(faultCode || 'WARN-01') : '';
  device.lastFaultMessage = isCritical || isWarning ? String(faultMessage || '') : '';
  device.status = isCritical ? 'Faulty' : isWarning ? 'Needs Cleaning' : 'Good';

  const pointLabel =
    label ||
    new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

  device.telemetryHistory.push({
    label: pointLabel,
    usageHours: device.usageHoursPerDay,
    healthScore: device.healthScore,
    faultCode: device.lastFaultCode,
    timestamp: new Date(),
  });
  if (device.telemetryHistory.length > 14) {
    device.telemetryHistory = device.telemetryHistory.slice(-14);
  }

  await device.save();

  let bookingResult = { autoBooking: null, recommendedExperts: [] };
  if (isCritical) {
    const owner = await User.findById(device.owner);
    if (owner) {
      bookingResult = await triggerZeroClickBooking({
        io,
        device,
        owner,
        faultCode: device.lastFaultCode || 'E-404',
        faultMessage: device.lastFaultMessage || 'Motor / compressor critical anomaly detected',
      });
    }
  }

  return {
    device,
    isCritical,
    autoBooking: bookingResult.autoBooking,
    recommendedExperts: bookingResult.recommendedExperts,
  };
};

// POST /api/iot/oauth/authorize
// OAuth 2.0-style authorization consent & token issuance for smart appliances
const authorizeDevice = async (req, res) => {
  try {
    const {
      deviceId,
      name,
      applianceType = 'Smart Washing Machine',
      manufacturer = 'LG ThinQ',
      serviceCategory,
      autoBookingEnabled = true,
    } = req.body;

    if (!deviceId || !name) {
      return res.status(400).json({ message: 'Device ID and Device Name are required.' });
    }

    const normalizedDeviceId = String(deviceId).trim().toUpperCase();
    const resolvedCategory =
      (serviceCategory && serviceCategory.trim()) ||
      APPLIANCE_CATEGORY_MAP[applianceType] ||
      'Appliance Repair';

    const rawAccessToken = `sb_iot_${crypto.randomBytes(24).toString('hex')}`;
    const oauthClientId = `sb_oauth_${crypto.randomBytes(6).toString('hex')}`;
    const oauthAccessTokenHash = hashAccessToken(rawAccessToken);

    const existing = await SmartDevice.findOne({ deviceId: normalizedDeviceId });
    if (existing) {
      if (existing.owner.toString() !== req.user._id.toString() && !existing.isRevoked) {
        return res
          .status(409)
          .json({ message: 'This Device ID is already linked to another SkillBridge account.' });
      }
      existing.owner = req.user._id;
      existing.name = name.trim();
      existing.applianceType = applianceType;
      existing.serviceCategory = resolvedCategory;
      existing.manufacturer = manufacturer.trim() || 'LG ThinQ';
      existing.oauthClientId = oauthClientId;
      existing.oauthAccessTokenHash = oauthAccessTokenHash;
      existing.oauthAuthorizedAt = new Date();
      existing.isRevoked = false;
      existing.status = 'Good';
      existing.healthScore = 94;
      existing.usageHoursPerDay = 3.5;
      existing.lastFaultCode = '';
      existing.lastFaultMessage = '';
      existing.autoBookingEnabled = Boolean(autoBookingEnabled);
      if (!existing.telemetryHistory.length) {
        existing.telemetryHistory = buildBaselineTelemetry(94, 3.5);
      }
      await existing.save();

      const sanitized = await SmartDevice.findById(existing._id).populate(
        'lastAutoBookingId',
        'status serviceCategory totalPrice timeSlot bookingDateKey'
      );

      return res.status(200).json({
        message: 'Smart device OAuth 2.0 authorization refreshed.',
        device: sanitized,
        oauth: {
          tokenType: 'Bearer',
          accessToken: rawAccessToken,
          clientId: oauthClientId,
          scope: existing.oauthScope,
        },
      });
    }

    const device = await SmartDevice.create({
      owner: req.user._id,
      deviceId: normalizedDeviceId,
      name: name.trim(),
      applianceType,
      serviceCategory: resolvedCategory,
      manufacturer: manufacturer.trim() || 'LG ThinQ',
      status: 'Good',
      healthScore: 94,
      usageHoursPerDay: 3.5,
      oauthClientId,
      oauthAccessTokenHash,
      autoBookingEnabled: Boolean(autoBookingEnabled),
      telemetryHistory: buildBaselineTelemetry(94, 3.5),
    });

    const sanitized = await SmartDevice.findById(device._id).lean();

    res.status(201).json({
      message: 'Smart device authorized via OAuth 2.0 and linked to SkillBridge.',
      device: sanitized,
      oauth: {
        tokenType: 'Bearer',
        accessToken: rawAccessToken,
        clientId: oauthClientId,
        scope: device.oauthScope,
      },
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to authorize smart device', error: err.message });
  }
};

// GET /api/iot/devices
const getMyDevices = async (req, res) => {
  try {
    const devices = await SmartDevice.find({
      owner: req.user._id,
      isRevoked: false,
    })
      .populate({
        path: 'lastAutoBookingId',
        select: 'status serviceCategory totalPrice timeSlot bookingDateKey isIoTTriggered provider',
        populate: { path: 'provider', select: 'name averageRating isVerified' },
      })
      .sort({ createdAt: -1 })
      .lean();

    res.json({ devices });
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch smart devices', error: err.message });
  }
};

// DELETE /api/iot/devices/:id/revoke
const revokeDevice = async (req, res) => {
  try {
    const device = await SmartDevice.findOne({
      _id: req.params.id,
      owner: req.user._id,
    });
    if (!device) {
      return res.status(404).json({ message: 'Smart device not found' });
    }

    device.isRevoked = true;
    device.status = 'Offline';
    await device.save();

    res.json({ message: 'Device OAuth 2.0 token revoked and unlinked.', deviceId: device.deviceId });
  } catch (err) {
    res.status(500).json({ message: 'Failed to revoke smart device', error: err.message });
  }
};

// POST /api/iot/webhook/telemetry
// MQTT / Webhook endpoint secured by OAuth 2.0 Bearer device token
const processIoTWebhook = async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const bearerToken = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : String(req.headers['x-device-token'] || '').trim();

    if (!bearerToken) {
      return res.status(401).json({ message: 'Missing OAuth 2.0 Bearer device token.' });
    }

    const { deviceId, usageHours, healthScore, faultCode, faultMessage, severity, label } =
      req.body;

    if (!deviceId) {
      return res.status(400).json({ message: 'deviceId is required in IoT payload.' });
    }

    const device = await SmartDevice.findOne({
      deviceId: String(deviceId).trim().toUpperCase(),
    }).select('+oauthAccessTokenHash');

    if (!device || device.isRevoked) {
      return res.status(401).json({ message: 'Device not registered or OAuth access revoked.' });
    }

    if (hashAccessToken(bearerToken) !== device.oauthAccessTokenHash) {
      return res.status(401).json({ message: 'Invalid OAuth 2.0 device Bearer token.' });
    }

    const io = req.app.get('io');
    const result = await applyTelemetryUpdate({
      io,
      device,
      usageHours,
      healthScore,
      faultCode,
      faultMessage,
      severity,
      label,
    });

    res.json({
      message: result.isCritical
        ? 'Critical fault telemetry ingested and zero-click booking triggered.'
        : 'Telemetry ingested successfully.',
      device: result.device,
      zeroClickTriggered: Boolean(result.autoBooking),
      autoBooking: result.autoBooking,
      recommendedExperts: result.recommendedExperts,
    });
  } catch (err) {
    res.status(500).json({ message: 'IoT telemetry processing failed', error: err.message });
  }
};

// POST /api/iot/simulate
// Virtual Device simulator for authenticated owner inside "My Smart Home" UI
const simulateDeviceEvent = async (req, res) => {
  try {
    const {
      deviceId,
      mode = 'critical',
      faultCode,
      faultMessage,
      usageHours,
      healthScore,
    } = req.body;

    if (!deviceId) {
      return res.status(400).json({ message: 'deviceId is required.' });
    }

    const device = await SmartDevice.findOne({
      deviceId: String(deviceId).trim().toUpperCase(),
      owner: req.user._id,
      isRevoked: false,
    });

    if (!device) {
      return res.status(404).json({ message: 'Active linked device not found.' });
    }

    let nextUsage = usageHours;
    let nextHealth = healthScore;
    let nextSeverity = 'Normal';
    let nextFaultCode = faultCode || '';
    let nextFaultMessage = faultMessage || '';

    if (mode === 'critical') {
      nextSeverity = 'Critical';
      nextUsage = nextUsage ?? Number(Math.min(18, (device.usageHoursPerDay || 4) + 5.2).toFixed(1));
      nextHealth = nextHealth ?? 24;
      nextFaultCode = nextFaultCode || 'E-MTR-09';
      nextFaultMessage =
        nextFaultMessage || 'motor stall & bearing overheat detected during spin cycle';
    } else if (mode === 'warning') {
      nextSeverity = 'Warning';
      nextUsage = nextUsage ?? Number(Math.min(14, (device.usageHoursPerDay || 3.5) + 2.5).toFixed(1));
      nextHealth = nextHealth ?? 62;
      nextFaultCode = nextFaultCode || 'WARN-FLT';
      nextFaultMessage = nextFaultMessage || 'Filter clogging above 65% threshold — cleaning advised';
    } else {
      nextSeverity = 'Normal';
      nextUsage = nextUsage ?? 3.2;
      nextHealth = nextHealth ?? 95;
      nextFaultCode = '';
      nextFaultMessage = '';
    }

    const io = req.app.get('io');
    const result = await applyTelemetryUpdate({
      io,
      device,
      usageHours: nextUsage,
      healthScore: nextHealth,
      faultCode: nextFaultCode,
      faultMessage: nextFaultMessage,
      severity: nextSeverity,
    });

    const populatedDevice = await SmartDevice.findById(device._id)
      .populate({
        path: 'lastAutoBookingId',
        select: 'status serviceCategory totalPrice timeSlot bookingDateKey isIoTTriggered provider',
        populate: { path: 'provider', select: 'name averageRating isVerified' },
      })
      .lean();

    res.json({
      message: result.isCritical
        ? 'Critical fault simulated! Zero-click booking created.'
        : 'Telemetry point recorded.',
      device: populatedDevice,
      zeroClickTriggered: Boolean(result.autoBooking),
      autoBooking: result.autoBooking,
      recommendedExperts: result.recommendedExperts,
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to simulate IoT event', error: err.message });
  }
};

module.exports = {
  authorizeDevice,
  getMyDevices,
  revokeDevice,
  processIoTWebhook,
  simulateDeviceEvent,
};
