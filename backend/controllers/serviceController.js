const Service = require('../models/Service');
const { getPlatformSettings } = require('../models/PlatformSetting');
const { computeSlotsForHours } = require('../utils/smartSearch');

const FREE_SERVICE_LIMIT = 3;

const getMyServiceProfile = async (req, res) => {
  try {
    const [services, settings] = await Promise.all([
      Service.find({ provider: req.user._id }).sort({ createdAt: -1 }),
      getPlatformSettings(),
    ]);
    return res.status(200).json({
      service: services[0] || null,
      services,
      subscriptionTier: req.user.subscriptionTier || 'Free',
      freeLimit: FREE_SERVICE_LIMIT,
      requireKycForServices: Boolean(settings.requireKycForServices),
      kycStatus: req.user.kycStatus || (req.user.isIdentityVerified ? 'Verified' : 'Not_Submitted'),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to load service profile',
    });
  }
};

const upsertServiceProfile = async (req, res) => {
  try {
    const settings = await getPlatformSettings();
    const isKycOk = req.user.kycStatus === 'Verified' || Boolean(req.user.isIdentityVerified);
    if (settings.requireKycForServices && !isKycOk) {
      return res.status(403).json({
        message:
          'KYC Verification Required: Please upload your Aadhar/PAN/Voter ID in Identity Verification and await Admin approval before listing services.',
      });
    }

    const { category, price, experience, description } = req.body;

    if (!category || price === undefined || price === '') {
      return res.status(400).json({
        message: 'Category and price per hour are required',
      });
    }

    if (!description || description.trim().length < 10) {
      return res.status(400).json({
        message: 'Please provide a service description of at least 10 characters',
      });
    }

    const numericPrice = Number(price);
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      return res.status(400).json({
        message: 'Price per hour must be greater than 0',
      });
    }

    const numericExperience = experience !== undefined ? Number(experience) : 1;

    let service = await Service.findOne({ provider: req.user._id, category });

    if (service) {
      service.price = numericPrice;
      service.experience = numericExperience;
      service.description = description.trim();
      await service.save();
    } else {
      const existingCount = await Service.countDocuments({ provider: req.user._id });
      if (
        (req.user.subscriptionTier || 'Free') !== 'Pro' &&
        existingCount >= FREE_SERVICE_LIMIT
      ) {
        return res.status(403).json({
          message: `Free providers can list up to ${FREE_SERVICE_LIMIT} services. Upgrade to Pro for unlimited listings!`,
        });
      }

      service = await Service.create({
        provider: req.user._id,
        category,
        price: numericPrice,
        experience: numericExperience,
        description: description.trim(),
        isEmergencyAvailable: Boolean(req.user.isEmergencyAvailable),
        availabilityStartHour: req.user.availabilityStartHour ?? 9,
        availabilityEndHour: req.user.availabilityEndHour ?? 18,
        availableTimeSlots:
          Array.isArray(req.user.availableTimeSlots) && req.user.availableTimeSlots.length > 0
            ? req.user.availableTimeSlots
            : computeSlotsForHours(
                req.user.availabilityStartHour ?? 9,
                req.user.availabilityEndHour ?? 18
              ),
      });
    }

    const services = await Service.find({ provider: req.user._id }).sort({
      createdAt: -1,
    });

    return res.status(200).json({
      message: 'Service saved successfully',
      service,
      services,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to save service profile',
    });
  }
};

const deleteService = async (req, res) => {
  try {
    const service = await Service.findOne({
      _id: req.params.id,
      provider: req.user._id,
    });
    if (!service) {
      return res.status(404).json({ message: 'Service not found' });
    }
    await service.deleteOne();
    const services = await Service.find({ provider: req.user._id }).sort({
      createdAt: -1,
    });
    return res.status(200).json({ message: 'Service removed', services });
  } catch (error) {
    return res.status(500).json({
      message: error.message || 'Failed to delete service',
    });
  }
};

module.exports = {
  getMyServiceProfile,
  upsertServiceProfile,
  deleteService,
};
