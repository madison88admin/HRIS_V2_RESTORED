import { Router } from 'express';
import { verifyToken, requireRole } from '../../middleware/auth.js';
import privacyController from './privacy.controller.js';

const router = Router();

// Public routes (auth required)
router.get('/policy', verifyToken, privacyController.getPolicyController);
router.get('/policies', verifyToken, privacyController.getPolicyController); // New plural route
router.post('/consent', verifyToken, privacyController.recordConsentController);
router.post('/accept', verifyToken, privacyController.recordConsentController); // New accept route
router.get('/consent/me', verifyToken, privacyController.checkUserConsentController);
router.get('/accept/me', verifyToken, privacyController.checkUserConsentController); // New accept route
router.get('/consent/me/history', verifyToken, privacyController.getUserConsentHistoryController);
router.get('/accept/me/history', verifyToken, privacyController.getUserConsentHistoryController); // New accept route

// Admin/HR only routes
router.patch('/policy', verifyToken, requireRole('admin', 'super-admin', 'hr'), privacyController.updatePolicyController);
router.post('/policies', verifyToken, requireRole('admin', 'super-admin', 'hr'), privacyController.updatePolicyController); // New plural route
router.get('/consent', verifyToken, requireRole('admin', 'super-admin', 'hr'), privacyController.getConsentsController);
router.get('/accept', verifyToken, requireRole('admin', 'super-admin', 'hr'), privacyController.getConsentsController); // New accept route
router.get('/policy/history', verifyToken, requireRole('admin', 'super-admin', 'hr'), privacyController.getPolicyHistoryController);
router.get('/policies/history', verifyToken, requireRole('admin', 'super-admin', 'hr'), privacyController.getPolicyHistoryController); // New plural route
router.post('/policy/restore', verifyToken, requireRole('admin', 'super-admin', 'hr'), privacyController.restorePolicyController);
router.post('/policies/restore', verifyToken, requireRole('admin', 'super-admin', 'hr'), privacyController.restorePolicyController); // New plural route

export default router;

