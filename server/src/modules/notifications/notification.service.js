import Notification from './notification.model.js';
import User from '../auth/user.model.js';
import { logger } from '../../utils/logger.js';

const getHRAdminRecipients = async () => {
  return await User.find({
    role: { $in: ['admin', 'super-admin', 'hr'] },
    isActive: { $ne: false },
  })
    .select('_id email personalInfo contactInfo role')
    .lean();
};

const findRecipient = async (userId) => {
  if (typeof User.findById !== 'function') return null;

  try {
    let query = User.findById(userId).select('role isActive isVerified status terminatedAt');
    if (typeof query.lean === 'function') query = query.lean();
    return await query;
  } catch (error) {
    // Notification delivery should not take down the originating workflow if
    // a recipient lookup cannot be completed (for example, a legacy/fake id).
    logger.warn(`Recipient access lookup failed for ${userId}: ${error.message}`);
    return null;
  }
};

const isAccessRevoked = (user) => {
  if (!user || user.isActive !== false) return false;
  // Applicant lifecycle emails (approval/rejection) are separate from
  // employee account access and must continue to work.
  if (user.role === 'applicant') return false;
  if (user.terminatedAt || ['inactive', 'on-leave', 'terminated'].includes(user.status)) return true;

  // New sign-ups can be inactive while waiting for verification. Do not
  // suppress their welcome/onboarding email unless the account is verified.
  if (user.role === 'employee') return user.isVerified === true;
  return true;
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

    const recipient = await findRecipient(userId);
    if (isAccessRevoked(recipient)) {
      logger.info(`Notification suppressed for inactive recipient ${userId}: ${type}`);
      return null;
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
    const ids = Array.isArray(userIds) ? userIds : [];
    let eligibleUserIds = ids;

    if (typeof User.find === 'function' && ids.length > 0) {
      try {
        let query = User.find({ _id: { $in: ids } })
          .select('_id role isActive isVerified status terminatedAt');
        if (typeof query.lean === 'function') query = query.lean();
        const recipients = await query;
        const revokedIds = new Set(
          recipients.filter(isAccessRevoked).map((recipient) => String(recipient._id))
        );
        eligibleUserIds = ids.filter((userId) => !revokedIds.has(String(userId)));
      } catch (error) {
        logger.warn(`Bulk notification access lookup failed: ${error.message}`);
      }
    }

    const docs = eligibleUserIds.map((userId) => ({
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
    const recipient = await findRecipient(userId);
    if (isAccessRevoked(recipient)) return [];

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
    const recipient = await findRecipient(userId);
    if (isAccessRevoked(recipient)) return 0;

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
