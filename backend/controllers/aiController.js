const crypto = require('crypto');

const ALLOWED_CATEGORIES = [
  'Electrician',
  'Plumber',
  'AC Repair',
  'Carpenter',
  'Cleaner',
  'Painter',
  'Appliance Repair',
  'Tutor',
];

const DIAGNOSIS_PROMPT =
  'You are a professional home service assistant. Analyze this image of a household problem (electrical, plumbing, appliance, etc.). Identify the issue, suggest a temporary fix, estimate a fair repair cost in INR, and recommend the type of professional to book. ' +
  'Return ONLY a raw JSON object (no markdown fences) with these exact keys: ' +
  '{"isClear": boolean, "clarityReason": string, "problemName": string, "suggestedFix": string, "estimatedCostInr": string, "recommendedProfessional": one of ["Electrician","Plumber","AC Repair","Carpenter","Cleaner","Painter","Appliance Repair","Tutor"], "urgency": "Low"|"Medium"|"High"}. ' +
  'Set isClear to false with a short clarityReason if the image is too blurry, pitch dark, or does not show an identifiable home repair/service issue.';

let customAnalyzer = null;

const setVisionAnalyzer = (fn) => {
  customAnalyzer = typeof fn === 'function' ? fn : null;
};

const resetVisionAnalyzer = () => {
  customAnalyzer = null;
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

module.exports = {
  diagnosePhoto,
  setVisionAnalyzer,
  resetVisionAnalyzer,
  normalizeRecommendedCategory,
  DIAGNOSIS_PROMPT,
};
