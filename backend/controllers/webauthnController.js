const jwt = require('jsonwebtoken');
const speakeasy = require('speakeasy');
const QRCode = require('qrcode');
const {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} = require('@simplewebauthn/server');
const User = require('../models/User');
const { formatUserResponse } = require('./authController');

const createAuthToken = (user) =>
  jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: '7d',
  });

/**
 * Derive Relying Party ID (rpID) & allowed Origins cleanly across
 * localhost development, test suites, and production Vercel domains.
 */
const resolveRpContext = (req) => {
  const originHeader = req.headers.origin;
  const hostHeader = req.headers.host || 'localhost';
  let rpID = process.env.WEBAUTHN_RP_ID || '';

  if (!rpID) {
    if (originHeader) {
      try {
        rpID = new URL(originHeader).hostname;
      } catch {
        rpID = '';
      }
    }
    if (!rpID) {
      rpID = String(hostHeader).split(':')[0] || 'localhost';
    }
  }

  const configuredOrigins = process.env.WEBAUTHN_ORIGIN
    ? process.env.WEBAUTHN_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean)
    : [];

  const expectedOrigin = Array.from(
    new Set([
      ...configuredOrigins,
      originHeader,
      'https://skillbridge-alpha-one.vercel.app',
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'http://localhost:5000',
      `https://${rpID}`,
      `http://${rpID}`,
    ].filter(Boolean))
  );

  return {
    rpName: 'SkillBridge',
    rpID,
    expectedOrigin,
  };
};

const sanitizePasskeys = (passkeys = []) =>
  passkeys.map((pk) => ({
    credentialID: pk.credentialID,
    deviceName: pk.deviceName || 'Biometric Device',
    deviceType: pk.deviceType || 'singleDevice',
    backedUp: Boolean(pk.backedUp),
    transports: pk.transports || [],
    createdAt: pk.createdAt,
    lastUsedAt: pk.lastUsedAt,
  }));

/**
 * @desc    Start WebAuthn Passkey registration ceremony
 * @route   POST /api/auth/register-challenge
 * @access  Private
 */
const registerChallenge = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('+currentWebAuthnChallenge');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const { rpName, rpID } = resolveRpContext(req);

    const options = await generateRegistrationOptions({
      rpName,
      rpID,
      userName: user.email,
      userDisplayName: user.name,
      userID: Buffer.from(user._id.toString(), 'utf8'),
      attestationType: 'none',
      excludeCredentials: (user.passkeys || []).map((cred) => ({
        id: cred.credentialID,
        transports: cred.transports || [],
      })),
      authenticatorSelection: {
        residentKey: 'required',
        userVerification: 'preferred',
      },
    });

    user.currentWebAuthnChallenge = options.challenge;
    user.currentChallengeExpiresAt = new Date(Date.now() + 5 * 60 * 1000);
    await user.save();

    return res.status(200).json({ options, rpID });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to generate passkey registration challenge',
    });
  }
};

/**
 * @desc    Verify WebAuthn Passkey registration & save public key + credential ID
 * @route   POST /api/auth/register-verify
 * @access  Private
 */
const registerVerify = async (req, res) => {
  try {
    const { response, deviceName } = req.body;
    if (!response || !response.id) {
      return res.status(400).json({ message: 'Invalid WebAuthn registration payload' });
    }

    const user = await User.findById(req.user._id).select(
      '+currentWebAuthnChallenge +currentChallengeExpiresAt'
    );
    if (!user || !user.currentWebAuthnChallenge) {
      return res.status(400).json({
        message: 'No active registration challenge found. Please restart passkey setup.',
      });
    }

    if (
      user.currentChallengeExpiresAt &&
      new Date(user.currentChallengeExpiresAt).getTime() < Date.now()
    ) {
      return res.status(400).json({ message: 'Registration challenge expired. Try again.' });
    }

    const { rpID, expectedOrigin } = resolveRpContext(req);

    const verification = await verifyRegistrationResponse({
      response,
      expectedChallenge: user.currentWebAuthnChallenge,
      expectedOrigin,
      expectedRPID: rpID,
      requireUserVerification: false,
    });

    if (!verification.verified || !verification.registrationInfo) {
      return res.status(400).json({ message: 'Passkey verification failed.' });
    }

    const { credential, credentialDeviceType, credentialBackedUp } =
      verification.registrationInfo;

    const alreadyExists = (user.passkeys || []).some(
      (pk) => pk.credentialID === credential.id
    );
    if (!alreadyExists) {
      user.passkeys.push({
        credentialID: credential.id,
        publicKey: Buffer.from(credential.publicKey).toString('base64url'),
        counter: Number(credential.counter || 0),
        deviceType: credentialDeviceType || 'singleDevice',
        backedUp: Boolean(credentialBackedUp),
        transports: credential.transports || response?.response?.transports || [],
        deviceName:
          String(deviceName || '').trim() ||
          `Biometric Passkey #${(user.passkeys?.length || 0) + 1}`,
        createdAt: new Date(),
        lastUsedAt: null,
      });
    }

    user.currentWebAuthnChallenge = '';
    user.currentChallengeExpiresAt = null;
    await user.save();

    return res.status(200).json({
      message: 'Biometric Passkey registered successfully!',
      passkeys: sanitizePasskeys(user.passkeys),
      user: formatUserResponse(user),
    });
  } catch (error) {
    return res.status(400).json({
      message: error.message || 'Passkey registration verification failed',
    });
  }
};

