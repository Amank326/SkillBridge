const Booking = require('../models/Booking');
const Message = require('../models/Message');
const User = require('../models/User');
const FraudAlert = require('../models/FraudAlert');

/**
 * Off-platform solicitation & bypass keyword patterns (English + Hinglish).
 */
const BYPASS_KEYWORD_PATTERNS = [
  { label: 'Google Pay number', regex: /\b(google\s*pay\s*(?:number|no|num)?|gpay\s*(?:number|no|num)?)\b/i },
  { label: 'WhatsApp me', regex: /\b(whatsapp\s*(?:me|kar|karo|number|no)?|wa\.me)\b/i },
  { label: 'Pay me outside', regex: /\b(pay\s*(?:me\s*)?outside|outside\s*(?:the\s*)?(?:app|platform)|bahar\s*pay|direct\s*pay(?:ment)?)\b/i },
  { label: 'PhonePe / Paytm number', regex: /\b(phonepe|paytm)\s*(?:number|no|pe|par|karo)?\b/i },
  { label: 'Cancel & pay direct', regex: /\b(cancel\s*(?:on\s*app|booking)|skip\s*escrow|upi\s*id\s*bhej)\b/i },
];

let customDisputeSummarizer = null;

const setDisputeSummarizer = (fn) => {
  customDisputeSummarizer = typeof fn === 'function' ? fn : null;
};

const resetDisputeSummarizer = () => {
  customDisputeSummarizer = null;
};

/**
 * Detects bypass attempt keywords in a chat message text.
 */
function detectBypassKeywords(text) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const matches = [];
  for (const rule of BYPASS_KEYWORD_PATTERNS) {
    if (rule.regex.test(raw)) {
      matches.push(rule.label);
    }
  }
  return matches;
}

/**
 * Deterministic Trust Score Formula (0 - 100):
 * Base 80 + Completed Jobs (+3 each, max +20)
 * - Cancellations/Rejections (-5 each)
 * - Active Fraud Flags (-15 for Bypass, -12 for Review Farming)
 * - Lost Disputes (-10 each)
 */
async function recalculateUserTrustScore(userId, eventNote = null, explicitDelta = 0) {
  if (!userId) return null;
  const user = await User.findById(userId);
  if (!user) return null;

  const roleMatch =
    user.role === 'provider' ? { provider: user._id } : { customer: user._id };

  const [completedCount, cancelledCount, lostDisputesCount, openOrReviewedAlerts] =
    await Promise.all([
      Booking.countDocuments({ ...roleMatch, status: 'Completed' }),
      Booking.countDocuments({
        ...roleMatch,
        status: user.role === 'provider' ? 'Rejected' : 'Cancelled',
      }),
      Booking.countDocuments({
        ...roleMatch,
        'dispute.status':
          user.role === 'provider' ? 'Resolved_Customer' : 'Resolved_Provider',
      }),
      FraudAlert.find({
        $or: [{ customer: user._id }, { provider: user._id }],
        status: { $ne: 'Dismissed' },
      }).select('type'),
    ]);

  let score = 80;
  score += Math.min(20, completedCount * 3);
  score -= cancelledCount * 5;
  score -= lostDisputesCount * 10;

  let bypassFlags = 0;
  let farmingFlags = 0;
  for (const alert of openOrReviewedAlerts) {
    if (alert.type === 'Platform Bypass Attempt') bypassFlags += 1;
    else if (alert.type === 'Review Farming') farmingFlags += 1;
  }
  score -= bypassFlags * 15;
  score -= farmingFlags * 12;

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const prevScore = typeof user.trustScore === 'number' ? user.trustScore : 80;
  const computedDelta = explicitDelta || clamped - prevScore;

  user.trustScore = clamped;
  user.fraudFlagsCount = openOrReviewedAlerts.length;

  if (eventNote) {
    user.trustHistory = [
      ...(user.trustHistory || []).slice(-19),
      {
        delta: computedDelta,
        reason: eventNote,
        timestamp: new Date(),
      },
    ];
  }

  await user.save();
  return user.trustScore;
}

/**
 * Scans a single newly posted chat message for Platform Bypass keywords.
 * Persists a deduplicated FraudAlert, penalizes sender Trust Score, and notifies Admin if `io` provided.
 */
