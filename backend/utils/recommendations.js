const Booking = require('../models/Booking');
const Service = require('../models/Service');
const User = require('../models/User');
const { getPlatformSettings } = require('../models/PlatformSetting');
const { getAreaTrending24h } = require('./redisClient');
const { sendNotification } = require('./notify');

/**
 * Association Rules Engine:
 * Maps primary booked categories to high-affinity cross-sell categories.
 */
const ASSOCIATION_RULES = {
  Plumber: [
    { category: 'Waterproofing', confidence: 0.88, reason: 'Prevents hidden dampness & seepage after pipe repairs' },
    { category: 'Deep Cleaning', confidence: 0.81, reason: 'Sanitizes bathroom/kitchen work zones post plumbing' },
    { category: 'House Cleaning', confidence: 0.74, reason: 'Keeps repaired sink & utility tiles spotless' },
  ],
  Plumbing: [
    { category: 'Waterproofing', confidence: 0.88, reason: 'Prevents hidden dampness & seepage after pipe repairs' },
    { category: 'Deep Cleaning', confidence: 0.81, reason: 'Sanitizes bathroom/kitchen work zones post plumbing' },
  ],
  Electrician: [
    { category: 'Appliance Repair', confidence: 0.86, reason: 'Voltage surge check often spots AC/geyser wear' },
    { category: 'Home Automation', confidence: 0.79, reason: 'Smart relays & Wi-Fi switches pair with rewiring' },
    { category: 'AC Repair', confidence: 0.72, reason: 'Ensures dedicated MCB load capacity stays safe' },
  ],
  Tutor: [
    { category: 'Books/Stationary Delivery', confidence: 0.84, reason: 'Study guides & practice sheets matched to sessions' },
    { category: 'Skill Workshops', confidence: 0.77, reason: 'Hands-on weekend coding & exam bootcamps' },
  ],
  'Home Tutor': [
    { category: 'Books/Stationary Delivery', confidence: 0.84, reason: 'Study guides & practice sheets matched to sessions' },
    { category: 'Skill Workshops', confidence: 0.77, reason: 'Hands-on weekend coding & exam bootcamps' },
  ],
  'AC Repair': [
    { category: 'Deep Cleaning', confidence: 0.83, reason: 'Jet-coil wash & duct hygiene remove allergen buildup' },
    { category: 'Electrician', confidence: 0.76, reason: 'Checks stabiliser & heavy-duty power socket health' },
  ],
  Carpenter: [
    { category: 'Painter', confidence: 0.82, reason: 'Polish, varnish & wall touch-up after woodwork' },
    { category: 'House Cleaning', confidence: 0.75, reason: 'Sawdust cleanup & fixture buffing' },
  ],
  'House Cleaning': [
    { category: 'Plumber', confidence: 0.79, reason: 'Trap descaling & clog prevention during deep clean' },
    { category: 'Pest Control', confidence: 0.76, reason: 'Kitchen & drain sealing after deep sanitization' },
  ],
  'Deep Cleaning': [
    { category: 'Plumber', confidence: 0.8, reason: 'Bathroom grout & drain valve checkup' },
    { category: 'Electrician', confidence: 0.71, reason: 'Chimney & exhaust fan motor tune-up' },
  ],
  Painter: [
    { category: 'Waterproofing', confidence: 0.89, reason: 'Seals damp walls before fresh exterior/interior coats' },
    { category: 'Deep Cleaning', confidence: 0.78, reason: 'Post-paint floor & window frame detailing' },
  ],
  'Appliance Repair': [
    { category: 'Electrician', confidence: 0.85, reason: 'Earthing & spike-guard protection for repaired appliances' },
    { category: 'RO Water Purifier', confidence: 0.72, reason: 'Seasonal membrane & filter check' },
  ],
};

/**
 * Contextual "Frequently Booked Together" Quick Add-on Services.
 */
