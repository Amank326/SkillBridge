const CryptoJS = require('crypto-js');
const BlockchainBlock = require('../models/BlockchainBlock');
const Review = require('../models/Review');

const GENESIS_HASH = '0'.repeat(64);
const ESCROW_CONTRACT_ADDRESS = '0xSB_ESCROW_AUTO_V1';
const ESCROW_CONTRACT_RULE =
  "IF BookingStatus == 'Completed' AND CustomerResponse == 'Satisfied' THEN Trigger Automatic Payout";

/**
 * Recursively sort object keys so JSON serialization is 100% deterministic
 * before computing SHA-256 hashes with CryptoJS.
 */
const stableStringify = (value) => {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`)
    .join(',')}}`;
};

const computeBlockHash = ({
  blockIndex,
  eventType,
  entityId,
  payload,
  previousHash,
  blockTimestamp,
}) => {
  const canonical = stableStringify({
    blockIndex,
    eventType,
    entityId: String(entityId),
    payload,
    previousHash,
    blockTimestamp,
  });
  return CryptoJS.SHA256(canonical).toString(CryptoJS.enc.Hex);
};

const extractCityFromAddress = (addressText = '') => {
  const raw = String(addressText || '').trim();
  if (!raw) return 'Bhilai';
  const parts = raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    return parts[parts.length - 1].slice(0, 32);
  }
  return raw.slice(0, 32);
};

/**
 * Append a new SHA-256 linked block to the private SkillBridge ledger.
 * Retries automatically if concurrent requests claim the same blockIndex.
 */
const appendBlock = async ({
  eventType,
  entityId,
  summary,
  city = 'Bhilai',
  category = 'Service',
  payload,
}) => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const latest = await BlockchainBlock.findOne({})
      .sort({ blockIndex: -1 })
      .lean();

    const blockIndex = latest ? latest.blockIndex + 1 : 1;
    const previousHash = latest ? latest.blockHash : GENESIS_HASH;
    const blockTimestamp = new Date().toISOString();

    const blockHash = computeBlockHash({
      blockIndex,
      eventType,
      entityId: String(entityId),
      payload,
      previousHash,
      blockTimestamp,
    });

    const formattedSummary = String(summary || '').includes('Block #')
      ? summary
      : `${summary} - Block #${blockIndex}`;

    try {
      const created = await BlockchainBlock.create({
        blockIndex,
        eventType,
        entityId: String(entityId),
        summary: formattedSummary,
        city,
        category,
        payload,
        previousHash,
        blockHash,
        txHash: `0x${blockHash}`,
        blockTimestamp,
      });
      return created;
    } catch (err) {
      if (err && err.code === 11000 && attempt < 4) {
        continue;
      }
      throw err;
    }
  }
  throw new Error('Could not append block due to ledger contention');
};

/**
 * Mint an NFT-style Decentralized Skill Identity (DID) certificate for an approved provider.
 */
const mintDidForProvider = async ({
  provider,
  verifiedCategory = 'Local Expert',
  approvedAt = new Date(),
}) => {
  const isoApproved = approvedAt instanceof Date ? approvedAt.toISOString() : new Date(approvedAt).toISOString();
  const providerHash = CryptoJS.SHA256(provider._id.toString()).toString(CryptoJS.enc.Hex);
  const didId = `did:skillbridge:${providerHash.slice(0, 16)}`;
  const tokenId = `SB-NFT-${CryptoJS.SHA256(
    `${provider._id.toString()}:${verifiedCategory}:${isoApproved}`
  )
    .toString(CryptoJS.enc.Hex)
    .slice(0, 8)
    .toUpperCase()}`;

  const city = extractCityFromAddress(provider.addressText);
  const payload = {
    didId,
    tokenId,
    providerId: provider._id.toString(),
    providerName: provider.name,
    verifiedCategory,
    approvedAt: isoApproved,
  };

  const block = await appendBlock({
    eventType: 'DID_CERTIFICATE',
    entityId: provider._id.toString(),
    summary: `A ${verifiedCategory} was just verified in ${city}`,
    city,
    category: verifiedCategory,
    payload,
  });

  provider.didCertificate = {
    didId,
    tokenId,
    verifiedCategory,
    approvedAt: new Date(isoApproved),
    txHash: block.txHash,
    blockIndex: block.blockIndex,
  };

  return { didCertificate: provider.didCertificate, block };
};

/**
 * Smart Contract Simulation for Autonomous Escrow Release:
 * IF BookingStatus == 'Completed' AND CustomerResponse == 'Satisfied' THEN Trigger Automatic Payout
 */
