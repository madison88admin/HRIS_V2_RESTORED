import * as employeeService from './employees.service.js';
import { logActivity } from '../../middleware/activityLogger.js';
import multer from 'multer';
import User from '../auth/user.model.js';
import { createNotification } from '../notifications/notification.service.js';
import { logger } from '../../utils/logger.js';
import { sendEmail } from '../../utils/email.js';
import {
  uploadEmployeeDocument,
  deleteEmployeeDocument,
  getEmployeeDocuments,
  createIDP,
  getIDP,
  updateIDPGoal,
} from './employees.service.js';

const createError = (status, message) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

export const getEmployeesController = async (req, res, next) => {
  try {
    const data = await employeeService.getEmployees(req.query);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const getEmployeeByIdController = async (req, res, next) => {
  try {
    const isSelf = String(req.user.id) === String(req.params.id);
    const isAdminOrHR = ['admin', 'super-admin', 'hr'].includes(req.user.role);

    if (!isSelf && !isAdminOrHR) {
      return next(createError(403, 'Forbidden: access denied'));
    }

    const employee = await employeeService.getEmployeeById(req.params.id);
    const { id } = req.params;

    // Never send basicSalary in the profile response.
    // The service layer already normalizes readable payroll values.
    if (req.user.id === id || req.user.id === employee._id.toString()) {
      if (employee.payrollInfo) {
        delete employee.payrollInfo.basicSalary;
      }
    } else {
      // For non-owners, remove all payroll info
      delete employee.payrollInfo;
    }

    res.status(200).json({
      success: true,
      data: employee,
    });
  } catch (error) {
    if (error.status === 404) {
      return res.status(404).json({ error: error.message });
    }
    next(error);
  }
};

export const updateOwnCountryOfEmploymentController = async (req, res, next) => {
  try {
    const { countryOfEmployment } = req.body || {};
    if (Object.keys(req.body || {}).some((key) => key !== 'countryOfEmployment')) {
      return res.status(400).json({ error: 'Only countryOfEmployment may be updated here' });
    }

    const data = await employeeService.updateOwnCountryOfEmployment(req.user.id, countryOfEmployment);
    logActivity(req, 'Employee updated own country of employment', 'employee', req.user.id);
    return res.status(200).json({ success: true, message: 'Country of employment updated', data });
  } catch (error) {
    if (error.status === 400 || error.status === 404) {
      return res.status(error.status).json({ error: error.message });
    }
    next(error);
  }
};

export const updateCountryOfEmploymentController = async (req, res, next) => {
  try {
    const { countryOfEmployment } = req.body || {};
    if (Object.keys(req.body || {}).some((key) => key !== 'countryOfEmployment')) {
      return res.status(400).json({ error: 'Only countryOfEmployment may be updated here' });
    }

    const data = await employeeService.updateCountryOfEmployment(req.params.id, countryOfEmployment);
    logActivity(
      req,
      `Country of employment updated for employee ${req.params.id}`,
      'employee',
      req.params.id
    );
    return res.status(200).json({ success: true, message: 'Country of employment updated', data });
  } catch (error) {
    if (error.status === 400 || error.status === 404) {
      return res.status(error.status).json({ error: error.message });
    }
    next(error);
  }
};

export const bulkUpdateCountryOfEmploymentController = async (req, res, next) => {
  try {
    const body = req.body || {};
    if (Object.keys(body).some((key) => !['employeeIds', 'countryOfEmployment'].includes(key))) {
      return res.status(400).json({ error: 'Only employeeIds and countryOfEmployment may be submitted here' });
    }

    const result = await employeeService.bulkUpdateCountryOfEmployment(
      body.employeeIds,
      body.countryOfEmployment
    );
    result.updatedIds.forEach((employeeId) => {
      logActivity(
        req,
        `Country of employment bulk-mapped to ${result.countryOfEmployment}`,
        'employee',
        employeeId
      );
    });
    const { updatedIds, ...data } = result;
    return res.status(200).json({ success: true, message: 'Bulk country mapping completed', data });
  } catch (error) {
    if ([400, 404].includes(error.status)) {
      return res.status(error.status).json({ error: error.message });
    }
    return next(error);
  }
};

export const updateEmployeeController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const isSelf = String(req.user.id) === String(req.params.id);
    const isAdminOrHR = ['admin', 'super-admin', 'hr'].includes(req.user.role);

    if (!isSelf && !isAdminOrHR) {
      return next(createError(403, 'Forbidden: access denied'));
    }

    const employee = await employeeService.updateEmployee(req.params.id, req.body, req.user.role);

    logActivity(
      req,
      `Employee profile updated: ${employee.personalInfo?.fullName ?? employee.email ?? id}`,
      'employee',
      id
    );

    if (typeof req.body?.role === 'string' && req.body.role.trim()) {
      createNotification(
        employee._id,
        'employee_role_updated',
        'Role Updated',
        `Your role was updated to ${req.body.role}`,
        '/employee/profile',
        `employee_role_updated_${employee._id}_${String(req.body.role).toLowerCase()}`
      ).catch((notifErr) => logger.error(`Employee role notification failed: ${notifErr.message}`));

      sendEmail({
        to: employee.email,
        subject: 'Your role has been updated',
        html: `
          <h2>Role Update Notice</h2>
          <p>Your role has been updated to <strong>${req.body.role}</strong>.</p>
          <p>If this change was unexpected, please contact HR immediately.</p>
        `,
      }).catch((emailErr) => logger.error(`Employee role email failed: ${emailErr.message}`));
    }

    res.status(200).json({
      success: true,
      message: 'Employee updated successfully',
      data: employee,
    });
  } catch (error) {
    if (error.status === 400 || error.status === 404) {
      return res.status(error.status).json({ error: error.message });
    }
    next(error);
  }
};

