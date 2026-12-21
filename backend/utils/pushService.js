const webPush = require('web-push');
const User = require('../models/User');

let configuredSignature = '';

const getVapidConfig = () => {
  const publicKey = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject =
    String(process.env.VAPID_SUBJECT || 'mailto:admin@skillbridge.com').trim();
  return { publicKey, privateKey, subject };
};

const ensureConfigured = () => {
  const { publicKey, privateKey, subject } = getVapidConfig();
  if (!publicKey || !privateKey) return false;

  const sig = `${subject}|${publicKey}|${privateKey}`;
  if (configuredSignature !== sig) {
    webPush.setVapidDetails(subject, publicKey, privateKey);
    configuredSignature = sig;
  }
  return true;
};

/**
 * Delivers an encrypted Web Push notification to a user's stored PushSubscription.
 * Never throws so booking/status APIs stay resilient even if push endpoint is unavailable.
 */
const sendWebPushToUser = async (
  userId,
  { title, body, url = '/', type = 'booking', bookingId = null }
) => {
  try {
    if (!userId || !ensureConfigured()) return { sent: false, reason: 'not_configured' };

    const user = await User.findById(userId).select('pushSubscription');
    const sub = user?.pushSubscription;
    if (!sub || !sub.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) {
      return { sent: false, reason: 'no_subscription' };
    }

    const payload = JSON.stringify({
      title: title || 'SkillBridge Update',
      body: body || '',
      url,
      type,
      bookingId: bookingId ? bookingId.toString() : null,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
    });

    await webPush.sendNotification(sub, payload);
    return { sent: true };
  } catch (error) {
    // Prune expired/unsubscribed push endpoints automatically (404/410)
    if (error?.statusCode === 404 || error?.statusCode === 410) {
      await User.findByIdAndUpdate(userId, { $set: { pushSubscription: null } }).catch(
        () => {}
      );
    }
    return { sent: false, reason: error?.message || 'push_failed' };
  }
};

module.exports = {
  getVapidConfig,
  sendWebPushToUser,
};
