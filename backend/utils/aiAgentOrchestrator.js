const User = require('../models/User');
const Service = require('../models/Service');
const Booking = require('../models/Booking');
const SearchLog = require('../models/SearchLog');
const { getPlatformSettings } = require('../models/PlatformSetting');
const {
  ALLOWED_TIME_SLOTS,
  resolveSmartSearch,
  computeSlotsForHours,
  matchesTimeWindow,
} = require('./smartSearch');
const { computeHomeHealthForCustomer } = require('./predictiveMaintenance');

/**
 * OpenAI / Gemini Compatible Tool Definitions for LangChain / Function-Calling Orchestration.
 */
const AGENT_TOOLS_SCHEMA = [
  {
    name: 'Tool_SearchProviders',
    description:
      'Searches SkillBridge database for verified & available service providers matching category, rating, and budget criteria.',
    parameters: {
      type: 'object',
      properties: {
        category: { type: 'string' },
        maxBudget: { type: 'number' },
        minRating: { type: 'number' },
      },
      required: ['category'],
    },
  },
  {
    name: 'Tool_CheckAvailability',
    description:
      'Checks provider calendars and existing bookings for open time slots on the target date and window (Morning/Afternoon/Evening/Night).',
    parameters: {
      type: 'object',
      properties: {
        targetDateKey: { type: 'string' },
        timeWindow: { type: 'string', enum: ['Any', 'Morning', 'Afternoon', 'Evening', 'Night'] },
      },
      required: ['targetDateKey'],
    },
  },
  {
    name: 'Tool_ComparePrices',
    description:
      'Analyzes historical SkillBridge booking prices for the requested category to rank best value-for-money providers.',
    parameters: {
      type: 'object',
      properties: {
        category: { type: 'string' },
      },
      required: ['category'],
    },
  },
  {
    name: 'Tool_NegotiateOffer',
    description:
      'Contacts the Provider-Side Agent to negotiate an Early Bird or Group Discount quote based on the user budget.',
    parameters: {
      type: 'object',
      properties: {
        providerId: { type: 'string' },
        targetDateKey: { type: 'string' },
        timeSlot: { type: 'string' },
        maxBudget: { type: 'number' },
      },
      required: ['providerId'],
    },
  },
];

/**
 * Parse natural-language vague requests using LLM (when API key exists) or fast NLP heuristics.
 */
