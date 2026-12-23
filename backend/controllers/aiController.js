const crypto = require('crypto');
const User = require('../models/User');
const Service = require('../models/Service');
const { getPlatformSettings } = require('../models/PlatformSetting');
const {
  resolveSmartSearch,
  normalizeTimeWindow,
  matchesTimeWindow,
} = require('../utils/smartSearch');
const {
  computeHomeHealthForCustomer,
  runPredictiveReminders,
  getProviderSparePartsForecast,
} = require('../utils/predictiveMaintenance');

const ALLOWED_CATEGORIES = [
  'Electrician',
  'Plumber',
  'AC Repair',
  'Carpenter',
  'Cleaner',
  'Painter',
  'Appliance Repair',
  'Tutor',
  'Remote Support',
];

const VOICE_ALLOWED_CATEGORIES = ['All', ...ALLOWED_CATEGORIES];

const DIAGNOSIS_PROMPT =
  'You are a professional home service assistant. Analyze this image of a household problem (electrical, plumbing, appliance, etc.). Identify the issue, suggest a temporary fix, estimate a fair repair cost in INR, and recommend the type of professional to book. ' +
  'Return ONLY a raw JSON object (no markdown fences) with these exact keys: ' +
  '{"isClear": boolean, "clarityReason": string, "problemName": string, "suggestedFix": string, "estimatedCostInr": string, "recommendedProfessional": one of ["Electrician","Plumber","AC Repair","Carpenter","Cleaner","Painter","Appliance Repair","Tutor"], "urgency": "Low"|"Medium"|"High"}. ' +
  'Set isClear to false with a short clarityReason if the image is too blurry, pitch dark, or does not show an identifiable home repair/service issue.';

let customAnalyzer = null;
let customCommandParser = null;

const setVisionAnalyzer = (fn) => {
  customAnalyzer = typeof fn === 'function' ? fn : null;
};

const resetVisionAnalyzer = () => {
  customAnalyzer = null;
};

const setCommandParser = (fn) => {
  customCommandParser = typeof fn === 'function' ? fn : null;
};

const resetCommandParser = () => {
  customCommandParser = null;
};

const normalizeRecommendedCategory = (rawCategory) => {
  const raw = String(rawCategory || '').trim();
  const exact = ALLOWED_CATEGORIES.find(
    (c) => c.toLowerCase() === raw.toLowerCase()
  );
  if (exact) return exact;

  const lower = raw.toLowerCase();
  if (/electric|wire|wiring|switch|socket|mcb|fan|breaker|power/.test(lower)) {
    return 'Electrician';
  }
  if (/plumb|pipe|leak|tap|faucet|sink|drain|toilet|water|geyser/.test(lower)) {
    return 'Plumber';
  }
  if (/ac|air condition|hvac|coolant|compressor|thermostat/.test(lower)) {
    return 'AC Repair';
  }
  if (/carpent|wood|door|hinge|furniture|cabinet|lock/.test(lower)) {
    return 'Carpenter';
  }
  if (/paint|wall|damp|crack|plaster|ceiling/.test(lower)) {
    return 'Painter';
  }
  if (/clean|stain|mold|sanit|pest/.test(lower)) {
    return 'Cleaner';
  }
  if (/appliance|fridge|refrigerator|washing|microwave|tv|oven/.test(lower)) {
    return 'Appliance Repair';
  }
  return 'Electrician';
};

const parseAiJson = (rawText) => {
  if (rawText && typeof rawText === 'object') return rawText;
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  return JSON.parse(cleaned);
};

const uploadTempToCloudinary = async (dataUri) => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    return { url: dataUri, publicId: null, storageProvider: 'memory' };
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const folder = 'skillbridge_ai_temp';
  const paramsToSign = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash('sha1').update(paramsToSign).digest('hex');

  const formBody = new URLSearchParams({
    file: dataUri,
    api_key: apiKey,
    timestamp: String(timestamp),
    folder,
    signature,
  });

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formBody.toString(),
    }
  );
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.error?.message || 'Temporary Cloudinary upload failed');
  }

  return {
    url: json.secure_url,
    publicId: json.public_id,
    storageProvider: 'cloudinary',
  };
};

