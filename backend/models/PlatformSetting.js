const mongoose = require('mongoose');

const platformSettingSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      unique: true,
      default: 'global',
    },
    requireKycForServices: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

const PlatformSetting = mongoose.model('PlatformSetting', platformSettingSchema);

const getPlatformSettings = async () => {
  let doc = await PlatformSetting.findOne({ key: 'global' });
  if (!doc) {
    doc = await PlatformSetting.create({
      key: 'global',
      requireKycForServices: true,
    });
  }
  return doc;
};

module.exports = { PlatformSetting, getPlatformSettings };
