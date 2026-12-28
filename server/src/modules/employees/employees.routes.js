import express from 'express';
import * as employeeController from './employees.controller.js';
import { verifyToken, requireRole } from '../../middleware/auth.js';
import {
  getEmployeeDocsController,
  getMyDocsController,
  uploadMyDocController,
  uploadEmployeeDocController,
  deleteEmployeeDocController,
  uploadMiddleware,
  createIDPController,
  getIDPController,
  updateIDPGoalController,
} from './employees.controller.js';

const router = express.Router();

// GET /api/employees
router.get(
  '/',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  employeeController.getEmployeesController
);

// PATCH /api/employees/:id/status — MUST be before /:id to avoid 'status' being treated as ObjectId
router.patch(
  '/:id/status',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  employeeController.updateEmployeeStatusController
);

// Soft archive preserves employee and performance history; it does not send notifications.
router.patch(
  '/:id/archive',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  employeeController.archiveEmployeeController
);

router.patch(
  '/:id/unarchive',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  employeeController.unarchiveEmployeeController
);

// Document routes — all before /:id catch-all
router.get(
  '/:id/documents',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  getEmployeeDocsController
);

router.post(
  '/:id/documents',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  uploadMiddleware,
  uploadEmployeeDocController
);

router.delete(
  '/:id/documents',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  deleteEmployeeDocController
);

router.get('/me/documents', verifyToken, getMyDocsController);

router.post(
  '/me/documents',
  verifyToken,
  uploadMiddleware,
  uploadMyDocController
);

router.patch('/me/country-of-employment', verifyToken, employeeController.updateOwnCountryOfEmploymentController);

router.post(
  '/bulk/country-of-employment',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  employeeController.bulkUpdateCountryOfEmploymentController
);

router.patch(
  '/:id/country-of-employment',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  employeeController.updateCountryOfEmploymentController
);

// IDP routes (Sprint 3) — BEFORE /:id catch-all to avoid shadowing
router.post(
  '/:employeeId/idp',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  createIDPController
);

router.get(
  '/:employeeId/idp',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  getIDPController
);

router.patch(
  '/:employeeId/idp/goal/:goalIndex',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  updateIDPGoalController
);

// Employee-accessible routes (authorization checked in controller)
router.get('/:id', verifyToken, employeeController.getEmployeeByIdController);
router.patch('/:id', verifyToken, employeeController.updateEmployeeController);

// Admin-only routes
router.use(verifyToken, requireRole(['admin', 'super-admin', 'hr']));

// DELETE /api/employees/:id (legacy terminate — kept for backward compat)
router.delete('/:id', employeeController.terminateEmployeeController);

export default router;