const parseAgentIntent = async (command = '', overrides = {}) => {
  const raw = String(command || '').trim();
  const lower = raw.toLowerCase();

  let llmParsed = null;
  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey && process.env.NODE_ENV !== 'test' && raw.length >= 4) {
    try {
      const prompt = `Extract JSON with keys { "category", "timeWindow" ("Any"|"Morning"|"Afternoon"|"Evening"|"Night"), "dayOffset" (0=today,1=tomorrow), "maxBudget" (number or null), "preferCheap" (boolean), "wantGroupDiscount" (boolean) } from user command: "${raw}"`;
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${geminiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
          }),
        }
      );
      if (resp.ok) {
        const json = await resp.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) llmParsed = JSON.parse(text);
      }
    } catch {
      // Deterministic NLP fallback below guarantees zero downtime
    }
  }

  const smart = resolveSmartSearch(raw);
  const category =
    overrides.category ||
    llmParsed?.category ||
    smart.mappedCategory ||
    (smart.matchedCategories && smart.matchedCategories[0]) ||
    'Plumber';

  let timeWindow = llmParsed?.timeWindow || 'Any';
  if (/\b(morning|subah|am|9\s*am|10\s*am|11\s*am)\b/i.test(lower)) timeWindow = 'Morning';
  else if (/\b(afternoon|dopahar|2\s*pm|3\s*pm)\b/i.test(lower)) timeWindow = 'Afternoon';
  else if (/\b(evening|shaam|6\s*pm|7\s*pm)\b/i.test(lower)) timeWindow = 'Evening';
  else if (/\b(night|raat|tonight|late)\b/i.test(lower)) timeWindow = 'Night';

  const dayOffset =
    overrides.dayOffset !== undefined
      ? Number(overrides.dayOffset)
      : llmParsed?.dayOffset !== undefined
      ? Number(llmParsed.dayOffset)
      : /\b(today|aaj|now|urgent|abhi)\b/i.test(lower)
      ? 0
      : 1;

  const targetDate = new Date(Date.now() + Math.max(0, dayOffset) * 86400000);
  const targetDateKey = targetDate.toISOString().slice(0, 10);

  const budgetMatch = lower.match(/(?:under|below|budget|max|₹|rs\.?)\s*(\d{2,5})/i);
  const maxBudget =
    overrides.maxBudget ||
    llmParsed?.maxBudget ||
    (budgetMatch ? Number(budgetMatch[1]) : null);

  const preferCheap =
    Boolean(llmParsed?.preferCheap) ||
    /\b(cheap|affordable|low\s*cost|budget|deal|discount|sasta|best\s*price)\b/i.test(lower);

  const wantGroupDiscount =
    Boolean(llmParsed?.wantGroupDiscount) ||
    /\b(group|neighbor|society|colony|bulk)\b/i.test(lower);

  return {
    rawCommand: raw,
    category,
    timeWindow,
    dayOffset,
    targetDateKey,
    maxBudget,
    preferCheap,
    wantGroupDiscount,
    plannerEngine: llmParsed ? 'Gemini Tool Planner' : 'SkillBridge ReAct Planner',
  };
};

/**
 * Tool 1: Search verified & available providers in MongoDB matching category.
 */
const Tool_SearchProviders = async ({ category }) => {
  const settings = await getPlatformSettings();
  const userQuery = {
    role: 'provider',
    isVerified: true,
    isAvailable: { $ne: false },
  };
  if (settings.requireKycForServices) {
    userQuery.$or = [{ kycStatus: 'Verified' }, { isIdentityVerified: true }];
  }

  const providers = await User.find(userQuery)
    .select('name email averageRating totalReviews addressText location availabilityStartHour availabilityEndHour availableTimeSlots subscriptionTier trustScore agentPolicy isIdentityVerified')
    .lean();

  const providerIds = providers.map((p) => p._id);
  const services = await Service.find({ provider: { $in: providerIds } }).lean();

  const targetLower = String(category || '').trim().toLowerCase();
  const exactMatches = [];
  const fallbackMatches = [];

  for (const svc of services) {
    const prov = providers.find((p) => p._id.toString() === svc.provider.toString());
    if (!prov) continue;
    const entry = {
      providerId: prov._id.toString(),
      name: prov.name,
      category: svc.category,
      listedPrice: Number(svc.price || 499),
      experience: Number(svc.experience || 1),
      averageRating: Number(prov.averageRating || 0),
      totalReviews: Number(prov.totalReviews || 0),
      subscriptionTier: prov.subscriptionTier || 'Free',
      isIdentityVerified: Boolean(prov.isIdentityVerified),
      addressText: prov.addressText || 'Local Area',
      availabilityStartHour: svc.availabilityStartHour ?? prov.availabilityStartHour ?? 9,
      availabilityEndHour: svc.availabilityEndHour ?? prov.availabilityEndHour ?? 18,
      availableTimeSlots:
        Array.isArray(svc.availableTimeSlots) && svc.availableTimeSlots.length > 0
          ? svc.availableTimeSlots
          : Array.isArray(prov.availableTimeSlots) && prov.availableTimeSlots.length > 0
          ? prov.availableTimeSlots
          : computeSlotsForHours(prov.availabilityStartHour ?? 9, prov.availabilityEndHour ?? 18),
      agentPolicy: prov.agentPolicy || { allowAutoNegotiation: true, maxDiscountPercent: 15 },
    };

    if (String(svc.category || '').toLowerCase() === targetLower) {
      exactMatches.push(entry);
    } else {
      fallbackMatches.push(entry);
    }
  }

  return {
    exactCount: exactMatches.length,
    candidates: exactMatches.length > 0 ? exactMatches : fallbackMatches,
    usedFallbackCategory: exactMatches.length === 0 && fallbackMatches.length > 0,
  };
};