const cleanupCloudinaryAsset = async (publicId) => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!publicId || !cloudName || !apiKey || !apiSecret) return;

  try {
    const timestamp = Math.floor(Date.now() / 1000);
    const paramsToSign = `public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
    const signature = crypto.createHash('sha1').update(paramsToSign).digest('hex');

    const body = new URLSearchParams({
      public_id: publicId,
      api_key: apiKey,
      timestamp: String(timestamp),
      signature,
    });

    await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
  } catch {
    // Non-fatal cleanup
  }
};

const callOpenAiVision = async ({ imageUrl }) => {
  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_VISION_MODEL || 'gpt-4o';

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      response_format: { type: 'json_object' },
      max_tokens: 450,
      messages: [
        { role: 'system', content: DIAGNOSIS_PROMPT },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'Analyze this household repair photo and return the JSON diagnosis.',
            },
            {
              type: 'image_url',
              image_url: { url: imageUrl, detail: 'high' },
            },
          ],
        },
      ],
    }),
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      payload.error?.message || `OpenAI Vision returned HTTP ${res.status}`
    );
  }
  const text = payload.choices?.[0]?.message?.content;
  return { raw: parseAiJson(text), provider: `openai:${model}` };
};

const callGeminiVision = async ({ base64Data, mimeType }) => {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_VISION_MODEL || 'gemini-1.5-pro';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: DIAGNOSIS_PROMPT },
            { inline_data: { mime_type: mimeType, data: base64Data } },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.2,
      },
    }),
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      payload.error?.message || `Gemini Vision returned HTTP ${res.status}`
    );
  }
  const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
  return { raw: parseAiJson(text), provider: `gemini:${model}` };
};

/**
 * @desc    Analyze household problem image using OpenAI (gpt-4o) or Gemini Vision
 * @route   POST /api/ai/diagnose
 * @access  Private (Customer / Authenticated)
 */
const diagnosePhoto = async (req, res) => {
  const uploadedFile =
    req.file || req.files?.image?.[0] || req.files?.photo?.[0] || null;

  if (!uploadedFile || !uploadedFile.buffer || uploadedFile.buffer.length === 0) {
    return res.status(400).json({
      code: 'MISSING_IMAGE',
      message: 'Please upload a household issue photo (JPG, PNG, or WebP) to diagnose.',
    });
  }

  const base64Data = uploadedFile.buffer.toString('base64');
  const mimeType = uploadedFile.mimetype || 'image/jpeg';
  const dataUri = `data:${mimeType};base64,${base64Data}`;

  let tempCloudinary = { url: dataUri, publicId: null, storageProvider: 'memory' };

  try {
    tempCloudinary = await uploadTempToCloudinary(dataUri);

    let aiOutcome;
    if (customAnalyzer) {
      aiOutcome = await customAnalyzer({
        imageUrl: tempCloudinary.url,
        base64Data,
        mimeType,
        storageProvider: tempCloudinary.storageProvider,
      });
    } else if (process.env.OPENAI_API_KEY) {
      aiOutcome = await callOpenAiVision({ imageUrl: tempCloudinary.url });
    } else if (process.env.GEMINI_API_KEY) {
      aiOutcome = await callGeminiVision({ base64Data, mimeType });
    } else {
      return res.status(503).json({
        code: 'AI_NOT_CONFIGURED',
        message:
          'AI Vision API key is not configured on the server yet. Add OPENAI_API_KEY or GEMINI_API_KEY to enable live photo diagnosis.',
      });
    }

    const raw = parseAiJson(aiOutcome?.raw || aiOutcome);
    if (!raw || typeof raw !== 'object') {
      return res.status(502).json({
        code: 'INVALID_AI_RESPONSE',
        message: 'AI service returned an unexpected format. Please try again.',
      });
    }

    if (raw.isClear === false) {
      return res.status(422).json({
        code: 'UNCLEAR_IMAGE',
        message:
          raw.clarityReason ||
          'The uploaded photo appears blurry or unclear. Please take a sharper, well-lit close-up photo.',
      });
    }

    const problemName = String(raw.problemName || '').trim();
    const suggestedFix = String(raw.suggestedFix || '').trim();
    const estimatedCostInr = String(raw.estimatedCostInr || '').trim();
    if (!problemName || !suggestedFix || !estimatedCostInr) {
      return res.status(502).json({
        code: 'INCOMPLETE_AI_RESPONSE',
        message: 'Could not identify the problem clearly from this image. Please try another angle.',
      });
    }

    return res.status(200).json({
      diagnosis: {
        problemName,
        suggestedFix,
        estimatedCostInr,
        recommendedProfessional: normalizeRecommendedCategory(
          raw.recommendedProfessional
        ),
        urgency: ['Low', 'Medium', 'High'].includes(raw.urgency)
          ? raw.urgency
          : 'Medium',
      },
      meta: {
        visionProvider: aiOutcome?.provider || 'vision-api',
        imageStorage: tempCloudinary.storageProvider,
      },
    });
  } catch (error) {
    return res.status(502).json({
      code: 'AI_API_ERROR',
      message:
        error?.message ||
        'AI Vision analysis failed. Please check image clarity and try again.',
    });
  } finally {
    if (tempCloudinary.publicId) {
      await cleanupCloudinaryAsset(tempCloudinary.publicId);
    }
  }
};

const VOICE_COMMAND_PROMPT =
  'You are an intelligent multilingual voice assistant for SkillBridge (a local home & remote services marketplace). ' +
  'Understand natural English, Hindi (Devanagari), or Hinglish user commands such as "Raat ke liye ek electrician chahiye", "Find a plumber for tomorrow morning", or "Book Ramesh Kumar". ' +
  'Return ONLY a raw JSON object (no markdown fences) with these exact keys: ' +
  '{"category": one of ["All","Electrician","Plumber","AC Repair","Carpenter","Cleaner","Painter","Appliance Repair","Tutor","Remote Support"], ' +
  '"time": one of ["Morning","Afternoon","Evening","Night","Any"], ' +
  '"action": one of ["Search","Book","Clear"], ' +
  '"emergency": boolean, ' +
  '"serviceType": "Physical" | "Remote Support" | null, ' +
  '"providerName": string | null, ' +
  '"detectedLanguage": "hi" | "en", ' +
  '"searchQuery": string}. ' +
  'Rules: map Hindi/Hinglish/symptom words (e.g., bijli/fan/wiring -> Electrician, nal/pipe/paani -> Plumber, raat/tonight -> time:"Night", shaam -> time:"Evening", subah -> time:"Morning", urgent/emergency -> emergency:true, video/remote -> Remote Support). Set providerName only if a specific person name appears.';

const normalizeVoiceCategory = (rawCategory, commandText = '') => {
  const raw = String(rawCategory || '').trim();
  const exact = VOICE_ALLOWED_CATEGORIES.find(
    (c) => c.toLowerCase() === raw.toLowerCase()
  );
  if (exact) return exact;

  const combined = `${raw} ${commandText}`.toLowerCase();
  if (/remote|video\s*call|online\s*consult|distant|remote\s*support/.test(combined)) {
    return 'Remote Support';
  }
  const smart = resolveSmartSearch(combined);
  if (smart.mappedCategory && ALLOWED_CATEGORIES.includes(smart.mappedCategory)) {
    return smart.mappedCategory;
  }
  return 'All';
};

/**
 * Deterministic multilingual (English / Hindi / Hinglish) NLP fallback parser.
 */
const parseVoiceCommandLocally = (commandText, preferredLang = 'auto') => {
  const raw = String(commandText || '').trim();
  const lower = raw.toLowerCase();

  const hasDevanagari = /[\u0900-\u097F]/.test(raw);
  const hasHinglish =
    /\b(chahiye|chaiye|ke liye|raat|subah|shaam|dopahar|karo|dikhao|dhundho|bijli|nal|paani|ek|abhi|baje|kal|aaj|book kar|madad)\b/i.test(
      lower
    );
  const detectedLanguage =
    preferredLang === 'hi' || preferredLang === 'hi-IN'
      ? 'hi'
      : hasDevanagari || hasHinglish
      ? 'hi'
      : 'en';

  const emergency = /\b(emergency|urgent|immediately|right now|asap|turant|abhi|jaldi|तुरंत|इमरजेंसी|अभी)\b/i.test(
    lower
  );

  let time = 'Any';
  if (/(\braat\b|tonight|night|midnight|late|after\s*8|10\s*pm|11\s*pm|रात)/i.test(raw)) {
    time = 'Night';
  } else if (/(\bshaam\b|evening|6\s*pm|7\s*pm|शाम)/i.test(raw)) {
    time = 'Evening';
  } else if (/(\bdopahar\b|afternoon|noon|2\s*pm|3\s*pm|4\s*pm|दोपहर)/i.test(raw)) {
    time = 'Afternoon';
  } else if (/(\bsubah\b|morning|9\s*am|10\s*am|11\s*am|सुबह)/i.test(raw)) {
    time = 'Morning';
  }

  let action = 'Search';
  if (/\b(reset|clear filter|show all|sab dikhao|clear search)\b/i.test(lower)) {
    action = 'Clear';
  } else if (/\b(book|schedule|hire|reserve|बुक)\b/i.test(raw)) {
    action = 'Book';
  }

  let category = 'All';
  let serviceType = null;

  if (/\b(remote|video call|video consult|online call|remote support)\b/i.test(lower)) {
    category = 'Remote Support';
    serviceType = 'Remote Support';
  } else if (/इलेक्ट्रिशियन|बिजली|\b(electrician|bijli|bijliwala|fan|wiring|switch|mcb|inverter|fuse|light)\b/i.test(raw)) {
    category = 'Electrician';
  } else if (/प्लंबर|नल|पानी|\b(plumber|plumbing|pipe|leak|tap|faucet|nal|sink|drain|toilet|geyser)\b/i.test(raw)) {
    category = 'Plumber';
  } else if (/एसी|\b(ac|air\s*conditioner|cooling|compressor|hvac)\b/i.test(raw)) {
    category = 'AC Repair';
  } else if (/बढ़ई|\b(carpenter|wood|door|lock|hinge|furniture|wardrobe)\b/i.test(raw)) {
    category = 'Carpenter';
  } else if (/सफाई|\b(cleaner|cleaning|maid|sofa|carpet|sanitiz)\b/i.test(raw)) {
    category = 'Cleaner';
  } else if (/पेंटर|\b(painter|paint|painting|whitewash|wall)\b/i.test(raw)) {
    category = 'Painter';
  } else if (/\b(appliance|fridge|refrigerator|washing\s*machine|microwave|tv|oven|ro)\b/i.test(lower)) {
    category = 'Appliance Repair';
  } else if (/ट्यूटर|\b(tutor|tuition|teacher|math|maths|physics|chemistry|coding|study)\b/i.test(raw)) {
    category = 'Tutor';
  }

  const nameMatch =
    raw.match(/\bbook\s+(?:with\s+)?([a-z]+(?:\s+[a-z]+)?)/i) ||
    raw.match(/([a-z]+(?:\s+[a-z]+)?)\s+ko\s+book/i);
  const candidateName = nameMatch?.[1]?.trim() || '';
  const genericWords = new Set([
    'a',
    'an',
    'the',
    'first',
    'top',
    'best',
    'one',
    'now',
    'today',
    'tonight',
    'electrician',
    'plumber',
    'carpenter',
    'cleaner',
    'painter',
    'tutor',
    'ac',
    'service',
    'provider',
    'ek',
  ]);
  const providerName =
    candidateName && !genericWords.has(candidateName.toLowerCase())
      ? candidateName
      : null;

  return {
    category,
    time,
    action,
    emergency,
    serviceType,
    providerName,
    detectedLanguage,
    searchQuery: providerName || (category !== 'All' ? category : raw),
    parserSource: 'local-nlp',
  };
};

const callOpenAiVoiceParser = async ({ command, language }) => {
  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_TEXT_MODEL || 'gpt-4o-mini';

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      response_format: { type: 'json_object' },
      max_tokens: 220,
      temperature: 0.1,
      messages: [
        { role: 'system', content: VOICE_COMMAND_PROMPT },
        {
          role: 'user',
          content: `Language hint: ${language || 'auto'}. Voice transcript: "${command}"`,
        },
      ],
    }),
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload.error?.message || `OpenAI returned HTTP ${res.status}`);
  }
  return {
    raw: parseAiJson(payload.choices?.[0]?.message?.content),
    provider: `openai:${model}`,
  };
};

const callGeminiVoiceParser = async ({ command, language }) => {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_TEXT_MODEL || 'gemini-2.0-flash';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              text: `${VOICE_COMMAND_PROMPT}\nLanguage hint: ${
                language || 'auto'
              }\nVoice transcript: "${command}"`,
            },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.1,
      },
    }),
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload.error?.message || `Gemini returned HTTP ${res.status}`);
  }
  return {
    raw: parseAiJson(payload.candidates?.[0]?.content?.parts?.[0]?.text),
    provider: `gemini:${model}`,
  };
};

const buildVoiceReplyText = ({ category, time, count, lang, action, emergency }) => {
  const isHindi = lang === 'hi';
  const timeLabelsEn = {
    Night: 'for tonight',
    Evening: 'for this evening',
    Afternoon: 'for this afternoon',
    Morning: 'for this morning',
    Any: '',
  };
  const timeLabelsHi = {
    Night: 'आज रात के लिए',
    Evening: 'आज शाम के लिए',
    Afternoon: 'दोपहर के लिए',
    Morning: 'सुबह के लिए',
    Any: '',
  };

  if (action === 'Clear') {
    return isHindi
      ? 'फ़िल्टर हटा दिए गए हैं। अब सभी उपलब्ध सेवा प्रदाता दिख रहे हैं।'
      : 'Cleared all filters. Showing all available providers near you.';
  }

  const catSingular = category === 'All' ? 'service provider' : category.toLowerCase();
  const catPlural =
    category === 'All'
      ? 'service providers'
      : category.endsWith('s')
      ? category.toLowerCase()
      : `${category.toLowerCase()}s`;

  if (count === 0) {
    const windowEn = timeLabelsEn[time] ? ` ${timeLabelsEn[time]}` : '';
    const windowHi = timeLabelsHi[time] ? ` ${timeLabelsHi[time]}` : '';
    return isHindi
      ? `माफ़ कीजिए, अभी${windowHi} कोई ${category === 'All' ? 'सेवा प्रदाता' : category} उपलब्ध नहीं मिला।`
      : `I couldn't find any ${catPlural} available${windowEn}. Try expanding your distance or clearing the time filter.`;
  }

  if (action === 'Book') {
    return isHindi
      ? `${count} ${category === 'All' ? 'प्रदाता' : category} मिले हैं। बुकिंग फॉर्म खोला जा रहा है।`
      : `Sure, I found ${count} matching ${count === 1 ? catSingular : catPlural} and opened booking for you.`;
  }

  if (isHindi) {
    const windowHi = timeLabelsHi[time] ? `${timeLabelsHi[time]} ` : '';
    const emergencyNote = emergency ? 'इमरजेंसी ' : '';
    return `ज़रूर, ${windowHi}${count} ${emergencyNote}${
      category === 'All' ? 'सेवा प्रदाता' : category
    } उपलब्ध हैं। आप किसे बुक करना चाहेंगे?`;
  }

  const windowEn = timeLabelsEn[time] ? ` ${timeLabelsEn[time]}` : '';
  const emergencyNote = emergency ? 'emergency ' : '';
  return `Sure, I found ${count} ${emergencyNote}${
    count === 1 ? catSingular : catPlural
  } available${windowEn}. Which one would you like to book?`;
};

