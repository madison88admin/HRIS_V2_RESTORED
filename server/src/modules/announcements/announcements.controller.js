import * as announcementService from './announcements.service.js';
import { createBulkNotifications } from '../notifications/notification.service.js';
import Announcement from './announcement.model.js';
import User from '../auth/user.model.js';
import { logger } from '../../utils/logger.js';
import { logActivity } from '../../middleware/activityLogger.js';
import { getCache, setCache, clearCache, buildCacheKey } from '../../utils/cache.js';

const createError = (status, message) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

export const getAnnouncementsController = async (req, res, next) => {
  try {
    const cacheKey = buildCacheKey('announcements:list', req.query);
    const cached = getCache(cacheKey);
    if (cached) return res.status(200).json(cached);

    const { limit = 50, page = 1, targetAudience, priority, search } = req.query;

    const filters = {};
    if (targetAudience) filters.targetAudience = targetAudience;
    if (priority) filters.priority = priority;
    if (search) filters.search = search;

    const result = await announcementService.getAnnouncements(filters, {
      limit,
      page,
    });

    const responseData = {
      success: true,
      ...result,
    };

    setCache(cacheKey, responseData, 60);
    res.status(200).json(responseData);
  } catch (error) {
    next(error);
  }
};

export const getAnnouncementByIdController = async (req, res, next) => {
  try {
    const announcement = await announcementService.getAnnouncementById(req.params.id);

    res.status(200).json({
      success: true,
      data: announcement,
    });
  } catch (error) {
    if (error.status === 404) {
      return res.status(404).json({ error: error.message });
    }
    next(error);
  }
};

export const createAnnouncementController = async (req, res, next) => {
  try {
    const { title, body, targetAudience, priority, isActive } = req.body;

    if (!title || !body) {
      return res.status(400).json({
        error: 'Missing required fields: title, body',
      });
    }

    const announcement = await announcementService.createAnnouncement(
      req.user.id,
      req.user.email,
      {
        title,
        body,
        targetAudience,
        priority,
        isActive,
      }
    );

    // Fan-out notification to all employees/hr users (silent fail)
    try {
      const employees = await User.find({
        role: { $in: ['employee', 'hr'] },
      })
        .select('_id')
        .lean();

      const employeeIds = employees.map((u) => u._id);

      if (employeeIds.length > 0) {
        await createBulkNotifications(
          employeeIds,
          'announcement_posted',
          'New Announcement',
          announcement.title,
          '/employee/announcements'
        );
      }
    } catch (notifErr) {
      logger.error('Notification error:', notifErr);
    }

    logActivity(
      req,
      `Announcement created: ${announcement.title ?? 'Untitled'}`,
      'announcement',
      announcement._id
    );

    clearCache();

    res.status(201).json({
      success: true,
      data: announcement,
    });
  } catch (error) {
    next(error);
  }
};

export const updateAnnouncementController = async (req, res, next) => {
  try {
    const announcement = await announcementService.updateAnnouncement(
      req.params.id,
      req.body
    );

    logActivity(
      req,
      `Announcement updated: ${announcement.title ?? req.params.id}`,
      'announcement',
      req.params.id
    );

    clearCache();

    res.status(200).json({
      success: true,
      message: 'Announcement updated successfully',
      data: announcement,
    });
  } catch (error) {
    if (error.status === 400 || error.status === 404) {
      return res.status(error.status).json({ error: error.message });
    }
    next(error);
  }
};

export const deleteAnnouncementController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const toDelete = await Announcement.findById(id);
    const deletedTitle = toDelete?.title ?? id;
    await announcementService.deleteAnnouncement(id);

    logActivity(
      req,
      `Announcement deleted: ${deletedTitle}`,
      'announcement',
      id
    );

    clearCache();

    res.status(200).json({
      success: true,
      message: 'Announcement deleted successfully',
    });
  } catch (error) {
    if (error.status === 404) {
      return res.status(404).json({ error: error.message });
    }
    next(error);
  }
};

export const getPublishedAnnouncementsController = async (req, res, next) => {
  try {
    const result = await announcementService.getPublishedAnnouncements(req.user.id);

    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    next(error);
  }
};

export const markAsReadController = async (req, res, next) => {
  try {
    const updated = await announcementService.markAsRead(req.params.id, req.user.id);
    clearCache();
    res.status(200).json({
      success: true,
      data: updated,
    });
  } catch (error) {
    if (error.status === 404) {
      return res.status(404).json({ error: error.message });
    }
    next(error);
  }
};