export const setEmployeeStatusController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { isActive } = req.body;
    const employee = await employeeService.setEmployeeStatus(
      id,
      isActive
    );

    await logActivity(
      req,
      `${isActive ? 'Activated' : 'Deactivated'} employee: ${employee.email}`,
      'employee',
      id
    );

    createNotification(
      employee._id,
      'employee_status_updated',
      'Employment Access Updated',
      `Your account was ${isActive ? 'activated' : 'deactivated'}`,
      '/employee/profile',
      `employee_status_updated_${employee._id}_${isActive}`
    ).catch((notifErr) => logger.error(`Employee status notification failed: ${notifErr.message}`));

    sendEmail({
      to: employee.email,
      subject: 'Your account status has been updated',
      html: `
        <h2>Account Status Update</h2>
        <p>Your account was ${isActive ? 'activated' : 'deactivated'}.</p>
        <p>If this change was unexpected, please contact HR immediately.</p>
      `,
    }).catch((emailErr) => logger.error(`Employee status email failed: ${emailErr.message}`));

    res.status(200).json({
      success: true,
      message: 'Employee status updated',
      data: employee,
    });
  } catch (error) {
    if (error.status === 400 || error.status === 404) {
      return res.status(error.status).json({ error: error.message });
    }
    next(error);
  }
};

export const terminateEmployeeController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const employee = await employeeService.terminateEmployee(id);

    await logActivity(
      req,
      `Terminated employee: ${employee.email}`,
      'employee',
      id
    );

    createNotification(
      employee._id,
      'employee_terminated',
      'Employment Status Updated',
      'Your employment status has been updated to terminated.',
      '/employee/profile',
      `employee_terminated_${employee._id}`
    ).catch((notifErr) => logger.error(`Employee termination notification failed: ${notifErr.message}`));

    sendEmail({
      to: employee.email,
      subject: 'Termination Notice',
      html: `
        <h2>Employment Termination Notice</h2>
        <p>Your employment status has been updated to terminated.</p>
        <p>Please coordinate with HR for final clearance and next steps.</p>
      `,
    }).catch((emailErr) => logger.error(`Employee termination email failed: ${emailErr.message}`));

    res.status(200).json({
      success: true,
      message: 'Employee terminated',
      data: employee,
    });
  } catch (error) {
    if (error.status === 404) {
      return res.status(404).json({ error: error.message });
    }
    next(error);
  }
};

