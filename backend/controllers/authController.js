const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const speakeasy = require('speakeasy');
const User = require('../models/User');
const Service = require('../models/Service');
const { ALLOWED_TIME_SLOTS, computeSlotsForHours } = require('../utils/smartSearch');

const generateToken = (user) => {
  return jwt.sign(
    { id: user._id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
};

const formatUserResponse = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  profileImage: user.profileImage,
  addressText: user.addressText || '',
  location: user.location || { type: 'Point', coordinates: [77.209, 28.6139] },
  phone: user.phone,
  bio: user.bio,
  isVerified: user.isVerified,
  isAvailable: user.isAvailable !== false,
  isEmergencyAvailable: Boolean(user.isEmergencyAvailable),
  availabilityStartHour: user.availabilityStartHour ?? 9,
  availabilityEndHour: user.availabilityEndHour ?? 18,
  availableTimeSlots:
    Array.isArray(user.availableTimeSlots) && user.availableTimeSlots.length > 0
      ? user.availableTimeSlots
      : computeSlotsForHours(user.availabilityStartHour ?? 9, user.availabilityEndHour ?? 18),
  isIdentityVerified: Boolean(user.isIdentityVerified || user.kycStatus === 'Verified'),
  identityStatus: user.identityStatus || 'none',
  govtIdImage: user.govtIdImage || user.idProofImage || '',
  idProofImage: user.idProofImage || user.govtIdImage || '',
  idProofType: user.idProofType || '',
  kycStatus: user.kycStatus || (user.isIdentityVerified ? 'Verified' : 'Not_Submitted'),
  kycFeedback: user.kycFeedback || '',
  kycSubmittedAt: user.kycSubmittedAt || null,
  kycVerifiedAt: user.kycVerifiedAt || null,
  subscriptionTier: user.subscriptionTier || 'Free',
  averageRating: user.averageRating ?? 0,
  totalReviews: user.totalReviews ?? 0,
  points: user.points ?? 0,
  xp: user.xp ?? 0,
  badge: user.badge || 'Bronze',
  totalPointsSavedInr: user.totalPointsSavedInr ?? 0,
  trustScore: user.trustScore ?? 80,
  walletBalance: user.walletBalance ?? 0,
  fraudFlagsCount: user.fraudFlagsCount ?? 0,
  trustHistory: Array.isArray(user.trustHistory) ? user.trustHistory.slice(-10) : [],
  hasPushSubscription: Boolean(user.pushSubscription?.endpoint),
  twoFactorEnabled: Boolean(user.twoFactorEnabled),
  passkeysCount: Array.isArray(user.passkeys) ? user.passkeys.length : 0,
  reengagementPromo: user.reengagementPromo || null,
  agentPolicy: user.agentPolicy || { allowAutoNegotiation: true, maxDiscountPercent: 15 },
});

/**
 * Helper to upload base64 image to Cloudinary if keys are configured,
 * otherwise stores validated base64 string cleanly.
 */