/**
 * Tool 2: Check calendar availability & booked slots for candidate providers.
 */
const Tool_CheckAvailability = async ({ candidates, targetDateKey, timeWindow = 'Any' }) => {
  if (!candidates.length) return [];

  const existingBookings = await Booking.find({
    provider: { $in: candidates.map((c) => c.providerId) },
    bookingDateKey: targetDateKey,
    status: { $in: ['Pending', 'Accepted', 'In Progress'] },
  })
    .select('provider timeSlot')
    .lean();

  const busyMap = new Map();
  for (const b of existingBookings) {
    const pid = b.provider.toString();
    if (!busyMap.has(pid)) busyMap.set(pid, new Set());
    busyMap.get(pid).add(b.timeSlot);
  }

  const windowSlotPrefixes = {
    Morning: ['09:00 AM - 11:00 AM', '11:00 AM - 01:00 PM'],
    Afternoon: ['02:00 PM - 04:00 PM', '04:00 PM - 06:00 PM'],
    Evening: ['04:00 PM - 06:00 PM', '06:00 PM - 08:00 PM'],
    Night: ['06:00 PM - 08:00 PM', '10:00 PM - 12:00 AM'],
  };

  return candidates.map((cand) => {
    const busySet = busyMap.get(cand.providerId) || new Set();
    const openSlots = (cand.availableTimeSlots || ALLOWED_TIME_SLOTS.map((s) => s.label)).filter(
      (slot) => !busySet.has(slot)
    );
    const preferredOrder = windowSlotPrefixes[timeWindow] || [];
    const recommendedSlot =
      openSlots.find((s) => preferredOrder.includes(s)) ||
      openSlots[0] ||
      ALLOWED_TIME_SLOTS[0].label;

    const supportsWindow =
      timeWindow === 'Any' || matchesTimeWindow(cand, timeWindow) || openSlots.some((s) => preferredOrder.includes(s));

    return {
      ...cand,
      openSlots,
      recommendedSlot,
      hasOpenSlot: openSlots.length > 0,
      supportsWindow,
    };
  });
};

/**
 * Tool 3: Analyze historical booking prices & score best deals.
 */