const countMatchingProvidersForIntent = async ({
  category,
  time,
  emergency,
  providerName,
}) => {
  try {
    const settings = await getPlatformSettings();
    const userFilter = {
      role: 'provider',
      isVerified: true,
      isAvailable: { $ne: false },
    };
    if (settings.requireKycForServices) {
      userFilter.$or = [{ kycStatus: 'Verified' }, { isIdentityVerified: true }];
    }
    if (emergency) {
      userFilter.isEmergencyAvailable = true;
    }

    const serviceQuery = {};
    if (category && category !== 'All' && category !== 'Remote Support') {
      serviceQuery.category = new RegExp(`^${category}$`, 'i');
    }

    const [providersList, servicesList] = await Promise.all([
      User.find(userFilter).select(
        'name isEmergencyAvailable availabilityStartHour availabilityEndHour availableTimeSlots'
      ),
      Service.find(serviceQuery).select('provider category availableTimeSlots availabilityStartHour availabilityEndHour isEmergencyAvailable remoteConsultationEnabled'),
    ]);

    const providerMap = new Map(providersList.map((p) => [p._id.toString(), p]));
    const matchedProviders = [];
    const seenIds = new Set();

    for (const svc of servicesList) {
      const prov = providerMap.get(svc.provider.toString());
      if (!prov || seenIds.has(prov._id.toString())) continue;

      if (providerName && !prov.name.toLowerCase().includes(providerName.toLowerCase())) {
        continue;
      }

      if (category === 'Remote Support' && svc.remoteConsultationEnabled === false) {
        continue;
      }

      const candidateSchedule = {
        availabilityStartHour: svc.availabilityStartHour ?? prov.availabilityStartHour ?? 9,
        availabilityEndHour: svc.availabilityEndHour ?? prov.availabilityEndHour ?? 18,
        availableTimeSlots:
          Array.isArray(svc.availableTimeSlots) && svc.availableTimeSlots.length > 0
            ? svc.availableTimeSlots
            : prov.availableTimeSlots || [],
        isEmergencyAvailable: Boolean(prov.isEmergencyAvailable || svc.isEmergencyAvailable),
      };

      if (!matchesTimeWindow(candidateSchedule, time)) continue;

      seenIds.add(prov._id.toString());
      matchedProviders.push({ id: prov._id.toString(), name: prov.name, category: svc.category });
    }

    return { count: matchedProviders.length, preview: matchedProviders.slice(0, 5) };
  } catch {
    return { count: 0, preview: [] };
  }
};

