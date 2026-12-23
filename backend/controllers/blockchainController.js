const BlockchainBlock = require('../models/BlockchainBlock');
const User = require('../models/User');
const Service = require('../models/Service');
const {
  ESCROW_CONTRACT_ADDRESS,
  ESCROW_CONTRACT_RULE,
  mintDidForProvider,
  verifyChainIntegrity,
} = require('../utils/blockchain');

/**
 * @desc    Public anonymized ledger feed for the /transparency portal
 * @route   GET /api/blockchain/public
 * @access  Public (Zero PII exposed)
 */
const getPublicTransparencyLedger = async (req, res) => {
  try {
    const { eventType = 'All', limit = 40 } = req.query;
    const filter = {};
    if (eventType && eventType !== 'All') {
      filter.eventType = eventType;
    }

    const numericLimit = Math.min(100, Math.max(5, Number(limit) || 40));

    const [blocks, integrity, verifiedProvidersCount, escrowCount, reviewCount] =
      await Promise.all([
        BlockchainBlock.find(filter)
          .select('blockIndex eventType summary city category previousHash blockHash txHash blockTimestamp createdAt')
          .sort({ blockIndex: -1 })
          .limit(numericLimit)
          .lean(),
        verifyChainIntegrity(),
        User.countDocuments({ role: 'provider', isVerified: true }),
        BlockchainBlock.countDocuments({ eventType: 'SMART_CONTRACT_ESCROW' }),
        BlockchainBlock.countDocuments({ eventType: 'REVIEW' }),
      ]);

    return res.status(200).json({
      portalName: 'SkillBridge Public Trust Ledger',
      smartContract: {
        address: ESCROW_CONTRACT_ADDRESS,
        rule: ESCROW_CONTRACT_RULE,
      },
      integrity: {
        status: integrity.status,
        isCompromised: integrity.isCompromised,
        totalBlocks: integrity.totalBlocks,
        checkedReviews: integrity.checkedReviews,
        verifiedAt: integrity.verifiedAt,
      },
      metrics: {
        totalBlocks: integrity.totalBlocks,
        verifiedProvidersCount,
        escrowAutoPayouts: escrowCount,
        immutableReviews: reviewCount,
      },
      blocks,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to load public transparency ledger',
    });
  }
};

/**
 * @desc    Admin cryptographic integrity audit across the entire chain & MongoDB reviews
 * @route   GET /api/blockchain/verify
 * @access  Private (Admin)
 */
const verifyBlockchainIntegrity = async (req, res) => {
  try {
    const result = await verifyChainIntegrity();
    return res.status(200).json(result);
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to verify blockchain integrity',
    });
  }
};

/**
 * @desc    Get Decentralized Skill Identity (DID) certificate for a verified provider
 * @route   GET /api/blockchain/did/:providerId
 * @access  Public
 */
const getProviderDidCertificate = async (req, res) => {
  try {
    const provider = await User.findOne({
      _id: req.params.providerId,
      role: 'provider',
    })
      .select('name isVerified isIdentityVerified kycStatus kycVerifiedAt addressText didCertificate')
      .lean();

    if (!provider) {
      return res.status(404).json({ message: 'Provider not found' });
    }

    return res.status(200).json({
      providerName: provider.name,
      isVerified: provider.isVerified,
      didCertificate: provider.didCertificate || null,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to load DID certificate',
    });
  }
};

/**
 * @desc    Idempotently mint DID NFT certificates for verified providers who don't have one yet
 * @route   POST /api/blockchain/sync-dids
 * @access  Private (Admin)
 */
const syncVerifiedDids = async (req, res) => {
  try {
    const providers = await User.find({
      role: 'provider',
      isVerified: true,
      $or: [
        { 'didCertificate.txHash': { $exists: false } },
        { 'didCertificate.txHash': '' },
      ],
    });

    if (!providers.length) {
      return res.status(200).json({
        message: 'All verified providers already have Decentralized Skill Identity certificates.',
        mintedCount: 0,
      });
    }

    const services = await Service.find({
      provider: { $in: providers.map((p) => p._id) },
    })
      .select('provider category')
      .lean();
    const catByProvider = new Map(services.map((s) => [s.provider.toString(), s.category]));

    for (const prov of providers) {
      await mintDidForProvider({
        provider: prov,
        verifiedCategory: catByProvider.get(prov._id.toString()) || 'Local Expert',
        approvedAt: prov.kycVerifiedAt || prov.createdAt || new Date(),
      });
      await prov.save();
    }

    return res.status(200).json({
      message: `Minted ${providers.length} Decentralized Skill Identity (DID) certificate(s) on the ledger.`,
      mintedCount: providers.length,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to sync provider DIDs',
    });
  }
};

module.exports = {
  getPublicTransparencyLedger,
  verifyBlockchainIntegrity,
  getProviderDidCertificate,
  syncVerifiedDids,
};
