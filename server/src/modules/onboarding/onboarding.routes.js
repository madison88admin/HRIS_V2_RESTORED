import express from 'express';
import { verifyToken, requireRole } from '../../middleware/auth.js';
import {
  getOnboardingOverviewController,
  getOnboardingSummaryController,
  updateOnboardingChecklistItemController,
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

export default router;