const storeImage = async (imageData, folder) => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (cloudName && apiKey && apiSecret && imageData.startsWith('data:image/')) {
    const timestamp = Math.floor(Date.now() / 1000);
    const paramsToSign = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
    const signature = crypto.createHash('sha1').update(paramsToSign).digest('hex');

    const formBody = new URLSearchParams({
      file: imageData,
      api_key: apiKey,
      timestamp: String(timestamp),
      folder,
      signature,
    });

    const cloudRes = await fetch(
      `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formBody.toString(),
      }
    );

    const cloudJson = await cloudRes.json();
    if (!cloudRes.ok) {
      throw new Error(cloudJson.error?.message || 'Cloudinary upload failed');
    }

    return { url: cloudJson.secure_url, storageProvider: 'cloudinary' };
  }

  return { url: imageData, storageProvider: 'base64' };
};

/**
 * Normalizes incoming location payloads (supports GeoJSON Point or string address).
 */
const parseLocationPayload = (body) => {
  const { location, addressText, lat, lng } = body;
  const result = {};

  if (typeof addressText === 'string') {
    result.addressText = addressText.trim();
  } else if (typeof location === 'string') {
    result.addressText = location.trim();
  }

  if (
    location &&
    typeof location === 'object' &&
    Array.isArray(location.coordinates) &&
    location.coordinates.length === 2
  ) {
    const [lon, la] = location.coordinates.map(Number);
    if (Number.isFinite(lon) && Number.isFinite(la)) {
      result.location = { type: 'Point', coordinates: [lon, la] };
    }
  } else if (lat !== undefined && lng !== undefined) {
    const la = Number(lat);
    const lon = Number(lng);
    if (Number.isFinite(lon) && Number.isFinite(la)) {
      result.location = { type: 'Point', coordinates: [lon, la] };
    }
  }

  return result;
};

const signup = async (req, res) => {
  try {
    const { name, email, password, role, profileImage, phone, bio } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email, and password are required' });
    }

    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      return res.status(400).json({ message: 'Email is already registered' });
    }

    const allowedRoles = ['customer', 'provider', 'admin'];
    const userRole = allowedRoles.includes(role) ? role : 'customer';
    const isVerified = userRole === 'provider' ? false : true;
    const locFields = parseLocationPayload(req.body);

    const user = await User.create({
      name,
      email,
      password,
      role: userRole,
      profileImage: profileImage || '',
      addressText: locFields.addressText || 'New Delhi, India',
      location: locFields.location || { type: 'Point', coordinates: [77.209, 28.6139] },
      phone: phone || '',
      bio: bio || '',
      isVerified,
    });

    const token = generateToken(user);

    return res.status(201).json({
      message: 'Account created successfully',
      token,
      user: formatUserResponse(user),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Server error during signup',
    });
  }
};

const login = async (req, res) => {
  try {
    const { email, password, totpCode } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    const user = await User.findOne({ email: email.toLowerCase() }).select(
      '+password +twoFactorSecret'
    );
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    // Enforce Authenticator App (TOTP) 2FA when enabled on Admin accounts
    if (user.role === 'admin' && user.twoFactorEnabled && user.twoFactorSecret) {
      const submittedCode = String(totpCode || '').trim();
      if (!submittedCode) {
        const tempToken = jwt.sign(
          { id: user._id, role: user.role, purpose: '2fa_pending' },
          process.env.JWT_SECRET,
          { expiresIn: '5m' }
        );
        return res.status(200).json({
          requiresTwoFactor: true,
          tempToken,
          message: 'Enter your 6-digit Authenticator App code to complete Admin sign-in.',
        });
      }

      const validTotp = speakeasy.totp.verify({
        secret: user.twoFactorSecret,
        encoding: 'base32',
        token: submittedCode,
        window: 1,
      });
      if (!validTotp) {
        return res.status(401).json({ message: 'Invalid 6-digit 2FA Authenticator code.' });
      }
    }

    const token = generateToken(user);

    return res.status(200).json({
      message: 'Login successful',
      token,
      user: formatUserResponse(user),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Server error during login',
    });
  }
};

const verifyLoginTwoFactor = async (req, res) => {
  try {
    const { tempToken, code } = req.body;
    const numericCode = String(code || '').trim();
    if (!tempToken || !/^\d{6}$/.test(numericCode)) {
      return res.status(400).json({
        message: 'Temporary session token and 6-digit Authenticator code are required.',
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(tempToken, process.env.JWT_SECRET);
      if (decoded.purpose !== '2fa_pending') {
        throw new Error('Invalid token purpose');
      }
    } catch {
      return res.status(401).json({ message: '2FA session expired. Please sign in again.' });
    }

    const user = await User.findById(decoded.id).select('+twoFactorSecret');
    if (!user || !user.twoFactorEnabled || !user.twoFactorSecret) {
      return res.status(400).json({ message: '2FA is not active on this account.' });
    }

    const validTotp = speakeasy.totp.verify({
      secret: user.twoFactorSecret,
      encoding: 'base32',
      token: numericCode,
      window: 1,
    });
    if (!validTotp) {
      return res.status(401).json({ message: 'Invalid 6-digit Authenticator code.' });
    }

    const token = generateToken(user);
    return res.status(200).json({
      message: 'Admin 2FA verified! Login successful.',
      token,
      user: formatUserResponse(user),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to verify 2FA login',
    });
  }
};

const getMe = async (req, res) => {
  return res.status(200).json({
    user: formatUserResponse(req.user),
  });
};

const updateProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const { name, phone, bio, profileImage } = req.body;
    const locFields = parseLocationPayload(req.body);

    if (name !== undefined && name.trim()) user.name = name.trim();
    if (phone !== undefined) user.phone = phone.trim();
    if (bio !== undefined) user.bio = bio.trim();
    if (profileImage !== undefined) user.profileImage = profileImage.trim();
    if (locFields.addressText !== undefined) user.addressText = locFields.addressText;
    if (locFields.location) user.location = locFields.location;

    await user.save();

    return res.status(200).json({
      message: 'Profile updated successfully',
      user: formatUserResponse(user),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to update profile',
    });
  }
};

const uploadProfileImage = async (req, res) => {
  try {
    const { imageData } = req.body;
    if (!imageData || typeof imageData !== 'string') {
      return res.status(400).json({ message: 'Image payload is required' });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const { url, storageProvider } = await storeImage(imageData, 'skillbridge_profiles');
    user.profileImage = url;
    await user.save();

    return res.status(200).json({
      message: `Profile picture updated (${storageProvider})`,
      profileImage: url,
      storageProvider,
      user: formatUserResponse(user),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to upload profile image',
    });
  }
};

/**
 * @desc    Upload Government ID for Identity Verification (Blue Tick)
 * @route   POST /api/auth/upload-govt-id
 * @access  Private (Provider)
 */
const uploadGovtId = async (req, res) => {
  try {
    const { imageData, idProofImage, idProofType = 'Aadhar Card' } = req.body;
    const rawImage = idProofImage || imageData;
    if (!rawImage || typeof rawImage !== 'string') {
      return res.status(400).json({ message: 'ID proof image (Aadhar/PAN/Voter ID) is required' });
    }

    const allowedTypes = ['Aadhar Card', 'PAN Card', 'Voter ID', 'Driving License'];
    const resolvedType = allowedTypes.includes(idProofType) ? idProofType : 'Aadhar Card';

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const { url } = await storeImage(rawImage, 'skillbridge_govt_ids');
    user.idProofImage = url;
    user.govtIdImage = url;
    user.idProofType = resolvedType;
    user.kycStatus = 'Pending';
    user.identityStatus = 'pending';
    user.isIdentityVerified = false;
    user.kycFeedback = '';
    user.kycSubmittedAt = new Date();
    await user.save();

    return res.status(200).json({
      message: 'Identity document submitted for Admin KYC verification!',
      user: formatUserResponse(user),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to submit KYC document',
    });
  }
};

/**
 * @desc    Upgrade provider to Pro SaaS Membership
 * @route   POST /api/auth/upgrade-pro
 * @access  Private (Provider)
 */
const upgradeToPro = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    user.subscriptionTier = 'Pro';
    await user.save();

    return res.status(200).json({
      message: 'Upgraded to SkillBridge Pro! You now appear first in search and can list unlimited services.',
      user: formatUserResponse(user),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to upgrade membership',
    });
  }
};

/**
 * @desc    Update provider availability, Emergency Service toggle, and time-slot schedule
 * @route   PATCH /api/auth/availability
 * @access  Private (Provider)
 */
const toggleAvailability = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const {
      isAvailable,
      isEmergencyAvailable,
      availabilityStartHour,
      availabilityEndHour,
      availableTimeSlots,
    } = req.body || {};

    const hasScheduleFields =
      availabilityStartHour !== undefined ||
      availabilityEndHour !== undefined ||
      availableTimeSlots !== undefined;

    if (typeof isAvailable === 'boolean') {
      user.isAvailable = isAvailable;
    } else if (isEmergencyAvailable === undefined && !hasScheduleFields) {
      user.isAvailable = !user.isAvailable;
    }

    if (typeof isEmergencyAvailable === 'boolean') {
      user.isEmergencyAvailable = isEmergencyAvailable;
    }

    if (hasScheduleFields) {
      const startHour =
        availabilityStartHour !== undefined
          ? Number(availabilityStartHour)
          : user.availabilityStartHour ?? 9;
      const endHour =
        availabilityEndHour !== undefined
          ? Number(availabilityEndHour)
          : user.availabilityEndHour ?? 18;

      if (!Number.isFinite(startHour) || !Number.isFinite(endHour) || startHour >= endHour) {
        return res.status(400).json({
          message: 'Availability start hour must be earlier than end hour',
        });
      }

      user.availabilityStartHour = startHour;
      user.availabilityEndHour = endHour;

      const validLabels = new Set(ALLOWED_TIME_SLOTS.map((s) => s.label));
      if (Array.isArray(availableTimeSlots) && availableTimeSlots.length > 0) {
        const filtered = availableTimeSlots.filter((s) => validLabels.has(s));
        if (filtered.length === 0) {
          return res.status(400).json({
            message: 'Please select at least one valid availability time slot',
          });
        }
        user.availableTimeSlots = filtered;
      } else {
        user.availableTimeSlots = computeSlotsForHours(startHour, endHour);
      }
    }

    await user.save();

    // Sync emergency flag and schedule across the provider's Service listings
    const serviceSyncUpdate = {};
    if (typeof isEmergencyAvailable === 'boolean') {
      serviceSyncUpdate.isEmergencyAvailable = user.isEmergencyAvailable;
    }
    if (hasScheduleFields) {
      serviceSyncUpdate.availabilityStartHour = user.availabilityStartHour;
      serviceSyncUpdate.availabilityEndHour = user.availabilityEndHour;
      serviceSyncUpdate.availableTimeSlots = user.availableTimeSlots;
    }
    if (Object.keys(serviceSyncUpdate).length > 0) {
      await Service.updateMany({ provider: user._id }, { $set: serviceSyncUpdate });
    }

    let message = user.isAvailable
      ? 'Availability settings updated.'
      : 'You are now Offline and hidden from search.';

    if (typeof isEmergencyAvailable === 'boolean' && !hasScheduleFields && isAvailable === undefined) {
      message = user.isEmergencyAvailable
        ? 'Emergency Service badge enabled!'
        : 'Emergency Service badge disabled.';
    } else if (hasScheduleFields) {
      message = `Availability schedule saved (${user.availableTimeSlots.length} slot${
        user.availableTimeSlots.length === 1 ? '' : 's'
      } active).`;
    }

    return res.status(200).json({
      message,
      isAvailable: user.isAvailable,
      isEmergencyAvailable: user.isEmergencyAvailable,
      availableTimeSlots: user.availableTimeSlots,
      user: formatUserResponse(user),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to update availability',
    });
  }
};

module.exports = {
  signup,
  login,
  verifyLoginTwoFactor,
  formatUserResponse,
  getMe,
  updateProfile,
  uploadProfileImage,
  uploadGovtId,
  upgradeToPro,
  toggleAvailability,
};