const QUICK_ADDONS_CATALOG = {
  Electrician: [
    { id: 'addon_fan_cleaning', title: '15-min Fan Cleaning', price: 99, durationMinutes: 15, targetCategory: 'Deep Cleaning' },
    { id: 'addon_switch_audit', title: 'Switchboard Safety & Earthing Check', price: 79, durationMinutes: 15, targetCategory: 'Home Automation' },
  ],
  'AC Repair': [
    { id: 'addon_fan_cleaning', title: '15-min Fan Cleaning', price: 99, durationMinutes: 15, targetCategory: 'Deep Cleaning' },
    { id: 'addon_filter_sanitize', title: 'Antibacterial Coil & Filter Spray', price: 149, durationMinutes: 20, targetCategory: 'Deep Cleaning' },
  ],
  Plumber: [
    { id: 'addon_tap_washer', title: 'Tap Washer & Aerator Descale', price: 99, durationMinutes: 15, targetCategory: 'Waterproofing' },
    { id: 'addon_grout_seal', title: '15-min Sink Joint Waterproof Seal', price: 149, durationMinutes: 15, targetCategory: 'Waterproofing' },
  ],
  'House Cleaning': [
    { id: 'addon_fan_cleaning', title: '15-min Fan Cleaning', price: 99, durationMinutes: 15, targetCategory: 'Electrician' },
    { id: 'addon_chimney_degrease', title: 'Express Hob & Sink Degreasing', price: 129, durationMinutes: 20, targetCategory: 'Deep Cleaning' },
  ],
  'Home Tutor': [
    { id: 'addon_notes_pack', title: 'Curated Practice Workbook & Notes Pack', price: 99, durationMinutes: 10, targetCategory: 'Books/Stationary Delivery' },
    { id: 'addon_skill_workshop', title: '20-min Live Study Skill Mini-Workshop', price: 149, durationMinutes: 20, targetCategory: 'Skill Workshops' },
  ],
  Default: [
    { id: 'addon_fan_cleaning', title: '15-min Fan Cleaning', price: 99, durationMinutes: 15, targetCategory: 'Deep Cleaning' },
    { id: 'addon_express_sanitize', title: '15-min Work Area Express Cleanup', price: 79, durationMinutes: 15, targetCategory: 'House Cleaning' },
  ],
};

const getQuickAddOnsForCategory = (category = '') => {
  const key = Object.keys(QUICK_ADDONS_CATALOG).find(
    (k) => k.toLowerCase() === String(category).trim().toLowerCase()
  );
  return QUICK_ADDONS_CATALOG[key || 'Default'];
};

const validateSelectedAddOns = (category, requestedAddOnIds = []) => {
  if (!Array.isArray(requestedAddOnIds) || requestedAddOnIds.length === 0) {
    return { addOns: [], addOnsTotalInr: 0 };
  }
  const available = [
    ...getQuickAddOnsForCategory(category),
    ...QUICK_ADDONS_CATALOG.Default,
  ];
  const byId = new Map(available.map((item) => [item.id, item]));

  const normalizedIds = requestedAddOnIds
    .map((entry) => (typeof entry === 'string' ? entry : entry?.id))
    .filter(Boolean);

  const uniqueIds = Array.from(new Set(normalizedIds));
  const selected = [];
  for (const id of uniqueIds) {
    const match = byId.get(id);
    if (match) {
      selected.push({
        id: match.id,
        title: match.title,
        price: match.price,
        durationMinutes: match.durationMinutes,
        targetCategory: match.targetCategory,
      });
    }
  }
  const addOnsTotalInr = selected.reduce((sum, item) => sum + item.price, 0);
  return { addOns: selected, addOnsTotalInr };
};

const resolveRulesForCategory = (category) => {
  const normalized = String(category || '').trim().toLowerCase();
  const key = Object.keys(ASSOCIATION_RULES).find((k) => k.toLowerCase() === normalized);
  return (
    ASSOCIATION_RULES[key] || [
      { category: 'Deep Cleaning', confidence: 0.78, reason: 'Popular home maintenance bundle near you' },
      { category: 'Electrician', confidence: 0.74, reason: 'Routine electrical load & socket safety check' },
    ]
  );
};

/**
 * Build personalized "Smart Suggestions" + 24h Redis Area Trending feed for CustomerDashboard.
 */