async function scanChatMessageForBypass({ messageDoc, booking, senderId, io = null }) {
  const matchedKeywords = detectBypassKeywords(messageDoc?.message);
  if (!matchedKeywords.length) return null;

  const signature = `bypass:${messageDoc._id.toString()}`;
  const existing = await FraudAlert.findOne({ signature });
  if (existing) return existing;

  const alert = await FraudAlert.create({
    type: 'Platform Bypass Attempt',
    severity: 'High',
    status: 'Open',
    signature,
    customer: booking.customer?._id || booking.customer,
    provider: booking.provider?._id || booking.provider,
    booking: booking._id,
    bookingIds: [booking._id],
    messageId: messageDoc._id,
    matchedKeywords,
    evidenceSnippet: String(messageDoc.message).slice(0, 220),
    confidence: Math.min(99, 75 + matchedKeywords.length * 10),
    summary: `Platform Bypass Attempt detected in booking #${booking._id
      .toString()
      .slice(-6)
      .toUpperCase()} chat (${matchedKeywords.join(', ')}).`,
    trustPenaltyApplied: 15,
  });

  await recalculateUserTrustScore(
    senderId,
    `AI Fraud Guard: Platform Bypass Attempt (${matchedKeywords.join(', ')})`,
    -15
  );

  if (io) {
    io.emit('fraud_alert', alert);
  }

  return alert;
}

/**
 * Checks whether a Completed booking occurred in ~0 minutes (<= 60 seconds).
 */
function isZeroMinuteCompletion(booking) {
  if (!booking || booking.status !== 'Completed') return false;
  if (booking.serviceType === 'Remote Support') {
    return (booking.callDurationSeconds ?? 0) === 0;
  }
  const endTs = booking.completedAt
    ? new Date(booking.completedAt).getTime()
    : new Date(booking.updatedAt).getTime();
  const startTs = booking.startedAt
    ? new Date(booking.startedAt).getTime()
    : null;

  if (startTs) {
    return endTs - startTs <= 60 * 1000;
  }

  // Fallback for legacy bookings without startedAt: compare completedAt against createdAt
  const createdTs = booking.createdAt ? new Date(booking.createdAt).getTime() : endTs;
  return endTs - createdTs <= 60 * 1000;
}

/**
 * Frequency analysis worker: detects (customer, provider) pairs with >= 2 0-minute Completed bookings ("Review Farming"),
 * plus sweeps any unscanned chat messages for bypass keywords.
 */
async function runFraudScanNow({ io = null } = {}) {
  const newAlerts = [];

  // 1. Analyze Completed physical bookings for 0-minute "Review Farming" clusters
  const completedBookings = await Booking.find({ status: 'Completed' }).select(
    '_id customer provider status serviceType callDurationSeconds startedAt completedAt createdAt updatedAt isReviewed'
  );

  const pairZeroMinuteMap = new Map();
  for (const b of completedBookings) {
    if (!isZeroMinuteCompletion(b)) continue;
    const custId = b.customer?.toString();
    const provId = b.provider?.toString();
    if (!custId || !provId) continue;

    const key = `${custId}:${provId}`;
    if (!pairZeroMinuteMap.has(key)) {
      pairZeroMinuteMap.set(key, { custId, provId, bookingIds: [] });
    }
    pairZeroMinuteMap.get(key).bookingIds.push(b._id);
  }

  for (const pair of pairZeroMinuteMap.values()) {
    if (pair.bookingIds.length < 2) continue;
    const signature = `review-farming:${pair.custId}:${pair.provId}`;
    const existing = await FraudAlert.findOne({ signature });
    const summaryText = `Review Farming suspected: ${pair.bookingIds.length} zero-minute Completed bookings between this Customer & Provider.`;

    if (!existing) {
      const alert = await FraudAlert.create({
        type: 'Review Farming',
        severity: 'High',
        status: 'Open',
        signature,
        customer: pair.custId,
        provider: pair.provId,
        booking: pair.bookingIds[0],
        bookingIds: pair.bookingIds,
        matchedKeywords: [`${pair.bookingIds.length}x 0-min Completed`],
        evidenceSnippet: `Detected ${pair.bookingIds.length} 0-minute Completed jobs between pair.`,
        confidence: Math.min(99, 78 + pair.bookingIds.length * 7),
        summary: summaryText,
        trustPenaltyApplied: 12,
      });

      await Promise.all([
        recalculateUserTrustScore(pair.customer || pair.custId, 'AI Fraud Guard: Review Farming flagged', -12),
        recalculateUserTrustScore(pair.provider || pair.provId, 'AI Fraud Guard: Review Farming flagged', -12),
      ]);

      newAlerts.push(alert);
      if (io) io.emit('fraud_alert', alert);
    } else if (existing.bookingIds.length !== pair.bookingIds.length) {
      existing.bookingIds = pair.bookingIds;
      existing.summary = summaryText;
      existing.matchedKeywords = [`${pair.bookingIds.length}x 0-min Completed`];
      await existing.save();
    }
  }

  // 2. Scan recent messages for any unscanned Platform Bypass keywords
  const recentMessages = await Message.find({})
    .sort({ timestamp: -1 })
    .limit(200)
    .select('_id bookingId senderId message');

  if (recentMessages.length > 0) {
    const bookingIds = [...new Set(recentMessages.map((m) => m.bookingId?.toString()).filter(Boolean))];
    const bookings = await Booking.find({ _id: { $in: bookingIds } }).select('_id customer provider');
    const bookingMap = new Map(bookings.map((b) => [b._id.toString(), b]));

    for (const msg of recentMessages) {
      const booking = bookingMap.get(msg.bookingId?.toString());
      if (!booking) continue;
      const created = await scanChatMessageForBypass({
        messageDoc: msg,
        booking,
        senderId: msg.senderId,
        io,
      });
      if (created && created.createdAt >= new Date(Date.now() - 5000)) {
        newAlerts.push(created);
      }
    }
  }

  return {
    scannedBookings: completedBookings.length,
    scannedMessages: recentMessages.length,
    newAlertsCount: newAlerts.length,
    newAlerts,
  };
}

