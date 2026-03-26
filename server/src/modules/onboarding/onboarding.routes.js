import express from 'express';
import { verifyToken, requireRole } from '../../middleware/auth.js';
import {
  getOnboardingOverviewController,
  getOnboardingSummaryController,
  updateOnboardingChecklistItemController,
  backfillOnboardingChecklistTemplateController,
  markStepCompleteController,
  confirmAttendanceController,
  sendOrientationEmailController,
} from './onboarding.controller.js';

const router = express.Router();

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

router.patch(
  '/:employeeId/checklist/:key',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  updateOnboardingChecklistItemController
);

router.post(
  '/backfill-template',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  backfillOnboardingChecklistTemplateController
);

router.patch(
  '/:employeeId/step/:key',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  markStepCompleteController
);

router.patch(
  '/confirm-attendance',
  verifyToken,
  confirmAttendanceController
);

router.post(
  '/:employeeId/orientation-email',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  sendOrientationEmailController
);

export default router;