/**
 * @desc    Parse natural voice search/booking command (Hindi/English) via LLM + fallback NLP
 * @route   POST /api/ai/process-command
 * @access  Public
 */
const processVoiceCommand = async (req, res) => {
  try {
    const command = String(req.body?.command || req.body?.text || '').trim();
    const language = String(req.body?.language || 'auto').trim();

    if (!command || command.length < 2) {
      return res.status(400).json({
        code: 'EMPTY_COMMAND',
        message: 'Please speak or enter a voice command first.',
      });
    }

    const localFallback = parseVoiceCommandLocally(command, language);
    let parsedRaw = localFallback;
    let parserProvider = 'local-nlp';

    if (customCommandParser) {
      const outcome = await customCommandParser({ command, language });
      parsedRaw = parseAiJson(outcome?.raw || outcome);
      parserProvider = outcome?.provider || 'custom-parser';
    } else if (process.env.GEMINI_API_KEY) {
      try {
        const outcome = await callGeminiVoiceParser({ command, language });
        parsedRaw = outcome.raw;
        parserProvider = outcome.provider;
      } catch {
        parsedRaw = localFallback;
        parserProvider = 'local-nlp-fallback';
      }
    } else if (process.env.OPENAI_API_KEY) {
      try {
        const outcome = await callOpenAiVoiceParser({ command, language });
        parsedRaw = outcome.raw;
        parserProvider = outcome.provider;
      } catch {
        parsedRaw = localFallback;
        parserProvider = 'local-nlp-fallback';
      }
    }

    const category = normalizeVoiceCategory(parsedRaw?.category, command);
    const time = normalizeTimeWindow(parsedRaw?.time || localFallback.time);
    const action = ['Search', 'Book', 'Clear'].includes(parsedRaw?.action)
      ? parsedRaw.action
      : localFallback.action;
    const emergency =
      typeof parsedRaw?.emergency === 'boolean'
        ? parsedRaw.emergency
        : localFallback.emergency;
    const detectedLanguage =
      language === 'hi' || language === 'hi-IN'
        ? 'hi'
        : language === 'en' || language === 'en-IN' || language === 'en-US'
        ? 'en'
        : ['hi', 'en'].includes(parsedRaw?.detectedLanguage)
        ? parsedRaw.detectedLanguage
        : localFallback.detectedLanguage;

    const intent = {
      category,
      time,
      action,
      emergency,
      serviceType:
        parsedRaw?.serviceType ||
        (category === 'Remote Support' ? 'Remote Support' : null),
      providerName: parsedRaw?.providerName || localFallback.providerName || null,
      detectedLanguage,
      searchQuery: parsedRaw?.searchQuery || localFallback.searchQuery,
    };

    const { count, preview } = await countMatchingProvidersForIntent(intent);
    const replyText = buildVoiceReplyText({
      category: intent.category,
      time: intent.time,
      count,
      lang: intent.detectedLanguage,
      action: intent.action,
      emergency: intent.emergency,
    });

    return res.status(200).json({
      command,
      intent,
      matchedCount: count,
      matchedProvidersPreview: preview,
      replyText,
      speechLang: intent.detectedLanguage === 'hi' ? 'hi-IN' : 'en-IN',
      meta: { parserProvider },
    });
  } catch (error) {
    return res.status(500).json({
      code: 'VOICE_PARSE_ERROR',
      message: error.message || 'Unable to process voice command.',
    });
  }
};