/**
 * @desc    Start WebAuthn Passkey login ceremony (supports discoverable keys & optional email)
 * @route   POST /api/auth/login-challenge
 * @access  Public
 */
const loginChallenge = async (req, res) => {
  try {
    const emailInput = String(req.body?.email || '').trim().toLowerCase();
    const { rpID } = resolveRpContext(req);

    let targetUser = null;
    let allowCredentials = [];

    if (emailInput) {
      targetUser = await User.findOne({ email: emailInput });
      if (!targetUser || !(targetUser.passkeys || []).length) {
        return res.status(404).json({
          message: 'No biometric Passkey registered for this email yet. Use password fallback.',
        });
      }
      allowCredentials = targetUser.passkeys.map((cred) => ({
        id: cred.credentialID,
        transports: cred.transports || [],
      }));
    }

    const options = await generateAuthenticationOptions({
      rpID,
      allowCredentials,
      userVerification: 'preferred',
    });

    if (targetUser) {
      targetUser.currentWebAuthnChallenge = options.challenge;
      targetUser.currentChallengeExpiresAt = new Date(Date.now() + 5 * 60 * 1000);
      await targetUser.save();
    }

    const challengeToken = jwt.sign(
      {
        purpose: 'webauthn_login',
        challenge: options.challenge,
        rpID,
        userId: targetUser ? targetUser._id.toString() : null,
      },
      process.env.JWT_SECRET,
      { expiresIn: '5m' }
    );

    return res.status(200).json({ options, challengeToken, rpID });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to generate passkey login challenge',
    });
  }
};

/**
 * @desc    Verify WebAuthn Passkey biometric signature & issue JWT session
 * @route   POST /api/auth/login-verify
 * @access  Public
 */
const loginVerify = async (req, res) => {
  try {
    const { response, challengeToken } = req.body;
    if (!response || !response.id || !challengeToken) {
      return res.status(400).json({
        message: 'Biometric assertion response and challengeToken are required.',
      });
    }

    let decodedChallenge;
    try {
      decodedChallenge = jwt.verify(challengeToken, process.env.JWT_SECRET);
      if (decodedChallenge.purpose !== 'webauthn_login') {
        throw new Error('Invalid challenge token');
      }
    } catch {
      return res.status(401).json({
        message: 'Passkey login challenge expired or invalid. Try again.',
      });
    }

    const user = await User.findOne({ 'passkeys.credentialID': response.id }).select(
      '+currentWebAuthnChallenge'
    );
    if (!user) {
      return res.status(404).json({
        message: 'Registered Passkey not found for this device.',
      });
    }

    const storedCred = (user.passkeys || []).find(
      (pk) => pk.credentialID === response.id
    );
    if (!storedCred) {
      return res.status(404).json({ message: 'Credential mismatch for user.' });
    }

    const { expectedOrigin } = resolveRpContext(req);
    const expectedRPID = decodedChallenge.rpID;

    const verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: decodedChallenge.challenge,
      expectedOrigin,
      expectedRPID,
      requireUserVerification: false,
      credential: {
        id: storedCred.credentialID,
        publicKey: new Uint8Array(Buffer.from(storedCred.publicKey, 'base64url')),
        counter: Number(storedCred.counter || 0),
        transports: storedCred.transports || [],
      },
    });

    if (!verification.verified || !verification.authenticationInfo) {
      return res.status(401).json({ message: 'Biometric signature verification failed.' });
    }

    storedCred.counter = Number(verification.authenticationInfo.newCounter || 0);
    storedCred.lastUsedAt = new Date();
    user.currentWebAuthnChallenge = '';
    user.currentChallengeExpiresAt = null;
    await user.save();

    const token = createAuthToken(user);
    return res.status(200).json({
      message: 'Biometric Passkey login successful!',
      token,
      user: formatUserResponse(user),
    });
  } catch (error) {
    return res.status(401).json({
      message: error.message || 'Passkey verification failed',
    });
  }
};

