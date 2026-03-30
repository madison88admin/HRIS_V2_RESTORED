import * as employeeService from './employees.service.js';
import { logActivity } from '../../middleware/activityLogger.js';
import multer from 'multer';
import User from '../auth/user.model.js';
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

    // Only decrypt for the employee viewing their own profile
    // Never decrypt for other users
    if (req.user.id === id || req.user.id === employee._id.toString()) {
      const { decrypt } = await import('../../utils/encrypt.js');
      if (employee.payrollInfo?.accountNumber) {
        employee.payrollInfo.accountNumber =
          decrypt(employee.payrollInfo.accountNumber);
      }
      // Never decrypt or send basicSalary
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

export const updateEmployeeController = async (req, res, next) => {
  try {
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

    res.status(200).json({
      success: true,
      message: `Employee status updated to ${status}`,
      data: result,
    });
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
