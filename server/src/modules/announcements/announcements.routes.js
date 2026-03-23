import express from 'express';
import * as announcementController from './announcements.controller.js';
import { verifyToken, requireRole } from '../../middleware/auth.js';

const router = express.Router();

router.use(verifyToken);

// Employee-accessible routes
router.get('/published', announcementController.getPublishedAnnouncementsController);
router.patch('/:id/read', announcementController.markAsReadController);

// Shared list endpoint: employees get published feed, admins get full management list.
router.get('/', (req, res, next) => {
	if (req.user?.role === 'employee') {
		return announcementController.getPublishedAnnouncementsController(req, res, next);
	}
	return announcementController.getAnnouncementsController(req, res, next);
});

router.use(requireRole(['admin', 'super-admin', 'hr']));

// Admin-only endpoints
router.get('/:id', announcementController.getAnnouncementByIdController);
router.post('/', announcementController.createAnnouncementController);
router.patch('/:id', announcementController.updateAnnouncementController);
router.delete('/:id', requireRole(['admin', 'super-admin']), announcementController.deleteAnnouncementController);

export default router;
