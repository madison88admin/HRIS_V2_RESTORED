import Announcement from './announcement.model.js';
import { logger } from '../../utils/logger.js';
import { paginate } from '../../utils/paginate.js';

const createError = (status, message) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

export const getAnnouncements = async (filters = {}, pagination = {}) => {
  try {
    const { skip, limit, page } = paginate(pagination.page, pagination.limit || 20);

    const query = {};
    if (filters.targetAudience) query.targetAudience = filters.targetAudience;
    if (filters.priority) query.priority = filters.priority;
    if (filters.search) {
      query.$or = [
        { title: { $regex: filters.search, $options: 'i' } },
        { body: { $regex: filters.search, $options: 'i' } },
      ];
    }

    const announcements = await Announcement.find(query)
      .populate('createdBy', 'personalInfo email')
      .sort({ createdAt: -1 })
      .limit(limit)
      .skip(skip);

    const total = await Announcement.countDocuments(query);

    return {
      data: announcements,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  } catch (error) {
    logger.error(`Get announcements error: ${error.message}`);
    throw error;
  }
};

export const getPublishedAnnouncements = async (userId) => {
  try {
    const announcements = await Announcement.find({ isActive: true })
      .populate('createdBy', 'personalInfo email')
      .sort({ createdAt: -1 })
      .lean();

    const withReadStatus = announcements.map((a) => ({
      ...a,
      hasRead: (a.readBy || []).some(
        (r) => r.userId?.toString() === userId?.toString()
      ),
    }));

    return {
      data: withReadStatus,
      total: withReadStatus.length,
    };
  } catch (error) {
    logger.error(`Get published announcements error: ${error.message}`);
    throw error;
  }
};

export const markAsRead = async (announcementId, userId) => {
  try {
    const updated = await Announcement.findByIdAndUpdate(
      announcementId,
      { $addToSet: { readBy: { userId, readAt: new Date() } } },
      { new: true }
    );

    if (!updated) {
      throw createError(404, 'Announcement not found');
    }

    return updated;
  } catch (error) {
    if (error.status === 404) throw error;
    logger.error(`Mark announcement as read error: ${error.message}`);
    throw error;
  }
};

export const getAnnouncementById = async (id) => {
  try {
    const announcement = await Announcement.findById(id).populate(
      'createdBy',
      'personalInfo email'
    );

    if (!announcement) {
      throw createError(404, 'Announcement not found');
    }

    return announcement;
  } catch (error) {
    if (error.status === 404) throw error;
    logger.error(`Get announcement by id error: ${error.message}`);
    throw error;
  }
};

export const createAnnouncement = async (userId, createdByEmail, data) => {
  try {
    const announcement = new Announcement({
      ...data,
      createdBy: userId,
      createdByEmail,
    });
    await announcement.save();
    return await announcement.populate('createdBy', 'personalInfo email');
  } catch (error) {
    if (error.name === 'ValidationError') {
      throw createError(400, 'Invalid announcement data');
    }
    logger.error(`Create announcement error: ${error.message}`);
    throw error;
  }
};

export const updateAnnouncement = async (id, data) => {
  try {
    const allowed = {};
    const allowedFields = ['title', 'body', 'targetAudience', 'priority', 'isActive'];
    allowedFields.forEach((field) => {
      if (field in data) allowed[field] = data[field];
    });

    const announcement = await Announcement.findByIdAndUpdate(id, allowed, {
      new: true,
      runValidators: true,
    }).populate('createdBy', 'personalInfo email');

    if (!announcement) {
      throw createError(404, 'Announcement not found');
    }

    return announcement;
  } catch (error) {
    if (error.status === 404) throw error;
    if (error.name === 'ValidationError') {
      throw createError(400, 'Invalid announcement data');
    }
    logger.error(`Update announcement error: ${error.message}`);
    throw error;
  }
};

export const deleteAnnouncement = async (id) => {
  try {
    const announcement = await Announcement.findByIdAndDelete(id);

    if (!announcement) {
      throw createError(404, 'Announcement not found');
    }

    return announcement;
  } catch (error) {
    if (error.status === 404) throw error;
    logger.error(`Delete announcement error: ${error.message}`);
    throw error;
  }
};