const evaluateAndExecuteEscrowContract = async ({
  booking,
  customerResponse = 'Satisfied',
  city = 'Bhilai',
}) => {
  const normalizedResponse = String(customerResponse || '').trim();
  const ruleSatisfied =
    booking.status === 'Completed' && normalizedResponse.toLowerCase() === 'satisfied';

  if (!ruleSatisfied) {
    return {
      executed: false,
      reason:
        "Smart Contract condition failed: Requires BookingStatus == 'Completed' AND CustomerResponse == 'Satisfied'.",
    };
  }

  const contractCity = city || extractCityFromAddress(booking.address);
  const payload = {
    contractAddress: ESCROW_CONTRACT_ADDRESS,
    rule: ESCROW_CONTRACT_RULE,
    bookingId: booking._id.toString(),
    providerId: booking.provider.toString(),
    customerId: booking.customer.toString(),
    bookingStatus: booking.status,
    customerResponse: 'Satisfied',
    payoutAmountInr: Number(booking.totalPrice || 0),
    category: booking.serviceCategory || 'Service',
  };

  const block = await appendBlock({
    eventType: 'SMART_CONTRACT_ESCROW',
    entityId: booking._id.toString(),
    summary: `Smart Contract auto-released ₹${booking.totalPrice} Escrow for ${booking.serviceCategory || 'Service'} in ${contractCity}`,
    city: contractCity,
    category: booking.serviceCategory || 'Service',
    payload,
  });

  const contractData = {
    executed: true,
    customerResponse: 'Satisfied',
    contractAddress: ESCROW_CONTRACT_ADDRESS,
    txHash: block.txHash,
    blockIndex: block.blockIndex,
    executedAt: new Date(block.blockTimestamp),
  };

  booking.smartContractPayout = contractData;
  return { ...contractData, block, rule: ESCROW_CONTRACT_RULE };
};

/**
 * Audit the entire blockchain ledger AND cross-check every REVIEW block against
 * the live Review collection in MongoDB to detect silent DB tampering.
 */
const verifyChainIntegrity = async () => {
  const blocks = await BlockchainBlock.find({}).sort({ blockIndex: 1 }).lean();
  const reviewIds = blocks
    .filter((b) => b.eventType === 'REVIEW')
    .map((b) => b.entityId);

  const liveReviews = reviewIds.length
    ? await Review.find({ _id: { $in: reviewIds } }).lean()
    : [];
  const reviewById = new Map(liveReviews.map((r) => [r._id.toString(), r]));

  const violations = [];
  let expectedPreviousHash = GENESIS_HASH;
  let checkedReviews = 0;

  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];
    const expectedIndex = i + 1;

    if (block.blockIndex !== expectedIndex) {
      violations.push({
        blockIndex: block.blockIndex,
        eventType: block.eventType,
        entityId: block.entityId,
        reason: `Broken sequence index: expected Block #${expectedIndex}, found #${block.blockIndex}`,
      });
    }

    if (block.previousHash !== expectedPreviousHash) {
      violations.push({
        blockIndex: block.blockIndex,
        eventType: block.eventType,
        entityId: block.entityId,
        reason: 'Chain link mismatch: previousHash does not match preceding block hash',
      });
    }

    const recomputedHash = computeBlockHash({
      blockIndex: block.blockIndex,
      eventType: block.eventType,
      entityId: block.entityId,
      payload: block.payload,
      previousHash: block.previousHash,
      blockTimestamp: block.blockTimestamp,
    });

    if (recomputedHash !== block.blockHash) {
      violations.push({
        blockIndex: block.blockIndex,
        eventType: block.eventType,
        entityId: block.entityId,
        reason: 'Block payload hash mismatch: ledger block was altered after creation',
      });
    }

    if (block.eventType === 'REVIEW') {
      checkedReviews += 1;
      const liveReview = reviewById.get(String(block.entityId));
      if (!liveReview) {
        violations.push({
          blockIndex: block.blockIndex,
          eventType: block.eventType,
          entityId: block.entityId,
          reason: `Review ${block.entityId} is missing from MongoDB`,
        });
      } else {
        const tamperedFields = [];
        if (Number(liveReview.rating) !== Number(block.payload?.rating)) {
          tamperedFields.push(
            `rating (${block.payload?.rating} -> ${liveReview.rating})`
          );
        }
        if (String(liveReview.comment) !== String(block.payload?.comment)) {
          tamperedFields.push('comment text');
        }
        if (String(liveReview.provider) !== String(block.payload?.providerId)) {
          tamperedFields.push('provider reference');
        }
        if (liveReview.blockHash && liveReview.blockHash !== block.blockHash) {
          tamperedFields.push('review blockHash signature');
        }

        if (tamperedFields.length > 0) {
          violations.push({
            blockIndex: block.blockIndex,
            eventType: block.eventType,
            entityId: block.entityId,
            reason: `Database Review tampered (${tamperedFields.join(', ')})`,
          });
        }
      }
    }

    expectedPreviousHash = block.blockHash;
  }

  const isCompromised = violations.length > 0;
  return {
    status: isCompromised ? 'Data Compromised' : 'Intact',
    isCompromised,
    totalBlocks: blocks.length,
    verifiedBlocks: blocks.length - violations.length,
    checkedReviews,
    violations,
    latestBlockHash: blocks.length ? blocks[blocks.length - 1].blockHash : GENESIS_HASH,
    verifiedAt: new Date().toISOString(),
  };
};

module.exports = {
  GENESIS_HASH,
  ESCROW_CONTRACT_ADDRESS,
  ESCROW_CONTRACT_RULE,
  computeBlockHash,
  extractCityFromAddress,
  appendBlock,
  mintDidForProvider,
  evaluateAndExecuteEscrowContract,
  verifyChainIntegrity,
};
