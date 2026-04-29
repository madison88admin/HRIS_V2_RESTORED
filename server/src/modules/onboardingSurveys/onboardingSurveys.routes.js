import express from 'express';
import { verifyToken, requireRole } from '../../middleware/auth.js';
import {
  getOnboardingSurveysController,
  assignSurveyController,
  remindOnboardingSurveyController,
  submitSurveyController,
} from './onboardingSurveys.controller.js';

const router = express.Router();

// Public survey list for admin view
router.get(
  '/',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  getOnboardingSurveysController
);

// Unified admin route for onboarding surveys (backward compatibility)
router.get(
  '/admin',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  getOnboardingSurveysController
);

// Employee survey submission (unified route)
router.post(
  '/submit',
  verifyToken,
  submitSurveyController
);

// Assign new survey
router.post(
  '/assign',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  assignSurveyController
);

// Send reminder for pending survey
router.post(
  '/:id/remind',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  remindOnboardingSurveyController
);

export default router;

