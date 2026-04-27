import express from 'express';
import { verifyToken, requireRole } from '../../middleware/auth.js';
import {
  getMyOnboardingController,
  getMyOnboardingSurveysController,
  getEmployeeOnboardingAdmin,
  getMyNopaController,
  getOnboardingSurveysController,
  getOnboardingOverviewController,
  getOnboardingSummaryController,
  assignOnboardingSurveyController,
  updateOnboardingChecklistItemController,
  backfillOnboardingChecklistTemplateController,
  markStepCompleteController,
  confirmAttendanceController,
  sendOrientationEmailController,
  submitPreJoiningSurveyController,
  submitWeek1SurveyController,
  recordWeeklyCheckinController,
  createDepartmentalTrainingController,
  recordAtmApplicationController,
  completeHROrientationSubItemController,
  submit30DaySurveyController,
  submit90DaySurveyController,
  submit120DaySurveyController,
  remindOnboardingSurveyController,
  resolvePIPController,
  getActivePIPsController,


} from './onboarding.controller.js';
const router = express.Router();




// 1. Static GET routes
router.get(
  '/me',
  verifyToken,
  requireRole(['employee', 'admin', 'super-admin', 'hr']),
  getMyOnboardingController
);

router.get(
  '/me/nopa',
  verifyToken,
  requireRole(['employee', 'admin', 'super-admin', 'hr']),
  getMyNopaController
);

router.get(
  '/my-surveys',
  verifyToken,
  requireRole(['employee', 'admin', 'super-admin', 'hr']),
  getMyOnboardingSurveysController
);

router.get('/employee/:employeeId', verifyToken, requireRole(['admin', 'super-admin', 'hr']), getEmployeeOnboardingAdmin);

router.get(
  '/',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  getOnboardingOverviewController
);

router.get(
  '/summary',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  getOnboardingSummaryController
);

router.get(
  '/surveys',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  getOnboardingSurveysController
);

// 2. Static POST/PATCH routes (no params) — BEFORE parameterized routes
router.get(
  '/pips/active',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  getActivePIPsController
);

router.post(
  '/backfill-template',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  backfillOnboardingChecklistTemplateController
);

router.patch(
  '/confirm-attendance',
  verifyToken,
  confirmAttendanceController
);

router.post(
  '/feedback/pre-joining',
  verifyToken,
  requireRole(['employee', 'admin', 'super-admin', 'hr']),
  submitPreJoiningSurveyController
);

router.post(
  '/survey/assign',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  assignOnboardingSurveyController
);

router.post(
  '/survey/week-1',
  verifyToken,
  requireRole(['employee', 'admin', 'super-admin', 'hr']),
  submitWeek1SurveyController
);

router.post(
  '/survey/30-day',
  verifyToken,
  submit30DaySurveyController
);

router.post(
  '/survey/90-day',
  verifyToken,
  submit90DaySurveyController
);

router.post(
  '/survey/120-day',
  verifyToken,
  submit120DaySurveyController
);

router.post(
  '/survey/:id/remind',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  remindOnboardingSurveyController
);




// 3. Parameterized routes — AFTER all static routes
router.patch(
  '/:employeeId/checklist/:key',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  updateOnboardingChecklistItemController
);

router.patch(
  '/:employeeId/step/:key',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  markStepCompleteController
);

router.post(
  '/:employeeId/orientation-email',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  sendOrientationEmailController
);

router.post(
  '/:employeeId/checkin',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  recordWeeklyCheckinController
);

router.post(
  '/:employeeId/dept-training',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  createDepartmentalTrainingController
);

router.patch(
  '/:employeeId/atm-application',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  recordAtmApplicationController
);

router.patch(
  '/:employeeId/step/hr-orientation/sub-item',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  completeHROrientationSubItemController
);

router.patch(
  '/:employeeId/pip/resolve',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  resolvePIPController
);

export default router;

