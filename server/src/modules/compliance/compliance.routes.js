import { Router } from 'express';
import { verifyToken, requireRole } from '../../middleware/auth.js';
import {
  createRequirementController,
  updateRequirementController,
  getAllRequirementsController,
  assignRequirementController,
  getAllAssignmentsController,
  getRequirementAssignmentsController,
  getRecentSubmissionsController,
  getEmployeeComplianceController,
  submitDocumentController,
  reviewSubmissionController,
  remindAssignmentController,
  remindAllForRequirementController,
  deactivateRequirementController,
  reactivateRequirementController,
  deleteRequirementController,
} from './compliance.controller.js';

const router = Router();

// Admin/HR routes
router.post('/requirements', verifyToken, requireRole('admin', 'super-admin', 'hr'), createRequirementController);
router.patch('/requirements/:id', verifyToken, requireRole('admin', 'super-admin', 'hr'), updateRequirementController);
router.patch('/requirements/:id/deactivate', verifyToken, requireRole('admin', 'super-admin', 'hr'), deactivateRequirementController);
router.patch('/requirements/:id/reactivate', verifyToken, requireRole('admin', 'super-admin', 'hr'), reactivateRequirementController);
router.delete('/requirements/:id', verifyToken, requireRole('admin', 'super-admin', 'hr'), deleteRequirementController);
router.post('/requirements/:id/assign', verifyToken, requireRole('admin', 'super-admin', 'hr'), assignRequirementController);
router.get('/requirements', verifyToken, requireRole('admin', 'super-admin', 'hr'), getAllRequirementsController);
router.get('/requirements/:id/assignments', verifyToken, requireRole('admin', 'super-admin', 'hr'), getRequirementAssignmentsController);
router.get('/assignments', verifyToken, requireRole('admin', 'super-admin', 'hr'), getAllAssignmentsController);
router.get('/submissions/recent', verifyToken, requireRole('admin', 'super-admin', 'hr'), getRecentSubmissionsController);
router.patch('/submissions/:id/review', verifyToken, requireRole('admin', 'super-admin', 'hr'), reviewSubmissionController);
router.post('/assignments/:id/remind', verifyToken, requireRole('admin', 'super-admin', 'hr'), remindAssignmentController);
router.post('/requirements/:id/remind-all', verifyToken, requireRole('admin', 'super-admin', 'hr'), remindAllForRequirementController);

// Employee routes
router.get('/my', verifyToken, requireRole(['employee', 'hr', 'admin', 'super-admin']), getEmployeeComplianceController);
router.post('/requirements/:id/submit', verifyToken, requireRole(['employee', 'hr', 'admin', 'super-admin']), submitDocumentController);

export default router;
