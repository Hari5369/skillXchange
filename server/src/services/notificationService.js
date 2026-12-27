const Notification = require('../models/Notification');

async function createNotification({ user, type, message, link, dedupe = false }) {
  try {
    if (dedupe) {
      const existing = await Notification.findOne({ user, type, link }).lean();
      if (existing) {
        return existing;
      }
    }

    return await Notification.create({
      user,
      type,
      message,
      link,
      read: false,
    });
  } catch (err) {
    console.error('Failed to create notification:', err.message);
    return null;
  }
}

module.exports = { createNotification };
