const express = require('express');
const multer = require('multer');
const {
  diagnosePhoto,
  processVoiceCommand,
  getHomeHealth,
  triggerPredictiveReminders,
  getSparePartsForecast,
} = require('../controllers/aiController');
const { protect } = require('../middleware/authMiddleware');
const { roleCheck } = require('../middleware/roleCheck');

const router = express.Router();

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      const err = new Error('Only JPG, PNG, or WebP images are supported for AI diagnosis.');
      err.statusCode = 400;
      return cb(err);
    }
    return cb(null, true);
  },
});

const handleImageUpload = (req, res, next) => {
  const middleware = upload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'photo', maxCount: 1 },
  ]);
  middleware(req, res, (err) => {
    if (err) {
      const status = err.code === 'LIMIT_FILE_SIZE' ? 400 : err.statusCode || 400;
      return res.status(status).json({
        code: err.code || 'UPLOAD_ERROR',
        message:
          err.code === 'LIMIT_FILE_SIZE'
            ? 'Image file is too large (max 5 MB).'
            : err.message || 'Invalid image upload.',
      });
    }
    return next();
  });
};

router.post('/diagnose', protect, handleImageUpload, diagnosePhoto);
router.post('/process-command', processVoiceCommand);
router.get('/home-health', protect, roleCheck('customer'), getHomeHealth);
router.post('/predictive-reminders', protect, triggerPredictiveReminders);
router.get(
  '/spare-parts-forecast',
  protect,
  roleCheck('provider', 'admin'),
  getSparePartsForecast
);

module.exports = router;