const getSmartSuggestionsForUser = async ({ user, pincode = '', address = '' }) => {
  const [recentBookings, trending24h, settings] = await Promise.all([
    Booking.find({ customer: user._id })
      .sort({ createdAt: -1 })
      .limit(15)
      .select('serviceCategory status address createdAt')
      .lean(),
    getAreaTrending24h({
      address: address || user.addressText || '',
      pincode,
      limit: 4,
    }),
    getPlatformSettings(),
  ]);

  // Compute user affinity frequencies
  const affinityCounts = new Map();
  for (const b of recentBookings) {
    if (!b.serviceCategory) continue;
    affinityCounts.set(b.serviceCategory, (affinityCounts.get(b.serviceCategory) || 0) + 1);
  }

  const basedOnCategory = recentBookings[0]?.serviceCategory || 'Electrician';
  const rules = resolveRulesForCategory(basedOnCategory);

  const providerQuery = {
    role: 'provider',
    isVerified: true,
    isAvailable: { $ne: false },
  };
  if (settings.requireKycForServices) {
    providerQuery.$or = [{ kycStatus: 'Verified' }, { isIdentityVerified: true }];
  }

  const [verifiedProviders, allServices] = await Promise.all([
    User.find(providerQuery)
      .select('name averageRating totalReviews addressText isIdentityVerified subscriptionTier')
      .sort({ averageRating: -1 })
      .lean(),
    Service.find({}).lean(),
  ]);

  const serviceByCat = new Map();
  for (const svc of allServices) {
    const prov = verifiedProviders.find((p) => p._id.toString() === svc.provider.toString());
    if (!prov) continue;
    const catKey = String(svc.category || '').toLowerCase();
    const current = serviceByCat.get(catKey);
    if (!current || (prov.averageRating || 0) > (current.provider.averageRating || 0)) {
      serviceByCat.set(catKey, { service: svc, provider: prov });
    }
  }

  const suggestions = rules.map((rule) => {
    const matched =
      serviceByCat.get(rule.category.toLowerCase()) ||
      allServices
        .map((svc) => ({
          service: svc,
          provider: verifiedProviders.find((p) => p._id.toString() === svc.provider.toString()),
        }))
        .find((entry) => entry.provider) ||
      null;

    return {
      category: rule.category,
      basedOn: basedOnCategory,
      hasPriorHistory: recentBookings.length > 0,
      confidencePercent: Math.round(rule.confidence * 100),
      reason: rule.reason,
      matchedProvider: matched?.provider
        ? {
            _id: matched.provider._id,
            name: matched.provider.name,
            averageRating: matched.provider.averageRating || 0,
            price: matched.service?.price || 499,
            serviceCategory: matched.service?.category || rule.category,
          }
        : null,
    };
  });

  const reengagementPromo =
    user.reengagementPromo?.active &&
    (!user.reengagementPromo.expiresAt ||
      new Date(user.reengagementPromo.expiresAt).getTime() > Date.now())
      ? user.reengagementPromo
      : null;

  return {
    basedOnCategory,
    hasPriorHistory: recentBookings.length > 0,
    topAffinities: Array.from(affinityCounts.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count),
    suggestions,
    trendingInArea: trending24h,
    reengagementPromo,
  };
};

/**
 * Dormant User 30-Day Re-engagement Engine:
 * Finds customers with past bookings whose latest booking is >= dormantDays old
 * and sends a personalized 15% discount push notification + persists active promo.
 */