export const updateEmployeeStatusController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, reason = '' } = req.body;
    const adminId = req.user.id;

    if (!status)
      return res.status(400).json({ error: 'status is required' });

    const result = await employeeService.updateEmployeeStatus(id, status, adminId, reason);
    const updatedEmployee = await User.findById(id)
      .select('personalInfo.fullName personalInfo.firstName personalInfo.lastName email')
      .lean();
    const empName = updatedEmployee?.personalInfo?.fullName
      ?? `${updatedEmployee?.personalInfo?.firstName ?? ''} ${updatedEmployee?.personalInfo?.lastName ?? ''}`.trim()
      ?? updatedEmployee?.email
      ?? id;
    logActivity(
      req,
      `Employee status changed to ${status}: ${empName}`,
      'employee',
      id
    );

    createNotification(
      id,
      'employee_status_changed',
      'Employment Status Changed',
      `Your employment status is now ${status}`,
      '/employee/profile',
      `employee_status_changed_${id}_${String(status).toLowerCase()}`
    ).catch((notifErr) => logger.error(`Employee lifecycle status notification failed: ${notifErr.message}`));

    sendEmail({
      to: updatedEmployee?.email,
      subject: 'Employment status change notice',
      html: `
        <h2>Employment Status Update</h2>
        <p>Your employment status is now <strong>${status}</strong>.</p>
        <p>If this change was unexpected, please contact HR immediately.</p>
      `,
    }).catch((emailErr) => logger.error(`Employee lifecycle status email failed: ${emailErr.message}`));

    res.status(200).json({
      success: true,
      message: `Employee status updated to ${status}`,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

// Archive is deliberately separate from termination: it blocks sign-in and
// active workflows, but preserves the employee record and all PE history.
// This action emits an audit log only; it does not email or notify the employee.
export const archiveEmployeeController = async (req, res, next) => {
  try {
    const employee = await User.findById(req.params.id);
    if (!employee) return res.status(404).json({ error: 'Employee not found' });
    if (employee.isArchived) {
      return res.status(200).json({ success: true, message: 'Employee is already archived', data: employee });
    }

    employee.archivedPreviousIsActive = employee.isActive === true;
    employee.isArchived = true;
    employee.archivedAt = new Date();
    employee.archivedBy = req.user.id;
    employee.isActive = false;
    await employee.save();

    await logActivity(req, `Archived employee account: ${employee.email}`, 'employee', employee._id);
    return res.status(200).json({ success: true, message: 'Employee archived; history preserved', data: employee });
  } catch (error) {
    next(error);
  }
};

export const unarchiveEmployeeController = async (req, res, next) => {
  try {
    const employee = await User.findById(req.params.id);
    if (!employee) return res.status(404).json({ error: 'Employee not found' });
    if (!employee.isArchived) {
      return res.status(200).json({ success: true, message: 'Employee is not archived', data: employee });
    }

    employee.isActive = employee.archivedPreviousIsActive === true;
    employee.isArchived = false;
    employee.archivedAt = undefined;
    employee.archivedBy = undefined;
    employee.archivedPreviousIsActive = undefined;
    await employee.save();

    await logActivity(req, `Unarchived employee account: ${employee.email}`, 'employee', employee._id);
    return res.status(200).json({ success: true, message: 'Employee unarchived; prior access state restored', data: employee });
  } catch (error) {
    next(error);
  }
};

// ─── Document Controllers ────────────────────────────────────────────────────

const upload = multer({ storage: multer.memoryStorage() });
export const uploadMiddleware = upload.single('file');

export const uploadEmployeeDocController = async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const { id } = req.params;
    const { docType = 'other', label = '' } = req.body;
    const allowed = ['contract', 'government-id', 'nbi', 'medical', 'clearance', 'other'];

    if (!allowed.includes(docType))
      return res.status(400).json({ error: `Invalid docType. Must be: ${allowed.join(', ')}` });

    const doc = await uploadEmployeeDocument(id, req.file, docType, label);
    logActivity(
      req,
      `Document uploaded for employee: ${id} — ${docType}`,
      'employee',
      id
    );
    res.status(201).json({ success: true, message: 'Document uploaded successfully', data: doc });
  } catch (error) {
    next(error);
  }
};

