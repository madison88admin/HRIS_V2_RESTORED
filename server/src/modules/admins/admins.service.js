import User from '../auth/user.model.js';
import { logger } from '../../utils/logger.js';

const createError = (status, message) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

/**
 * Get all admins with filters and pagination
 */
export const getAdmins = async (filters = {}, pagination = {}) => {
  try {
    const { search, role } = filters;
    const page = parseInt(pagination.page, 10) || 1;
    const limit = parseInt(pagination.limit, 10) || 20;

    let query = { role: { $in: ['admin', 'hr', 'super-admin'] } };

    // Filter by role if specified and not 'all'
    if (role && role !== 'all') {
      query.role = role;
    }

    // Search by email or name
    if (search && search.trim()) {
      query.$or = [
        { email: { $regex: search, $options: 'i' } },
        { 'personalInfo.firstName': { $regex: search, $options: 'i' } },
        { 'personalInfo.givenName': { $regex: search, $options: 'i' } },
        { 'personalInfo.lastName': { $regex: search, $options: 'i' } },
      ];
    }

    const total = await User.countDocuments(query);
    const data = await User.find(query)
      .select('-password')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    return {
      data,
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1,
    };
  } catch (error) {
    logger.error(`Get admins error: ${error.message}`);
    throw error;
  }
};

export const getEvaluators = async (roleFilter = null) => {
  try {
    let query;
    // If role=evaluator2, return only users with supervisor/manager/admin in positionTitle
    if (roleFilter === 'evaluator2') {
      query = User.find({
        isActive: { $ne: false },
        positionTitle: {
          $regex: 'supervisor|manager|admin',
          $options: 'i',
        },
      });
    } else {
      // Default: return all active users
      query = User.find({
        isActive: { $ne: false },
      });
    }

    const results = await query
      .select(
        '_id personalInfo department role positionTitle'
      )
      .lean();

    // Sort alphabetically by lastName then firstName
    return results.sort((a, b) => {
      const lastA = (a.personalInfo?.lastName || '').toLowerCase();
      const lastB = (b.personalInfo?.lastName || '').toLowerCase();
      if (lastA !== lastB) return lastA.localeCompare(lastB);
      const firstA = (a.personalInfo?.firstName || a.personalInfo?.givenName || '').toLowerCase();
      const firstB = (b.personalInfo?.firstName || b.personalInfo?.givenName || '').toLowerCase();
      return firstA.localeCompare(firstB);
    });
  } catch (error) {
    logger.error(`Get evaluators error: ${error.message}`);
    throw error;
  }
};

/**
 * Create a new admin account
 */
export const createAdmin = async (data = {}) => {
  try {
    const firstName = data.personalInfo?.firstName || data.personalInfo?.givenName;

    // Validate required fields
    if (!data.email || !data.password || !firstName || !data.personalInfo?.lastName) {
      throw createError(400, 'Missing required fields: email, password, firstName, lastName');
    }

    // Validate role
    if (!['admin', 'hr'].includes(data.role)) {
      throw createError(400, 'Role must be admin or hr');
    }

    // Check for duplicate email
    const existing = await User.findOne({ email: data.email });
    if (existing) {
      throw createError(409, 'Email already in use');
    }

    // Create new admin user
    const user = new User({
      email: data.email,
      // User model pre-save hook hashes password.
      password: data.password,
      role: data.role,
      department: data.department || '',
      positionTitle: data.positionTitle || '',
      personalInfo: {
        firstName: firstName || '',
        lastName: data.personalInfo.lastName || '',
      },
      isActive: true,
      isVerified: true,
    });

    await user.save();

    // Return without password
    const result = user.toObject();
    delete result.password;
    return result;
  } catch (error) {
    logger.error(`Create admin error: ${error.message}`);
    throw error;
  }
};

/**
 * Update admin account (role, department, positionTitle)
 */
export const updateAdmin = async (id, data = {}) => {
  try {
    const allowed = {};

    // Only allow role, department, and positionTitle updates
    // And only for non-super-admin accounts
    if (data.role && ['admin', 'hr'].includes(data.role)) {
      allowed.role = data.role;
    }
    if (typeof data.department === 'string') {
      allowed.department = data.department;
    }
    if (typeof data.positionTitle === 'string') {
      allowed.positionTitle = data.positionTitle;
    }

    // Update only admin/hr users (not super-admin)
    const updated = await User.findOneAndUpdate(
      { _id: id, role: { $in: ['admin', 'hr'] } },
      { $set: allowed },
      { new: true, runValidators: true }
    ).select('-password');

    if (!updated) {
      throw createError(404, 'Admin not found');
    }

    return updated;
  } catch (error) {
    logger.error(`Update admin error: ${error.message}`);
    throw error;
  }
};

/**
 * Set admin status (activate/deactivate)
 */
export const setAdminStatus = async (id, isActive) => {
  try {
    // Validate isActive is boolean
    if (typeof isActive !== 'boolean') {
      throw createError(400, 'isActive must be boolean');
    }

    // Update only admin/hr users (not super-admin)
    const updated = await User.findOneAndUpdate(
      { _id: id, role: { $in: ['admin', 'hr'] } },
      { $set: { isActive } },
      { new: true }
    ).select('-password');

    if (!updated) {
      throw createError(404, 'Admin not found');
    }

    return updated;
  } catch (error) {
    logger.error(`Set admin status error: ${error.message}`);
    throw error;
  }
};

/**
 * Promote an employee to admin or hr
 */
export const promoteUser = async (userId, requestedRole) => {
  try {
    // Validate requested role
    if (!['admin', 'hr'].includes(requestedRole)) {
      throw createError(400, 'Requested role must be admin or hr');
    }

    // Find user
    const user = await User.findById(userId).select('-password');
    if (!user) {
      throw createError(404, 'User not found');
    }

    // Validate current role is exactly 'employee'
    if (user.role !== 'employee') {
      if (['admin', 'hr', 'super-admin'].includes(user.role)) {
        throw createError(400, 'User is already an admin, hr, or super-admin. Cannot promote.');
      }
      throw createError(400, 'User must have role "employee" to be promoted');
    }

    // Update user
    const updated = await User.findByIdAndUpdate(
      userId,
      { $set: { role: requestedRole, isFormerEmployee: true } },
      { new: true, runValidators: true }
    ).select('-password');

    logger.info(`User promoted: ${user.email} from employee to ${requestedRole}`);
    return updated;
  } catch (error) {
    logger.error(`Promote user error: ${error.message}`);
    throw error;
  }
};

/**
 * Search employees by name or email
 */
export const searchEmployees = async (query) => {
  try {
    if (!query || typeof query !== 'string') {
      return [];
    }

    const searchQuery = query.trim();
    if (!searchQuery) {
      return [];
    }

    const results = await User.find({
      role: 'employee',
      $or: [
        { 'personalInfo.firstName': { $regex: searchQuery, $options: 'i' } },
        { 'personalInfo.lastName': { $regex: searchQuery, $options: 'i' } },
        { email: { $regex: searchQuery, $options: 'i' } },
      ],
    })
      .select('_id personalInfo.firstName personalInfo.lastName email department position')
      .limit(10)
      .lean();

    return results;
  } catch (error) {
    logger.error(`Search employees error: ${error.message}`);
    throw error;
  }
};
