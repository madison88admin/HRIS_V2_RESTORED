import mongoose from 'mongoose';
import Resource from './resource.model.js';
import User from '../auth/user.model.js';
import { logger } from '../../utils/logger.js';

const createError = (status, message) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

/**
 * Auto-expire resources where validUntil < today and status = 'active'
 */
export const autoExpireResources = async () => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const result = await Resource.updateMany(
      {
        status: 'active',
        validUntil: { $lt: today },
      },
      { status: 'expired' }
    );

    if (result.modifiedCount > 0) {
      logger.info(`[Resources] Auto-expired ${result.modifiedCount} resources`);
    }

    return result.modifiedCount;
  } catch (error) {
    logger.error(`Auto-expire resources error: ${error.message}`);
    throw error;
  }
};

/**
 * Get all resources for a user based on role
 * Admin/HR: see all resources
 * Employee: see only active resources visible to their role
 */
export const getAllResources = async (userRole, userId, filters = {}) => {
  try {
    // Auto-expire resources on fetch
    await autoExpireResources();

    const query = {};

    // Role-based filtering
    if (userRole === 'employee') {
      query.status = 'active';
      query.visibleTo = { $in: ['all', userRole] };
    }
    // Admin/HR see all resources (unless explicitly filtered)

    // Apply additional filters
    if (filters.status && filters.status !== 'all') {
      query.status = filters.status;
    }

    if (filters.category && filters.category !== 'all') {
      if (filters.category === 'Other') {
        query.category = 'Other';
      } else {
        query.category = filters.category;
      }
    }

    if (filters.search) {
      query.$or = [
        { title: { $regex: filters.search, $options: 'i' } },
        { category: { $regex: filters.search, $options: 'i' } },
        { customCategory: { $regex: filters.search, $options: 'i' } },
      ];
    }

    const resources = await Resource.find(query)
      .populate('uploadedBy', 'email personalInfo.firstName personalInfo.lastName')
      .populate('lastUpdatedBy', 'email personalInfo.firstName personalInfo.lastName')
      .sort({ createdAt: -1 })
      .lean();

    return resources;
  } catch (error) {
    logger.error(`Get all resources error: ${error.message}`);
    throw error;
  }
};

/**
 * Get a resource for download (checks access permissions)
 */
export const getResourceForDownload = async (resourceId, userRole, userId) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(resourceId)) {
      throw createError(400, 'Invalid resource ID');
    }

    // Auto-expire resources on access
    await autoExpireResources();

    const resource = await Resource.findById(resourceId).lean();

    if (!resource) {
      throw createError(404, 'Resource not found');
    }

    // Check access permissions
    if (userRole === 'employee') {
      // Employees can only access active resources visible to them
      if (resource.status !== 'active') {
        throw createError(403, 'Resource is not available for download');
      }
      if (!resource.visibleTo.includes('all') && !resource.visibleTo.includes(userRole)) {
        throw createError(403, 'You do not have permission to access this resource');
      }
    }
    // Admin/HR can access all resources

    if (!resource.fileUrl) {
      throw createError(404, 'Resource file not available');
    }

    return resource;
  } catch (error) {
    logger.error(`Get resource for download error: ${error.message}`);
    throw error;
  }
};

/**
 * Create a new resource
 */
export const createResource = async (data, uploadedBy) => {
  try {
    const {
      title,
      category,
      customCategory,
      notes,
      fileUrl,
      fileName,
      validUntil,
      visibleTo,
    } = data;

    if (!title || !category) {
      throw createError(400, 'title and category are required');
    }

    if (!fileUrl || !fileName) {
      throw createError(400, 'File upload is required');
    }

    if (!validUntil) {
      throw createError(400, 'validUntil date is required');
    }

    const resource = await Resource.create({
      title,
      category,
      customCategory: category === 'Other' ? customCategory : null,
      notes,
      fileUrl,
      fileName,
      uploadedBy: uploadedBy.id,
      validUntil: new Date(validUntil),
      visibleTo: Array.isArray(visibleTo) && visibleTo.length > 0 ? visibleTo : ['all'],
    });

    return resource;
  } catch (error) {
    logger.error(`Create resource error: ${error.message}`);
    throw error;
  }
};

/**
 * Update an existing resource
 */
export const updateResource = async (resourceId, data, updatedBy) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(resourceId)) {
      throw createError(400, 'Invalid resource ID');
    }

    const {
      title,
      category,
      customCategory,
      notes,
      fileUrl,
      fileName,
      validUntil,
      visibleTo,
      status,
    } = data;

    const allowedStatuses = ['active', 'expired', 'archived'];
    if (status && !allowedStatuses.includes(status)) {
      throw createError(400, 'Invalid status');
    }

    const updateData = {
      ...(title && { title }),
      ...(category && { category }),
      ...(category === 'Other' && customCategory ? { customCategory } : { customCategory: null }),
      ...(notes !== undefined && { notes }),
      ...(fileUrl && { fileUrl }),
      ...(fileName && { fileName }),
      ...(validUntil && { validUntil: new Date(validUntil) }),
      ...(Array.isArray(visibleTo) && visibleTo.length > 0 ? { visibleTo } : {}),
      ...(status && { status }),
      lastUpdatedBy: updatedBy.id,
    };

    const updated = await Resource.findByIdAndUpdate(
      resourceId,
      updateData,
      { new: true, runValidators: true }
    )
      .populate('uploadedBy', 'email personalInfo.firstName personalInfo.lastName')
      .populate('lastUpdatedBy', 'email personalInfo.firstName personalInfo.lastName');

    if (!updated) {
      throw createError(404, 'Resource not found');
    }

    return updated;
  } catch (error) {
    logger.error(`Update resource error: ${error.message}`);
    throw error;
  }
};

/**
 * Archive a resource (set status to 'archived')
 */
export const archiveResource = async (resourceId) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(resourceId)) {
      throw createError(400, 'Invalid resource ID');
    }

    const archived = await Resource.findByIdAndUpdate(
      resourceId,
      { status: 'archived' },
      { new: true }
    );

    if (!archived) {
      throw createError(404, 'Resource not found');
    }

    return archived;
  } catch (error) {
    logger.error(`Archive resource error: ${error.message}`);
    throw error;
  }
};

/**
 * Delete a resource permanently
 */
export const deleteResource = async (resourceId) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(resourceId)) {
      throw createError(400, 'Invalid resource ID');
    }

    const deleted = await Resource.findByIdAndDelete(resourceId);

    if (!deleted) {
      throw createError(404, 'Resource not found');
    }

    return deleted;
  } catch (error) {
    logger.error(`Delete resource error: ${error.message}`);
    throw error;
  }
};
