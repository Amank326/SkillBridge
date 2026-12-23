const express = require('express');
const {
  signup,
  login,
  getMe,
  updateProfile,
  uploadProfileImage,
  uploadGovtId,
  upgradeToPro,
  toggleAvailability,
} = require('../controllers/authController');
const {
  registerChallenge,
  registerVerify,
  loginChallenge,
  loginVerify,
  getSecurityOverview,
  revokePasskey,
  setupTwoFactor,
  verifyTwoFactorSetup,
  disableTwoFactor,
} = require('../controllers/webauthnController');
const { verifyLoginTwoFactor } = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const { roleCheck } = require('../middleware/roleCheck');

const router = express.Router();

// Public authentication routes
router.post('/signup', signup);
router.post('/login', login);
router.post('/login/2fa', verifyLoginTwoFactor);

// Passwordless WebAuthn Passkeys & Trusted Device Security routes
router.post('/register-challenge', protect, registerChallenge);
router.post('/register-verify', protect, registerVerify);
router.post('/login-challenge', loginChallenge);
router.post('/login-verify', loginVerify);
router.get('/security', protect, getSecurityOverview);
router.delete('/passkeys/:credentialId', protect, revokePasskey);

// Admin / Account Authenticator App (TOTP 2FA) routes
router.post('/2fa/setup', protect, setupTwoFactor);
router.post('/2fa/verify-setup', protect, verifyTwoFactorSetup);
router.post('/2fa/disable', protect, disableTwoFactor);

// Protected profile, verification & Pro upgrade routes
router.get('/me', protect, getMe);
router.put('/profile', protect, updateProfile);
router.post('/upload-profile-image', protect, uploadProfileImage);
router.post('/upload-govt-id', protect, roleCheck('provider'), uploadGovtId);
router.post('/kyc/submit', protect, roleCheck('provider'), uploadGovtId);
router.post('/upgrade-pro', protect, roleCheck('provider'), upgradeToPro);
router.patch('/availability', protect, roleCheck('provider'), toggleAvailability);

// Role-restricted verification endpoints
router.get('/customer-area', protect, roleCheck('customer'), (req, res) => {
  res.json({ message: 'Customer access granted', role: req.user.role });
});

router.get('/provider-area', protect, roleCheck('provider'), (req, res) => {
  res.json({ message: 'Provider access granted', role: req.user.role });
});

router.get('/admin-area', protect, roleCheck('admin'), (req, res) => {
  res.json({ message: 'Admin access granted', role: req.user.role });
});

module.exports = router;
