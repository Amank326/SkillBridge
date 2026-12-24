const Redis = require('ioredis');
const Booking = require('../models/Booking');

let redis = null;
let redisReady = false;

// In-memory 24h fallback map: key -> Map(category -> [{ ts }])
const memoryTrendStore = new Map();

const extractAreaKey = (address = '', explicitPincode = '') => {
  const pinMatch = String(explicitPincode || address || '').match(/\b(\d{6})\b/);
  if (pinMatch) return pinMatch[1];

  const raw = String(address || '').trim();
  if (!raw) return '490001';
  const parts = raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  const candidate = parts.length >= 2 ? parts[parts.length - 1] : raw;
  return candidate.replace(/[^a-zA-Z0-9\s-]/g, '').trim().slice(0, 24) || 'Bhilai';
};

const getRedisInstance = () => {
  if (redis || !process.env.REDIS_URL || process.env.NODE_ENV === 'test') {
    return redis;
  }
  try {
    redis = new Redis(process.env.REDIS_URL, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      lazyConnect: true,
      retryStrategy: () => null,
    });
    redis.on('ready', () => {
      redisReady = true;
    });
    redis.on('error', () => {
      redisReady = false;
    });
    redis.connect().catch(() => {
      redisReady = false;
    });
  } catch {
    redisReady = false;
  }
  return redis;
};

/**
 * Record a booking category in the 24h regional Trending store (Redis Sorted Set + fallback cache).
 */
const trackAreaBookingTrend = async ({ address = '', pincode = '', category }) => {
  if (!category) return;
  const areaKey = extractAreaKey(address, pincode);
  const normalizedCat = String(category).trim();
  const now = Date.now();

  if (!memoryTrendStore.has(areaKey)) {
    memoryTrendStore.set(areaKey, new Map());
  }
  const catMap = memoryTrendStore.get(areaKey);
  const entries = (catMap.get(normalizedCat) || []).filter((ts) => now - ts <= 86400000);
  entries.push(now);
  catMap.set(normalizedCat, entries);

  const client = getRedisInstance();
  if (client && redisReady) {
    try {
      const redisKey = `trending:area:${areaKey.toLowerCase()}:24h`;
      await client.zincrby(redisKey, 1, normalizedCat);
      await client.expire(redisKey, 86400);
    } catch {
      // Fallback already populated
    }
  }
};

/**
 * Return the top booked categories in the user's pincode / area over the last 24 hours.
 */
const getAreaTrending24h = async ({ address = '', pincode = '', limit = 4 } = {}) => {
  const areaKey = extractAreaKey(address, pincode);
  const redisKey = `trending:area:${areaKey.toLowerCase()}:24h`;

  const client = getRedisInstance();
  if (client && redisReady) {
    try {
      const zResult = await client.zrevrange(redisKey, 0, limit - 1, 'WITHSCORES');
      if (Array.isArray(zResult) && zResult.length > 0) {
        const items = [];
        for (let i = 0; i < zResult.length; i += 2) {
          items.push({ category: zResult[i], count: Number(zResult[i + 1] || 0) });
        }
        return { areaKey, backend: 'Redis (Sorted Set 24h)', items };
      }
    } catch {
      // Fall through to memory / MongoDB aggregation
    }
  }

  // Check in-memory 24h store first
  const memMap = memoryTrendStore.get(areaKey);
  const now = Date.now();
  if (memMap && memMap.size > 0) {
    const items = [];
    for (const [cat, timestamps] of memMap.entries()) {
      const recent = timestamps.filter((ts) => now - ts <= 86400000);
      if (recent.length > 0) {
        items.push({ category: cat, count: recent.length });
      }
    }
    items.sort((a, b) => b.count - a.count);
    if (items.length > 0) {
      return {
        areaKey,
        backend: process.env.REDIS_URL && redisReady ? 'Redis' : 'Redis-Compatible 24h Cache',
        items: items.slice(0, limit),
      };
    }
  }

  // Fallback aggregation from last 24 hours in MongoDB (matching pincode/area or platform-wide 24h)
  const since24h = new Date(Date.now() - 86400000);
  const escaped = areaKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let agg = await Booking.aggregate([
    {
      $match: {
        createdAt: { $gte: since24h },
        $or: [
          { pincode: areaKey },
          { address: new RegExp(escaped, 'i') },
        ],
      },
    },
    { $group: { _id: '$serviceCategory', count: { $sum: 1 } } },
    { $sort: { count: -1 } },
    { $limit: limit },
  ]);

  if (!agg.length) {
    agg = await Booking.aggregate([
      { $match: { createdAt: { $gte: since24h } } },
      { $group: { _id: '$serviceCategory', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: limit },
    ]);
  }

  return {
    areaKey,
    backend: redisReady ? 'Redis + MongoDB 24h' : '24h Cache + MongoDB',
    items: agg.map((row) => ({ category: row._id, count: row.count })),
  };
};

module.exports = {
  extractAreaKey,
  trackAreaBookingTrend,
  getAreaTrending24h,
};