const Tool_ComparePrices = async ({ candidates, category, preferCheap = false, maxBudget = null }) => {
  const stats = await Booking.aggregate([
    {
      $match: {
        serviceCategory: new RegExp(`^${String(category || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
        status: { $in: ['Completed', 'Accepted', 'In Progress', 'Pending'] },
      },
    },
    {
      $group: {
        _id: null,
        avgHistoricalPrice: { $avg: '$totalPrice' },
        minHistoricalPrice: { $min: '$totalPrice' },
        sampleSize: { $sum: 1 },
      },
    },
  ]);

  const historicalAvg = Math.round(stats[0]?.avgHistoricalPrice || 520);
  const historicalMin = Math.round(stats[0]?.minHistoricalPrice || 349);

  const ranked = [...candidates]
    .map((cand) => {
      const priceDeltaPct = Math.round(
        ((historicalAvg - cand.listedPrice) / Math.max(1, historicalAvg)) * 100
      );
      const priceScore = preferCheap
        ? Math.max(0, 100 - cand.listedPrice / 15)
        : Math.max(0, 75 - cand.listedPrice / 25);
      const ratingScore = cand.averageRating * 14 + Math.min(10, cand.totalReviews);
      const slotBonus = (cand.hasOpenSlot ? 20 : 0) + (cand.supportsWindow ? 25 : 0);
      const budgetBonus = maxBudget && cand.listedPrice <= maxBudget ? 30 : 0;
      const totalScore = Number((priceScore + ratingScore + slotBonus + budgetBonus).toFixed(1));

      return {
        ...cand,
        historicalAvgPrice: historicalAvg,
        historicalMinPrice: historicalMin,
        savingsVsMarketPct: priceDeltaPct,
        dealScore: totalScore,
      };
    })
    .sort((a, b) => b.dealScore - a.dealScore);

  return {
    historicalAvgPrice: historicalAvg,
    historicalMinPrice: historicalMin,
    rankedCandidates: ranked,
  };
};

/**
 * Tool 4: Multi-Agent Negotiation (Customer Agent <-> Provider-Side Agent).
 * Requests Early Bird or Group Discount based on user budget and provider's policy.
 */
const Tool_NegotiateOffer = async ({
  customerName = 'Customer',
  providerCandidate,
  targetDateKey,
  timeSlot,
  maxBudget = null,
  wantGroupDiscount = false,
}) => {
  const policy = providerCandidate.agentPolicy || {
    allowAutoNegotiation: true,
    maxDiscountPercent: 15,
  };

  if (!policy.allowAutoNegotiation) {
    return {
      agreed: false,
      listedPrice: providerCandidate.listedPrice,
      negotiatedPrice: providerCandidate.listedPrice,
      discountPercent: 0,
      discountInr: 0,
      discountType: 'Standard Listed Rate',
      transcript: [
        {
          speaker: 'Customer Agent',
          text: `Checking if ${providerCandidate.name} can offer an Early Bird / Group rate for ${targetDateKey} (${timeSlot}).`,
        },
        {
          speaker: `${providerCandidate.name}'s Agent`,
          text: `Auto-discount is currently disabled by provider. Standard listed rate ₹${providerCandidate.listedPrice} applies.`,
        },
      ],
    };
  }

  const maxAllowedPct = Math.min(20, Math.max(5, Number(policy.maxDiscountPercent || 15)));
  let discountType = 'Early Bird Agent Deal';
  let discountPct = Math.min(10, maxAllowedPct);

  if (wantGroupDiscount) {
    discountType = 'Group Bundle Agent Deal';
    discountPct = Math.min(15, maxAllowedPct);
  } else if (maxBudget && providerCandidate.listedPrice > maxBudget) {
    const neededPct = Math.ceil(
      ((providerCandidate.listedPrice - maxBudget) / providerCandidate.listedPrice) * 100
    );
    discountType = 'Budget-Match Early Bird Deal';
    discountPct = Math.min(maxAllowedPct, Math.max(10, neededPct));
  }

  const discountInr = Math.max(1, Math.round((providerCandidate.listedPrice * discountPct) / 100));
  const negotiatedPrice = Math.max(199, providerCandidate.listedPrice - discountInr);
  const actualDiscountInr = Math.max(0, providerCandidate.listedPrice - negotiatedPrice);

  return {
    agreed: true,
    listedPrice: providerCandidate.listedPrice,
    negotiatedPrice,
    discountPercent: discountPct,
    discountInr: actualDiscountInr,
    discountType,
    transcript: [
      {
        speaker: 'Customer Agent',
        text: `Hi ${providerCandidate.name}'s Copilot! ${customerName} wants ${providerCandidate.category} on ${targetDateKey} (${timeSlot})${
          maxBudget ? ` targeting ₹${maxBudget}` : ''
        }. Can we lock an ${wantGroupDiscount ? 'Group Discount' : 'Early Bird'} rate?`,
      },
      {
        speaker: `${providerCandidate.name}'s Agent`,
        text: `Slot ${timeSlot} on ${targetDateKey} is open. Approving ${discountPct}% ${discountType} — final price ₹${negotiatedPrice} (saved ₹${actualDiscountInr})!`,
      },
    ],
  };
};

/**
 * Run full Customer Agentic Orchestrator pipeline.
 */
const orchestrateCustomerCommand = async ({ user, command, overrides = {} }) => {
  const intent = await parseAgentIntent(command, overrides);
  const thoughtTrace = [];

  // Step 1: Tool_SearchProviders
  const t1 = Date.now();
  const searchOutcome = await Tool_SearchProviders({ category: intent.category });
  thoughtTrace.push({
    step: 1,
    tool: 'Tool_SearchProviders',
    status: 'done',
    message: `Searching verified ${intent.category} experts... Found ${searchOutcome.candidates.length} active profile(s).`,
    durationMs: Math.max(4, Date.now() - t1),
  });

  if (!searchOutcome.candidates.length) {
    return {
      success: false,
      intent,
      thoughtTrace,
      message: 'No verified and available service providers found right now.',
      recommendation: null,
    };
  }

  // Step 2: Tool_CheckAvailability
  const t2 = Date.now();
  const availableCandidates = await Tool_CheckAvailability({
    candidates: searchOutcome.candidates,
    targetDateKey: intent.targetDateKey,
    timeWindow: intent.timeWindow,
  });
  const slotMatchesCount = availableCandidates.filter((c) => c.hasOpenSlot).length;
  thoughtTrace.push({
    step: 2,
    tool: 'Tool_CheckAvailability',
    status: 'done',
    message: `Checked ${availableCandidates.length} calendars for ${intent.targetDateKey} (${intent.timeWindow}) — ${slotMatchesCount} provider(s) have open slots.`,
    durationMs: Math.max(4, Date.now() - t2),
  });

  // Step 3: Tool_ComparePrices
  const t3 = Date.now();
  const pricingOutcome = await Tool_ComparePrices({
    candidates: availableCandidates,
    category: intent.category,
    preferCheap: intent.preferCheap,
    maxBudget: intent.maxBudget,
  });
  const winner = pricingOutcome.rankedCandidates[0];
  thoughtTrace.push({
    step: 3,
    tool: 'Tool_ComparePrices',
    status: 'done',
    message: `Compared ${pricingOutcome.rankedCandidates.length} profiles against ₹${pricingOutcome.historicalAvgPrice} market avg — best match: ${winner.name} (₹${winner.listedPrice}, ${winner.averageRating.toFixed(1)}★).`,
    durationMs: Math.max(5, Date.now() - t3),
  });

  // Step 4: Tool_NegotiateOffer (Customer Agent <-> Provider-Side Agent)
  const t4 = Date.now();
  const negotiation = await Tool_NegotiateOffer({
    customerName: user?.name || 'Customer',
    providerCandidate: winner,
    targetDateKey: intent.targetDateKey,
    timeSlot: winner.recommendedSlot,
    maxBudget: intent.maxBudget,
    wantGroupDiscount: intent.wantGroupDiscount,
  });
  thoughtTrace.push({
    step: 4,
    tool: 'Tool_NegotiateOffer',
    status: 'done',
    message: negotiation.agreed
      ? `Negotiated ${negotiation.discountPercent}% ${negotiation.discountType} with ${winner.name}'s Agent: ₹${negotiation.listedPrice} -> ₹${negotiation.negotiatedPrice}!`
      : `Confirmed direct rate ₹${negotiation.listedPrice} for ${winner.recommendedSlot}.`,
    durationMs: Math.max(4, Date.now() - t4),
  });

  const recommendation = {
    providerId: winner.providerId,
    providerName: winner.name,
    category: winner.category,
    averageRating: winner.averageRating,
    isIdentityVerified: winner.isIdentityVerified,
    subscriptionTier: winner.subscriptionTier,
    addressText: winner.addressText,
    date: intent.targetDateKey,
    timeSlot: winner.recommendedSlot,
    listedPrice: negotiation.listedPrice,
    negotiatedPrice: negotiation.negotiatedPrice,
    discountPercent: negotiation.discountPercent,
    discountInr: negotiation.discountInr,
    discountType: negotiation.discountType,
    historicalAvgPrice: pricingOutcome.historicalAvgPrice,
    negotiationTranscript: negotiation.transcript,
  };

  return {
    success: true,
    intent,
    thoughtTrace,
    recommendation,
    proactiveQuestion: `Found best match: ${winner.name} (${winner.category}) for ₹${negotiation.negotiatedPrice} on ${intent.targetDateKey} (${winner.recommendedSlot}). Should I book it?`,
    draftBookingPayload: {
      providerId: winner.providerId,
      serviceCategory: winner.category,
      date: intent.targetDateKey,
      timeSlot: winner.recommendedSlot,
      address: user?.addressText || 'Sector 6, Bhilai, Chhattisgarh',
      problemDescription: command
        ? `[SkillBridge Autopilot] ${command}`
        : `[SkillBridge Autopilot] ${winner.category} service booked with agent discount`,
      paymentMethod: 'Cash',
      negotiatedDiscountInr: negotiation.discountInr,
      agentPromoType: negotiation.discountType,
    },
  };
};

/**
 * Proactive Task Delegation:
 * Inspects Customer Home Health forecaster & prepares a ready-to-confirm draft booking
 * when an appliance shows degraded health or upcoming maintenance need.
 */
const buildProactiveForecasterDraft = async ({ user }) => {
  const report = await computeHomeHealthForCustomer(user._id);
  const appliances = report.appliances || [];
  const getHealthVal = (item) => Number(item?.healthPercent ?? item?.healthScore ?? 100);
  const urgentAppliance =
    [...appliances].sort((a, b) => getHealthVal(a) - getHealthVal(b))[0] || null;

  if (!urgentAppliance) {
    return {
      hasProactiveDraft: false,
      appliance: null,
      promptMessage: 'All household appliances are operating normally.',
    };
  }

  const resolvedHealth = Math.round(getHealthVal(urgentAppliance));
  const command = `Find a top-rated affordable ${urgentAppliance.category} for tomorrow morning`;
  const orchestratorResult = await orchestrateCustomerCommand({
    user,
    command,
    overrides: { category: urgentAppliance.category, dayOffset: 1 },
  });

  if (!orchestratorResult.success || !orchestratorResult.recommendation) {
    return {
      hasProactiveDraft: false,
      appliance: urgentAppliance,
      promptMessage: `Your ${urgentAppliance.label} health is at ${resolvedHealth}%.`,
    };
  }

  const rec = orchestratorResult.recommendation;
  const promptMessage = `I noticed your ${urgentAppliance.label} needs service (Health: ${resolvedHealth}%). I've found a top-rated pro (${rec.providerName}) for ₹${rec.negotiatedPrice} at ${rec.timeSlot} tomorrow. Should I book it?`;

  return {
    hasProactiveDraft: true,
    appliance: urgentAppliance,
    promptMessage,
    thoughtTrace: orchestratorResult.thoughtTrace,
    recommendation: rec,
    draftBookingPayload: {
      ...orchestratorResult.draftBookingPayload,
      problemDescription: `[Proactive AI Agent] Preventive service for ${urgentAppliance.label} (${urgentAppliance.componentName}, Health: ${resolvedHealth}%).`,
      isEarlyBird: true,
    },
  };
};

/**
 * Multi-Agent Collaboration: Provider-Side Agent Copilot
 * Audits provider schedule gaps + 7-day SearchLog market demand to recommend
 * dynamic schedule & pricing optimizations.
 */
const getProviderCopilotInsights = async ({ providerId }) => {
  const provider = await User.findById(providerId).select('name addressText agentPolicy availableTimeSlots');
  const services = await Service.find({ provider: providerId }).sort({ price: 1 });
  const primaryService = services[0] || null;

  const todayKey = new Date().toISOString().slice(0, 10);
  const tomorrowKey = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const sevenDaysAgo = new Date(Date.now() - 7 * 86400000);

  const [upcomingBookings, recentCategorySearches, marketAvgStats] = await Promise.all([
    Booking.find({
      provider: providerId,
      bookingDateKey: { $in: [todayKey, tomorrowKey] },
      status: { $in: ['Pending', 'Accepted', 'In Progress'] },
    }).lean(),
    primaryService
      ? SearchLog.countDocuments({
          category: new RegExp(`^${primaryService.category}$`, 'i'),
          createdAt: { $gte: sevenDaysAgo },
        })
      : 0,
    primaryService
      ? Booking.aggregate([
          {
            $match: {
              serviceCategory: new RegExp(`^${primaryService.category}$`, 'i'),
            },
          },
          { $group: { _id: null, avgPrice: { $avg: '$totalPrice' }, count: { $sum: 1 } } },
        ])
      : [],
  ]);

  const busyTomorrow = new Set(
    upcomingBookings.filter((b) => b.bookingDateKey === tomorrowKey).map((b) => b.timeSlot)
  );
  const totalSlotsCount = Math.max(
    1,
    (primaryService?.availableTimeSlots || provider?.availableTimeSlots || ALLOWED_TIME_SLOTS).length
  );
  const openTomorrowCount = Math.max(0, totalSlotsCount - busyTomorrow.size);

  const currentPrice = Number(primaryService?.price || 499);
  const marketAvg = Math.round(marketAvgStats[0]?.avgPrice || currentPrice);

  let suggestedPrice = currentPrice;
  let pricingAction = 'Hold Listed Price';
  let pricingRationale = `Your rate ₹${currentPrice} aligns closely with recent demand.`;

  if (recentCategorySearches >= 4 || currentPrice < marketAvg * 0.9) {
    suggestedPrice = Math.round(currentPrice * 1.1);
    pricingAction = 'Increase Rate +10%';
    pricingRationale = `${recentCategorySearches} recent customer searches detected for ${
      primaryService?.category || 'your category'
    } — raising rate from ₹${currentPrice} to ₹${suggestedPrice} captures peak demand.`;
  } else if (openTomorrowCount >= 3 && currentPrice > 350) {
    suggestedPrice = Math.max(249, Math.round(currentPrice * 0.92));
    pricingAction = 'Fill Idle Slots (-8%)';
    pricingRationale = `${openTomorrowCount} open slots tomorrow — a modest dip to ₹${suggestedPrice} improves conversion via Customer Autopilot Agents.`;
  }

  return {
    providerName: provider?.name || 'Provider',
    primaryServiceId: primaryService?._id || null,
    primaryCategory: primaryService?.category || 'General Service',
    currentPrice,
    suggestedPrice,
    pricingAction,
    pricingRationale,
    scheduleSummary: {
      upcomingBookingsCount: upcomingBookings.length,
      tomorrowOpenSlots: openTomorrowCount,
      recentMarketSearches: recentCategorySearches,
      marketAvgPrice: marketAvg,
    },
    agentPolicy: provider?.agentPolicy || {
      allowAutoNegotiation: true,
      maxDiscountPercent: 15,
    },
    collaborativeNotes: [
      `Tool_AnalyzeSchedule: ${upcomingBookings.length} active booking(s) across Today/Tomorrow; ${openTomorrowCount} open slot(s) available for Autopilot matching.`,
      `Tool_MarketDemandPricing: ${pricingRationale}`,
    ],
  };
};

module.exports = {
  AGENT_TOOLS_SCHEMA,
  Tool_SearchProviders,
  Tool_CheckAvailability,
  Tool_ComparePrices,
  Tool_NegotiateOffer,
  orchestrateCustomerCommand,
  buildProactiveForecasterDraft,
  getProviderCopilotInsights,
};
