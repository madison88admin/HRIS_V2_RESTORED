import { getAdmins, getEvaluators, createAdmin, updateAdmin, setAdminStatus, promoteUser, searchEmployees } from './admins.service.js';
import { logActivity } from '../../middleware/activityLogger.js';
import User from '../auth/user.model.js';
import { createNotification } from '../notifications/notification.service.js';
import { sendEmail } from '../../utils/email.js';
import { logger } from '../../utils/logger.js';

export const getEvaluatorsController = async (req, res, next) => {
  try {
    const { role } = req.query;
    const evaluators = await getEvaluators(role);
    res.status(200).json(evaluators);
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admins
 * Get all admins with filters and pagination
 */
export const getAdminsController = async (req, res, next) => {
  try {
    const { search, role, page, limit } = req.query;
    const filters = { search, role };
    const pagination = { page, limit };

    const result = await getAdmins(filters, pagination);
    res.status(200).json({
      success: true,
      data: result.data,
      total: result.total,
      page: result.page,
      totalPages: result.totalPages,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/admins
 * Create a new admin account
 */
export const createAdminController = async (req, res, next) => {
  try {
    const result = await createAdmin(req.body);
    await logActivity(
      req,
      `Created admin account: ${result.email}`,
      'admin',
      result._id
    );

    User.find({
      role: { $in: ['admin', 'super-admin', 'hr'] },
      isActive: true,
    }).select('_id').lean()
      .then((admins) =>
        Promise.allSettled(
          admins.map((admin) =>
            createNotification(
              admin._id,
              'admin_account_created',
              'Admin Account Created',
              `New admin account created: ${result.email}`,
              '/admin/admins',
              `admin_account_created_${result._id}_${admin._id}`
            )
          )
        )
      )
      .catch((err) => logger.error(`Admin create notification failed: ${err.message}`));

    sendEmail({
      to: result.email,
      subject: 'Your admin account has been created',
      html: `
        <h2>Admin Account Created</h2>
        <p>Your admin account is now active in Madison 88 HRIS.</p>
        <p>You can now sign in using your registered email address.</p>
      `,
    }).catch((err) => logger.error(`Admin create email failed: ${err.message}`));

    res.status(201).json({
      success: true,
      data: result,
      message: 'Admin account created successfully',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/admins/:id
 * Update admin account
 */
export const updateAdminController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const updated = await updateAdmin(id, req.body);
    await logActivity(
      req,
      `Updated admin: ${updated.email} -> role: ${updated.role}`,
      'admin',
      id
    );

    User.find({
      role: { $in: ['admin', 'super-admin', 'hr'] },
      isActive: true,
    }).select('_id').lean()
      .then((admins) =>
        Promise.allSettled(
          admins.map((admin) =>
            createNotification(
              admin._id,
              'admin_account_updated',
              'Admin Account Updated',
              `Admin account updated: ${updated.email}`,
              '/admin/admins',
              `admin_account_updated_${id}_${admin._id}`
            )
          )
        )
      )
      .catch((err) => logger.error(`Admin update notification failed: ${err.message}`));

    sendEmail({
      to: updated.email,
      subject: 'Your admin account was updated',
      html: `
        <h2>Admin Account Updated</h2>
        <p>Your admin account details were updated in Madison 88 HRIS.</p>
        <p>If this change was not expected, please contact a super-admin immediately.</p>
      `,
    }).catch((err) => logger.error(`Admin update email failed: ${err.message}`));

    res.status(200).json({
      success: true,
      data: updated,
      message: 'Admin updated successfully',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/admins/:id/status
 * Set admin status (activate/deactivate)
 */
export const setAdminStatusController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { isActive } = req.body;
    const updated = await setAdminStatus(id, isActive);
    await logActivity(
      req,
      `${updated.isActive ? 'Activated' : 'Deactivated'} admin: ${updated.email}`,
      'admin',
      id
    );

    User.find({
      role: { $in: ['admin', 'super-admin', 'hr'] },
      isActive: true,
    }).select('_id').lean()
      .then((admins) =>
        Promise.allSettled(
          admins.map((admin) =>
            createNotification(
              admin._id,
              'admin_status_updated',
              'Admin Status Updated',
              `${updated.email} was ${updated.isActive ? 'activated' : 'deactivated'}`,
              '/admin/admins',
              `admin_status_updated_${id}_${updated.isActive}_${admin._id}`
            )
          )
        )
      )
      .catch((err) => logger.error(`Admin status notification failed: ${err.message}`));

    sendEmail({
      to: updated.email,
      subject: `Your admin account was ${updated.isActive ? 'activated' : 'deactivated'}`,
      html: `
        <h2>Admin Account Status Updated</h2>
        <p>Your admin account has been ${updated.isActive ? 'activated' : 'deactivated'}.</p>
      `,
    }).catch((err) => logger.error(`Admin status email failed: ${err.message}`));

    res.status(200).json({
      success: true,
      data: updated,
      message: `Admin ${isActive ? 'activated' : 'deactivated'} successfully`,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/admin/users/:userId/promote
 * Promote an employee to admin or hr
 */
export const promoteUserController = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const { role } = req.body;

    const updated = await promoteUser(userId, role);
    await logActivity(
      req,
      `Promoted user to ${role}: ${updated.email}`,
      'admin',
      userId
    );

    res.status(200).json({
      success: true,
      data: updated,
      message: `User promoted to ${role} successfully`,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/users/employees/search
 * Search employees by name or email
 */
export const searchEmployeesController = async (req, res, next) => {
  try {
    const { q } = req.query;
    const results = await searchEmployees(q);
    res.status(200).json({
      success: true,
      data: results,
    });
  } catch (error) {
    next(error);
  }
};
