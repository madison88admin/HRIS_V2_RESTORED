import Log from './log.model.js';
import { logger } from '../../utils/logger.js';
import { paginate } from '../../utils/paginate.js';

const createError = (status, message) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

export const getLogs = async (filters = {}, pagination = {}) => {
  try {
    const { search, resource, resourceId, action, dateFrom, dateTo } = filters;
    const { skip, limit, page: p } = paginate(pagination.page, pagination.limit || 50);

    const query = {};

    if (resource && resource !== 'all') query.resource = resource;
    if (resourceId && resourceId !== 'all') query.resourceId = String(resourceId);
    if (action && action !== 'all') query.action = action;

    if (search && search.trim()) {
      query.$or = [
        { userEmail: { $regex: search, $options: 'i' } },
        { details: { $regex: search, $options: 'i' } },
        { resource: { $regex: search, $options: 'i' } },
      ];
    }

    if (dateFrom || dateTo) {
      query.createdAt = {};
      if (dateFrom) query.createdAt.$gte = new Date(dateFrom);
      if (dateTo) {
        const end = new Date(dateTo);
        end.setHours(23, 59, 59, 999);
        query.createdAt.$lte = end;
      }
    }

    const total = await Log.countDocuments(query);
    const data = await Log.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit);

    return { data, total, page: p, totalPages: Math.ceil(total / limit) || 1 };
  } catch (error) {
    logger.error(`Get logs error: ${error.message}`);
    throw error;
  }
};

export const exportLogs = async (filters = {}) => {
  try {
    const { search, resource, resourceId, action, dateFrom, dateTo } = filters;

    const query = {};

    if (resource && resource !== 'all') query.resource = resource;
    if (resourceId && resourceId !== 'all') query.resourceId = String(resourceId);
    if (action && action !== 'all') query.action = action;

    if (search && search.trim()) {
      query.$or = [
        { userEmail: { $regex: search, $options: 'i' } },
        { details: { $regex: search, $options: 'i' } },
        { resource: { $regex: search, $options: 'i' } },
      ];
    }

    if (dateFrom || dateTo) {
      query.createdAt = {};
      if (dateFrom) query.createdAt.$gte = new Date(dateFrom);
      if (dateTo) {
        const end = new Date(dateTo);
        end.setHours(23, 59, 59, 999);
        query.createdAt.$lte = end;
      }
    }

    return await Log.find(query).sort({ createdAt: -1 });
  } catch (error) {
    logger.error(`Export logs error: ${error.message}`);
    throw error;
  }
};
