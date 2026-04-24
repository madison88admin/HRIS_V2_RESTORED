import { Router } from 'express';
import { verifyToken, requireRole } from '../../middleware/auth.js';
import {
  createRequirementController,
  getAllRequirementsController,
  getRequirementSubmissionsController,
  getEmployeeComplianceController,
  submitDocumentController,
  reviewSubmissionController,
} from './compliance.controller.js';

const router = Router();

// Admin/HR routes
router.post('/requirements', verifyToken, requireRole('admin', 'super-admin', 'hr'), createRequirementController);
router.get('/requirements', verifyToken, requireRole('admin', 'super-admin', 'hr'), getAllRequirementsController);
router.get('/requirements/:id/submissions', verifyToken, requireRole('admin', 'super-admin', 'hr'), getRequirementSubmissionsController);
router.patch('/submissions/:id/review', verifyToken, requireRole('admin', 'super-admin', 'hr'), reviewSubmissionController);

// Employee routes
router.get('/my', verifyToken, requireRole('employee'), getEmployeeComplianceController);
router.post('/requirements/:id/submit', verifyToken, requireRole('employee'), submitDocumentController);

export default router;