/**
 * @desc    Return Trusted Devices (Passkeys) & 2FA status for Security Dashboard
 * @route   GET /api/auth/security
 * @access  Private
 */
const getSecurityOverview = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    return res.status(200).json({
      twoFactorEnabled: Boolean(user.twoFactorEnabled),
      isAdmin: user.role === 'admin',
      passkeys: sanitizePasskeys(user.passkeys || []),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to load security overview',
    });
  }
};

/**
 * @desc    Revoke / remove a Trusted Device Passkey
 * @route   DELETE /api/auth/passkeys/:credentialId
 * @access  Private
 */
const revokePasskey = async (req, res) => {
  try {
    const targetId = decodeURIComponent(req.params.credentialId);
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const beforeCount = (user.passkeys || []).length;
    user.passkeys = (user.passkeys || []).filter((pk) => pk.credentialID !== targetId);
    if (user.passkeys.length === beforeCount) {
      return res.status(404).json({ message: 'Trusted device passkey not found' });
    }

    await user.save();
    return res.status(200).json({
      message: 'Trusted device passkey removed.',
      passkeys: sanitizePasskeys(user.passkeys),
      user: formatUserResponse(user),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to revoke passkey',
    });
  }
};

/**
 * @desc    Generate TOTP Authenticator setup QR Code + Manual Secret
 * @route   POST /api/auth/2fa/setup
 * @access  Private (Recommended for Admin accounts)
 */
const setupTwoFactor = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('+twoFactorTempSecret');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const secret = speakeasy.generateSecret({
      name: `SkillBridge (${user.email})`,
      issuer: 'SkillBridge',
      length: 20,
    });

    user.twoFactorTempSecret = secret.base32;
    await user.save();

    const qrCodeDataUrl = await QRCode.toDataURL(secret.otpauth_url);

    return res.status(200).json({
      message: 'Scan the QR code in Google Authenticator / Authy, then verify the 6-digit code.',
      manualKey: secret.base32,
      otpauthUrl: secret.otpauth_url,
      qrCodeDataUrl,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to initialize 2FA setup',
    });
  }
};

/**
 * @desc    Confirm 6-digit Authenticator App TOTP code and enable 2FA
 * @route   POST /api/auth/2fa/verify-setup
 * @access  Private
 */
const verifyTwoFactorSetup = async (req, res) => {
  try {
    const code = String(req.body?.code || '').trim();
    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ message: 'Enter a valid 6-digit Authenticator code.' });
    }

    const user = await User.findById(req.user._id).select(
      '+twoFactorTempSecret +twoFactorSecret'
    );
    if (!user || !user.twoFactorTempSecret) {
      return res.status(400).json({ message: 'Start 2FA setup before verifying.' });
    }

    const isValid = speakeasy.totp.verify({
      secret: user.twoFactorTempSecret,
      encoding: 'base32',
      token: code,
      window: 1,
    });

    if (!isValid) {
      return res.status(400).json({ message: 'Invalid 6-digit Authenticator code.' });
    }

    user.twoFactorSecret = user.twoFactorTempSecret;
    user.twoFactorTempSecret = '';
    user.twoFactorEnabled = true;
    await user.save();

    return res.status(200).json({
      message: 'Two-Factor Authentication (TOTP) enabled cleanly!',
      twoFactorEnabled: true,
      user: formatUserResponse(user),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to verify 2FA code',
    });
  }
};

/**
 * @desc    Disable TOTP Two-Factor Authentication after verifying current TOTP code
 * @route   POST /api/auth/2fa/disable
 * @access  Private
 */
const disableTwoFactor = async (req, res) => {
  try {
    const code = String(req.body?.code || '').trim();
    const user = await User.findById(req.user._id).select('+twoFactorSecret');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (user.twoFactorEnabled && user.twoFactorSecret) {
      const isValid = speakeasy.totp.verify({
        secret: user.twoFactorSecret,
        encoding: 'base32',
        token: code,
        window: 1,
      });
      if (!isValid) {
        return res.status(400).json({
          message: 'Enter a valid current 6-digit Authenticator code to disable 2FA.',
        });
      }
    }

    user.twoFactorEnabled = false;
    user.twoFactorSecret = '';
    user.twoFactorTempSecret = '';
    await user.save();

    return res.status(200).json({
      message: 'Two-Factor Authentication disabled.',
      twoFactorEnabled: false,
      user: formatUserResponse(user),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to disable 2FA',
    });
  }
};

module.exports = {
  registerChallenge,
  registerVerify,
  loginChallenge,
  loginVerify,
  getSecurityOverview,
  revokePasskey,
  setupTwoFactor,
  verifyTwoFactorSetup,
  disableTwoFactor,
};
