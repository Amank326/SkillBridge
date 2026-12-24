const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

/**
 * User Schema
 * - GeoJSON Point `location` with 2dsphere index for $near / radius queries
 * - `addressText` for human-readable city/street display
 * - `subscriptionTier` ('Free' | 'Pro') for provider SaaS limits & ranking boost
 * - `isIdentityVerified` + `govtIdImage` + `identityStatus` for Blue Tick verification
 */
const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please enter a valid email address'],
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [6, 'Password must be at least 6 characters'],
      select: false,
    },
    role: {
      type: String,
      enum: ['customer', 'provider', 'admin'],
      default: 'customer',
    },
    profileImage: {
      type: String,
      default: '',
    },
    addressText: {
      type: String,
      trim: true,
      default: 'New Delhi, India',
    },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
      },
      coordinates: {
        // GeoJSON order: [longitude, latitude] (Bhilai/Durg default)
        type: [Number],
        default: [81.3414, 21.22636],
      },
    },
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    bio: {
      type: String,
      trim: true,
      default: '',
    },
    isVerified: {
      type: Boolean,
      default: function () {
        return this.role !== 'provider';
      },
    },
    isAvailable: {
      type: Boolean,
      default: true,
    },
    isEmergencyAvailable: {
      type: Boolean,
      default: false,
      index: true,
    },
    availabilityStartHour: {
      type: Number,
      default: 9,
      min: 0,
      max: 23,
    },
    availabilityEndHour: {
      type: Number,
      default: 18,
      min: 1,
      max: 24,
    },
    availableTimeSlots: {
      type: [String],
      default: [
        '09:00 AM - 11:00 AM',
        '11:00 AM - 01:00 PM',
        '02:00 PM - 04:00 PM',
        '04:00 PM - 06:00 PM',
      ],
    },
    govtIdImage: {
      type: String,
      default: '',
    },
    idProofImage: {
      type: String,
      default: '',
    },
    idProofType: {
      type: String,
      enum: ['Aadhar Card', 'PAN Card', 'Voter ID', 'Driving License', ''],
      default: '',
    },
    kycStatus: {
      type: String,
      enum: ['Not_Submitted', 'Pending', 'Verified', 'Rejected'],
      default: 'Not_Submitted',
    },
    kycFeedback: {
      type: String,
      trim: true,
      default: '',
    },
    kycSubmittedAt: {
      type: Date,
      default: null,
    },
    kycVerifiedAt: {
      type: Date,
      default: null,
    },
    identityStatus: {
      type: String,
      enum: ['none', 'pending', 'verified', 'rejected'],
      default: 'none',
    },
    isIdentityVerified: {
      type: Boolean,
      default: false,
    },
    subscriptionTier: {
      type: String,
      enum: ['Free', 'Pro'],
      default: 'Free',
    },
    averageRating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    totalReviews: {
      type: Number,
      default: 0,
    },
    points: {
      type: Number,
      default: 0,
      min: 0,
    },
    xp: {
      type: Number,
      default: 0,
      min: 0,
    },
    badge: {
      type: String,
      enum: ['Bronze', 'Silver', 'Gold', 'Platinum'],
      default: 'Bronze',
    },
    totalPointsSavedInr: {
      type: Number,
      default: 0,
      min: 0,
    },
    trustScore: {
      type: Number,
      default: 80,
      min: 0,
      max: 100,
    },
    walletBalance: {
      type: Number,
      default: 0,
      min: 0,
    },
    fraudFlagsCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    trustHistory: {
      type: [
        {
          delta: { type: Number, required: true },
          reason: { type: String, required: true },
          timestamp: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    pushSubscription: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    didCertificate: {
      didId: { type: String, default: '' },
      tokenId: { type: String, default: '' },
      verifiedCategory: { type: String, default: '' },
      approvedAt: { type: Date, default: null },
      txHash: { type: String, default: '' },
      blockIndex: { type: Number, default: null },
    },
    passkeys: {
      type: [
        {
          credentialID: { type: String, required: true },
          publicKey: { type: String, required: true },
          counter: { type: Number, default: 0 },
          deviceType: { type: String, default: 'singleDevice' },
          backedUp: { type: Boolean, default: false },
          transports: { type: [String], default: [] },
          deviceName: { type: String, default: 'Biometric Passkey Device' },
          createdAt: { type: Date, default: Date.now },
          lastUsedAt: { type: Date, default: null },
        },
      ],
      default: [],
    },
    currentWebAuthnChallenge: {
      type: String,
      default: '',
      select: false,
    },
    currentChallengeExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
    twoFactorEnabled: {
      type: Boolean,
      default: false,
    },
    twoFactorSecret: {
      type: String,
      default: '',
      select: false,
    },
    twoFactorTempSecret: {
      type: String,
      default: '',
      select: false,
    },
    reengagementPromo: {
      active: { type: Boolean, default: false },
      discountPercent: { type: Number, default: 15 },
      targetCategory: { type: String, default: '' },
      sentAt: { type: Date, default: null },
      expiresAt: { type: Date, default: null },
    },
    agentPolicy: {
      allowAutoNegotiation: { type: Boolean, default: true },
      maxDiscountPercent: { type: Number, default: 15, min: 0, max: 25 },
    },
  },
  { timestamps: true }
);

userSchema.index({ location: '2dsphere' });

// Hash password before persisting when modified
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

// Verify entered password against stored bcrypt hash
userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

module.exports = mongoose.model('User', userSchema);