const runDormantUserRecovery = async ({ io, dormantDays = 30, targetUserId = null } = {}) => {
  const cutoffDate = new Date(Date.now() - dormantDays * 86400000);
  const query = { role: 'customer' };
  if (targetUserId) {
    query._id = targetUserId;
  }

  const customers = await User.find(query).select(
    'name email reengagementPromo addressText pushSubscription'
  );

  const recoveredUsers = [];

  for (const cust of customers) {
    const custBookings = await Booking.find({ customer: cust._id })
      .sort({ createdAt: -1 })
      .select('serviceCategory createdAt')
      .lean();

    if (!custBookings.length) continue;

    const latestBookingAt = new Date(custBookings[0].createdAt);
    if (latestBookingAt > cutoffDate) continue;

    // Avoid spamming if already notified within last 7 days
    if (
      cust.reengagementPromo?.sentAt &&
      Date.now() - new Date(cust.reengagementPromo.sentAt).getTime() < 7 * 86400000
    ) {
      continue;
    }

    const freq = new Map();
    for (const b of custBookings) {
      if (!b.serviceCategory) continue;
      freq.set(b.serviceCategory, (freq.get(b.serviceCategory) || 0) + 1);
    }
    const favoriteCategory =
      Array.from(freq.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ||
      custBookings[0].serviceCategory ||
      'Electrician';

    const messageText = `We missed you! Here is a 15% discount on ${favoriteCategory} that you frequently use.`;

    cust.reengagementPromo = {
      active: true,
      discountPercent: 15,
      targetCategory: favoriteCategory,
      sentAt: new Date(),
      expiresAt: new Date(Date.now() + 7 * 86400000),
    };
    await cust.save();

    await sendNotification({
      io,
      userId: cust._id,
      title: `We missed you! 15% Off ${favoriteCategory}`,
      message: messageText,
      type: 'reengagement',
      eventName: 'reengagement_offer',
      pushUrl: '/customer/dashboard',
    });

    recoveredUsers.push({
      userId: cust._id,
      name: cust.name,
      favoriteCategory,
      discountPercent: 15,
      lastBookingAt: latestBookingAt,
    });
  }

  return {
    checkedCount: customers.length,
    dormantDays,
    recoveredCount: recoveredUsers.length,
    recoveredUsers,
  };
};

/**
 * Compute Service Correlation Matrix showing which Primary Services
 * drive the most Secondary Bookings (both cross-bookings + quick add-ons).
 */
const computeServiceCorrelationMatrix = async () => {
  const bookings = await Booking.find({})
    .select('customer serviceCategory addOns createdAt')
    .sort({ customer: 1, createdAt: 1 })
    .lean();

  const pairCounts = new Map(); // "Primary->Secondary" -> count
  const driverTotals = new Map(); // Primary -> count

  const addPair = (primary, secondary) => {
    if (!primary || !secondary || primary === secondary) return;
    const key = `${primary}::${secondary}`;
    pairCounts.set(key, (pairCounts.get(key) || 0) + 1);
    driverTotals.set(primary, (driverTotals.get(primary) || 0) + 1);
  };

  let prevCustomerId = null;
  let prevCategory = null;

  for (const b of bookings) {
    const cid = b.customer?.toString();
    if (cid && cid === prevCustomerId && prevCategory && b.serviceCategory) {
      addPair(prevCategory, b.serviceCategory);
    }
    if (Array.isArray(b.addOns)) {
      for (const addon of b.addOns) {
        addPair(b.serviceCategory, addon.targetCategory || 'Deep Cleaning');
      }
    }
    prevCustomerId = cid;
    prevCategory = b.serviceCategory;
  }

  // Blend observed data with Association Rule matrix for clean Chart.js visualization
  const pairs = [];
  for (const [key, count] of pairCounts.entries()) {
    const [primary, secondary] = key.split('::');
    pairs.push({ primary, secondary, count, source: 'empirical' });
  }

  // Ensure canonical driver categories appear clearly even on sparse demo data
  const canonicalPrimaries = ['Plumber', 'Electrician', 'AC Repair', 'Tutor', 'House Cleaning'];
  const chartDrivers = canonicalPrimaries.map((primary) => {
    const empiricalDriven = driverTotals.get(primary) || 0;
    const rules = resolveRulesForCategory(primary);
    const associationPotential = Math.round(
      rules.reduce((sum, r) => sum + r.confidence * 10, 0)
    );
    return {
      primaryService: primary,
      empiricalSecondaryBookings: empiricalDriven,
      totalCorrelationScore: empiricalDriven + associationPotential,
      topDrivenServices: rules.slice(0, 2).map((r) => ({
        category: r.category,
        confidence: Math.round(r.confidence * 100),
      })),
    };
  });

  chartDrivers.sort((a, b) => b.totalCorrelationScore - a.totalCorrelationScore);

  return {
    totalObservedSecondaryLinks: Array.from(pairCounts.values()).reduce((s, v) => s + v, 0),
    topDrivers: chartDrivers,
    matrixPairs: pairs.sort((a, b) => b.count - a.count).slice(0, 20),
    associationRules: ASSOCIATION_RULES,
  };
};

module.exports = {
  ASSOCIATION_RULES,
  QUICK_ADDONS_CATALOG,
  getQuickAddOnsForCategory,
  validateSelectedAddOns,
  getSmartSuggestionsForUser,
  runDormantUserRecovery,
  computeServiceCorrelationMatrix,
};