/**
 * Generates an AI summary of a disputed job's chat log + uploaded photos for Admin review.
 * Uses Gemini / OpenAI when configured, with deterministic forensic summary fallback.
 */
async function generateDisputeAiSummary({ booking, messages = [], evidencePhotos = [] }) {
  const bypassHits = [];
  for (const m of messages) {
    const hits = detectBypassKeywords(m.message);
    if (hits.length) bypassHits.push(...hits);
  }

  const jobDurationMinutes =
    booking.startedAt && booking.completedAt
      ? Math.max(
          0,
          Math.round(
            (new Date(booking.completedAt).getTime() -
              new Date(booking.startedAt).getTime()) /
              60000
          )
        )
      : booking.serviceType === 'Remote Support'
      ? Math.ceil((booking.callDurationSeconds || 0) / 60)
      : null;

  if (customDisputeSummarizer) {
    const custom = await customDisputeSummarizer({ booking, messages, evidencePhotos });
    return {
      summary: String(custom.summary || ''),
      recommendedOutcome: custom.recommendedOutcome || 'Resolved_Customer',
      confidence: custom.confidence || 'High',
      keyFindings: Array.isArray(custom.keyFindings) ? custom.keyFindings : [],
      provider: custom.provider || 'custom-ai',
      generatedAt: new Date(),
    };
  }

  const chatTranscript =
    messages.length > 0
      ? messages
          .slice(-25)
          .map((m) => `${m.senderId?.role || 'user'}: ${m.message}`)
          .join('\n')
      : 'No chat messages exchanged.';

  const prompt =
    'You are an impartial Escrow Dispute Resolution AI for SkillBridge. Summarize the job dispute concisely for an Admin using the booking details, chat transcript, and photo evidence count. ' +
    'Return ONLY raw JSON: {"summary": string, "recommendedOutcome": "Resolved_Customer" | "Resolved_Provider" | "Needs_Manual_Review", "confidence": "Low" | "Medium" | "High", "keyFindings": string[]}.\n' +
    `Category: ${booking.serviceCategory}, Amount: ₹${booking.totalPrice}, Payment: ${booking.paymentMethod} (${booking.paymentStatus}), DurationMinutes: ${
      jobDurationMinutes ?? 'unknown'
    }, EvidencePhotosUploaded: ${evidencePhotos.length}, BypassKeywordsFound: ${
      bypassHits.length ? bypassHits.join(', ') : 'None'
    }.\nCustomer Dispute Reason: ${booking.dispute?.reason || 'N/A'}\nChat Transcript:\n${chatTranscript}`;

  if (process.env.GEMINI_API_KEY) {
    try {
      const model = process.env.GEMINI_TEXT_MODEL || 'gemini-2.0-flash';
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
        }),
      });
      if (res.ok) {
        const json = await res.json();
        const text = json.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
        const parsed = JSON.parse(text.replace(/^```(?:json)?|```$/gi, '').trim());
        if (parsed.summary) {
          return {
            summary: parsed.summary,
            recommendedOutcome: parsed.recommendedOutcome || 'Needs_Manual_Review',
            confidence: parsed.confidence || 'Medium',
            keyFindings: Array.isArray(parsed.keyFindings) ? parsed.keyFindings : [],
            provider: `gemini:${model}`,
            generatedAt: new Date(),
          };
        }
      }
    } catch {
      // Fall back to deterministic summary below
    }
  } else if (process.env.OPENAI_API_KEY) {
    try {
      const model = process.env.OPENAI_TEXT_MODEL || 'gpt-4o-mini';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model,
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: prompt }],
          max_tokens: 260,
        }),
      });
      if (res.ok) {
        const json = await res.json();
        const parsed = JSON.parse(json.choices?.[0]?.message?.content || '{}');
        if (parsed.summary) {
          return {
            summary: parsed.summary,
            recommendedOutcome: parsed.recommendedOutcome || 'Needs_Manual_Review',
            confidence: parsed.confidence || 'Medium',
            keyFindings: Array.isArray(parsed.keyFindings) ? parsed.keyFindings : [],
            provider: `openai:${model}`,
            generatedAt: new Date(),
          };
        }
      }
    } catch {
      // Fall back to deterministic summary below
    }
  }

  // Deterministic forensic AI summary
  const findings = [];
  if (messages.length > 0) {
    findings.push(`Analyzed ${messages.length} in-app chat message(s) between customer and provider.`);
  } else {
    findings.push('No in-app chat history recorded prior to dispute.');
  }

  if (evidencePhotos.length > 0) {
    findings.push(`Customer attached ${evidencePhotos.length} photo(s) documenting the issue.`);
  } else {
    findings.push('No photographic evidence attached by customer.');
  }

  if (bypassHits.length > 0) {
    findings.push(`Warning: Chat contains off-platform bypass terms (${[...new Set(bypassHits)].join(', ')}).`);
  }

  if (jobDurationMinutes !== null) {
    findings.push(
      jobDurationMinutes <= 1
        ? `Job completed in ${jobDurationMinutes} minute(s) (abnormally fast completion).`
        : `Recorded job execution duration: ${jobDurationMinutes} minute(s).`
    );
  }

  const favorsCustomer =
    evidencePhotos.length > 0 ||
    bypassHits.length > 0 ||
    (jobDurationMinutes !== null && jobDurationMinutes <= 1);

  const recommendedOutcome = favorsCustomer
    ? 'Resolved_Customer'
    : 'Needs_Manual_Review';

  const summary = `Customer disputed ₹${booking.totalPrice} ${booking.serviceCategory} job citing: "${
    booking.dispute?.reason || 'Unsatisfactory work'
  }". ${messages.length} chat message(s) and ${
    evidencePhotos.length
  } photo(s) reviewed.${
    bypassHits.length
      ? ` Detected potential off-platform bypass signals (${[...new Set(bypassHits)].join(', ')}).`
      : ''
  }`;

  return {
    summary,
    recommendedOutcome,
    confidence: favorsCustomer ? 'High' : 'Medium',
    keyFindings: findings,
    provider: 'skillbridge-forensic-ai',
    generatedAt: new Date(),
  };
}

let fraudWorkerInterval = null;

function startFraudGuardWorker({ io = null, intervalMs = 60000 } = {}) {
  if (fraudWorkerInterval) return fraudWorkerInterval;
  fraudWorkerInterval = setInterval(() => {
    runFraudScanNow({ io }).catch(() => {
      // Non-fatal periodic sweep error
    });
  }, intervalMs);
  if (typeof fraudWorkerInterval.unref === 'function') {
    fraudWorkerInterval.unref();
  }
  return fraudWorkerInterval;
}

module.exports = {
  BYPASS_KEYWORD_PATTERNS,
  detectBypassKeywords,
  recalculateUserTrustScore,
  scanChatMessageForBypass,
  isZeroMinuteCompletion,
  runFraudScanNow,
  generateDisputeAiSummary,
  startFraudGuardWorker,
  setDisputeSummarizer,
  resetDisputeSummarizer,
};