/**
 * @desc    Compute Home Health lifecycle & Linear Regression service forecasts for Customer
 * @route   GET /api/ai/home-health
 * @access  Private (Customer)
 */
const getHomeHealth = async (req, res) => {
  try {
    const usageOverrides = {
      RO: req.query.RO,
      AC: req.query.AC,
      Plumbing: req.query.Plumbing,
      Electrical: req.query.Electrical,
    };
    const healthData = await computeHomeHealthForCustomer(req.user._id, usageOverrides);
    return res.status(200).json(healthData);
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to compute Home Health metrics',
    });
  }
};

/**
 * @desc    Run automated Smart Reminder check (1 week before predicted failure / <30% health)
 * @route   POST /api/ai/predictive-reminders
 * @access  Private
 */
const triggerPredictiveReminders = async (req, res) => {
  try {
    const targetCustomerId = req.user.role === 'customer' ? req.user._id : null;
    const outcome = await runPredictiveReminders({
      io: req.app.get('io'),
      targetCustomerId,
    });
    return res.status(200).json({
      message:
        outcome.sentCount > 0
          ? `Dispatched ${outcome.sentCount} Early-Bird Smart Reminder(s)!`
          : 'All upcoming predictive reminders were already delivered.',
      ...outcome,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to dispatch predictive reminders',
    });
  }
};

/**
 * @desc    Provider AI Spare Parts & Regional Demand Forecast
 * @route   GET /api/ai/spare-parts-forecast
 * @access  Private (Provider / Admin)
 */
const getSparePartsForecast = async (req, res) => {
  try {
    const forecast = await getProviderSparePartsForecast(req.user._id);
    return res.status(200).json(forecast);
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to compute spare parts forecast',
    });
  }
};

module.exports = {
  diagnosePhoto,
  processVoiceCommand,
  parseVoiceCommandLocally,
  getHomeHealth,
  triggerPredictiveReminders,
  getSparePartsForecast,
  setVisionAnalyzer,
  resetVisionAnalyzer,
  setCommandParser,
  resetCommandParser,
  normalizeRecommendedCategory,
  DIAGNOSIS_PROMPT,
  VOICE_COMMAND_PROMPT,
};