export const uploadMyDocController = async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const employeeId = req.user.id;
    const { docType = 'other', label = '' } = req.body;
    const allowed = ['government-id', 'nbi', 'medical', 'clearance', 'other'];

    if (!allowed.includes(docType))
      return res.status(400).json({ error: `Invalid docType. Must be: ${allowed.join(', ')}` });

    const doc = await uploadEmployeeDocument(employeeId, req.file, docType, label);
    logActivity(
      req,
      `Self-service document uploaded: ${docType}`,
      'employee',
      employeeId
    );
    res.status(201).json({ success: true, message: 'Document uploaded successfully', data: doc });
  } catch (error) {
    next(error);
  }
};

export const deleteEmployeeDocController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { filePath } = req.body;
    if (!filePath) return res.status(400).json({ error: 'filePath is required' });

    const result = await deleteEmployeeDocument(id, filePath);
    logActivity(
      req,
      `Document deleted for employee: ${id}`,
      'employee',
      id
    );
    res.status(200).json({ success: true, message: 'Document deleted', data: result });
  } catch (error) {
    next(error);
  }
};

export const getEmployeeDocsController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await getEmployeeDocuments(id);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const getMyDocsController = async (req, res, next) => {
  try {
    const result = await getEmployeeDocuments(req.user.id);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

/**
 * @route POST /api/employees/:employeeId/idp
 * @desc Create IDP for employee
 */
export const createIDPController = async (req, res, next) => {
  try {
    const { employeeId } = req.params;
    const { goals = [] } = req.body;

    const idp = await employeeService.createIDP(employeeId, goals, req.user.id);

    logActivity(req, `Created IDP for employee ${employeeId}`, 'employees', employeeId);

    return res.status(201).json({
      success: true,
      data: idp,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route GET /api/employees/:employeeId/idp
 * @desc Get IDP for employee
 */
export const getIDPController = async (req, res, next) => {
  try {
    const { employeeId } = req.params;

    // Employee can view own IDP; admin/hr can view any
    const isSelf = String(req.user.id) === String(employeeId);
    const isAdminOrHR = ['admin', 'super-admin', 'hr'].includes(req.user.role);

    if (!isSelf && !isAdminOrHR) {
      return next(createError(403, 'Forbidden: access denied'));
    }

    const idp = await employeeService.getIDP(employeeId);

    return res.status(200).json({
      success: true,
      data: idp,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route PATCH /api/employees/:employeeId/idp/goal/:goalIndex
 * @desc Update IDP goal status/targetDate
 */
export const updateIDPGoalController = async (req, res, next) => {
  try {
    const { employeeId, goalIndex } = req.params;
    const updates = req.body; // { status?, targetDate?, goal? }

    const goal = await employeeService.updateIDPGoal(
      employeeId,
      parseInt(goalIndex, 10),
      updates
    );

    logActivity(
      req,
      `Updated IDP goal ${goalIndex} for employee ${employeeId}`,
      'employees',
      employeeId
    );

    return res.status(200).json({
      success: true,
      data: goal,
    });
  } catch (error) {
    return next(error);
  }
};
