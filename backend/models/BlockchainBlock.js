const mongoose = require('mongoose');

/**
 * BlockchainBlock Schema (Private Trust Ledger)
 * Immutable SHA-256 hash-linked ledger recording:
 * 1. REVIEW: Immutable customer ratings & comments
 * 2. DID_CERTIFICATE: NFT-style Decentralized Skill Identity issued on Admin verification
 * 3. SMART_CONTRACT_ESCROW: Autonomous Escrow payouts (BookingStatus == Completed && CustomerResponse == Satisfied)
 */
const blockchainBlockSchema = new mongoose.Schema(
  {
    blockIndex: {
      type: Number,
      required: true,
      unique: true,
      index: true,
    },
    eventType: {
      type: String,
      enum: ['REVIEW', 'DID_CERTIFICATE', 'SMART_CONTRACT_ESCROW'],
      required: true,
      index: true,
    },
    entityId: {
      type: String,
      required: true,
      index: true,
    },
    summary: {
      type: String,
      required: true,
      trim: true,
    },
    city: {
      type: String,
      trim: true,
      default: 'Bhilai',
    },
    category: {
      type: String,
      trim: true,
      default: 'Service',
    },
    payload: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    previousHash: {
      type: String,
      required: true,
    },
    blockHash: {
      type: String,
      required: true,
      index: true,
    },
    txHash: {
      type: String,
      required: true,
      index: true,
    },
    blockTimestamp: {
      type: String,
      required: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('BlockchainBlock', blockchainBlockSchema);
