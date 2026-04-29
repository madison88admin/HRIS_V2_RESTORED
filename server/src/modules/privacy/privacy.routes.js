import { Router } from 'express';
import { verifyToken, requireRole } from '../../middleware/auth.js';
import privacyController from './privacy.controller.js';

const router = Router();

// Public routes (auth required)
router.get('/policy', verifyToken, privacyController.getPolicyController);
router.post('/consent', verifyToken, privacyController.recordConsentController);
router.get('/consent/me', verifyToken, privacyController.checkUserConsentController);
router.get('/consent/me/history', verifyToken, privacyController.getUserConsentHistoryController);

// Admin/HR only routes
router.patch('/policy', verifyToken, requireRole('admin', 'super-admin', 'hr'), privacyController.updatePolicyController);
router.get('/consent', verifyToken, requireRole('admin', 'super-admin', 'hr'), privacyController.getConsentsController);
router.get('/policy/history', verifyToken, requireRole('admin', 'super-admin', 'hr'), privacyController.getPolicyHistoryController);
router.post('/policy/restore', verifyToken, requireRole('admin', 'super-admin', 'hr'), privacyController.restorePolicyController);

export default router;

