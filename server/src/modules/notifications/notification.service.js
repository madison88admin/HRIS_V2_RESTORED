import Notification from './notification.model.js';
import User from '../auth/user.model.js';
import { logger } from '../../utils/logger.js';

const getHRAdminRecipients = async () => {
  return await User.find({ role: { $in: ['admin', 'super-admin', 'hr'] } })
    .select('_id email personalInfo contactInfo role')
    .lean();
};

const sendHRAdminNotificationFailure = async (error, failedPayload) => {
  try {
    const recipients = await getHRAdminRecipients();
    if (!Array.isArray(recipients) || recipients.length === 0) return;

    const title = 'Notification Delivery Failure';
    const message = `A system notification could not be created for user ${failedPayload.userId}. Error: ${error.message}`;
    const link = '/admin/notifications';

    await Promise.allSettled(
      recipients.map((recipient) =>
        createNotification(
          recipient._id,
          'general',
          title,
          message,
          link,
          `notification_failure_${failedPayload.eventKey ?? 'unknown'}_${recipient._id}`
        )
      )
    );
  } catch (notifErr) {
    logger.error(`HR admin failure notification error: ${notifErr.message}`);
  }
};

export const createNotification = async (
  userId,
  type,
  title,
  message,
  link,
  eventKey
) => {
  try {
    if (!eventKey || typeof eventKey !== 'string' || !eventKey.trim()) {
      throw new Error(`eventKey is required for notification type "${type}"`);
    }

    const notification = await Notification.create({
      userId,
      type,
      title,
      message,
      link,
      eventKey: eventKey.trim(),
    });
    return notification;
  } catch (err) {
    if (err?.code === 11000) {
      logger.warn(`Notification deduped for user ${userId} with eventKey ${eventKey}`);
    } else {
      logger.error('Create notification error:', err);
    }
    throw err;
  }
};

const MAX_NOTIFICATION_RETRIES = 3;

const normalizeEventKey = (eventKey) => {
  if (!eventKey || typeof eventKey !== 'string') return null;
  return eventKey.trim() || null;
};

// Object-style safe helper for compatibility (e.g. offboarding)
export const createNotificationSafe = async ({
  userId, type, title, message, link, eventKey
}) => {
  const normalizedKey = normalizeEventKey(eventKey);
  if (!normalizedKey) {
    logger.error(`Create notification safe error: invalid eventKey for notification type "${type}"`);
    return null;
  }

  const payload = { userId, type, title, message, link, eventKey: normalizedKey };

  for (let attempt = 1; attempt <= MAX_NOTIFICATION_RETRIES; attempt += 1) {
    try {
      return await createNotification(
        payload.userId,
        payload.type,
        payload.title,
        payload.message,
        payload.link,
        payload.eventKey
      );
    } catch (err) {
      if (err?.code === 11000) {
        return null;
      }

      if (attempt < MAX_NOTIFICATION_RETRIES) {
        logger.warn(
          `Create notification safe attempt ${attempt} failed for user ${userId}, eventKey ${normalizedKey}: ${err.message}`
        );
        continue;
      }

      logger.error(
        `Create notification safe failed after ${MAX_NOTIFICATION_RETRIES} attempts for user ${userId}, eventKey ${normalizedKey}: ${err.message}`
      );

      // Notify HR Admins of the persistent notification failure without blocking callers.
      sendHRAdminNotificationFailure(err, payload).catch((notifyErr) => {
        logger.error(`Failed to notify HR admins about notification failure: ${notifyErr.message}`);
      });

      return null;
    }
  }

  return null;
};

export const createBulkNotifications = async (
  userIds,
  type,
  title,
  message,
  link
) => {
  try {
    const docs = userIds.map((userId) => ({
      userId,
      type,
      title,
      message,
      link,
      isRead: false,
    }));
    await Notification.insertMany(docs, { ordered: false });
  } catch (err) {
    logger.error('Bulk notification error:', err);
    throw err;
  }
};

export const getNotificationsForUser = async (userId, limit = 10) => {
  try {
    return await Notification.find({ userId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
  } catch (err) {
    logger.error('Get notifications error:', err);
    throw err;
  }
};

export const getUnreadCount = async (userId) => {
  try {
    return await Notification.countDocuments({
      userId,
      isRead: false,
    });
  } catch (err) {
    logger.error('Unread count error:', err);
    throw err;
  }
};

export const markAsRead = async (notificationId, userId) => {
  try {
    await Notification.findOneAndUpdate(
      { _id: notificationId, userId },
      { isRead: true }
    );
  } catch (err) {
    logger.error('Mark read error:', err);
    throw err;
  }
};

export const markAllAsRead = async (userId) => {
  try {
    await Notification.updateMany(
      { userId, isRead: false },
      { isRead: true }
    );
  } catch (err) {
    logger.error('Mark all read error:', err);
    throw err;
  }
};
