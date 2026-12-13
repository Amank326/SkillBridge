/**
 * Smart Category Search & Availability Slot Utilities
 * Maps everyday user problems/phrases (e.g., "Fan repair", "pipe burst")
 * to canonical SkillBridge service categories.
 */

const ALLOWED_TIME_SLOTS = [
  { label: '09:00 AM - 11:00 AM', startHour: 9, endHour: 11 },
  { label: '11:00 AM - 01:00 PM', startHour: 11, endHour: 13 },
  { label: '02:00 PM - 04:00 PM', startHour: 14, endHour: 16 },
  { label: '04:00 PM - 06:00 PM', startHour: 16, endHour: 18 },
  { label: '06:00 PM - 08:00 PM', startHour: 18, endHour: 20 },
  { label: '10:00 PM - 12:00 AM', startHour: 22, endHour: 24 },
];

const CATEGORY_KEYWORD_MAP = {
  Electrician: [
    'fan',
    'fan repair',
    'ceiling fan',
    'wiring',
    'switch',
    'switchboard',
    'socket',
    'mcb',
    'breaker',
    'fuse',
    'inverter',
    'power cut',
    'short circuit',
    'light',
    'bulb',
    'tube light',
    'voltage',
    'earthing',
    'electric',
    'electrical',
    'bijli',
  ],
  Plumber: [
    'pipe',
    'pipe burst',
    'pipe leak',
    'leakage',
    'leak',
    'tap',
    'faucet',
    'sink',
    'drain',
    'drainage',
    'clog',
    'blocked',
    'toilet',
    'flush',
    'bathroom',
    'water tank',
    'geyser pipe',
    'plumbing',
    'nal',
    'water leak',
  ],
  'AC Repair': [
    'ac',
    'air conditioner',
    'ac repair',
    'cooling',
    'not cooling',
    'gas refill',
    'compressor',
    'split ac',
    'window ac',
    'ac service',
    'duct',
    'hvac',
  ],
  Tutor: [
    'tutor',
    'tuition',
    'math',
    'maths',
    'mathematics',
    'physics',
    'chemistry',
    'science',
    'coding',
    'python',
    'homework',
    'exam',
    'study',
    'teacher',
    'coaching',
    'class',
  ],
  Carpenter: [
    'carpenter',
    'wood',
    'door',
    'lock',
    'hinge',
    'furniture',
    'bed',
    'wardrobe',
    'cupboard',
    'table',
    'chair',
    'shelf',
    'cabinet',
    'plywood',
    'window frame',
  ],
  Cleaner: [
    'clean',
    'cleaning',
    'house cleaning',
    'deep clean',
    'maid',
    'sofa',
    'carpet',
    'sanitization',
    'bathroom cleaning',
    'kitchen cleaning',
    'dust',
    'sweep',
    'mop',
  ],
  Painter: [
    'paint',
    'painter',
    'painting',
    'wall',
    'whitewash',
    'primer',
    'waterproof',
    'putty',
    'texture',
    'exterior paint',
    'interior paint',
  ],
  'Appliance Repair': [
    'appliance',
    'fridge',
    'refrigerator',
    'washing machine',
    'microwave',
    'oven',
    'tv',
    'television',
    'geyser',
    'ro',
    'water purifier',
    'mixer',
    'induction',
  ],
};

/**
 * Resolves a free-text user search query to matching SkillBridge categories.
 * Checks multi-word phrase matches before single-token matches.
 */
function resolveSmartSearch(rawQuery) {
  const normalized = String(rawQuery || '')
    .trim()
    .toLowerCase();
  if (!normalized) {
    return { originalTerm: '', mappedCategory: null, matchedCategories: [] };
  }

  const scores = new Map();

  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORD_MAP)) {
    let score = 0;

    if (category.toLowerCase().includes(normalized) || normalized.includes(category.toLowerCase())) {
      score += 10;
    }

    for (const kw of keywords) {
      if (normalized === kw) {
        score += 10;
      } else if (normalized.includes(kw)) {
        // Prefer longer phrase matches like "fan repair" over single-token partial overlap
        score += kw.includes(' ') ? 6 : 3;
      } else {
        const queryTokens = normalized.split(/\s+/).filter((t) => t.length >= 2);
        for (const tok of queryTokens) {
          if (kw.includes(tok) || tok.includes(kw)) {
            score += 1;
          }
        }
      }
    }

    if (score > 0) {
      scores.set(category, score);
    }
  }

  const sorted = [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([category]) => category);

  return {
    originalTerm: normalized,
    mappedCategory: sorted[0] || null,
    matchedCategories: sorted,
  };
}

/**
 * Computes valid time slot labels inside a [startHour, endHour] availability window.
 */
function computeSlotsForHours(startHour = 9, endHour = 18) {
  const start = Number(startHour);
  const end = Number(endHour);
  const slots = ALLOWED_TIME_SLOTS.filter(
    (s) => s.startHour >= start && s.endHour <= end
  ).map((s) => s.label);

  return slots.length > 0 ? slots : [ALLOWED_TIME_SLOTS[0].label];
}

module.exports = {
  ALLOWED_TIME_SLOTS,
  CATEGORY_KEYWORD_MAP,
  resolveSmartSearch,
  computeSlotsForHours,
};
