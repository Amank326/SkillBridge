const {
  getQuickAddOnsForCategory,
  getSmartSuggestionsForUser,
  runDormantUserRecovery,
  computeServiceCorrelationMatrix,
} = require('../utils/recommendations');
const { getAreaTrending24h } = require('../utils/redisClient');

// GET /api/recommendations/for-you
const getPersonalizedFeed = async (req, res) => {
  try {
    const { pincode = '', address = '' } = req.query;
    const data = await getSmartSuggestionsForUser({
      user: req.user,
      pincode,
      address,
    });
    return res.status(200).json(data);
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to compute smart recommendations',
    });
  }
};

// GET /api/recommendations/addons/:category
const getCheckoutAddOns = async (req, res) => {
  try {
    const category = decodeURIComponent(req.params.category || 'Default');
    const addOns = getQuickAddOnsForCategory(category);
    return res.status(200).json({ category, addOns });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to load checkout add-ons',
    });
  }
};

// GET /api/recommendations/trending
const getTrendingAreaFeed = async (req, res) => {
  try {
    const { pincode = '', address = '' } = req.query;
    const trending = await getAreaTrending24h({ pincode, address, limit: 5 });
    return res.status(200).json(trending);
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to fetch area trending services',
    });
  }
};

// GET /api/recommendations/correlation-matrix (Admin)
const getCorrelationMatrix = async (req, res) => {
  try {
    const matrix = await computeServiceCorrelationMatrix();
    return res.status(200).json(matrix);
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to build service correlation matrix',
    });
  }
};

// POST /api/recommendations/dormant-recovery (Admin)
const triggerDormantRecovery = async (req, res) => {
  try {
    const dormantDays = Math.max(1, Number(req.body?.dormantDays || 30));
    const io = req.app.get('io');
    const outcome = await runDormantUserRecovery({ io, dormantDays });
    return res.status(200).json({
      message:
        outcome.recoveredCount > 0
          ? `Sent 15% re-engagement offers to ${outcome.recoveredCount} dormant customer(s).`
          : 'No newly dormant (30+ days) customers matched right now.',
      ...outcome,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to execute dormant user recovery',
    });
  }
};

module.exports = {
  getPersonalizedFeed,
  getCheckoutAddOns,
  getTrendingAreaFeed,
  getCorrelationMatrix,
  triggerDormantRecovery,
};
