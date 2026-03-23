import { Router } from 'express';
import { verifyToken, requireRole } from '../../middleware/auth.js';
import {
  getSettingsController,
  updateSettingsController,
} from './settings.controller.js';

const router = Router();

/**
 * @route GET /api/settings
 * @access Admin/Super-admin/HR
 */
router.get(
  '/',
  verifyToken,
  requireRole('admin', 'super-admin', 'hr'),
  getSettingsController
);

/**
 * @route PATCH /api/settings
 * @access Admin/Super-admin/HR
 */
router.patch(
  '/',
  verifyToken,
  requireRole('admin', 'super-admin', 'hr'),
  updateSettingsController
);

export default router;
